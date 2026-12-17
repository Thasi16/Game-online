import { useEffect, useMemo, useState } from 'react';
import {
  GameState,
  Piece,
  Side,
  Square,
  boardAtPly,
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
  /** null = đang xem thế cờ hiện tại; số = đang xem lại thế sau nước thứ `viewPly`. */
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [selected, setSelected] = useState<Square | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [labelStyle, setLabelStyle] = useState<LabelStyle>('han');

  const total = game.history.length;
  const ply = viewPly ?? total;
  const reviewing = viewPly !== null && viewPly < total;
  const board = useMemo(() => (reviewing ? boardAtPly(game, ply) : game.board), [game, ply, reviewing]);
  const sideToMoveAtPly: Side = ply % 2 === 0 ? 'r' : 'b';
  const lastMove = ply > 0 ? game.history[ply - 1].move : null;
  const checkSide = isInCheck(board, sideToMoveAtPly) ? sideToMoveAtPly : null;
  const captured = useMemo(() => capturedUntil(game, ply), [game, ply]);

  const interactive = !reviewing && !game.result;
  const targets = useMemo(
    () => (selected && interactive ? legalTargets(game.board, selected) : []),
    [selected, interactive, game.board],
  );

  function goTo(p: number | null) {
    setSelected(null);
    setViewPly(p === null || p >= total ? null : Math.max(0, p));
  }

  function onSquareClick(sq: Square) {
    if (!interactive) return;
    const p = game.board[sq.r][sq.c];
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
    if (total > 0 && !game.result && !confirm('Bắt đầu ván mới? Ván hiện tại sẽ bị xoá.')) return;
    setGame(newGame());
    setViewPly(null);
    setSelected(null);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goTo(ply - 1);
      else if (e.key === 'ArrowRight') goTo(ply + 1);
      else if (e.key === 'Home') goTo(0);
      else if (e.key === 'End') goTo(null);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const topSide: Side = flipped ? 'r' : 'b';
  const bottomSide: Side = flipped ? 'b' : 'r';

  let status: string;
  if (game.result && !reviewing) {
    const how = game.result.reason === 'checkmate' ? 'chiếu bí' : `${SIDE_NAME[game.result.winner === 'r' ? 'b' : 'r']} hết nước đi`;
    status = `${SIDE_NAME[game.result.winner]} thắng (${how})`;
  } else if (reviewing) {
    status = `Đang xem lại sau nước ${ply}/${total}`;
  } else {
    status = `Lượt ${SIDE_NAME[game.turn]}${checkSide ? ' · Đang bị chiếu!' : ''}`;
  }

  const rows: { no: number; r?: number; b?: number }[] = [];
  game.history.forEach((h, i) => {
    const no = Math.floor(i / 2) + 1;
    if (h.side === 'r' || !rows.length) rows.push({ no });
    rows[rows.length - 1][h.side] = i;
  });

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
            selected={interactive ? selected : null}
            targets={targets}
            lastMove={lastMove}
            checkSide={checkSide}
            interactive={interactive}
            onSquareClick={onSquareClick}
          />
          <CapturedRow side={bottomSide} pieces={captured[bottomSide]} labelStyle={labelStyle} />
        </section>

        <aside className="panel">
          <div className={`status${game.result && !reviewing ? ' over' : ''}${checkSide && !reviewing ? ' check' : ''}`}>
            {!game.result && !reviewing && <span className={`turn-dot side-${game.turn}`} />}
            {status}
          </div>

          <div className="actions">
            <button onClick={restart}>Ván mới</button>
            <button onClick={() => setFlipped((f) => !f)}>Lật bàn cờ</button>
            <button onClick={() => setLabelStyle((s) => (s === 'han' ? 'vi' : 'han'))}>
              {labelStyle === 'han' ? 'Chữ Việt' : 'Chữ Hán'}
            </button>
          </div>

          <div className="history">
            <div className="history-head">
              <span>#</span>
              <span>Đỏ</span>
              <span>Đen</span>
            </div>
            <div className="history-body">
              {rows.length === 0 && <div className="empty">Chưa có nước đi nào</div>}
              {rows.map((row) => (
                <div className="history-row" key={row.no}>
                  <span className="no">{row.no}.</span>
                  {(['r', 'b'] as const).map((s) => {
                    const i = row[s];
                    if (i === undefined) return <span key={s} />;
                    const h = game.history[i];
                    return (
                      <button
                        key={s}
                        className={`mv${i + 1 === ply ? ' current' : ''}`}
                        onClick={() => goTo(i + 1)}
                        title="Xem lại thế cờ sau nước này"
                      >
                        {h.notation}
                        {h.captured ? ' ×' : ''}
                        {h.check ? ' +' : ''}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className="nav">
            <button onClick={() => goTo(0)} disabled={ply === 0} title="Thế ban đầu (Home)">
              ⏮
            </button>
            <button onClick={() => goTo(ply - 1)} disabled={ply === 0} title="Lùi (←)">
              ◀
            </button>
            <button onClick={() => goTo(ply + 1)} disabled={!reviewing} title="Tiến (→)">
              ▶
            </button>
            <button onClick={() => goTo(null)} disabled={!reviewing} title="Thế hiện tại (End)">
              ⏭
            </button>
          </div>
          {reviewing && (
            <button className="back-live" onClick={() => goTo(null)}>
              Về thế cờ hiện tại để đi tiếp
            </button>
          )}
          <p className="hint">× = ăn quân, + = chiếu. Bấm vào một nước để xem lại thế cờ, hoặc dùng phím ← →.</p>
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
