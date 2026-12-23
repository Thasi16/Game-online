import { useEffect, useMemo, useState } from 'react';
import {
  ChessGame,
  ChessMove,
  Color,
  PromoType,
  Sq,
  chessAgreeDraw,
  chessCaptured,
  chessFromRecord,
  chessRepetitionWarning,
  chessResign,
  chessToRecord,
  inCheck,
  needsPromotion,
  newChessGame,
  other,
  playChessMove,
  undoChess,
} from '../../chess/engine';
import { Icon } from '../icons';
import { TopBar } from '../TopBar';
import { navigate } from '../nav';
import { FOCUS_KEY, GameOverDialog, useStoredFlag } from '../shared';
import { useMoveSounds } from '../sounds';
import { ChessBoard } from './ChessBoard';
import { ChessGuideButton } from './ChessGuide';
import { COLOR_NAME, ChessCapturedRow, ChessRepetitionNote, PromotionPicker, chessLead, chessResultText, chessSoundInfo, chessTargets } from './chessUi';

const KEY = 'co-vua:van-mot-may';

function loadGame(): ChessGame {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return chessFromRecord(JSON.parse(raw));
  } catch {
    // Dữ liệu hỏng: bắt đầu ván mới.
  }
  return newChessGame();
}

function saveGame(g: ChessGame) {
  try {
    localStorage.setItem(KEY, JSON.stringify(chessToRecord(g)));
  } catch {
    // bỏ qua
  }
}

type Pending = 'new' | 'resign' | 'draw' | null;
const MANUAL = ['resign', 'agreement'];

