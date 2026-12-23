import { FormEvent, lazy, Suspense, useEffect, useState } from 'react';
import { onlineAvailable } from '../online/config';
import type { GameKind } from '../online/table';
import { GameArt } from './art';
import { GuideButton } from './Guide';
import { Choice, GAME_INFO, LobbyShell, useLobby } from './Lobby';
import { AnyGame, CARD_KINDS, navigate } from './nav';

const ChessGuideButton = lazy(() => import('./chess/ChessGuide').then((m) => ({ default: m.ChessGuideButton })));

const TOTAL_OPTIONS = [5, 10, 15, 20, 30]; // phút
const PER_MOVE_OPTIONS = [0, 30, 60, 90, 120]; // giây, 0 = không giới hạn
const INC_OPTIONS = [0, 2, 5, 10]; // giây

function Poster({ game }: { game: AnyGame }) {
  const info = GAME_INFO[game];
  return (
    <button className="poster" data-game={game} onClick={() => navigate({ page: 'lobby', game })}>
      <GameArt game={game} />
      <span className="poster-text">
        <span className="poster-name">{info.name}</span>
        <span className="poster-desc">
          {info.players} · {info.desc}
        </span>
      </span>
    </button>
  );
}

/** Màn hình đầu tiên: chọn trò chơi, hoặc vào thẳng phòng bằng mã. */
export function GamePicker() {
  const [code, setCode] = useState('');
  const clean = code.replace(/[^A-Z0-9]/g, '');
  function go(e: FormEvent) {
    e.preventDefault();
    if (clean.length === 6) navigate({ page: 'room', code: clean });
  }
  return (
    <div className="app home">
      <header className="home-head">
        <h1>Chơi cờ và bài online</h1>
        <form className="join-row" onSubmit={go}>
          <input className="code-input" aria-label="Mã phòng bạn bè gửi" value={code} maxLength={8} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Mã phòng" />
          <button className="btn" disabled={clean.length !== 6 || !onlineAvailable}>
            Vào phòng
          </button>
        </form>
      </header>
      <main className="posters">
        {(['xiangqi', 'chess', ...CARD_KINDS] as AnyGame[]).map((g) => (
          <Poster key={g} game={g} />
        ))}
      </main>
    </div>
  );
}

/** Sảnh của cờ tướng / cờ vua. */
export function Home({ game }: { game: GameKind }) {
  const lobby = useLobby();
  const [total, setTotal] = useState(10);
  const [perMove, setPerMove] = useState(60);
  const [inc, setInc] = useState(0);

  // Tải sẵn hướng dẫn cờ vua để nút "Luật chơi" không bị mờ lúc đầu.
  useEffect(() => {
    if (game === 'chess') import('./chess/ChessGuide').catch(() => {});
  }, [game]);

  function onCreate(e: FormEvent) {
    e.preventDefault();
    lobby.create(async () => {
      const { createRoom } = await import('../online/room');
      return createRoom({ game, totalMs: total * 60_000, perMoveMs: perMove * 1000, incMs: inc * 1000 });
    });
  }

  const guide =
    game === 'chess' ? (
      <Suspense fallback={<button className="btn ghost">Luật chơi</button>}>
        <ChessGuideButton className="btn ghost" />
      </Suspense>
    ) : (
      <GuideButton className="btn ghost" />
    );

  return (
    <LobbyShell game={game} lobby={lobby} guide={guide}>
      <form className="block" onSubmit={onCreate}>
        <h2>Tạo phòng, gửi mã cho bạn bè</h2>
        <Choice label="Thời gian mỗi bên" value={total} options={TOTAL_OPTIONS} text={(m) => `${m} phút`} onChange={setTotal} />
        <Choice label="Tối đa mỗi nước" value={perMove} options={PER_MOVE_OPTIONS} text={(s) => (s ? `${s} giây` : 'Không giới hạn')} onChange={setPerMove} />
        <Choice label="Cộng thêm sau mỗi nước" value={inc} options={INC_OPTIONS} text={(s) => (s ? `${s} giây` : 'Không cộng')} onChange={setInc} />
        {lobby.errorFor('create')}
        <button className="btn primary big" disabled={lobby.busy || !onlineAvailable}>
          Tạo phòng
        </button>
      </form>
      <section className="block row">
        <div>
          <h2>Chơi trên một máy</h2>
          <p className="muted">Hai người ngồi cùng một máy, không cần mạng.</p>
        </div>
        <button className="btn" onClick={() => navigate({ page: 'local', game })}>
          Mở bàn
        </button>
      </section>
    </LobbyShell>
  );
}
