/**
 * Bàn bài online: lưu cả bàn dưới dạng một chuỗi JSON ở rooms/{MÃ}/table/j
 * (Firebase bỏ các giá trị null và mảng rỗng, lưu chuỗi thì không phải chuẩn hoá lại).
 */
import { ref, runTransaction, serverTimestamp, set } from 'firebase/database';
import { ensureUser, firebase, serverNow } from '../online/firebase';
import type { CardTable } from './table';

export function parseCardTable(raw: unknown): CardTable | null {
  const j = (raw as { j?: unknown } | null)?.j;
  if (typeof j !== 'string') return null;
  try {
    return JSON.parse(j) as CardTable;
  } catch {
    return null;
  }
}

export function cardTableRaw(t: CardTable): { j: string } {
  return { j: JSON.stringify(t) };
}

/** Sửa bàn bài trong transaction. `fn` trả về bàn mới hoặc null nếu không đổi; lỗi được ném lại. */
export async function cardAction(code: string, fn: (t: CardTable, now: number) => CardTable | null): Promise<boolean> {
  await ensureUser();
  let error: unknown = null;
  const tableRef = ref(firebase().db, `rooms/${code}/table`);
  const res = await runTransaction(tableRef, (raw) => {
    error = null;
    if (raw === null) return null;
    const t = parseCardTable(raw);
    if (!t) return undefined;
    try {
      const next = fn(t, serverNow());
      return next ? cardTableRaw(next) : undefined;
    } catch (e) {
      error = e;
      return undefined;
    }
  });
  if (error) throw error;
  if (res.committed) set(ref(firebase().db, `rooms/${code}/touchedAt`), serverTimestamp()).catch(() => {});
  return res.committed;
}
