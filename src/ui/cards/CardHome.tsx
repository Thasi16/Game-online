import { FormEvent, useEffect, useState } from 'react';
import { onlineAvailable } from '../../online/config';
import type { CardKind } from '../../cards/types';
import { CARD_GAMES, newCardTable, sitDown } from '../../cards/table';
import { navigate, saveName, savedName } from '../nav';
import { CardGuideButton } from './CardGuide';


type ErrAt = 'name' | 'create' | 'join';
export const CARD_TEXT: Record<CardKind, { title: string; name: string; newbie: string }> = {
  poker: { title: 'Poker Online', name: 'poker', newbie: "Thứ tự mạnh yếu các bộ bài, cách cược và chia pot trong Texas Hold'em." },
  blackjack: { title: 'Blackjack Online', name: 'blackjack', newbie: 'Cách tính điểm, khi nào nên rút, gấp đôi, tách bài và cách nhà cái chơi.' },
  sam: { title: 'Sâm Lốc Online', name: 'sâm lốc', newbie: 'Các bộ bài được đánh, chặt 2, báo sâm, báo 1, tới trắng và cách tính tiền.' },
};

const TURN_OPTIONS = [20, 30, 45, 60]; // giây
const LOCAL_BOTS: Record<CardKind, number> = { poker: 3, blackjack: 2, sam: 3 };

