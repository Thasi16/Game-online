import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { GameState, Side, Square, capturedUntil, isInCheck, legalTargets, newGame, opposite, playMove, repetitionWarning, sameSquare } from '../engine';
import { useChat, useRoom, useServerNow, useUid } from '../online/hooks';
import { ChatMessage, NAME_MAX, Room, enterRoom, leaveRoom, markOffline, sendChat, tableAction } from '../online/room';
import {
  ActionError,
  OnlineGame,
  RoomSettings,
  Seat,
  Table,
  answerOffer,
  cancelOffer,
  claimAbandon,
  claimTimeout,
  clockView,
  decodeMove,
  gameState,
  isPlaying,
  makeOffer,
  move,
  reconnectLeft,
  resign,
  sideOf,
  sit,
  standUp,
} from '../online/table';
import { BoardView, isTarget } from './BoardView';
import { navigate, saveName, savedName } from './nav';
import { GuideButton } from './Guide';
import { materialLead } from './pieces';
import {
  CapturedRow,
  FOCUS_KEY,
  GameOverDialog,
  RepetitionNote,
  SIDE_NAME,
  SoundToggle,
  resultText,
  useStoredFlag,
} from './shared';
import { useGameSounds } from './sounds';

/** Rời phòng khi trang này bị đóng (chuyển trang). Hoãn một chút để React StrictMode gắn lại không bị tính là rời. */
let pendingLeave: { code: string; timer: number } | null = null;

export default function OnlineRoom({ code }: { code: string }) {
  const [name, setName] = useState(savedName);
  if (!name) return <NamePrompt onDone={setName} code={code} />;
  return <RoomView code={code} name={name} />;
}

function NamePrompt({ code, onDone }: { code: string; onDone: (n: string) => void }) {
  const [value, setValue] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    const n = value.trim();
    if (!n) return;
    saveName(n);
    onDone(n);
  }
  return (
    <div className="app home">
      <header>
        <h1>Cờ Tướng Online</h1>
        <span className="subtitle">Phòng {code}</span>
      </header>
      <form className="card narrow" onSubmit={submit}>
        <h2>Nhập tên để vào phòng</h2>
        <label className="field">
          <span>Tên của bạn</span>
          <input autoFocus value={value} maxLength={NAME_MAX} onChange={(e) => setValue(e.target.value)} />
        </label>
        <div className="actions">
          <button className="primary">Vào phòng</button>
        </div>
      </form>
    </div>
  );
}

function fmt(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function settingsText(s: RoomSettings): string {
  const parts = [`${s.totalMs / 60_000} phút mỗi bên`];
  parts.push(s.perMoveMs ? `${s.perMoveMs / 1000} giây mỗi nước` : 'không giới hạn mỗi nước');
  if (s.incMs) parts.push(`+${s.incMs / 1000} giây mỗi nước`);
  return parts.join(' · ');
}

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
    return g.result ? { ...base, result: g.result } : base;
  }, [g]);
}

function RoomView({ code, name }: { code: string; name: string }) {
  const { uid, error: authError } = useUid();
  const room = useRoom(code, uid);
  const chat = useChat(code, uid);
  const now = useServerNow();
  const exists = !!room;

  // Vào phòng: ghi tên vào danh sách, tự đánh dấu offline khi mất kết nối.
  useEffect(() => {
    if (!uid || !exists) return;
    if (pendingLeave?.code === code) {
      clearTimeout(pendingLeave.timer);
      pendingLeave = null;
    }
    let stop: (() => void) | null = null;
    let cancelled = false;
    enterRoom(code, name).then((s) => (cancelled ? s() : (stop = s)));
    return () => {
      cancelled = true;
      stop?.();
      pendingLeave = {
        code,
        timer: window.setTimeout(() => {
          pendingLeave = null;
          leaveQuietly(code, uid);
        }, 300),
      };
    };
  }, [code, name, uid, exists]);

  if (authError) return <Message text={`Không kết nối được máy chủ: ${authError}`} />;
  if (room === undefined) return <Message text={`Đang vào phòng ${code}…`} />;
  if (room === null) return <Message text={`Không tìm thấy phòng ${code}. Có thể mọi người đã rời phòng nên phòng đã bị xoá.`} />;
  return <RoomScreen room={room} uid={uid!} name={name} chat={chat} now={now} />;
}

