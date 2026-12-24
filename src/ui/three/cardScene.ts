/**
 * Bàn bài 3D: poker và sâm ngồi quanh bàn bầu dục; blackjack có bàn bán nguyệt riêng, nhà cái
 * ở cạnh thẳng với khay chip. Bài người khác nằm trước mặt họ, chip là khối trụ xếp chồng.
 * Chỉ vẽ; dữ liệu do `cards/model.ts` tính sẵn, bảng tên và bài trên tay là lớp HTML phía trên.
 */
import * as THREE from 'three';
import { SUIT_SYMBOL, isRed, rankLabel } from '../../cards/cards';
import type { CardKind } from '../../cards/types';
import { Mark, TableModel, seatAngle } from '../cards/model';
import { Quality, Tabletop } from './tabletop';

const RX = 6.4; // bán kính bàn theo x
const RZ = 3.9; // theo z (bàn bầu dục)
const ZONE_W = 2.25; // bề rộng phần đặt bài trong ô mỗi ghế
/** Bàn blackjack: nửa hình bầu dục, cạnh thẳng ở z = BJ_Z phía nhà cái, cung tròn sâu BJ_D về phía người chơi. */
const BJ_Z = -2.9;
const BJ_D = 6.3;
/** Màu mặt nỉ theo trò: [giữa bàn, mép bàn]. */
const FELT: Record<CardKind, [string, string]> = { poker: ['#2c62bd', '#163a7c'], blackjack: ['#23885a', '#0f4f30'], sam: ['#8d3c80', '#4a1d48'] };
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
  /** Viền sáng quanh lá thuộc bộ đang làm nổi. */
  glow: THREE.Mesh;
  face: string | null;
  fly: { from: THREE.Vector3; to: THREE.Vector3; t0: number; ry0: number; ry: number } | null;
}

export class CardScene {
  readonly table: Tabletop;
  private cardBody: THREE.BufferGeometry;
  private cardFace: THREE.BufferGeometry;
  private bodyMats: THREE.Material[];
  private glows: Record<Mark, { geo: THREE.BufferGeometry; mat: THREE.Material }>;
  private fleece: HTMLImageElement | null = null;
  private faceMats = new Map<string, THREE.MeshStandardMaterial>();
  private cards = new Map<string, CardObj>();
  private dyn = new THREE.Group(); // chip, nhãn, nút D: dựng lại mỗi lần cập nhật
  private chipGeo: THREE.CylinderGeometry;
  private chipMats = new Map<number, THREE.MeshStandardMaterial[]>();
  private feltSeats = '';
  /** Gọi mỗi khi camera đổi hoặc bàn cập nhật, để đặt lại các bảng tên HTML. */
  onPlace: (() => void) | null = null;
  private seats = 1;
  private feltMat: THREE.MeshStandardMaterial;
  private feltTex: THREE.CanvasTexture | null = null;
  private dealerMat: THREE.MeshStandardMaterial;
  private readonly bj: boolean;

