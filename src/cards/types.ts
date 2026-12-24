import type { Card, Rng } from './cards';

export type CardKind = 'poker' | 'blackjack' | 'sam';

/** Người chơi khi bắt đầu một ván bài. */
export interface HandPlayerIn {
  id: string;
  name: string;
  chips: number;
}

/** Một dòng kết quả cuối ván để hiển thị. */
export interface HandSummary {
  lines: string[];
  /** Tiền thắng (+) / thua (-) của từng người theo id. */
  delta: Record<string, number>;
}

/**
 * Luật của một loại bài. Trạng thái ván là JSON thuần, các hàm không đổi trạng thái cũ.
 * Người chơi trong ván được đánh số 0..n-1 theo thứ tự ngồi.
 */
export interface CardGameDef<S, A> {
  kind: CardKind;
  minPlayers: number;
  maxPlayers: number;
  /** Bắt đầu ván mới. `prev` là ván trước (để xoay vòng người chia, người đi trước). */
  newHand(players: HandPlayerIn[], prev: S | null, rng: Rng): S;
  /** Những người đang phải hành động (có thể nhiều người cùng lúc, vd đặt cược blackjack). */
  waiting(s: S): number[];
  apply(s: S, idx: number, a: A, rng: Rng): S;
  /** Hành động mặc định khi hết giờ. */
  timeoutAction(s: S, idx: number): A;
  bot(s: S, idx: number, rng: Rng): A;
  /**
   * Bước tự chạy không cần ai bấm (poker: mọi người đã tất tay, mở dần bài chung).
   * null nếu đang chờ người chơi.
   */
  auto?(s: S): { ms: number; next: () => S } | null;
  done(s: S): boolean;
  /** Tiền của từng người (theo id) sau ván / hiện tại. */
  chips(s: S): Record<string, number>;
  summary(s: S): HandSummary | null;
}

export type { Card };
