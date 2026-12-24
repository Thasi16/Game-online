import { KeyboardEvent, PointerEvent, ReactNode, Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Card, cryptoRng } from '../../cards/cards';
import { BJ_MAX_BET, BJ_MIN_BET, BjState, bjOptions } from '../../cards/blackjack';
import { PkState, pkOptions } from '../../cards/poker';
import { SamState, checkPlay, nextHasOne } from '../../cards/sam';
import { CARD_GAMES, CardTable, addBot, act, canStart, handIdx, inHand, removeBot, seatOf, sitDown, standUp, startHand, turnDeadline } from '../../cards/table';
import { Icon } from '../icons';
import { playSound } from '../sounds';
import { ViewControls, use3D, useImmersive } from '../view3d';
import { LogText } from './LogPanel';
import { Odds, percent } from '../../cards/equity';
import { HandModel, Mark, SeatModel, TableModel, seatAngle, tableModel } from './model';
import { useOdds } from './useOdds';
import { PlayingCard } from './PlayingCard';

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
  /** Chơi một mình: không có việc ngồi / đứng dậy. */
  local?: boolean;
}

/** Lá này đang được làm nổi, hay bị làm tối cho lá khác nổi lên. */
function light(m: TableModel, c: Card | null): { mark?: Mark; dim: boolean } {
  const mark = c ? m.marks.get(c) : undefined;
  return { mark, dim: !!c && m.dim && !mark };
}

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
  // Lúc bài đã lật: rê chuột hoặc chạm vào bảng tên để xem riêng 5 lá của người đó.
  const [peek, setPeek] = useState<string | null>(null);
  useEffect(() => setPeek(null), [table.handNo]);
  const model = useMemo(() => tableModel(table, me, peek), [table, me, peek]);
  const odds = useOdds(model.odds?.input ?? null);
  const oddsOf = (uid: string): Odds | null => odds?.[model.odds?.uids.indexOf(uid) ?? -1] ?? null;
  // Bài đã lật ngửa hết: % của mọi người hiện cùng lúc.
  const open = model.odds?.input.unknown === 0;
  const mine = model.seats.find((s) => s.me) ?? null;

  useTurnSound(myTurn, table.handNo);
  useTurnScroll(myTurn, table.handNo);

  const [is3D] = use3D();
  useImmersive(is3D);
  // Sâm: các lá đang chọn dùng chung cho hàng bài trên tay và nút Đánh.
  const [samSel, setSamSel] = useState<Card[]>([]);
  const doAct = (a: unknown) => send((t, n) => act(t, me, a, n, cryptoRng));

  const plate = (s: SeatModel) => (
    <SeatPlate
      s={s}
      timer={s.turn && deadline && playing && !s.bot ? secs(Math.min(deadline - now, table.turnMs)) : null}
      away={!s.bot && !!away && away(s.uid) !== null}
      peeked={peek === s.uid}
      onPeek={open && !s.folded && s.handName ? (on) => setPeek((cur) => ((on ?? cur !== s.uid) ? s.uid : null)) : undefined}
      onRemove={s.bot && !playing ? () => send((t) => removeBot(t, s.seat)) : undefined}
    />
  );
  const seatOdds = (s: SeatModel) => {
    const o = open ? oddsOf(s.uid) : null;
    return o && <OddsText odds={o} className="seat-odds" />;
  };
  const others = model.seats.map((s, k) => ({ s, k })).filter(({ s }) => !s.me);

  const lastLog = table.log?.[table.log.length - 1];
  const free = table.seats.findIndex((s) => !s);

  return (
    <div className={`table-view kind-${table.kind}${is3D ? ' is-3d' : ''}${mine ? '' : ' watching'}`}>
      {is3D ? (
        <>
          <Suspense fallback={<div className="board3d cards3d" />}>
            <CardTable3D model={model} plates={others.flatMap(({ s, k }) => [{ at: `${k}`, node: plate(s) }, ...(open && s.handName ? [{ at: `odds-${k}`, node: seatOdds(s) }] : [])])} />
          </Suspense>
          <ViewControls />
        </>
      ) : (
        <Stage model={model} others={others} plate={plate} seatOdds={seatOdds} />
      )}
      <div className={`myzone hud-bottom zone-${table.kind}`}>
        {lastLog && (
          <p className="ticker" aria-live="polite">
            <LogText e={lastLog} />
          </p>
        )}
        <div className="me-col">{mine ? plate(mine) : <p className="muted">Bạn đang xem</p>}</div>
        {mine && mine.hands.some((h) => h.cards.length > 0) && <HandBar kind={table.kind} hands={mine.hands} model={model} handNo={table.handNo} samSel={samSel} setSamSel={setSamSel}>
            {table.kind === 'poker' && <Readout name={mine.handName} rivals={model.odds?.uids.includes(me) ? (open ? 0 : model.odds.input.unknown) : null} odds={oddsOf(me)} />}
          </HandBar>}
        <div className="act-col">
          {playing && myIdx >= 0 ? (
            <Actions kind={table.kind} hand={hand} idx={myIdx} myTurn={myTurn} doAct={doAct} sel={samSel} setSel={setSamSel} />
          ) : playing ? (
            <p className="muted">{mine ? 'Bạn sẽ được chia bài ở ván sau.' : 'Ván đang diễn ra.'}</p>
          ) : (
            <Between table={table} mine={mine} nextIn={hand && deadline ? secs(deadline - now) : null} onStart={() => send((t, n) => startHand(t, n, cryptoRng))} />
          )}
          {!(playing && myIdx >= 0) && (
            <div className="actions">
              {mySeat < 0 && !local && free >= 0 && (
                <button className="btn primary" onClick={() => send((t) => sitDown(t, t.seats.findIndex((x) => !x), { uid: me, name: myName }))}>
                  Ngồi vào bàn
                </button>
              )}
              {mySeat >= 0 && !playing && free >= 0 && (
                <button className="btn" onClick={() => send((t) => addBot(t))}>
                  <Icon name="plus" size={18} /> Thêm máy
                </button>
              )}
              {mySeat >= 0 && !local && (
                <button className="btn" onClick={() => send((t) => standUp(t, me))}>
                  Đứng dậy
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Giữa hai ván: kết quả của mình, vì sao, và nút chia ván mới. Nằm đúng chỗ khung nút nên bàn không đổi cỡ. */
function Between({ table, mine, nextIn, onStart }: { table: CardTable; mine: SeatModel | null; nextIn: number | null; onStart: () => void }) {
  const why = canStart(table);
  const lines = table.hand ? (CARD_GAMES[table.kind].summary(table.hand)?.lines ?? []) : [];
  const key = table.kind === 'poker' ? lines.filter((l) => / ăn |chia đều/.test(l)) : lines.slice(0, 1);
  const d = mine?.delta;
  return (
    <div className="between">
      {d != null && <p className={`outcome ${d > 0 ? 'up' : d < 0 ? 'down' : ''}`}>{d > 0 ? `Bạn thắng ${d} chip` : d < 0 ? `Bạn thua ${-d} chip` : 'Bạn hòa vốn'}</p>}
      {key.map((l) => (
        <p key={l} className="why">
          {l}
        </p>
      ))}
      {why ? (
        <p className="why">{why}</p>
      ) : (
        <button className="btn primary big" onClick={onStart}>
          {table.hand ? 'Chia ván mới' : 'Chia bài'}
          {nextIn !== null && ` (${nextIn})`}
        </button>
      )}
    </div>
  );
}

/** Bảng tên một người: tên, chip, hành động gần nhất. Dùng cho cả bàn 2D và 3D. */
function SeatPlate({ s, timer, away, peeked, onPeek, onRemove }: { s: SeatModel; timer: number | null; away: boolean; peeked: boolean; onPeek?: (on?: boolean) => void; onRemove?: () => void }) {
  const cls = ['plate', s.turn && 'turn', s.folded && 'folded', s.tone, s.me && 'mine', onPeek && 'can-peek', peeked && 'peeked'].filter(Boolean).join(' ');
  // Chuột: rê vào để xem, ra thì thôi. Chạm hoặc bàn phím: bấm để bật / tắt.
  const peekProps = onPeek && {
    role: 'button',
    tabIndex: 0,
    title: `Xem 5 lá của ${s.name}`,
    'aria-pressed': peeked,
    onPointerEnter: (e: PointerEvent) => e.pointerType === 'mouse' && onPeek(true),
    onPointerLeave: (e: PointerEvent) => e.pointerType === 'mouse' && onPeek(false),
    onPointerUp: (e: PointerEvent) => e.pointerType !== 'mouse' && onPeek(),
    onKeyDown: (e: KeyboardEvent) => e.key === 'Enter' && onPeek(),
  };
  return (
    <div className={cls} {...peekProps}>
      <span className="avatar" aria-hidden="true">
        {s.bot ? <Icon name="bot" size={22} /> : s.name.trim().charAt(0).toUpperCase()}
      </span>
      <span className="plate-name">
        {s.name}
        {s.me && s.name !== 'Bạn' && ' (bạn)'}
      </span>
      <span className="chips" title="Chip ảo">
        {s.chips}
      </span>
      <span className={`plate-note${s.stale ? ' stale' : ''}`}>
        {away ? 'Mất kết nối' : s.turn ? (s.me ? 'Đến lượt bạn' : s.bot ? 'Đang nghĩ…' : 'Đang chọn…') : s.note || (s.delta === null ? 'Đang chờ' : '')}
        {timer !== null && <b className="timer"> {timer} giây</b>}
        {s.delta !== null && !s.me && <b className={`delta ${s.delta > 0 ? 'up' : s.delta < 0 ? 'down' : ''}`}>{s.delta > 0 ? `+${s.delta}` : s.delta}</b>}
      </span>
      {s.dealer && (
        <span className="dealer-btn" title="Người chia (nút D)">
          D
        </span>
      )}
      {onRemove && (
        <button className="remove" onClick={onRemove} aria-label={`Bỏ ${s.name}`} title={`Bỏ ${s.name}`}>
          <Icon name="close" size={14} />
        </button>
      )}
    </div>
  );
}

/** "63%"; chia pot chắc chắn thì "Hòa". */
function OddsText({ odds, className }: { odds: Odds; className?: string }) {
  const { win, tie } = odds;
  return (
    <span className={className} title={`Thắng ${percent(win)}${tie ? `, hòa ${percent(tie)}` : ''}`}>
      {tie === 1 ? 'Hòa' : percent(win)}
    </span>
  );
}

/** Poker: tên bộ mạnh nhất của mình và % thắng. `rivals` = số đối thủ còn úp bài (0 = đã lật hết), null = không tính %. */
function Readout({ name, rivals, odds }: { name: string; rivals: number | null; odds: Odds | null }) {
  return (
    <div className="readout" aria-live="polite">
      <b className="hand-name">{name || 'Đã bỏ bài'}</b>
      {rivals !== null && (
        <>
          <span className="my-odds">
            {odds ? <OddsText odds={odds} /> : '…'}
            {odds?.tie !== 1 && <small> thắng{odds && odds.tie >= 0.01 ? `, hòa ${percent(odds.tie)}` : ''}</small>}
          </span>
          <span className="odds-bar" aria-hidden="true">
            <i style={{ width: `${(odds?.win ?? 0) * 100}%` }} />
            <i className="tie" style={{ width: `${(odds?.tie ?? 0) * 100}%` }} />
          </span>
          <small>{rivals ? `So với ${rivals} tay bài bất kỳ` : 'Mọi người đã lật bài'}</small>
        </>
      )}
    </div>
  );
}

function Hand({ h, model, small }: { h: HandModel; model: TableModel; small?: boolean }) {
  if (!h.cards.length) return null;
  return (
    <span className={`pc-row${h.cards.length > 3 ? ' tight' : ''}${h.cards[0] === null && h.cards.length > 2 ? ' backs' : ''}${h.active ? ' active' : ''}`}>
      {h.cards.map((c, i) => (
        <PlayingCard key={`${c}${i}`} card={c} small={small} {...light(model, c)} />
      ))}
    </span>
  );
}

/** Bàn 2D: hình bàn, các ghế quanh bàn, bài ở giữa. Điện thoại: ghế xếp thành hàng phía trên. */
function Stage({ model, others, plate, seatOdds }: { model: TableModel; others: { s: SeatModel; k: number }[]; plate: (s: SeatModel) => ReactNode; seatOdds: (s: SeatModel) => ReactNode }) {
  const bj = model.kind === 'blackjack';
  const n = model.seats.length;
  const pos = (k: number) => {
    const a = seatAngle(model.kind, k, n);
    return bj ? { left: `${50 + Math.cos(a) * 42}%`, top: `${6 + Math.sin(a) * 68}%` } : { left: `${50 + Math.cos(a) * 41}%`, top: `${50 + Math.sin(a) * 35}%` };
  };
  return (
    <div className="stage">
      <div className="felt-shape" aria-hidden="true" />
      {model.dealer && (
        <div className="dealer-spot">
          <div className="plate house">
            <span className="plate-name">Nhà cái</span>
            <span className="plate-note">{model.dealer.note}</span>
          </div>
          <Hand h={{ cards: model.dealer.cards, note: '', tone: '', active: false }} model={model} />
        </div>
      )}
      <div className="spots">
        {others.map(({ s, k }) => (
          <div key={s.uid} className="spot" style={pos(k)}>
            {plate(s)}
            <div className="spot-cards">
              {s.hands.map((h, i) => (
                <Hand key={i} h={h} model={model} small />
              ))}
              {seatOdds(s)}
            </div>
            {s.bet > 0 && <span className="bet">Cược {s.bet}</span>}
          </div>
        ))}
      </div>
      <div className="center">
        {bj ? (
          <p className="felt-print">
            Blackjack ăn 3:2
            <br />
            Nhà cái dằn ở 17
          </p>
        ) : (
          <>
            {model.kind === 'poker' && model.centerLabel && (
              <span className="pc-row">
                {Array.from({ length: 5 }, (_, i) => {
                  const c = model.center[i];
                  return c ? <PlayingCard key={c} card={c} {...light(model, c)} /> : <span key={i} className="pc slot" />;
                })}
              </span>
            )}
            {model.kind === 'sam' && model.center.length > 0 && (
              <div className="pile">
                {model.older.slice(-3).map((cs) => (
                  <span key={cs.join()} className="pc-row old">
                    {cs.map((c) => (
                      <PlayingCard key={c} card={c} />
                    ))}
                  </span>
                ))}
                <span className="pc-row">
                  {model.center.map((c) => (
                    <PlayingCard key={c} card={c} />
                  ))}
                </span>
              </div>
            )}
            <p className="center-label">{model.centerLabel || 'Chưa chia bài'}</p>
          </>
        )}
      </div>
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
    const zone = document.querySelector('.myzone');
    if (!zone) return;
    const { top, bottom } = zone.getBoundingClientRect();
    if (top >= 0 && bottom <= innerHeight) return;
    // Ưu tiên đáy khung nút nằm sát đáy màn hình, nhưng không đẩy bài của mình lên quá mép trên.
    const delta = Math.min(bottom - innerHeight + 8, top - 4);
    if (delta > 0) scrollBy({ top: delta, behavior: 'smooth' });
  }, [myTurn, handNo]);
}

interface ActionsProps {
  kind: string;
  hand: unknown;
  idx: number;
  myTurn: boolean;
  doAct: (a: unknown) => void;
  sel: Card[];
  setSel: (f: (cur: Card[]) => Card[]) => void;
}

function Actions({ kind, hand, idx, myTurn, doAct, sel, setSel }: ActionsProps) {
  if (kind === 'poker') return <PokerActions s={hand as PkState} idx={idx} myTurn={myTurn} doAct={doAct} />;
  if (kind === 'blackjack') return <BlackjackActions s={hand as BjState} idx={idx} myTurn={myTurn} doAct={doAct} />;
  return <SamActions s={hand as SamState} idx={idx} myTurn={myTurn} doAct={doAct} sel={sel} setSel={setSel} />;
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
  if (!myTurn) return <div className="action-bar muted">{s.runout ? 'Hết người cược, mọi bài đã lật. Đang mở dần bài chung…' : s.players[idx].folded ? 'Bạn đã bỏ bài, chờ ván sau.' : 'Chờ người khác…'}</div>;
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
          Có người cược: bỏ thêm <b>{o.toCall}</b> chip để theo
        </p>
      ) : (
        <p className="to-call free">Chưa ai cược thêm: xem không mất chip</p>
      )}
      <div className="actions">
        <button className="btn danger" disabled={locked} onClick={() => doAct({ t: 'fold' })}>
          Bỏ bài
        </button>
        {o.canCheck && (
          <button className="btn primary" disabled={locked} onClick={() => doAct({ t: 'check' })}>
            Xem
          </button>
        )}
        {o.canCall && (
          <button className="btn primary call" disabled={locked} onClick={() => doAct({ t: 'call' })}>
            Theo {o.toCall}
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
              <button key={l} className="btn small" onClick={() => setTo(clamp(v))}>
                {l}
              </button>
            ))}
            <button className="btn small" onClick={() => setTo(o.maxTo)}>Tất tay</button>
            <button className="btn" disabled={locked} onClick={() => doAct({ t: 'raise', to })}>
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
            <button key={v} className={`btn chip-btn${bet === v ? ' on' : ''}`} onClick={() => setBet(v)}>
              {v}
            </button>
          ))}
          <input className="bet-input" type="number" min={BJ_MIN_BET} max={max} value={bet} onChange={(e) => setBet(Number(e.target.value))} aria-label="Tiền cược" />
          <button className="btn primary" disabled={!betOk} onClick={() => doAct({ t: 'bet', amount: bet })}>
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
        <button className="btn primary big" onClick={() => doAct({ t: 'hit' })}>
          Rút thêm
        </button>
        <button className="btn big" onClick={() => doAct({ t: 'stand' })}>Dằn</button>
        {o.double && <button className="btn big" onClick={() => doAct({ t: 'double' })}>Gấp đôi</button>}
        {o.split && <button className="btn big" onClick={() => doAct({ t: 'split' })}>Tách bài</button>}
      </div>
    </div>
  );
}

