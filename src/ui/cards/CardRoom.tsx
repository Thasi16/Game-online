import { useEffect, useRef, useState } from 'react';
import type { ChatMessage, Room } from '../../online/room';
import { leaveRoom } from '../../online/room';
import { cardAction, parseCardTable } from '../../cards/online';
import { CARD_GAMES, RECONNECT_MS, due, handIdx, inHand, seatOf, standUp } from '../../cards/table';
import { CardError, cryptoRng } from '../../cards/cards';
import type { CardKind } from '../../cards/types';
import { Chat } from '../Chat';
import { Modal, SoundToggle } from '../shared';
import { CardTableView, Change } from './CardTableView';
import { CARD_TEXT } from './CardHome';
import { CardGuideButton } from './CardGuide';

interface Props {
  room: Room;
  uid: string;
  name: string;
  chat: ChatMessage[];
  now: number;
  /** Rời phòng: chuyển trang ngay, `job` (dọn ghế, rời phòng) chạy nền. */
  onLeave: (job: () => Promise<unknown>) => void;
}

/** Phòng chơi bài online. */
export function CardRoomScreen({ room, uid, name, chat, now, onLeave }: Props) {
  const { code, members } = room;
  const table = parseCardTable(room.rawTable);
  const kind = room.settings.game as CardKind;
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(''), 4000);
    return () => clearTimeout(t);
  }, [error]);

  async function send(fn: Change) {
    try {
      await cardAction(code, fn);
    } catch (e) {
      setError(e instanceof CardError ? e.message : `Lỗi kết nối: ${(e as Error).message}`);
    }
  }

  // Trọng tài chung: ai trong phòng cũng có thể cho máy đánh, xử hết giờ, mất kết nối, chia ván mới.
  const busy = useRef(false);
  const last = useRef(0);
  useEffect(() => {
    // Chỉ làm trọng tài khi mình đã có tên trong phòng (tránh xếp mình ra khỏi ghế lúc vừa tạo phòng).
    if (!table || !members[uid] || busy.current || now - last.current < 600) return;
    if (!due(table, members, now, cryptoRng)) return;
    busy.current = true;
    last.current = now;
    cardAction(code, (t, n) => due(t, members, n, cryptoRng))
      .catch(() => {})
      .finally(() => (busy.current = false));
  }, [now, table, members, code, uid]);

  if (!table) return <p className="app">Dữ liệu bàn bị hỏng.</p>;

  const playingMe = inHand(table) && handIdx(table, uid) >= 0;

  function leave() {
    if (playingMe && !confirmLeave) return setConfirmLeave(true);
    const seated = seatOf(table!, uid) >= 0 && !playingMe;
    onLeave(async () => {
      if (seated) await cardAction(code, (t) => standUp(t, uid)).catch(() => {});
      await leaveRoom(code);
    });
  }

  async function copyLink() {
    const url = `${location.origin}/?phong=${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      prompt('Sao chép link này gửi cho bạn bè:', url);
    }
  }

  const away = (id: string) => {
    const m = members[id];
    if (!m) return 0;
    if (m.online) return null;
    return Math.max(0, RECONNECT_MS - (now - m.lastSeen));
  };

  const def = CARD_GAMES[kind];
  const people = Object.entries(members).filter(([, m]) => m.online);

  return (
    <div className="app room cards-app">
      <header>
        <button className="link" onClick={leave}>
          ← Rời phòng
        </button>
        <h1>
          Phòng <span className="room-code">{code}</span>
        </h1>
        <button className="copy" onClick={copyLink}>
          {copied ? 'Đã chép link!' : 'Sao chép link mời'}
        </button>
        <span className="subtitle">
          {CARD_TEXT[kind].title.replace(' Online', '')} · {room.settings.perMoveMs / 1000} giây mỗi lượt · tối đa {def.maxPlayers} người
        </span>
        <CardGuideButton kind={kind} className="link guide-link" />
      </header>
      <main>
        <section className="felt-area">
          {error && <p className="error">{error}</p>}
          <CardTableView table={table} me={uid} myName={name} now={now} send={send} away={away} />
        </section>
        <aside className="panel">
          {seatOf(table, uid) < 0 && <p className="note">Bạn đang xem. Bấm "Ngồi vào" ở ghế trống để chơi từ ván sau.</p>}
          <div className="actions">
            <SoundToggle />
          </div>
          <div className="members">
            <h3>Trong phòng ({people.length})</h3>
            <ul>
              {people.map(([id, m]) => {
                const seated = seatOf(table, id) >= 0;
                return (
                  <li key={id}>
                    {m.name}
                    {id === uid && ' (bạn)'}
                    <span className="role">{seated ? 'chơi' : 'xem'}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <Chat code={code} name={name} uid={uid} messages={chat} />
        </aside>
      </main>
      {confirmLeave && (
        <Modal title="Rời phòng giữa ván?" onClose={() => setConfirmLeave(false)}>
          <p>Bạn đang trong ván. Rời phòng thì máy sẽ tự bỏ bài / dằn / bỏ lượt thay bạn.</p>
          <div className="actions">
            <button className="primary" onClick={leave}>
              Rời phòng
            </button>
            <button onClick={() => setConfirmLeave(false)}>Ở lại</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
