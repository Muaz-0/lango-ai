// Santa Lango in real 3D (three.js, web). Everything is built from geometry in code: no model file to
// download. One scene holds Santa and, for the goodbye, the snowy night, his sleigh, the reindeer and the
// bag. A single frame loop poses him from his state (idle, talking, listening, thinking, laughing) and,
// during the goodbye, from a timeline.
// The loop stops when the page is hidden and when the world is disposed. Nothing here touches React.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type Mood = 'idle' | 'speaking' | 'listening' | 'thinking' | 'happy';
export type Note = { label: string; text: string; color: string };
export type WorldOptions = {
  canvas: HTMLCanvasElement;
  reduced: boolean;
  /** 0..1: how open the mouth should be right now (from the real audio position). */
  mouth: () => number;
  onFade?: (v: number) => void;
  onCaption?: (c: 'pack' | 'fly' | null) => void;
  onFarewellDone?: () => void;
  /** The browser took the 3D drawing surface away (it can, on a phone short of memory). */
  onLost?: () => void;
};

const RED = 0xa30b20;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const ease = (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
/** 0 before a, 1 after b, eased between. */
const span = (t: number, a: number, b: number) => ease((t - a) / (b - a));

function mat(color: number, o: Partial<THREE.MeshPhysicalMaterialParameters> = {}) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.7, ...o });
}

/** Lumpy fur: many small soft balls along a ring or a patch, drawn in one call. */
function fur(points: THREE.Vector3[], r: number, material: THREE.Material) {
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), material, points.length);
  const m = new THREE.Matrix4();
  points.forEach((p, i) => {
    const s = r * (0.8 + ((i * 37) % 10) / 25);
    m.compose(p, new THREE.Quaternion(), new THREE.Vector3(s, s, s));
    mesh.setMatrixAt(i, m);
  });
  return mesh;
}
const ring = (radius: number, y: number, n: number, squashZ = 1) =>
  Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * radius, y + Math.sin(i * 2.3) * 0.01, Math.sin(a) * radius * squashZ); });