function SamActions({ s, idx, myTurn, doAct, sel, setSel }: { s: SamState; idx: number; myTurn: boolean; doAct: (a: unknown) => void; sel: Card[]; setSel: (f: (cur: Card[]) => Card[]) => void }) {
  const p = s.players[idx];
  const handKey = p.hand.join();
  useEffect(() => setSel((cur) => cur.filter((c) => p.hand.includes(c))), [handKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const why = useMemo(() => (sel.length ? checkPlay(s, idx, sel) : null), [s, idx, sel]);
  if (s.phase === 'declare') {
    if (s.answered[idx]) return <div className="action-bar muted">Chờ mọi người quyết định báo sâm…</div>;
    return (
      <div className="action-bar">
        <p>Báo sâm là hứa đánh hết bài mà không ai chặn được.</p>
        <div className="actions">
          <button className="btn" onClick={() => doAct({ t: 'declare', yes: true })}>
            Báo sâm
          </button>
          <button className="btn primary" onClick={() => doAct({ t: 'declare', yes: false })}>
            Không báo
          </button>
        </div>
      </div>
    );
  }
  if (!myTurn) return <div className="action-bar muted">{p.passed ? 'Bạn đã bỏ lượt vòng này.' : 'Chờ người khác. Có thể chọn sẵn lá.'}</div>;
  return (
    <div className="action-bar">
      <p className={nextHasOne(s, idx) ? 'warn' : ''}>
        {nextHasOne(s, idx) ? 'Người sau báo 1: đánh lá lẻ thì phải là lá lớn nhất.' : (why ?? (sel.length ? 'Bộ này đánh được.' : s.current ? 'Chọn bộ lớn hơn để chặn, hoặc bỏ lượt.' : 'Bạn được đánh bộ nào cũng được.'))}
      </p>
      <div className="actions">
        <button
          className="btn primary big"
          disabled={!sel.length || !!why}
          onClick={() => {
            doAct({ t: 'play', cards: sel });
            setSel(() => []);
          }}
        >
          Đánh{sel.length > 1 ? ` ${sel.length} lá` : ''}
        </button>
        {s.current && (
          <button
            className="btn big"
            onClick={() => {
              doAct({ t: 'pass' });
              setSel(() => []);
            }}
          >
            Bỏ lượt
          </button>
        )}
        {sel.length > 0 && (
          <button className="btn big" onClick={() => setSel(() => [])}>
            Bỏ chọn
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Bài trên tay: hàng lá to ở đáy màn hình, dùng cho cả 2D và 3D nên không phụ thuộc góc camera.
 * Bấm để chọn (lá nhô lên), bấm lại để bỏ chọn.
 * Sâm: các lá chọn là bộ sẽ đánh. Poker, Blackjack: chọn chỉ để đánh dấu cho dễ nhìn.
 */
function HandBar({ kind, hands, model, handNo, samSel, setSamSel, children }: { kind: string; hands: HandModel[]; model: TableModel; children?: ReactNode; handNo: number; samSel: Card[]; setSamSel: (f: (cur: Card[]) => Card[]) => void }) {
  const [mark, setMark] = useState<Card[]>([]);
  useEffect(() => setMark([]), [handNo]);
  const sam = kind === 'sam';
  const sel = sam ? samSel : mark;
  const toggle = (c: Card) => (sam ? setSamSel : setMark)((cur: Card[]) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));
  const most = Math.max(...hands.map((h) => h.cards.length));
  return (
    <div className={`hand-bar${most > 5 ? ' many' : ''}${hands.length > 1 ? ' two' : ''}`} role="group" aria-label="Bài trên tay của bạn">
      {hands.map((h, k) => (
        <div key={k} className={`hand-group${h.active ? ' active' : ''}`}>
          <div className="hand-cards">
            {(h.cards as Card[]).map((c, i) => (
              <PlayingCard key={c + i} card={c} selected={sel.includes(c)} {...light(model, c)} onClick={() => toggle(c)} />
            ))}
          </div>
          {h.note && <div className={`hand-note ${h.tone}`}>{h.note}</div>}
        </div>
      ))}
      {children}
    </div>
  );
}
