import { describe, expect, it } from 'vitest';
import { Move } from '../engine';
import {
  ActionError,
  RoomSettings,
  Table,
  answerOffer,
  claimAbandon,
  claimTimeout,
  clockView,
  emptyTable,
  encodeMove,
  gameState,
  makeOffer,
  move,
  normalizeTable,
  resign,
  sit,
  standUp,
} from './table';

const S: RoomSettings = { totalMs: 600_000, perMoveMs: 60_000, incMs: 2_000 };
const A = { uid: 'a', name: 'An' };
const B = { uid: 'b', name: 'Bình' };
const mv = (fr: number, fc: number, tr: number, tc: number): Move => ({ from: { r: fr, c: fc }, to: { r: tr, c: tc } });

function started(now = 1000): Table {
  let t = sit(emptyTable(), A, 'r', S, now);
  t = sit(t, B, 'b', S, now);
  return t;
}

describe('ngồi ghế', () => {
  it('đủ hai người thì bắt đầu ván', () => {
    let t = sit(emptyTable(), A, 'r', S, 0);
    expect(t.game).toBeNull();
    t = sit(t, B, 'random', S, 5);
    expect(t.seats.b?.uid).toBe('b');
    expect(t.game?.players).toEqual({ r: 'An', b: 'Bình' });
    expect(t.game?.clock).toEqual({ r: 600_000, b: 600_000, turnStart: 5 });
    expect(t.gameNo).toBe(1);
  });

  it('không ngồi được ghế đã có người, hay khi đang chơi', () => {
    const t = sit(emptyTable(), A, 'r', S, 0);
    expect(() => sit(t, B, 'r', S, 0)).toThrow(ActionError);
    expect(() => sit(started(), { uid: 'c', name: 'C' }, 'random', S, 0)).toThrow(ActionError);
  });

  it('chọn ngẫu nhiên', () => {
    expect(sit(emptyTable(), A, 'random', S, 0, () => 0.9).seats.b?.uid).toBe('a');
    expect(sit(emptyTable(), A, 'random', S, 0, () => 0.1).seats.r?.uid).toBe('a');
  });

  it('đứng dậy trước khi vào ván', () => {
    const t = standUp(sit(emptyTable(), A, 'r', S, 0), 'a');
    expect(t.seats.r).toBeUndefined();
  });
});

describe('đi quân và đồng hồ', () => {
  it('đúng lượt, trừ giờ và cộng giờ', () => {
    let t = started(1000);
    expect(() => move(t, 'b', mv(3, 0, 4, 0), S, 2000)).toThrow('Chưa đến lượt');
    t = move(t, 'a', mv(7, 1, 7, 4), S, 11_000); // Pháo 2 bình 5, nghĩ 10 giây
    expect(t.game?.moves).toEqual(['7174']);
    expect(t.game?.clock).toEqual({ r: 592_000, b: 600_000, turnStart: 11_000 });
    expect(() => move(t, 'b', mv(0, 0, 5, 5), S, 12_000)).toThrow(ActionError);
  });

  it('quá giới hạn mỗi nước thì thua', () => {
    const t = started(0);
    const late = move(t, 'a', mv(7, 1, 7, 4), S, 70_000);
    expect(late.game?.result).toEqual({ winner: 'b', reason: 'timeout' });
    expect(late.seats).toEqual({});
    expect(claimTimeout(t, S, 30_000)).toBeNull();
    expect(claimTimeout(t, S, 62_000)?.game?.result).toEqual({ winner: 'b', reason: 'timeout' });
  });

  it('hết tổng thời gian thì thua dù còn giới hạn mỗi nước', () => {
    const t = started(0);
    t.game!.clock.r = 5_000;
    expect(claimTimeout(t, S, 7_000)?.game?.result?.reason).toBe('timeout');
  });

  it('hiển thị đồng hồ', () => {
    const t = started(0);
    const v = clockView(t.game!, S, 15_000);
    expect(v.total).toEqual({ r: 585_000, b: 600_000 });
    expect(v.perMove).toBe(45_000);
    expect(v.running).toBe('r');
  });

  it('xin thua kết thúc ván', () => {
    let t = started(0);
    const seq = [mv(9, 1, 7, 2), mv(0, 1, 2, 2)];
    for (const [i, m] of seq.entries()) t = move(t, i % 2 ? 'b' : 'a', m, S, 0);
    expect(t.game?.result).toBeNull();
    t = resign(t, 'b', S, 0);
    expect(t.game?.result).toEqual({ winner: 'r', reason: 'resign' });
    expect(gameState(t.game!).result?.reason).toBe('resign');
  });
});

