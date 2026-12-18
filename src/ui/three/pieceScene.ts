/**
 * Phần chung cho bàn cờ 3D có quân đứng trên lưới (cờ tướng, cờ vua):
 * theo dõi quân theo id, nhấc quân đang chọn, bay theo đường vòng khi đi,
 * quân bị ăn chìm xuống, vẽ dấu nước đi / ô đích / chiếu, và bấm chọn bằng tia.
 */
import * as THREE from 'three';
import type { Placed } from '../boardCommon';
import { Tabletop, easeInOut } from './tabletop';

export interface Cell {
  r: number;
  c: number;
}

export interface PieceView<P> {
  placed: Placed<P>[];
  board: (P | null)[][];
  flipped: boolean;
  selected: Cell | null;
  targets: Cell[];
  lastMove: { from: Cell; to: Cell } | null;
  checkKing: Cell | null;
  interactive: boolean;
  canDrag?: (sq: Cell) => boolean;
}

export interface PieceSceneConfig<P> {
  cols: number;
  rows: number;
  /** Kích thước cả bàn (gồm viền) để camera nhìn trọn. */
  boardWidth: number;
  boardDepth: number;
  polar: number;
  /** Độ cao quân cao nhất tính từ mặt bàn (để camera không cắt mất). */
  fitHeight?: number;
  /** Độ cao mặt bàn cờ. */
  top: number;
  /** Bán kính vòng đánh dấu (ô đích có quân, vua bị chiếu). */
  ringRadius: number;
  /** Vòng đánh dấu nằm trên mặt quân (cờ tướng) hay dưới chân quân (cờ vua). */
  ringOnTop: number;
  /** Dấu ô vừa đi: vuông cả ô hay nhỏ hơn. */
  squareSize: number;
  lift: number;
  /** Dựng bàn cờ (và mọi thứ cố định) vào cảnh. */
  buildBoard(t: Tabletop): void;
  /** Tạo hình một quân; gốc toạ độ ở đáy quân. */
  makePiece(p: P, t: Tabletop): THREE.Object3D;
  /** Hướng quân theo phía người xem (ví dụ chữ cờ tướng quay về người xem). */
  facing(p: P, flipped: boolean): number;
}

interface PieceObj<P> {
  obj: THREE.Object3D;
  piece: P;
  r: number;
  c: number;
  flight: { fx: number; fz: number; tx: number; tz: number; t0: number; fy: number } | null;
  lift: number;
}

const MOVE_MS = 420;

export class PieceScene<P> {
  readonly table: Tabletop;
  private pieces = new Map<number, PieceObj<P>>();
  private marks = new THREE.Group();
  private res: {
    dot: THREE.CircleGeometry;
    ring: THREE.RingGeometry;
    square: THREE.PlaneGeometry;
    dotMat: THREE.MeshBasicMaterial;
    ringMat: THREE.MeshBasicMaterial;
    fromMat: THREE.MeshBasicMaterial;
    toMat: THREE.MeshBasicMaterial;
    checkMat: THREE.MeshBasicMaterial;
  };
  private view: PieceView<P> | null = null;
  private selectedId: number | null = null;
  private plane: THREE.Plane;

  onSquare: ((sq: Cell) => void) | null = null;

  constructor(
    container: HTMLElement,
    private cfg: PieceSceneConfig<P>,
  ) {
    const t = (this.table = new Tabletop(container, { fitWidth: cfg.boardWidth, fitDepth: cfg.boardDepth, fitHeight: cfg.top + (cfg.fitHeight ?? 0.5), polar: cfg.polar }));
    t.target.set(0, 0, 0.35);
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -cfg.top);
    cfg.buildBoard(t);

    const basic = (color: number, opacity: number) =>
      t.track(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    this.res = {
      dot: t.track(new THREE.CircleGeometry(0.14, 20)),
      ring: t.track(new THREE.RingGeometry(cfg.ringRadius - 0.05, cfg.ringRadius + 0.05, 36)),
      square: t.track(new THREE.PlaneGeometry(cfg.squareSize, cfg.squareSize)),
      dotMat: basic(0x2e7d5b, 0.85),
      ringMat: basic(0x2e7d5b, 0.9),
      fromMat: basic(0xf2b84b, 0.4),
      toMat: basic(0xf2b84b, 0.62),
      checkMat: basic(0xe0352b, 0.9),
    };
    t.scene.add(this.marks);

    t.onTap = (ray) => {
      const sq = this.pick(ray);
      if (sq && this.view?.interactive) this.onSquare?.(sq);
    };
    t.onHover = (ray) => {
      const v = this.view;
      if (!v?.interactive) return '';
      const sq = this.pick(ray);
      if (!sq) return '';
      return v.canDrag?.(sq) || v.targets.some((x) => x.r === sq.r && x.c === sq.c) ? 'pointer' : '';
    };
  }