export default function CardHome({ kind }: { kind: CardKind }) {
  const text = CARD_TEXT[kind];
  const def = CARD_GAMES[kind];
  const [name, setName] = useState(savedName);
  const [turn, setTurn] = useState(30);
  const [code, setCode] = useState('');
  const [bots, setBots] = useState(LOCAL_BOTS[kind]);
  const [busy, setBusy] = useState(false);
  const [error, setErrorState] = useState<{ at: ErrAt; msg: string } | null>(null);
  const setError = (msg: string, at: ErrAt = 'name') => setErrorState(msg ? { at, msg } : null);
  const errorFor = (at: ErrAt) => (error?.at === at ? <p className="error" role="alert">{error.msg}</p> : null);

  useEffect(() => {
    if (!onlineAvailable) return;
    import('../../online/room').then((m) => m.cleanupAbandonedRooms()).catch(() => {});
  }, []);

  function needName(): string | null {
    const n = name.trim();
    if (!n) {
      setError('Hãy nhập tên trước');
      return null;
    }
    saveName(n);
    return n;
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!needName()) return;
    setBusy(true);
    setError('');
    try {
      const n = name.trim();
      const [{ createRoom }, { cardTableRaw }, { ensureUser }] = await Promise.all([
        import('../../online/room'),
        import('../../cards/online'),
        import('../../online/firebase'),
      ]);
      // Người tạo phòng được xếp ngồi luôn ghế đầu tiên.
      const uid = await ensureUser();
      const table = sitDown(newCardTable(kind, turn * 1000), 0, { uid, name: n });
      const c = await createRoom({ game: kind, totalMs: 0, perMoveMs: turn * 1000, incMs: 0 }, cardTableRaw(table));
      navigate({ page: 'room', code: c });
    } catch (err) {
      setError(`Không tạo được phòng: ${(err as Error).message}`, 'create');
      setBusy(false);
    }
  }

  async function onJoin(e: FormEvent) {
    e.preventDefault();
    if (!needName()) return;
    const { normalizeCode, isValidCode, roomExists } = await import('../../online/room');
    const c = normalizeCode(code);
    if (!isValidCode(c)) return setError('Mã phòng gồm 6 ký tự', 'join');
    setBusy(true);
    setError('');
    try {
      if (!(await roomExists(c))) {
        setError(`Không có phòng ${c}. Kiểm tra lại mã, hoặc phòng đã bị xoá vì mọi người đã rời.`, 'join');
        setBusy(false);
        return;
      }
      navigate({ page: 'room', code: c });
    } catch (err) {
      setError(`Không vào được phòng: ${(err as Error).message}`, 'join');
      setBusy(false);
    }
  }

  function playLocal() {
    const n = name.trim() || 'Bạn';
    saveName(n);
    try {
      localStorage.setItem(`bai:${kind}:so-may`, String(bots));
      localStorage.removeItem(`bai:${kind}:ban`);
    } catch {
      // bỏ qua
    }
    navigate({ page: 'local', game: kind });
  }

  const botChoices = Array.from({ length: def.maxPlayers - 1 }, (_, i) => i + 1).filter((b) => b + 1 >= def.minPlayers || kind === 'blackjack');

  return (
    <div className="app home">
      <header>
        <button className="link" onClick={() => navigate({ page: 'home' })}>
          ← Chọn trò chơi
        </button>
        <h1>{text.title}</h1>
        <span className="subtitle">Chơi với máy, hoặc tạo phòng và gửi mã cho bạn bè</span>
      </header>

      <div className="home-grid">
        <section className="card">
          <label className="field">
            <span>Tên của bạn</span>
            <input value={name} maxLength={24} onChange={(e) => {
                setName(e.target.value);
                if (error?.at === 'name') setError('');
              }} placeholder="Ví dụ: Duy" />
          </label>
          <p className="muted small">Mỗi người bắt đầu với 1000 chip ảo. Hết chip thì được nạp lại 1000 ở ván sau.</p>
          {errorFor('name')}
        </section>

        <section className="card">
          <h2>Chơi với máy</h2>
          <label className="field">
            <span>Số máy cùng bàn</span>
            <select value={bots} onChange={(e) => setBots(Number(e.target.value))}>
              {(kind === 'blackjack' ? [0, ...botChoices] : botChoices).map((b) => (
                <option key={b} value={b}>
                  {b === 0 ? 'Chỉ mình tôi với nhà cái' : `${b} máy`}
                </option>
              ))}
            </select>
          </label>
          <div className="actions">
            <button className="primary" onClick={playLocal}>
              Chơi ngay
            </button>
            {hasSaved(kind) && <button onClick={() => navigate({ page: 'local', game: kind })}>Chơi tiếp bàn cũ</button>}
          </div>
        </section>

        <form className="card" onSubmit={onCreate}>
          <h2>Tạo phòng {text.name} mới</h2>
          <label className="field">
            <span>Thời gian mỗi lượt</span>
            <select value={turn} onChange={(e) => setTurn(Number(e.target.value))}>
              {TURN_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s} giây
                </option>
              ))}
            </select>
          </label>
          <p className="muted small">
            Tối đa {def.maxPlayers} người ngồi bàn{kind === 'blackjack' ? ' (nhà cái là máy)' : ''}, người đến sau xem. Ghế trống có thể thêm máy.
          </p>
          {!onlineAvailable && <p className="note">Chế độ online chưa được bật.</p>}
          {errorFor('create')}
          <div className="actions">
            <button className="primary" disabled={busy || !onlineAvailable}>
              Tạo phòng
            </button>
          </div>
        </form>

        <form className="card" onSubmit={onJoin}>
          <h2>Vào phòng có sẵn</h2>
          <label className="field">
            <span>Mã phòng</span>
            <input className="code-input" value={code} maxLength={8} onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                if (error?.at === 'join') setError('');
              }} placeholder="VD: K7PX2M" />
          </label>
          {errorFor('join')}
          <div className="actions">
            <button className="primary" disabled={busy || !onlineAvailable}>
              Vào phòng
            </button>
          </div>
        </form>

        <section className="card">
          <h2>Mới chơi {text.name}?</h2>
          <p className="muted">{text.newbie}</p>
          <div className="actions">
            <CardGuideButton kind={kind} label="Xem hướng dẫn" />
          </div>
        </section>
      </div>
    </div>
  );
}

function hasSaved(kind: CardKind): boolean {
  try {
    return !!localStorage.getItem(`bai:${kind}:ban`);
  } catch {
    return false;
  }
}