describe('cầu hòa và xin đi lại', () => {
  it('cầu hòa được đồng ý', () => {
    let t = makeOffer(started(), 'a', 'draw');
    expect(() => answerOffer(t, 'a', true, S, 0)).toThrow(ActionError);
    t = answerOffer(t, 'b', true, S, 0);
    expect(t.game?.result).toEqual({ winner: null, reason: 'agreement' });
  });

  it('từ chối và đi quân thì xoá đề nghị', () => {
    let t = makeOffer(started(), 'b', 'draw');
    expect(answerOffer(t, 'a', false, S, 0).game?.offer).toBeNull();
    t = move(t, 'a', mv(7, 1, 7, 4), S, 0);
    expect(t.game?.offer).toBeNull();
  });

  it('xin đi lại khi đối thủ chưa đi: lùi 1 nước', () => {
    let t = started(0);
    expect(() => makeOffer(t, 'a', 'takeback')).toThrow(ActionError);
    t = move(t, 'a', mv(7, 1, 7, 4), S, 0);
    t = answerOffer(makeOffer(t, 'a', 'takeback'), 'b', true, S, 5_000);
    expect(t.game?.moves).toEqual([]);
    expect(t.game?.clock.turnStart).toBe(5_000);
  });

  it('xin đi lại khi đối thủ đã đi: lùi 2 nước', () => {
    let t = started(0);
    t = move(t, 'a', mv(7, 1, 7, 4), S, 0);
    t = move(t, 'b', mv(0, 1, 2, 2), S, 0);
    t = answerOffer(makeOffer(t, 'a', 'takeback'), 'b', true, S, 0);
    expect(t.game?.moves).toEqual([]);
    t = move(t, 'a', mv(7, 1, 7, 4), S, 0);
    t = move(t, 'b', mv(0, 1, 2, 2), S, 0);
    t = answerOffer(makeOffer(t, 'b', 'takeback'), 'a', true, S, 0);
    expect(t.game?.moves).toEqual([encodeMove(mv(7, 1, 7, 4))]);
  });
});

describe('mất kết nối', () => {
  it('quá 60 giây thì thua', () => {
    const t = started(0);
    const members = { a: { online: true, lastSeen: 0 }, b: { online: false, lastSeen: 10_000 } };
    expect(claimAbandon(t, members, S, 60_000)).toBeNull();
    expect(claimAbandon(t, members, S, 71_000)?.game?.result).toEqual({ winner: 'r', reason: 'abandon' });
  });

  it('chưa vào ván thì chỉ mất ghế', () => {
    const t = sit(emptyTable(), A, 'r', S, 0);
    const r = claimAbandon(t, { a: { online: false, lastSeen: 0 } }, S, 61_000);
    expect(r?.seats).toEqual({});
  });
});

describe('chuẩn hoá dữ liệu Firebase', () => {
  it('mảng rỗng và null bị bỏ', () => {
    const t = normalizeTable({ gameNo: 1, game: { clock: { r: 1, b: 2, turnStart: 3 }, players: { r: 'x', b: 'y' } } });
    expect(t.game?.moves).toEqual([]);
    expect(t.game?.offer).toBeNull();
    expect(t.seats).toEqual({});
    expect(normalizeTable(null)).toEqual(emptyTable());
  });
});

describe('phòng cờ vua', () => {
  const C: RoomSettings = { ...S, game: 'chess' };
  function chess(): Table {
    return sit(sit(emptyTable(), A, 'r', C, 0), B, 'b', C, 0);
  }

  it('bắt đầu ván cờ vua, Trắng (ghế r) đi trước', () => {
    const t = chess();
    expect(t.game?.kind).toBe('chess');
    expect(t.game?.startFen).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(() => move(t, 'b', '1434', C, 0)).toThrow('Chưa đến lượt');
    expect(() => move(t, 'a', '6433', C, 0)).toThrow(ActionError);
  });

  it('chiếu hết kết thúc ván, người thắng là ghế Đen', () => {
    let t = chess();
    for (const [i, m] of ['6555', '1424', '6646', '0347'].entries()) t = move(t, i % 2 ? 'b' : 'a', m, C, 0);
    expect(t.game?.result).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(t.seats).toEqual({});
  });

  it('phong cấp được lưu kèm quân chọn; nước thường bỏ phần thừa', () => {
    let t = chess();
    t = move(t, 'a', '6444Q', C, 0);
    expect(t.game?.moves).toEqual(['6444']);
  });

  it('đọc lại dữ liệu phòng cũ (không có loại cờ) là cờ tướng', () => {
    const t = normalizeTable({ gameNo: 1, game: { clock: { r: 1, b: 1, turnStart: 0 }, players: { r: 'a', b: 'b' } } });
    expect(t.game?.kind).toBe('xiangqi');
  });
});
