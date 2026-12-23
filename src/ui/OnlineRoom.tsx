import { FormEvent, useEffect, useRef, useState } from 'react';
import { Side, opposite } from '../engine';
import { useChat, useRoom, useServerNow, useUid } from '../online/hooks';
import { ChatMessage, NAME_MAX, Room, enterRoom, leaveRoom, markOffline, tableAction } from '../online/room';
import { Chat } from './Chat';
import { CardRoomScreen } from './cards/CardRoom';
import {
  ActionError,
  GameKind,
  OnlineGame,
  RoomSettings,
  Seat,
  Table,
  answerOffer,
  cancelOffer,
  claimAbandon,
  claimTimeout,
  clockView,
  isPlaying,
  makeOffer,
  move,
  reconnectLeft,
  resign,
  sideOf,
  sit,
  standUp,
} from '../online/table';
import { AnyGame, isCardGame, navigate, saveName, savedName } from './nav';
import { Icon } from './icons';
import { TopBar } from './TopBar';
import { GuideButton } from './Guide';
import { ChessGuideButton } from './chess/ChessGuide';
import { useChessPane } from './chess/ChessPane';
import { FOCUS_KEY, GameOverDialog, useStoredFlag } from './shared';
import { useXiangqiPane } from './XiangqiPane';

/** Rời phòng khi trang này bị đóng (chuyển trang). Hoãn một chút để React StrictMode gắn lại không bị tính là rời. */
let pendingLeave: { code: string; timer: number } | null = null;
/** Phòng vừa bấm "Rời phòng": việc dọn phòng đang chạy nền, không cần rời lần nữa khi trang đóng. */
let leavingCode: string | null = null;

/** Rời phòng ngay: chuyển trang luôn, việc dọn phòng (xin thua, nhường ghế, xoá phòng trống) chạy sau. */
function leaveNow(code: string, game: AnyGame, job: () => Promise<unknown>) {
  leavingCode = code;
  cancelPendingLeave();
  navigate({ page: 'lobby', game });
  job().catch(() => {});
}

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
      <SimpleHeader />
      <form className="card narrow" onSubmit={submit}>
        <h2>Vào phòng {code}</h2>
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

function SimpleHeader() {
  return (
    <header className="topbar">
      <button className="back" onClick={() => navigate({ page: 'home' })}>
        <Icon name="back" />
        <span className="back-text">Chọn trò chơi</span>
      </button>
    </header>
  );
}

function fmt(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function settingsText(s: RoomSettings): string {
  const parts = [s.game === 'chess' ? 'Cờ vua' : 'Cờ tướng', `${s.totalMs / 60_000} phút mỗi bên`];
  parts.push(s.perMoveMs ? `${s.perMoveMs / 1000} giây mỗi nước` : 'không giới hạn mỗi nước');
  if (s.incMs) parts.push(`+${s.incMs / 1000} giây mỗi nước`);
  return parts.join(' · ');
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
    if (leavingCode === code) leavingCode = null;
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
      if (leavingCode === code) return;
      pendingLeave = {
        code,
        timer: window.setTimeout(() => {
          pendingLeave = null;
          leaveQuietly(code, uid);
        }, 300),
      };
    };
  }, [code, name, uid, exists]);

  const gameKind = room?.settings.game;
  useEffect(() => {
    const names: Record<string, string> = { xiangqi: 'Cờ tướng', chess: 'Cờ vua', poker: 'Poker', blackjack: 'Blackjack', sam: 'Sâm lốc' };
    document.title = `Phòng ${code}${gameKind ? ` · ${names[gameKind] ?? ''}` : ''}`;
  }, [code, gameKind]);

  if (authError) return <Message text={`Không kết nối được máy chủ: ${authError}`} />;
  if (room === undefined) return <Message text={`Đang vào phòng ${code}…`} />;
  if (room === null) return <Message text={`Không tìm thấy phòng ${code}. Có thể mọi người đã rời phòng nên phòng đã bị xoá.`} />;
  if (isCardGame(room.settings.game)) return <CardRoomScreen room={room} uid={uid!} name={name} chat={chat} now={now} onLeave={(job) => leaveNow(code, room.settings.game as AnyGame, job)} />;
  return <RoomScreen room={room} uid={uid!} name={name} chat={chat} now={now} />;
}