export function ChessApp() {
  const [game, setGame] = useState<ChessGame>(loadGame);
  const [selected, setSelected] = useState<Sq | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [pending, setPending] = useState<Pending>(null);
  const [promo, setPromo] = useState<{ from: Sq; to: Sq } | null>(null);
  const [focus, setFocus] = useStoredFlag(FOCUS_KEY);
  const [dismissed, setDismissed] = useState<string | null>(null);

  useEffect(() => saveGame(game), [game]);
  useMoveSounds(chessSoundInfo(game));

  const { pos } = game;
  const lastMove = game.history.length ? game.history[game.history.length - 1].move : null;
  const checkColor = !game.result && inCheck(pos, pos.turn) ? pos.turn : null;
  const captured = useMemo(() => chessCaptured(game), [game]);
  const warning = useMemo(() => chessRepetitionWarning(game), [game]);
  const interactive = !game.result;
  const targets = useMemo(() => (interactive ? chessTargets(game, selected) : []), [game, selected, interactive]);

  function play(m: ChessMove) {
    setGame(playChessMove(game, m));
    setSelected(null);
    setPending(null);
    setPromo(null);
  }

  function tryMove(from: Sq, to: Sq) {
    if (!chessTargets(game, from).some((t) => t.r === to.r && t.c === to.c)) return false;
    if (needsPromotion(pos, from, to)) setPromo({ from, to });
    else play({ from, to });
    return true;
  }

  function onSquareClick(sq: Sq) {
    if (!interactive) return;
    if (selected && tryMove(selected, sq)) return;
    const p = pos.board[sq.r][sq.c];
    if (p && p.color === pos.turn) setSelected(selected && selected.r === sq.r && selected.c === sq.c ? null : sq);
    else setSelected(null);
  }

  function onDrop(from: Sq, to: Sq) {
    if (!tryMove(from, to)) setSelected(from);
  }

  const canUndo = game.history.length > 0 && !(game.result && MANUAL.includes(game.result.reason));
  function undo() {
    if (!canUndo) return;
    setGame(undoChess(game, 1));
    setDismissed(null);
    setSelected(null);
    setPending(null);
  }

  function startNew() {
    setGame(newChessGame());
    setDismissed(null);
    setSelected(null);
    setPending(null);
  }

  function confirmPending() {
    if (pending === 'new') startNew();
    else if (pending === 'resign') setGame(chessResign(game, pos.turn));
    else if (pending === 'draw') setGame(chessAgreeDraw(game));
    setPending(null);
    setSelected(null);
  }

  const me = COLOR_NAME[pos.turn];
  const prompt: Record<Exclude<Pending, null>, { q: string; yes: string; no: string }> = {
    new: { q: 'Bắt đầu ván mới? Ván đang chơi sẽ bị xoá.', yes: 'Ván mới', no: 'Chơi tiếp' },
    resign: { q: `${me} chắc chắn xin thua?`, yes: 'Xin thua', no: 'Chơi tiếp' },
    draw: { q: `${me} cầu hòa. ${COLOR_NAME[other(pos.turn)]} có đồng ý hòa không?`, yes: 'Đồng ý hòa', no: 'Từ chối' },
  };

  const topColor: Color = flipped ? 'w' : 'b';
  const bottomColor: Color = other(topColor);
  const resultLine = game.result ? chessResultText(game.result.winner, game.result.reason) : '';
  const statusBox = (
    <div className={`status${game.result ? ' over' : ''}${checkColor ? ' check' : ''}`}>
      {!game.result && <span className={`turn-dot side-${pos.turn === 'w' ? 'r' : 'b'}`} />}
      {game.result ? resultLine : `Lượt ${me}${checkColor ? ' · Đang bị chiếu!' : ''}`}
    </div>
  );
  const resultKey = game.result ? `${game.history.length}-${game.result.reason}` : null;

  return (
    <div data-game="chess" className={`app chess${focus ? ' focus' : ''}`}>
      <TopBar back="Sảnh cờ vua" onBack={() => navigate({ page: 'lobby', game: 'chess' })} title="Cờ Vua" sub="Hai người trên cùng một máy" guide={<ChessGuideButton className="tool wide" />} />

      <div className="focus-bar">
        {statusBox}
        <button onClick={undo} disabled={!canUndo}>
          <Icon name="undo" size={18} /> Đi lại
        </button>
        <button className="exit-focus" onClick={() => setFocus(false)}>
          Thoát chế độ tập trung
        </button>
        <ChessRepetitionNote show={warning} />
      </div>

      <main>
        <section className="board-area">
          <ChessCapturedRow color={topColor} pieces={captured[topColor]} lead={chessLead(pos.board, topColor)} />
          <ChessBoard
            board={pos.board}
            flipped={flipped}
            selected={interactive ? selected : null}
            targets={targets}
            lastMove={lastMove}
            checkColor={checkColor}
            interactive={interactive}
            onSquareClick={onSquareClick}
            canDrag={(sq) => pos.board[sq.r][sq.c]?.color === pos.turn}
            onSelect={setSelected}
            onDrop={onDrop}
          />
          <ChessCapturedRow color={bottomColor} pieces={captured[bottomColor]} lead={chessLead(pos.board, bottomColor)} />
        </section>

        <aside className="panel">
          {statusBox}
          <ChessRepetitionNote show={warning} />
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
                <button onClick={undo} disabled={!canUndo} title="Bỏ nước vừa đi">
                  <Icon name="undo" size={18} /> Đi lại
                </button>
                <button onClick={() => (game.history.length === 0 || game.result ? startNew() : setPending('new'))}><Icon name="plus" size={18} /> Ván mới</button>
                <button onClick={() => setFlipped((f) => !f)}><Icon name="flip" size={18} /> Lật bàn</button>
                <button onClick={() => setFocus(true)} title="Ẩn bảng bên, phóng to bàn cờ">
              <Icon name="expand" size={18} /> Tập trung
            </button>
              </div>
              {!game.result && (
                <div className="actions">
                  <button onClick={() => setPending('draw')}><Icon name="hands" size={18} /> Cầu hòa</button>
                  <button className="danger" onClick={() => setPending('resign')}>
                    <Icon name="flag" size={18} /> Xin thua
                  </button>
                </div>
              )}
            </>
          )}
        </aside>
      </main>

      {promo && <PromotionPicker color={pos.turn} onPick={(t: PromoType) => play({ ...promo, promo: t })} onCancel={() => setPromo(null)} />}

      {game.result && dismissed !== resultKey && (
        <GameOverDialog result={{ winner: null }} text={resultLine} onClose={() => setDismissed(resultKey)}>
          <button className="primary" onClick={startNew}>
            Ván mới
          </button>
          {canUndo && <button onClick={undo}><Icon name="undo" size={18} /> Đi lại</button>}
          <button onClick={() => setDismissed(resultKey)}>Đóng</button>
        </GameOverDialog>
      )}
    </div>
  );
}
