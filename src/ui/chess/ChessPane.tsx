import { useEffect, useMemo, useRef, useState } from 'react';
import { ChessGame, Color, PromoType, Sq, chessCaptured, chessRepetitionWarning, decodeChessMove, encodeChessMove, inCheck, needsPromotion, newChessGame, playChessMove } from '../../chess/engine';
import { Side } from '../../engine';
import { OnlineGame, chessState } from '../../online/table';
import { Pane, PaneArgs } from '../pane';
import { useMoveSounds } from '../sounds';
import { ChessBoardView } from './ChessBoardView';
import { CHESS_SEAT_NAME, ChessCapturedRow, ChessRepetitionNote, PromotionPicker, chessLead, chessResultText, chessSoundInfo, chessTargets } from './chessUi';

/** Ghế 'r' của phòng là bên Trắng. */
const toColor = (s: Side): Color => (s === 'r' ? 'w' : 'b');
const toSide = (c: Color): Side => (c === 'w' ? 'r' : 'b');

/** Dựng ván cờ vua, tận dụng kết quả lần trước khi chỉ có thêm một nước. */
function useChessGame(g: OnlineGame | null): ChessGame | null {
  const cache = useRef<{ key: string; state: ChessGame } | null>(null);
  return useMemo(() => {
    if (!g) return null;
    const keyOf = (moves: string[]) => `${g.startFen}|${moves.join(',')}`;
    const key = keyOf(g.moves);
    const prev = cache.current;
    let base: ChessGame;
    if (prev?.key === key) base = prev.state;
    else if (prev && g.moves.length > 0 && prev.key === keyOf(g.moves.slice(0, -1))) {
      base = playChessMove(prev.state, decodeChessMove(g.moves[g.moves.length - 1]));
    } else base = chessState(g);
    cache.current = { key, state: base };
    if (!g.result) return base;
    const w = g.result.winner;
    return { ...base, result: { winner: w === null ? null : toColor(w), reason: g.result.reason as never } };
  }, [g]);
}

const EMPTY = newChessGame().pos.board;

/** Bàn cờ vua trong phòng online. */
export function useChessPane({ active, g, playing, mySide, onMove }: PaneArgs): Pane {
  const game = useChessGame(active ? g : null);
  const [selected, setSelected] = useState<Sq | null>(null);
  const [promo, setPromo] = useState<{ from: Sq; to: Sq } | null>(null);
  useMoveSounds(chessSoundInfo(game));
  useEffect(() => {
    setSelected(null);
    setPromo(null);
  }, [g?.moves.length, g?.result]);

  const pos = game?.pos;
  const board = pos?.board ?? EMPTY;
  const myColor = mySide ? toColor(mySide) : null;
  const lastMove = game && game.history.length ? game.history[game.history.length - 1].move : null;
  const checkColor = game && pos && !game.result && inCheck(pos, pos.turn) ? pos.turn : null;
  const captured = useMemo(() => (game ? chessCaptured(game) : { w: [], b: [] }), [game]);
  const myTurn = playing && !!pos && myColor === pos.turn;
  const targets = useMemo(() => (game && myTurn ? chessTargets(game, selected) : []), [game, selected, myTurn]);
  const warning = useMemo(() => !!game && playing && chessRepetitionWarning(game), [game, playing]);

  function send(from: Sq, to: Sq, p?: PromoType) {
    setSelected(null);
    setPromo(null);
    onMove(encodeChessMove({ from, to, promo: p }));
  }

  function tryMove(from: Sq, to: Sq): boolean {
    if (!game || !pos || !chessTargets(game, from).some((t) => t.r === to.r && t.c === to.c)) return false;
    if (needsPromotion(pos, from, to)) setPromo({ from, to });
    else send(from, to);
    return true;
  }

  function onSquareClick(sq: Sq) {
    if (!myTurn) return;
    if (selected && tryMove(selected, sq)) return;
    const p = board[sq.r][sq.c];
    if (p && p.color === myColor) setSelected(selected && selected.r === sq.r && selected.c === sq.c ? null : sq);
    else setSelected(null);
  }

  function onDrop(from: Sq, to: Sq) {
    if (myTurn && !tryMove(from, to)) setSelected(from);
  }

  return {
    turn: pos && playing ? toSide(pos.turn) : null,
    check: !!checkColor,
    warning: <ChessRepetitionNote show={warning} />,
    sideName: CHESS_SEAT_NAME,
    resultText: (r, names) => chessResultText(r.winner === null ? null : toColor(r.winner), r.reason, { w: names.r, b: names.b }),
    render: ({ flipped, top, bottom }) => {
      const topColor: Color = flipped ? 'w' : 'b';
      const bottomColor: Color = flipped ? 'b' : 'w';
      return (
        <>
          {top}
          <ChessCapturedRow color={topColor} pieces={captured[topColor]} lead={chessLead(board, topColor)} />
          <ChessBoardView
            board={board}
            flipped={flipped}
            selected={myTurn ? selected : null}
            targets={targets}
            lastMove={lastMove}
            checkColor={checkColor}
            interactive={myTurn}
            onSquareClick={onSquareClick}
            canDrag={(sq) => myTurn && board[sq.r][sq.c]?.color === myColor}
            onSelect={setSelected}
            onDrop={onDrop}
          />
          <ChessCapturedRow color={bottomColor} pieces={captured[bottomColor]} lead={chessLead(board, bottomColor)} />
          {bottom}
          {promo && myColor && <PromotionPicker color={myColor} onPick={(t) => send(promo.from, promo.to, t)} onCancel={() => setPromo(null)} />}
        </>
      );
    },
  };
}
