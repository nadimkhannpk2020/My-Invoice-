import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  setPersistence,
} from 'firebase/auth';
import {
  Firestore,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
} from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyBU12d40qND8uNXYN4SIpra9wQcpVhlYMo',
  authDomain: 'my-invoice-831f1.firebaseapp.com',
  projectId: 'my-invoice-831f1',
  storageBucket: 'my-invoice-831f1.firebasestorage.app',
  messagingSenderId: '28188096512',
  appId: '1:28188096512:web:a0c4d60c19514fbdfd40e5',
};

const existingDefault = getApps().find((a) => a.name === '[DEFAULT]');
export const firebaseApp: FirebaseApp = existingDefault ?? initializeApp(firebaseConfig);

export const auth = getAuth(firebaseApp);

// Keep Email/Password session persisted across browser reloads and Android Capacitor restarts
setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore persistence errors in restricted private-mode contexts
});

function createOfflinePersistentFirestore(app: FirebaseApp): Firestore {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    try {
      return initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentSingleTabManager({ forceOwnership: false }),
        }),
      });
    } catch {
      return getFirestore(app);
    }
  }
}

export const db: Firestore = createOfflinePersistentFirestore(firebaseApp);
