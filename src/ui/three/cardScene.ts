/**
 * Bàn bài 3D nhìn như người ngồi tại bàn: camera thấp sau ghế của mình, bài của mình cầm trên tay
 * (xoè trước mặt, luôn nằm cuối màn hình), bài người khác nằm úp trước mặt họ, chip là khối trụ
 * xếp chồng. Chỉ vẽ và nhận thao tác; dữ liệu do lớp React tính sẵn thành `TableModel`.
 */
import * as THREE from 'three';
import { SUIT_SYMBOL, isRed, rankLabel } from '../../cards/cards';
import { Quality, Tabletop } from './tabletop';

export interface SeatModel {
  empty: boolean;
  name: string;
  chips: number | null;
  me: boolean;
  turn: boolean;
  folded: boolean;
  dealer: boolean;
  /** Các tay bài (blackjack có thể tách); null = lá úp. */
  hands: (string | null)[][];
  /** Chip đặt trước mặt (tiền cược đang có). */
  bet: number;
  /** Ghi chú ngắn hiện dưới tên (Bỏ bài, Báo 1…). */
  note: string;
}

export interface TableModel {
  seats: SeatModel[];
  /** Bài giữa bàn (bài chung, bài nhà cái, bộ vừa đánh). */
  center: (string | null)[];
  /** Ghế vừa đánh bộ giữa bàn (để bài bay từ đó ra). */
  centerFrom: number | null;
  /** Khoá thay đổi khi bộ giữa bàn là bộ mới (sâm: mỗi lượt đánh). */
  centerKey: string;
  centerLabel: string;
  pot: number;
}

const RX = 6.4;
const ZONE_W = 2.25; // bề rộng phần đặt bài trong ô mỗi ghế // bán kính bàn theo x
const RZ = 3.9; // theo z
const CW = 0.78; // lá bài
const CH = 1.1;
const CARD_T = 0.016; // độ dày lá bài
const FELT_Y = 0.32;
const CHIP_R = 0.2;
const CHIP_H = 0.055;
const FLY_MS = 380;

const CHIP_KINDS: [number, number][] = [
  [500, 0x6a3fa0],
  [100, 0x222222],
  [25, 0x2e8b57],
  [5, 0xc0392b],
  [1, 0xf2f2f2],
];

interface CardObj {
  mesh: THREE.Group;
  /** Tấm mặt bài nằm trên thân lá (ẩn khi lá úp). */
  faceMesh: THREE.Mesh;
  face: string | null;
  fly: { from: THREE.Vector3; to: THREE.Vector3; t0: number; ry0: number; ry: number } | null;
}

export class CardScene {
  readonly table: Tabletop;
  private cardBody: THREE.BufferGeometry;
  private cardFace: THREE.BufferGeometry;
  private bodyMats: THREE.Material[];
  private fleece: HTMLImageElement | null = null;
  private faceMats = new Map<string, THREE.MeshStandardMaterial>();
  private cards = new Map<string, CardObj>();
  private dyn = new THREE.Group(); // chip, nhãn, nút D: dựng lại mỗi lần cập nhật
  private chipGeo: THREE.CylinderGeometry;
  private chipMats = new Map<number, THREE.MeshStandardMaterial[]>();
  private labelCache = new Map<string, { mat: THREE.SpriteMaterial; w: number }>();
  private feltSeats = -1;
  private feltMat: THREE.MeshStandardMaterial;
  private feltTex: THREE.CanvasTexture | null = null;
  private dealerMat: THREE.MeshStandardMaterial;
  /** Nhãn tên ghế và vị trí gốc, để đẩy vào trong khi nhãn chạm mép màn hình. */
  private labels: { sprite: THREE.Sprite; base: THREE.Vector3 }[] = [];
  private labelGeo = new THREE.PlaneGeometry(1, 1);
  constructor(container: HTMLElement, quality: Quality) {
    const high = quality === 'high';
    // Mép bàn (hình bầu dục) phải nằm trọn trong khung; góc nhìn rộng như mắt người ngồi.
    // Cả mép bàn (hình bầu dục, kèm nhãn tên đứng phía trên) phải nằm trọn trong khung.
    const rimPts: THREE.Vector3[] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const p = new THREE.Vector3(Math.cos(a) * (RX + 0.3), FELT_Y, Math.sin(a) * (RZ + 0.3));
      rimPts.push(p, p.clone().setY(0.9));
    }
    const t = (this.table = new Tabletop(container, {
      fitWidth: RX * 2,
      fitDepth: RZ * 2,
      fitPoints: rimPts,
      polar: 0.3,
      polarMax: 1.22,
      fov: (a) => (a < 0.8 ? 46 : 38),
      views: [
        { name: 'Từ trên cao', polar: 0.3 },
        { name: 'Nghiêng', polar: 0.65 },
        { name: 'Ngồi tại bàn', polar: 1.1 },
      ],
      viewKey: 'giao-dien:3d-goc-nhin-bai',
      stickyInsets: true,
      backdrop: true,
      table: false,
      quality,
    }));
    t.target.set(0, 0, 0);
    t.track(this.labelGeo);

