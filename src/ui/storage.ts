import { GameState, fromRecord, newGame, toRecord } from '../engine';

const KEY = 'co-tuong:van-mot-may';

/** Đọc ván đang chơi dở từ trình duyệt; lỗi hoặc không có thì trả về ván mới. */
export function loadGame(): GameState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return fromRecord(JSON.parse(raw));
  } catch {
    // Dữ liệu hỏng hoặc từ phiên bản cũ: bỏ qua, bắt đầu ván mới.
  }
  return newGame();
}

export function saveGame(game: GameState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(toRecord(game)));
  } catch {
    // Trình duyệt chặn lưu trữ (chế độ ẩn danh...): vẫn chơi được, chỉ không giữ ván.
  }
}
