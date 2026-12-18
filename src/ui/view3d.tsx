import { useEffect, useState } from 'react';

const KEY = 'giao-dien:3d';
const EVENT = 'giao-dien-3d';

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === '1' && webglAvailable();
  } catch {
    return false;
  }
}

/** Đang xem 3D hay 2D; đổi ở một bàn thì mọi bàn trên trang đổi theo. */
export function use3D(): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(read);
  useEffect(() => {
    const h = () => setOn(read());
    addEventListener(EVENT, h);
    return () => removeEventListener(EVENT, h);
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
    return () => {
      activeTable.listeners.delete(l);
    };
  }, []);
  return activeTable.current;
}

/** Nút chuyển 2D/3D; ở chế độ 3D thêm nút góc nhìn, phóng to/thu nhỏ, mức đồ họa. */
export function ViewToggle({ is3D, onChange }: { is3D: boolean; onChange: (v: boolean) => void }) {
  const [quality, setQuality] = useQuality();
  const t = useActiveTable();
  if (!is3D && !webglAvailable()) return null;
  return (
    <div className={`view-controls${is3D ? ' on' : ''}`}>
      <button
        type="button"
        className="view-toggle"
        onClick={() => onChange(!is3D)}
        title={is3D ? 'Chuyển về bàn 2D' : 'Xem bàn 3D'}
        aria-label={is3D ? 'Chuyển về bàn 2D' : 'Chuyển sang bàn 3D'}
      >
        {is3D ? '2D' : '3D'}
      </button>
      {is3D && t && (
        <>
          <button type="button" onClick={() => t.nextView()} title="Đổi góc nhìn chọn sẵn">
            👁 <span className="vc-label">{t.views[t.view]?.name ?? 'Góc nhìn'}</span>
          </button>
          <button type="button" onClick={() => t.zoomBy(0.8)} aria-label="Phóng to" title="Phóng to (hoặc lăn chuột, chụm hai ngón)">
            ＋
          </button>
          <button type="button" onClick={() => t.zoomBy(1.25)} aria-label="Thu nhỏ" title="Thu nhỏ">
            －
          </button>
          <button type="button" onClick={() => t.resetView()} aria-label="Về góc nhìn ban đầu" title="Về góc nhìn ban đầu">
            ⟲
          </button>
          <button
            type="button"
            onClick={() => setQuality(quality === 'high' ? 'low' : 'high')}
            title="Mức thấp nhẹ hơn cho máy yếu"
          >
            ⚙ <span className="vc-label">Đồ họa: </span>{quality === 'high' ? 'Cao' : 'Thấp'}
          </button>
        </>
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

