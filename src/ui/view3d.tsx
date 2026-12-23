import { useEffect, useState } from 'react';
import { Icon } from './icons';

const KEY = 'giao-dien:3d';
const EVENT = 'giao-dien-3d';

/**
 * Bàn 3D chỉ dành cho máy tính (màn hình rộng, có chuột / bàn di). Điện thoại và máy tính bảng
 * luôn dùng bản 2D, kể cả khi trước đó đã bật 3D trên cùng trình duyệt.
 */
const DESKTOP = '(min-width: 960px) and (min-height: 540px) and (hover: hover) and (pointer: fine)';

export function can3D(): boolean {
  return matchMedia(DESKTOP).matches && webglAvailable();
}

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === '1' && can3D();
  } catch {
    return false;
  }
}

/** Đang xem 3D hay 2D; đổi ở một bàn thì mọi bàn trên trang đổi theo. */
export function use3D(): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(read);
  useEffect(() => {
    const h = () => setOn(read());
    const mq = matchMedia(DESKTOP);
    addEventListener(EVENT, h);
    mq.addEventListener('change', h);
    return () => {
      removeEventListener(EVENT, h);
      mq.removeEventListener('change', h);
    };
  }, []);
  const set = (v: boolean) => {
    try {
      localStorage.setItem(KEY, v ? '1' : '0');
    } catch {
      // Không lưu được thì vẫn đổi trong phiên này.
    }
    setOn(v);
    dispatchEvent(new Event(EVENT));
  };
  return [on, set];
}

export type Quality = 'high' | 'low';
const QKEY = 'giao-dien:3d-chat-luong';

/** Mức đồ họa mặc định: máy ít lõi / ít bộ nhớ thì dùng mức thấp. */
function autoQuality(): Quality {
  const nav = navigator as Navigator & { deviceMemory?: number };
  if ((nav.deviceMemory ?? 8) <= 4 || (nav.hardwareConcurrency ?? 8) <= 4) return 'low';
  return 'high';
}

function readQuality(): Quality {
  try {
    const v = localStorage.getItem(QKEY);
    if (v === 'high' || v === 'low') return v;
  } catch {
    // bỏ qua
  }
  return autoQuality();
}

/** Mức đồ họa 3D (cao: vân ảnh, HDRI, bóng mềm, mô hình cờ vua; thấp: nhẹ cho máy yếu). */
export function useQuality(): [Quality, (q: Quality) => void] {
  const [q, setQ] = useState(readQuality);
  useEffect(() => {
    const h = () => setQ(readQuality());
    addEventListener(EVENT, h);
    return () => removeEventListener(EVENT, h);
  }, []);
  const set = (v: Quality) => {
    try {
      localStorage.setItem(QKEY, v);
    } catch {
      // bỏ qua
    }
    setQ(v);
    dispatchEvent(new Event(EVENT));
  };
  return [q, set];
}

/** Những gì nút điều khiển bên ngoài cần từ bàn 3D đang hiện. */
export interface TableControls {
  views: { name: string; polar: number }[];
  view: number;
  nextView(): void;
  zoomBy(f: number): void;
  resetView(): void;
}

/** Bàn 3D đang hiện (mỗi trang chỉ có một), để các nút bên ngoài gọi tới. */
export const activeTable: { current: TableControls | null; listeners: Set<() => void> } = { current: null, listeners: new Set() };

function useActiveTable(): TableControls | null {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    activeTable.listeners.add(l);
    // Bàn 3D có thể đã dựng xong trước khi nút đăng ký nghe: đọc lại ngay.
    l();
    return () => {
      activeTable.listeners.delete(l);
    };
  }, []);
  return activeTable.current;
}

/**
 * Chế độ 3D chiếm toàn màn hình: cảnh 3D nằm dưới cùng, phủ kín cửa sổ; tiêu đề, bảng bên,
 * khung ghế, nút bấm nổi lên trên như lớp giao diện trong game (HUD).
 * `hud` là khoảng các lớp đó che ở mỗi mép (px), để camera đặt bàn vào phần còn trống.
 */
export const hud: { t: number; r: number; b: number; l: number; listeners: Set<() => void> } = { t: 0, r: 0, b: 0, l: 0, listeners: new Set() };

/** Các lớp giao diện được tính là che cảnh (để bàn không nằm dưới chúng). */
const HUD_SEL = '.app > header, .app .panel, .app .focus-bar, .hud-top, .hud-bottom';

function measureHud() {
  const W = innerWidth;
  const H = innerHeight;
  let t = 0;
  let r = 0;
  let b = 0;
  let l = 0;
  let head = 0;
  document.querySelectorAll(HUD_SEL).forEach((el) => {
    const x = el.getBoundingClientRect();
    if (x.width < 2 || x.height < 2 || x.bottom <= 0 || x.top >= H || x.right <= 0 || x.left >= W) return;
    if (el.tagName === 'HEADER') head = Math.max(head, x.bottom);
    // Bảng bên là khung đứng ở mép phải, trừ khi trải ngang cả màn hình (điện thoại: nằm dưới đáy).
    // Các lớp còn lại là thanh ngang: che mép trên hoặc dưới tuỳ chỗ nằm.
    if (el.classList.contains('panel') && x.width < W * 0.8) {
      if (x.left + x.width / 2 > W / 2) r = Math.max(r, W - x.left);
      else l = Math.max(l, x.right);
    } else if (x.top + x.height / 2 < H / 2) t = Math.max(t, x.bottom);
    else b = Math.max(b, H - x.top);
  });
  const st = document.documentElement.style;
  st.setProperty('--hud-head', `${Math.round(head)}px`);
  st.setProperty('--hud-t', `${Math.round(t)}px`);
  st.setProperty('--hud-r', `${Math.round(r)}px`);
  st.setProperty('--hud-b', `${Math.round(b)}px`);
  st.setProperty('--hud-l', `${Math.round(l)}px`);
  const n = { t: Math.round(t), r: Math.round(r), b: Math.round(b), l: Math.round(l) };
  if (n.t !== hud.t || n.r !== hud.r || n.b !== hud.b || n.l !== hud.l) {
    Object.assign(hud, n);
    for (const f of hud.listeners) f();
  }
}