/** Chuyển trang khi đang ngồi trong ván: chỉ tính là mất kết nối (còn 60 giây quay lại). Còn lại thì rời hẳn. */
function leaveQuietly(code: string, uid: string) {
  import('firebase/database').then(async ({ get, ref }) => {
    const { firebase } = await import('../online/firebase');
    const { normalizeTable } = await import('../online/table');
    const t = normalizeTable((await get(ref(firebase().db, `rooms/${code}/table`))).val());
    if (isPlaying(t) && sideOf(t, uid)) await markOffline(code);
    else await leaveRoom(code);
  }).catch(() => {});
}

function Message({ text }: { text: string }) {
  return (
    <div className="app home">
      <header>
        <h1>Cờ Tướng Online</h1>
      </header>
      <section className="card narrow">
        <p>{text}</p>
        <div className="actions">
          <button onClick={() => navigate({ page: 'home' })}>Về trang chủ</button>
        </div>
      </section>
    </div>
  );
}

interface ScreenProps {
  room: Room;
  uid: string;
  name: string;
  chat: ChatMessage[];
  now: number;
}

function RoomScreen({ room, uid, name, chat, now }: ScreenProps) {
  const { code, settings, members, table } = room;
  const g = table.game;
  const state = useGameState(g);
  const playing = isPlaying(table);
  const mySide = sideOf(table, uid);

  const [selected, setSelected] = useState<Square | null>(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<'resign' | 'leave' | null>(null);
  const [copied, setCopied] = useState(false);
  const [manualFlip, setManualFlip] = useState(false);
  const [lastSide, setLastSide] = useState<Side | null>(null);
  /** Vòng chọn chơi/xem mà mình đã bấm "Chỉ xem". */
  const [watchingRound, setWatchingRound] = useState<string | null>(null);
  const [focusPref, setFocus] = useStoredFlag(FOCUS_KEY);
  /** Số ván mà mình đã đóng hộp kết quả. */
  const [dismissedGame, setDismissedGame] = useState<number | null>(null);
  useGameSounds(state);

  /** Ván mình đã ngồi chơi (để hộp kết quả nói "Bạn thắng/thua"). */
  const [myGame, setMyGame] = useState<{ no: number; side: Side } | null>(null);
  useEffect(() => {
    if (mySide) setLastSide(mySide);
    if (mySide && playing) setMyGame({ no: table.gameNo, side: mySide });
  }, [mySide, playing, table.gameNo]);

  // Lỗi tự ẩn sau vài giây.
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(''), 4000);
    return () => clearTimeout(t);
  }, [error]);

  async function act(fn: (t: Table, now: number) => Table | null) {
    try {
      await tableAction(code, fn);
    } catch (e) {
      setError(e instanceof ActionError ? e.message : `Lỗi kết nối: ${(e as Error).message}`);
    }
  }

  // Trọng tài: ai trong phòng cũng kiểm tra hết giờ / mất kết nối quá 60 giây.
  const lastClaim = useRef(0);
  useEffect(() => {
    if (now - lastClaim.current < 2000) return;
    const due = claimTimeout(table, settings, now) ?? claimAbandon(table, members, settings, now);
    if (!due) return;
    lastClaim.current = now;
    act((t, n) => claimTimeout(t, settings, n) ?? claimAbandon(t, members, settings, n));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, table, members, settings]);

  // Bỏ chọn quân khi thế cờ thay đổi.
  useEffect(() => setSelected(null), [g?.moves.length, g?.result]);

  const board = state?.board ?? newGame().board;
  const lastMove = state && state.history.length > 0 ? state.history[state.history.length - 1].move : null;
  const checkSide = state && !state.result && isInCheck(board, state.turn) ? state.turn : null;
  const captured = useMemo(() => (state ? capturedUntil(state) : { r: [], b: [] }), [state]);
  const myTurn = playing && !!state && mySide === state.turn;
  const targets = useMemo(() => (selected && myTurn ? legalTargets(board, selected) : []), [selected, myTurn, board]);
  const warning = useMemo(() => (state && playing ? repetitionWarning(state) : null), [state, playing]);

  function onSquareClick(sq: Square) {
    if (!myTurn) return;
    const p = board[sq.r][sq.c];
    if (selected && isTarget(targets, sq)) {
      const m = { from: selected, to: sq };
      setSelected(null);
      act((t, n) => move(t, uid, m, settings, n));
      return;
    }
    if (p && p.side === mySide) setSelected(selected && sameSquare(selected, sq) ? null : sq);
    else setSelected(null);
  }

  function onDrop(from: Square, to: Square) {
    if (!myTurn) return;
    if (!legalTargets(board, from).some((t) => sameSquare(t, to))) return setSelected(from);
    setSelected(null);
    act((t, n) => move(t, uid, { from, to }, settings, n));
  }

  const viewSide = mySide ?? lastSide ?? 'r';
  const flipped = (viewSide === 'b') !== manualFlip;
  const topSide: Side = flipped ? 'r' : 'b';
  const bottomSide = opposite(topSide);

  const names: Record<Side, string> = {
    r: table.seats.r?.name ?? (g?.result ? g.players.r : ''),
    b: table.seats.b?.name ?? (g?.result ? g.players.b : ''),
  };
  const clocks = g ? clockView(g, settings, now) : { total: { r: settings.totalMs, b: settings.totalMs }, perMove: null, running: null };

  const round = g?.result ? `sau-${table.gameNo}` : `truoc-${table.gameNo + 1}`;
  const watching = watchingRound === round;

  async function leave() {
    if (playing && mySide && confirm !== 'leave') return setConfirm('leave');
    setConfirm(null);
    if (playing && mySide) await act((t, n) => resign(t, uid, settings, n));
    if (pendingLeave) {
      clearTimeout(pendingLeave.timer);
      pendingLeave = null;
    }
    await leaveRoom(code).catch(() => {});
    navigate({ page: 'home' });
  }

  async function copyLink() {
    const url = `${location.origin}/?phong=${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      prompt('Sao chép link này gửi cho bạn bè:', url);
    }
  }

  let status: string;
  if (g?.result) status = resultText(g.result, g.players);
  else if (playing && state) status = `Lượt ${SIDE_NAME[state.turn]} (${names[state.turn]})${myTurn ? ' · đến lượt bạn' : ''}${checkSide ? ' · Đang bị chiếu!' : ''}`;
  else status = 'Đang chờ đủ 2 người chơi';

  const online = Object.entries(members).filter(([id, m]) => m.online || sideOf(table, id));

  // Chế độ tập trung chỉ khi đang chơi và không có lời đề nghị nào cần mình trả lời.
  const needsAnswer = !!(g?.offer && mySide && g.offer.by !== mySide);
  const focus = focusPref && playing && !needsAnswer && !confirm;
  const statusBox = (
    <div className={`status${g?.result ? ' over' : ''}${checkSide ? ' check' : ''}`}>
      {playing && state && <span className={`turn-dot side-${state.turn}`} />}
      {status}
    </div>
  );

  return (
    <div className={`app room${focus ? ' focus' : ''}`}>
      <header>
        <button className="link" onClick={leave}>
          ← Rời phòng
        </button>
        <h1>
          Phòng <span className="room-code">{code}</span>
        </h1>
        <button className="copy" onClick={copyLink}>
          {copied ? 'Đã chép link!' : 'Sao chép link mời'}
        </button>
        <span className="subtitle">{settingsText(settings)}</span>
        <GuideButton className="link guide-link" />
      </header>

      <div className="focus-bar">
        {statusBox}
        <button onClick={() => setFocus(false)}>Thoát chế độ tập trung</button>
        <RepetitionNote warning={warning} names={names} />
      </div>
      {focus && error && <p className="error focus-error">{error}</p>}

      <main>
        <section className="board-area">
          <PlayerBar side={topSide} name={names[topSide]} me={mySide === topSide} seat={table.seats[topSide]} room={room} now={now} clock={clocks} />
          <CapturedRow side={topSide} pieces={captured[topSide]} lead={materialLead(captured, topSide)} />
          <BoardView
            board={board}
            flipped={flipped}
            selected={selected}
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
          <PlayerBar side={bottomSide} name={names[bottomSide]} me={mySide === bottomSide} seat={table.seats[bottomSide]} room={room} now={now} clock={clocks} />
        </section>

        <aside className="panel">
          {statusBox}
          <RepetitionNote warning={warning} names={names} />
          {error && <p className="error">{error}</p>}

          {playing ? (
            <GameActions
              g={g!}
              mySide={mySide}
              names={names}
              confirm={confirm}
              setConfirm={setConfirm}
              onLeave={leave}
              act={act}
              uid={uid}
              settings={settings}
            />
          ) : (
            <SeatPanel
              table={table}
              uid={uid}
              name={name}
              watching={watching}
              setWatching={(w) => setWatchingRound(w ? round : null)}
              act={act}
              settings={settings}
            />
          )}

          <div className="actions">
            <button onClick={() => setManualFlip((f) => !f)}>Lật bàn cờ</button>
            <SoundToggle />
            {playing && (
              <button onClick={() => setFocus(true)} title="Ẩn bảng bên, phóng to bàn cờ">
                Chế độ tập trung
              </button>
            )}
          </div>

          <div className="members">
            <h3>Trong phòng ({online.filter(([, m]) => m.online).length})</h3>
            <ul>
              {online.map(([id, m]) => {
                const s = sideOf(table, id);
                return (
                  <li key={id} className={m.online ? '' : 'offline'}>
                    {s && <span className={`turn-dot side-${s}`} />}
                    {m.name}
                    {id === uid && ' (bạn)'}
                    <span className="role">{s ? SIDE_NAME[s] : 'xem'}{m.online ? '' : ' · mất kết nối'}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <Chat code={code} name={name} uid={uid} messages={chat} />
        </aside>
      </main>

      {g?.result && dismissedGame !== table.gameNo && (
        <GameOverDialog result={g.result} names={g.players} mySide={myGame?.no === table.gameNo ? myGame.side : null} onClose={() => setDismissedGame(table.gameNo)}>
          {!mySide && (
            <button
              className="primary"
              onClick={() => {
                setDismissedGame(table.gameNo);
                setWatchingRound(null);
                act((t, n) => sit(t, { uid, name }, 'random', settings, n));
              }}
            >
              Vào chơi ván tiếp
            </button>
          )}
          <button
            onClick={() => {
              setDismissedGame(table.gameNo);
              if (!mySide) setWatchingRound(round);
            }}
          >
            {mySide ? 'Đóng' : 'Chỉ xem'}
          </button>
        </GameOverDialog>
      )}
    </div>
  );
}

function PlayerBar(props: {
  side: Side;
  name: string;
  me: boolean;
  seat: Seat | undefined;
  room: Room;
  now: number;
  clock: ReturnType<typeof clockView>;
}) {
  const { side, name, me, seat, room, now, clock } = props;
  const running = clock.running === side;
  const away = reconnectLeft(seat, room.members, now);
  return (
    <div className={`player-bar${running ? ' running' : ''}`}>
      <span className={`turn-dot side-${side}`} />
      <span className="player-name">
        {name || <em className="muted">Ghế trống</em>}
        {me && <span className="you"> (bạn)</span>}
      </span>
      {away !== null && <span className="away">Mất kết nối · còn {Math.ceil(away / 1000)} giây</span>}
      {running && clock.perMove !== null && (
        <span className={`clock per-move${clock.perMove < 10_000 ? ' low' : ''}`} title="Thời gian còn lại cho nước này">
          {fmt(clock.perMove)}
        </span>
      )}
      <span className={`clock${running && clock.total[side] < 30_000 ? ' low' : ''}`} title="Tổng thời gian còn lại">
        {fmt(clock.total[side])}
      </span>
    </div>
  );
}

type Act = (fn: (t: Table, now: number) => Table | null) => Promise<void>;

function GameActions(props: {
  g: OnlineGame;
  mySide: Side | null;
  names: Record<Side, string>;
  confirm: 'resign' | 'leave' | null;
  setConfirm: (c: 'resign' | 'leave' | null) => void;
  onLeave: () => void;
  act: Act;
  uid: string;
  settings: RoomSettings;
}) {
  const { g, mySide, names, confirm, setConfirm, onLeave, act, uid, settings } = props;
  const offer = g.offer;
  const what = (k: 'draw' | 'takeback') => (k === 'draw' ? 'cầu hòa' : 'xin đi lại');

  if (confirm === 'resign' || confirm === 'leave') {
    return (
      <div className="confirm">
        <p>{confirm === 'resign' ? 'Bạn chắc chắn xin thua?' : 'Rời phòng khi đang chơi sẽ bị xử thua. Vẫn rời?'}</p>
        <div className="actions">
          <button
            className="primary"
            onClick={() => {
              if (confirm === 'leave') onLeave();
              else {
                setConfirm(null);
                act((t, n) => resign(t, uid, settings, n));
              }
            }}
          >
            {confirm === 'resign' ? 'Xin thua' : 'Rời phòng'}
          </button>
          <button onClick={() => setConfirm(null)}>Chơi tiếp</button>
        </div>
      </div>
    );
  }

  return (
    <>
      {offer && mySide && offer.by !== mySide && (
        <div className="confirm">
          <p>
            {names[offer.by]} {what(offer.kind)}. Bạn có đồng ý không?
          </p>
          <div className="actions">
            <button className="primary" onClick={() => act((t, n) => answerOffer(t, uid, true, settings, n))}>
              Đồng ý
            </button>
            <button onClick={() => act((t, n) => answerOffer(t, uid, false, settings, n))}>Từ chối</button>
          </div>
        </div>
      )}
      {offer && mySide && offer.by === mySide && (
        <div className="confirm">
          <p>Bạn đã {what(offer.kind)}, đang chờ đối thủ trả lời…</p>
          <div className="actions">
            <button onClick={() => act((t) => cancelOffer(t, uid))}>Rút lại</button>
          </div>
        </div>
      )}
      {offer && !mySide && (
        <p className="note">
          {SIDE_NAME[offer.by]} ({names[offer.by]}) đang {what(offer.kind)}.
        </p>
      )}
      {mySide ? (
        <div className="actions">
          <button disabled={!!offer} onClick={() => act((t) => makeOffer(t, uid, 'draw'))}>
            Cầu hòa
          </button>
          <button disabled={!!offer} onClick={() => act((t) => makeOffer(t, uid, 'takeback'))}>
            Xin đi lại
          </button>
          <button className="danger" onClick={() => setConfirm('resign')}>
            Xin thua
          </button>
        </div>
      ) : (
        <p className="note">Bạn đang xem ván này. Hết ván sẽ được chọn vào chơi.</p>
      )}
    </>
  );
}

function SeatPanel(props: {
  table: Table;
  uid: string;
  name: string;
  watching: boolean;
  setWatching: (w: boolean) => void;
  act: Act;
  settings: RoomSettings;
}) {
  const { table, uid, name, watching, setWatching, act, settings } = props;
  const mySide = sideOf(table, uid);
  const me = { uid, name };
  const over = !!table.game?.result;
  const title = over ? `Ván ${table.gameNo} đã xong. Ai muốn chơi ván tiếp?` : 'Chọn vào chơi hoặc chỉ xem';

  if (mySide) {
    return (
      <div className="confirm">
        <p>Bạn đã ngồi bên {SIDE_NAME[mySide]}. Đang chờ người chơi còn lại…</p>
        <div className="actions">
          <button onClick={() => act((t) => standUp(t, uid))}>Đứng dậy (chỉ xem)</button>
        </div>
      </div>
    );
  }

  if (watching) {
    return (
      <div className="actions">
        <span className="muted">Bạn đang xem.</span>
        <button onClick={() => setWatching(false)}>Vào chơi</button>
      </div>
    );
  }

  const seatBtn = (side: Side) => {
    const s = table.seats[side];
    return (
      <div className="seat-row" key={side}>
        <span className={`turn-dot side-${side}`} />
        <span className="seat-side">{SIDE_NAME[side]}</span>
        {s ? (
          <span className="seat-taken">{s.name}</span>
        ) : (
          <button className="primary" onClick={() => act((t, n) => sit(t, me, side, settings, n))}>
            Ngồi bên {SIDE_NAME[side]}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="confirm seat-panel">
      <p>{title}</p>
      {seatBtn('r')}
      {seatBtn('b')}
      <div className="actions">
        <button onClick={() => act((t, n) => sit(t, me, 'random', settings, n))}>Chơi, chọn bên ngẫu nhiên</button>
        <button onClick={() => setWatching(true)}>Chỉ xem</button>
      </div>
      <p className="muted small">Đỏ đi trước. Đủ 2 người là ván bắt đầu ngay, đồng hồ Đỏ chạy luôn.</p>
    </div>
  );
}

function Chat({ code, name, uid, messages }: { code: string; name: string; uid: string; messages: ChatMessage[] }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    try {
      await sendChat(code, name, t);
      setErr('');
    } catch (e2) {
      setErr(`Không gửi được: ${(e2 as Error).message}`);
      setText(t);
    }
  }

  return (
    <div className="chat">
      <h3>Trò chuyện</h3>
      <div className="chat-list" ref={listRef}>
        {messages.length === 0 && <p className="muted small">Chưa có tin nhắn.</p>}
        {messages.map((m) => (
          <p key={m.id} className={m.uid === uid ? 'mine' : ''}>
            <b>{m.name}:</b> {m.text}
          </p>
        ))}
      </div>
      {err && <p className="error">{err}</p>}
      <form className="chat-form" onSubmit={submit}>
        <input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Nhập tin nhắn…" />
        <button className="primary">Gửi</button>
      </form>
    </div>
  );
}
