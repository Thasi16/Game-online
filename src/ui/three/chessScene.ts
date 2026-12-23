/**
 * Cảnh 3D bàn cờ vua.
 * Mức đồ họa cao: bàn và bộ quân là mô hình "Chess Set" của Poly Haven (CC0, tác giả Riley Queen),
 * đã nén lại thành public/3d/chess_set.glb. Mức thấp (hoặc khi chưa tải xong): bộ quân dựng bằng mã.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { ChessPiece, ChessPieceType } from '../../chess/engine';
import { PieceScene } from './pieceScene';
import { Quality, asset, woodGrain } from './tabletop';

const MARGIN = 0.6;
const BW = 8 + 2 * MARGIN;
const THICK = 0.3;
/** Mô hình Poly Haven: mỗi ô rộng 0.0578881 m; phóng lên để một ô = 1 đơn vị cảnh. */
const GLB_SCALE = 1 / 0.05788809;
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
export function createChessScene(container: HTMLElement, quality: Quality): PieceScene<ChessPiece> {
  const high = quality === 'high';
  /** Mẫu quân từ mô hình (khoá 'wK', 'bQ'...), có khi đã tải xong. */
  let models: Map<string, THREE.Object3D> | null = null;
  let procBoard: THREE.Mesh | null = null;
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
    polar: 0.52,
    fitHeight: high ? 1.7 : 1.35,
    top: THICK,
    ringRadius: 0.44,
    ringOnTop: 0,
    squareSize: 1,
    lift: 0.35,
    dotRadius: 0.2,
    async prepare(t) {
      if (!high) return;
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(asset('chess_set.glb')).catch(() => null);
      if (!gltf) return;
      const map = new Map<string, THREE.Object3D>();
      gltf.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = o.name !== 'board';
          m.receiveShadow = true;
          t.track(m.geometry);
          for (const mat of [m.material].flat()) t.track(mat);
        }
      });
      for (const o of [...gltf.scene.children]) map.set(o.name, o);
      const board = map.get('board');
      if (board) {
        // Bàn đá cẩm thạch của mô hình thay cho bàn vẽ tay; mặt bàn nằm đúng độ cao THICK.
        // Bọc trong nhóm: nút của mô hình đã mang sẵn phép biến đổi giải nén (quantize), không được ghi đè.
        const holder = new THREE.Group();
        holder.add(board);
        holder.scale.setScalar(GLB_SCALE);
        holder.rotation.y = Math.PI;
        holder.position.y = THICK - 0.017392 * GLB_SCALE;
        t.scene.add(holder);
        if (procBoard) procBoard.visible = false;
        // Mô hình không có toạ độ: phủ một lớp chữ a–h, 1–8 lên khung đá.
        const c = document.createElement('canvas');
        c.width = c.height = Math.round(BW * PX);
        drawCoords(c.getContext('2d')!, c.width, '#f4ead2');
        const tex = t.track(new THREE.CanvasTexture(c));
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = t.renderer.capabilities.getMaxAnisotropy();
        const text = new THREE.Mesh(t.track(new THREE.PlaneGeometry(BW, BW).rotateX(-Math.PI / 2)), t.track(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })));
        text.position.y = THICK + 0.02;
        t.scene.add(text);
      }
      models = map;
    },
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
      procBoard = board;
    },
    makePiece(p, t) {
      const model = models?.get(p.color + p.type);
      if (model) {
        const g = new THREE.Group();
        const inner = new THREE.Group();
        inner.scale.setScalar(GLB_SCALE);
        inner.add(model.clone());
        g.add(inner);
        g.userData.glb = true;
        return g;
      }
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
    facing: (p) => (p.type !== 'N' ? 0 : models ? -Math.PI / 2 : p.color === 'w' ? Math.PI / 2 : -Math.PI / 2),
  }, quality);
}

/** Số điểm ảnh cho một ô khi vẽ mặt bàn. */
const PX = 128;

function boardCanvas(): HTMLCanvasElement {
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

  drawCoords(g, c.width, '#f0dcb8');
  return c;
}

/** Toạ độ a–h, 1–8 trên khung bàn, quay về phía Trắng (phía dưới) và phía Đen (phía trên). */
function drawCoords(g: CanvasRenderingContext2D, size: number, color: string) {
  const o = MARGIN * PX;
  g.fillStyle = color;
  g.font = `700 ${PX * 0.34}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const mid = (MARGIN * PX) / 2;
  for (let i = 0; i < 8; i++) {
    const file = 'abcdefgh'[i];
    const rank = String(8 - i);
    g.fillText(file, o + (i + 0.5) * PX, size - mid);
    g.fillText(rank, mid, o + (i + 0.5) * PX);
    for (const [x, y, s] of [
      [o + (i + 0.5) * PX, mid, file],
      [size - mid, o + (i + 0.5) * PX, rank],
    ] as const) {
      g.save();
      g.translate(x, y);
      g.rotate(Math.PI);
      g.fillText(s, 0, 0);
      g.restore();
    }
  }
}
