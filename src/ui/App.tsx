import { useEffect, useMemo, useState } from 'react';
import {
  GameState,
  Side,
  Square,
  capturedUntil,
  isInCheck,
  legalTargets,
  agreeDraw,
  newGame,
  opposite,
  playMove,
  repetitionWarning,
  resign,
  sameSquare,
  undoMoves,
} from '../engine';
import { isTarget } from './BoardView';
import { XiangqiBoard } from './XiangqiBoard';
import { GuideButton } from './Guide';
import { Icon } from './icons';
import { TopBar } from './TopBar';
import { navigate } from './nav';
import { materialLead } from './pieces';
import {
  CapturedRow,
  FOCUS_KEY,
  GameOverDialog,
  RepetitionNote,
  SIDE_NAME,
  resultText,
  useStoredFlag,
} from './shared';
import { useGameSounds } from './sounds';
import { loadGame, saveGame } from './storage';

/** Hành động đang chờ xác nhận. */
type Pending = 'new' | 'resign' | 'draw' | null;

/** Kết quả do người chơi bấm (xin thua, đồng ý hòa): đi lại sẽ không gỡ được. */
const MANUAL = ['resign', 'agreement'];

export function App() {
  const [game, setGame] = useState<GameState>(loadGame);
  const [selected, setSelected] = useState<Square | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [pending, setPending] = useState<Pending>(null);
  const [focus, setFocus] = useStoredFlag(FOCUS_KEY);
  /** Ván đã kết thúc mà người chơi bấm "Đóng" hộp kết quả (khoá theo số nước + lý do). */
  const [dismissed, setDismissed] = useState<string | null>(null);

  // Lưu ván sau mỗi thay đổi để tải lại trang không bị mất.
  useEffect(() => saveGame(game), [game]);
  useGameSounds(game);

  const board = game.board;
  const lastMove = game.history.length > 0 ? game.history[game.history.length - 1].move : null;
  const checkSide = isInCheck(board, game.turn) ? game.turn : null;
  const captured = useMemo(() => capturedUntil(game), [game]);
  const warning = useMemo(() => repetitionWarning(game), [game]);

  const interactive = !game.result;
  const targets = useMemo(
    () => (selected && interactive ? legalTargets(board, selected) : []),
    [selected, interactive, board],
  );

  function play(from: Square, to: Square) {
    setGame(playMove(game, { from, to }));
    setSelected(null);
    setPending(null);
  }

  function onSquareClick(sq: Square) {
    if (!interactive) return;
    const p = board[sq.r][sq.c];
    if (selected && isTarget(targets, sq)) return play(selected, sq);
    if (p && p.side === game.turn) {
      setSelected(selected && sameSquare(selected, sq) ? null : sq);
    } else {
      setSelected(null);
    }
  }

  function onDrop(from: Square, to: Square) {
    if (legalTargets(board, from).some((t) => sameSquare(t, to))) play(from, to);
    else setSelected(from);
  }

  const canUndo = game.history.length > 0 && !(game.result && MANUAL.includes(game.result.reason));
  function undo() {
    if (!canUndo) return;
    setGame(undoMoves(game, 1));
    setDismissed(null);
    setSelected(null);
    setPending(null);
  }

  function confirmPending() {
    if (pending === 'new') setGame(newGame());
    else if (pending === 'resign') setGame(resign(game, game.turn));
    else if (pending === 'draw') setGame(agreeDraw(game));
    setPending(null);
    setSelected(null);
  }

  function startNew() {
    setGame(newGame());
    setDismissed(null);
    setSelected(null);
    setPending(null);
  }

  function onNewGame() {
    // Ván chưa đi nước nào hoặc đã xong thì không cần hỏi lại.
    if (game.history.length === 0 || game.result) startNew();
    else setPending('new');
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
  const statusBox = (
    <div className={`status${game.result ? ' over' : ''}${checkSide ? ' check' : ''}`}>
      {!game.result && <span className={`turn-dot side-${game.turn}`} />}
      {status}
    </div>
  );

  const resultKey = game.result ? `${game.history.length}-${game.result.reason}` : null;

  return (
    <div data-game="xiangqi" className={`app${focus ? ' focus' : ''}`}>
      <TopBar back="Sảnh cờ tướng" onBack={() => navigate({ page: 'lobby', game: 'xiangqi' })} title="Cờ Tướng" sub="Hai người trên cùng một máy" guide={<GuideButton className="tool wide" />} />

      <div className="focus-bar">
        {statusBox}
        <button onClick={undo} disabled={!canUndo}>
          <Icon name="undo" size={18} /> Đi lại
        </button>
        <button className="exit-focus" onClick={() => setFocus(false)}>
          Thoát chế độ tập trung
        </button>
        <RepetitionNote warning={warning} />
      </div>

      <main>
        <section className="board-area">
          <CapturedRow side={topSide} pieces={captured[topSide]} lead={materialLead(captured, topSide)} />
          <XiangqiBoard
            board={board}
            flipped={flipped}
            selected={interactive ? selected : null}
            targets={targets}
            lastMove={lastMove}
            checkSide={checkSide}
            interactive={interactive}
            onSquareClick={onSquareClick}
            canDrag={(sq) => board[sq.r][sq.c]?.side === game.turn}
            onSelect={setSelected}
            onDrop={onDrop}
          />
          <CapturedRow side={bottomSide} pieces={captured[bottomSide]} lead={materialLead(captured, bottomSide)} />
        </section>

        <aside className="panel">
          {statusBox}
          <RepetitionNote warning={warning} />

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
                <button onClick={onNewGame}><Icon name="plus" size={18} /> Ván mới</button>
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

      {game.result && dismissed !== resultKey && (
        <GameOverDialog result={game.result} onClose={() => setDismissed(resultKey)}>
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
