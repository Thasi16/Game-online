/**
 * Khung dùng chung cho các bàn chơi 3D (cờ tướng, cờ vua, bàn bài):
 * trình vẽ WebGL, mặt bàn gỗ, ánh sáng (HDRI ở mức đồ họa cao), camera nhìn nghiêng
 * xoay / nghiêng / phóng to được, góc nhìn chọn sẵn, bấm chọn bằng tia (raycast)
 * và vòng lặp vẽ chỉ chạy khi có gì thay đổi.
 */
import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { Quality, TableControls, activeTable, hud } from '../view3d';

export type { Quality };

export interface TabletopOptions {
  /** Kích thước vùng cần nhìn trọn (đơn vị cảnh): rộng theo trục x, sâu theo trục z. */
  fitWidth: number;
  fitDepth: number;
  /** Chiều cao cao nhất cần thấy (quân đứng trên bàn). */
  fitHeight?: number;
  /** Góc nghiêng mặc định tính từ phương thẳng đứng (radian); có thể tính theo tỉ lệ khung. */
  polar?: number | ((aspect: number) => number);
  /** Màu nền phía sau bàn. */
  background?: number;
  /** Vẽ mặt bàn gỗ lớn bên dưới. */
  table?: boolean;
  quality: Quality;
  /** Góc nhìn dọc của camera (độ), có thể tính theo tỉ lệ khung (màn hình dọc cần góc rộng hơn). */
  fov?: number | ((aspect: number) => number);
  /** Các điểm phải nằm trọn trong khung (thay cho 4 góc hình hộp fitWidth × fitDepth). */
  fitPoints?: THREE.Vector3[];
  /** Nghiêng tối đa (radian từ phương thẳng đứng). */
  polarMax?: number;
  /** Các góc nhìn chọn sẵn (mặc định: Nghiêng, Từ trên, Thấp). */
  views?: { name: string; polar: number }[];
  /** Mức cao: thấy căn phòng mờ phía sau (ảnh HDRI) thay vì nền một màu. */
  backdrop?: boolean;
  /** Khoá localStorage để nhớ góc nhìn chọn sẵn đã chọn (giữ khi sang ván / trò khác cùng loại). */
  viewKey?: string;
  /** Khoảng HUD che chỉ tăng, không co lại theo từng lúc (bàn không to nhỏ liên tục khi khung nút đổi cỡ). */
  stickyInsets?: boolean;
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
  /**
   * Nhấn xuống: trả về true nếu điểm nhấn là thứ kéo được (quân, lá bài). Khi đó kéo sẽ di chuyển
   * vật đó (onDragMove / onDragEnd) thay vì xoay camera; nhấn rồi thả tại chỗ vẫn là bấm (onTap).
   */
  onGrab: ((ray: THREE.Raycaster, e: PointerEvent) => boolean) | null = null;
  onDragMove: ((ray: THREE.Raycaster, e: PointerEvent, first: boolean) => void) | null = null;
  onDragEnd: ((ray: THREE.Raycaster | null, e: PointerEvent) => void) | null = null;
  /** Gọi sau mỗi lần camera đổi (xoay, phóng to, đổi cỡ khung). */
  onLayout: (() => void) | null = null;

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
  private grab: { id: number; x: number; y: number; moved: boolean } | null = null;
  /** Khoảng HUD che ở mỗi mép, đang chạy dần tới giá trị đo được để bàn không giật. */
  private ins = { t: 0, r: 0, b: 0, l: 0 };
  private want = { t: 0, r: 0, b: 0, l: 0 };
  private winSize = '';
  private polarMax: number;
  /** Độ nghiêng mặc định đổi theo tỉ lệ khung (màn hình dọc / ngang) cho tới khi người dùng tự nghiêng. */
  private polarFn: ((aspect: number) => number) | null;
  private autoPolar = true;

