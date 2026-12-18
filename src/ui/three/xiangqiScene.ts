/**
 * Cảnh 3D bàn cờ tướng: bàn gỗ có kẻ ô, quân là khối trụ dẹt mặt trên in chữ Hán.
 * Chỉ lo phần vẽ; luật và dữ liệu ván vẫn do lớp React/engine quyết định.
 */
import * as THREE from 'three';
import { COLS, Move, Piece, ROWS, Side, Square } from '../../engine';
import type { Placed } from '../boardCommon';
import { pieceLabel } from '../pieces';
import { Tabletop, easeInOut, woodGrain } from './tabletop';

const MARGIN = 0.85;
const BW = COLS - 1 + 2 * MARGIN; // 9.7
const BD = ROWS - 1 + 2 * MARGIN; // 10.7
const THICK = 0.38;
const TOP = THICK;
const PR = 0.42; // bán kính quân
const PH = 0.22; // độ dày quân
const REST_Y = TOP + PH / 2;
const LIFT = 0.42;
const MOVE_MS = 420;

const sqX = (c: number) => c - (COLS - 1) / 2;
const sqZ = (r: number) => r - (ROWS - 1) / 2;

export interface XiangqiView {
  placed: Placed<Piece>[];
  flipped: boolean;
  selected: Square | null;
  targets: Square[];
  lastMove: Move | null;
  checkKing: Square | null;
  interactive: boolean;
  canDrag?: (sq: Square) => boolean;
  board: (Piece | null)[][];
}

interface PieceObj {
  mesh: THREE.Mesh;
  r: number;
  c: number;
  /** Đang bay từ (x,z) cũ tới ô mới. */
  flight: { fx: number; fz: number; tx: number; tz: number; t0: number; fy: number } | null;
  lift: number; // độ nhấc hiện tại
}

