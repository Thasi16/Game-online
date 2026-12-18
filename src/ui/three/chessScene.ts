/**
 * Cảnh 3D bàn cờ vua. Bộ quân dựng hoàn toàn bằng mã (tiện xoay và đùn khối),
 * không dùng tệp mô hình nào nên không vướng bản quyền, nhẹ cho điện thoại.
 */
import * as THREE from 'three';
import type { ChessPiece, ChessPieceType } from '../../chess/engine';
import { PieceScene } from './pieceScene';
import { woodGrain } from './tabletop';

const MARGIN = 0.6;
const BW = 8 + 2 * MARGIN;
const THICK = 0.34;
const SEG = 20; // số mặt khi tiện tròn: đủ mịn mà vẫn ít đa giác

type Profile = [number, number][];

const BASE: Profile = [
  [0, 0],
  [0.36, 0],
  [0.37, 0.035],
  [0.35, 0.07],
  [0.3, 0.09],
  [0.27, 0.12],
];

const PROFILES: Record<Exclude<ChessPieceType, 'N'>, Profile> = {
  P: [...BASE, [0.17, 0.2], [0.12, 0.32], [0.2, 0.35], [0.2, 0.38], [0.11, 0.4], [0.14, 0.44], [0.155, 0.5], [0.14, 0.56], [0.09, 0.6], [0, 0.615]],
  R: [...BASE, [0.24, 0.16], [0.21, 0.24], [0.2, 0.5], [0.26, 0.56], [0.27, 0.66], [0.2, 0.66], [0.2, 0.62], [0, 0.62]],
  B: [...BASE, [0.18, 0.2], [0.12, 0.42], [0.2, 0.46], [0.2, 0.49], [0.12, 0.51], [0.16, 0.58], [0.165, 0.66], [0.13, 0.75], [0.06, 0.81], [0.06, 0.83], [0.05, 0.86], [0.06, 0.89], [0.04, 0.92], [0, 0.925]],
  Q: [...BASE, [0.2, 0.2], [0.13, 0.5], [0.22, 0.55], [0.22, 0.58], [0.13, 0.6], [0.15, 0.68], [0.23, 0.82], [0.2, 0.85], [0.12, 0.87], [0.07, 0.9], [0.07, 0.95], [0, 0.97]],
  K: [...BASE, [0.21, 0.2], [0.14, 0.55], [0.23, 0.6], [0.23, 0.63], [0.14, 0.65], [0.16, 0.74], [0.22, 0.88], [0.17, 0.92], [0.08, 0.94], [0, 0.95]],
};

/** Đầu ngựa nhìn ngang (tiến về +x, lên +y), sẽ được đùn thành khối. */
const KNIGHT_HEAD: [number, number][] = [
  [-0.2, 0.1], [0.2, 0.1], [0.2, 0.24], [0.08, 0.38], [0.14, 0.42], [0.28, 0.46], [0.3, 0.55],
  [0.22, 0.62], [0.12, 0.7], [0.04, 0.8], [-0.04, 0.82], [-0.08, 0.76], [-0.16, 0.7], [-0.22, 0.52], [-0.24, 0.3],
];

