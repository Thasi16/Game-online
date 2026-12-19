/**
 * Khung dùng chung cho các bàn chơi 3D (cờ tướng, cờ vua, bàn bài):
 * trình vẽ WebGL, mặt bàn gỗ, ánh sáng (HDRI ở mức đồ họa cao), camera nhìn nghiêng
 * xoay / nghiêng / phóng to được, góc nhìn chọn sẵn, bấm chọn bằng tia (raycast)
 * và vòng lặp vẽ chỉ chạy khi có gì thay đổi.
 */
import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { Quality, TableControls, activeTable } from '../view3d';

export type { Quality };

export interface TabletopOptions {
  /** Kích thước vùng cần nhìn trọn (đơn vị cảnh): rộng theo trục x, sâu theo trục z. */
  fitWidth: number;
  fitDepth: number;
  /** Chiều cao cao nhất cần thấy (quân đứng trên bàn). */
  fitHeight?: number;
  /** Góc nghiêng mặc định tính từ phương thẳng đứng (radian). */
  polar?: number;
  /** Màu nền phía sau bàn. */
  background?: number;
  /** Vẽ mặt bàn gỗ lớn bên dưới. */
  table?: boolean;
  quality: Quality;
}

/** Mỗi khung hình gọi hàm này; trả về true nếu còn đang chuyển động. */
export type Animator = (now: number) => boolean;

const POLAR_MIN = 0.04; // gần như nhìn thẳng từ trên xuống
const POLAR_MAX = 0.92; // không cho nằm rạp quá, khó đọc
const ZOOM_MIN = 0.42; // phóng to tối đa (tỉ lệ khoảng cách so với vừa khung)
const TAP_SLOP = 7; // px: di chuyển ít hơn thì tính là bấm

/** Đường dẫn tới tài nguyên 3D (ảnh, mô hình) trong thư mục public/3d. */
export const asset = (p: string) => `${import.meta.env.BASE_URL}3d/${p}`;

export class Tabletop implements TableControls {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(24, 1, 0.1, 300);
  readonly renderer: THREE.WebGLRenderer;
  readonly raycaster = new THREE.Raycaster();
  readonly target = new THREE.Vector3(0, 0, 0);
  readonly sun: THREE.DirectionalLight;
  readonly quality: Quality;

  /** Góc nhìn gốc (0 = ngồi phía +z, π = ngồi phía −z). */
  baseAzimuth = 0;
  azimuth = 0;
  polar: number;
  zoom = 1;
  /** Các góc nhìn chọn sẵn: tên và độ nghiêng. */
  readonly views: { name: string; polar: number }[];
  view = 0;
  private defaultPolar: number;

  /** Gọi khi người dùng bấm (không kéo) vào cảnh. */
  onTap: ((ray: THREE.Raycaster, e: PointerEvent) => void) | null = null;
  /** Gọi khi rê chuột: trả về kiểu con trỏ. */
  onHover: ((ray: THREE.Raycaster) => string) | null = null;

  private animators = new Set<Animator>();
  private dirty = true;
  private frame = 0;
  private resizeObs: ResizeObserver;
  private disposables: { dispose(): void }[] = [];
  private pointers = new Map<number, { x: number; y: number; type: string }>();
  private gesture: {
    x: number;
    y: number;
    az: number;
    po: number;
    zoom: number;
    moved: boolean;
    touch: boolean;
    /** Hai ngón: khoảng cách và tâm lúc bắt đầu. */
    dist: number;
    cy: number;
  } | null = null;
  private loader = new THREE.TextureLoader();

