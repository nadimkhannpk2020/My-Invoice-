import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  User,
} from 'firebase/auth';
import { auth } from '../firebase';

const LOCAL_MODE_STORAGE_KEY = 'my_invoice_auth_local_mode_v1';

interface AuthContextValue {
  user: User | null;
  authLoading: boolean;
  localMode: boolean;
  authPromptOpen: boolean;
  isAuthenticated: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  continueOffline: () => void;
  openAuthPrompt: () => void;
  closeAuthPrompt: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support for help.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please check and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please Sign In instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'auth/network-request-failed':
      return 'No internet connection. Check your network or tap Continue Offline / Local Mode.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled in Firebase Console yet.';
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'Authentication failed. Please try again.';
  }
}

function readStoredLocalMode(): boolean {
  try {
    return localStorage.getItem(LOCAL_MODE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [localMode, setLocalMode] = useState<boolean>(readStoredLocalMode);
  const [authPromptOpen, setAuthPromptOpen] = useState<boolean>(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthLoading(false);
      if (firebaseUser) {
        setLocalMode(false);
        setAuthPromptOpen(false);
        try {
          localStorage.removeItem(LOCAL_MODE_STORAGE_KEY);
        } catch {
          // ignore storage restrictions
        }
      }
    });
    return () => unsub();
  }, []);

  const signIn = async (email: string, password: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) throw new Error('Please enter your email address.');
    if (!password) throw new Error('Please enter your password.');
    try {
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  };

  const signUp = async (email: string, password: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) throw new Error('Please enter your email address.');
    if (password.length < 6) {
      throw new Error('Password must be at least 6 characters long.');
    }
    try {
      await createUserWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  };

  const resetPassword = async (email: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) throw new Error('Please enter your email address first.');
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  };

  const logout = async () => {
    await signOut(auth);
    setLocalMode(false);
    setAuthPromptOpen(false);
    try {
      localStorage.removeItem(LOCAL_MODE_STORAGE_KEY);
    } catch {
      // ignore storage restrictions
    }
  };

  const continueOffline = () => {
    setLocalMode(true);
    setAuthPromptOpen(false);
    try {
      localStorage.setItem(LOCAL_MODE_STORAGE_KEY, 'true');
    } catch {
      // ignore storage restrictions
    }
  };

  const openAuthPrompt = () => {
    setAuthPromptOpen(true);
  };

  const closeAuthPrompt = () => {
    setAuthPromptOpen(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        localMode,
        authPromptOpen,
        isAuthenticated: Boolean(user),
        signIn,
        signUp,
        resetPassword,
        logout,
        continueOffline,
        openAuthPrompt,
        closeAuthPrompt,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