    // Mép bàn bọc da nâu (mức cao: vân da thật của Poly Haven), mặt nỉ xanh.
    const rimMat = high
      ? new THREE.MeshStandardMaterial({ map: t.texture('leather_diff', { repeat: 3 }), normalMap: t.texture('leather_nor', { color: false, repeat: 3 }), color: 0xb07a55, roughness: 0.5 })
      : new THREE.MeshStandardMaterial({ color: 0x4a2a17, roughness: 0.45 });
    const rim = new THREE.Mesh(t.track(new THREE.CylinderGeometry(1, 1.02, FELT_Y, 64)), t.track(rimMat));
    rim.scale.set(RX + 0.35, 1, RZ + 0.35);
    rim.position.y = FELT_Y / 2 - 0.01;
    rim.castShadow = rim.receiveShadow = true;
    t.scene.add(rim);
    this.feltMat = t.track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }));
    if (high) {
      this.feltMat.normalMap = t.texture('fleece_nor', { color: false, repeat: 7 });
      this.feltMat.normalScale.set(0.6, 0.6);
      t.image('fleece_detail').then((img) => {
        this.fleece = img;
        const n = this.feltSeats;
        this.feltSeats = -1;
        if (n > 0) this.drawFelt(n);
        t.invalidate();
      });
    }
    const felt = new THREE.Mesh(t.track(new THREE.CircleGeometry(1, 64)), this.feltMat);
    felt.rotation.x = -Math.PI / 2;
    felt.scale.set(RX, RZ, 1);
    felt.position.y = FELT_Y + 0.002;
    felt.receiveShadow = true;
    t.scene.add(felt);

    // Lá bài: thân bo góc có độ dày (cạnh trắng, mặt là hình lưng bài) + tấm mặt bài phía trên.
    const shape = roundedRectShape(CW, CH, 0.07);
    this.cardBody = t.track(cardUv(new THREE.ExtrudeGeometry(shape, { depth: CARD_T, bevelEnabled: false, curveSegments: 4 })).rotateX(-Math.PI / 2));
    this.cardFace = t.track(cardUv(new THREE.ShapeGeometry(shape, 4)).rotateX(-Math.PI / 2).translate(0, CARD_T + 0.0015, 0));
    this.bodyMats = [this.faceMat(null), t.track(new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.6 }))];
    this.chipGeo = t.track(new THREE.CylinderGeometry(CHIP_R, CHIP_R, CHIP_H, 18));
    this.dealerMat = t.track(new THREE.MeshStandardMaterial({ map: t.track(texture(dealerCanvas())), roughness: 0.4 }));
    t.scene.add(this.dyn);
    t.onLayout = () => this.clampLabels();
  }

  /** Giữ nhãn tên trong khung hình: nhãn chạm mép trái / phải thì dịch vào trong vừa đủ. */
  private clampLabels() {
    const cam = this.table.camera;
    const px = cam.projectionMatrix.elements[0];
    const v = new THREE.Vector3();
    for (const { sprite, base } of this.labels) {
      v.copy(base).project(cam);
      // Nhãn có cỡ cố định trên màn hình: nửa bề rộng (toạ độ chuẩn hoá) = scale.x / 2 × hệ số chiếu ngang.
      const hw = (sprite.scale.x / 2) * px;
      const lim = 0.98 - hw;
      const nx = THREE.MathUtils.clamp(v.x, -lim, lim);
      if (nx === v.x) sprite.position.copy(base);
      else sprite.position.copy(v.setX(nx).unproject(cam));
    }
  }

  /** Vị trí ghế thứ k (k = 0 là mình, ở gần người xem), tính theo góc quanh bàn. */
  private seatAngle(k: number, n: number) {
    return Math.PI / 2 + (2 * Math.PI * k) / n;
  }
  private seatPoint(k: number, n: number, f: number) {
    const a = this.seatAngle(k, n);
    return new THREE.Vector3(Math.cos(a) * RX * f, FELT_Y, Math.sin(a) * RZ * f);
  }

  private faceMat(face: string | null): THREE.MeshStandardMaterial {
    const key = face ?? '#back';
    let m = this.faceMats.get(key);
    if (!m) {
      m = this.table.track(new THREE.MeshStandardMaterial({ map: this.table.track(texture(face ? cardCanvas(face) : backCanvas())), roughness: 0.5 }));
      this.faceMats.set(key, m);
    }
    return m;
  }

  private chipMat(color: number): THREE.MeshStandardMaterial[] {
    let m = this.chipMats.get(color);
    if (!m) {
      const side = this.table.track(new THREE.MeshStandardMaterial({ color, roughness: 0.4 }));
      const top = this.table.track(new THREE.MeshStandardMaterial({ map: this.table.track(texture(chipCanvas(color))), roughness: 0.4 }));
      m = [side, top, top];
      this.chipMats.set(color, m);
    }
    return m;
  }

  /** Nhãn chữ đứng (luôn quay về người xem), nổi trên mọi thứ để không bị che. */
  private label(text: string, color: string, bg: string): { mat: THREE.SpriteMaterial; w: number } {
    const key = `${text}|${color}|${bg}`;
    let l = this.labelCache.get(key);
    if (!l) {
      const c = labelCanvas(text, color, bg);
      // Cỡ cố định trên màn hình (không to lên khi ghế ở gần camera).
      const mat = this.table.track(new THREE.SpriteMaterial({ map: this.table.track(texture(c)), transparent: true, depthWrite: false, depthTest: false, toneMapped: false, sizeAttenuation: false }));
      l = { mat, w: c.width / c.height };
      this.labelCache.set(key, l);
    }
    return l;
  }

  /** Mặt nỉ: vẽ lại khi số ghế đổi (ô cho từng ghế + chữ giữa bàn). */
  private drawFelt(n: number) {
    if (n === this.feltSeats) return;
    this.feltSeats = n;
    this.feltTex?.dispose();
    const S = 1024;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = Math.round((S * RZ) / RX);
    const g = c.getContext('2d')!;
    const rg = g.createRadialGradient(S / 2, c.height / 2, 40, S / 2, c.height / 2, S * 0.55);
    rg.addColorStop(0, '#23885a');
    rg.addColorStop(1, '#0f4f30');
    g.fillStyle = rg;
    g.fillRect(0, 0, S, c.height);
    if (this.fleece) {
      // Vân nỉ thật (Poly Haven "Polar Fleece", CC0) nhân lên màu xanh.
      g.save();
      g.globalCompositeOperation = 'multiply';
      const tile = 256;
      for (let x = 0; x < S; x += tile) for (let y = 0; y < c.height; y += tile) g.drawImage(this.fleece, x, y, tile, tile);
      g.restore();
      g.fillStyle = 'rgba(40,140,90,.12)';
      g.fillRect(0, 0, S, c.height);
    } else {
      // Đốm nỉ vẽ giả
      for (let i = 0; i < 6000; i++) {
        g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},.035)`;
        g.fillRect(Math.random() * S, Math.random() * c.height, 2, 2);
      }
    }
    // Đường viền trong
    g.strokeStyle = 'rgba(255,236,170,.45)';
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(S / 2, c.height / 2, S / 2 - 40, c.height / 2 - 40, 0, 0, Math.PI * 2);
    g.stroke();
    // Ô cho từng ghế
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(255,236,170,.55)';
    for (let k = 0; k < n; k++) {
      const a = this.seatAngle(k, n);
      const x = S / 2 + Math.cos(a) * (S / 2) * 0.72;
      const y = c.height / 2 + Math.sin(a) * (c.height / 2) * 0.72;
      g.save();
      g.translate(x, y);
      g.rotate(a - Math.PI / 2);
      roundRect(g, -120, -62, 240, 124, 22);
      g.stroke();
      g.restore();
    }
    g.fillStyle = 'rgba(255,236,170,.22)';
    g.font = `700 ${S * 0.045}px Georgia, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('GAME ONLINE', S / 2, c.height / 2 + c.height * 0.2);
    const tex = (this.feltTex = this.table.track(texture(c)));
    this.feltMat.map = tex;
    this.feltMat.needsUpdate = true;
  }

  update(m: TableModel) {
    const t = this.table;
    const n = m.seats.length;
    this.drawFelt(n);
    const now = performance.now();
    const deck = new THREE.Vector3(0, FELT_Y + 0.6, -RZ * 0.2);
    const seen = new Set<string>();
    this.dyn.clear();
    this.labels = [];

    const placeCard = (key: string, face: string | null, to: THREE.Vector3, ry: number, from: THREE.Vector3) => {
      seen.add(key);
      let o = this.cards.get(key);
      if (!o) {
        const mesh = new THREE.Group();
        const body = new THREE.Mesh(this.cardBody, this.bodyMats);
        body.castShadow = true;
        body.receiveShadow = true;
        const faceMesh = new THREE.Mesh(this.cardFace, this.faceMat(face));
        faceMesh.visible = face !== null;
        faceMesh.receiveShadow = true;
        mesh.add(body, faceMesh);
        mesh.position.copy(from);
        mesh.rotation.y = ry;
        t.scene.add(mesh);
        o = { mesh, faceMesh, face, fly: { from: from.clone(), to: to.clone(), t0: now, ry0: ry, ry } };
        this.cards.set(key, o);
      } else {
        if (o.face !== face) {
          o.face = face;
          o.faceMesh.material = this.faceMat(face);
          o.faceMesh.visible = face !== null;
        }
        if (!o.fly && o.mesh.position.distanceTo(to) > 0.001) o.fly = { from: o.mesh.position.clone(), to: to.clone(), t0: now, ry0: o.mesh.rotation.y, ry };
        else if (o.fly) o.fly.to.copy(to);
      }
    };

    m.seats.forEach((s, k) => {
      const a = this.seatAngle(k, n);
      const ry = -(a - Math.PI / 2); // lá bài quay mặt về phía người ngồi ghế đó
      const inward = new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a));
      const across = new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)); // từ trái sang phải của người ngồi
      const zone = this.seatPoint(k, n, 0.72);

      // Nhãn tên + tiền ngay trên ô bài của ghế đó (nằm trong mép bàn nên không bị cắt ở mép màn hình).
      // Ghế của mình không cần nhãn (đã có khung ở dưới màn hình); ghế trống không có nhãn.
      const holding = s.me;
      if (!s.me && !s.empty) {
        const text = `${s.name}${s.chips !== null ? ` · ${s.chips}` : ''}`;
        const lb = this.label(text, s.turn ? '#2b2118' : '#fff4d6', s.turn ? '#ffd54a' : 'rgba(0,0,0,.6)');
        const lm = new THREE.Sprite(lb.mat);
        const lh = 0.045;
        lm.scale.set(lh * lb.w, lh, 1);
        lm.position.copy(this.seatPoint(k, n, 0.95)).add(new THREE.Vector3(0, 0.5, 0));
        lm.renderOrder = 3;
        this.dyn.add(lm);
        this.labels.push({ sprite: lm, base: lm.position.clone() });
        if (s.note) {
          const nb = this.label(s.note, '#ffe08a', 'rgba(0,0,0,.45)');
          const nm = new THREE.Sprite(nb.mat);
          nm.scale.set(0.038 * nb.w, 0.038, 1);
          nm.center.set(0.5, 1.6); // dòng thứ hai, ngay dưới tên
          nm.position.copy(lm.position);
          nm.renderOrder = 3;
          this.dyn.add(nm);
          this.labels.push({ sprite: nm, base: nm.position.clone() });
        }
      }

      // Bài: các tay xếp cạnh nhau. Ít lá thì đặt rời nhau cho dễ đọc; nhiều lá thì xoè chồng
      // vừa khít bề rộng ô của ghế (không tràn ra ngoài). Lá úp của người khác xếp thành chồng gọn.
      const hands = s.hands;
      const all = hands.flat();
      const gapHands = 0.22;
      const room = ZONE_W - gapHands * Math.max(0, hands.length - 1) - CW * hands.length;
      const extra = all.length - hands.length; // số khoảng giữa các lá
      const backs = all.length > 3 && all.every((f) => f === null);
      const step = backs ? 0.12 : extra > 0 ? Math.min(CW + 0.07, room / extra) : 0;
      const widths = hands.map((h) => CW + step * Math.max(0, h.length - 1));
      const total = widths.reduce((x, w) => x + w, 0) + gapHands * Math.max(0, hands.length - 1);
      let off = -total / 2;
      // Bài của mình hiện ở hàng bài 2D dưới đáy màn hình nên không vẽ lại trên bàn.
      if (!holding) hands.forEach((h, hi) => {
        h.forEach((face, ci) => {
          const pos = zone
            .clone()
            .addScaledVector(across, off + CW / 2 + ci * step)
            .add(new THREE.Vector3(0, 0.004 + ci * (CARD_T + 0.004), 0));
          placeCard(`s${k}:${hi}:${ci}`, face, pos, ry, deck);
        });
        off += widths[hi] + gapHands;
      });

      // Chip cược: trong ô của ghế, ngay bên phải bài (nhìn từ người ngồi), hơi nhích vào trong.
      const side = holding ? 0 : Math.max(total, CW) / 2;
      if (s.bet > 0) this.chipStack(s.bet, zone.clone().addScaledVector(across, holding ? 0 : side + 0.42).addScaledVector(inward, 0.15), across);
      if (s.dealer) {
        const d = new THREE.Mesh(this.chipGeo, [this.dealerMat, this.dealerMat, this.dealerMat]);
        d.scale.set(1.15, 1, 1.15);
        d.position.copy(zone).addScaledVector(across, -(side + 0.6)).add(new THREE.Vector3(0, CHIP_H / 2, 0));
        d.rotation.y = ry;
        d.castShadow = true;
        this.dyn.add(d);
      }
    });

    // Giữa bàn
    const cn = m.center.length;
    const gap = cn > 6 ? 0.5 : CW + 0.1;
    const from = m.centerFrom !== null ? this.seatPoint(m.centerFrom, n, 0.72).add(new THREE.Vector3(0, 0.3, 0)) : deck;
    m.center.forEach((face, i) => {
      const pos = new THREE.Vector3((i - (cn - 1) / 2) * gap, FELT_Y + 0.006 + i * 0.004, -0.15);
      placeCard(`c:${m.centerKey}:${i}`, face, pos, 0, from);
    });
    if (m.pot > 0) this.chipStack(m.pot, new THREE.Vector3(0, FELT_Y, 0.95));
    if (m.centerLabel) {
      const lb = this.label(m.centerLabel, '#fff4d6', 'rgba(0,0,0,.5)');
      const lm = new THREE.Sprite(lb.mat);
      lm.scale.set(0.04 * lb.w, 0.04, 1);
      lm.position.set(0, FELT_Y + (cn ? 1.0 : 0.4), -0.9);
      lm.renderOrder = 3;
      this.dyn.add(lm);
    }

    // Lá không còn: bay về giữa rồi biến mất.
    for (const [key, o] of this.cards) {
      if (seen.has(key)) continue;
      this.cards.delete(key);
      const mesh = o.mesh;
      const p0 = mesh.position.clone();
      const t0 = now;
      t.animate((nw) => {
        const k = Math.min(1, (nw - t0) / 300);
        mesh.position.lerpVectors(p0, deck, k);
        mesh.scale.setScalar(1 - 0.5 * k);
        if (k >= 1) {
          t.scene.remove(mesh);
          return false;
        }
        return true;
      });
    }
    this.clampLabels();
    t.animate(this.step);
    t.invalidate();
  }

  private step = (now: number) => {
    let busy = false;
    for (const o of this.cards.values()) {
      const f = o.fly;
      if (!f) continue;
      const k = Math.min(1, (now - f.t0) / FLY_MS);
      const e = 1 - (1 - k) ** 3;
      o.mesh.position.lerpVectors(f.from, f.to, e);
      o.mesh.position.y += Math.sin(Math.PI * k) * 0.35;
      o.mesh.rotation.y = f.ry0 + (f.ry - f.ry0) * e;
      if (k >= 1) o.fly = null;
      busy = true;
    }
    return busy;
  };

  /** Chồng chip cho một số tiền: tách theo mệnh giá, mỗi mệnh giá một cột. */
  private chipStack(amount: number, at: THREE.Vector3, dir = new THREE.Vector3(1, 0, 0)) {
    const cols: [number, number][] = [];
    let left = amount;
    for (const [v, color] of CHIP_KINDS) {
      const k = Math.floor(left / v);
      if (k > 0) cols.push([Math.min(k, 12), color]);
      left -= k * v;
    }
    cols.forEach(([count, color], i) => {
      // Nhiều mệnh giá: các cột xếp sát nhau thành cụm 2 hàng cho gọn.
      const col = i % 2;
      const row = Math.floor(i / 2);
      const nRows = Math.ceil(cols.length / 2);
      const side = new THREE.Vector3(-dir.z, 0, dir.x);
      const p = at
        .clone()
        .addScaledVector(dir, (col - (Math.min(cols.length, 2) - 1) / 2) * CHIP_R * 2.1)
        .addScaledVector(side, (row - (nRows - 1) / 2) * CHIP_R * 2.1);
      for (let j = 0; j < count; j++) {
        const chip = new THREE.Mesh(this.chipGeo, this.chipMat(color));
        chip.position.set(p.x + (j % 2) * 0.008, FELT_Y + CHIP_H / 2 + j * CHIP_H, p.z);
        chip.rotation.y = j * 0.7;
        chip.castShadow = true;
        this.dyn.add(chip);
      }
    });
  }

  dispose() {
    this.table.dispose();
  }
}

