import { FormEvent, lazy, Suspense, useEffect, useState } from 'react';
import { onlineAvailable } from '../online/config';
import type { GameKind } from '../online/table';
import type { CardKind } from '../cards/types';
import { GuideButton } from './Guide';
import { navigate, saveName, savedName } from './nav';

const ChessGuideButton = lazy(() => import('./chess/ChessGuide').then((m) => ({ default: m.ChessGuideButton })));

const TOTAL_OPTIONS = [5, 10, 15, 20, 30]; // phút
const PER_MOVE_OPTIONS = [0, 30, 60, 90, 120]; // giây, 0 = không giới hạn
const INC_OPTIONS = [0, 2, 5, 10]; // giây

const CARD_PICKS: [CardKind, string, string, string][] = [
  ['poker', 'A♠', 'Poker', "Texas Hold'em, 2–6 người"],
  ['blackjack', '21', 'Blackjack', 'Đấu với nhà cái, 1–5 người'],
  ['sam', '2♥', 'Sâm Lốc', '10 lá, 2–5 người'],
];

/** Màn hình đầu tiên: chọn chơi cờ tướng hay cờ vua. */

type ErrAt = 'name' | 'create' | 'join';
export function GamePicker() {
  return (
    <div className="app home">
      <header>
        <h1>Chơi cờ và bài online</h1>
        <span className="subtitle">Chọn trò bạn muốn chơi</span>
      </header>
      <h2 className="picker-group">Cờ</h2>
      <div className="game-picker">
        <button className="game-card" onClick={() => navigate({ page: 'lobby', game: 'xiangqi' })}>
          <span className="game-icon xiangqi" aria-hidden="true">
            帥
          </span>
          <span className="game-name">Cờ Tướng</span>
          <span className="muted">Bàn 9×10, sông và cung tướng</span>
        </button>
        <button className="game-card" onClick={() => navigate({ page: 'lobby', game: 'chess' })}>
          <span className="game-icon chess" aria-hidden="true">
            {'♚\uFE0E'}
          </span>
          <span className="game-name">Cờ Vua</span>
          <span className="muted">Bàn 8×8, luật quốc tế</span>
        </button>
      </div>
      <h2 className="picker-group">Bài</h2>
      <div className="game-picker cards3">
        {CARD_PICKS.map(([kind, icon, name, desc]) => (
          <button key={kind} className="game-card" onClick={() => navigate({ page: 'lobby', game: kind })}>
            <span className={`game-icon card-icon ${kind}`} aria-hidden="true">
              {icon}
            </span>
            <span className="game-name">{name}</span>
            <span className="muted">{desc}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

const GAME_TEXT: Record<GameKind, { title: string; name: string; newbie: string; guide: string }> = {
  xiangqi: {
    title: 'Cờ Tướng Online',
    name: 'cờ tướng',
    newbie: 'Xem nhanh cách đi từng quân, khi nào hòa và khi nào bị xử thua.',
    guide: 'Mới chơi cờ tướng?',
  },
  chess: {
    title: 'Cờ Vua Online',
    name: 'cờ vua',
    newbie: 'Xem nhanh cách đi từng quân, nhập thành, bắt qua đường, phong cấp và khi nào hòa.',
    guide: 'Mới chơi cờ vua?',
  },
};

export function Home({ game }: { game: GameKind }) {
  const text = GAME_TEXT[game];
  const [name, setName] = useState(savedName);
  const [total, setTotal] = useState(10);
  const [perMove, setPerMove] = useState(60);
  const [inc, setInc] = useState(0);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setErrorState] = useState<{ at: ErrAt; msg: string } | null>(null);
  const setError = (msg: string, at: ErrAt = 'name') => setErrorState(msg ? { at, msg } : null);
  const errorFor = (at: ErrAt) => (error?.at === at ? <p className="error" role="alert">{error.msg}</p> : null);

  // Tải sẵn hướng dẫn cờ vua để nút "Xem hướng dẫn" không bị mờ lúc đầu.
  useEffect(() => {
    if (game === 'chess') import('./chess/ChessGuide').catch(() => {});
  }, [game]);

  useEffect(() => {
    if (!onlineAvailable) return;
    // Dọn các phòng bỏ hoang (không có máy chủ riêng nên trình duyệt làm việc này).
    import('../online/room').then((m) => m.cleanupAbandonedRooms()).catch(() => {});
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
      const { createRoom } = await import('../online/room');
      const c = await createRoom({ game, totalMs: total * 60_000, perMoveMs: perMove * 1000, incMs: inc * 1000 });
      navigate({ page: 'room', code: c });
    } catch (err) {
      setError(`Không tạo được phòng: ${(err as Error).message}`, 'create');
      setBusy(false);
    }
  }

  async function onJoin(e: FormEvent) {
    e.preventDefault();
    if (!needName()) return;
    const { normalizeCode, isValidCode, roomExists } = await import('../online/room');
    const c = normalizeCode(code);
    if (!isValidCode(c)) {
      setError('Mã phòng gồm 6 ký tự', 'join');
      return;
    }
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

  return (
    <div className="app home">
      <header>
        <button className="link" onClick={() => navigate({ page: 'home' })}>
          ← Chọn trò chơi
        </button>
        <h1>{text.title}</h1>
        <span className="subtitle">Tạo phòng, gửi mã cho bạn bè, vào chơi hoặc xem</span>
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
          {!onlineAvailable && (
            <p className="note">Chế độ online chưa được bật (trang chưa cấu hình Firebase). Vẫn chơi được trên một máy.</p>
          )}
          {errorFor('name')}
        </section>

        <form className="card" onSubmit={onCreate}>
          <h2>Tạo phòng {text.name} mới</h2>
          <label className="field">
            <span>Thời gian mỗi bên</span>
            <select value={total} onChange={(e) => setTotal(Number(e.target.value))}>
              {TOTAL_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m} phút
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Tối đa mỗi nước</span>
            <select value={perMove} onChange={(e) => setPerMove(Number(e.target.value))}>
              {PER_MOVE_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s === 0 ? 'Không giới hạn' : `${s} giây`}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Cộng thêm sau mỗi nước</span>
            <select value={inc} onChange={(e) => setInc(Number(e.target.value))}>
              {INC_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s === 0 ? 'Không cộng' : `${s} giây`}
                </option>
              ))}
            </select>
          </label>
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
            <input
              className="code-input"
              value={code}
              maxLength={8}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                if (error?.at === 'join') setError('');
              }}
              placeholder="VD: K7PX2M"
            />
          </label>
          {errorFor('join')}
          <div className="actions">
            <button className="primary" disabled={busy || !onlineAvailable}>
              Vào phòng
            </button>
          </div>
        </form>

        <section className="card">
          <h2>Chơi trên một máy</h2>
          <p className="muted">Hai người ngồi cùng một máy, không cần mạng.</p>
          <div className="actions">
            <button onClick={() => navigate({ page: 'local', game })}>Chơi một máy</button>
          </div>
        </section>

        <section className="card">
          <h2>{text.guide}</h2>
          <p className="muted">{text.newbie}</p>
          <div className="actions">
            {game === 'chess' ? (
              <Suspense fallback={<button aria-busy="true">Xem hướng dẫn</button>}>
                <ChessGuideButton label="Xem hướng dẫn" />
              </Suspense>
            ) : (
              <GuideButton label="Xem hướng dẫn" />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