export class XiangqiScene {
  readonly table: Tabletop;
  private pieces = new Map<number, PieceObj>();
  private pieceGeo: THREE.CylinderGeometry;
  private sideMat: Record<Side, THREE.MeshStandardMaterial>;
  private bottomMat: THREE.MeshStandardMaterial;
  private topMats = new Map<string, THREE.MeshStandardMaterial>();
  private marks = new THREE.Group();
  private markRes: {
    dotGeo: THREE.CircleGeometry;
    ringGeo: THREE.RingGeometry;
    squareGeo: THREE.PlaneGeometry;
    dot: THREE.MeshBasicMaterial;
    ring: THREE.MeshBasicMaterial;
    from: THREE.MeshBasicMaterial;
    to: THREE.MeshBasicMaterial;
    check: THREE.MeshBasicMaterial;
  };
  private view: XiangqiView | null = null;
  private selectedId: number | null = null;
  private boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP);

  /** Bấm vào một ô (đã đổi từ tia sang toạ độ ô). */
  onSquare: ((sq: Square) => void) | null = null;

  constructor(container: HTMLElement) {
    const t = (this.table = new Tabletop(container, { fitWidth: BW, fitDepth: BD, polar: 0.56 }));
    t.target.set(0, 0, 0.35);

    // Bàn cờ: khối gỗ, mặt trên là canvas kẻ ô.
    const boardTex = t.track(new THREE.CanvasTexture(boardCanvas()));
    boardTex.colorSpace = THREE.SRGBColorSpace;
    boardTex.anisotropy = t.renderer.capabilities.getMaxAnisotropy();
    const sideTex = t.track(new THREE.CanvasTexture(edgeCanvas()));
    sideTex.colorSpace = THREE.SRGBColorSpace;
    const top = t.track(new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.55 }));
    const edge = t.track(new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.6 }));
    const boardGeo = t.track(new THREE.BoxGeometry(BW, THICK, BD));
    const board = new THREE.Mesh(boardGeo, [edge, edge, top, edge, edge, edge]);
    board.position.y = THICK / 2;
    board.receiveShadow = true;
    board.castShadow = true;
    t.scene.add(board);

    // Quân cờ: trụ dẹt 28 cạnh, hơi thon ở đáy.
    this.pieceGeo = t.track(new THREE.CylinderGeometry(PR, PR * 0.97, PH, 28, 1));
    this.sideMat = {
      r: t.track(new THREE.MeshStandardMaterial({ color: 0xe9d3a6, roughness: 0.45 })),
      b: t.track(new THREE.MeshStandardMaterial({ color: 0xe2cc9c, roughness: 0.45 })),
    };
    this.bottomMat = t.track(new THREE.MeshStandardMaterial({ color: 0xc9ab78, roughness: 0.7 }));

    const basic = (color: number, opacity: number) =>
      t.track(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    this.markRes = {
      dotGeo: t.track(new THREE.CircleGeometry(0.14, 20)),
      ringGeo: t.track(new THREE.RingGeometry(PR - 0.03, PR + 0.07, 32)),
      squareGeo: t.track(new THREE.PlaneGeometry(0.98, 0.98)),
      dot: basic(0x2e7d5b, 0.85),
      ring: basic(0x2e7d5b, 0.9),
      from: basic(0xf2b84b, 0.4),
      to: basic(0xf2b84b, 0.62),
      check: basic(0xe0352b, 0.9),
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
      if (v.canDrag?.(sq) || v.targets.some((x) => x.r === sq.r && x.c === sq.c)) return 'pointer';
      return '';
    };
  }

  private topMaterial(p: Piece): THREE.MeshStandardMaterial {
    const key = p.side + p.type;
    let m = this.topMats.get(key);
    if (!m) {
      const tex = this.table.track(new THREE.CanvasTexture(pieceFaceCanvas(pieceLabel(p), p.side)));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      // Mặt trên của trụ: xoay vân để chữ đứng thẳng khi nhìn từ phía +z.
      tex.center.set(0.5, 0.5);
      tex.rotation = Math.PI / 2;
      m = this.table.track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 }));
      this.topMats.set(key, m);
    }
    return m;
  }

  /** Tia bấm -> ô cờ: ưu tiên trúng quân, không thì lấy điểm trên mặt bàn. */
  private pick(ray: THREE.Raycaster): Square | null {
    const meshes = [...this.pieces.values()].map((p) => p.mesh);
    const hit = ray.intersectObjects(meshes, false)[0];
    if (hit) {
      const p = [...this.pieces.values()].find((x) => x.mesh === hit.object);
      if (p) return { r: p.r, c: p.c };
    }
    const pt = ray.ray.intersectPlane(this.boardPlane, new THREE.Vector3());
    if (!pt) return null;
    const c = Math.round(pt.x + (COLS - 1) / 2);
    const r = Math.round(pt.z + (ROWS - 1) / 2);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return null;
    return { r, c };
  }

  update(v: XiangqiView) {
    const t = this.table;
    this.view = v;
    t.setFlipped(v.flipped);
    const now = performance.now();
    const seen = new Set<number>();

    for (const pl of v.placed) {
      seen.add(pl.id);
      let o = this.pieces.get(pl.id);
      if (!o) {
        const mesh = new THREE.Mesh(this.pieceGeo, [this.sideMat[pl.piece.side], this.topMaterial(pl.piece), this.bottomMat]);
        mesh.castShadow = true;
        mesh.position.set(sqX(pl.c), REST_Y, sqZ(pl.r));
        // Quân đen quay chữ về phía người cầm Đen; khi lật bàn thì mọi chữ xoay theo người xem.
        mesh.rotation.y = v.flipped ? Math.PI : 0;
        t.scene.add(mesh);
        o = { mesh, r: pl.r, c: pl.c, flight: null, lift: 0 };
        this.pieces.set(pl.id, o);
      } else if (o.r !== pl.r || o.c !== pl.c) {
        o.flight = { fx: o.mesh.position.x, fz: o.mesh.position.z, fy: o.mesh.position.y, tx: sqX(pl.c), tz: sqZ(pl.r), t0: now };
        o.r = pl.r;
        o.c = pl.c;
      }
      o.mesh.rotation.y = v.flipped ? Math.PI : 0;
    }

    // Quân bị ăn: chìm xuống rồi biến mất, đợi quân ăn bay tới gần.
    for (const [id, o] of this.pieces) {
      if (seen.has(id)) continue;
      this.pieces.delete(id);
      const mesh = o.mesh;
      const t0 = now + MOVE_MS * 0.55;
      t.animate((n) => {
        const k = Math.min(1, Math.max(0, (n - t0) / 220));
        mesh.scale.setScalar(1 - k * 0.9);
        mesh.position.y = REST_Y - k * 0.1;
        if (k >= 1) {
          t.scene.remove(mesh);
          return false;
        }
        return true;
      });
    }

    const sel = v.selected;
    const selPl = sel ? v.placed.find((p) => p.r === sel.r && p.c === sel.c) : undefined;
    this.selectedId = selPl ? selPl.id : null;

    this.drawMarks(v);
    t.animate(this.step);
    t.invalidate();
  }

  /** Một bước chuyển động cho mọi quân (bay, nhấc, hạ). Trả về true khi còn đang động. */
  private step = (now: number): boolean => {
    let busy = false;
    for (const [id, o] of this.pieces) {
      const wantLift = id === this.selectedId ? LIFT : 0;
      if (Math.abs(o.lift - wantLift) > 0.002) {
        o.lift += (wantLift - o.lift) * 0.28;
        busy = true;
      } else o.lift = wantLift;
      const m = o.mesh;
      if (o.flight) {
        const f = o.flight;
        const k = Math.min(1, (now - f.t0) / MOVE_MS);
        const e = easeInOut(k);
        m.position.x = f.fx + (f.tx - f.fx) * e;
        m.position.z = f.fz + (f.tz - f.fz) * e;
        // Nhấc lên theo đường vòng rồi hạ xuống ô đích.
        const arc = Math.sin(Math.PI * k) * 0.75;
        const base = f.fy + (REST_Y - f.fy) * e;
        m.position.y = Math.max(base + arc, REST_Y);
        if (k >= 1) {
          o.flight = null;
          m.position.y = REST_Y + o.lift;
        }
        busy = true;
      } else {
        m.position.y = REST_Y + o.lift;
      }
    }
    return busy;
  };

  private drawMarks(v: XiangqiView) {
    const g = this.marks;
    g.clear();
    const R = this.markRes;
    const flat = (geo: THREE.BufferGeometry, mat: THREE.Material, sq: Square, y: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(sqX(sq.c), y, sqZ(sq.r));
      m.renderOrder = 1;
      g.add(m);
    };
    if (v.lastMove) {
      flat(R.squareGeo, R.from, v.lastMove.from, TOP + 0.003);
      flat(R.squareGeo, R.to, v.lastMove.to, TOP + 0.003);
    }
    if (v.checkKing) flat(R.ringGeo, R.check, v.checkKing, TOP + PH + 0.006);
    for (const s of v.targets) {
      if (v.board[s.r][s.c]) flat(R.ringGeo, R.ring, s, TOP + PH + 0.006);
      else flat(R.dotGeo, R.dot, s, TOP + 0.006);
    }
  }

  dispose() {
    this.table.dispose();
  }
}

