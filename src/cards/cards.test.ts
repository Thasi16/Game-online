import { describe, expect, it } from 'vitest';
import { cardLabel, newDeck, seededRng, shuffle } from './cards';
import { coreCards, describeHand, evaluate } from './pokerEval';
import { handValue, blackjack, BjState } from './blackjack';
import { beats, parseCombo, instantWin, sam, SamState, checkPlay, allCombos } from './sam';
import { poker, PkState, PkAction, BIG_BLIND } from './poker';
import { equity, fastScore, percent } from './equity';
import { LOG_MAX } from './log';
import { addBot, act, due, newCardTable, sitDown, startHand, CARD_GAMES, inHand } from './table';
import type { CardKind } from './types';
import { tableModel } from '../ui/cards/model';

const h = (s: string) => s.split(' ');

describe('poker evaluate', () => {
  it('ranks categories', () => {
    const cat = (s: string) => evaluate(h(s)).category;
    expect(cat('AS KS QS JS TS 2D 3C')).toBe(8);
    expect(cat('AS AD AC AH 2S 3D 4C')).toBe(7);
    expect(cat('KS KD KC 2H 2S 3D 4C')).toBe(6);
    expect(cat('2S 7S 9S JS KS 3D 4C')).toBe(5);
    expect(cat('AS 2D 3C 4H 5S 9D KC')).toBe(4);
    expect(cat('7S 7D 7C 2H 4S 9D KC')).toBe(3);
    expect(cat('7S 7D 2C 2H 4S 9D KC')).toBe(2);
    expect(cat('7S 7D 3C 2H 4S 9D KC')).toBe(1);
    expect(cat('7S 8D 3C 2H 4S 9D KC')).toBe(0);
  });
  it('compares kickers and wheel', () => {
    const sc = (s: string) => evaluate(h(s)).score;
    expect(sc('AS AD KC 7H 4S')).toBeGreaterThan(sc('AS AD QC JH 9S'));
    expect(sc('6S 2D 3C 4H 5S')).toBeGreaterThan(sc('AS 2D 3C 4H 5S'));
    expect(sc('TS JD QC KH AS')).toBeGreaterThan(sc('9S TD JC QH KS'));
  });
});

describe('poker describeHand', () => {
  const d = (cs: string) => describeHand(evaluate(cs.split(' ')));
  it('nói rõ lá quyết định', () => {
    expect(d('KS KD 7C 4H 2D 9S 3C')).toBe('Một đôi K');
    expect(d('JS JD 4C 4H 2D 9S 3C')).toBe('Thú (hai đôi) J và 4');
    expect(d('9S 9D 9C 4H 4D AS 3C')).toBe('Cù lũ 9 đè 4');
    expect(d('5S 6D 7C 8H 9D AS 2C')).toBe('Sảnh đến 9');
    expect(d('AS 2D 3C 4H 5D 9S JC')).toBe('Sảnh đến 5');
    expect(d('AS KD 7C 4H 2D 9S 3C')).toBe('Mậu thầu (A cao nhất)');
    expect(d('TS TD TC TH 2D 9S 3C')).toBe('Tứ quý 10');
  });
});

describe('poker: tên bộ khi chưa đủ 5 lá, lá làm nên bộ', () => {
  it('2 lá đầu', () => {
    const d = (cs: string) => describeHand(evaluate(h(cs)));
    expect(d('KS KD')).toBe('Một đôi K');
    expect(d('AS 7S')).toBe('Mậu thầu (A cao nhất)');
  });
  it('coreCards chỉ gồm lá tạo tên bộ', () => {
    const c = (cs: string) => coreCards(evaluate(h(cs))).sort().join(' ');
    expect(c('KS KD')).toBe('KD KS');
    expect(c('KS KD 7C 4H 2D 9S 3C')).toBe('KD KS');
    expect(c('JS JD 4C 4H 2D 9S AC')).toBe('4C 4H JD JS');
    expect(c('9S 9D 9C 4H 4D AS 3C')).toBe('4D 4H 9C 9D 9S');
    expect(c('AS KD 7C 4H 2D 9S 3C')).toBe('AS');
  });
});

