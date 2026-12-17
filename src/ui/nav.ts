/** Điều hướng đơn giản bằng tham số trên địa chỉ: ?phong=MÃ (phòng online), ?mot-may (chơi một máy). */
export type Route = { page: 'home' } | { page: 'local' } | { page: 'room'; code: string };

export function currentRoute(): Route {
  const p = new URLSearchParams(location.search);
  const code = p.get('phong');
  if (code) return { page: 'room', code: code.toUpperCase() };
  if (p.has('mot-may')) return { page: 'local' };
  return { page: 'home' };
}

export function routeUrl(r: Route): string {
  if (r.page === 'room') return `/?phong=${r.code}`;
  if (r.page === 'local') return '/?mot-may';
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
