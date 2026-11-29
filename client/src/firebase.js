import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const ADMIN_BOOTSTRAP_EMAIL = 'officialdsyadav999@gmail.com';

export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  DIRECT_KEY_MAX: 260,
  USER_NAME_MIN: 2,
  USER_NAME_MAX: 50,
  PHOTO_URL_MAX: 500,
  CHAT_NAME_MIN: 1,
  CHAT_NAME_MAX: 80,
  MESSAGE_MIN: 1,
  MESSAGE_MAX: 2000,
};

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid || null,
      email: auth.currentUser?.email || null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId || null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();

export function isValidFirestoreId(value) {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= BLUEPRINT_LIMITS.ID_MAX &&
    BLUEPRINT_LIMITS.ID_PATTERN.test(value)
  );
}

export function sanitizeDisplayName(rawName, email = '') {
  const fallback = String(email || '').split('@')[0] || 'Classmate';
  let cleaned = String(rawName || fallback).trim().replace(/\s+/g, ' ');
  if (cleaned.length < BLUEPRINT_LIMITS.USER_NAME_MIN) {
    cleaned = `${cleaned} User`.trim();
  }
  if (cleaned.length < BLUEPRINT_LIMITS.USER_NAME_MIN) {
    cleaned = 'Classmate';
  }
  return cleaned.slice(0, BLUEPRINT_LIMITS.USER_NAME_MAX);
}

export function sanitizePhotoUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > BLUEPRINT_LIMITS.PHOTO_URL_MAX) return null;
  return trimmed;
}

export function sanitizeGroupName(rawName) {
  const cleaned = String(rawName || '').trim().replace(/\s+/g, ' ');
  return cleaned.slice(0, BLUEPRINT_LIMITS.CHAT_NAME_MAX);
}

export function sanitizeMessageContent(rawContent) {
  return String(rawContent || '').trim().slice(0, BLUEPRINT_LIMITS.MESSAGE_MAX);
}

export function getTodayDateKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