/* ---------- Vẽ hình bằng canvas (không cần tải ảnh) ---------- */

const PX = 100; // điểm ảnh cho mỗi ô

function boardCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(BW * PX);
  c.height = Math.round(BD * PX);
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, c.width, c.height);
  grad.addColorStop(0, '#e8c58a');
  grad.addColorStop(1, '#ddb478');
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  woodGrain(g, c.width, c.height, ['#c99a5e', '#d8ae72', '#b98a52', '#e6c28a'], 0.35, 7);

  const ox = MARGIN * PX;
  const oy = MARGIN * PX;
  const X = (col: number) => ox + col * PX;
  const Y = (row: number) => oy + row * PX;
  const line = '#5b3a1e';
  g.strokeStyle = line;
  g.lineCap = 'round';

  // Khung ngoài
  g.lineWidth = 6;
  g.strokeRect(X(0) - 12, Y(0) - 12, (COLS - 1) * PX + 24, (ROWS - 1) * PX + 24);
  g.lineWidth = 3;
  g.beginPath();
  for (let r = 0; r < ROWS; r++) {
    g.moveTo(X(0), Y(r));
    g.lineTo(X(COLS - 1), Y(r));
  }
  for (let col = 0; col < COLS; col++) {
    if (col === 0 || col === COLS - 1) {
      g.moveTo(X(col), Y(0));
      g.lineTo(X(col), Y(ROWS - 1));
    } else {
      g.moveTo(X(col), Y(0));
      g.lineTo(X(col), Y(4));
      g.moveTo(X(col), Y(5));
      g.lineTo(X(col), Y(ROWS - 1));
    }
  }
  for (const top of [0, 7]) {
    g.moveTo(X(3), Y(top));
    g.lineTo(X(5), Y(top + 2));
    g.moveTo(X(5), Y(top));
    g.lineTo(X(3), Y(top + 2));
  }
  g.stroke();

  // Dấu góc ở vị trí pháo và tốt
  const marks: [number, number][] = [
    [2, 1], [2, 7], [7, 1], [7, 7],
    [3, 0], [3, 2], [3, 4], [3, 6], [3, 8],
    [6, 0], [6, 2], [6, 4], [6, 6], [6, 8],
  ];
  g.lineWidth = 2.5;
  for (const [r, col] of marks) {
    for (const sx of [-1, 1]) {
      if ((col === 0 && sx < 0) || (col === COLS - 1 && sx > 0)) continue;
      for (const sy of [-1, 1]) {
        const x0 = X(col) + sx * 8;
        const y0 = Y(r) + sy * 8;
        g.beginPath();
        g.moveTo(x0 + sx * 16, y0);
        g.lineTo(x0, y0);
        g.lineTo(x0, y0 + sy * 16);
        g.stroke();
      }
    }
  }

  // Sông: 楚河 quay về phía Đỏ (dưới), 漢界 cũng vậy; đọc đúng chiều khi ngồi bên Đỏ.
  g.fillStyle = 'rgba(91,58,30,.82)';
  g.font = `600 ${PX * 0.55}px 'Noto Serif CJK SC','Songti SC','SimSun','WenQuanYi Zen Hei',serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('楚 河', X(2), Y(4.5));
  g.fillText('漢 界', X(6), Y(4.5));

  // Số cột: mỗi bên đếm từ tay phải của mình, chữ quay về phía người ngồi bên đó.
  g.font = `600 ${PX * 0.26}px system-ui, sans-serif`;
  for (let col = 0; col < COLS; col++) {
    g.fillText(String(COLS - col), X(col), Y(ROWS - 1) + MARGIN * PX * 0.62);
    g.save();
    g.translate(X(col), Y(0) - MARGIN * PX * 0.62);
    g.rotate(Math.PI);
    g.fillText(String(col + 1), 0, 0);
    g.restore();
  }
  return c;
}

function edgeCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#a8743f';
  g.fillRect(0, 0, 256, 64);
  woodGrain(g, 256, 64, ['#8d5d2f', '#b9824a', '#7d5129'], 0.5, 3);
  return c;
}

function pieceFaceCanvas(label: string, side: Side): HTMLCanvasElement {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const ink = side === 'r' ? '#b3261e' : '#1f1f1f';
  const rg = g.createRadialGradient(S * 0.42, S * 0.38, S * 0.05, S / 2, S / 2, S / 2);
  rg.addColorStop(0, '#fbf1db');
  rg.addColorStop(1, '#ead2a2');
  g.fillStyle = rg;
  g.fillRect(0, 0, S, S);
  g.strokeStyle = ink;
  g.lineWidth = S * 0.035;
  g.beginPath();
  g.arc(S / 2, S / 2, S * 0.4, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = ink;
  g.font = `700 ${S * 0.5}px 'Noto Serif CJK SC','Songti SC','SimSun','WenQuanYi Zen Hei',serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, S / 2, S / 2 + S * 0.02);
  return c;
}