/** Dựng cảnh cờ vua 3D trong `container`. Hàng 0 là hàng 8 (phía Đen, xa người cầm Trắng). */
export function createChessScene(container: HTMLElement): PieceScene<ChessPiece> {
  const geos = new Map<ChessPieceType, THREE.BufferGeometry[]>();
  let mats: Record<'w' | 'b', THREE.MeshStandardMaterial> | null = null;

  const geometry = (type: ChessPieceType, t: { track: <T extends { dispose(): void }>(x: T) => T }) => {
    let g = geos.get(type);
    if (g) return g;
    const lathe = (pr: Profile) => t.track(new THREE.LatheGeometry(pr.map(([x, y]) => new THREE.Vector2(x, y)), SEG));
    if (type === 'N') {
      const base = lathe([...BASE, [0.24, 0.16], [0, 0.16]]);
      const shape = new THREE.Shape(KNIGHT_HEAD.map(([x, y]) => new THREE.Vector2(x, y)));
      const head = t.track(
        new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 2, curveSegments: 4 }),
      );
      head.translate(0, 0, -0.07);
      head.rotateY(Math.PI / 2); // mặt ngựa hướng về −z (phía đối thủ của Trắng)
      g = [base, head];
    } else if (type === 'R') {
      const body = lathe(PROFILES.R);
      const merlon = t.track(new THREE.BoxGeometry(0.1, 0.08, 0.1));
      g = [body, merlon];
    } else if (type === 'K') {
      const body = lathe(PROFILES.K);
      const cross = t.track(new THREE.BoxGeometry(0.06, 0.2, 0.06).translate(0, 1.04, 0));
      const bar = t.track(new THREE.BoxGeometry(0.16, 0.05, 0.06).translate(0, 1.06, 0));
      g = [body, cross, bar];
    } else if (type === 'Q') {
      const body = lathe(PROFILES.Q);
      const ball = t.track(new THREE.SphereGeometry(0.055, 10, 8).translate(0, 1.0, 0));
      g = [body, ball];
    } else g = [lathe(PROFILES[type])];
    geos.set(type, g);
    return g;
  };

  return new PieceScene<ChessPiece>(container, {
    cols: 8,
    rows: 8,
    boardWidth: BW,
    boardDepth: BW,
    polar: 0.7,
    fitHeight: 1.35,
    top: THICK,
    ringRadius: 0.42,
    ringOnTop: 0,
    squareSize: 1,
    lift: 0.35,
    buildBoard(t) {
      const tex = t.track(new THREE.CanvasTexture(boardCanvas()));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = t.renderer.capabilities.getMaxAnisotropy();
      const top = t.track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
      const edge = t.track(new THREE.MeshStandardMaterial({ color: 0x5e3b22, roughness: 0.55 }));
      const board = new THREE.Mesh(t.track(new THREE.BoxGeometry(BW, THICK, BW)), [edge, edge, top, edge, edge, edge]);
      board.position.y = THICK / 2;
      board.receiveShadow = true;
      board.castShadow = true;
      t.scene.add(board);
    },
    makePiece(p, t) {
      mats ??= {
        w: t.track(new THREE.MeshStandardMaterial({ color: 0xf1e6cf, roughness: 0.38 })),
        b: t.track(new THREE.MeshStandardMaterial({ color: 0x2b2520, roughness: 0.32, metalness: 0.05 })),
      };
      const group = new THREE.Group();
      const g = geometry(p.type, t);
      const add = (geo: THREE.BufferGeometry, x = 0, y = 0, z = 0) => {
        const m = new THREE.Mesh(geo, mats![p.color]);
        m.position.set(x, y, z);
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
      };
      add(g[0]);
      if (p.type === 'R') {
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2 + Math.PI / 4;
          add(g[1], Math.cos(a) * 0.21, 0.7, Math.sin(a) * 0.21);
        }
      } else for (let i = 1; i < g.length; i++) add(g[i]);
      group.scale.setScalar(1.18);
      return group;
    },
    // Mã quay nghiêng (Trắng nhìn sang trái, Đen sang phải) để thấy rõ đầu ngựa; quân khác tròn xoay.
    facing: (p) => (p.type !== 'N' ? 0 : p.color === 'w' ? Math.PI / 2 : -Math.PI / 2),
  });
}

function boardCanvas(): HTMLCanvasElement {
  const PX = 128;
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(BW * PX);
  const g = c.getContext('2d')!;
  // Viền gỗ sẫm
  g.fillStyle = '#6b4428';
  g.fillRect(0, 0, c.width, c.height);
  woodGrain(g, c.width, c.height, ['#5a381f', '#7a4e2e', '#4e301b'], 0.45, 5);
  const o = MARGIN * PX;
  for (let r = 0; r < 8; r++)
    for (let col = 0; col < 8; col++) {
      g.fillStyle = (r + col) % 2 === 0 ? '#ecd5ae' : '#a0683f';
      g.fillRect(o + col * PX, o + r * PX, PX, PX);
    }
  // Vân gỗ nhẹ phủ lên các ô
  g.save();
  g.beginPath();
  g.rect(o, o, 8 * PX, 8 * PX);
  g.clip();
  woodGrain(g, c.width, c.height, ['#8a5a35', '#c99a6a', '#ffffff'], 0.12, 9);
  g.restore();
  g.strokeStyle = '#3d2614';
  g.lineWidth = 4;
  g.strokeRect(o - 2, o - 2, 8 * PX + 4, 8 * PX + 4);

  // Toạ độ a–h, 1–8, quay về phía Trắng (phía dưới) và phía Đen (phía trên).
  g.fillStyle = '#f0dcb8';
  g.font = `600 ${PX * 0.24}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const mid = (MARGIN * PX) / 2;
  for (let i = 0; i < 8; i++) {
    const file = 'abcdefgh'[i];
    const rank = String(8 - i);
    g.fillText(file, o + (i + 0.5) * PX, c.height - mid);
    g.fillText(rank, mid, o + (i + 0.5) * PX);
    for (const [x, y, s] of [
      [o + (i + 0.5) * PX, mid, file],
      [c.width - mid, o + (i + 0.5) * PX, rank],
    ] as const) {
      g.save();
      g.translate(x, y);
      g.rotate(Math.PI);
      g.fillText(s, 0, 0);
      g.restore();
    }
  }
  return c;
}