/* ---------- Hình vẽ bằng canvas ---------- */

function texture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Hình chữ nhật bo góc, tâm ở gốc toạ độ. */
function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Gán UV theo vị trí (0..1 trên cả lá) để ảnh mặt bài phủ vừa khít hình bo góc. */
function cardUv<T extends THREE.BufferGeometry>(g: T): T {
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) / CW + 0.5;
    uv[i * 2 + 1] = pos.getY(i) / CH + 0.5;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

const CARD_W = 180;
const CARD_H = Math.round((CARD_W * CH) / CW);

function cardCanvas(card: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = CARD_W;
  c.height = CARD_H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fffdf7';
  roundRect(g, 2, 2, CARD_W - 4, CARD_H - 4, 16);
  g.fill();
  g.strokeStyle = '#c9c1ad';
  g.lineWidth = 3;
  g.stroke();
  const ink = isRed(card) ? '#c62828' : '#1b1b1b';
  const rank = rankLabel(card);
  const suit = SUIT_SYMBOL[card[1]];
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${CARD_W * 0.26}px Georgia, serif`;
  g.fillText(rank, CARD_W * 0.19, CARD_H * 0.12);
  g.font = `${CARD_W * 0.2}px system-ui, sans-serif`;
  g.fillText(suit, CARD_W * 0.19, CARD_H * 0.25);
  g.font = `${CARD_W * 0.55}px system-ui, sans-serif`;
  g.fillText(suit, CARD_W * 0.55, CARD_H * 0.58);
  g.save();
  g.translate(CARD_W, CARD_H);
  g.rotate(Math.PI);
  g.font = `700 ${CARD_W * 0.26}px Georgia, serif`;
  g.fillText(rank, CARD_W * 0.19, CARD_H * 0.12);
  g.restore();
  return c;
}

function backCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = CARD_W;
  c.height = CARD_H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fffdf7';
  roundRect(g, 2, 2, CARD_W - 4, CARD_H - 4, 16);
  g.fill();
  g.fillStyle = '#8e1f2a';
  roundRect(g, 12, 12, CARD_W - 24, CARD_H - 24, 10);
  g.fill();
  g.strokeStyle = 'rgba(255,220,180,.35)';
  g.lineWidth = 2;
  for (let i = -CARD_H; i < CARD_W + CARD_H; i += 14) {
    g.beginPath();
    g.moveTo(i, 12);
    g.lineTo(i + CARD_H, CARD_H);
    g.moveTo(i + CARD_H, 12);
    g.lineTo(i, CARD_H);
    g.stroke();
  }
  return c;
}

function chipCanvas(color: number): HTMLCanvasElement {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const hex = `#${color.toString(16).padStart(6, '0')}`;
  g.fillStyle = hex;
  g.fillRect(0, 0, S, S);
  const light = color === 0xf2f2f2;
  g.strokeStyle = light ? '#2a6fdb' : '#ffffff';
  g.lineWidth = 14;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    g.beginPath();
    g.arc(S / 2, S / 2, S * 0.44, a, a + 0.32);
    g.stroke();
  }
  g.lineWidth = 3;
  g.beginPath();
  g.arc(S / 2, S / 2, S * 0.28, 0, Math.PI * 2);
  g.stroke();
  return c;
}

function dealerCanvas(): HTMLCanvasElement {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  // Nút người chia: vàng, chữ D to, viền đen, để không lẫn với phỉnh trắng.
  g.fillStyle = '#ffd54a';
  g.fillRect(0, 0, S, S);
  g.strokeStyle = '#2b2118';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(S / 2, S / 2, S * 0.4, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#2b2118';
  g.font = `900 ${S * 0.56}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('D', S / 2, S / 2 + 4);
  return c;
}

function labelCanvas(text: string, color: string, bg: string): HTMLCanvasElement {
  const H = 64;
  const c = document.createElement('canvas');
  const g0 = c.getContext('2d')!;
  const font = `600 ${H * 0.55}px system-ui, sans-serif`;
  g0.font = font;
  const w = Math.ceil(g0.measureText(text).width) + H * 0.8;
  c.width = w;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  roundRect(g, 0, 0, w, H, H / 2);
  g.fill();
  g.fillStyle = color;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, H / 2 + 2);
  return c;
}
