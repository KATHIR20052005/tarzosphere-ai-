import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithPhoneNumber,
  RecaptchaVerifier,
  linkWithPopup,
  linkWithCredential,
  linkWithPhoneNumber,
  EmailAuthProvider,
  getAdditionalUserInfo,
  signOut,
  updateProfile,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, googleProvider } from '../firebase/config';
import {
  ensureUserProfile,
  getUserProfile,
  updateUserProfile,
  syncAuthMetadata,
  getAuthProviderIds,
} from '../services/userService';
import { checkUserAdminAccess } from '../services/adminService';
import { useToast } from './ToastContext';

const AuthContext = createContext(null);

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId || '';
export const FIREBASE_AUTH_PROVIDERS_URL = FIREBASE_PROJECT_ID
  ? `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`
  : 'https://console.firebase.google.com/';
export const FIREBASE_AUTH_SETTINGS_URL = FIREBASE_PROJECT_ID
  ? `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`
  : 'https://console.firebase.google.com/';

/**
 * Translate Firebase Auth error codes into safe, clear messages plus optional
 * actionable setup instructions for administrators when a console provider
 * or domain setting is still pending. Never leaks secrets or internal traces.
 */
export function getAuthErrorInfo(error, context = {}) {
  const code = error?.code || '';
  const hostname =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : '';
  const methodHint = context.method === 'phone' ? 'Phone' : 'Email/Password';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code,
        message: 'Incorrect email or password. Please check your credentials and try again.',
        setupGuide: null,
      };
    case 'auth/invalid-email':
      return {
        code,
        message: 'Please enter a valid email address.',
        setupGuide: null,
      };
    case 'auth/email-already-in-use':
      return {
        code,
        message:
          'An account with this email already exists. Try signing in or using Google Sign-In.',
        setupGuide: null,
      };
    case 'auth/weak-password':
      return {
        code,
        message:
          'Password is too weak. Please choose at least 8 characters with letters and numbers.',
        setupGuide: null,
      };
    case 'auth/user-disabled':
      return {
        code,
        message: 'This account has been disabled. Please contact TARZOSPHERE support.',
        setupGuide: null,
      };
    case 'auth/too-many-requests':
      return {
        code,
        message: 'Too many attempts. Please wait a few minutes before trying again.',
        setupGuide: null,
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: 'Google sign-in popup was closed before completing.',
        setupGuide: null,
      };
    case 'auth/popup-blocked':
      return {
        code,
        message: 'Your browser blocked the sign-in popup. Please allow popups for this site.',
        setupGuide: null,
      };
    case 'auth/account-exists-with-different-credential':
      return {
        code,
        message:
          'An account already exists with this email using a different sign-in method. Sign in with your original method, then link accounts from your Profile.',
        setupGuide: null,
      };
    case 'auth/credential-already-in-use':
      return {
        code,
        message: 'This sign-in method is already linked to another account.',
        setupGuide: null,
      };
    case 'auth/provider-already-linked':
      return {
        code,
        message: 'This sign-in method is already connected to your account.',
        setupGuide: null,
      };
    case 'auth/requires-recent-login':
      return {
        code,
        message: 'Please sign out and sign back in to complete this security action.',
        setupGuide: null,
      };
    case 'auth/invalid-phone-number':
      return {
        code,
        message:
          'Please enter a valid mobile number including country code (e.g., +91 9876543210).',
        setupGuide: null,
      };
    case 'auth/missing-phone-number':
      return {
        code,
        message: 'Please enter your mobile number.',
        setupGuide: null,
      };
    case 'auth/invalid-verification-code':
      return {
        code,
        message:
          'The OTP entered is invalid. Please double-check the 6-digit code and try again.',
        setupGuide: null,
      };
    case 'auth/code-expired':
    case 'auth/session-expired':
      return {
        code,
        message: 'This OTP has expired. Please tap Resend OTP to receive a new code.',
        setupGuide: null,
      };
    case 'auth/captcha-check-failed':
    case 'auth/invalid-app-credential':
    case 'auth/missing-app-credential':
    case 'auth/app-not-authorized':
      return {
        code,
        message:
          'Security verification (reCAPTCHA) could not validate this domain. Please refresh and try again.',
        setupGuide: {
          title: 'Check Authorized Domains & reCAPTCHA',
          projectId: FIREBASE_PROJECT_ID,
          linkUrl: FIREBASE_AUTH_SETTINGS_URL,
          linkLabel: 'Open Firebase Authorized Domains',
          steps: [
            `Open Firebase Console → Authentication → Settings → Authorized domains for project "${FIREBASE_PROJECT_ID}".`,
            hostname
              ? `Ensure "${hostname}" is listed under Authorized domains.`
              : 'Ensure this app hostname is listed under Authorized domains.',
            'Refresh the page and try sending the OTP again.',
          ],
        },
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        message:
          'This website domain is not yet authorized for Google Sign-In. You can use Email & Password now, or authorize this domain below.',
        setupGuide: {
          title: 'Add Authorized Domain in Firebase Console',
          projectId: FIREBASE_PROJECT_ID,
          linkUrl: FIREBASE_AUTH_SETTINGS_URL,
          linkLabel: 'Open Authorized Domains Settings',
          copyDomain: hostname,
          steps: [
            `Open Firebase Console → Authentication → Settings → Authorized domains for project "${FIREBASE_PROJECT_ID}".`,
            hostname
              ? `Click "Add domain" and paste: ${hostname} (without https://)`
              : 'Click "Add domain" and add the current app hostname (without https://).',
            'Save, reload this page, and try Google Sign-In again.',
          ],
        },
      };
    case 'auth/billing-not-enabled':
      return {
        code,
        message:
          'Live SMS sending requires the Firebase Blaze plan, or you can add test phone numbers in Firebase Console.',
        setupGuide: {
          title: 'Enable SMS Sending or Add Test Numbers',
          projectId: FIREBASE_PROJECT_ID,
          linkUrl: FIREBASE_AUTH_PROVIDERS_URL,
          linkLabel: 'Open Phone Sign-In Settings',
          steps: [
            `Open Firebase Console → Authentication → Sign-in method → Phone for project "${FIREBASE_PROJECT_ID}".`,
            'For free testing without billing, expand "Phone numbers for testing" and add a number (e.g. +91 9876543210) with a 6-digit OTP code.',
            'To deliver real SMS OTPs to customers, upgrade the Firebase project to the Blaze plan.',
          ],
        },
      };
    case 'auth/quota-exceeded':
      return {
        code,
        message:
          'SMS OTP quota exceeded for today. Please try again later or use Email/Google sign-in.',
        setupGuide: null,
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message: `${methodHint} sign-in is not enabled yet in Firebase Console.`,
        setupGuide: {
          title: `Enable ${methodHint} Sign-In in Firebase Console`,
          projectId: FIREBASE_PROJECT_ID,
          linkUrl: FIREBASE_AUTH_PROVIDERS_URL,
          linkLabel: 'Open Sign-In Providers in Firebase Console',
          steps: [
            `Open project "${FIREBASE_PROJECT_ID}" → Authentication → Sign-in method.`,
            context.method === 'phone'
              ? 'Click "Add new provider" → select "Phone" → toggle Enable → click Save.'
              : 'Click "Add new provider" → select "Email/Password" → toggle Enable → click Save.',
            ...(context.method === 'phone'
              ? [
                  `In Authentication → Settings → Authorized domains, ensure "${
                    hostname || 'this app domain'
                  }" is added.`,
                  'Optional (free testing): Add test phone numbers under Phone → "Phone numbers for testing".',
                ]
              : []),
            'Return here and try again — OTP/login will work immediately once enabled.',
          ],
        },
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'Network error. Please check your internet connection and try again.',
        setupGuide: null,
      };
    default:
      return {
        code,
        message: error?.message || 'Authentication failed. Please try again.',
        setupGuide: null,
      };
  }
}

