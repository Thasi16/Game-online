/**
 * Thao tác phòng chơi trên Firebase Realtime Database.
 *
 * Cấu trúc dữ liệu:
 *   rooms/{MÃ}  = { createdAt, touchedAt, settings, members: {uid: Member}, table: Table }
 *   chats/{MÃ}  = { pushId: ChatMessage }   (tách riêng để mở phòng không phải tải cả lịch sử chat)
 *
 * Mọi thay đổi bàn chơi chạy trong transaction với các hàm thuần của `table.ts`.
 */
import {
  DataSnapshot,
  get,
  limitToFirst,
  onDisconnect,
  onValue,
  orderByChild,
  push,
  query,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  update,
  endAt,
} from 'firebase/database';
import { ensureUser, firebase, serverNow } from './firebase';
import { ActionError, MemberInfo, RECONNECT_MS, RoomSettings, Table, isPlaying, normalizeTable, sideOf, standUp } from './table';

export interface Member extends MemberInfo {
  name: string;
  joinedAt: number;
}

export interface Room {
  code: string;
  createdAt: number;
  settings: RoomSettings;
  members: Record<string, Member>;
  table: Table;
  /** Dữ liệu bàn chưa chuẩn hoá (phòng chơi bài lưu dạng khác). */
  rawTable: unknown;
}

export interface ChatMessage {
  id: string;
  uid: string;
  name: string;
  text: string;
  at: number;
}

export const CHAT_MAX = 300;
export const NAME_MAX = 24;

/** Bỏ các chữ dễ nhầm (0/O, 1/I/L). */
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LEN = 6;

export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN);
}

export function isValidCode(code: string): boolean {
  return code.length === CODE_LEN && [...code].every((c) => CODE_CHARS.includes(c));
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LEN));
  return [...bytes].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

const roomRef = (code: string, path = '') => ref(firebase().db, `rooms/${code}${path ? '/' + path : ''}`);

export function parseRoom(code: string, snap: DataSnapshot): Room | null {
  const v = snap.val();
  if (!v || !v.settings) return null;
  const members: Record<string, Member> = {};
  for (const [uid, m] of Object.entries((v.members ?? {}) as Record<string, Partial<Member>>)) {
    members[uid] = { name: m.name ?? '?', online: !!m.online, lastSeen: m.lastSeen ?? 0, joinedAt: m.joinedAt ?? 0 };
  }
  return {
    code,
    createdAt: v.createdAt ?? 0,
    settings: {
      game: (['chess', 'poker', 'blackjack', 'sam'] as const).find((g) => g === v.settings.game) ?? 'xiangqi',
      totalMs: v.settings.totalMs,
      perMoveMs: v.settings.perMoveMs ?? 0,
      incMs: v.settings.incMs ?? 0,
    },
    members,
    table: normalizeTable(v.table),
    rawTable: v.table ?? null,
  };
}

/** Tạo phòng mới với mã ngẫu nhiên chưa dùng. */
export async function createRoom(settings: RoomSettings, table: object = { gameNo: 0 }): Promise<string> {
  await ensureUser();
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = randomCode();
    const res = await runTransaction(
      roomRef(code),
      (cur) => {
        if (cur !== null) return undefined; // mã đã có người dùng: thử mã khác
        const now = serverNow();
        return { createdAt: now, touchedAt: now, settings, table };
      },
      { applyLocally: false },
    );
    if (res.committed) return code;
  }
  throw new ActionError('Không tạo được phòng, hãy thử lại');
}

export async function roomExists(code: string): Promise<boolean> {
  await ensureUser();
  const snap = await get(roomRef(code, 'settings'));
  return snap.exists();
}

/**
 * Vào phòng: ghi tên mình vào danh sách thành viên và đăng ký "khi mất kết nối thì đánh dấu offline".
 * Tự ghi lại trạng thái online mỗi khi kết nối lại. Trả về hàm hủy theo dõi kết nối.
 */