  constructor(container: HTMLElement, quality: Quality, private readonly kind: CardKind) {
    const bj = (this.bj = kind === 'blackjack');
    const high = quality === 'high';
    // Cả mép bàn phải nằm trọn trong khung (chỗ cho bảng tên ngoài mép bàn chừa bằng --pad-* trong CSS).
    const rim2 = outline(bj, 0.35);
    const rimPts = rim2.map((p) => new THREE.Vector3(p.x, FELT_Y, p.y));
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
    t.target.set(0, 0, bj ? BJ_Z + BJ_D / 2 : 0);

    // Mép bàn bọc da nâu (mức cao: vân da thật của Poly Haven), mặt nỉ xanh.
    const rimMat = high
      ? new THREE.MeshStandardMaterial({ map: t.texture('leather_diff', { repeat: 3 }), normalMap: t.texture('leather_nor', { color: false, repeat: 3 }), color: 0xb07a55, roughness: 0.5 })
      : new THREE.MeshStandardMaterial({ color: 0x4a2a17, roughness: 0.45 });
    const rim = new THREE.Mesh(t.track(ring(rim2, outline(bj, 0), FELT_Y)), t.track(rimMat));
    rim.castShadow = rim.receiveShadow = true;
    t.scene.add(rim);
    this.feltMat = t.track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }));
    if (high) {
      this.feltMat.normalMap = t.texture('fleece_nor', { color: false, repeat: 7 });
      this.feltMat.normalScale.set(0.6, 0.6);
      t.image('fleece_detail').then((img) => {
        this.fleece = img;
        this.feltSeats = '';
        this.drawFelt(this.seats);
        t.invalidate();
      });
    }
    const felt = new THREE.Mesh(t.track(flat(outline(bj, 0))), this.feltMat);
    felt.position.y = FELT_Y + 0.002;
    felt.receiveShadow = true;
    t.scene.add(felt);
    if (bj) this.addTray();

    // Lá bài: thân bo góc có độ dày (cạnh trắng, mặt là hình lưng bài) + tấm mặt bài phía trên.
    const shape = roundedRectShape(CW, CH, 0.07);
    this.cardBody = t.track(cardUv(new THREE.ExtrudeGeometry(shape, { depth: CARD_T, bevelEnabled: false, curveSegments: 4 })).rotateX(-Math.PI / 2));
    this.cardFace = t.track(cardUv(new THREE.ShapeGeometry(shape, 4)).rotateX(-Math.PI / 2).translate(0, CARD_T + 0.0015, 0));
    this.bodyMats = [this.faceMat(null), t.track(new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.6 }))];
    const glow = (grow: number, color: number) => ({
      geo: t.track(new THREE.ShapeGeometry(roundedRectShape(CW + grow * 2, CH + grow * 2, 0.07 + grow), 4).rotateX(-Math.PI / 2).translate(0, CARD_T * 0.6, 0)),
      mat: t.track(new THREE.MeshBasicMaterial({ color, toneMapped: false })),
    });
    this.glows = { core: glow(0.065, 0xffd23f), kick: glow(0.04, 0xffe99a) };
    this.chipGeo = t.track(new THREE.CylinderGeometry(CHIP_R, CHIP_R, CHIP_H, 18));
    this.dealerMat = t.track(new THREE.MeshStandardMaterial({ map: t.track(texture(dealerCanvas())), roughness: 0.4 }));
    t.scene.add(this.dyn);
    t.onLayout = () => this.onPlace?.();
  }

  /** Khay chip của nhà cái, sát cạnh thẳng của bàn blackjack. */
  private addTray() {
    const t = this.table;
    const wood = t.track(new THREE.MeshStandardMaterial({ color: 0x3a2115, roughness: 0.5 }));
    const tray = new THREE.Mesh(t.track(new THREE.BoxGeometry(3.4, 0.1, 0.62)), wood);
    tray.position.set(0, FELT_Y + 0.05, BJ_Z + 0.42);
    tray.castShadow = tray.receiveShadow = true;
    t.scene.add(tray);
    CHIP_KINDS.forEach(([, color], i) => {
      // Mỗi ngăn là một dãy chip nằm nghiêng sát nhau.
      const row = new THREE.Mesh(t.track(new THREE.CylinderGeometry(CHIP_R * 0.95, CHIP_R * 0.95, 0.56, 18)), this.chipMat(color));
      row.rotation.z = Math.PI / 2;
      row.position.set((i - 2) * 0.64, FELT_Y + 0.2, BJ_Z + 0.42);
      row.castShadow = true;
      t.scene.add(row);
    });
  }

  /** Điểm trên bàn của ghế thứ k: f = 1 là mép nỉ, nhỏ hơn thì vào trong. */
  private seatPoint(k: number, n: number, f: number) {
    const a = seatAngle(this.kind, k, n);
    return this.bj ? new THREE.Vector3(Math.cos(a) * RX * f, FELT_Y, BJ_Z + Math.sin(a) * BJ_D * f) : new THREE.Vector3(Math.cos(a) * RX * f, FELT_Y, Math.sin(a) * RZ * f);
  }

  /**
   * Góc trên trái (px) để đặt một bảng tên cỡ w × h: tâm bảng nằm trên tia từ giữa bàn qua ghế,
   * lùi ra ngoài mép bàn vừa đủ để không chạm mép, rồi giữ trong vùng không bị thanh công cụ che.
   */
  plateAt(at: string, w: number, h: number): { x: number; y: number } {
    const cam = this.table.camera;
    const s = this.table.safeNdc();
    const el = this.table.container;
    const W = el.clientWidth;
    const H = el.clientHeight;
    const px = (v: THREE.Vector3) => {
      const p = v.project(cam);
      return { x: ((p.x + 1) / 2) * W, y: ((1 - p.y) / 2) * H };
    };
    const mid = this.table.target.clone().setY(FELT_Y);
    if (at === 'center') {
      const p = px(new THREE.Vector3(0, FELT_Y, 1.5));
      return { x: p.x - w / 2, y: p.y - h / 2 };
    }
    if (at.startsWith('odds-')) {
      // % thắng: ngay cạnh hai lá bài (chỗ chip cược, lúc này đã trống), không đè lên lá nào.
      const k = Number(at.slice(5));
      const ry = this.facing(k, this.seats);
      const zone = this.seatPoint(k, this.seats, 0.72);
      const c = px(zone.clone());
      const e = px(zone.addScaledVector(new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry)), CW + 0.12));
      const len = Math.hypot(e.x - c.x, e.y - c.y) || 1;
      const dx = (e.x - c.x) / len;
      const dy = (e.y - c.y) / len;
      const out = 5 + Math.min(Math.abs(dx) > 1e-3 ? w / 2 / Math.abs(dx) : 1e9, Math.abs(dy) > 1e-3 ? h / 2 / Math.abs(dy) : 1e9);
      return { x: e.x + dx * out - w / 2, y: e.y + dy * out - h / 2 };
    }
    const rim = at === 'dealer' ? new THREE.Vector3(0, FELT_Y, BJ_Z - 0.35) : this.seatPoint(Number(at), this.seats, 1.06);
    const c = px(mid);
    const r = px(rim);
    const len = Math.hypot(r.x - c.x, r.y - c.y) || 1;
    const dx = (r.x - c.x) / len;
    const dy = (r.y - c.y) / len;
    const out = 12 + Math.min(Math.abs(dx) > 1e-3 ? w / 2 / Math.abs(dx) : 1e9, Math.abs(dy) > 1e-3 ? h / 2 / Math.abs(dy) : 1e9);
    const x = r.x + dx * out - w / 2;
    const y = r.y + dy * out - h / 2;
    // Vùng trống giữa các thanh, tính cả phần chừa quanh bàn cho bảng tên.
    const L = ((s.left + 1) / 2) * W;
    const R = ((s.right + 1) / 2) * W - 72; // cột nút góc nhìn ở mép phải
    const T = ((1 - s.top) / 2) * H;
    const B = ((1 - s.bottom) / 2) * H;
    // Bàn nửa vòng, màn hẹp: hai ghế ngoài cùng không đủ chỗ bên cạnh thì đưa bảng tên lên trên bài.
    if (this.kind === 'blackjack' && at !== 'dealer' && dy < 0.25 && Math.abs(r.x - c.x) + 24 + w + 8 > Math.min(R - c.x, c.x - L)) {
      const seat = px(this.seatPoint(Number(at), this.seats, 1));
      const top = px(new THREE.Vector3(0, FELT_Y, BJ_Z - 0.35));
      return { x: THREE.MathUtils.clamp(seat.x - w / 2 + Math.sign(dx) * 30, L + 8, R - w - 8), y: Math.max(T + 6, top.y - h - 10) };
    }
    return { x: THREE.MathUtils.clamp(x, L + 8, R - w - 8), y: THREE.MathUtils.clamp(y, T + 6, B - h - 6) };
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

  /** Mặt nỉ: vẽ lại khi số ghế đổi (ô cho từng ghế + chữ giữa bàn). */
  private drawFelt(n: number) {
    if (this.feltSeats === String(n)) return;
    this.feltSeats = String(n);
    const { bj } = this;
    const [inner, outer] = FELT[this.kind];
    this.feltTex?.dispose();
    const S = 1024;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = Math.round((S * (bj ? BJ_D : RZ * 2)) / (RX * 2));
    const g = c.getContext('2d')!;
    const rg = g.createRadialGradient(S / 2, c.height / 2, 40, S / 2, c.height / 2, S * 0.55);
    rg.addColorStop(0, inner);
    rg.addColorStop(1, outer);
    g.fillStyle = rg;
    g.fillRect(0, 0, S, c.height);
    if (this.fleece) {
      // Vân nỉ thật (Poly Haven "Polar Fleece", CC0) nhân lên màu xanh.
      g.save();
      g.globalCompositeOperation = 'multiply';
      const tile = 256;
      for (let x = 0; x < S; x += tile) for (let y = 0; y < c.height; y += tile) g.drawImage(this.fleece, x, y, tile, tile);
      g.restore();
      g.globalAlpha = 0.12;
      g.fillStyle = inner;
      g.fillRect(0, 0, S, c.height);
      g.globalAlpha = 1;
    } else {
      // Đốm nỉ vẽ giả
      for (let i = 0; i < 6000; i++) {
        g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},.035)`;
        g.fillRect(Math.random() * S, Math.random() * c.height, 2, 2);
      }
    }
    // Toạ độ bàn -> toạ độ ảnh nỉ.
    const at = (v: THREE.Vector3) => [(v.x / (RX * 2) + 0.5) * S, (bj ? (v.z - BJ_Z) / BJ_D : v.z / (RZ * 2) + 0.5) * c.height] as const;
    const unit = S / (RX * 2);
    const line = 'rgba(255,240,205,.5)';
    // Đường viền trong
    g.strokeStyle = line;
    g.lineWidth = 4;
    g.beginPath();
    if (bj) {
      g.ellipse(S / 2, 26, S / 2 - 40, c.height - 66, 0, 0, Math.PI);
      g.closePath();
    } else g.ellipse(S / 2, c.height / 2, S / 2 - 40, c.height / 2 - 40, 0, 0, Math.PI * 2);
    g.stroke();
    // Ô cho từng ghế
    g.lineWidth = 3;
    for (let k = 0; k < n; k++) {
      const [x, y] = at(this.seatPoint(k, n, 0.72));
      g.save();
      g.translate(x, y);
      g.rotate(this.facing(k, n) * -1);
      if (bj) {
        // Vòng đặt cược phía trong, ô bài phía ngoài.
        roundRect(g, -1.15 * unit, -0.68 * unit, 2.3 * unit, 1.36 * unit, 20);
      } else roundRect(g, -1.5 * unit, -0.78 * unit, 3 * unit, 1.56 * unit, 22);
      g.stroke();
      g.restore();
    }
    g.fillStyle = 'rgba(255,240,205,.62)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (bj) {
      // Ô bài nhà cái và luật in trên nỉ, uốn theo cung bàn.
      const [x, y] = at(new THREE.Vector3(0, 0, BJ_DEALER_Z));
      roundRect(g, x - 2 * unit, y - 0.7 * unit, 4 * unit, 1.4 * unit, 20);
      g.stroke();
      arcText(g, 'BLACKJACK ĂN 3 : 2', S / 2, 0, S * 0.35, c.height * 0.5, 25, 800);
      arcText(g, 'Nhà cái rút tới 17 thì dừng', S / 2, 0, S * 0.35, c.height * 0.5 + 34, 20, 600);
    }
    const tex = (this.feltTex = this.table.track(texture(c)));
    this.feltMat.map = tex;
    this.feltMat.needsUpdate = true;
  }

  /** Lá bài ở ghế k quay bao nhiêu để chân lá hướng về người ngồi. */
  private facing(k: number, n: number) {
    const p = this.seatPoint(k, n, 1);
    // Hướng vuông góc với mép bàn thì đẹp hơn hướng về tâm với bàn dẹt; blackjack ngồi quạt quanh nhà cái.
    return this.bj ? Math.atan2(p.x, (p.z - BJ_Z) * 1.1) : -(seatAngle(this.kind, k, n) - Math.PI / 2);
  }

  update(m: TableModel) {
    const t = this.table;
    const n = m.seats.length;
    this.seats = n;
    this.drawFelt(n);
    const now = performance.now();
    const deck = new THREE.Vector3(0, FELT_Y + 0.6, this.bj ? BJ_Z + 0.5 : -RZ * 0.2);
    const seen = new Set<string>();
    this.dyn.clear();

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
        const glow = new THREE.Mesh(this.glows.core.geo, this.glows.core.mat);
        mesh.add(body, faceMesh, glow);
        mesh.position.copy(from);
        mesh.rotation.y = ry;
        t.scene.add(mesh);
        o = { mesh, faceMesh, glow, face, fly: { from: from.clone(), to: to.clone(), t0: now, ry0: ry, ry } };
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
      const mark = face ? m.marks.get(face) : undefined;
      o.glow.visible = !!mark;
      if (mark) {
        o.glow.geometry = this.glows[mark].geo;
        o.glow.material = this.glows[mark].mat;
      }
    };

    m.seats.forEach((s, k) => {
      const ry = this.facing(k, n); // lá bài quay mặt về phía người ngồi ghế đó
      const inward = new THREE.Vector3(-Math.sin(ry), 0, -Math.cos(ry));
      const across = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry)); // từ trái sang phải của người ngồi
      const zone = this.seatPoint(k, n, 0.72);
      const holding = s.me;

      // Bài: các tay xếp cạnh nhau. Ít lá thì đặt rời nhau cho dễ đọc; nhiều lá thì xoè chồng
      // vừa khít bề rộng ô của ghế (không tràn ra ngoài). Lá úp của người khác xếp thành chồng gọn.
      const hands = s.hands.map((h) => h.cards);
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
            .addScaledVector(inward, face && m.dim && m.marks.has(face) ? 0.22 : 0)
            .add(new THREE.Vector3(0, 0.004 + ci * (CARD_T + 0.004), 0));
          placeCard(`s${k}:${hi}:${ci}`, face, pos, ry, deck);
        });
        off += widths[hi] + gapHands;
      });

      // Chip cược: trong ô của ghế, ngay bên phải bài (nhìn từ người ngồi), hơi nhích vào trong.
      const side = holding ? 0 : Math.max(total, CW) / 2;
      if (s.bet > 0) {
        // Blackjack: chip nằm phía trong ô bài (về phía nhà cái), như vòng cược trên bàn thật.
        const spot = this.bj ? zone.clone().addScaledVector(inward, holding ? 0 : 0.95) : zone.clone().addScaledVector(across, holding ? 0 : side + 0.42).addScaledVector(inward, 0.15);
        this.chipStack(s.bet, spot, across);
      }
      if (s.dealer) {
        const d = new THREE.Mesh(this.chipGeo, [this.dealerMat, this.dealerMat, this.dealerMat]);
        d.scale.set(1.15, 1, 1.15);
        d.position.copy(zone).addScaledVector(across, -(side + 0.6)).add(new THREE.Vector3(0, CHIP_H / 2, 0));
        d.rotation.y = ry;
        d.castShadow = true;
        this.dyn.add(d);
      }
    });

    // Giữa bàn: bài chung, bộ vừa đánh, hoặc bài nhà cái
    const row = (cards: (string | null)[], key: string, z: number, y0: number, from: THREE.Vector3) => {
      const cn = cards.length;
      const gap = cn > 6 ? 0.5 : CW + 0.1;
      cards.forEach((face, i) => {
        const up = face && m.dim && m.marks.has(face) ? -0.24 : 0; // so bài: lá trong bộ được làm nổi nhích lên
        placeCard(`${key}:${i}`, face, new THREE.Vector3((i - (cn - 1) / 2) * gap, FELT_Y + y0 + i * 0.004, z + up), 0, from);
      });
    };
    if (m.dealer) row(m.dealer.cards, `d:${m.centerKey}`, BJ_DEALER_Z, 0.006, deck);
    const from = m.centerFrom !== null ? this.seatPoint(m.centerFrom, n, 0.72).add(new THREE.Vector3(0, 0.3, 0)) : deck;
    // Sâm: các bộ trước trong vòng xếp bậc thang phía sau bộ mới nhất, vẫn thấy góc lá.
    const older = m.older.slice(-3);
    older.forEach((cards, i) => row(cards, `o:${cards.join('')}`, 0.3 - (older.length - i) * 0.44, 0.006 + i * 0.05, deck));
    row(m.center, `c:${m.centerKey}`, m.kind === 'sam' ? 0.3 : -0.35, 0.006 + older.length * 0.05, from);
    if (m.pot > 0 && m.kind === 'poker') this.chipStack(m.pot, new THREE.Vector3(0, FELT_Y, 0.75));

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
    this.onPlace?.();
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

/** Chỗ đặt bài của nhà cái (blackjack). */
const BJ_DEALER_Z = BJ_Z + 1.62;

/** Đường viền bàn trên mặt phẳng (x, z), nới ra ngoài `grow`. */
function outline(bj: boolean, grow: number): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  if (!bj) {
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      pts.push(new THREE.Vector2(Math.cos(a) * (RX + grow), Math.sin(a) * (RZ + grow)));
    }
    return pts;
  }
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI;
    pts.push(new THREE.Vector2(Math.cos(a) * (RX + grow), BJ_Z + Math.sin(a) * (BJ_D + grow)));
  }
  if (grow) pts.push(new THREE.Vector2(-RX - grow, BJ_Z - grow), new THREE.Vector2(RX + grow, BJ_Z - grow));
  return pts;
}

/** Tấm phẳng nằm ngang theo đường viền; UV trải đều theo khung bao để dán ảnh nỉ. */
function flat(pts: THREE.Vector2[]): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.y))));
  g.rotateX(-Math.PI / 2);
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) - min.x) / (max.x - min.x);
    uv[i * 2 + 1] = 1 - (pos.getZ(i) - min.z) / (max.z - min.z);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Mép bàn: vành dày giữa hai đường viền, bo cạnh và nhô cao hơn mặt nỉ một chút. */
function ring(outer: THREE.Vector2[], inner: THREE.Vector2[], h: number): THREE.BufferGeometry {
  const up = (pts: THREE.Vector2[]) => pts.map((p) => new THREE.Vector2(p.x, -p.y));
  const shape = new THREE.Shape(up(outer));
  shape.holes.push(new THREE.Path(up(inner)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 3 });
  g.rotateX(-Math.PI / 2);
  // UV theo mét của ExtrudeGeometry quá dày cho vân da: thu lại cho vân to vừa.
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.12, uv.getY(i) * 0.12);
  return g;
}

/** Viết chữ dọc nửa dưới một hình bầu dục tâm (cx, cy). */
function arcText(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, rx: number, ry: number, size: number, weight: number) {
  g.font = `${weight} ${size}px 'Be Vietnam Pro', system-ui, sans-serif`;
  const chars = [...text];
  const widths = chars.map((ch) => g.measureText(ch).width * 1.06);
  let s = -widths.reduce((a, b) => a + b, 0) / 2;
  // Đi dọc cung theo từng bước nhỏ để khoảng cách chữ đều.
  const place = (dist: number) => {
    let a = Math.PI / 2;
    let left = Math.abs(dist);
    const dir = dist < 0 ? 1 : -1;
    while (left > 0) {
      const step = 0.004;
      left -= Math.hypot(rx * Math.sin(a), ry * Math.cos(a)) * step;
      a += dir * step;
    }
    return a;
  };
  chars.forEach((ch, i) => {
    const a = place(s + widths[i] / 2);
    s += widths[i];
    g.save();
    g.translate(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
    g.rotate(Math.atan2(-ry * Math.cos(a), rx * Math.sin(a)));
    g.fillText(ch, 0, 0);
    g.restore();
  });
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
