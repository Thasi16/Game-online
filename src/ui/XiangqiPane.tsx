import { useEffect, useMemo, useRef, useState } from 'react';
import { GameResult, GameState, Side, Square, capturedUntil, isInCheck, legalTargets, newGame, opposite, playMove, repetitionWarning, sameSquare } from '../engine';
import { OnlineGame, decodeMove, encodeMove, gameState } from '../online/table';
import { isTarget } from './BoardView';
import { XiangqiBoard } from './XiangqiBoard';
import { Pane, PaneArgs } from './pane';
import { materialLead } from './pieces';
import { CapturedRow, RepetitionNote, SIDE_NAME, resultText } from './shared';
import { useGameSounds } from './sounds';

/** Dựng trạng thái ván, tận dụng kết quả lần trước khi chỉ có thêm một nước. */
function useGameState(g: OnlineGame | null): GameState | null {
  const cache = useRef<{ key: string; state: GameState } | null>(null);
  return useMemo(() => {
    if (!g) return null;
    const keyOf = (moves: string[]) => `${g.startFen}|${moves.join(',')}`;
    const key = keyOf(g.moves);
    const prev = cache.current;
    let base: GameState;
    if (prev?.key === key) base = prev.state;
    else if (prev && g.moves.length > 0 && prev.key === keyOf(g.moves.slice(0, -1))) {
      base = playMove(prev.state, decodeMove(g.moves[g.moves.length - 1]));
    } else base = gameState({ ...g, result: null });
    cache.current = { key, state: base };
    return g.result ? { ...base, result: g.result as GameResult } : base;
  }, [g]);
}

const EMPTY = newGame().board;

/** Bàn cờ tướng trong phòng online. */
export function useXiangqiPane({ active, g, playing, mySide, onMove }: PaneArgs): Pane {
  const state = useGameState(active ? g : null);
  const [selected, setSelected] = useState<Square | null>(null);
  useGameSounds(state);
  // Bỏ chọn quân khi thế cờ thay đổi.
  useEffect(() => setSelected(null), [g?.moves.length, g?.result]);

  const board = state?.board ?? EMPTY;
  const lastMove = state && state.history.length > 0 ? state.history[state.history.length - 1].move : null;
  const checkSide = state && !state.result && isInCheck(board, state.turn) ? state.turn : null;
  const captured = useMemo(() => (state ? capturedUntil(state) : { r: [], b: [] }), [state]);
  const myTurn = playing && !!state && mySide === state.turn;
  const targets = useMemo(() => (selected && myTurn ? legalTargets(board, selected) : []), [selected, myTurn, board]);
  const warning = useMemo(() => (state && playing ? repetitionWarning(state) : null), [state, playing]);

  function send(from: Square, to: Square) {
    setSelected(null);
    onMove(encodeMove({ from, to }));
  }

  function onSquareClick(sq: Square) {
    if (!myTurn) return;
    const p = board[sq.r][sq.c];
    if (selected && isTarget(targets, sq)) return send(selected, sq);
    if (p && p.side === mySide) setSelected(selected && sameSquare(selected, sq) ? null : sq);
    else setSelected(null);
  }

  function onDrop(from: Square, to: Square) {
    if (!myTurn) return;
    if (!legalTargets(board, from).some((t) => sameSquare(t, to))) return setSelected(from);
    send(from, to);
  }

  return {
    turn: state && playing ? state.turn : null,
    check: !!checkSide,
    warning: <RepetitionNote warning={warning} names={g?.players} />,
    sideName: SIDE_NAME,
    resultText: (r, names) => resultText(r as GameResult, names),
    render: ({ flipped, top, bottom }) => {
      const topSide: Side = flipped ? 'r' : 'b';
      const bottomSide = opposite(topSide);
      return (
        <>
          {top}
          <CapturedRow side={topSide} pieces={captured[topSide]} lead={materialLead(captured, topSide)} />
          <XiangqiBoard
            board={board}
            flipped={flipped}
            selected={myTurn ? selected : null}
            targets={targets}
            lastMove={lastMove}
            checkSide={checkSide}
            interactive={myTurn}
            onSquareClick={onSquareClick}
            canDrag={(sq) => myTurn && board[sq.r][sq.c]?.side === mySide}
            onSelect={setSelected}
            onDrop={onDrop}
          />
          <CapturedRow side={bottomSide} pieces={captured[bottomSide]} lead={materialLead(captured, bottomSide)} />
          {bottom}
        </>
      );
    },
  };
}
