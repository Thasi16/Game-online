/**
 * Nhật ký ván bài: so trạng thái trước và sau một hành động rồi viết thành câu ngắn
 * ("Máy 2 theo 40", "Máy 3 đánh Đôi 7♠ 7♥"). Chỉ ghi những gì cả bàn đều thấy, không lộ bài úp.
 */
import { cardLabel } from './cards';
import { BjAction, BjState, fmtDelta, handValue, isBlackjack } from './blackjack';
import { PkAction, PkState } from './poker';
import { SamAction, SamState, comboText } from './sam';
import type { CardKind } from './types';

export interface LogEntry {
  /** Ván số mấy. */
  h: number;
  /** Tên người hành động; không có nghĩa là dòng chung của bàn. */
  who?: string;
  text: string;
  /** Dòng kết quả cuối ván. */
  end?: boolean;
}

type Line = Omit<LogEntry, 'h'>;

/** Số dòng nhật ký giữ lại (cả bàn được lưu online nên không để dài mãi). */
export const LOG_MAX = 60;

const names = (cards: string[]) => cards.map(cardLabel).join(' ');

const STREET: Record<string, string> = { flop: 'Flop', turn: 'Turn', river: 'River' };

function pokerLines(a: PkState, idx: number, act: PkAction, b: PkState): Line[] {
  const p = a.players[idx];
  const q = b.players[idx];
  const paid = q.total - p.total;
  const allIn = q.allIn && !p.allIn;
  let text: string;
  if (act.t === 'fold') text = 'bỏ bài';
  else if (act.t === 'check') text = 'xem';
  else if (allIn) text = `tất tay ${p.bet + paid}`;
  else if (act.t === 'call') text = `theo ${paid}`;
  else text = `${a.currentBet === 0 ? 'cược' : 'tố lên'} ${p.bet + paid}`;
  return [{ who: p.name, text }, ...boardLines(a, b)];
}

/** Bài chung vừa mở, và lúc mọi người đã tất tay thì ghi rõ là lật bài. */
function boardLines(a: PkState, b: PkState): Line[] {
  const out: Line[] = [];
  if (b.runout && !a.runout) out.push({ text: `Lật bài: ${b.players.filter((p) => p.shown).map((p) => `${p.name} ${names(p.hole)}`).join(', ')}` });
  const stages: [string, number, number][] = [
    ['flop', 0, 3],
    ['turn', 3, 4],
    ['river', 4, 5],
  ];
  for (const [name, from, to] of stages) if (a.board.length <= from && b.board.length >= to) out.push({ text: `${STREET[name]}: ${names(b.board.slice(from, to))}` });
  return out;
}

function bjLines(a: BjState, idx: number, act: BjAction, b: BjState): Line[] {
  const p = a.players[idx];
  const q = b.players[idx];
  const out: Line[] = [];
  const points = (cards: string[]) => {
    const v = handValue(cards).total;
    return v > 21 ? `${v} điểm, quắc` : `${v} điểm`;
  };
  const drawn = q.hands[p.active]?.cards ?? [];
  const last = drawn.length ? cardLabel(drawn[drawn.length - 1]) : '';
  if (act.t === 'bet') out.push({ who: p.name, text: `cược ${q.bet}` });
  else if (act.t === 'hit') out.push({ who: p.name, text: `rút ${last}, ${points(drawn)}` });
  else if (act.t === 'stand') out.push({ who: p.name, text: `dằn ở ${handValue(p.hands[p.active].cards).total}` });
  else if (act.t === 'double') out.push({ who: p.name, text: `gấp đôi, rút ${last}, ${points(drawn)}` });
  else out.push({ who: p.name, text: 'tách bài' });
  if (a.phase === 'bet' && b.phase !== 'bet') out.push({ who: 'Nhà cái', text: `mở ${cardLabel(b.dealer[0])}` });
  if (!a.reveal && b.reveal) out.push({ who: 'Nhà cái', text: isBlackjack({ cards: b.dealer }) ? `lật ${names(b.dealer)}, Blackjack` : `lật ${names(b.dealer)}, ${points(b.dealer)}` });
  return out;
}

function samLines(a: SamState, idx: number, act: SamAction, b: SamState): Line[] {
  const p = a.players[idx];
  const out: Line[] = [];
  if (act.t === 'declare') {
    if (b.declarer === idx && a.declarer !== idx) out.push({ who: p.name, text: 'báo sâm' });
  } else if (act.t === 'pass') out.push({ who: p.name, text: 'bỏ lượt' });
  else {
    const left = b.players[idx].hand.length;
    out.push({ who: p.name, text: `đánh ${comboText(act.cards)}${left === 1 ? ', báo 1' : left === 0 ? ', hết bài' : ''}` });
  }
  const chop = b.log.length > a.log.length ? b.log[b.log.length - 1] : '';
  if (chop.includes('chặt')) out.push({ text: chop });
  if (a.phase === 'play' && b.phase === 'play' && a.current && !b.current) out.push({ text: `Vòng mới, ${b.players[b.turn].name} đánh trước` });
  return out;
}

/** Các dòng cho một hành động vừa xong. */
export function describeAction(kind: CardKind, before: unknown, idx: number, action: unknown, after: unknown): Line[] {
  if (kind === 'poker') return pokerLines(before as PkState, idx, action as PkAction, after as PkState);
  if (kind === 'blackjack') return bjLines(before as BjState, idx, action as BjAction, after as BjState);
  return samLines(before as SamState, idx, action as SamAction, after as SamState);
}

/** Các dòng cho một bước tự chạy. */
export function describeStep(kind: CardKind, before: unknown, after: unknown): Line[] {
  return kind === 'poker' ? boardLines(before as PkState, after as PkState) : [];
}

/** Dòng mở đầu ván mới. */
export function describeStart(kind: CardKind, hand: unknown): Line[] {
  if (kind !== 'poker') return [];
  const s = hand as PkState;
  return s.players.filter((p) => p.bet > 0).map((p) => ({ who: p.name, text: `đặt ${(p.last ?? 'mù').toLowerCase()} ${p.bet}` }));
}

/** Dòng kết quả khi ván xong. */
export function describeEnd(kind: CardKind, hand: unknown, delta: Record<string, number>): Line[] {
  const players = (hand as { players: { id: string; name: string }[] }).players;
  const out: Line[] = [];
  if (kind === 'poker') {
    const lines = (hand as PkState).result?.lines ?? [];
    for (const l of lines.filter((x) => / ăn |chia đều/.test(x))) out.push({ text: l, end: true });
  } else if (kind === 'sam') {
    const lines = (hand as SamState).result?.lines ?? [];
    if (lines[0]) out.push({ text: lines[0], end: true });
  }
  out.push({ text: players.map((p) => `${p.name} ${fmtDelta(delta[p.id] ?? 0)}`).join(' · '), end: true });
  return out;
}
