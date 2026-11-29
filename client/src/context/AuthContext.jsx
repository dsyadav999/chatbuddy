import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  ADMIN_BOOTSTRAP_EMAIL,
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  sanitizeDisplayName,
  sanitizePhotoUrl,
} from '../firebase.js';

const AuthContext = createContext(null);

function mapFirebaseAuthError(err, fallback = 'Authentication failed.') {
  switch (err?.code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing login.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Please allow popups and try again.';
    case 'auth/cancelled-popup-request':
      return 'Sign-in request was cancelled. Please try again.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled yet in Firebase Console (Authentication -> Sign-in method).';
    default:
      return err?.message || fallback;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [pendingVerificationUser, setPendingVerificationUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const profileUnsubRef = useRef(null);

  const stopProfileListener = useCallback(() => {
    if (profileUnsubRef.current) {
      profileUnsubRef.current();
      profileUnsubRef.current = null;
    }
  }, []);

  const setPresenceOnline = useCallback(async (uid, online) => {
    if (!uid) return;
    try {
      await updateDoc(doc(db, 'userProfiles', uid), {
        isOnline: Boolean(online),
        lastSeen: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (auth.currentUser?.uid === uid) {
        console.warn('Presence update warning:', err?.message || err);
      }
    }
  }, []);

  const syncAuthenticatedUser = useCallback(
    async (firebaseUser) => {
      stopProfileListener();

      if (!firebaseUser) {
        setUser(null);
        setPendingVerificationUser(null);
        setLoading(false);
        return;
      }

      if (!firebaseUser.email) {
        await signOut(auth);
        setUser(null);
        setPendingVerificationUser(null);
        setAuthError('An account email is required to sign in.');
        setLoading(false);
        return;
      }

      if (!firebaseUser.emailVerified) {
        setUser(null);
        setPendingVerificationUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName || '',
        });
        setLoading(false);
        return;
      }

      setPendingVerificationUser(null);

      const uid = firebaseUser.uid;
      const isBootstrapAdmin =
        firebaseUser.email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL;
      const displayName = sanitizeDisplayName(
        firebaseUser.displayName,
        firebaseUser.email
      );
      const photoURL = sanitizePhotoUrl(firebaseUser.photoURL);

      try {
        const profileRef = doc(db, 'userProfiles', uid);
        const privateRef = doc(db, 'userPrivate', uid);
        const adminRef = doc(db, 'admins', uid);

        let profileSnap;
        try {
          profileSnap = await getDoc(profileRef);
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `userProfiles/${uid}`);
        }

        let privateSnap;
        try {
          privateSnap = await getDoc(privateRef);
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `userPrivate/${uid}`);
        }

        if (!profileSnap.exists()) {
          const batch = writeBatch(db);
          const profilePayload = {
            uid,
            name: displayName,
            ...(photoURL ? { photoURL } : {}),
            role: isBootstrapAdmin ? 'admin' : 'user',
            isActive: true,
            isOnline: true,
            messageCount: 0,
            lastSeen: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          batch.set(profileRef, profilePayload);

          batch.set(privateRef, {
            uid,
            email: firebaseUser.email,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          if (isBootstrapAdmin) {
            batch.set(adminRef, {
              uid,
              grantedBy: uid,
              createdAt: serverTimestamp(),
            });
          }

          try {
            await batch.commit();
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, `userProfiles/${uid}`);
          }
        } else {
          const existing = profileSnap.data();
          if (existing.isActive === false) {
            await signOut(auth);
            setUser(null);
            setAuthError('Your account has been deactivated by an administrator.');
            setLoading(false);
            return;
          }

          const batch = writeBatch(db);
          const profileUpdates = {
            name: firebaseUser.displayName ? displayName : existing.name || displayName,
            ...(photoURL ? { photoURL } : {}),
            isOnline: true,
            lastSeen: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (isBootstrapAdmin && existing.role !== 'admin') {
            profileUpdates.role = 'admin';
          }
          batch.update(profileRef, profileUpdates);

          if (!privateSnap.exists()) {
            batch.set(privateRef, {
              uid,
              email: firebaseUser.email,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else if (privateSnap.data()?.email !== firebaseUser.email) {
            batch.update(privateRef, {
              email: firebaseUser.email,
              updatedAt: serverTimestamp(),
            });
          }

          if (isBootstrapAdmin) {
            let adminSnap;
            try {
              adminSnap = await getDoc(adminRef);
            } catch (err) {
              handleFirestoreError(err, OperationType.GET, `admins/${uid}`);
            }
            if (!adminSnap.exists()) {
              batch.set(adminRef, {
                uid,
                grantedBy: uid,
                createdAt: serverTimestamp(),
              });
            }
          }

          try {
            await batch.commit();
          } catch (err) {
            handleFirestoreError(err, OperationType.WRITE, `userProfiles/${uid}`);
          }
        }

        profileUnsubRef.current = onSnapshot(
          profileRef,
          async (snap) => {
            if (!snap.exists()) return;
            const data = snap.data();
            if (data.isActive === false) {
              await signOut(auth);
              setUser(null);
              setAuthError('Your account has been deactivated by an administrator.');
              setLoading(false);
              return;
            }
            setAuthError('');
            setUser({
              ...data,
              _id: data.uid,
              email: firebaseUser.email,
            });
            setLoading(false);
          },
          (err) => {
            handleFirestoreError(err, OperationType.GET, `userProfiles/${uid}`);
          }
        );
      } catch (err) {
        console.error('Auth synchronization error:', err);
        setAuthError(
          err?.message?.startsWith('{')
            ? 'Unable to initialize your profile due to permissions.'
            : err?.message || 'Authentication failed.'
        );
        setLoading(false);
      }
    },
    [stopProfileListener]
  );

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser) => {
      syncAuthenticatedUser(firebaseUser);
    });

    return () => {
      stopProfileListener();
      unsubscribeAuth();
    };
  }, [syncAuthenticatedUser, stopProfileListener]);

  // Keep presence accurate across tab focus and page close
  useEffect(() => {
    const uid = user?.uid;
    if (!uid) return undefined;

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setPresenceOnline(uid, false);
      } else if (document.visibilityState === 'visible') {
        setPresenceOnline(uid, true);
      }
    };

    const handlePageHide = () => {
      setPresenceOnline(uid, false);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [user?.uid, setPresenceOnline]);

  const loginWithGoogle = useCallback(async () => {
    setAuthError('');
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      return credential.user;
    } catch (err) {
      const friendly = mapFirebaseAuthError(err, 'Unable to sign in with Google.');
      setAuthError(friendly);
      throw new Error(friendly);
    }
  }, []);

  const loginWithEmail = useCallback(async (email, password) => {
    setAuthError('');
    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      return credential.user;
    } catch (err) {
      const friendly = mapFirebaseAuthError(err, 'Unable to sign in.');
      setAuthError(friendly);
      throw new Error(friendly);
    }
  }, []);

  const registerWithEmail = useCallback(async (name, email, password) => {
    setAuthError('');
    try {
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      const cleanName = sanitizeDisplayName(name, email);
      await updateProfile(credential.user, { displayName: cleanName });
      await sendEmailVerification(credential.user);
      setPendingVerificationUser({
        uid: credential.user.uid,
        email: credential.user.email,
        displayName: cleanName,
      });
      return credential.user;
    } catch (err) {
      const friendly = mapFirebaseAuthError(err, 'Registration failed.');
      setAuthError(friendly);
      throw new Error(friendly);
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) {
      throw new Error('No pending account found.');
    }
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      throw new Error(
        mapFirebaseAuthError(err, 'Unable to resend verification email.')
      );
    }
  }, []);

  const refreshVerificationStatus = useCallback(async () => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    if (auth.currentUser.emailVerified) {
      await syncAuthenticatedUser(auth.currentUser);
      return true;
    }
    return false;
  }, [syncAuthenticatedUser]);

  const sendPasswordReset = useCallback(async (email) => {
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (err) {
      throw new Error(
        mapFirebaseAuthError(err, 'Unable to send password reset email.')
      );
    }
  }, []);

  const updateDisplayName = useCallback(
    async (rawName) => {
      const current = auth.currentUser;
      if (!current) throw new Error('You must be signed in.');

      const trimmed = String(rawName || '').trim().replace(/\s+/g, ' ');
      if (trimmed.length < 2 || trimmed.length > 50) {
        throw new Error('Display name must be between 2 and 50 characters.');
      }

      await updateProfile(current, { displayName: trimmed });
      try {
        await updateDoc(doc(db, 'userProfiles', current.uid), {
          name: trimmed,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `userProfiles/${current.uid}`
        );
      }
    },
    []
  );

  const logout = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (uid && auth.currentUser?.emailVerified) {
      await setPresenceOnline(uid, false);
    }
    stopProfileListener();
    await signOut(auth);
    setPendingVerificationUser(null);
    setUser(null);
  }, [setPresenceOnline, stopProfileListener]);

  const value = useMemo(
    () => ({
      user,
      pendingVerificationUser,
      loading,
      authError,
      isAuthenticated: Boolean(user && user.isActive !== false),
      loginWithGoogle,
      loginWithEmail,
      registerWithEmail,
      resendVerificationEmail,
      refreshVerificationStatus,
      sendPasswordReset,
      updateDisplayName,
      logout,
      clearAuthError: () => setAuthError(''),
    }),
    [
      user,
      pendingVerificationUser,
      loading,
      authError,
      loginWithGoogle,
      loginWithEmail,
      registerWithEmail,
      resendVerificationEmail,
      refreshVerificationStatus,
      sendPasswordReset,
      updateDisplayName,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
