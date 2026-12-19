import { ReactNode, Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Card } from '../../cards/cards';
import { BJ_MAX_BET, BJ_MIN_BET, BjState, bjOptions, handValue, isBlackjack } from '../../cards/blackjack';
import { PkState, pkOptions } from '../../cards/poker';
import { COMBO_NAME, SamState, checkPlay, nextHasOne, sortSam } from '../../cards/sam';
import {
  CARD_GAMES,
  CardTable,
  addBot,
  act,
  canStart,
  handIdx,
  inHand,
  removeBot,
  seatOf,
  sitDown,
  standUp,
  startHand,
  turnDeadline,
} from '../../cards/table';
import { cryptoRng } from '../../cards/cards';
import { CardRow, PlayingCard } from './PlayingCard';
import { playSound } from '../sounds';
import { ViewToggle, use3D, useImmersive } from '../view3d';

// Three.js chỉ tải khi bật 3D.
const CardTable3D = lazy(() => import('./CardTable3D'));

export type Change = (t: CardTable, now: number) => CardTable | null;

interface Props {
  table: CardTable;
  me: string;
  myName: string;
  now: number;
  send: (fn: Change) => void;
  /** Người có tên trong phòng nhưng đang mất kết nối (online). */
  away?: (uid: string) => number | null;
  /** Chơi một mình: không hiện nút ngồi/đứng của người khác. */
  local?: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPlayer = { id: string; name: string; chips: number; [k: string]: any };

function secs(ms: number) {
  return Math.max(0, Math.ceil(ms / 1000));
}

export function CardTableView({ table, me, myName, now, send, away, local }: Props) {
  const def = CARD_GAMES[table.kind];
  const hand = table.hand;
  const playing = inHand(table);
  const mySeat = seatOf(table, me);
  const myIdx = handIdx(table, me);
  const waiting: number[] = playing ? def.waiting(hand) : [];
  const myTurn = myIdx >= 0 && waiting.includes(myIdx);
  const deadline = turnDeadline(table);
  const summary = hand && !playing ? def.summary(hand) : null;

  useTurnSound(myTurn, table.handNo);
  useTurnScroll(myTurn, table.handNo);

  const doAct = (a: unknown) => send((t, n) => act(t, me, a, n, cryptoRng));

  // Thứ tự ghế: mình ở dưới cùng, những người còn lại xếp theo chiều đánh.
  const n = table.seats.length;
  const base = mySeat >= 0 ? mySeat : 0;
  const order = Array.from({ length: n }, (_, k) => (base + k) % n);
  const bottom = mySeat >= 0 ? mySeat : -1;
  // Đang có ván thì ẩn ghế trống cho gọn (người đang xem vẫn thấy để ngồi vào chờ ván sau).
  const others = order.filter((i) => i !== bottom && (table.seats[i] || !playing || mySeat < 0));

  const playerOf = (seat: number): AnyPlayer | null => {
    const s = table.seats[seat];
    if (!hand || !s) return null;
    return (hand.players as AnyPlayer[]).find((p) => p.id === s.uid) ?? null;
  };

  const seatBox = (seat: number, big: boolean) => {
    const s = table.seats[seat];
    const p = playerOf(seat);
    const idx = p ? (hand.players as AnyPlayer[]).indexOf(p) : -1;
    const turn = idx >= 0 && waiting.includes(idx) && waiting.length === 1;
    const awayMs = s && !s.bot && away ? away(s.uid) : null;
    if (!s) {
      return (
        <div className="seat empty" key={seat}>
          <span className="muted">Ghế trống</span>
          <div className="seat-buttons">
            {mySeat < 0 && !local && (
              <button className="primary" onClick={() => send((t) => sitDown(t, seat, { uid: me, name: myName }))}>
                Ngồi vào
              </button>
            )}
            {(mySeat >= 0 || local) && <button onClick={() => send((t) => addBot(t, seat))}>+ Thêm máy</button>}
          </div>
        </div>
      );
    }
    const chips = p && playing ? p.chips : table.chips[s.uid] ?? 0;
    const delta = summary?.delta[s.uid];
    return (
      <div className={`seat${turn ? ' turn' : ''}${big ? ' me' : ''}${p?.folded ? ' folded' : ''}`} key={seat}>
        <div className="seat-head">
          <span className="seat-name">
            {s.bot && '🤖 '}
            {s.name}
            {s.uid === me && ' (bạn)'}
          </span>
          <span className="chips" title="Tiền (chip ảo)">
            {chips}
          </span>
        </div>
        {p ? <SeatCards kind={table.kind} hand={hand} p={p} idx={idx} mine={s.uid === me} big={big} /> : <span className="muted small">{hand && playing ? 'Chờ ván sau' : 'Đang chờ'}</span>}
        <div className="seat-foot">
          {turn && deadline && !s.bot && <span className="timer">{secs(Math.min(deadline - now, table.turnMs))} giây</span>}
          {turn && (!deadline || s.bot) && <span className="timer">{s.uid === me ? 'Đến lượt bạn' : 'Đang nghĩ…'}</span>}
          {awayMs !== null && <span className="away">Mất kết nối</span>}
          {delta !== undefined && <span className={`delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}`}>{delta > 0 ? `+${delta}` : delta}</span>}
          {s.bot && !playing && (
            <button className="link small" onClick={() => send((t) => removeBot(t, seat))}>
              Bỏ máy
            </button>
          )}
        </div>
      </div>
    );
  };

  const [is3D, set3D] = use3D();
  useImmersive(is3D);
  const startWhy = canStart(table);
  const nextIn = !playing && hand && deadline ? secs(deadline - now) : null;

  // Sâm: các lá đang chọn dùng chung cho hàng bài trên tay và nút Đánh.
  const [samSel, setSamSel] = useState<Card[]>([]);

  const summaryBox = summary && (
    <div className="summary">
      {summary.lines.map((l, i) => (
        <div key={i}>{l}</div>
      ))}
    </div>
  );
  const startBox = !playing && (
    <div className="actions center">
      {!startWhy ? (
        <button className="primary" onClick={() => send((t, n2) => startHand(t, n2, cryptoRng))}>
          {hand ? 'Chia ván mới' : 'Bắt đầu chia bài'}
          {nextIn !== null && ` (${nextIn})`}
        </button>
      ) : (
        <span className="note">{startWhy}</span>
      )}
    </div>
  );
  const bottomPart = (
    <>
      {bottom >= 0 && <div className="seat-bottom">{seatBox(bottom, true)}</div>}
      {myTurn && deadline && waiting.length > 1 && <div className="timer center-text">Còn {secs(Math.min(deadline - now, table.turnMs))} giây</div>}
      {myIdx >= 0 && playing && <Actions kind={table.kind} hand={hand} idx={myIdx} myTurn={myTurn} doAct={doAct} sel={samSel} setSel={setSamSel} in3D={is3D} />}
      {mySeat >= 0 && !(playing && myIdx >= 0) && !local && (
        <div className="actions center">
          <button onClick={() => send((t) => standUp(t, me))}>Đứng dậy (chỉ xem)</button>
        </div>
      )}
    </>
  );

  if (is3D) {
    // 3D toàn màn hình: cảnh phủ kín cửa sổ, ghế người khác thành dải trên cùng, phần của mình ở dưới.
    return (
      <div className={`felt kind-${table.kind} is-3d`}>
        {/* Đang chơi thì tên, tiền, lượt đã có ngay trên bàn 3D; dải ghế chỉ hiện lúc chờ (để ngồi, thêm / bỏ máy). */}
        {!playing && <div className="hud-top seats-top">{others.map((s) => seatBox(s, false))}</div>}
        <ViewToggle is3D={is3D} onChange={set3D} />
        <Suspense fallback={<div className="board3d cards3d" />}>
          <CardTable3D table={table} me={me} />
        </Suspense>
        <div className="hud-bottom">
          {summaryBox}
          {startBox}
          {myIdx >= 0 && hand && <HandBar kind={table.kind} hand={hand} idx={myIdx} handNo={table.handNo} samSel={samSel} setSamSel={setSamSel} />}
          {bottomPart}
        </div>
      </div>
    );
  }

  return (
    <div className={`felt kind-${table.kind}`}>
      <div className="seats-top">{others.map((s) => seatBox(s, false))}</div>
      <div className="felt-center">
        <ViewToggle is3D={is3D} onChange={set3D} />
        <Center kind={table.kind} hand={hand} />
        {summaryBox}
        {startBox}
      </div>
      {bottomPart}
    </div>
  );
}

function useTurnSound(myTurn: boolean, handNo: number) {
  useEffect(() => {
    if (myTurn) playSound('move');
  }, [myTurn, handNo]);
}

/** Đến lượt mình: cuộn sao cho thấy cả bài của mình lẫn các nút (màn hình thấp như điện thoại). */
function useTurnScroll(myTurn: boolean, handNo: number) {
  useEffect(() => {
    if (!myTurn) return;
    const seat = document.querySelector('.felt .seat.me');
    const bar = document.querySelector('.felt .action-bar');
    if (!seat || !bar) return;
    const top = seat.getBoundingClientRect().top;
    const bottom = bar.getBoundingClientRect().bottom;
    if (top >= 0 && bottom <= innerHeight) return;
    // Ưu tiên đáy khung nút nằm sát đáy màn hình, nhưng không đẩy khung bài của mình lên quá mép trên.
    const delta = Math.min(bottom - innerHeight + 8, top - 4);
    if (delta > 0) scrollBy({ top: delta, behavior: 'smooth' });
  }, [myTurn, handNo]);
}

/** Bài của một người ngồi. */
function SeatCards({ kind, hand, p, idx, mine, big }: { kind: string; hand: AnyPlayer & object; p: AnyPlayer; idx: number; mine: boolean; big: boolean }) {
  if (kind === 'poker') {
    const s = hand as unknown as PkState;
    const show = mine || p.shown;
    return (
      <div className="seat-cards">
        {p.folded && !mine ? <span className="muted small">Đã bỏ bài</span> : show ? <CardRow cards={p.hole} small={!big} /> : <CardRow cards={[]} hidden={2} small />}
        <div className="seat-status">
          {s.button === idx && <span className="dealer-btn" title="Người chia (nút D)">D</span>}
          {p.bet > 0 && !p.last?.endsWith(` ${p.bet}`) && <span className="bet">Cược {p.bet}</span>}
          {p.last && <span className="last">{p.last}</span>}
          {p.allIn && <span className="last allin">Tất tay</span>}
        </div>
      </div>
    );
  }
  if (kind === 'blackjack') {
    const s = hand as unknown as BjState;
    if (s.phase === 'bet') return <div className="seat-cards">{p.bet > 0 ? <span className="bet">Cược {p.bet}</span> : <span className="muted small">Đang đặt cược…</span>}</div>;
    return (
      <div className="seat-cards bj-hands">
        {(p.hands as BjState['players'][number]['hands']).map((h, k) => {
          const v = handValue(h.cards).total;
          const active = s.phase === 'play' && s.turn === idx && p.active === k && p.hands.length > 1;
          return (
            <div key={k} className={`bj-hand${active ? ' active' : ''}`}>
              <CardRow cards={h.cards} small={!big} />
              <div className="seat-status">
                <span className="value">{isBlackjack(h) ? 'Blackjack' : v > 21 ? `${v} quắc` : v}</span>
                <span className="bet">Cược {h.bet}</span>
                {h.result && <span className={`last res-${h.result}`}>{{ win: 'Thắng', lose: 'Thua', push: 'Hòa', blackjack: 'Ăn 3:2' }[h.result]}</span>}
              </div>
            </div>
          );
        })}
      </div>
    );
  }
  // Sâm
  const s = hand as unknown as SamState;
  const count = (p.hand as Card[]).length;
  return (
    <div className="seat-cards">
      {mine && big && s.phase !== 'done' ? null : s.phase === 'done' ? <CardRow cards={sortSam(p.hand)} small={!big} /> : <span className="sam-count"><PlayingCard small /> × {count}</span>}
      <div className="seat-status">
        {count === 1 && s.phase === 'play' && <span className="last allin">Báo 1!</span>}
        {s.declarer === idx && <span className="last allin">Báo sâm</span>}
        {p.last && <span className="last">{p.last}</span>}
      </div>
    </div>
  );
}

/** Giữa bàn: bài chung (poker), bài nhà cái (blackjack), bộ đang nằm trên bàn (sâm). */
function Center({ kind, hand }: { kind: string; hand: unknown }) {
  if (!hand) return <div className="center-box muted">Chưa chia bài</div>;
  if (kind === 'poker') {
    const s = hand as PkState;
    const pot = s.players.reduce((a, p) => a + p.total, 0);
    return (
      <div className="center-box">
        <CardRow cards={s.board} hidden={5 - s.board.length} />
        <div className="pot">Pot: {pot}</div>
      </div>
    );
  }
  if (kind === 'blackjack') {
    const s = hand as BjState;
    if (s.phase === 'bet') return <div className="center-box">Nhà cái chờ mọi người đặt cược</div>;
    const shown = s.reveal ? s.dealer : s.dealer.slice(0, 1);
    const v = handValue(shown).total;
    return (
      <div className="center-box">
        <div className="muted small">Nhà cái</div>
        <CardRow cards={shown} hidden={s.reveal ? 0 : 1} />
        <div className="pot">{s.reveal ? (isBlackjack({ cards: s.dealer }) ? 'Blackjack' : v > 21 ? `${v} (quắc)` : `${v} điểm`) : `${v} + ?`}</div>
      </div>
    );
  }
  const s = hand as SamState;
  if (s.phase === 'declare') return <div className="center-box">Ai muốn báo sâm?</div>;
  return (
    <div className="center-box">
      {s.current ? (
        <>
          <CardRow cards={s.current.cards} />
          <div className="muted small">
            {COMBO_NAME[s.current.combo.type]} của {s.players[s.current.by].name}
          </div>
        </>
      ) : s.phase === 'play' ? (
        <div className="muted">{s.players[s.turn].name} đánh tự do</div>
      ) : null}
    </div>
  );
}

interface ActionsProps {
  kind: string;
  hand: unknown;
  idx: number;
  myTurn: boolean;
  doAct: (a: unknown) => void;
  sel: Card[];
  setSel: (f: (cur: Card[]) => Card[]) => void;
  in3D: boolean;
}

function Actions({ kind, hand, idx, myTurn, doAct, sel, setSel, in3D }: ActionsProps) {
  if (kind === 'poker') return <PokerActions s={hand as PkState} idx={idx} myTurn={myTurn} doAct={doAct} />;
  if (kind === 'blackjack') return <BlackjackActions s={hand as BjState} idx={idx} myTurn={myTurn} doAct={doAct} />;
  return <SamActions s={hand as SamState} idx={idx} myTurn={myTurn} doAct={doAct} sel={sel} setSel={setSel} in3D={in3D} />;
}

function PokerActions({ s, idx, myTurn, doAct }: { s: PkState; idx: number; myTurn: boolean; doAct: (a: unknown) => void }) {
  const o = pkOptions(s, idx);
  const [to, setTo] = useState(o.minTo);
  useEffect(() => setTo(o.minTo), [o.minTo, myTurn]);
  // Chống bấm nhầm: khi vừa tới lượt hoặc số tiền phải theo vừa đổi (nút "Xem" thành "Theo X"),
  // khoá các nút chính một lúc ngắn để cú bấm định dành cho nút cũ không thành theo tiền.
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    if (!myTurn) return;
    setLocked(true);
    const id = setTimeout(() => setLocked(false), 800);
    return () => clearTimeout(id);
  }, [myTurn, o.toCall, o.canCheck]);
  if (!myTurn) return <div className="action-bar muted">{s.players[idx].folded ? 'Bạn đã bỏ bài, chờ ván sau.' : 'Chờ người khác…'}</div>;
  const quick: [string, number][] = [
    ['½ pot', s.currentBet + Math.round(o.pot / 2)],
    ['Pot', s.currentBet + o.pot + o.toCall],
  ];
  const verb = s.currentBet === 0 ? 'Cược' : 'Tố lên';
  const clamp = (v: number) => Math.max(o.minTo, Math.min(o.maxTo, v));
  return (
    <div className={`action-bar${locked ? ' locked' : ''}`}>
      {o.canCall ? (
        <p className="to-call">
          Có người cược: bạn phải bỏ thêm <b>{o.toCall}</b> chip để theo
        </p>
      ) : (
        <p className="to-call free">Chưa ai cược thêm: được xem bài miễn phí</p>
      )}
      <div className="actions">
        <button className="danger" disabled={locked} onClick={() => doAct({ t: 'fold' })}>
          Bỏ bài
        </button>
        {o.canCheck && (
          <button disabled={locked} onClick={() => doAct({ t: 'check' })}>
            Xem (không mất chip)
          </button>
        )}
        {o.canCall && (
          <button className="primary call" disabled={locked} onClick={() => doAct({ t: 'call' })}>
            Theo: trả {o.toCall} chip
          </button>
        )}
      </div>
      {o.canRaise && (
        <div className="raise">
          <label className="raise-label">
            {verb} tới <b>{to}</b> <span className="muted">(từ {o.minTo} đến {o.maxTo})</span>
          </label>
          <input type="range" min={o.minTo} max={o.maxTo} step={1} value={to} onChange={(e) => setTo(Number(e.target.value))} aria-label={`Mức ${verb.toLowerCase()}`} aria-valuetext={String(to)} />
          <div className="actions">
            {quick.map(([l, v]) => (
              <button key={l} onClick={() => setTo(clamp(v))}>
                {l}
              </button>
            ))}
            <button onClick={() => setTo(o.maxTo)}>Tất tay</button>
            <button className="primary" disabled={locked} onClick={() => doAct({ t: 'raise', to })}>
              {to >= o.maxTo ? `Tất tay ${o.maxTo}` : `${verb} ${to}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function BlackjackActions({ s, idx, myTurn, doAct }: { s: BjState; idx: number; myTurn: boolean; doAct: (a: unknown) => void }) {
  const p = s.players[idx];
  const max = Math.min(BJ_MAX_BET, p.chips);
  const [bet, setBet] = useState(Math.min(50, max));
  const betOk = Number.isInteger(bet) && bet >= BJ_MIN_BET && bet <= max;
  if (s.phase === 'bet') {
    if (p.bet > 0) return <div className="action-bar muted">Bạn cược {p.bet}. Chờ mọi người đặt cược…</div>;
    return (
      <div className="action-bar">
        <div className="actions">
          {[10, 25, 50, 100, 200].filter((v) => v <= max).map((v) => (
            <button key={v} className={`chip-btn${bet === v ? ' on' : ''}`} onClick={() => setBet(v)}>
              {v}
            </button>
          ))}
          <input className="bet-input" type="number" min={BJ_MIN_BET} max={max} value={bet} onChange={(e) => setBet(Number(e.target.value))} aria-label="Tiền cược" />
          <button className="primary" disabled={!betOk} onClick={() => doAct({ t: 'bet', amount: bet })}>
            Đặt cược {betOk ? bet : ''}
          </button>
        </div>
        <p className={betOk ? 'muted small' : 'warn'}>
          Cược từ {BJ_MIN_BET} đến {max} chip{betOk ? '' : `. Bạn đang nhập ${bet || 0}.`}
        </p>
      </div>
    );
  }
  if (!myTurn) return <div className="action-bar muted">Chờ người khác…</div>;
  const o = bjOptions(s, idx);
  return (
    <div className="action-bar">
      <div className="actions">
        <button className="primary" onClick={() => doAct({ t: 'hit' })}>
          Rút thêm
        </button>
        <button onClick={() => doAct({ t: 'stand' })}>Dằn (dừng)</button>
        {o.double && <button onClick={() => doAct({ t: 'double' })}>Gấp đôi</button>}
        {o.split && <button onClick={() => doAct({ t: 'split' })}>Tách bài</button>}
      </div>
    </div>
  );
}

function SamActions({ s, idx, myTurn, doAct, sel, setSel, in3D }: { s: SamState; idx: number; myTurn: boolean; doAct: (a: unknown) => void; sel: Card[]; setSel: (f: (cur: Card[]) => Card[]) => void; in3D: boolean }) {
  const p = s.players[idx];
  const handKey = p.hand.join();
  useEffect(() => setSel((cur) => cur.filter((c) => p.hand.includes(c))), [handKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const why = useMemo(() => (sel.length ? checkPlay(s, idx, sel) : null), [s, idx, sel]);
  const toggle = (c: Card) => setSel((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));
  // Trong 3D bài trên tay đã có ở hàng bài phía trên khung nút nên không vẽ lại ở đây.
  const cards = in3D ? (
    <p className="muted small">{myTurn && s.phase === 'play' ? 'Bấm các lá muốn đánh rồi bấm Đánh.' : 'Có thể bấm chọn lá trước khi tới lượt.'}</p>
  ) : (
    <div className="my-hand">
      {sortSam(p.hand).map((c) => (
        <PlayingCard key={c} card={c} selected={sel.includes(c)} onClick={() => toggle(c)} />
      ))}
    </div>
  );
  if (s.phase === 'declare') {
    const answered = s.answered[idx];
    return (
      <div className="action-bar">
        {cards}
        {answered ? (
          <p className="muted">Chờ mọi người quyết định báo sâm…</p>
        ) : (
          <div className="actions">
            <button onClick={() => doAct({ t: 'declare', yes: true })}>Báo sâm</button>
            <button className="primary" onClick={() => doAct({ t: 'declare', yes: false })}>
              Không báo, chơi thường
            </button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="action-bar">
      {cards}
      {myTurn ? (
        <>
          {nextHasOne(s, idx) && <p className="warn">Người sau báo 1: nếu đánh lá lẻ thì phải đánh lá lớn nhất.</p>}
          {why && <p className="muted small">{why}</p>}
          <div className="actions">
            <button className="primary" disabled={!sel.length || !!why} onClick={() => { doAct({ t: 'play', cards: sel }); setSel(() => []); }}>
              Đánh
            </button>
            {s.current && (
              <button
                onClick={() => {
                  doAct({ t: 'pass' });
                  setSel(() => []);
                }}
              >
                Bỏ lượt
              </button>
            )}
            {sel.length > 0 && <button onClick={() => setSel(() => [])}>Bỏ chọn</button>}
          </div>
        </>
      ) : (
        <p className="muted">{p.passed ? 'Bạn đã bỏ lượt vòng này.' : 'Chờ người khác…'}</p>
      )}
    </div>
  );
}

/**
 * Bài trên tay ở chế độ 3D: lớp 2D cố định ở đáy màn hình, to và dễ bấm, không phụ thuộc góc camera.
 * Rê chuột / chạm thì lá sáng lên; bấm để chọn (lá sáng hơn, to hơn, nhô lên), bấm lại để bỏ chọn.
 * Sâm: các lá chọn là bộ sẽ đánh. Poker, Blackjack: chọn chỉ để đánh dấu cho dễ nhìn.
 */
function HandBar({ kind, hand, idx, handNo, samSel, setSamSel }: { kind: string; hand: unknown; idx: number; handNo: number; samSel: Card[]; setSamSel: (f: (cur: Card[]) => Card[]) => void }) {
  const [mark, setMark] = useState<Card[]>([]);
  useEffect(() => setMark([]), [handNo]);
  let groups: { cards: Card[]; note?: string; active?: boolean }[] = [];
  if (kind === 'poker') {
    const p = (hand as PkState).players[idx];
    groups = [{ cards: p.hole, note: p.folded ? 'Đã bỏ bài' : undefined }];
  } else if (kind === 'blackjack') {
    const s = hand as BjState;
    const p = s.players[idx];
    if (s.phase !== 'bet')
      groups = p.hands.map((h, k) => {
        const v = handValue(h.cards).total;
        return {
          cards: h.cards,
          note: isBlackjack(h) ? 'Blackjack' : v > 21 ? `${v} quắc` : `${v} điểm`,
          active: s.phase === 'play' && s.turn === idx && p.active === k && p.hands.length > 1,
        };
      });
  } else {
    groups = [{ cards: sortSam((hand as SamState).players[idx].hand) }];
  }
  const sam = kind === 'sam';
  const sel = sam ? samSel : mark;
  const toggle = (c: Card) => {
    const f = (cur: Card[]) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]);
    if (sam) setSamSel(f);
    else setMark(f);
  };
  if (!groups.some((g) => g.cards.length)) return null;
  return (
    <div className={`hand-bar${groups.some((g) => g.cards.length > 7) ? ' many' : groups.every((g) => g.cards.length <= 3) ? ' few' : ''}`} role="group" aria-label="Bài trên tay của bạn">
      {groups.map((g, k) => (
        <div key={k} className={`hand-group${g.active ? ' active' : ''}`}>
          <div className="hand-cards">
            {g.cards.map((c) => (
              <PlayingCard key={c} card={c} selected={sel.includes(c)} onClick={() => toggle(c)} />
            ))}
          </div>
          {g.note && <div className="hand-note">{g.note}</div>}
        </div>
      ))}
    </div>
  );
}

export function GameIcon({ children }: { children: ReactNode }) {
  return <span className="game-icon cards" aria-hidden="true">{children}</span>;
}
