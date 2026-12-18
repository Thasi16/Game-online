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

export function ViewToggle({ is3D, onChange }: { is3D: boolean; onChange: (v: boolean) => void }) {
  if (!is3D && !webglAvailable()) return null;
  return (
    <button
      type="button"
      className="view-toggle"
      onClick={() => onChange(!is3D)}
      title={is3D ? 'Chuyển về bàn 2D' : 'Xem bàn 3D (kéo ngang để xoay, bấm đúp để về góc cũ)'}
    >
      {is3D ? '2D' : '3D'}
    </button>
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