function glowTexture(inner: string, outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner); grad.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.35)')); grad.addColorStop(1, outer);
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function noteTexture(n: Note) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 224;
  const g = c.getContext('2d')!;
  g.shadowColor = n.color; g.shadowBlur = 26;
  g.fillStyle = 'rgba(18,22,60,0.92)'; g.strokeStyle = n.color; g.lineWidth = 6;
  g.beginPath(); g.roundRect(28, 28, 456, 168, 34); g.fill(); g.stroke();
  g.shadowBlur = 0;
  g.fillStyle = n.color; g.font = '700 30px Poppins, Arial, sans-serif'; g.fillText(n.label.toUpperCase(), 58, 82);
  g.fillStyle = '#FFFFFF'; g.font = '600 34px Poppins, Arial, sans-serif';
  // Two lines at most, cut with an ellipsis.
  const words = n.text.split(/\s+/); const rows: string[] = [''];
  for (const w of words) {
    const tryRow = (rows[rows.length - 1] + ' ' + w).trim();
    if (g.measureText(tryRow).width <= 400) rows[rows.length - 1] = tryRow;
    else if (rows.length < 2) rows.push(w);
    else { rows[1] = rows[1].replace(/\s*\S*$/, '') + '…'; break; }
  }
  rows.forEach((r, i) => g.fillText(r, 58, 128 + i * 42));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class SantaWorld {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 0.1, 400);
  private clock = new THREE.Clock();
  private raf = 0;
  private disposed = false;
  private o: WorldOptions;

  // Santa's parts
  private santa = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private mouthMesh!: THREE.Mesh;
  private eyes: THREE.Mesh[] = [];
  private brows: THREE.Mesh[] = [];
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private foreL = new THREE.Group();
  private foreR = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private hatTip = new THREE.Group();
  private sparkles!: THREE.Points;

  // State
  mood: Mood = 'idle';
  laughing = false;
  private yaw = 0; // from dragging
  private yawVel = 0;
  private pose = { lean: 0, tilt: 0, look: 0, brow: 0, laugh: 0, talk: 0, wave: 0, think: 0, listen: 0 };
  private born = 0;
  private nextBlink = 2;
  private blink = 0;

  // Goodbye
  private mode: 'talk' | 'farewell' = 'talk';
  private t0 = 0;
  private env = new THREE.Group();
  private rig = new THREE.Group(); // sleigh + reindeer (+ Santa and bag once aboard)
  private bag = new THREE.Group();
  private bagMouth!: THREE.Mesh;
  private bagLight = new THREE.PointLight(0xffc94a, 0, 6);
  private deer: { g: THREE.Group; legs: THREE.Group[] }[] = [];
  private notes: { s: THREE.Sprite; from: THREE.Vector3; at: number }[] = [];
  private trail!: THREE.Points;
  private trailPos!: Float32Array;
  private trailAge!: Float32Array;
  private trailHead = 0;
  private snow!: THREE.Points;
  private doneSent = false;
  private caption: 'pack' | 'fly' | null = null;

  constructor(o: WorldOptions) {
    this.o = o;
    // Phone screens are dense: 1.5 device pixels per point is sharp enough, and smoothing edges is only
    // worth its cost on screens that are not dense.
    const dpr = window.devicePixelRatio || 1;
    this.renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: dpr < 2, alpha: true, powerPreference: 'high-performance' });
    this.ratio = Math.min(dpr, 1.5);
    this.renderer.setPixelRatio(this.ratio);
    o.canvas.addEventListener('webglcontextlost', this.onLost);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Soft studio reflections, so velvet, gold and eyes catch the light.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envTarget = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = 0.38;
    pmrem.dispose();
    room.traverse((x) => { const m = x as THREE.Mesh; m.geometry?.dispose?.(); (m.material as THREE.Material | undefined)?.dispose?.(); });

    // Warm key light, cool rim light from behind, soft fill.
    const key = new THREE.DirectionalLight(0xffe2b8, 1.9); key.position.set(3, 5, 6); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fb5ff, 2.2); rim.position.set(-4, 4, -5); this.scene.add(rim);
    this.scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x2a1a3a, 0.7));

    this.buildSanta();
    this.scene.add(this.santa);
    // His real size, measured, so the camera can keep all of him (hat and waving hand) in view.
    const size = new THREE.Box3().setFromObject(this.santa);
    this.tall = size.max.y + 0.25; this.midY = this.tall / 2;
    this.buildChair();
    this.scene.add(this.chair);
    this.tall = Math.max(this.tall, new THREE.Box3().setFromObject(this.chair).max.y + 0.15); this.midY = this.tall / 2; // the chair back is the tallest thing
    this.buildSparkles();
    this.camera.position.set(0, 1.55, 7.2);
    this.camera.lookAt(0, 1.25, 0);
    // Prepare the materials now, so that work does not eat the first moments of his entrance.
    this.renderer.compile(this.scene, this.camera);
    this.born = performance.now() / 1000;
    document.addEventListener('visibilitychange', this.onVisible);
    this.loop();
  }

  /* ---------------------------------------------------------------- */
  /* Building Santa                                                    */
  /* ---------------------------------------------------------------- */
  private buildSanta() {
    const velvet = mat(RED, { roughness: 0.92, sheen: 0.55, sheenColor: new THREE.Color(0xff5a6a), sheenRoughness: 0.5 });
    const velvetDark = mat(0x7d0818, { roughness: 0.92, sheen: 0.5, sheenColor: new THREE.Color(0xff5a6a), sheenRoughness: 0.5 });
    const white = mat(0xffffff, { roughness: 1, sheen: 0.6, sheenColor: new THREE.Color(0xdfe8ff) });
    const skin = mat(0xf3b592, { roughness: 0.55, clearcoat: 0.15 });
    const black = mat(0x15161c, { roughness: 0.35, clearcoat: 0.6 });
    const gold = mat(0xf5b400, { roughness: 0.22, metalness: 1 });
    const S = this.santa;

    // Boots and legs
    for (const [leg, x] of [[this.legL, -0.32], [this.legR, 0.32]] as const) {
      leg.position.set(x, 0.62, 0);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.28, 6, 14), velvetDark); thigh.position.y = -0.2; leg.add(thigh);
      const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.16, 6, 14), black); boot.position.y = -0.48; leg.add(boot);
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 14), black); toe.scale.set(1, 0.7, 1.45); toe.position.set(0, -0.56, 0.14); leg.add(toe);
      leg.add(fur(ring(0.215, -0.33, 14), 0.06, white));
      S.add(leg);
    }

    // Torso: a round velvet coat, belt, fur trim
    this.torso.position.y = 0.55;
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.9, 40, 32), velvet); belly.scale.set(1, 1.02, 0.92); belly.position.y = 0.72; this.torso.add(belly);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.66, 32, 24), velvet); chest.scale.set(1.05, 0.9, 0.9); chest.position.y = 1.28; this.torso.add(chest);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.885, 0.085, 14, 60), black); belt.rotation.x = Math.PI / 2; belt.scale.set(1, 0.92, 1); belt.position.y = 0.66; this.torso.add(belt);
    const buckle = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.035, 10, 4), gold); buckle.rotation.z = Math.PI / 4; buckle.position.set(0, 0.66, 0.86); buckle.scale.set(1.15, 1.15, 1); this.torso.add(buckle);
    this.torso.add(fur(ring(0.8, 0.1, 44, 0.92), 0.105, white)); // hem
    // The white fur strip down the front of the coat
    this.torso.add(fur(Array.from({ length: 12 }, (_, i) => { const y = 0.16 + i * 0.105; const r = Math.sqrt(Math.max(0, 0.81 - (y - 0.72) ** 2)) * 0.93; return new THREE.Vector3(0, y, (y > 1.1 ? 0.6 : r) + 0.01); }), 0.085, white));
    this.torso.add(fur(ring(0.42, 1.72, 22), 0.1, white)); // collar
    // Buttons
    for (const y of [1.0, 1.28]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), gold); b.position.set(0, y, y > 1.1 ? 0.7 : 0.87); this.torso.add(b); }
    S.add(this.torso);

    // Arms: shoulder group -> upper arm, forearm group -> cuff and mitten
    for (const [arm, fore, side] of [[this.armL, this.foreL, -1], [this.armR, this.foreR, 1]] as const) {
      arm.position.set(side * 0.72, 1.48, 0);
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.36, 6, 14), velvet); upper.position.y = -0.3; arm.add(upper);
      fore.position.y = -0.58;
      const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.3, 6, 14), velvet); lower.position.y = -0.22; fore.add(lower);
      fore.add(fur(ring(0.19, -0.44, 12), 0.07, white));
      const mitt = new THREE.Mesh(new THREE.SphereGeometry(0.19, 18, 14), black); mitt.scale.set(1, 1.15, 0.9); mitt.position.y = -0.62; fore.add(mitt);
      const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), black); thumb.position.set(-side * 0.14, -0.56, 0.08); fore.add(thumb);
      arm.add(fore);
      this.torso.add(arm);
    }

    // Head
    const H = this.head; H.position.y = 2.18;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.52, 36, 28), skin); skull.scale.set(1, 1.02, 0.98); H.add(skull);
    for (const x of [-0.5, 0.5]) { const ear = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), skin); ear.position.set(x, 0, 0); ear.scale.set(0.6, 1, 0.8); H.add(ear); }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.115, 20, 16), mat(0xe58d7c, { roughness: 0.4, clearcoat: 0.4 })); nose.position.set(0, -0.02, 0.52); H.add(nose);
    for (const x of [-0.27, 0.27]) { const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), mat(0xf09a8a, { roughness: 0.6 })); cheek.position.set(x, -0.09, 0.4); cheek.scale.set(1, 0.8, 0.6); H.add(cheek); }
    // Eyes with a highlight, and eyebrows
    for (const x of [-0.19, 0.19]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.062, 18, 14), mat(0x1a1c2c, { roughness: 0.1, clearcoat: 1 })); eye.position.set(x, 0.12, 0.47); H.add(eye); this.eyes.push(eye);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })); glint.position.set(0.02, 0.025, 0.05); eye.add(glint);
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.14, 4, 10), white); brow.rotation.z = Math.PI / 2 + (x < 0 ? -0.18 : 0.18); brow.position.set(x * 1.05, 0.27, 0.46); H.add(brow); this.brows.push(brow);
    }
    // Mouth (dark, opens with the voice) behind the moustache
    this.mouthMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 14), mat(0x5a1220, { roughness: 0.5 })); this.mouthMesh.position.set(0, -0.2, 0.44); this.mouthMesh.scale.set(1.1, 0.25, 0.5); H.add(this.mouthMesh);
    const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), mat(0xe2697a)); tongue.position.set(0, -0.4, 0.3); tongue.scale.set(1.2, 0.5, 1); this.mouthMesh.add(tongue);
    // Moustache: two fluffy wings
    const mo: THREE.Vector3[] = [];
    for (const s of [-1, 1]) for (let i = 0; i < 7; i++) mo.push(new THREE.Vector3(s * (0.05 + i * 0.045), -0.12 - Math.abs(i - 2) * 0.012 + (i > 4 ? 0.03 : 0), 0.5 - i * 0.022));
    H.add(fur(mo, 0.075, white));
    // Beard: on the jaw group, so it moves when he talks and laughs
    const beard: THREE.Vector3[] = [];
    for (let row = 0; row < 7; row++) {
      const y = -0.2 - row * 0.1; const half = 0.5 - row * 0.055; const n = Math.max(3, 11 - row);
      for (let i = 0; i < n; i++) { const u = n === 1 ? 0 : (i / (n - 1)) * 2 - 1; beard.push(new THREE.Vector3(u * half, y - (1 - Math.abs(u)) * 0.06, 0.36 * Math.cos(u * 1.25) + 0.08 - row * 0.012)); }
    }
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) beard.push(new THREE.Vector3(s * 0.5, 0.05 - i * 0.09, 0.08 + i * 0.03)); // sideburns
    this.jaw.add(fur(beard, 0.11, white));
    H.add(this.jaw);
    // Hair at the back
    H.add(fur(ring(0.47, -0.05, 16).filter((p) => p.z < 0.1), 0.13, white));
    // Hat: fur brim, a cone that bends, a pompom
    H.add(fur(ring(0.5, 0.3, 30), 0.105, white));
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.5, 30, 16, 0, Math.PI * 2, 0, Math.PI / 2), velvet); cap.position.y = 0.3; cap.scale.set(1, 0.8, 1); H.add(cap);
    let parent: THREE.Object3D = H; let r = 0.4;
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Group(); seg.position.set(0, i === 0 ? 0.56 : 0.2, 0); seg.rotation.z = -0.38;
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r, 0.26, 20), velvet); c.position.y = 0.08; seg.add(c);
      parent.add(seg); parent = seg; r *= 0.72;
      if (i === 3) { this.hatTip = seg; const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 2), white); pom.position.y = 0.26; seg.add(pom); seg.add(fur(ring(0.1, 0.26, 8), 0.07, white)); }
    }
    this.torso.add(H);

    // A soft shadow under him
    const sh = new THREE.Mesh(new THREE.CircleGeometry(1.15, 40), new THREE.MeshBasicMaterial({ map: glowTexture('rgba(0,0,10,0.55)', 'rgba(0,0,10,0)'), transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; sh.name = 'shadow'; S.add(sh);
  }

  /** His armchair: deep green velvet with a tall rounded back, gold piping and wooden feet. */
  private buildChair() {
    const green = mat(0x12492f, { roughness: 0.9, sheen: 0.6, sheenColor: new THREE.Color(0x6fd39a), sheenRoughness: 0.5 });
    const gold = mat(0xf5b400, { roughness: 0.25, metalness: 1 });
    const wood = mat(0x4a2a14, { roughness: 0.6 });
    const C = this.chair;
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = 0.12) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 4, 4, 4), m); b.position.set(x, y, z);
      // Soften the corners by pulling the corner points in a little.
      const p = b.geometry.attributes.position as THREE.BufferAttribute; const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 - r * Math.abs((v.x / (w / 2)) * (v.y / (h / 2)) * (v.z / (d / 2))); p.setXYZ(i, v.x * k, v.y * k, v.z * k); }
      b.geometry.computeVertexNormals(); C.add(b); return b;
    };
    box(2.5, 0.34, 1.7, green, 0, 0.2, -0.2); // seat
    box(2.5, 2.2, 0.36, green, 0, 1.4, -1.05); // back
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.36, 36, 1, false, Math.PI / 2, Math.PI), green); top.rotation.x = Math.PI / 2; top.position.set(0, 2.5, -1.05); C.add(top);
    const piping = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.035, 8, 40, Math.PI), gold); piping.position.set(0, 2.5, -0.87); C.add(piping);
    for (const x of [-1.42, 1.42]) {
      box(0.36, 0.75, 1.7, green, x, 0.62, -0.2); // arm
      const roll = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 1.35, 6, 14), green); roll.rotation.x = Math.PI / 2; roll.position.set(x, 1.02, -0.2); C.add(roll);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), gold); cap.position.set(x, 1.02, 0.7); C.add(cap);
      for (const z of [-1.0, 0.5]) { const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.06, 0.16, 10), wood); foot.position.set(x * 0.88, 0.02, z); C.add(foot); }
    }
    C.position.y = 0.06;
  }

  private buildSparkles() {
    const n = 46; const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const a = i * 2.4; const r = 1.2 + ((i * 13) % 10) / 9; p[i * 3] = Math.cos(a) * r; p[i * 3 + 1] = 0.3 + ((i * 29) % 30) / 10; p[i * 3 + 2] = Math.sin(a) * r; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.sparkles = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTexture('rgba(255,226,150,1)'), size: 0.16, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe9a8 }));
    this.scene.add(this.sparkles);
  }

  /* ---------------------------------------------------------------- */
  /* The goodbye scene                                                 */
  /* ---------------------------------------------------------------- */
  private buildFarewell(notes: Note[]) {
    const E = this.env;
    const snowMat = mat(0xeef3ff, { roughness: 0.9, sheen: 1, sheenColor: new THREE.Color(0x9db7ff) });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48), snowMat); ground.rotation.x = -Math.PI / 2; E.add(ground);
    // Hills and mountains
    for (const [x, z, r, h] of [[-14, -22, 14, 0.5], [16, -26, 18, 0.45], [2, -40, 26, 0.5]] as const) { const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16), snowMat); hill.scale.y = h; hill.position.set(x, -r * h * 0.55, z); E.add(hill); }
    const rock = mat(0x2a2f63, { roughness: 1 });
    for (const [x, z, r, h] of [[-30, -70, 16, 26], [-6, -80, 20, 34], [24, -74, 18, 28], [48, -70, 15, 22]] as const) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), rock); m.position.set(x, h / 2 - 2, z); E.add(m);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.36, h * 0.36, 7), snowMat); cap.position.set(x, h - 2 - h * 0.18 + 0.05, z); E.add(cap);
    }
    // Pine trees with snow
    const green = mat(0x154734, { roughness: 0.9 }); const trunk = mat(0x5b3a1e);
    for (const [x, z, s] of [[-5.5, -3, 1.2], [-7.5, 1, 0.9], [-3.6, -7, 1.4], [8.5, -8, 1.5], [11, -3, 1.1], [5, -12, 1.7], [-10, -10, 1.6], [13.5, -13, 1.8]] as const) {
      const t = new THREE.Group(); t.position.set(x, 0, z); t.scale.setScalar(s);
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.6, 8), trunk); tr.position.y = 0.3; t.add(tr);
      for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.9 - i * 0.22, 1.1, 10), green); c.position.y = 1 + i * 0.62; t.add(c); const sn = new THREE.Mesh(new THREE.ConeGeometry(0.5 - i * 0.12, 0.45, 10), snowMat); sn.position.y = 1.36 + i * 0.62; t.add(sn); }
      E.add(t);
    }
    // Moon with a halo, and stars
    const moon = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 24), new THREE.MeshBasicMaterial({ color: 0xfff4d0 })); moon.position.set(34, 44, -120); E.add(moon);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,244,208,0.9)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); halo.scale.setScalar(46); halo.position.copy(moon.position); E.add(halo);
    const sp = new Float32Array(360 * 3);
    for (let i = 0; i < 360; i++) { const a = (i * 0.618) * Math.PI * 2; const y = 8 + ((i * 53) % 100) * 0.9; const r = 150; sp[i * 3] = Math.cos(a) * r; sp[i * 3 + 1] = y; sp[i * 3 + 2] = -Math.abs(Math.sin(a) * r) - 20; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    E.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.9, sizeAttenuation: true, transparent: true, opacity: 0.9 })));
    const moonLight = new THREE.DirectionalLight(0xa9c4ff, 1.4); moonLight.position.set(20, 30, -40); E.add(moonLight);
    this.scene.fog = new THREE.FogExp2(0x1a1f52, 0.009);
    this.scene.add(E);

    // Falling snow around the camera
    const n = 420; const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { p[i * 3] = ((i * 71) % 400) / 10 - 20; p[i * 3 + 1] = ((i * 37) % 180) / 10; p[i * 3 + 2] = ((i * 113) % 300) / 10 - 22; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.snow = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTexture('rgba(255,255,255,1)'), size: 0.14, transparent: true, depthWrite: false, opacity: 0.9 }));
    this.scene.add(this.snow);

    // Sleigh
    const R = this.rig; R.position.set(4.4, 0, -0.6);
    const red = mat(RED, { roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.15 }); const gold = mat(0xf5b400, { roughness: 0.22, metalness: 1 });
    const shape = new THREE.Shape();
    shape.moveTo(-1.5, 0.35); shape.lineTo(1.25, 0.35); shape.quadraticCurveTo(1.9, 0.4, 2.0, 1.0); shape.quadraticCurveTo(2.02, 1.3, 1.75, 1.28);
    shape.quadraticCurveTo(1.6, 0.95, 1.1, 0.95); shape.lineTo(-0.5, 0.95); shape.quadraticCurveTo(-1.0, 1.0, -1.15, 1.75); shape.quadraticCurveTo(-1.7, 1.7, -1.75, 0.9); shape.quadraticCurveTo(-1.75, 0.4, -1.5, 0.35);
    for (const z of [-0.72, 0.72]) { const side = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }), red); side.position.z = z - 0.04; R.add(side); }
    const floor = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.1, 1.44), red); floor.position.set(-0.1, 0.4, 0); R.add(floor);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.15, 1.44), red); back.position.set(-1.45, 1.0, 0); back.rotation.z = 0.18; R.add(back);
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 1.44), red); front.position.set(1.35, 0.68, 0); front.rotation.z = -0.3; R.add(front);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 1.36), mat(0x3a1a12, { roughness: 0.6 })); seat.position.set(-0.75, 0.86, 0); R.add(seat);
    for (const z of [-0.78, 0.78]) {
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-1.9, 0.08, z), new THREE.Vector3(0, 0.05, z), new THREE.Vector3(1.9, 0.08, z), new THREE.Vector3(2.5, 0.5, z), new THREE.Vector3(2.25, 0.95, z)]);
      R.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.05, 8), gold));
      for (const x of [-1.0, 0.9]) { const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 8), gold); strut.position.set(x, 0.22, z); R.add(strut); }
      const trim = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-1.15, 1.75, z), new THREE.Vector3(-0.95, 1.05, z), new THREE.Vector3(-0.4, 0.97, z), new THREE.Vector3(1.1, 0.97, z), new THREE.Vector3(1.62, 1.0, z), new THREE.Vector3(1.78, 1.28, z)]), 40, 0.035, 8), gold); R.add(trim);
    }
    const lantern = new THREE.PointLight(0xffd98a, 6, 9); lantern.position.set(1.5, 1.5, 0); R.add(lantern);
    const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,217,138,1)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); lampGlow.scale.setScalar(0.9); lampGlow.position.set(1.8, 1.4, 0); R.add(lampGlow);

    // Reindeer, two pairs, with the leader's red nose
    const hide = mat(0x9a6538, { roughness: 0.8 }); const hideDark = mat(0x6b4423, { roughness: 0.8 }); const antler = mat(0xd9b27c, { roughness: 0.6 });
    [[3.9, -0.55, false], [3.9, 0.55, false], [6.1, -0.55, false], [6.1, 0.55, true]].forEach(([x, z, lead]) => {
      const d = new THREE.Group(); d.position.set(x as number, 0, z as number);
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.75, 8, 16), hide); body.rotation.z = Math.PI / 2; body.position.y = 1.02; d.add(body);
      const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.4, 6, 12), hide); neck.position.set(0.62, 1.38, 0); neck.rotation.z = -0.6; d.add(neck);
      const hd = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), hide); hd.scale.set(1.35, 0.95, 0.9); hd.position.set(0.9, 1.68, 0); d.add(hd);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), lead ? new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff2a2a, emissiveIntensity: 2.5 }) : mat(0x2a1a10)); nose.position.set(1.16, 1.66, 0); d.add(nose);
      if (lead) { const nl = new THREE.PointLight(0xff3a3a, 2.5, 4); nl.position.copy(nose.position); d.add(nl); }
      for (const s of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), mat(0x111111, { roughness: 0.1 })); eye.position.set(0.98, 1.75, s * 0.14); d.add(eye);
        const a1 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.42, 6), antler); a1.position.set(0.8, 2.02, s * 0.12); a1.rotation.set(s * 0.35, 0, 0.25); d.add(a1);
        const a2 = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.22, 6), antler); a2.position.set(0.86, 2.14, s * 0.2); a2.rotation.set(s * 0.9, 0, -0.5); d.add(a2);
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), hideDark); ear.scale.set(0.5, 1, 1.4); ear.position.set(0.76, 1.8, s * 0.19); d.add(ear);
      }
      const tail = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), mat(0xffffff, { roughness: 1 })); tail.position.set(-0.7, 1.15, 0); d.add(tail);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 20), mat(RED)); collar.position.set(0.5, 1.25, 0); collar.rotation.set(0, Math.PI / 2, 0.5); d.add(collar);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), gold); bell.position.set(0.6, 1.08, 0); d.add(bell);
      const legs: THREE.Group[] = [];
      for (const [lx, lz] of [[0.42, 0.15], [0.42, -0.15], [-0.42, 0.15], [-0.42, -0.15]]) {
        const leg = new THREE.Group(); leg.position.set(lx, 0.85, lz);
        const l = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.62, 4, 8), hideDark); l.position.y = -0.4; leg.add(l);
        const hoof = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), mat(0x1a120c)); hoof.position.y = -0.8; leg.add(hoof);
        d.add(leg); legs.push(leg);
      }
      R.add(d); this.deer.push({ g: d, legs });
    });
    // Reins
    for (const z of [-0.55, 0.55]) R.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(1.9, 1.0, z * 0.5), new THREE.Vector3(3.4, 1.05, z), new THREE.Vector3(6.4, 1.25, z)]), 20, 0.018, 6), mat(0x3a1a12)));
    this.scene.add(R);

    // The magic bag, standing open beside the sleigh
    const B = this.bag; B.position.set(2.2, 0, 1.3);
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.62, 28, 22), mat(0x8b5a2b, { roughness: 0.95, sheen: 0.6, sheenColor: new THREE.Color(0xd9a05a) })); sack.scale.set(1, 1.05, 0.95); sack.position.y = 0.6; B.add(sack);
    const neckM = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.5, 0.36, 22, 1, true), mat(0x9c6a35, { roughness: 0.95, side: THREE.DoubleSide })); neckM.position.y = 1.2; B.add(neckM);
    this.bagMouth = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 10, 28), mat(0xa9763c, { roughness: 0.9 })); this.bagMouth.rotation.x = Math.PI / 2; this.bagMouth.position.y = 1.38; B.add(this.bagMouth);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.035, 8, 24), mat(0xf5b400, { roughness: 0.3, metalness: 1 })); tie.rotation.x = Math.PI / 2; tie.position.y = 1.1; B.add(tie);
    const inside = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,211,110,1)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); inside.scale.setScalar(1.5); inside.position.y = 1.45; inside.name = 'glow'; B.add(inside);
    this.bagLight.position.y = 1.6; B.add(this.bagLight);
    this.scene.add(B);

    // The notes: what Santa learned, as glowing cards in the air
    notes.slice(0, 5).forEach((n, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: noteTexture(n), transparent: true, depthWrite: false, opacity: 0 }));
      s.scale.set(2.3, 1.0, 1);
      // Side by side on a wide screen; one staggered column above him on a phone.
      const tallScreen = this.camera.aspect < 0.8;
      const from = tallScreen
        ? new THREE.Vector3(1.0 + (i % 2) * 0.9, 3.6 + i * 0.62, 1.2)
        : new THREE.Vector3(-1.5 + (i % 2) * 2.6 + (i === 4 ? -1.3 : 0), 4.5 - Math.floor(i / 2) * 1.15, 1.2 + (i % 2) * 0.3);
      s.position.copy(from);
      this.scene.add(s); this.notes.push({ s, from, at: 5.2 + i * 0.75 });
    });

    // The trail of light behind the sleigh
    const tn = 160; this.trailPos = new Float32Array(tn * 3).fill(-999); this.trailAge = new Float32Array(tn).fill(9);
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    this.trail = new THREE.Points(tg, new THREE.PointsMaterial({ map: glowTexture('rgba(255,233,168,1)'), size: 0.55, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.trail.frustumCulled = false; this.scene.add(this.trail);
  }

  /** Starts the goodbye. `notes` are short summaries, never the transcript. */
  startFarewell(notes: Note[]) {
    if (this.mode === 'farewell') return;
    this.buildFarewell(notes);
    this.shadowMesh = this.santa.getObjectByName('shadow') || null;
    this.bagGlow = (this.bag.getObjectByName('glow') as THREE.Sprite) || null;
    this.renderer.compile(this.scene, this.camera); // before the clock starts, so the scene does not open with a stall
    this.mode = 'farewell';
    this.t0 = performance.now() / 1000;
    this.yaw = 0; this.yawVel = 0; this.chair.rotation.y = 0;
  }

  /* ---------------------------------------------------------------- */
  /* Frame loop                                                        */
  /* ---------------------------------------------------------------- */
  private onVisible = () => { if (!document.hidden && !this.raf && !this.disposed) this.loop(); };

  private loop = () => {
    this.raf = 0;
    if (this.disposed || document.hidden) return;
    const raw = this.clock.getDelta();
    const dt = Math.min(0.05, raw);
    // A phone that cannot keep up (about 40 slow frames) gets a lighter picture instead of a stuttering one.
    if (this.ratio > 1) { this.slow = raw > 0.03 ? this.slow + 1 : Math.max(0, this.slow - 1); if (this.slow > 40) { this.ratio = 1; this.renderer.setPixelRatio(1); this.renderer.setSize(this.w, this.h, false); } }
    const now = performance.now() / 1000;
    this.update(now, dt);
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.loop);
  };

  private w = 1;
  private h = 1;
  private slot = { top: 0, height: 0 };
  private shift = 0; // pixels the picture is moved up, so he stands in his place above the controls
  private dist = 7.2;
  private chair = new THREE.Group();
  private ratio = 1;
  private slow = 0;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private shadowMesh: THREE.Object3D | null = null;
  private bagGlow: THREE.Sprite | null = null;
  private onLost = (e: Event) => { e.preventDefault(); this.disposed = true; cancelAnimationFrame(this.raf); this.o.onLost?.(); };

  /** Reduced motion can be switched while he is on screen. */
  setReduced(v: boolean) { this.o.reduced = v; }
  private tall = 3;
  private midY = 1.4;

  /** The size of the canvas, and the band of it (pixels from the top) where Santa stands while talking. */
  resize(w: number, h: number, slotTop = 0, slotHeight = h) {
    this.w = Math.max(1, w); this.h = Math.max(1, h);
    this.slot = { top: slotTop, height: Math.max(1, slotHeight) };
    this.renderer.setSize(this.w, this.h, false);
    this.camera.aspect = this.w / this.h;
    // A tall phone screen needs a wider view to keep him whole.
    this.camera.fov = this.camera.aspect < 0.8 ? 40 : 32;
    // How far the camera must stand for him (about 2.9 tall with his hat, 2.9 wide when he waves) to fit the band.
    const tan = Math.tan((this.camera.fov * Math.PI) / 360);
    const tall = (this.tall * 1.06 * this.h) / this.slot.height;
    const wide = 3.3 / this.camera.aspect;
    this.dist = Math.max(tall, wide) / (2 * tan);
    this.frame(this.mode === 'talk' ? 1 : 0);
  }

  /** k = 1: framed in his band for the conversation. k = 0: the whole screen, for the goodbye. */
  private frame(k: number) {
    const want = (this.h / 2 - (this.slot.top + this.slot.height / 2)) * k;
    if (Math.abs(want - this.shift) < 0.5 && this.camera.view) return;
    this.shift = want;
    this.camera.setViewOffset(this.w, this.h, 0, this.shift, this.w, this.h);
  }

  /** Drag to turn him around. */
  drag(dx: number) { if (this.mode === 'talk') { this.yaw += dx * 0.012; this.yawVel = dx * 0.012; } }

  private update(now: number, dt: number) {
    const still = this.o.reduced;
    const t = now - this.born;
    const P = this.pose;
    const m = this.mood;
    const k = 1 - Math.exp(-dt * 7); // how fast poses blend
    const far = this.mode === 'farewell' ? now - this.t0 : -1;
    const laughing = this.laughing || (far >= 0.2 && far < 1.9);
    const speaking = m === 'speaking' && far < 0;

    P.laugh = lerp(P.laugh, laughing ? 1 : 0, k);
    P.talk = lerp(P.talk, speaking ? 1 : 0, k);
    P.listen = lerp(P.listen, m === 'listening' && far < 0 ? 1 : 0, k);
    P.think = lerp(P.think, m === 'thinking' && far < 0 ? 1 : 0, k);
    P.wave = lerp(P.wave, (m === 'happy' && far < 0) || far > 11.2 ? 1 : 0, k);

    const mo = still ? 0 : 1;
    const breathe = Math.sin(t * 1.9) * mo;
    const ha = Math.abs(Math.sin(t * 11)) * P.laugh * mo; // belly laugh beat

    // Entrance: he drops in with a spin and a bounce.
    const inT = still ? 1 : clamp01(t / 1.3);
    const drop = far < 0 ? (1 - ease(inT)) * 5 + (inT >= 1 ? 0 : Math.sin(inT * Math.PI * 3) * 0.12 * (1 - inT)) : 0;
    const spin = 0; // he lands in his chair, facing you

    // Body
    this.torso.position.y = 0.55 + breathe * 0.012 + ha * 0.05;
    this.torso.scale.set(1 + breathe * 0.008 + ha * 0.02, 1 - ha * 0.02, 1 + breathe * 0.012 + ha * 0.03);
    this.torso.rotation.x = P.listen * 0.12 - P.laugh * 0.14 + Math.sin(t * 2.6) * 0.015 * P.talk * mo;
    this.torso.rotation.z = Math.sin(t * 0.8) * 0.015 * mo;

    // Head
    this.head.rotation.x = -P.laugh * 0.3 + P.think * -0.22 + P.listen * 0.1 + Math.sin(t * 5.2) * 0.05 * P.talk * mo + ha * 0.06;
    this.head.rotation.z = P.listen * 0.2 + Math.sin(t * 1.3) * 0.03 * mo + Math.sin(t * 3.1) * 0.04 * P.talk * mo;
    this.head.rotation.y = P.think * 0.35 + Math.sin(t * 0.7) * 0.06 * mo;
    this.hatTip.rotation.z = -0.38 + Math.sin(t * 2.2) * 0.12 * mo + ha * 0.2;

    // Face
    const open = speaking ? this.o.mouth() : P.laugh > 0.3 ? 0.55 + ha * 0.45 : 0.06 + P.wave * 0.2;
    const cur = this.mouthMesh.scale.y;
    this.mouthMesh.scale.y = lerp(cur, 0.2 + open * 1.0, 1 - Math.exp(-dt * 28));
    this.mouthMesh.scale.x = 1.1 + P.laugh * 0.25 - open * 0.1;
    this.jaw.position.y = -(this.mouthMesh.scale.y - 0.2) * 0.07;
    this.jaw.rotation.x = (this.mouthMesh.scale.y - 0.2) * 0.1;
    if (t > this.nextBlink) { this.blink = 0.14; this.nextBlink = t + 2.2 + ((t * 7) % 2.5); }
    this.blink = Math.max(0, this.blink - dt);
    const lid = this.blink > 0 && !still ? 0.1 : 1 - P.laugh * 0.65;
    this.eyes.forEach((e) => { e.scale.y = lerp(e.scale.y, lid, 0.5); e.position.y = 0.12 + P.think * 0.02; });
    this.brows.forEach((b, i) => { b.position.y = 0.27 + P.listen * 0.05 + P.think * 0.035 + P.laugh * 0.03 + Math.sin(t * 5.2) * 0.012 * P.talk * mo; b.rotation.z = Math.PI / 2 + (i === 0 ? -1 : 1) * (0.18 - P.listen * 0.12 + P.laugh * 0.1); });

    // Arms. Rest: hanging slightly out. Talking: gestures. Laughing: hands on belly. Thinking: hand to beard.
    const g1 = Math.sin(t * 2.3) * P.talk * mo; const g2 = Math.sin(t * 1.7 + 1) * P.talk * mo;
    const aR = this.armR.rotation; const aL = this.armL.rotation; const fR = this.foreR.rotation; const fL = this.foreL.rotation;
    aR.z = 0.28 + P.talk * (0.25 + g1 * 0.18) + P.wave * 2.2 + P.laugh * 0.1; aR.x = -P.talk * (0.5 + g2 * 0.25) - P.laugh * 0.9 - P.think * 1.5 - P.listen * 0.15;
    fR.x = -P.talk * (0.7 + g1 * 0.3) - P.laugh * 1.0 - P.think * 1.75 - 0.12; fR.z = P.wave * Math.sin(t * 9) * 0.45 * (still ? 0 : 1) - P.laugh * 0.5 - P.think * 0.35;
    aL.z = -0.28 - P.talk * (0.2 + g2 * 0.15) - P.laugh * 0.1; aL.x = -P.talk * (0.35 + g1 * 0.2) - P.laugh * 0.9 - P.listen * 0.15;
    fL.x = -P.talk * (0.6 + g2 * 0.3) - P.laugh * 1.0 - 0.12; fL.z = P.laugh * 0.5;

    // Sparkles drift around him
    this.sparkles.rotation.y = t * 0.25 * mo;
    (this.sparkles.material as THREE.PointsMaterial).opacity = far < 0 ? 0.55 + Math.sin(t * 3) * 0.25 : Math.max(0, 0.8 - far * 0.4);

    if (far < 0) {
      // Dragging turns him; he swings back to face you.
      this.yawVel *= 0.92; this.yaw = lerp(this.yaw + this.yawVel * 0.2, 0, 1 - Math.exp(-dt * 0.9));
      this.santa.position.set(0, drop, 0);
      this.santa.rotation.y = this.yaw + spin + Math.sin(t * 0.5) * 0.05 * mo;
      // Sitting: legs out in front, with a little kick when he laughs. The chair turns with him.
      this.legL.rotation.x = -1.42 - ha * 0.18; this.legR.rotation.x = -1.42 - (P.laugh * 0.18 - ha * 0.18);
      this.chair.rotation.y = this.yaw; this.chair.scale.setScalar(still ? 1 : Math.max(0.001, ease(clamp01(t / 0.7))));
      this.camera.position.set(0, this.midY + 0.15, this.dist);
      this.camera.lookAt(0, this.midY, 0);
      return;
    }
    this.farewell(far, t, dt, still);
  }

  /** The goodbye, on one timeline (seconds). */
  private farewell(f: number, t: number, dt: number, still: boolean) {
    const T = still ? Math.max(f, 0) * 0 + 11.4 : f; // reduced motion: a still picture of Santa aboard
    const seat = new THREE.Vector3(this.rig.position.x - 0.75, 0.42, this.rig.position.z);
    const bagSpot = new THREE.Vector3(2.2, 0, 1.3);
    const stand = new THREE.Vector3(1.0, 0, 1.0);

    // 1.9-2.9 he turns, 2.9-4.6 he walks to his bag, 4.6-5.1 he turns to it
    const walk = span(T, 2.9, 4.6);
    const aboard = span(T, 9.7, 10.6);
    const pos = new THREE.Vector3().lerpVectors(new THREE.Vector3(0, 0, 0), stand, walk);
    const step = T > 2.9 && T < 4.6 ? Math.sin(T * 9) : 0;
    // 1.1-1.8 he gets up from his chair, which then shrinks away
    const sit = 1 - span(T, 1.1, 1.8);
    this.legL.rotation.x = step * 0.6 - 1.42 * sit; this.legR.rotation.x = -step * 0.6 - 1.42 * sit;
    this.chair.scale.setScalar(1 - span(T, 1.7, 2.5)); this.chair.visible = this.chair.scale.x > 0.01;
    let yaw = lerp(0, 1.05, span(T, 1.9, 2.9));
    yaw = lerp(yaw, 0.55, span(T, 4.6, 5.2));
    yaw = lerp(yaw, Math.PI / 2, aboard);
    // 9.7-10.6 he hops into the sleigh
    pos.lerp(seat, aboard); pos.y += Math.sin(aboard * Math.PI) * 1.5 + Math.abs(step) * 0.06;
    const sc = lerp(1, 0.78, aboard);

    // 11.4-15.2 the take-off: the rig follows a rising curve toward the moon
    const fly = span(T, 11.4, 15.4); const fl = fly * fly;
    const rigBase = new THREE.Vector3(4.4, 0, -0.6);
    const lift = new THREE.Vector3(lerp(0, 34, fl) + fly * 4, Math.pow(fly, 1.6) * 30, -fl * 95);
    const shake = T > 10.9 && T < 11.5 ? Math.sin(T * 60) * 0.02 : 0;
    this.rig.position.copy(rigBase).add(lift); this.rig.position.y += shake;
    this.rig.rotation.z = fly * 0.34 * (1 - fl * 0.4); this.rig.rotation.y = fly * 0.85;
    const run = span(T, 10.6, 11.3);
    this.deer.forEach((d, i) => {
      const ph = t * 13 + i * 1.3;
      d.g.position.y = Math.abs(Math.sin(ph)) * 0.16 * run;
      d.legs.forEach((l, j) => { l.rotation.z = Math.sin(ph + (j < 2 ? 0 : Math.PI)) * 0.75 * run; });
    });

    // Santa rides with the rig once aboard
    if (aboard >= 1) {
      const local = new THREE.Vector3(-0.75, 0.42, 0).applyEuler(this.rig.rotation).add(this.rig.position);
      this.santa.position.copy(local); this.santa.rotation.set(0, Math.PI / 2 + this.rig.rotation.y, 0); this.santa.rotation.z = 0;
      this.santa.quaternion.copy(this.rig.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)));
    } else { this.santa.position.copy(pos); this.santa.rotation.set(0, yaw, 0); }
    this.santa.scale.setScalar(sc);
    if (this.shadowMesh) this.shadowMesh.visible = aboard < 0.2;
    // While packing, he holds the bag open with both hands
    const hold = span(T, 4.8, 5.3) * (1 - span(T, 8.9, 9.4));
    this.armR.rotation.x -= hold * 1.0; this.foreR.rotation.x -= hold * 0.6; this.armL.rotation.x -= hold * 1.0; this.foreL.rotation.x -= hold * 0.6;

    // The bag: opens and glows, swallows each note, closes, hops into the sleigh, then rides along
    const openB = span(T, 4.6, 5.2) * (1 - span(T, 8.9, 9.3));
    this.bagMouth.scale.setScalar(0.35 + openB * 0.75);
    const glow = this.bagGlow!; glow.material.opacity = openB; glow.scale.setScalar(1.2 + openB * 0.6 + Math.sin(t * 6) * 0.08);
    this.bagLight.intensity = openB * 7;
    const inSleigh = span(T, 9.2, 9.8);
    let gulp = 0;
    this.notes.forEach((n) => { const d = T - (n.at + 0.85); if (d > 0 && d < 0.3) gulp = Math.sin((d / 0.3) * Math.PI); });
    if (inSleigh >= 1) {
      this.bag.position.copy(new THREE.Vector3(-1.2, 0.9, 0.1).applyEuler(this.rig.rotation).add(this.rig.position)); this.bag.quaternion.copy(this.rig.quaternion);
    } else {
      this.bag.position.lerpVectors(bagSpot, new THREE.Vector3(rigBase.x - 1.2, 0.9, rigBase.z + 0.1), inSleigh); this.bag.position.y += Math.sin(inSleigh * Math.PI) * 1.4;
    }
    this.bag.scale.set((1 + gulp * 0.12) * lerp(1, 0.62, inSleigh), (1 - gulp * 0.08) * lerp(1, 0.62, inSleigh), (1 + gulp * 0.12) * lerp(1, 0.62, inSleigh));

    // Notes: appear around him, float, then fly one by one into the bag along an arc
    const mouth = new THREE.Vector3(bagSpot.x, 1.45, bagSpot.z);
    this.notes.forEach((n, i) => {
      const appear = span(T, 0.5 + i * 0.25, 1.2 + i * 0.25);
      const go = ease((T - n.at) / 0.95);
      const p = n.from.clone(); p.y += Math.sin(t * 1.4 + i) * 0.08;
      if (go > 0) { p.lerp(mouth, go); p.y += Math.sin(go * Math.PI) * 0.9; }
      n.s.position.copy(p);
      n.s.material.opacity = appear * (1 - span(T, n.at + 0.75, n.at + 0.95));
      n.s.material.rotation = go * (i % 2 ? 0.9 : -0.9);
      const s = lerp(1, 0.12, go) * (0.7 + appear * 0.3); const k = this.camera.aspect < 0.8 ? 0.78 : 1; n.s.scale.set(2.3 * s * k, 1.0 * s * k, 1);
    });

    // The trail: new sparks at the back of the sleigh while it flies
    if (fly > 0 && fly < 1 && !still) {
      for (let j = 0; j < 3; j++) {
        const i = this.trailHead = (this.trailHead + 1) % this.trailAge.length;
        const back = new THREE.Vector3(-1.9 + Math.random() * 0.4, 0.3 + Math.random() * 0.5, (Math.random() - 0.5) * 1.2).applyEuler(this.rig.rotation).add(this.rig.position);
        this.trailPos.set([back.x, back.y, back.z], i * 3); this.trailAge[i] = 0;
      }
    }
    for (let i = 0; i < this.trailAge.length; i++) { this.trailAge[i] += dt; if (this.trailAge[i] < 9) this.trailPos[i * 3 + 1] -= dt * 0.35; }
    this.trail.geometry.attributes.position.needsUpdate = true;
    (this.trail.material as THREE.PointsMaterial).opacity = fly > 0 ? 1 - span(T, 14.6, 15.4) : 0;

    // Snow
    if (!still) { const sp = this.snow.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < sp.count; i++) { let y = sp.getY(i) - dt * (0.7 + (i % 5) * 0.12); if (y < 0) y += 18; sp.setY(i, y); sp.setX(i, sp.getX(i) + Math.sin(t + i) * dt * 0.15); } sp.needsUpdate = true; }
    this.snow.position.set(this.camera.position.x * 0.6, 0, this.camera.position.z * 0.3);

    // Camera: a slow push in on Santa, a pan to the bag, a low angle for boarding, then it follows the sleigh
    const c1 = new THREE.Vector3(0, 1.7, 7.6), l1 = new THREE.Vector3(0.2, 1.5, 0);
    const c2 = new THREE.Vector3(0.4, 2.3, 7.4), l2 = new THREE.Vector3(1.6, 2.3, 0.8);
    const c3 = new THREE.Vector3(2.6, 1.9, 5.6), l3 = new THREE.Vector3(1.9, 1.5, 1.2);
    const c4 = new THREE.Vector3(1.2, 1.1, 8.2), l4 = new THREE.Vector3(4.2, 1.5, -0.4);
    const cam = c1.clone(), look = l1.clone();
    const s12 = span(T, 0.4, 2.6), s23 = span(T, 4.2, 5.6), s34 = span(T, 9.0, 10.4);
    cam.lerp(c2, s12).lerp(c3, s23).lerp(c4, s34); look.lerp(l2, s12).lerp(l3, s23).lerp(l4, s34);
    // On a tall phone screen the camera stands further back, so the bag, the sleigh and Santa all fit.
    const back = Math.max(1, Math.min(2.6, 1.05 / this.camera.aspect));
    if (back > 1.3) { const up = 1.5 * span(T, 0.4, 2.6) * (1 - span(T, 9.0, 10.4)); look.y += up; cam.y += up; } // room above him for the notes
    cam.sub(look).multiplyScalar(back).add(look); cam.y = Math.max(cam.y, 1.2);
    if (fly > 0) { const target = this.rig.position.clone().add(new THREE.Vector3(1, 1.2, 0)); look.lerp(target, ease(fly * 2.2)); cam.add(new THREE.Vector3(fly * 3, fly * 2.2, -fl * 10)); }
    this.frame(still ? 0 : 1 - span(f, 0.2, 1.6));
    this.camera.position.lerp(cam, still ? 1 : 1 - Math.exp(-dt * 4));
    this.camera.lookAt(look);

    // Captions and the fade to white
    const cap = T > 4.8 && T < 9 ? 'pack' : T > 11.3 && T < 14.4 ? 'fly' : null;
    if (cap !== this.caption) { this.caption = cap; this.o.onCaption?.(cap); }
    const end = still ? 2.6 : 16.2;
    this.o.onFade?.(still ? span(f, 1.6, 2.5) : span(T, 15.2, 16.1));
    if (f >= end && !this.doneSent) { this.doneSent = true; this.o.onFarewellDone?.(); }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.o.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      mats.forEach((x) => { (x as THREE.MeshBasicMaterial).map?.dispose?.(); x.dispose?.(); });
    });
    this.scene.environment?.dispose();
    this.envTarget?.dispose();
    this.renderer.dispose();
    // Give the drawing surface back now: browsers allow only a few, and he can be met again from Profile.
    this.renderer.forceContextLoss();
  }
}
