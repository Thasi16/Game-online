/**
 * Cảnh 3D bàn cờ tướng: bàn gỗ có kẻ ô, quân là khối trụ dẹt mặt trên in chữ Hán.
 * Chỉ lo phần vẽ; luật và dữ liệu ván vẫn do lớp React/engine quyết định.
 */
import * as THREE from 'three';
import { COLS, Piece, ROWS, Side } from '../../engine';
import { pieceLabel } from '../pieces';
import { PieceScene } from './pieceScene';
import { Quality, woodGrain } from './tabletop';

const MARGIN = 0.85;
const BW = COLS - 1 + 2 * MARGIN; // 9.7
const BD = ROWS - 1 + 2 * MARGIN; // 10.7
const THICK = 0.38;
const TOP = THICK;
const PR = 0.44; // bán kính quân
const PH = 0.22; // độ dày quân
const FACE_R = PR - 0.08; // bán kính mặt in chữ

/** Mặt cắt quân cờ (bán kính, độ cao) từ đáy lên: cạnh bo tròn, gờ nổi quanh mặt, mặt hơi lõm. */
const PROFILE: [number, number][] = [
  [0, 0],
  [PR * 0.94, 0],
  [PR, 0.03],
  [PR, PH - 0.04],
  [PR - 0.012, PH - 0.01],
  [PR - 0.035, PH + 0.006],
  [PR - 0.062, PH + 0.006],
  [PR - 0.078, PH - 0.012],
  [FACE_R, PH - 0.012],
];

/** Dựng cảnh cờ tướng 3D trong `container`. */
export function createXiangqiScene(container: HTMLElement, quality: Quality): PieceScene<Piece> {
  const high = quality === 'high';
  let body: THREE.LatheGeometry | null = null;
  let face: THREE.CircleGeometry | null = null;
  let bodyMat: THREE.MeshStandardMaterial | null = null;
  const faceMats = new Map<string, THREE.MeshStandardMaterial>();

  return new PieceScene<Piece>(
    container,
    {
      cols: COLS,
      rows: ROWS,
      boardWidth: BW,
      boardDepth: BD,
      polar: 0.5,
      top: TOP,
      ringRadius: PR + 0.04,
      ringOnTop: PH,
      squareSize: 0.98,
      lift: 0.42,
      dotRadius: 0.17,
      buildBoard(t) {
        // Bàn cờ: khối gỗ, mặt trên là canvas kẻ ô (mức cao: vẽ trên vân gỗ sồi thật).
        const canvas = boardCanvas(null);
        const boardTex = t.track(new THREE.CanvasTexture(canvas));
        boardTex.colorSpace = THREE.SRGBColorSpace;
        boardTex.anisotropy = t.renderer.capabilities.getMaxAnisotropy();
        const top = t.track(new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.5 }));
        let edge: THREE.MeshStandardMaterial;
        if (high) {
          t.image('oak_diff').then((img) => {
            if (!img) return;
            boardCanvas(img, canvas);
            boardTex.needsUpdate = true;
            t.invalidate();
          });
          top.roughnessMap = t.texture('oak_rough', { color: false });
          edge = t.track(new THREE.MeshStandardMaterial({ map: t.texture('oak_diff'), color: 0xa0683a, roughness: 0.45 }));
        } else {
          const sideTex = t.track(new THREE.CanvasTexture(edgeCanvas()));
          sideTex.colorSpace = THREE.SRGBColorSpace;
          edge = t.track(new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.6 }));
        }
        const board = new THREE.Mesh(t.track(new THREE.BoxGeometry(BW, THICK, BD)), [edge, edge, top, edge, edge, edge]);
        board.position.y = THICK / 2;
        board.receiveShadow = true;
        board.castShadow = true;
        t.scene.add(board);
      },
      makePiece(p, t) {
        // Thân quân tiện tròn có gờ viền; mặt quân là đĩa riêng in chữ (mức cao: chữ nổi nhờ bump map).
        body ??= t.track(new THREE.LatheGeometry(PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 40));
        face ??= t.track(new THREE.CircleGeometry(FACE_R, 40).rotateX(-Math.PI / 2).translate(0, PH - 0.012, 0));
        bodyMat ??= t.track(
          new THREE.MeshStandardMaterial({
            color: 0xe7cf9f,
            roughness: 0.42,
            ...(high ? { map: t.texture('oak_diff'), color: 0xf3dcaf } : {}),
          }),
        );
        const key = p.side + p.type;
        let faceMat = faceMats.get(key);
        if (!faceMat) {
          const ft = (c: HTMLCanvasElement, color: boolean) => {
            const x = t.track(new THREE.CanvasTexture(c));
            if (color) x.colorSpace = THREE.SRGBColorSpace;
            x.anisotropy = 8;
            return x;
          };
          faceMat = t.track(
            new THREE.MeshStandardMaterial({
              map: ft(pieceFaceCanvas(pieceLabel(p), p.side), true),
              roughness: 0.38,
              ...(high ? { bumpMap: ft(pieceBumpCanvas(pieceLabel(p)), false), bumpScale: 3 } : {}),
            }),
          );
          faceMats.set(key, faceMat);
        }
        const g = new THREE.Group();
        const b = new THREE.Mesh(body, bodyMat);
        b.castShadow = true;
        b.receiveShadow = true;
        const f = new THREE.Mesh(face, faceMat);
        f.receiveShadow = true;
        g.add(b, f);
        return g;
      },
      // Chữ trên mọi quân quay về phía người đang xem (lật bàn thì xoay theo).
      facing: (_p, flipped) => (flipped ? Math.PI : 0),
    },
    quality,
  );
}

