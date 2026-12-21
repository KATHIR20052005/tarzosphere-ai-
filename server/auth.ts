import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { Request, Response, NextFunction } from 'express';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

const OWNER_ADMIN_EMAIL = 'elangkathirs0@gmail.com';

if (getApps().length === 0) {
  initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

export const adminAuth = getAuth();
export const adminDb = getFirestore(firebaseConfig.firestoreDatabaseId);

export interface AuthenticatedRequest extends Request {
  verifiedUser?: {
    uid: string;
    email?: string;
    emailVerified?: boolean;
    phoneNumber?: string;
    isAdmin: boolean;
  };
}

function extractBearerToken(req: Request): string {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return '';
  return authHeader.slice('Bearer '.length).trim();
}

async function resolveAdminFlag(decoded: {
  uid: string;
  email?: string;
  email_verified?: boolean;
}): Promise<boolean> {
  const email = (decoded.email || '').toLowerCase();
  if (decoded.email_verified === true && email === OWNER_ADMIN_EMAIL) {
    return true;
  }
  try {
    const adminDoc = await adminDb.collection('admins').doc(decoded.uid).get();
    return adminDoc.exists;
  } catch {
    return false;
  }
}

/**
 * Cryptographically verifies any signed-in Firebase user's ID token.
 * Works on every Firebase project (no IAM role required).
 */
export async function verifyUserToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        error: 'Authentication required. Please sign in to continue with payment.',
      });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase();
    const isOwnerAdmin =
      decoded.email_verified === true && email === OWNER_ADMIN_EMAIL;

    req.verifiedUser = {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: decoded.email_verified,
      phoneNumber: decoded.phone_number,
      isAdmin: isOwnerAdmin,
    };
    return next();
  } catch (err) {
    console.error('Token verification failed:', err instanceof Error ? err.message : err);
    return res.status(401).json({
      error: 'Invalid or expired sign-in session. Please sign in again.',
    });
  }
}

/**
 * Cryptographically verifies Firebase ID token from Authorization Bearer header
 * and enforces store administrator access.
 */
export async function verifyAdminToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        error: 'Authentication required. Please sign in as an admin to use this tool.',
      });
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const isAdmin = await resolveAdminFlag(decoded);

    if (!isAdmin) {
      return res.status(403).json({
        error: 'Admin access required. This AI tool is restricted to store administrators.',
      });
    }

    req.verifiedUser = {
      uid: decoded.uid,
      email: decoded.email,
      emailVerified: decoded.email_verified,
      phoneNumber: decoded.phone_number,
      isAdmin: true,
    };
    return next();
  } catch (err) {
    console.error('Token verification failed:', err instanceof Error ? err.message : err);
    return res.status(401).json({
      error: 'Invalid or expired sign-in session. Please sign in again.',
    });
  }
}
