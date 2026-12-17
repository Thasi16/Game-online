/**
 * Điều hướng đơn giản bằng tham số trên địa chỉ:
 *   /                    chọn loại cờ
 *   /?co=tuong, /?co=vua trang chủ của từng loại cờ (tạo / vào phòng, chơi một máy)
 *   /?mot-may            cờ tướng một máy (giữ địa chỉ cũ);  /?co=vua&mot-may  cờ vua một máy
 *   /?phong=MÃ           phòng online (loại cờ lưu trong phòng)
 */
import type { GameKind } from '../online/table';

export type Route =
  | { page: 'home' }
  | { page: 'lobby'; game: GameKind }
  | { page: 'local'; game: GameKind }
  | { page: 'room'; code: string };

export function currentRoute(): Route {
  const p = new URLSearchParams(location.search);
  const code = p.get('phong');
  if (code) return { page: 'room', code: code.toUpperCase() };
  const co = p.get('co');
  const game: GameKind = co === 'vua' ? 'chess' : 'xiangqi';
  if (p.has('mot-may')) return { page: 'local', game };
  if (co === 'vua' || co === 'tuong') return { page: 'lobby', game };
  return { page: 'home' };
}

export function routeUrl(r: Route): string {
  if (r.page === 'room') return `/?phong=${r.code}`;
  if (r.page === 'local') return r.game === 'chess' ? '/?co=vua&mot-may' : '/?mot-may';
  if (r.page === 'lobby') return r.game === 'chess' ? '/?co=vua' : '/?co=tuong';
  return '/';
}

export function navigate(r: Route): void {
  history.pushState(null, '', routeUrl(r));
  dispatchEvent(new PopStateEvent('popstate'));
}

const NAME_KEY = 'co-tuong:ten';

export function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // bỏ qua
  }
}
