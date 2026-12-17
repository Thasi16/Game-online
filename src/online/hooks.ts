import { useEffect, useState } from 'react';
import { limitToLast, onValue, query, ref } from 'firebase/database';
import { ensureUser, firebase, serverNow } from './firebase';
import { ChatMessage, Room, parseRoom } from './room';

/** Theo dõi dữ liệu phòng. undefined = đang tải, null = không có phòng. */
export function useRoom(code: string, uid: string | null): Room | null | undefined {
  const [room, setRoom] = useState<Room | null | undefined>(undefined);
  useEffect(() => {
    if (!uid) return;
    return onValue(
      ref(firebase().db, `rooms/${code}`),
      (snap) => setRoom(parseRoom(code, snap)),
      () => setRoom(null),
    );
  }, [code, uid]);
  return room;
}

export function useChat(code: string, uid: string | null): ChatMessage[] {
  const [msgs, setMsgs] = useState<ChatMessage[]>([]);
  useEffect(() => {
    if (!uid) return;
    return onValue(query(ref(firebase().db, `chats/${code}`), limitToLast(100)), (snap) => {
      const out: ChatMessage[] = [];
      snap.forEach((c) => {
        const v = c.val();
        out.push({ id: c.key!, uid: v.uid, name: v.name, text: v.text, at: v.at ?? 0 });
      });
      setMsgs(out);
    });
  }, [code, uid]);
  return msgs;
}

export function useUid(): { uid: string | null; error: string } {
  const [uid, setUid] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    ensureUser().then(setUid, (e) => setError((e as Error).message));
  }, []);
  return { uid, error };
}

/** Giờ máy chủ, cập nhật đều đặn để đồng hồ chạy. */
export function useServerNow(intervalMs = 250): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
