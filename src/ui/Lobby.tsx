/** Khung sảnh dùng chung cho cả 5 trò: tranh, tên người chơi, tạo phòng, vào phòng bằng mã. */
import { FormEvent, ReactNode, useEffect, useId, useState } from 'react';
import { onlineAvailable } from '../online/config';
import { GameArt } from './art';
import { Icon } from './icons';
import { AnyGame, navigate, saveName, savedName } from './nav';

export const GAME_INFO: Record<AnyGame, { name: string; players: string; desc: string }> = {
  xiangqi: { name: 'Cờ Tướng', players: '2 người', desc: 'Bàn 9×10, có sông và cung tướng' },
  chess: { name: 'Cờ Vua', players: '2 người', desc: 'Bàn 8×8, luật quốc tế' },
  poker: { name: 'Poker', players: '2–6 người', desc: "Texas Hold'em, có máy chơi cùng" },
  blackjack: { name: 'Blackjack', players: '1–5 người', desc: 'Đấu với nhà cái, ai gần 21 hơn' },
  sam: { name: 'Sâm Lốc', players: '2–5 người', desc: '10 lá, ai hết bài trước thì thắng' },
};

type ErrAt = 'name' | 'create' | 'join';

/** Trạng thái và thao tác chung của sảnh. */
export function useLobby() {
  const [name, setNameState] = useState(savedName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ at: ErrAt; msg: string } | null>(null);
  const clear = (at: ErrAt) => setError((e) => (e?.at === at ? null : e));

  useEffect(() => {
    if (!onlineAvailable) return;
    // Dọn các phòng bỏ hoang (không có máy chủ riêng nên trình duyệt làm việc này).
    import('../online/room').then((m) => m.cleanupAbandonedRooms()).catch(() => {});
  }, []);

  function needName(): string | null {
    const n = name.trim();
    if (!n) {
      setError({ at: 'name', msg: 'Hãy nhập tên trước' });
      document.getElementById('ten-nguoi-choi')?.focus();
      return null;
    }
    saveName(n);
    return n;
  }

  /** `make` tạo phòng và trả về mã. */
  async function create(make: (name: string) => Promise<string>) {
    const n = needName();
    if (!n) return;
    setBusy(true);
    setError(null);
    try {
      navigate({ page: 'room', code: await make(n) });
    } catch (err) {
      setError({ at: 'create', msg: `Không tạo được phòng: ${(err as Error).message}` });
      setBusy(false);
    }
  }

  async function join(raw: string) {
    if (!needName()) return;
    setBusy(true);
    setError(null);
    try {
      const { normalizeCode, isValidCode, roomExists } = await import('../online/room');
      const c = normalizeCode(raw);
      if (!isValidCode(c)) setError({ at: 'join', msg: 'Mã phòng gồm 6 ký tự' });
      else if (!(await roomExists(c))) setError({ at: 'join', msg: `Không có phòng ${c}. Kiểm tra lại mã, hoặc phòng đã bị xoá vì mọi người đã rời.` });
      else return navigate({ page: 'room', code: c });
    } catch (err) {
      setError({ at: 'join', msg: `Không vào được phòng: ${(err as Error).message}` });
    }
    setBusy(false);
  }

  const setName = (v: string) => {
    setNameState(v);
    clear('name');
  };
  const errorFor = (at: ErrAt) =>
    error?.at === at ? (
      <p className="error" role="alert">
        {error.msg}
      </p>
    ) : null;
  return { name, setName, busy, create, join, clear, errorFor };
}

export type LobbyState = ReturnType<typeof useLobby>;

export function LobbyShell({ game, lobby, guide, note, children }: { game: AnyGame; lobby: LobbyState; guide: ReactNode; note?: string; children: ReactNode }) {
  const info = GAME_INFO[game];
  return (
    <div className="app lobby" data-game={game}>
      <div className="lobby-hero">
        <GameArt game={game} />
        <button className="back" onClick={() => navigate({ page: 'home' })}>
          <Icon name="back" />
          <span className="back-text">Chọn trò chơi</span>
        </button>
        <div className="lobby-title">
          <h1>{info.name}</h1>
          <p>
            {info.players} · {info.desc}
          </p>
          <div>{guide}</div>
        </div>
      </div>
      <main className="lobby-main">
        <label className="field name-field">
          <span>Tên của bạn</span>
          <input id="ten-nguoi-choi" value={lobby.name} maxLength={24} onChange={(e) => lobby.setName(e.target.value)} placeholder="Ví dụ: Duy" autoComplete="nickname" />
          {lobby.errorFor('name')}
          {note && <span className="hint">{note}</span>}
        </label>
        {!onlineAvailable && <p className="note">Chế độ online chưa được bật. Vẫn chơi được trên máy này.</p>}
        {children}
        <JoinForm lobby={lobby} />
      </main>
    </div>
  );
}

function JoinForm({ lobby }: { lobby: LobbyState }) {
  const [code, setCode] = useState('');
  return (
    <form
      className="block join"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        lobby.join(code);
      }}
    >
      <h2>Vào phòng có sẵn</h2>
      <div className="join-row">
        <input
          className="code-input"
          aria-label="Mã phòng"
          value={code}
          maxLength={8}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase());
            lobby.clear('join');
          }}
          placeholder="K7PX2M"
        />
        <button className="btn" disabled={lobby.busy || !onlineAvailable}>
          Vào phòng
        </button>
      </div>
      {lobby.errorFor('join')}
    </form>
  );
}

/** Hàng lựa chọn dạng nút, thấy hết các mức mà không phải mở danh sách. */
export function Choice<T extends number>({ label, value, options, text, onChange }: { label: string; value: T; options: readonly T[]; text: (v: T) => string; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
        {options.map((o) => (
          <label key={o}>
            <input type="radio" name={id} checked={o === value} onChange={() => onChange(o)} />
            <span>{text(o)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
