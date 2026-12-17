/** Kết nối Firebase (Realtime Database + đăng nhập ẩn danh). */
import { FirebaseApp, initializeApp } from 'firebase/app';
import { Auth, connectAuthEmulator, getAuth, onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import { Database, connectDatabaseEmulator, getDatabase, onValue, ref } from 'firebase/database';

import { config, useEmulator } from './config';

export { onlineAvailable } from './config';

interface Fb {
  app: FirebaseApp;
  auth: Auth;
  db: Database;
}

let fb: Fb | null = null;
let serverOffset = 0;

export function firebase(): Fb {
  if (fb) return fb;
  if (!config) throw new Error('Chưa cấu hình Firebase');
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = getDatabase(app);
  if (useEmulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
  }
  onValue(ref(db, '.info/serverTimeOffset'), (s) => {
    serverOffset = Number(s.val()) || 0;
  });
  fb = { app, auth, db };
  return fb;
}

/** Giờ máy chủ ước tính (ms), dùng cho đồng hồ để mọi máy cùng thấy một giờ. */
export function serverNow(): number {
  return Date.now() + serverOffset;
}

let uidPromise: Promise<string> | null = null;

/** Mã người dùng ẩn danh, giữ nguyên trên trình duyệt này (để vào lại phòng sau khi mất kết nối). */
export function ensureUser(): Promise<string> {
  if (uidPromise) return uidPromise;
  const { auth } = firebase();
  uidPromise = new Promise<string>((resolve, reject) => {
    const stop = onAuthStateChanged(auth, (user) => {
      if (user) {
        stop();
        resolve(user.uid);
      }
    });
    auth.authStateReady().then(() => {
      if (!auth.currentUser) signInAnonymously(auth).catch((e) => {
        stop();
        uidPromise = null;
        reject(e);
      });
    });
  });
  return uidPromise;
}