  constructor(
    readonly container: HTMLElement,
    private opts: TabletopOptions,
  ) {
    this.quality = opts.quality;
    const high = this.quality === 'high';
    this.polar = this.defaultPolar = opts.polar ?? 0.6;
    this.views = [
      { name: 'Nghiêng', polar: this.defaultPolar },
      { name: 'Từ trên', polar: 0.12 },
      { name: 'Thấp', polar: 0.88 },
    ];
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: high ? 'default' : 'low-power' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, high ? 2 : 1.25));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = high;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const el = this.renderer.domElement;
    el.style.display = 'block';
    el.style.width = '100%';
    el.style.height = '100%';
    // Vuốt dọc một ngón vẫn cuộn trang trên điện thoại; vuốt ngang để xoay, chụm hai ngón để phóng to.
    el.style.touchAction = 'pan-y';
    container.appendChild(el);

    const bg = opts.background ?? 0x22170f;
    this.scene.background = new THREE.Color(bg);
    this.scene.fog = new THREE.Fog(bg, 45, 110);

    // Ánh sáng: đèn bán cầu ấm + một đèn chính. Mức cao thêm HDRI cho phản chiếu thật và bóng mềm.
    const hemi = new THREE.HemisphereLight(0xffe9c7, 0x3b2a1c, high ? 0.55 : 1.3);
    this.scene.add(hemi);
    const sun = (this.sun = new THREE.DirectionalLight(0xffd9a0, high ? 2.2 : 2.0));
    sun.position.set(-5, 14, 7);
    sun.castShadow = high;
    sun.shadow.mapSize.set(2048, 2048);
    const s = Math.max(opts.fitWidth, opts.fitDepth) * 0.62;
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 40 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 6;
    sun.shadow.blurSamples = 16;
    this.scene.add(sun);
    if (high) this.loadEnvironment();

    if (opts.table !== false) this.addTable();

    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.cancel);
    el.addEventListener('pointerleave', this.leave);
    el.addEventListener('dblclick', this.resetView);
    el.addEventListener('wheel', this.wheel, { passive: false });
    el.addEventListener('webglcontextlost', (e) => e.preventDefault());

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    this.frame = requestAnimationFrame(this.loop);
    activeTable.current = this;
    this.notify();
  }

  /** Giữ để giải phóng khi gỡ cảnh. */
  track<T extends { dispose(): void }>(x: T): T {
    this.disposables.push(x);
    return x;
  }

  /** Tải một ảnh vân (webp trong public/3d/tex); cảnh tự vẽ lại khi ảnh về. */
  texture(name: string, o: { color?: boolean; repeat?: number } = {}): THREE.Texture {
    const t = this.track(
      this.loader.load(asset(`tex/${name}.webp`), () => this.invalidate()),
    );
    if (o.color !== false) t.colorSpace = THREE.SRGBColorSpace;
    if (o.repeat) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(o.repeat, o.repeat);
    }
    t.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    return t;
  }

  /** Tải ảnh (để vẽ lên canvas), null nếu lỗi. */
  image(name: string): Promise<HTMLImageElement | null> {
    return new Promise((ok) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => ok(null);
      img.src = asset(`tex/${name}.webp`);
    });
  }

  private loadEnvironment() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    new EXRLoader().load(
      asset('apartment.exr'),
      (tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        const env = this.track(pmrem.fromEquirectangular(tex).texture);
        tex.dispose();
        pmrem.dispose();
        this.scene.environment = env;
        this.scene.environmentIntensity = 0.75;
        this.invalidate();
      },
      undefined,
      () => pmrem.dispose(),
    );
  }

  private addTable() {
    const high = this.quality === 'high';
    const tex = high ? this.texture('dark_wood_diff', { repeat: 6 }) : this.track(new THREE.CanvasTexture(walnutCanvas()));
    if (!high) {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(3, 3);
    }
    const geo = this.track(new THREE.PlaneGeometry(70, 70));
    const mat = this.track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0, color: high ? 0xb08870 : 0xffffff }));
    const table = new THREE.Mesh(geo, mat);
    table.rotation.x = -Math.PI / 2;
    table.receiveShadow = true;
    this.scene.add(table);
  }

  setFlipped(flipped: boolean) {
    const base = flipped ? Math.PI : 0;
    if (base !== this.baseAzimuth) {
      this.baseAzimuth = base;
      this.azimuth = 0;
      this.updateCamera();
    }
  }

  resetView = () => {
    this.azimuth = 0;
    this.zoom = 1;
    this.view = 0;
    this.polar = this.defaultPolar;
    this.updateCamera();
    this.notify();
  };

  /** Chuyển sang góc nhìn chọn sẵn tiếp theo (Nghiêng → Từ trên → Thấp). */
  nextView() {
    this.view = (this.view + 1) % this.views.length;
    this.polar = this.views[this.view].polar;
    this.azimuth = 0;
    this.updateCamera();
    this.notify();
  }

  zoomBy(f: number) {
    this.zoom = THREE.MathUtils.clamp(this.zoom * f, ZOOM_MIN, 1);
    this.updateCamera();
  }

  private notify() {
    for (const l of activeTable.listeners) l();
  }

  invalidate() {
    this.dirty = true;
  }

  animate(a: Animator) {
    this.animators.add(a);
  }

  private resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.updateCamera();
  }

  private updateCamera() {
    const { fitWidth, fitDepth, fitHeight } = this.opts;
    const cam = this.camera;
    // Tìm khoảng cách nhỏ nhất để cả 4 góc bàn (kể cả quân đứng trên) nằm gọn trong khung hình,
    // tính ở góc nhìn thẳng (không xoay) để xoay ngang không làm bàn to nhỏ thất thường.
    const corners: THREE.Vector3[] = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, fitHeight ?? 0.9]) corners.push(new THREE.Vector3((sx * fitWidth) / 2, y, (sz * fitDepth) / 2));
    const place = (d: number, az: number) => {
      cam.position.set(
        this.target.x + d * Math.sin(this.polar) * Math.sin(az),
        this.target.y + d * Math.cos(this.polar),
        this.target.z + d * Math.sin(this.polar) * Math.cos(az),
      );
      cam.lookAt(this.target);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
    };
    const fits = (d: number) => {
      place(d, 0);
      return corners.every((c) => {
        const p = c.clone().project(cam);
        return Math.abs(p.x) <= 0.97 && Math.abs(p.y) <= 0.97 && p.z < 1;
      });
    };
    let lo = 2;
    let hi = 200;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    place(hi * this.zoom, this.baseAzimuth + this.azimuth);
    this.dirty = true;
  }

  private setRay(e: { clientX: number; clientY: number }) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
  }

  private twoFinger() {
    const [a, b] = [...this.pointers.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, cy: (a.y + b.y) / 2 };
  }

  private startGesture(touch: boolean) {
    const [p] = [...this.pointers.values()];
    const two = this.pointers.size >= 2 ? this.twoFinger() : { dist: 1, cy: p.y };
    this.gesture = { x: p.x, y: p.y, az: this.azimuth, po: this.polar, zoom: this.zoom, moved: this.pointers.size >= 2, touch, ...two };
  }

  private down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    // Ngón thứ hai: bắt đầu lại cử chỉ (chụm để phóng to, kéo dọc hai ngón để nghiêng).
    this.startGesture(e.pointerType !== 'mouse');
  };

  private move = (e: PointerEvent) => {
    const pt = this.pointers.get(e.pointerId);
    const g = this.gesture;
    if (pt && g) {
      pt.x = e.clientX;
      pt.y = e.clientY;
      const w = this.container.clientWidth || 1;
      if (this.pointers.size >= 2) {
        const two = this.twoFinger();
        this.zoom = THREE.MathUtils.clamp(g.zoom * (g.dist / two.dist), ZOOM_MIN, 1);
        this.polar = THREE.MathUtils.clamp(g.po - ((two.cy - g.cy) / w) * 2, POLAR_MIN, POLAR_MAX);
        this.updateCamera();
        return;
      }
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (!g.moved && Math.hypot(dx, dy) > TAP_SLOP) {
        g.moved = true;
        this.renderer.domElement.setPointerCapture(e.pointerId);
      }
      if (g.moved) {
        this.azimuth = g.az - (dx / w) * 2.6;
        // Trên điện thoại vuốt dọc một ngón dành cho cuộn trang; chuột kéo dọc để nghiêng.
        if (!g.touch) this.polar = THREE.MathUtils.clamp(g.po - (dy / w) * 2, POLAR_MIN, POLAR_MAX);
        this.updateCamera();
        this.renderer.domElement.style.cursor = 'grabbing';
      }
      return;
    }
    if (e.pointerType === 'mouse' && this.onHover) {
      this.setRay(e);
      this.renderer.domElement.style.cursor = this.onHover(this.raycaster);
    }
  };

  private up = (e: PointerEvent) => {
    const g = this.gesture;
    const was = this.pointers.size;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size > 0) {
      // Nhấc một trong hai ngón: tiếp tục với ngón còn lại nhưng không tính là bấm.
      this.startGesture(true);
      this.gesture!.moved = true;
      return;
    }
    this.gesture = null;
    if (!g) return;
    if (g.moved || was > 1) {
      this.renderer.domElement.style.cursor = '';
      return;
    }
    this.setRay(e);
    this.onTap?.(this.raycaster, e);
  };

  private cancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size === 0) this.gesture = null;
  };

  private leave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && !this.gesture) this.renderer.domElement.style.cursor = '';
  };

  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    this.zoomBy(Math.exp(e.deltaY * 0.0012));
  };

  private loop = (now: number) => {
    this.frame = requestAnimationFrame(this.loop);
    let busy = false;
    for (const a of this.animators) {
      if (a(now)) busy = true;
      else this.animators.delete(a);
    }
    if (busy || this.dirty) {
      this.dirty = false;
      this.renderer.render(this.scene, this.camera);
    }
  };

  dispose() {
    cancelAnimationFrame(this.frame);
    this.resizeObs.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.down);
    el.removeEventListener('pointermove', this.move);
    el.removeEventListener('pointerup', this.up);
    el.removeEventListener('pointercancel', this.cancel);
    el.removeEventListener('pointerleave', this.leave);
    el.removeEventListener('dblclick', this.resetView);
    el.removeEventListener('wheel', this.wheel);
    for (const d of this.disposables) d.dispose();
    this.scene.environment = null;
    this.renderer.dispose();
    el.remove();
    if (activeTable.current === this) {
      activeTable.current = null;
      this.notify();
    }
  }
}

export const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** Vân gỗ óc chó sẫm cho mặt bàn lớn (vẽ bằng canvas, không cần tải ảnh). */
function walnutCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5a3a24';
  g.fillRect(0, 0, 512, 512);
  woodGrain(g, 512, 512, ['#4a2e1b', '#6b4529', '#553620', '#71492b'], 0.5, 11);
  return c;
}

/** Vẽ vân gỗ chạy ngang lên canvas: nhiều sọc mảnh lượn sóng. */
export function woodGrain(g: CanvasRenderingContext2D, w: number, h: number, colors: string[], alpha: number, seed: number) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.save();
  g.globalAlpha = alpha;
  for (let i = 0; i < 140; i++) {
    const y0 = rnd() * h;
    const amp = 2 + rnd() * 6;
    const freq = 0.004 + rnd() * 0.012;
    const ph = rnd() * 6.28;
    g.strokeStyle = colors[Math.floor(rnd() * colors.length)];
    g.lineWidth = 0.6 + rnd() * 2.2;
    g.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const y = y0 + Math.sin(x * freq + ph) * amp;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  g.restore();
}