/** Bật bố cục toàn màn hình khi đang xem 3D: thêm lớp cho body và đo lại các lớp HUD khi chúng đổi cỡ. */
export function useImmersive(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const body = document.body;
    body.classList.add('mode-3d');
    scrollTo(0, 0);
    let raf = 0;
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measureHud);
    };
    const ro = new ResizeObserver(schedule);
    const watch = () => {
      ro.disconnect();
      document.querySelectorAll(HUD_SEL).forEach((el) => ro.observe(el));
      schedule();
    };
    // Lớp HUD có thể xuất hiện / biến mất (thanh nút đến lượt, chế độ tập trung) nên theo dõi cây DOM.
    const mo = new MutationObserver(watch);
    mo.observe(document.querySelector('.app') ?? body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    addEventListener('resize', schedule);
    watch();
    return () => {
      body.classList.remove('mode-3d');
      ro.disconnect();
      mo.disconnect();
      removeEventListener('resize', schedule);
      cancelAnimationFrame(raf);
      Object.assign(hud, { t: 0, r: 0, b: 0, l: 0 });
    };
  }, [on]);
}

function useFullscreen(): [boolean, () => void] | null {
  const [fs, setFs] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const h = () => setFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', h);
    return () => document.removeEventListener('fullscreenchange', h);
  }, []);
  if (!document.fullscreenEnabled) return null;
  return [
    fs,
    () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen().catch(() => {});
    },
  ];
}

/** Nút chuyển 2D / 3D trên thanh đầu trang; không hiện trên điện thoại. */
export function ViewSwitch() {
  const [is3D, set3D] = use3D();
  const [able, setAble] = useState(can3D);
  useEffect(() => {
    const mq = matchMedia(DESKTOP);
    const h = () => setAble(can3D());
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, []);
  if (!able) return null;
  const go = (v: boolean) => {
    if (!v && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    set3D(v);
  };
  return (
    <div className="segment" role="group" aria-label="Kiểu bàn">
      <button type="button" aria-pressed={!is3D} onClick={() => go(false)}>
        2D
      </button>
      <button type="button" aria-pressed={is3D} onClick={() => go(true)}>
        3D
      </button>
    </div>
  );
}

/** Cột nút nổi bên phải cảnh 3D: góc nhìn, phóng to / thu nhỏ, mức đồ họa, toàn màn hình. */
export function ViewControls() {
  const [quality, setQuality] = useQuality();
  const t = useActiveTable();
  const fs = useFullscreen();
  if (!t) return null;
  const view = t.views[t.view]?.name ?? '';
  const gfx = quality === 'high' ? 'cao' : 'thấp';
  return (
    <div className="view-controls">
      <button type="button" onClick={() => t.nextView()} title={`Góc nhìn: ${view} (bấm để đổi)`} aria-label={`Góc nhìn ${view}, bấm để đổi`}>
        <Icon name="eye" />
      </button>
      <button type="button" onClick={() => t.zoomBy(0.8)} aria-label="Phóng to" title="Phóng to (hoặc lăn chuột)">
        <Icon name="plus" />
      </button>
      <button type="button" onClick={() => t.zoomBy(1.25)} aria-label="Thu nhỏ" title="Thu nhỏ">
        <Icon name="minus" />
      </button>
      <button type="button" onClick={() => t.resetView()} aria-label="Về góc nhìn ban đầu" title="Về góc nhìn ban đầu">
        <Icon name="reset" />
      </button>
      <button
        type="button"
        className={quality === 'high' ? 'on' : ''}
        onClick={() => setQuality(quality === 'high' ? 'low' : 'high')}
        title={`Đồ họa: ${gfx} (mức thấp nhẹ hơn cho máy yếu)`}
        aria-label={`Đồ họa ${gfx}, bấm để đổi`}
      >
        <Icon name="spark" />
      </button>
      {fs && (
        <button type="button" onClick={fs[1]} aria-label={fs[0] ? 'Thoát toàn màn hình' : 'Toàn màn hình'} title={fs[0] ? 'Thoát toàn màn hình (Esc)' : 'Toàn màn hình (ẩn thanh trình duyệt)'}>
          <Icon name={fs[0] ? 'shrink' : 'expand'} />
        </button>
      )}
    </div>
  );
}

/** Trình duyệt có vẽ được WebGL không (kiểm tra một lần). */
let glOk: boolean | null = null;
export function webglAvailable(): boolean {
  if (glOk !== null) return glOk;
  return (glOk = probe());
}

function probe(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