  private x = (c: number) => c - (this.cfg.cols - 1) / 2;
  private z = (r: number) => r - (this.cfg.rows - 1) / 2;

  private pick(ray: THREE.Raycaster): Cell | null {
    const roots = [...this.pieces.values()];
    const hit = ray.intersectObjects(
      roots.map((p) => p.obj),
      true,
    )[0];
    if (hit) {
      let o: THREE.Object3D | null = hit.object;
      while (o) {
        const found = roots.find((p) => p.obj === o);
        if (found) return { r: found.r, c: found.c };
        o = o.parent;
      }
    }
    const pt = ray.ray.intersectPlane(this.plane, new THREE.Vector3());
    if (!pt) return null;
    const c = Math.round(pt.x + (this.cfg.cols - 1) / 2);
    const r = Math.round(pt.z + (this.cfg.rows - 1) / 2);
    if (c < 0 || c >= this.cfg.cols || r < 0 || r >= this.cfg.rows) return null;
    return { r, c };
  }

  update(v: PieceView<P>) {
    const t = this.table;
    const cfg = this.cfg;
    this.view = v;
    t.setFlipped(v.flipped);
    const now = performance.now();
    const seen = new Set<number>();

    for (const pl of v.placed) {
      seen.add(pl.id);
      let o = this.pieces.get(pl.id);
      if (!o) {
        const obj = cfg.makePiece(pl.piece, t);
        obj.position.set(this.x(pl.c), cfg.top, this.z(pl.r));
        t.scene.add(obj);
        o = { obj, piece: pl.piece, r: pl.r, c: pl.c, flight: null, lift: 0 };
        this.pieces.set(pl.id, o);
      } else if (o.r !== pl.r || o.c !== pl.c) {
        const p = o.obj.position;
        o.flight = { fx: p.x, fz: p.z, fy: p.y, tx: this.x(pl.c), tz: this.z(pl.r), t0: now };
        o.r = pl.r;
        o.c = pl.c;
      }
      o.obj.rotation.y = cfg.facing(pl.piece, v.flipped);
    }

    for (const [id, o] of this.pieces) {
      if (seen.has(id)) continue;
      this.pieces.delete(id);
      const obj = o.obj;
      const t0 = now + MOVE_MS * 0.55;
      t.animate((n) => {
        const k = Math.min(1, Math.max(0, (n - t0) / 220));
        obj.scale.setScalar(1 - k * 0.9);
        obj.position.y = cfg.top - k * 0.1;
        if (k >= 1) {
          t.scene.remove(obj);
          return false;
        }
        return true;
      });
    }

    const sel = v.selected;
    this.selectedId = sel ? (v.placed.find((p) => p.r === sel.r && p.c === sel.c)?.id ?? null) : null;
    this.drawMarks(v);
    t.animate(this.step);
    t.invalidate();
  }

  private step = (now: number): boolean => {
    const top = this.cfg.top;
    let busy = false;
    for (const [id, o] of this.pieces) {
      const want = id === this.selectedId ? this.cfg.lift : 0;
      if (Math.abs(o.lift - want) > 0.002) {
        o.lift += (want - o.lift) * 0.28;
        busy = true;
      } else o.lift = want;
      const p = o.obj.position;
      if (o.flight) {
        const f = o.flight;
        const k = Math.min(1, (now - f.t0) / MOVE_MS);
        const e = easeInOut(k);
        p.x = f.fx + (f.tx - f.fx) * e;
        p.z = f.fz + (f.tz - f.fz) * e;
        p.y = Math.max(f.fy + (top - f.fy) * e + Math.sin(Math.PI * k) * 0.75, top);
        if (k >= 1) {
          o.flight = null;
          p.y = top + o.lift;
        }
        busy = true;
      } else p.y = top + o.lift;
    }
    return busy;
  };

  private drawMarks(v: PieceView<P>) {
    const g = this.marks;
    g.clear();
    const R = this.res;
    const top = this.cfg.top;
    const flat = (geo: THREE.BufferGeometry, mat: THREE.Material, sq: Cell, y: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(this.x(sq.c), y, this.z(sq.r));
      m.renderOrder = 1;
      g.add(m);
    };
    if (v.lastMove) {
      flat(R.square, R.fromMat, v.lastMove.from, top + 0.003);
      flat(R.square, R.toMat, v.lastMove.to, top + 0.003);
    }
    const ringY = top + this.cfg.ringOnTop + 0.006;
    if (v.checkKing) flat(R.ring, R.checkMat, v.checkKing, ringY);
    for (const s of v.targets) {
      if (v.board[s.r][s.c]) flat(R.ring, R.ringMat, s, ringY);
      else flat(R.dot, R.dotMat, s, top + 0.006);
    }
  }

  dispose() {
    this.table.dispose();
  }
}