/**
 * Backwards-compatible plain string helper used across Profile and Auth views.
 */
export function getAuthErrorMessage(error, context = {}) {
  return getAuthErrorInfo(error, context).message;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const recaptchaRef = useRef(null);
  const recaptchaContainerRef = useRef('');
  const { showToast } = useToast();

  const clearRecaptcha = useCallback(() => {
    if (recaptchaRef.current) {
      try {
        recaptchaRef.current.clear();
      } catch {
        // Ignore cleanup errors if DOM node already unmounted
      }
      recaptchaRef.current = null;
      recaptchaContainerRef.current = '';
    }
    if (typeof document !== 'undefined') {
      const containerIds = ['recaptcha-container', 'profile-recaptcha-container'];
      containerIds.forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = '';
      });
    }
  }, []);

  const getOrCreateRecaptcha = useCallback(
    (containerId) => {
      const containerEl = document.getElementById(containerId);
      if (!containerEl) {
        throw new Error('Security verification container is not ready. Please try again.');
      }

      if (recaptchaRef.current && recaptchaContainerRef.current !== containerId) {
        clearRecaptcha();
      }

      if (!recaptchaRef.current) {
        containerEl.innerHTML = '';
        try {
          auth.useDeviceLanguage();
        } catch {
          // Ignore if unavailable
        }
        recaptchaRef.current = new RecaptchaVerifier(auth, containerId, {
          size: 'invisible',
          callback: () => {
            // reCAPTCHA solved automatically before SMS dispatch
          },
          'expired-callback': () => {
            clearRecaptcha();
          },
        });
        recaptchaContainerRef.current = containerId;
      }

      return recaptchaRef.current;
    },
    [clearRecaptcha]
  );

  useEffect(() => {
    return () => clearRecaptcha();
  }, [clearRecaptcha]);

  const loadOrCreateProfile = useCallback(async (firebaseUser, fallbackFullName = '') => {
    if (!firebaseUser) {
      setUserProfile(null);
      return null;
    }
    try {
      const profile = await ensureUserProfile(firebaseUser, fallbackFullName);
      setUserProfile(profile);
      return profile;
    } catch (err) {
      console.error('Failed to load customer profile:', err);
      return null;
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        const [, adminStatus] = await Promise.all([
          loadOrCreateProfile(firebaseUser),
          checkUserAdminAccess(firebaseUser).catch(() => false),
        ]);
        setIsAdmin(Boolean(adminStatus));
      } else {
        setUserProfile(null);
        setIsAdmin(false);
      }
      setAuthLoading(false);
    });

    return () => unsubscribe();
  }, [loadOrCreateProfile]);

  // -------------------------------------------------------------------------
  // A. Google Sign-In
  // -------------------------------------------------------------------------
  const loginWithGoogle = async () => {
    const credential = await signInWithPopup(auth, googleProvider);
    const profile = await ensureUserProfile(credential.user);
    setUserProfile(profile);
    showToast(
      `Signed in as ${profile?.fullName || credential.user.displayName || credential.user.email}`,
      'success'
    );
    return credential.user;
  };

  // -------------------------------------------------------------------------
  // B. Email & Password Authentication + Password Reset
  // -------------------------------------------------------------------------
  const signupWithEmail = async ({ fullName, email, password }) => {
    const cleanName = String(fullName || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();

    const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    if (cleanName) {
      await updateProfile(credential.user, { displayName: cleanName });
    }
    const profile = await ensureUserProfile(credential.user, cleanName);
    setUser(credential.user);
    setUserProfile(profile);
    showToast(`Account created! Welcome, ${cleanName || cleanEmail}.`, 'success');
    return credential.user;
  };

  const loginWithEmail = async ({ email, password }) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const credential = await signInWithEmailAndPassword(auth, cleanEmail, password);
    const profile = await ensureUserProfile(credential.user);
    setUserProfile(profile);
    showToast(
      `Signed in as ${profile?.fullName || credential.user.displayName || credential.user.email}`,
      'success'
    );
    return credential.user;
  };

  const resetPassword = async (email) => {
    const cleanEmail = String(email || '').trim().toLowerCase();
    await sendPasswordResetEmail(auth, cleanEmail);
    showToast('Password reset link sent to your email.', 'success');
  };

  // -------------------------------------------------------------------------
  // C. Phone Number OTP Authentication (Real Firebase SMS + reCAPTCHA)
  // -------------------------------------------------------------------------
  const sendPhoneOtp = async (phoneE164, containerId = 'recaptcha-container') => {
    const cleanPhone = String(phoneE164 || '').trim();
    try {
      const verifier = getOrCreateRecaptcha(containerId);
      const confirmationResult = await signInWithPhoneNumber(auth, cleanPhone, verifier);
      showToast(`OTP sent to ${cleanPhone}`, 'success');
      return confirmationResult;
    } catch (error) {
      clearRecaptcha();
      throw error;
    }
  };

  const verifyPhoneOtp = async (confirmationResult, otpCode, fullName = '') => {
    if (!confirmationResult) {
      throw new Error('OTP session not found. Please request a new code.');
    }
    const cleanCode = String(otpCode || '').trim();
    const cleanName = String(fullName || '').trim();
    const credential = await confirmationResult.confirm(cleanCode);
    const additionalInfo = getAdditionalUserInfo(credential);
    const isNewUser = Boolean(additionalInfo?.isNewUser);

    if (cleanName.length >= 2 && (isNewUser || !credential.user.displayName)) {
      await updateProfile(credential.user, { displayName: cleanName }).catch(() => {});
    }

    const profile = await ensureUserProfile(credential.user, cleanName);
    setUser(credential.user);
    setUserProfile(profile);
    clearRecaptcha();
    showToast(
      isNewUser
        ? `Account created! Verified ${credential.user.phoneNumber || 'mobile number'}.`
        : `Signed in with ${credential.user.phoneNumber || 'mobile number'}.`,
      'success'
    );
    return { user: credential.user, isNewUser };
  };

  // -------------------------------------------------------------------------
  // D. Account Linking (Authenticated Customers)
  // -------------------------------------------------------------------------
  const linkGoogleAccount = async () => {
    if (!auth.currentUser) {
      throw new Error('Sign in first to link Google.');
    }
    const result = await linkWithPopup(auth.currentUser, googleProvider);
    await result.user.reload();
    const synced = await syncAuthMetadata(result.user.uid, auth.currentUser);
    setUser(auth.currentUser);
    if (synced) setUserProfile(synced);
    showToast('Google account linked successfully.', 'success');
    return auth.currentUser;
  };

  const linkEmailPasswordAccount = async ({ email, password }) => {
    if (!auth.currentUser) {
      throw new Error('Sign in first to link Email & Password.');
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cred = EmailAuthProvider.credential(cleanEmail, password);
    const result = await linkWithCredential(auth.currentUser, cred);
    await result.user.reload();
    const synced = await syncAuthMetadata(result.user.uid, auth.currentUser);
    setUser(auth.currentUser);
    if (synced) setUserProfile(synced);
    showToast('Email & Password linked to your account.', 'success');
    return auth.currentUser;
  };

  const sendPhoneLinkOtp = async (phoneE164, containerId = 'profile-recaptcha-container') => {
    if (!auth.currentUser) {
      throw new Error('Sign in first to link a phone number.');
    }
    const cleanPhone = String(phoneE164 || '').trim();
    try {
      const verifier = getOrCreateRecaptcha(containerId);
      const confirmationResult = await linkWithPhoneNumber(
        auth.currentUser,
        cleanPhone,
        verifier
      );
      showToast(`Verification OTP sent to ${cleanPhone}`, 'success');
      return confirmationResult;
    } catch (error) {
      clearRecaptcha();
      throw error;
    }
  };

  const verifyPhoneLinkOtp = async (confirmationResult, otpCode) => {
    if (!confirmationResult) {
      throw new Error('OTP session not found. Please request a new code.');
    }
    const result = await confirmationResult.confirm(String(otpCode || '').trim());
    await result.user.reload();
    const synced = await syncAuthMetadata(result.user.uid, auth.currentUser);
    setUser(auth.currentUser);
    if (synced) setUserProfile(synced);
    clearRecaptcha();
    showToast('Mobile number linked to your account.', 'success');
    return auth.currentUser;
  };

  // -------------------------------------------------------------------------
  // E. Session & Profile Management
  // -------------------------------------------------------------------------
  const logout = async () => {
    clearRecaptcha();
    await signOut(auth);
    setUser(null);
    setUserProfile(null);
    setIsAdmin(false);
    showToast('You have been logged out.', 'info');
  };

  const refreshProfile = async () => {
    if (!user?.uid) return null;
    const fresh = await getUserProfile(user.uid);
    if (fresh) {
      setUserProfile(fresh);
    }
    return fresh;
  };

  const saveProfile = async (updates) => {
    if (!user?.uid) {
      throw new Error('You must be signed in to update your profile.');
    }
    const updated = await updateUserProfile(user.uid, {
      ...updates,
      email: user.email || updates.email || userProfile?.email || '',
    });
    if (updates.fullName && updates.fullName.trim() !== user.displayName) {
      await updateProfile(user, { displayName: updates.fullName.trim() }).catch(() => {});
    }
    setUserProfile(updated);
    showToast('Profile details updated.', 'success');
    return updated;
  };

  const linkedProviders = getAuthProviderIds(user);

  const value = {
    user,
    userProfile,
    linkedProviders,
    isAdmin,
    authLoading,
    loginWithGoogle,
    signupWithEmail,
    loginWithEmail,
    resetPassword,
    sendPhoneOtp,
    verifyPhoneOtp,
    linkGoogleAccount,
    linkEmailPasswordAccount,
    sendPhoneLinkOtp,
    verifyPhoneLinkOtp,
    clearRecaptcha,
    logout,
    refreshProfile,
    saveProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
