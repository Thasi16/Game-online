/**
 * Cấu hình Firebase (không kèm thư viện Firebase, để trang chủ tải nhanh).
 *
 * Cấu hình web của Firebase không phải bí mật: nó luôn nằm công khai trong trang web.
 * Dữ liệu được bảo vệ bằng luật truy cập trong `database.rules.json`.
 * Có thể ghi đè bằng biến môi trường VITE_FIREBASE_* (vd khi chạy thử với dự án khác).
 */
import type { FirebaseOptions } from 'firebase/app';

const env = import.meta.env;

/** Dùng bộ giả lập Firebase trên máy (để kiểm thử), bật bằng VITE_FIREBASE_EMULATOR=1. */
export const useEmulator = env.VITE_FIREBASE_EMULATOR === '1';

/** Cấu hình dự án Firebase thật của trang. */
const PROJECT_CONFIG: FirebaseOptions = {
  apiKey: '',
  authDomain: '',
  databaseURL: '',
  projectId: '',
  appId: '',
};

function readConfig(): FirebaseOptions | null {
  if (useEmulator) {
    return { apiKey: 'demo-key', projectId: 'demo-co-tuong', databaseURL: 'http://127.0.0.1:9000?ns=demo-co-tuong' };
  }
  const cfg: FirebaseOptions = {
    apiKey: env.VITE_FIREBASE_API_KEY || PROJECT_CONFIG.apiKey,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || PROJECT_CONFIG.authDomain,
    databaseURL: env.VITE_FIREBASE_DATABASE_URL || PROJECT_CONFIG.databaseURL,
    projectId: env.VITE_FIREBASE_PROJECT_ID || PROJECT_CONFIG.projectId,
    appId: env.VITE_FIREBASE_APP_ID || PROJECT_CONFIG.appId,
  };
  return cfg.apiKey && cfg.databaseURL ? cfg : null;
}

export const config = readConfig();

/** Trang đã được cấu hình Firebase chưa (chưa thì chỉ chơi được trên một máy). */
export const onlineAvailable = config !== null;