describe('poker: % thắng', () => {
  it('chấm điểm nhanh khớp với evaluate', () => {
    const rng = seededRng(5);
    const deck = newDeck();
    for (let i = 0; i < 4000; i++) {
      // Bộ bài ít hạng hoặc ít chất để gặp đủ thùng, sảnh, cù lũ, tứ quý.
      const from = i % 3 === 0 ? deck : i % 3 === 1 ? deck.filter((c) => 'SC'.includes(c[1])) : deck.filter((c) => 'A2345'.includes(c[0]));
      const cs = shuffle(from, rng).slice(0, 7);
      expect(fastScore(cs), cs.join(' ')).toBe(evaluate(cs).score);
    }
  });
  it('khớp các con số quen thuộc', () => {
    const [aa, kk] = equity({ hands: [h('AS AH'), h('KS KH')], unknown: 0, board: [] });
    expect(aa.win).toBeCloseTo(0.82, 1);
    expect(aa.win + aa.tie + kk.win).toBeCloseTo(1, 6);
    // Đôi A gặp một người bài bất kỳ: khoảng 85%.
    expect(equity({ hands: [h('AS AH')], unknown: 1, board: [] })[0].win).toBeCloseTo(0.85, 1);
  });
  it('còn một lá chung thì tính chính xác', () => {
    // Đợi thùng 9 cửa trên 44 lá còn lại.
    const [made, draw] = equity({ hands: [h('AC AD'), h('KH QH')], unknown: 0, board: h('2H 7H 9S 3C') });
    expect(draw.win).toBeCloseTo(9 / 44, 6);
    expect(made.win).toBeCloseTo(35 / 44, 6);
    expect(equity({ hands: [h('2C 3D'), h('2D 3C')], unknown: 0, board: h('AS KS QS JS TS') })).toEqual([{ win: 0, tie: 1 }, { win: 0, tie: 1 }]);
  });
  it('chỉ ghi 0% và 100% khi chắc chắn', () => {
    expect([0, 0.002, 0.634, 0.998, 1].map(percent)).toEqual(['0%', '<1%', '63%', '>99%', '100%']);
  });
});

describe('poker: tất tay hết thì mở dần bài chung', () => {
  it('lật bài trước, rồi 0, 3, 4, 5 lá; cuối cùng mới chia pot', () => {
    let t = sitDown(newCardTable('poker', 0), 0, { uid: 'me', name: 'Tôi' });
    t = sitDown(t, 1, { uid: 'ban', name: 'Bạn' });
    const rng = seededRng(3);
    t = startHand(t, 0, rng);
    const go = (a: PkAction) => (t = act(t, t.hand.players[t.hand.turn].id, a, 0, rng));
    go({ t: 'raise', to: 1000 });
    expect(tableModel(t, 'me').odds!.input).toMatchObject({ unknown: 1, board: [] });
    expect(tableModel(t, 'khach').odds).toBeNull(); // người xem chưa thấy gì
    go({ t: 'call' });
    const seen: number[] = [];
    for (let now = 0; inHand(t); now += 5000) {
      const s = t.hand as PkState;
      seen.push(s.board.length);
      expect(s.players.every((p) => p.shown)).toBe(true);
      expect(poker.waiting(s)).toEqual([]);
      expect(tableModel(t, 'khach').odds!.input.hands).toEqual(s.players.map((p) => p.hole));
      expect(due(t, null, t.turnAt + 100, rng)).toBeNull();
      t = due(t, null, t.turnAt + 5000, rng)!;
    }
    expect([...seen, t.hand.board.length]).toEqual([0, 3, 4, 5]);
    expect(t.chips.me + t.chips.ban).toBe(2000);
    expect(t.log!.filter((l) => /^(Lật bài|Flop|Turn|River)/.test(l.text)).length).toBe(4);
  });
  it('đang cược: không có bài, tên bộ, % của người khác', () => {
    for (let seed = 1; seed <= 20; seed++) {
      playHand('poker', 4, seed, (t) => {
        const s = t.hand as PkState;
        if (s.runout || s.street === 'done') return;
        const m = tableModel(t, 'me', 'may-1');
        const hidden = s.players.filter((p) => p.id !== 'me').flatMap((p) => p.hole);
        for (const x of m.seats.filter((q) => !q.me)) expect(x.handName).toBe('');
        for (const c of hidden) {
          expect(m.marks.has(c)).toBe(false);
          expect(m.odds?.input.hands.flat() ?? []).not.toContain(c);
        }
        expect(m.odds?.uids ?? ['me']).toEqual(['me']);
      });
    }
  });
});

describe('blackjack', () => {
  it('counts aces', () => {
    expect(handValue(h('AS KD'))).toEqual({ total: 21, soft: true });
    expect(handValue(h('AS AD 9C'))).toEqual({ total: 21, soft: true });
    expect(handValue(h('AS 6D 9C'))).toEqual({ total: 16, soft: false });
  });
});