function cancelPendingLeave() {
  if (pendingLeave) {
    clearTimeout(pendingLeave.timer);
    pendingLeave = null;
  }
}

/** Chuyển trang khi đang ngồi trong ván: chỉ tính là mất kết nối (còn 60 giây quay lại). Còn lại thì rời hẳn. */
function leaveQuietly(code: string, uid: string) {
  import('firebase/database').then(async ({ get, ref }) => {
    const { firebase } = await import('../online/firebase');
    const { normalizeTable } = await import('../online/table');
    const raw = (await get(ref(firebase().db, `rooms/${code}/table`))).val();
    const { parseCardTable, cardAction } = await import('../cards/online');
    const ct = parseCardTable(raw);
    if (ct) {
      const { inHand, handIdx, seatOf, standUp } = await import('../cards/table');
      if (inHand(ct) && handIdx(ct, uid) >= 0) return markOffline(code);
      if (seatOf(ct, uid) >= 0) await cardAction(code, (t) => standUp(t, uid)).catch(() => {});
      return leaveRoom(code);
    }
    const t = normalizeTable(raw);
    if (isPlaying(t) && sideOf(t, uid)) await markOffline(code);
    else await leaveRoom(code);
  }).catch(() => {});
}

function Message({ text }: { text: string }) {
  return (
    <div className="app home">
      <SimpleHeader />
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
  const kind: GameKind = settings.game === 'chess' ? 'chess' : 'xiangqi';
  const playing = isPlaying(table);
  const mySide = sideOf(table, uid);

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

  // Phần riêng của từng loại cờ (bàn cờ, quân bị ăn...). Cả hai hook luôn được gọi, chỉ một cái hoạt động.
  const paneArgs = { g, playing, mySide, onMove: (m: string) => act((t, n) => move(t, uid, m, settings, n)) };
  const xiangqi = useXiangqiPane({ ...paneArgs, active: kind === 'xiangqi' });
  const chess = useChessPane({ ...paneArgs, active: kind === 'chess' });
  const pane = kind === 'chess' ? chess : xiangqi;
  const sn = pane.sideName;
  const myTurn = playing && !!pane.turn && mySide === pane.turn;
  const checkSide = pane.check;

  const viewSide = mySide ?? lastSide ?? 'r';
  const flipped = (viewSide === 'b') !== manualFlip;
  const topSide: Side = flipped ? 'r' : 'b';
  const bottomSide = opposite(topSide);
  const Guide = kind === 'chess' ? ChessGuideButton : GuideButton;

  const names: Record<Side, string> = {
    r: table.seats.r?.name ?? (g?.result ? g.players.r : ''),
    b: table.seats.b?.name ?? (g?.result ? g.players.b : ''),
  };
  const clocks = g ? clockView(g, settings, now) : { total: { r: settings.totalMs, b: settings.totalMs }, perMove: null, running: null };

  const round = g?.result ? `sau-${table.gameNo}` : `truoc-${table.gameNo + 1}`;
  const watching = watchingRound === round;

  function leave() {
    if (playing && mySide && confirm !== 'leave') return setConfirm('leave');
    const wasPlaying = playing && !!mySide;
    leaveNow(code, kind, async () => {
      if (wasPlaying) await tableAction(code, (t, n) => resign(t, uid, settings, n)).catch(() => {});
      await leaveRoom(code);
    });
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
  if (g?.result) status = pane.resultText(g.result, g.players);
  else if (playing && pane.turn) status = `Lượt ${sn[pane.turn]} (${names[pane.turn]})${myTurn ? ' · đến lượt bạn' : ''}${checkSide ? ' · Đang bị chiếu!' : ''}`;
  else status = 'Đang chờ đủ 2 người chơi';

  const online = Object.entries(members).filter(([id, m]) => m.online || sideOf(table, id));

  // Chế độ tập trung chỉ khi đang chơi và không có lời đề nghị nào cần mình trả lời.
  const needsAnswer = !!(g?.offer && mySide && g.offer.by !== mySide);
  const focus = focusPref && playing && !needsAnswer && !confirm;
  const statusBox = (
    <div className={`status${g?.result ? ' over' : ''}${checkSide ? ' check' : ''}`}>
      {playing && pane.turn && <span className={`turn-dot side-${pane.turn}`} />}
      {status}
    </div>
  );

  return (
    <div data-game={kind} className={`app room${kind === 'chess' ? ' chess' : ''}${focus ? ' focus' : ''}${playing ? '' : ' waiting'}`}>
      <TopBar
        back="Rời phòng"
        onBack={leave}
        title={
          <>
            <span className="room-word">Phòng </span>
            <span className="room-code">{code}</span>
          </>
        }
        sub={settingsText(settings)}
        guide={<Guide className="tool wide" />}
      >
        <button className="tool wide invite" onClick={copyLink} aria-label="Chép link mời" title="Chép link mời">
          <Icon name="link" /> <span className={copied ? '' : 'invite-text'}>{copied ? 'Đã chép' : 'Chép link mời'}</span>
        </button>
      </TopBar>

      <div className="focus-bar">
        {statusBox}
        <button className="exit-focus" onClick={() => setFocus(false)}>
          Thoát chế độ tập trung
        </button>
        {pane.warning}
      </div>
      {focus && error && <p className="error focus-error">{error}</p>}

      <main>
        <section className="board-area">
          {pane.render({
            flipped,
            top: <PlayerBar side={topSide} name={names[topSide]} me={mySide === topSide} seat={table.seats[topSide]} room={room} now={now} clock={clocks} />,
            bottom: <PlayerBar side={bottomSide} name={names[bottomSide]} me={mySide === bottomSide} seat={table.seats[bottomSide]} room={room} now={now} clock={clocks} />,
          })}
        </section>

        <aside className="panel">
          {statusBox}
          {pane.warning}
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
              sn={sn}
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
              sn={sn}
            />
          )}

          <div className="actions">
            <button onClick={() => setManualFlip((f) => !f)}><Icon name="flip" size={18} /> Lật bàn</button>
            {playing && (
              <button onClick={() => setFocus(true)} title="Ẩn bảng bên, phóng to bàn cờ">
                <Icon name="expand" size={18} /> Tập trung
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
                    <span className="role">{s ? sn[s] : 'xem'}{m.online ? '' : ' · mất kết nối'}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <Chat code={code} name={name} uid={uid} messages={chat} />
        </aside>
      </main>

      {g?.result && dismissedGame !== table.gameNo && (
        <GameOverDialog result={g.result} text={pane.resultText(g.result, g.players)} names={g.players} mySide={myGame?.no === table.gameNo ? myGame.side : null} onClose={() => setDismissedGame(table.gameNo)}>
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
  sn: Record<Side, string>;
}) {
  const { g, mySide, names, confirm, setConfirm, onLeave, act, uid, settings, sn } = props;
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
          {sn[offer.by]} ({names[offer.by]}) đang {what(offer.kind)}.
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
  sn: Record<Side, string>;
}) {
  const { table, uid, name, watching, setWatching, act, settings, sn } = props;
  const mySide = sideOf(table, uid);
  const me = { uid, name };
  const over = !!table.game?.result;
  const title = over ? `Ván ${table.gameNo} đã xong. Ai muốn chơi ván tiếp?` : 'Chọn vào chơi hoặc chỉ xem';

  if (mySide) {
    return (
      <div className="confirm">
        <p>Bạn đã ngồi bên {sn[mySide]}. Đang chờ người thứ hai vào ngồi.</p>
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
        <span className="seat-side">{sn[side]}</span>
        {s ? (
          <span className="seat-taken">{s.name}</span>
        ) : (
          <button className="primary" onClick={() => act((t, n) => sit(t, me, side, settings, n))}>
            Ngồi bên {sn[side]}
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
      <p className="muted small">
        {sn.r} đi trước. Đủ 2 người là ván bắt đầu ngay, đồng hồ {sn.r} chạy luôn.
      </p>
    </div>
  );
}
