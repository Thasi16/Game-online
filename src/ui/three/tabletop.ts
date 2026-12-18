/**
 * Khung dùng chung cho các bàn chơi 3D (cờ tướng, sau này cờ vua, bàn bài):
 * trình vẽ WebGL, mặt bàn gỗ, đèn ấm, camera nhìn nghiêng xoay được trong giới hạn,
 * bấm chọn bằng tia (raycast) và vòng lặp vẽ chỉ chạy khi có gì thay đổi.
 */
import * as THREE from 'three';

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
}

/** Mỗi khung hình gọi hàm này; trả về true nếu còn đang chuyển động. */
export type Animator = (now: number) => boolean;

const AZ_LIMIT = 0.6; // ~35° mỗi bên
const POLAR_MIN = 0.3;
const POLAR_MAX = 1.0;
const TAP_SLOP = 7; // px: di chuyển ít hơn thì tính là bấm

export class Tabletop {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
  readonly renderer: THREE.WebGLRenderer;
  readonly raycaster = new THREE.Raycaster();
  readonly target = new THREE.Vector3(0, 0, 0);
  readonly sun: THREE.DirectionalLight;

  /** Góc nhìn gốc (0 = ngồi phía +z, π = ngồi phía −z). */
  baseAzimuth = 0;
  azimuth = 0;
  polar: number;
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
  private press: { id: number; x: number; y: number; az: number; po: number; moved: boolean; touch: boolean } | null = null;

  constructor(
    readonly container: HTMLElement,
    private opts: TabletopOptions,
  ) {
    this.polar = this.defaultPolar = opts.polar ?? 0.68;
    const small = Math.min(screen.width, screen.height) < 700;
    this.renderer = new THREE.WebGLRenderer({ antialias: !small || devicePixelRatio < 2, alpha: false, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 2 : 1.75));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const el = this.renderer.domElement;
    el.style.display = 'block';
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.touchAction = 'pan-y'; // vuốt dọc vẫn cuộn trang trên điện thoại, vuốt ngang để xoay
    container.appendChild(el);

    this.scene.background = new THREE.Color(opts.background ?? 0x2a1d14);
    this.scene.fog = new THREE.Fog(opts.background ?? 0x2a1d14, 26, 60);

    // Ánh sáng: một đèn bán cầu ấm + một đèn chính đổ bóng (ít tốn cho điện thoại).
    this.scene.add(new THREE.HemisphereLight(0xffe9c7, 0x3b2a1c, 1.25));
    const sun = (this.sun = new THREE.DirectionalLight(0xffd9a0, 2.1));
    sun.position.set(-5, 14, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    const s = Math.max(opts.fitWidth, opts.fitDepth) * 0.62;
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 40 });
    sun.shadow.bias = -0.0008;
    sun.shadow.radius = 3;
    this.scene.add(sun);

    if (opts.table !== false) this.addTable();

    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.cancel);
    el.addEventListener('dblclick', this.resetView);
    el.addEventListener('webglcontextlost', (e) => e.preventDefault());

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    this.frame = requestAnimationFrame(this.loop);
  }

  /** Giữ để giải phóng khi gỡ cảnh. */
  track<T extends { dispose(): void }>(x: T): T {
    this.disposables.push(x);
    return x;
  }

  private addTable() {
    const tex = this.track(new THREE.CanvasTexture(walnutCanvas()));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.anisotropy = 4;
    const geo = this.track(new THREE.PlaneGeometry(70, 70));
    const mat = this.track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0 }));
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
    this.polar = this.defaultPolar;
    this.updateCamera();
  };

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
    const az = this.baseAzimuth + this.azimuth;
    // Tìm khoảng cách nhỏ nhất để cả 4 góc bàn (kể cả quân đứng trên) nằm gọn trong khung hình.
    const corners: THREE.Vector3[] = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, fitHeight ?? 0.9]) corners.push(new THREE.Vector3((sx * fitWidth) / 2, y, (sz * fitDepth) / 2));
    const place = (d: number) => {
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
      place(d);
      return corners.every((c) => {
        const p = c.clone().project(cam);
        return Math.abs(p.x) <= 0.97 && Math.abs(p.y) <= 0.97 && p.z < 1;
      });
    };
    let lo = 2;
    let hi = 120;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    place(hi);
    cam.updateProjectionMatrix();
    this.dirty = true;
  }

  private setRay(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
  }

  private down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.press = { id: e.pointerId, x: e.clientX, y: e.clientY, az: this.azimuth, po: this.polar, moved: false, touch: e.pointerType !== 'mouse' };
  };

  private move = (e: PointerEvent) => {
    const p = this.press;
    if (p && p.id === e.pointerId) {
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      if (!p.moved && Math.hypot(dx, dy) > TAP_SLOP) {
        p.moved = true;
        this.renderer.domElement.setPointerCapture(e.pointerId);
      }
      if (p.moved) {
        const w = this.container.clientWidth || 1;
        this.azimuth = THREE.MathUtils.clamp(p.az - (dx / w) * 2.2, -AZ_LIMIT, AZ_LIMIT);
        // Trên điện thoại vuốt dọc dành cho cuộn trang, chỉ chuột mới đổi độ nghiêng.
        if (!p.touch) this.polar = THREE.MathUtils.clamp(p.po - (dy / w) * 2, POLAR_MIN, POLAR_MAX);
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
    const p = this.press;
    this.press = null;
    if (!p || p.id !== e.pointerId) return;
    if (p.moved) {
      this.renderer.domElement.style.cursor = '';
      return;
    }
    this.setRay(e);
    this.onTap?.(this.raycaster, e);
  };

  private cancel = () => {
    this.press = null;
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
    el.removeEventListener('dblclick', this.resetView);
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
    el.remove();
  }
}

/** Hàm làm mượt cho chuyển động. */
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