describe('sâm combos', () => {
  const c = (s: string) => parseCombo(h(s));
  it('parses', () => {
    expect(c('3S')).toEqual({ type: 'single', len: 1, top: 3 });
    expect(c('2S 2D')).toEqual({ type: 'pair', len: 2, top: 15 });
    expect(c('AS 2D 3C')?.type).toBe('straight');
    expect(c('QS KD AC')?.top).toBe(14);
    expect(c('KS AD 2C')).toBeNull();
    expect(c('3S 4D 6C')).toBeNull();
  });
  it('beats', () => {
    expect(beats(c('4S')!, c('3D')!)).toBe(true);
    expect(beats(c('2S')!, c('AD')!)).toBe(true);
    expect(beats(c('5S 5D 5C 5H')!, c('2D')!)).toBe(true);
    expect(beats(c('5S 5D 5C 5H')!, c('2D 2S')!)).toBe(false);
    expect(beats(c('4S 5D 6C')!, c('AS 2D 3C')!)).toBe(true);
    expect(beats(c('4S 5D 6C 7C')!, c('AS 2D 3C')!)).toBe(false);
  });
  it('instant wins', () => {
    expect(instantWin(h('2S 2D 2C 2H 3S 5D 7C 9H JS KD'))).toBe('Tứ quý 2');
    expect(instantWin(h('3S 3D 5C 5H 7S 7D 9C 9H JS JD'))).toBe('5 đôi');
    expect(instantWin(h('3S 4D 5C 6H 7S 8D 9C TH JS QD'))).toBe('Sảnh rồng');
    expect(instantWin(h('3S 4D 5C 6H 7S 8D 9C TH JS JD'))).toBeNull();
  });
  it('báo 1 forces highest single', () => {
    const s = sam.newHand(
      [
        { id: 'a', name: 'A', chips: 1000 },
        { id: 'b', name: 'B', chips: 1000 },
      ],
      null,
      seededRng(3),
    ) as SamState;
    const st: SamState = { ...s, phase: 'play', turn: 0, current: null, winner: -1, result: null };
    st.players = [
      { ...s.players[0], hand: h('3S 5D 9C') },
      { ...s.players[1], hand: h('KS') },
    ];
    expect(checkPlay(st, 0, ['3S'])).toMatch(/lớn nhất/);
    expect(checkPlay(st, 0, ['9C'])).toBeNull();
  });
  it('finds straights in hand', () => {
    const combos = allCombos(h('AS 2D 3C 4H QS KD'));
    expect(combos.some((x) => x.length === 4 && parseCombo(x)?.type === 'straight')).toBe(true);
    expect(combos.some((x) => x.join() === 'QS,KD,AS')).toBe(true);
  });
});

/** Chơi nhiều ván toàn máy: ván luôn kết thúc, tổng tiền không đổi (trừ nhà cái blackjack). */
function simulate(kind: CardKind, bots: number, hands: number, seed: number) {
  const rng = seededRng(seed);
  let t = newCardTable(kind, 0);
  t = sitDown(t, 0, { uid: 'me', name: 'Tôi' });
  for (let i = 0; i < bots; i++) t = addBot(t);
  let now = 1000;
  for (let k = 0; k < hands; k++) {
    t = startHand(t, now, rng);
    const before = Object.values(t.chips).reduce((a, b) => a + b, 0);
    let steps = 0;
    while (inHand(t)) {
      now += 1000;
      const def = CARD_GAMES[kind];
      const w = def.waiting(t.hand);
      const meIdx = t.hand.players.findIndex((p: { id: string }) => p.id === 'me');
      if (w.includes(meIdx)) t = act(t, 'me', def.bot(t.hand, meIdx, rng), now, rng);
      else t = due(t, null, now, rng) ?? t;
      if (++steps > 2000) throw new Error('stuck');
    }
    const after = Object.values(t.chips).reduce((a, b) => a + b, 0);
    if (kind !== 'blackjack') expect(after).toBe(before);
    for (const v of Object.values(t.chips)) expect(v).toBeGreaterThanOrEqual(0);
  }
  return t;
}

describe('full games with bots', () => {
  it('poker', () => {
    for (let s = 1; s <= 6; s++) simulate('poker', 1 + (s % 5), 8, s);
  }, 60_000);
  it('blackjack', () => {
    for (let s = 1; s <= 6; s++) simulate('blackjack', s % 5, 30, s);
  });
  it('sâm', () => {
    for (let s = 1; s <= 6; s++) simulate('sam', 1 + (s % 4), 25, s);
  });
});