  constructor(
    readonly container: HTMLElement,
    private opts: TabletopOptions,
  ) {
    this.quality = opts.quality;
    const high = this.quality === 'high';
    const p0 = opts.polar ?? 0.6;
    this.polarFn = typeof p0 === 'function' ? p0 : null;
    this.polar = this.defaultPolar = typeof p0 === 'function' ? p0(1.4) : p0;
    this.polarMax = opts.polarMax ?? POLAR_MAX;
    this.views = opts.views ?? [
      { name: 'Nghiêng', polar: this.defaultPolar },
      { name: 'Từ trên', polar: 0.12 },
      { name: 'Thấp', polar: 0.88 },
    ];
    this.ins = { t: hud.t, r: hud.r, b: hud.b, l: hud.l };
    this.want = { ...this.ins };
    if (opts.viewKey) {
      try {
        const v = Number(localStorage.getItem(opts.viewKey));
        if (Number.isInteger(v) && v > 0 && v < this.views.length) {
          this.view = v;
          this.polar = this.views[v].polar;
          this.autoPolar = false;
        }
      } catch {
        // bỏ qua
      }
    }
    // Cảnh là con của camera được vẽ theo camera (bài cầm trên tay).
    this.scene.add(this.camera);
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
    // Cảnh chiếm toàn màn hình nên mọi cử chỉ chạm đều dành cho cảnh (xoay, nghiêng, chụm để phóng to).
    el.style.touchAction = 'none';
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
    if (high) this.loadEnvironment(!!opts.backdrop);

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
    hud.listeners.add(this.hudChanged);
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

  private loadEnvironment(backdrop: boolean) {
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
        if (backdrop) {
          // Căn phòng phía sau bàn, làm mờ và tối đi để không giành sự chú ý.
          this.scene.background = env;
          this.scene.backgroundBlurriness = 0.35;
          this.scene.backgroundIntensity = 0.35;
          this.scene.fog = null;
        }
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

  /** Về góc nhìn ban đầu của góc nhìn chọn sẵn đang dùng (bỏ xoay, phóng to). */
  resetView = () => {
    this.autoPolar = this.view === 0;
    this.azimuth = 0;
    this.zoom = 1;
    this.polar = this.views[this.view]?.polar ?? this.defaultPolar;
    this.updateCamera();
    this.notify();
  };

  /** Chuyển sang góc nhìn chọn sẵn tiếp theo (Nghiêng → Từ trên → Thấp). */
  nextView() {
    this.autoPolar = this.view === this.views.length - 1;
    this.view = (this.view + 1) % this.views.length;
    if (this.opts.viewKey)
      try {
        localStorage.setItem(this.opts.viewKey, String(this.view));
      } catch {
        // bỏ qua
      }
    this.polar = this.views[this.view].polar;
    this.azimuth = 0;
    this.updateCamera();
    this.notify();
  }

  private hudChanged = () => {
    const size = `${innerWidth}x${innerHeight}`;
    const reset = size !== this.winSize;
    this.winSize = size;
    for (const k of ['t', 'r', 'b', 'l'] as const)
      this.want[k] = this.opts.stickyInsets && !reset ? Math.max(this.want[k], hud[k]) : hud[k];
    this.animate(this.insetStep);
  };

  private insetStep = (): boolean => {
    let busy = false;
    for (const k of ['t', 'r', 'b', 'l'] as const) {
      const d = this.want[k] - this.ins[k];
      if (Math.abs(d) > 0.5) {
        this.ins[k] += d * 0.22;
        busy = true;
      } else this.ins[k] = this.want[k];
    }
    this.updateCamera();
    return busy;
  };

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
    this.updateCamera();
  }

  /** Vùng còn trống giữa các lớp HUD (px). */
  private safeRect() {
    const W = this.container.clientWidth || 1;
    const H = this.container.clientHeight || 1;
    const i = this.ins;
    // HUD chỉ tính khi khung 3D phủ cả cửa sổ (toàn màn hình).
    const full = W >= innerWidth - 2 && H >= innerHeight - 2;
    // Khoảng chừa thêm cho hàng nút, tên người chơi, quân bị ăn: đặt trong CSS (--pad-t, --pad-b) theo cỡ màn hình.
    const cs = getComputedStyle(this.container);
    const padT = full ? parseFloat(cs.getPropertyValue('--pad-t')) || 0 : 0;
    const padB = full ? parseFloat(cs.getPropertyValue('--pad-b')) || 0 : 0;
    const t = full ? i.t : 0;
    const b = full ? i.b : 0;
    const l = full ? i.l : 0;
    const r = full ? i.r : 0;
    const top = t + padT;
    const padX = full ? parseFloat(cs.getPropertyValue('--pad-x')) || 0 : 0;
    const w = Math.max(120, W - l - r - 2 * padX);
    const h = Math.max(120, H - top - b - padB);
    return { W, H, x: l + padX, y: top, w, h, pad: { x: padX, t: padT, b: padB } };
  }

  /** Vùng trống giữa các thanh công cụ (kể cả phần chừa quanh bàn), theo toạ độ màn hình chuẩn hoá -1..1. */
  safeNdc() {
    const s = this.safeRect();
    return {
      left: ((s.x - s.pad.x) / s.W) * 2 - 1,
      right: ((s.x + s.w + s.pad.x) / s.W) * 2 - 1,
      top: 1 - ((s.y - s.pad.t) / s.H) * 2,
      bottom: 1 - ((s.y + s.h + s.pad.b) / s.H) * 2,
    };
  }

  private updateCamera() {
    const { fitWidth, fitDepth, fitHeight } = this.opts;
    const cam = this.camera;
    const s = this.safeRect();
    cam.aspect = s.w / s.h;
    if (this.polarFn) {
      this.defaultPolar = this.polarFn(cam.aspect);
      if (this.views[0]) this.views[0].polar = this.defaultPolar;
      if (this.autoPolar && this.view === 0) this.polar = this.defaultPolar;
    }
    const fov = this.opts.fov;
    cam.fov = typeof fov === 'function' ? fov(cam.aspect) : (fov ?? 24);
    cam.clearViewOffset();
    // Tìm khoảng cách nhỏ nhất để cả bàn (kể cả quân đứng trên) nằm gọn trong vùng trống,
    // tính ở góc nhìn thẳng (không xoay) để xoay ngang không làm bàn to nhỏ thất thường.
    let points = this.opts.fitPoints;
    if (!points) {
      points = [];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, fitHeight ?? 0.9]) points.push(new THREE.Vector3((sx * fitWidth) / 2, y, (sz * fitDepth) / 2));
    }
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
    const p = new THREE.Vector3();
    const fits = (d: number) => {
      place(d, 0);
      return points!.every((c) => {
        p.copy(c).project(cam);
        return Math.abs(p.x) <= 0.97 && Math.abs(p.y) <= 0.97 && p.z < 1;
      });
    };
    let lo = 1;
    let hi = 200;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    place(hi * this.zoom, this.baseAzimuth + this.azimuth);
    // Khung vẽ là cả cửa sổ, nhưng tâm và tỉ lệ tính theo vùng trống: bàn nằm giữa phần không bị HUD che.
    cam.setViewOffset(s.w, s.h, -s.x, -s.y, s.W, s.H);
    cam.updateMatrixWorld();
    this.dirty = true;
    this.onLayout?.();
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
    if (this.grab) return;
    if (this.pointers.size === 0 && this.onGrab) {
      this.setRay(e);
      if (this.onGrab(this.raycaster, e)) {
        this.grab = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
        this.renderer.domElement.setPointerCapture(e.pointerId);
        return;
      }
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    // Ngón thứ hai: bắt đầu lại cử chỉ (chụm để phóng to, kéo dọc hai ngón để nghiêng).
    this.startGesture(e.pointerType !== 'mouse');
  };

