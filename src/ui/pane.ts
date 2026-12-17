import type { ReactNode } from 'react';
import type { Side } from '../engine';
import type { OnlineGame, OnlineResult } from '../online/table';

/** Dữ liệu phòng online truyền cho phần bàn cờ của từng loại cờ. */
export interface PaneArgs {
  /** Phòng này có dùng loại cờ của pane không (pane không dùng thì không làm gì). */
  active: boolean;
  g: OnlineGame | null;
  playing: boolean;
  mySide: Side | null;
  /** Gửi nước đi (dạng chuỗi) lên phòng. */
  onMove: (m: string) => void;
}

/** Phần riêng của từng loại cờ trong phòng online: bàn cờ, quân bị ăn, chiếu, cảnh báo lặp, tên hai bên. */
export interface Pane {
  /** Bên đến lượt khi đang có ván. */
  turn: Side | null;
  check: boolean;
  warning: ReactNode;
  sideName: Record<Side, string>;
  resultText: (r: OnlineResult, names: Partial<Record<Side, string>>) => string;
  render: (o: { flipped: boolean; top: ReactNode; bottom: ReactNode }) => ReactNode;
}
