import {
  doc,
  getDoc,
  updateDoc,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../firebase/config';

const USERS_COLLECTION = 'users';
const inFlightProfileEnsures = new Map();

function clampString(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

/**
 * Extract unique linked Firebase Authentication provider IDs safely.
 */
export function getAuthProviderIds(firebaseUser) {
  if (!firebaseUser) return [];
  const raw = Array.isArray(firebaseUser.providerData)
    ? firebaseUser.providerData
        .map((p) => clampString(p?.providerId, 40))
        .filter(Boolean)
    : [];
  return Array.from(new Set(raw)).slice(0, 10);
}

/**
 * Fetch an existing customer profile from users/{uid}.
 */
export async function getUserProfile(uid) {
  if (!uid) return null;
  const path = `${USERS_COLLECTION}/${uid}`;
  try {
    const snap = await getDoc(doc(db, USERS_COLLECTION, uid));
    return snap.exists() ? snap.data() : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Create a new customer profile document in users/{uid} safely inside a transaction
 * so concurrent auth callbacks never overwrite createdAt on an existing profile.
 * Never stores plaintext passwords or OTPs.
 */
export async function createUserProfile({
  uid,
  fullName,
  email = '',
  phoneNumber = '',
  photoURL = '',
  authProviders = [],
}) {
  if (!uid) {
    throw new Error('User ID is required to create profile.');
  }
  const path = `${USERS_COLLECTION}/${uid}`;
  const safeName = clampString(fullName, 100);
  const safeEmail = clampString(email, 150);
  const safePhoneNumber = clampString(phoneNumber, 20);
  const safePhotoURL = clampString(photoURL, 600);
  const safeProviders = Array.isArray(authProviders)
    ? Array.from(
        new Set(authProviders.map((p) => clampString(p, 40)).filter(Boolean))
      ).slice(0, 10)
    : [];

  const payload = {
    uid,
    fullName: safeName.length >= 2 ? safeName : 'TARZOSPHERE Customer',
    email: safeEmail,
    phone: safePhoneNumber,
    phoneNumber: safePhoneNumber,
    photoURL: safePhotoURL,
    authProviders: safeProviders,
    address: '',
    city: '',
    state: '',
    pincode: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const userRef = doc(db, USERS_COLLECTION, uid);
    await runTransaction(db, async (transaction) => {
      const existingSnap = await transaction.get(userRef);
      if (existingSnap.exists()) {
        return;
      }
      transaction.set(userRef, payload);
    });
    const createdSnap = await getDoc(userRef);
    return createdSnap.exists() ? createdSnap.data() : payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Ensure a Firestore profile exists for an authenticated Firebase user and
 * gently sync newly linked providers/contact info without overwriting custom profile edits.
 */
export async function ensureUserProfile(firebaseUser, fallbackFullName = '') {
  if (!firebaseUser?.uid) return null;
  const uid = firebaseUser.uid;

  if (inFlightProfileEnsures.has(uid)) {
    return inFlightProfileEnsures.get(uid);
  }

  const ensurePromise = (async () => {
    const existing = await getUserProfile(uid);
    const liveProviders = getAuthProviderIds(firebaseUser);
    const liveEmail = clampString(firebaseUser.email, 150);
    const livePhoneNumber = clampString(firebaseUser.phoneNumber, 20);
    const livePhotoURL = clampString(firebaseUser.photoURL, 600);

    if (existing) {
      const existingProviders = Array.isArray(existing.authProviders)
        ? existing.authProviders
        : [];
      const mergedProviders = Array.from(
        new Set([...existingProviders, ...liveProviders])
      ).slice(0, 10);

      const syncPatch = {};
      if (mergedProviders.join(',') !== existingProviders.join(',')) {
        syncPatch.authProviders = mergedProviders;
      }
      if (!existing.email && liveEmail) {
        syncPatch.email = liveEmail;
      }
      if (!existing.phoneNumber && livePhoneNumber) {
        syncPatch.phoneNumber = livePhoneNumber;
      }
      if (!existing.phone && livePhoneNumber) {
        syncPatch.phone = livePhoneNumber;
      }
      if (!existing.photoURL && livePhotoURL) {
        syncPatch.photoURL = livePhotoURL;
      }

      if (Object.keys(syncPatch).length > 0) {
        try {
          await updateDoc(doc(db, USERS_COLLECTION, uid), {
            ...syncPatch,
            updatedAt: serverTimestamp(),
          });
          const refreshed = await getUserProfile(uid);
          return refreshed || { ...existing, ...syncPatch };
        } catch {
          return existing;
        }
      }
      return existing;
    }

    const derivedName =
      clampString(fallbackFullName, 100) ||
      clampString(firebaseUser.displayName, 100) ||
      clampString(firebaseUser.email?.split('@')[0], 100) ||
      (livePhoneNumber ? `Customer ${livePhoneNumber.slice(-4)}` : 'TARZOSPHERE Customer');

    return createUserProfile({
      uid,
      fullName: derivedName.length >= 2 ? derivedName : 'TARZOSPHERE Customer',
      email: liveEmail,
      phoneNumber: livePhoneNumber,
      photoURL: livePhotoURL,
      authProviders: liveProviders,
    });
  })();

  inFlightProfileEnsures.set(uid, ensurePromise);
  try {
    return await ensurePromise;
  } finally {
    inFlightProfileEnsures.delete(uid);
  }
}

/**
 * Sync auth-linked metadata (providers, email, phoneNumber, photoURL) onto users/{uid}
 * after account linking without altering shipping address or createdAt.
 */
export async function syncAuthMetadata(uid, firebaseUser) {
  if (!uid || !firebaseUser) return null;
  const path = `${USERS_COLLECTION}/${uid}`;
  try {
    const existing = await getUserProfile(uid);
    if (!existing) {
      return ensureUserProfile(firebaseUser);
    }

    const liveProviders = getAuthProviderIds(firebaseUser);
    const mergedProviders = Array.from(
      new Set([...(existing.authProviders || []), ...liveProviders])
    ).slice(0, 10);

    const patch = {
      authProviders: mergedProviders,
      updatedAt: serverTimestamp(),
    };
    const liveEmail = clampString(firebaseUser.email, 150);
    const livePhone = clampString(firebaseUser.phoneNumber, 20);
    const livePhoto = clampString(firebaseUser.photoURL, 600);

    if (liveEmail && !existing.email) patch.email = liveEmail;
    if (livePhone) {
      patch.phoneNumber = livePhone;
      if (!existing.phone) patch.phone = livePhone;
    }
    if (livePhoto && !existing.photoURL) patch.photoURL = livePhoto;

    await updateDoc(doc(db, USERS_COLLECTION, uid), patch);
    const updatedSnap = await getDoc(doc(db, USERS_COLLECTION, uid));
    return updatedSnap.exists() ? updatedSnap.data() : existing;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Update mutable customer profile fields in users/{uid}.
 */
export async function updateUserProfile(uid, updates) {
  if (!uid) {
    throw new Error('User ID is required to update profile.');
  }
  const path = `${USERS_COLLECTION}/${uid}`;

  const sanitizedUpdates = {
    fullName: clampString(updates.fullName, 100),
    email: clampString(updates.email, 150),
    phone: clampString(updates.phone, 20),
    address: clampString(updates.address, 250),
    city: clampString(updates.city, 80),
    state: clampString(updates.state, 80),
    pincode: clampString(updates.pincode, 15),
    updatedAt: serverTimestamp(),
  };

  if (updates.phoneNumber !== undefined) {
    sanitizedUpdates.phoneNumber = clampString(updates.phoneNumber, 20);
  }
  if (updates.photoURL !== undefined) {
    sanitizedUpdates.photoURL = clampString(updates.photoURL, 600);
  }
  if (Array.isArray(updates.authProviders)) {
    sanitizedUpdates.authProviders = Array.from(
      new Set(updates.authProviders.map((p) => clampString(p, 40)).filter(Boolean))
    ).slice(0, 10);
  }

  try {
    await updateDoc(doc(db, USERS_COLLECTION, uid), sanitizedUpdates);
    const updatedSnap = await getDoc(doc(db, USERS_COLLECTION, uid));
    return updatedSnap.exists() ? updatedSnap.data() : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