describe('poker rules', () => {
  it('heads-up: button posts small blind and acts first', () => {
    const s = poker.newHand(
      [
        { id: 'a', name: 'A', chips: 1000 },
        { id: 'b', name: 'B', chips: 1000 },
      ],
      null,
      seededRng(1),
    ) as PkState;
    expect(s.players[s.button].bet).toBe(10);
    expect(s.players[1 - s.button].bet).toBe(BIG_BLIND);
    expect(s.turn).toBe(s.button);
  });
  it('side pot when short stack all-in', () => {
    let s = poker.newHand(
      [
        { id: 'a', name: 'A', chips: 100 },
        { id: 'b', name: 'B', chips: 1000 },
        { id: 'c', name: 'C', chips: 1000 },
      ],
      null,
      seededRng(9),
    ) as PkState;
    const rng = seededRng(2);
    let guard = 0;
    while (s.street !== 'done' && guard++ < 50) {
      const p = s.players[s.turn];
      const a = p.id === 'a' ? { t: 'raise', to: p.bet + p.chips } : s.currentBet > p.bet ? { t: 'call' } : { t: 'check' };
      s = poker.apply(s, s.turn, a as PkAction, rng) as PkState;
    }
    expect(s.players.reduce((x, p) => x + p.chips, 0)).toBe(2100);
    expect(s.players[0].chips === 0 || s.players[0].chips <= 300).toBe(true);
  });
});

describe('blackjack hand', () => {
  it('pays and finishes', () => {
    let s = blackjack.newHand([{ id: 'a', name: 'A', chips: 1000 }], null, seededRng(4)) as BjState;
    s = blackjack.apply(s, 0, { t: 'bet', amount: 100 }, seededRng(1)) as BjState;
    let guard = 0;
    while (s.phase === 'play' && guard++ < 20) s = blackjack.apply(s, 0, { t: 'stand' }, seededRng(1)) as BjState;
    expect(s.phase).toBe('done');
    expect([900, 1000, 1100, 1150]).toContain(s.players[0].chips);
  });
});

/** Cho máy đánh hết một ván, gọi `each` sau mỗi bước. */
function playHand(kind: CardKind, bots: number, seed: number, each: (t: ReturnType<typeof newCardTable>) => void) {
  const rng = seededRng(seed);
  const def = CARD_GAMES[kind];
  let t = sitDown(newCardTable(kind, 0), 0, { uid: 'me', name: 'Tôi' });
  for (let i = 1; i < bots; i++) t = addBot(t);
  let now = 1000;
  t = startHand(t, now, rng);
  each(t);
  for (let k = 0; k < 2000 && inHand(t); k++) {
    now += 1000;
    const me = t.hand.players.findIndex((p: { id: string }) => p.id === 'me');
    if (def.waiting(t.hand).includes(me)) t = act(t, 'me', def.bot(t.hand, me, rng), now, rng);
    else t = due(t, null, now, rng) ?? t;
    each(t);
  }
  return t;
}

describe('nhật ký ván', () => {
  it('ghi từng hành động và kết quả cuối ván', () => {
    for (const kind of ['poker', 'blackjack', 'sam'] as CardKind[]) {
      const t = playHand(kind, 4, 3, () => {});
      expect(inHand(t)).toBe(false);
      expect(t.log!.some((l) => l.who === 'Máy 1')).toBe(true);
      expect(t.log!.at(-1)!.end).toBe(true);
      expect(t.log!.length).toBeLessThanOrEqual(LOG_MAX);
    }
  });
  it('poker: không lộ bài úp khi ván đang chơi', () => {
    for (let seed = 1; seed <= 20; seed++) {
      playHand('poker', 5, seed, (t) => {
        if (!inHand(t)) return;
        const hole = (t.hand as PkState).players.filter((p) => !p.shown).flatMap((p) => p.hole).map(cardLabel);
        const text = (t.log ?? []).map((l) => l.text).join(' ').split(/\s+/);
        for (const c of hole) expect(text).not.toContain(c);
      });
    }
  });
});

describe('sâm: các bộ đã đánh trong vòng', () => {
  it('bộ cuối chồng bài là bộ đang phải chặn, hết vòng thì dọn', () => {
    let longest = 0;
    for (let seed = 1; seed <= 10; seed++) {
      playHand('sam', 3, seed, (t) => {
        const s = t.hand as SamState;
        const pile = s.pile ?? [];
        longest = Math.max(longest, pile.length);
        if (!inHand(t)) return;
        if (s.current) expect(pile.at(-1)!.cards).toEqual(s.current.cards);
        else expect(pile).toEqual([]);
      });
    }
    expect(longest).toBeGreaterThan(2);
  });
});
