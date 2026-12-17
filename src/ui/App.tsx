import { useMemo, useState } from 'react';
import {
  GameState,
  Piece,
  Side,
  Square,
  capturedUntil,
  isInCheck,
  legalTargets,
  newGame,
  playMove,
  sameSquare,
} from '../engine';
import { BoardView, isTarget } from './BoardView';
import { LabelStyle, PIECE_ORDER, pieceLabel } from './pieces';

const SIDE_NAME: Record<Side, string> = { r: 'Đỏ', b: 'Đen' };

export function App() {
  const [game, setGame] = useState<GameState>(() => newGame());
  const [selected, setSelected] = useState<Square | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [labelStyle, setLabelStyle] = useState<LabelStyle>('han');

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
      return;
    }
    if (p && p.side === game.turn) {
      setSelected(selected && sameSquare(selected, sq) ? null : sq);
    } else {
      setSelected(null);
    }
  }

  function restart() {
    if (game.history.length > 0 && !game.result && !confirm('Bắt đầu ván mới? Ván hiện tại sẽ bị xoá.')) return;
    setGame(newGame());
    setSelected(null);
  }

  const topSide: Side = flipped ? 'r' : 'b';
  const bottomSide: Side = flipped ? 'b' : 'r';

  let status: string;
  if (game.result) {
    const how =
      game.result.reason === 'checkmate'
        ? 'chiếu bí'
        : `${SIDE_NAME[game.result.winner === 'r' ? 'b' : 'r']} hết nước đi`;
    status = `${SIDE_NAME[game.result.winner]} thắng (${how})`;
  } else {
    status = `Lượt ${SIDE_NAME[game.turn]}${checkSide ? ' · Đang bị chiếu!' : ''}`;
  }

  return (
    <div className="app">
      <header>
        <h1>Cờ Tướng</h1>
        <span className="subtitle">Chơi hai người trên cùng một máy</span>
      </header>

      <main>
        <section className="board-area">
          <CapturedRow side={topSide} pieces={captured[topSide]} labelStyle={labelStyle} />
          <BoardView
            board={board}
            flipped={flipped}
            labelStyle={labelStyle}
            selected={selected}
            targets={targets}
            lastMove={lastMove}
            checkSide={checkSide}
            interactive={interactive}
            onSquareClick={onSquareClick}
          />
          <CapturedRow side={bottomSide} pieces={captured[bottomSide]} labelStyle={labelStyle} />
        </section>

        <aside className="panel">
          <div className={`status${game.result ? ' over' : ''}${checkSide ? ' check' : ''}`}>
            {!game.result && <span className={`turn-dot side-${game.turn}`} />}
            {status}
          </div>

          <div className="actions">
            <button onClick={restart}>Ván mới</button>
            <button onClick={() => setFlipped((f) => !f)}>Lật bàn cờ</button>
            <button onClick={() => setLabelStyle((s) => (s === 'han' ? 'vi' : 'han'))}>
              {labelStyle === 'han' ? 'Chữ Việt' : 'Chữ Hán'}
            </button>
          </div>
        </aside>
      </main>
    </div>
  );
}

function CapturedRow({ side, pieces, labelStyle }: { side: Side; pieces: Piece[]; labelStyle: LabelStyle }) {
  const sorted = [...pieces].sort((a, b) => PIECE_ORDER[a.type] - PIECE_ORDER[b.type]);
  return (
    <div className="captured">
      <span className="captured-title">{SIDE_NAME[side]} mất:</span>
      {sorted.length === 0 ? (
        <span className="captured-none">chưa mất quân nào</span>
      ) : (
        sorted.map((p, i) => (
          <span key={i} className={`mini side-${p.side}${labelStyle === 'vi' ? ' vi' : ''}`}>
            {pieceLabel(p, labelStyle)}
          </span>
        ))
      )}
    </div>
  );
}