export async function enterRoom(code: string, name: string): Promise<() => void> {
  const uid = await ensureUser();
  const { db } = firebase();
  const me = roomRef(code, `members/${uid}`);
  const existing = await get(me);
  const joinedAt = existing.val()?.joinedAt ?? serverNow();
  return onValue(ref(db, '.info/connected'), async (snap) => {
    if (snap.val() !== true) return;
    // Phòng có thể vừa bị xoá trong lúc mất mạng: không tạo lại phòng "ma".
    if (!(await get(roomRef(code, 'settings'))).exists()) return;
    await set(me, { name, online: true, lastSeen: serverTimestamp(), joinedAt });
    await onDisconnect(me).update({ online: false, lastSeen: serverTimestamp() });
    await set(roomRef(code, 'touchedAt'), serverTimestamp());
  });
}

/** Đánh dấu mình mất kết nối (vd chuyển sang trang khác khi đang chơi): còn 60 giây để quay lại. */
export async function markOffline(code: string): Promise<void> {
  const uid = await ensureUser();
  await update(roomRef(code, `members/${uid}`), { online: false, lastSeen: serverTimestamp() });
}

/** Rời phòng hẳn. Nếu là người cuối cùng thì xoá luôn phòng và chat. */
export async function leaveRoom(code: string): Promise<void> {
  const uid = await ensureUser();
  const me = roomRef(code, `members/${uid}`);
  // Đang ngồi chờ (chưa vào ván) thì nhường ghế luôn.
  await tableAction(code, (t) => (!isPlaying(t) && sideOf(t, uid) ? standUp(t, uid) : null)).catch(() => {});
  await onDisconnect(me).cancel();
  await remove(me);
  const snap = await get(roomRef(code, 'members'));
  const others = Object.values((snap.val() ?? {}) as Record<string, Member>);
  if (!others.some((m) => m.online)) await deleteRoom(code);
}

function deleteRoom(code: string): Promise<void> {
  return update(ref(firebase().db), { [`rooms/${code}`]: null, [`chats/${code}`]: null });
}

/**
 * Chạy một thay đổi bàn chơi trong transaction. `fn` trả về bàn mới, hoặc null nếu không đổi gì;
 * ném ActionError nếu thao tác không hợp lệ (lỗi đó được ném lại cho người gọi).
 */
export async function tableAction(code: string, fn: (t: Table, now: number) => Table | null): Promise<boolean> {
  await ensureUser();
  let error: unknown = null;
  const res = await runTransaction(roomRef(code, 'table'), (raw) => {
    error = null;
    if (raw === null) return null; // chưa có dữ liệu trong bộ nhớ đệm: Firebase sẽ gọi lại với dữ liệu thật
    try {
      const next = fn(normalizeTable(raw), serverNow());
      if (next === null) return undefined;
      return JSON.parse(JSON.stringify(next));
    } catch (e) {
      error = e;
      return undefined;
    }
  });
  if (error) throw error;
  if (res.committed) set(roomRef(code, 'touchedAt'), serverTimestamp()).catch(() => {});
  return res.committed;
}

export async function sendChat(code: string, name: string, text: string): Promise<void> {
  const uid = await ensureUser();
  const clean = text.trim().slice(0, CHAT_MAX);
  if (!clean) return;
  await push(ref(firebase().db, `chats/${code}`), { uid, name, text: clean, at: serverTimestamp() });
}

/**
 * Dọn phòng bỏ hoang (mọi người đều đã tắt trình duyệt mà không bấm "Rời phòng").
 * Không có máy chủ riêng nên việc này do trình duyệt của người dùng làm khi mở trang chủ.
 * Phòng còn người online thì được "chạm" lại để lần sau không phải kiểm tra.
 */
export async function cleanupAbandonedRooms(): Promise<void> {
  await ensureUser();
  const now = serverNow();
  const stale = query(ref(firebase().db, 'rooms'), orderByChild('touchedAt'), endAt(now - 2 * RECONNECT_MS), limitToFirst(20));
  const snap = await get(stale);
  const jobs: Promise<unknown>[] = [];
  snap.forEach((child) => {
    const code = child.key!;
    const members = Object.values((child.child('members').val() ?? {}) as Record<string, Member>);
    const alive = members.some((m) => m.online || now - (m.lastSeen ?? 0) < 2 * RECONNECT_MS);
    jobs.push(alive ? set(roomRef(code, 'touchedAt'), serverTimestamp()) : deleteRoom(code));
  });
  await Promise.allSettled(jobs);
}