  private move = (e: PointerEvent) => {
    const gr = this.grab;
    if (gr) {
      if (e.pointerId !== gr.id) return;
      const first = !gr.moved && Math.hypot(e.clientX - gr.x, e.clientY - gr.y) > TAP_SLOP;
      if (first) gr.moved = true;
      if (gr.moved) {
        this.setRay(e);
        this.onDragMove?.(this.raycaster, e, first);
        this.renderer.domElement.style.cursor = 'grabbing';
        this.dirty = true;
      }
      return;
    }
    const pt = this.pointers.get(e.pointerId);
    const g = this.gesture;
    if (pt && g) {
      pt.x = e.clientX;
      pt.y = e.clientY;
      const w = this.container.clientWidth || 1;
      if (this.pointers.size >= 2) {
        this.autoPolar = false;
        const two = this.twoFinger();
        this.zoom = THREE.MathUtils.clamp(g.zoom * (g.dist / two.dist), ZOOM_MIN, 1);
        this.polar = THREE.MathUtils.clamp(g.po - ((two.cy - g.cy) / w) * 2, POLAR_MIN, this.polarMax);
        this.updateCamera();
        return;
      }
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (!g.moved && Math.hypot(dx, dy) > TAP_SLOP) {
        g.moved = true;
        this.autoPolar = false;
        this.renderer.domElement.setPointerCapture(e.pointerId);
      }
      if (g.moved) {
        this.azimuth = g.az - (dx / w) * 2.6;
        this.polar = THREE.MathUtils.clamp(g.po - (dy / w) * 2, POLAR_MIN, this.polarMax);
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
    const gr = this.grab;
    if (gr) {
      if (e.pointerId !== gr.id) return;
      this.grab = null;
      this.renderer.domElement.style.cursor = '';
      this.setRay(e);
      if (gr.moved) this.onDragEnd?.(this.raycaster, e);
      else {
        this.onDragEnd?.(null, e);
        this.onTap?.(this.raycaster, e);
      }
      this.dirty = true;
      return;
    }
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
    if (this.grab?.id === e.pointerId) {
      this.grab = null;
      this.onDragEnd?.(null, e);
      return;
    }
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
    hud.listeners.delete(this.hudChanged);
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
