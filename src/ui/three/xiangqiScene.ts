/**
 * Cảnh 3D bàn cờ tướng: bàn gỗ có kẻ ô, quân là khối trụ dẹt mặt trên in chữ Hán.
 * Chỉ lo phần vẽ; luật và dữ liệu ván vẫn do lớp React/engine quyết định.
 */
import * as THREE from 'three';
import { COLS, Piece, ROWS, Side } from '../../engine';
import { pieceLabel } from '../pieces';
import { PieceScene } from './pieceScene';
import { woodGrain } from './tabletop';

const MARGIN = 0.85;
const BW = COLS - 1 + 2 * MARGIN; // 9.7
const BD = ROWS - 1 + 2 * MARGIN; // 10.7
const THICK = 0.38;
const TOP = THICK;
const PR = 0.42; // bán kính quân
const PH = 0.22; // độ dày quân

/** Dựng cảnh cờ tướng 3D trong `container`. */
export function createXiangqiScene(container: HTMLElement): PieceScene<Piece> {
  let geo: THREE.CylinderGeometry | null = null;
  let sideMat: THREE.MeshStandardMaterial | null = null;
  let bottomMat: THREE.MeshStandardMaterial | null = null;
  const topMats = new Map<string, THREE.MeshStandardMaterial>();

  return new PieceScene<Piece>(container, {
    cols: COLS,
    rows: ROWS,
    boardWidth: BW,
    boardDepth: BD,
    polar: 0.56,
    top: TOP,
    ringRadius: PR + 0.02,
    ringOnTop: PH,
    squareSize: 0.98,
    lift: 0.42,
    buildBoard(t) {
      // Bàn cờ: khối gỗ, mặt trên là canvas kẻ ô.
      const boardTex = t.track(new THREE.CanvasTexture(boardCanvas()));
      boardTex.colorSpace = THREE.SRGBColorSpace;
      boardTex.anisotropy = t.renderer.capabilities.getMaxAnisotropy();
      const sideTex = t.track(new THREE.CanvasTexture(edgeCanvas()));
      sideTex.colorSpace = THREE.SRGBColorSpace;
      const top = t.track(new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.55 }));
      const edge = t.track(new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.6 }));
      const board = new THREE.Mesh(t.track(new THREE.BoxGeometry(BW, THICK, BD)), [edge, edge, top, edge, edge, edge]);
      board.position.y = THICK / 2;
      board.receiveShadow = true;
      board.castShadow = true;
      t.scene.add(board);
    },
    makePiece(p, t) {
      // Quân: trụ dẹt 28 cạnh, hơi thon ở đáy; gốc toạ độ ở đáy quân.
      geo ??= t.track(new THREE.CylinderGeometry(PR, PR * 0.97, PH, 28, 1).translate(0, PH / 2, 0));
      sideMat ??= t.track(new THREE.MeshStandardMaterial({ color: 0xe9d3a6, roughness: 0.45 }));
      bottomMat ??= t.track(new THREE.MeshStandardMaterial({ color: 0xc9ab78, roughness: 0.7 }));
      const key = p.side + p.type;
      let topMat = topMats.get(key);
      if (!topMat) {
        const tex = t.track(new THREE.CanvasTexture(pieceFaceCanvas(pieceLabel(p), p.side)));
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        // Mặt trên của trụ: xoay vân để chữ đứng thẳng khi nhìn từ phía +z.
        tex.center.set(0.5, 0.5);
        tex.rotation = Math.PI / 2;
        topMat = t.track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 }));
        topMats.set(key, topMat);
      }
      const mesh = new THREE.Mesh(geo, [sideMat, topMat, bottomMat]);
      mesh.castShadow = true;
      return mesh;
    },
    // Chữ trên mọi quân quay về phía người đang xem (lật bàn thì xoay theo).
    facing: (_p, flipped) => (flipped ? Math.PI : 0),
  });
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
