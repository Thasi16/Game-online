import { useEffect, useMemo, useState } from 'react';
import {
  GameResult,
  GameState,
  Piece,
  Side,
  Square,
  capturedUntil,
  isInCheck,
  legalTargets,
  agreeDraw,
  newGame,
  opposite,
  playMove,
  resign,
  sameSquare,
} from '../engine';
import { BoardView, isTarget } from './BoardView';
import { PIECE_ORDER, pieceLabel } from './pieces';
import { loadGame, saveGame } from './storage';

const SIDE_NAME: Record<Side, string> = { r: 'Đỏ', b: 'Đen' };

/** Hành động đang chờ xác nhận. */
type Pending = 'new' | 'resign' | 'draw' | null;

function resultText(result: GameResult): string {
  const { winner, reason } = result;
  if (winner === null) {
    const why: Record<string, string> = {
      repetition: 'thế cờ lặp lại 3 lần',
      'move-limit': '60 nước mỗi bên không ăn quân',
      insufficient: 'cả hai bên hết quân tấn công',
      agreement: 'hai bên đồng ý',
    };
    return `Hòa (${why[reason] ?? reason})`;
  }
  const loser = SIDE_NAME[opposite(winner)];
  const why: Record<string, string> = {
    checkmate: 'chiếu bí',
    stalemate: `${loser} hết nước đi`,
    'perpetual-check': `${loser} chiếu dai`,
    resign: `${loser} xin thua`,
  };
  return `${SIDE_NAME[winner]} thắng (${why[reason] ?? reason})`;
}

export function App() {
  const [game, setGame] = useState<GameState>(loadGame);
  const [selected, setSelected] = useState<Square | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [pending, setPending] = useState<Pending>(null);

  // Lưu ván sau mỗi thay đổi để tải lại trang không bị mất.
  useEffect(() => saveGame(game), [game]);

  const board = game.board;
  const lastMove = game.history.length > 0 ? game.history[game.history.length - 1].move : null;
  const checkSide = isInCheck(board, game.turn) ? game.turn : null;
  const captured = useMemo(() => capturedUntil(game), [game]);

  const interactive = !game.result;
  const targets = useMemo(
    () => (selected && interactive ? legalTargets(board, selected) : []),
    [selected, interactive, board],
  );

  function onSquareClick(sq: Square) {
    if (!interactive) return;
    const p = board[sq.r][sq.c];
    if (selected && isTarget(targets, sq)) {
      setGame(playMove(game, { from: selected, to: sq }));
      setSelected(null);
      setPending(null);
      return;
    }
    if (p && p.side === game.turn) {
      setSelected(selected && sameSquare(selected, sq) ? null : sq);
    } else {
      setSelected(null);
    }
  }

  function confirmPending() {
    if (pending === 'new') setGame(newGame());
    else if (pending === 'resign') setGame(resign(game, game.turn));
    else if (pending === 'draw') setGame(agreeDraw(game));
    setPending(null);
    setSelected(null);
  }

  function onNewGame() {
    // Ván chưa đi nước nào hoặc đã xong thì không cần hỏi lại.
    if (game.history.length === 0 || game.result) {
      setGame(newGame());
      setSelected(null);
    } else setPending('new');
  }

  const me = SIDE_NAME[game.turn];
  const other = SIDE_NAME[opposite(game.turn)];
  const prompt: Record<Exclude<Pending, null>, { q: string; yes: string; no: string }> = {
    new: { q: 'Bắt đầu ván mới? Ván đang chơi sẽ bị xoá.', yes: 'Ván mới', no: 'Chơi tiếp' },
    resign: { q: `${me} chắc chắn xin thua?`, yes: 'Xin thua', no: 'Chơi tiếp' },
    draw: { q: `${me} cầu hòa. ${other} có đồng ý hòa không?`, yes: 'Đồng ý hòa', no: 'Từ chối' },
  };

  const topSide: Side = flipped ? 'r' : 'b';
  const bottomSide: Side = flipped ? 'b' : 'r';

  const status = game.result
    ? resultText(game.result)
    : `Lượt ${SIDE_NAME[game.turn]}${checkSide ? ' · Đang bị chiếu!' : ''}`;

  return (
    <div className="app">
      <header>
        <h1>Cờ Tướng</h1>
        <span className="subtitle">Chơi hai người trên cùng một máy</span>
      </header>

      <main>
        <section className="board-area">
          <CapturedRow side={topSide} pieces={captured[topSide]} />
          <BoardView
            board={board}
            flipped={flipped}
            selected={selected}
            targets={targets}
            lastMove={lastMove}
            checkSide={checkSide}
            interactive={interactive}
            onSquareClick={onSquareClick}
          />
          <CapturedRow side={bottomSide} pieces={captured[bottomSide]} />
        </section>

        <aside className="panel">
          <div className={`status${game.result ? ' over' : ''}${checkSide ? ' check' : ''}`}>
            {!game.result && <span className={`turn-dot side-${game.turn}`} />}
            {status}
          </div>

          {pending ? (
            <div className="confirm">
              <p>{prompt[pending].q}</p>
              <div className="actions">
                <button className="primary" onClick={confirmPending}>
                  {prompt[pending].yes}
                </button>
                <button onClick={() => setPending(null)}>{prompt[pending].no}</button>
              </div>
            </div>
          ) : (
            <>
              <div className="actions">
                <button onClick={onNewGame}>Ván mới</button>
                <button onClick={() => setFlipped((f) => !f)}>Lật bàn cờ</button>
              </div>
              {!game.result && (
                <div className="actions">
                  <button onClick={() => setPending('draw')}>{me} cầu hòa</button>
                  <button className="danger" onClick={() => setPending('resign')}>
                    {me} xin thua
                  </button>
                </div>
              )}
            </>
          )}
        </aside>
      </main>
    </div>
  );
}

function CapturedRow({ side, pieces }: { side: Side; pieces: Piece[] }) {
  const sorted = [...pieces].sort((a, b) => PIECE_ORDER[a.type] - PIECE_ORDER[b.type]);
  return (
    <div className="captured">
      <span className="captured-title">{SIDE_NAME[side]} mất:</span>
      {sorted.length === 0 ? (
        <span className="captured-none">chưa mất quân nào</span>
      ) : (
        sorted.map((p, i) => (
          <span key={i} className={`mini side-${p.side}`}>
            {pieceLabel(p)}
          </span>
        ))
      )}
    </div>
  );
}
