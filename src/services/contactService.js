import {
  collection,
  doc,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../firebase/config';

const CONTACT_COLLECTION = 'contactMessages';

function clampString(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

/**
 * Persist a contact inquiry message to Firestore contactMessages/{messageId}.
 */
export async function submitContactMessage({ name, email, subject, message, userId = null }) {
  const newRef = doc(collection(db, CONTACT_COLLECTION));
  const path = `${CONTACT_COLLECTION}/${newRef.id}`;

  const payload = {
    name: clampString(name, 100),
    email: clampString(email, 150),
    subject: clampString(subject, 150),
    message: clampString(message, 2000),
    userId: userId ? clampString(userId, 128) : null,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(newRef, payload);
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