/* ---------- Vẽ hình bằng canvas (không cần tải ảnh) ---------- */

const PX = 100; // điểm ảnh cho mỗi ô

/** Mặt bàn: nền gỗ (ảnh vân sồi nếu có, không thì vẽ vân giả) rồi kẻ ô lên trên. */
function boardCanvas(wood: HTMLImageElement | null, into?: HTMLCanvasElement): HTMLCanvasElement {
  const c = into ?? document.createElement('canvas');
  c.width = Math.round(BW * PX);
  c.height = Math.round(BD * PX);
  const g = c.getContext('2d')!;
  if (wood) {
    // Vân gỗ chạy dọc ảnh: xoay ngang cho giống bàn cờ thật, phủ lớp vàng ấm cho chữ dễ đọc.
    g.save();
    g.translate(c.width / 2, c.height / 2);
    g.rotate(Math.PI / 2);
    g.drawImage(wood, -c.height / 2, -c.width / 2, c.height, c.width);
    g.restore();
    g.fillStyle = 'rgba(236,196,128,.28)';
    g.fillRect(0, 0, c.width, c.height);
  } else {
    const grad = g.createLinearGradient(0, 0, c.width, c.height);
    grad.addColorStop(0, '#e8c58a');
    grad.addColorStop(1, '#ddb478');
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    woodGrain(g, c.width, c.height, ['#c99a5e', '#d8ae72', '#b98a52', '#e6c28a'], 0.35, 7);
  }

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

const HAN_FONT = `'Noto Serif CJK SC','Songti SC','SimSun','WenQuanYi Zen Hei',serif`;

function pieceFaceCanvas(label: string, side: Side): HTMLCanvasElement {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const ink = side === 'r' ? '#b3261e' : '#1f1f1f';
  const rg = g.createRadialGradient(S * 0.42, S * 0.38, S * 0.05, S / 2, S / 2, S / 2);
  rg.addColorStop(0, '#fbf1db');
  rg.addColorStop(1, '#e6cb98');
  g.fillStyle = rg;
  g.fillRect(0, 0, S, S);
  g.strokeStyle = ink;
  g.lineWidth = S * 0.03;
  g.beginPath();
  g.arc(S / 2, S / 2, S * 0.43, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = ink;
  g.font = `700 ${S * 0.58}px ${HAN_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, S / 2, S / 2 + S * 0.02);
  return c;
}

/** Bản đồ độ cao cho mặt quân: chữ và vòng tròn nổi lên (trắng = cao). */
function pieceBumpCanvas(label: string): HTMLCanvasElement {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, S);
  g.filter = 'blur(1.5px)';
  g.strokeStyle = '#fff';
  g.lineWidth = S * 0.03;
  g.beginPath();
  g.arc(S / 2, S / 2, S * 0.43, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#fff';
  g.font = `700 ${S * 0.58}px ${HAN_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, S / 2, S / 2 + S * 0.02);
  return c;
}
