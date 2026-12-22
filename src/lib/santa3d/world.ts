// Santa Lango in real 3D (three.js, web). The world is built from geometry in code. Santa himself is
// built in code too, and that figure is the puppet every animation poses; when the app is given the
// address of the character model (see model.ts), the model is shown in the puppet's place and follows it.
// One scene holds Santa and, for the goodbye, the snowy night, his sleigh, the reindeer and the
// bag. A single frame loop poses him from his state (idle, talking, listening, thinking, laughing) and,
// during the goodbye, from a timeline.
// The loop stops when the page is hidden and when the world is disposed. Nothing here touches React.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
// Imported here, not fetched as a chunk of its own: a second chunk that also needs three.js would make the
// bundler move three.js into the code every screen loads at start.
import { SantaModel, type Face } from './model';

export type Mood = 'idle' | 'speaking' | 'listening' | 'thinking' | 'happy';
export type Note = { label: string; text: string; color: string };
export type WorldOptions = {
  canvas: HTMLCanvasElement;
  reduced: boolean;
  /** 0..1: how open the mouth should be right now (from the real audio position). */
  mouth: () => number;
  onFade?: (v: number) => void;
  onCaption?: (c: 'pack' | null) => void;
  onFarewellDone?: () => void;
  /** The moment in the goodbye when Santa says his last line. Call voiceEnded() when it has been said. */
  onCue?: () => void;
  /** The moment he turns to his bag: he starts talking about what he gathered. */
  onPack?: () => void;
  /** The browser took the 3D drawing surface away (it can, on a phone short of memory). */
  onLost?: () => void;
  /** Where the character model file is. Without it the Santa built from code is shown. */
  modelUrl?: string;
  /** Santa is ready to be seen: with the model (true) or as the code-built figure (false). */
  onShown?: (model: boolean) => void;
};

const RED = 0xa30b20;
// The goodbye's places. The sleigh team (`rig`) has its own space: x runs forward, toward the reindeer.
const RIG = new THREE.Vector3(7.2, 0, -1.4);
const SLEIGH = 1.6; // the sleigh is modelled small and shown big
const SEAT = new THREE.Vector3(0.24, 0.78, 0); // where Santa sits, in the team's space
const BAG_IN = new THREE.Vector3(-1.45, 0.72, 0); // where the bag rides
const DEER_X = [4.6, 7.4, 10.2];
const STAND = new THREE.Vector3(0.8, 0, 1.3); // where he stands to pack
const BAG = new THREE.Vector3(2.0, 0, 1.7);
const BAG_S = 1.35;
const BOARD = new THREE.Vector3(RIG.x + 0.24, 0, RIG.z + 2.5); // where he climbs in
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const ease = (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
/** 0 before a, 1 after b, eased between. */
const span = (t: number, a: number, b: number) => ease((t - a) / (b - a));

/** The height of the snowfall behind Santa: a flake that reaches the ground starts again from here. */
const SNOW_H = 9;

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

/** One golden letter, glowing. */
function letterTexture(ch: string) {
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const g = c.getContext('2d')!;
  g.shadowColor = '#FFC94A'; g.shadowBlur = 18; g.fillStyle = '#FFE9A8'; g.font = '800 64px Poppins, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(ch, 48, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function noteTexture(n: Note) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 224;
  const g = c.getContext('2d')!;
  g.shadowColor = n.color; g.shadowBlur = 26;
  g.fillStyle = 'rgba(58,8,44,0.92)'; g.strokeStyle = n.color; g.lineWidth = 6;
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
  private deer: { g: THREE.Group; legs: THREE.Group[]; head: THREE.Group; glow: THREE.Sprite }[] = [];
  private letters: THREE.Sprite[] = [];
  private stream!: THREE.Points;
  private bulbs!: THREE.Points;
  private v1 = new THREE.Vector3(); private v2 = new THREE.Vector3(); private v3 = new THREE.Vector3(); private v4 = new THREE.Vector3(); private v5 = new THREE.Vector3(); private v6 = new THREE.Vector3();
  private qSide = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
  private hold = new THREE.Vector3(); private holdSet = false; private lastShot = -1;
  private packSent = false; private cueSent = false; private voiceDone = false; private endAt = -1;
  private notes: { s: THREE.Sprite; from: THREE.Vector3; at: number }[] = [];
  private trail!: THREE.Points;
  private trailPos!: Float32Array;
  private trailAge!: Float32Array;
  private trailHead = 0;
  private snow!: THREE.Points;
  private doneSent = false;
  private caption: 'pack' | null = null;
  private model: SantaModel | null = null;
  private face: Face = { open: 0, smile: 0, blink: 0, browUp: 0, browDown: 0, round: 0, wide: 0 };
  private tree = new THREE.Group();
  private treeLights!: THREE.Points;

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
    const rim = new THREE.DirectionalLight(0xff8aa6, 2.4); rim.position.set(-4, 4, -5); this.scene.add(rim);
    this.scene.add(new THREE.HemisphereLight(0xffd0e8, 0x3a0716, 0.75));

    this.buildSanta();
    this.scene.add(this.santa);
    // His real size, measured, so the camera can keep all of him (hat and waving hand) in view.
    const size = new THREE.Box3().setFromObject(this.santa);
    this.tall = size.max.y + 0.25; this.midY = this.tall / 2;
    this.buildChair();
    this.scene.add(this.chair);
    this.tall = Math.max(this.tall, new THREE.Box3().setFromObject(this.chair).max.y + 0.15); this.midY = this.tall / 2; // the chair back is the tallest thing
    // A warm golden light behind him, so he stands out from the magenta world.
    const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,196,110,0.85)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); aura.scale.setScalar(8.5); aura.position.set(0, 1.9, -1.6); this.chair.add(aura);
    this.buildSparkles();
    this.buildTree();
    this.scene.add(this.tree);
    this.camera.position.set(0, 1.55, 7.2);
    this.camera.lookAt(0, 1.25, 0);
    // Prepare the materials now, so that work does not eat the first moments of his entrance.
    this.renderer.compile(this.scene, this.camera);
    this.born = performance.now() / 1000;
    document.addEventListener('visibilitychange', this.onVisible);
    if (o.modelUrl) this.loadModel(o.modelUrl); else o.onShown?.(false);
    this.loop();
  }

  /** Fetch the character model. Until it is here (or has failed) his place stays empty, so one Santa is never swapped for another in front of the learner. */
  private loadModel(url: string) {
    this.santa.visible = false; this.chair.visible = false;
    let settled = false;
    const show = async (m: SantaModel | null) => {
      if (settled) { m?.dispose(); return; }
      settled = true; if (this.slowTimer) clearTimeout(this.slowTimer); if (!m) this.stopLoad.abort();
      if (this.disposed) { m?.dispose(); return; }
      if (m) {
        this.santa.traverse((x) => { if ((x as THREE.Mesh).isMesh && x.name !== 'shadow') x.visible = false; });
        this.model = m; this.santa.add(m.group);
        this.fitChair();
        // His materials are prepared off the main thread where the browser can, so his entrance does not stall.
        // Nothing is drawn for that moment: only what is visible gets prepared, and he must not be seen half ready.
        this.santa.visible = true; this.chair.visible = true; this.wait = true;
        try { await this.renderer.compileAsync(this.scene, this.camera); } catch {}
        this.wait = false;
        if (this.disposed) return;
      }
      this.santa.visible = true; this.chair.visible = true;
      this.born = performance.now() / 1000;
      this.o.onShown?.(!!m);
    };
    // A server that does not answer is given 7 seconds. Once it has answered that the file is there, a slow
    // phone connection gets up to 25 seconds in all to bring it: the file is then kept by the browser, and
    // giving up half way would throw the download away and show the simpler Santa instead.
    const giveUp = (ms: number) => { if (this.slowTimer) clearTimeout(this.slowTimer); this.slowTimer = setTimeout(() => show(null), ms); };
    giveUp(7000);
    SantaModel.load(url, this.gone, this.stopLoad.signal, () => { if (!settled) giveUp(18000); }).then(show, () => show(null));
  }
  private stopLoad = new AbortController();
  private wait = false;
  private slowTimer: ReturnType<typeof setTimeout> | null = null;
  private gone = { gone: false };
  private chairK = new THREE.Vector3(1, 1, 1);
  /** The model has long legs where the puppet has short ones: his chair gets a higher seat on a velvet base, and is a little narrower. */
  private fitChair() {
    this.chairK.set(0.8, 0.85, 0.85);
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.74, 1.72), mat(0x4a0a1e, { roughness: 0.9, sheen: 0.8, sheenColor: new THREE.Color(0xff8aa6), sheenRoughness: 0.5 })); base.position.set(0, -0.36, -0.2); this.chair.add(base);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.05, 1.76), mat(0xf5b400, { roughness: 0.25, metalness: 1 })); trim.position.set(0, 0.02, -0.2); this.chair.add(trim);
    this.chair.position.y = 0.62;
    this.tall = 4.05; this.midY = this.tall / 2;
    this.resize(this.w, this.h, this.slot.top, this.slot.height);
  }
  private setChair(k: number) { this.chair.scale.set(this.chairK.x * k, this.chairK.y * k, this.chairK.z * k); }
  private puppet = { root: this.santa, torso: this.torso, head: this.head, armL: this.armL, armR: this.armR, foreL: this.foreL, foreR: this.foreR, legL: this.legL, legR: this.legR };

  /**
   * The Christmas room around his chair: two garlands of warm lights hung behind him, soft out-of-focus
   * lights far back, a bank of snow under the chair, a few wrapped gifts and snowfall in depth. Eight draw calls.
   */
  private buildTree() {
    const G = this.tree;
    // Garlands: two hanging curves of bulbs in gold, pink and warm white.
    const gold = new THREE.Color(0xffd66b), pink = new THREE.Color(0xff8ab0), white = new THREE.Color(0xfff4dc);
    const lp: number[] = [], lc: number[] = [], wire: number[] = [];
    for (const [y0, sag, z, n] of [[5.2, 1.0, -2.4, 26], [4.3, 0.8, -2.0, 22]] as const) {
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1), x = (u - 0.5) * 9.5, y = y0 - sag * Math.sin(u * Math.PI) + Math.cos(u * Math.PI * 4) * 0.12;
        lp.push(x, y - 0.08, z); wire.push(x, y, z);
        const c = i % 3 === 0 ? pink : i % 3 === 1 ? gold : white; lc.push(c.r, c.g, c.b);
      }
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
    this.treeLights = new THREE.Points(lg, new THREE.PointsMaterial({ map: glowTexture('rgba(255,255,255,1)'), size: 0.5, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.treeLights.frustumCulled = false; G.add(this.treeLights);
    for (const [from, to] of [[0, 26], [26, 48]] as const) { const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire.slice(from * 3, to * 3), 3)); G.add(new THREE.Line(wg, new THREE.LineBasicMaterial({ color: 0x5a0c24, transparent: true, opacity: 0.7 }))); }
    // Far, soft lights (like lights out of focus), gold and pink.
    const bn = 16; const bp = new Float32Array(bn * 3), bc = new Float32Array(bn * 3);
    for (let i = 0; i < bn; i++) { bp[i * 3] = ((i * 37) % 17) - 8; bp[i * 3 + 1] = 0.8 + ((i * 53) % 50) / 10; bp[i * 3 + 2] = -5 - ((i * 29) % 30) / 10; const c = i % 2 ? gold : pink; bc[i * 3] = c.r; bc[i * 3 + 1] = c.g; bc[i * 3 + 2] = c.b; }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bp, 3)); bg.setAttribute('color', new THREE.BufferAttribute(bc, 3));
    const bokeh = new THREE.Points(bg, new THREE.PointsMaterial({ map: glowTexture('rgba(255,255,255,0.55)'), size: 1.9, vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    bokeh.frustumCulled = false; G.add(bokeh);
    // A bank of snow he sits on.
    const snow = new THREE.Mesh(new THREE.SphereGeometry(4.2, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xfff1f4, { roughness: 0.95, sheen: 1, sheenColor: new THREE.Color(0xffb3c4) }));
    snow.scale.set(0.9, 0.07, 0.62); snow.position.set(0, -0.06, -0.5); G.add(snow);
    // Gifts beside the chair, in Lango's colours, with gold ribbon (one mesh for the boxes, one for the ribbons).
    const boxes: THREE.BufferGeometry[] = [], ribbons: THREE.BufferGeometry[] = [];
    for (const [x, z, w, h, ry] of [[-2.35, 0.25, 0.8, 0.62, 0.35], [-2.95, -0.45, 0.62, 0.95, -0.25], [2.4, 0.2, 0.72, 0.5, -0.4], [2.95, -0.5, 0.9, 0.8, 0.2]] as const) {
      const b = new THREE.BoxGeometry(w, h, w); b.rotateY(ry); b.translate(x, h / 2 + 0.22, z); boxes.push(b);
      for (const turn of [0, Math.PI / 2]) { const r = new THREE.BoxGeometry(w + 0.02, h + 0.02, w * 0.16); r.rotateY(ry + turn); r.translate(x, h / 2 + 0.22, z); ribbons.push(r); }
      const bow = new THREE.SphereGeometry(w * 0.13, 10, 8); bow.scale(1.6, 0.7, 1); bow.translate(x, h + 0.26, z); ribbons.push(bow);
    }
    const join = (gs: THREE.BufferGeometry[]) => { const pos: number[] = [], nor: number[] = [], idx: number[] = []; let base = 0; for (const g of gs) { const q = g.toNonIndexed(); const pa = q.attributes.position, na = q.attributes.normal; for (let i = 0; i < pa.count; i++) { pos.push(pa.getX(i), pa.getY(i), pa.getZ(i)); nor.push(na.getX(i), na.getY(i), na.getZ(i)); idx.push(base + i); } base += pa.count; q.dispose(); g.dispose(); } const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setIndex(idx); return out; };
    G.add(new THREE.Mesh(join(boxes), mat(0xd81b60, { roughness: 0.45, clearcoat: 0.5, sheen: 0.4, sheenColor: new THREE.Color(0xff8ab0) })));
    G.add(new THREE.Mesh(join(ribbons), mat(0xf5b400, { roughness: 0.25, metalness: 1 })));
    // Snowfall in depth: many small flakes far behind him, fewer and larger ones nearer, and a handful of big
    // soft ones close to the camera, out of focus, as a film camera would see them. Every flake falls at its
    // own speed and sways on the wind. All of it is moved by the graphics chip (one draw call, one number
    // changed per frame), so it costs the phone's processor nothing.
    const sn = 340; const sp = new Float32Array(sn * 3), seed = new Float32Array(sn * 4);
    const rnd = (i: number, k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
    for (let i = 0; i < sn; i++) {
      const band = i < sn * 0.62 ? 0 : i < sn * 0.94 ? 1 : 2; // far, middle, near
      sp[i * 3] = (rnd(i, 1) - 0.5) * (band === 2 ? 9 : 19);
      sp[i * 3 + 1] = rnd(i, 2) * SNOW_H;
      sp[i * 3 + 2] = band === 0 ? -9 + rnd(i, 3) * 5.5 : band === 1 ? -3.4 + rnd(i, 3) * 2.6 : 1.8 + rnd(i, 3) * 2.4;
      seed[i * 4] = (band === 0 ? 0.32 : band === 1 ? 0.5 : 0.78) * (0.75 + rnd(i, 4) * 0.6);      // fall speed
      seed[i * 4 + 1] = rnd(i, 5) * 6.283;                                                             // sway phase
      seed[i * 4 + 2] = band === 0 ? 0.07 + rnd(i, 6) * 0.06 : band === 1 ? 0.1 + rnd(i, 6) * 0.08 : 0.34 + rnd(i, 6) * 0.3; // size
      seed[i * 4 + 3] = band === 2 ? 1 : band === 1 ? 0.25 * rnd(i, 7) : 0;                            // how far out of focus
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
        this.roomSnow = new THREE.Points(sg, new THREE.ShaderMaterial({
      uniforms: { uTime: this.snowTime, uPx: this.snowPx, uStill: this.snowStill },
      transparent: true, depthWrite: false,
      vertexShader: `
        uniform float uTime; uniform float uPx; uniform float uStill; attribute vec4 aSeed; varying float vAlpha; varying float vBlur;
        void main() {
          vec3 p = position;
          p.y = mod(position.y - uTime * aSeed.x, ${SNOW_H.toFixed(1)});
          float h = p.y / ${SNOW_H.toFixed(1)};
          // A slow gust that comes and goes, and each flake's own sway.
          float gust = sin(uTime * 0.17) * 0.5 + 0.5;
          p.x += sin(uTime * 0.55 + aSeed.y) * 0.32 + sin(uTime * 0.21 + aSeed.y * 1.7) * 0.45 + (1.0 - h) * (0.5 + gust * 1.1);
          p.z += cos(uTime * 0.37 + aSeed.y * 2.3) * 0.22;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSeed.z * uPx * projectionMatrix[1][1] * 0.5 / max(0.1, -mv.z);
          vBlur = aSeed.w;
          // Flakes appear at the top and melt away near the ground, and glint a little as they turn.
          vAlpha = smoothstep(0.0, 0.07, h) * (1.0 - smoothstep(0.9, 1.0, h)) * (0.72 + 0.28 * sin(uTime * 1.6 + aSeed.y * 3.1)) * mix(0.92, 0.3, vBlur)
            * (1.0 - uStill * step(0.5, aSeed.w)); // with reduced motion nothing moves, so no large flake is left hanging over him
        }`,
      fragmentShader: `
        varying float vAlpha; varying float vBlur;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = 1.0 - smoothstep(mix(0.25, 0.0, vBlur), 1.0, d);
          if (a < 0.01) discard;
          gl_FragColor = vec4(1.0, 0.97, 0.98, a * vAlpha);
        }`,
    }));
    this.roomSnow.frustumCulled = false; G.add(this.roomSnow);
  }
  private snowTime = { value: 0 }; private snowPx = { value: 800 }; private snowStill = { value: 0 };
  private roomSnow!: THREE.Points;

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

  /** His armchair: deep wine velvet with a tall rounded back, gold piping and wooden feet. */
  private buildChair() {
    const green = mat(0x4a0a1e, { roughness: 0.9, sheen: 0.8, sheenColor: new THREE.Color(0xff7ac8), sheenRoughness: 0.5 }); // wine velvet, in Lango's colours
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
    const snowMat = mat(0xfff1f4, { roughness: 0.9, sheen: 1, sheenColor: new THREE.Color(0xffb3c4) });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48), snowMat); ground.rotation.x = -Math.PI / 2; E.add(ground);
    // Hills and mountains
    for (const [x, z, r, h] of [[-14, -22, 14, 0.5], [16, -26, 18, 0.45], [2, -40, 26, 0.5]] as const) { const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16), snowMat); hill.scale.y = h; hill.position.set(x, -r * h * 0.55, z); E.add(hill); }
    const rock = mat(0x5c0f2c, { roughness: 1 });
    for (const [x, z, r, h] of [[-30, -70, 16, 26], [-6, -80, 20, 34], [24, -74, 18, 28], [48, -70, 15, 22]] as const) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), rock); m.position.set(x, h / 2 - 2, z); E.add(m);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.36, h * 0.36, 7), snowMat); cap.position.set(x, h - 2 - h * 0.18 + 0.05, z); E.add(cap);
    }
    // Pine trees with snow
    const green = mat(0x0f5a3c, { roughness: 0.9, sheen: 0.4, sheenColor: new THREE.Color(0x7dffb8) }); const trunk = mat(0x5b3a1e);
    for (const [x, z, s] of [[-5.5, -3, 1.2], [-7.5, 1, 0.9], [-3.6, -7, 1.4], [8.5, -8, 1.5], [11, -3, 1.1], [5, -12, 1.7], [-10, -10, 1.6], [13.5, -13, 1.8]] as const) {
      const t = new THREE.Group(); t.position.set(x, 0, z); t.scale.setScalar(s);
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.6, 8), trunk); tr.position.y = 0.3; t.add(tr);
      for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.9 - i * 0.22, 1.1, 10), green); c.position.y = 1 + i * 0.62; t.add(c); const sn = new THREE.Mesh(new THREE.ConeGeometry(0.5 - i * 0.12, 0.45, 10), snowMat); sn.position.y = 1.36 + i * 0.62; t.add(sn); }
      E.add(t);
    }
    // Moon with a halo, and stars
    const moon = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 24), new THREE.MeshBasicMaterial({ color: 0xffe9c4 })); moon.position.set(34, 44, -120); E.add(moon);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,214,170,0.9)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); halo.scale.setScalar(46); halo.position.copy(moon.position); E.add(halo);
    const sp = new Float32Array(360 * 3);
    for (let i = 0; i < 360; i++) { const a = (i * 0.618) * Math.PI * 2; const y = 8 + ((i * 53) % 100) * 0.9; const r = 150; sp[i * 3] = Math.cos(a) * r; sp[i * 3 + 1] = y; sp[i * 3 + 2] = -Math.abs(Math.sin(a) * r) - 20; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    E.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.9, sizeAttenuation: true, transparent: true, opacity: 0.9 })));
    const moonLight = new THREE.DirectionalLight(0xffb8dc, 1.5); moonLight.position.set(20, 30, -40); E.add(moonLight);
    this.scene.fog = new THREE.FogExp2(0x8e1238, 0.008);
    this.scene.add(E);

    // Falling snow around the camera
    const n = 420; const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { p[i * 3] = ((i * 71) % 400) / 10 - 20; p[i * 3 + 1] = ((i * 37) % 180) / 10; p[i * 3 + 2] = ((i * 113) % 300) / 10 - 22; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.snow = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTexture('rgba(255,255,255,1)'), size: 0.14, transparent: true, depthWrite: false, opacity: 0.9 }));
    this.scene.add(this.snow);

    // The sleigh: big, red and gold, with carved scrolls, a string of warm lights, velvet seat and gifts
    const R = this.rig; R.position.copy(RIG);
    const SL = new THREE.Group(); SL.scale.setScalar(SLEIGH); R.add(SL);
    const red = mat(0xb00d24, { roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12 }); const gold = mat(0xf5b400, { roughness: 0.2, metalness: 1 });
    const woodM = mat(0x5a2d16, { roughness: 0.55, clearcoat: 0.4 }); const velvetSeat = mat(0x8e1238, { roughness: 0.9, sheen: 1, sheenColor: new THREE.Color(0xff8fc0), sheenRoughness: 0.4 });
    const shape = new THREE.Shape();
    shape.moveTo(-1.5, 0.35); shape.lineTo(1.25, 0.35); shape.quadraticCurveTo(1.9, 0.4, 2.0, 1.0); shape.quadraticCurveTo(2.02, 1.3, 1.75, 1.28);
    shape.quadraticCurveTo(1.6, 0.95, 1.1, 0.95); shape.lineTo(-0.5, 0.95); shape.quadraticCurveTo(-1.0, 1.0, -1.15, 1.75); shape.quadraticCurveTo(-1.7, 1.7, -1.75, 0.9); shape.quadraticCurveTo(-1.75, 0.4, -1.5, 0.35);
    const lightPts: THREE.Vector3[] = [];
    for (const z of [-0.72, 0.72]) {
      const side = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }), red); side.position.z = z - 0.04; SL.add(side);
      const out = z > 0 ? z + 0.09 : z - 0.09;
      // Carved golden scrolls and a star on each side
      for (const [cx, cy, r, a0] of [[-0.9, 0.72, 0.2, 0.4], [-0.35, 0.66, 0.15, 3.4], [0.35, 0.66, 0.15, 0.2], [0.95, 0.7, 0.19, 3.0], [1.62, 0.92, 0.13, 1.2], [-1.4, 1.25, 0.16, 4.2]] as const) {
        const curl = new THREE.Mesh(new THREE.TorusGeometry(r, 0.022, 6, 22, Math.PI * 1.55), gold); curl.position.set(cx, cy, out); curl.rotation.z = a0; SL.add(curl);
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), gold); dot.position.set(cx, cy, out); SL.add(dot);
      }
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), gold); star.scale.z = 0.35; star.position.set(0, 0.66, out); SL.add(star);
      // Gold runners that curl up at the front, with struts
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-2.0, 0.2, z * 1.08), new THREE.Vector3(-1.9, 0.07, z * 1.08), new THREE.Vector3(0, 0.05, z * 1.08), new THREE.Vector3(1.9, 0.08, z * 1.08), new THREE.Vector3(2.55, 0.5, z * 1.08), new THREE.Vector3(2.4, 1.0, z * 1.08), new THREE.Vector3(2.1, 0.95, z * 1.08)]);
      SL.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.05, 8), gold));
      for (const x of [-1.1, 0, 1.0]) { const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 8), gold); strut.position.set(x, 0.22, z * 1.08); SL.add(strut); }
      const trimPts = [new THREE.Vector3(-1.15, 1.75, z), new THREE.Vector3(-0.95, 1.05, z), new THREE.Vector3(-0.4, 0.97, z), new THREE.Vector3(1.1, 0.97, z), new THREE.Vector3(1.62, 1.0, z), new THREE.Vector3(1.78, 1.28, z)];
      const trimCurve = new THREE.CatmullRomCurve3(trimPts);
      SL.add(new THREE.Mesh(new THREE.TubeGeometry(trimCurve, 40, 0.04, 8), gold));
      for (let i = 0; i <= 9; i++) lightPts.push(trimCurve.getPoint(i / 9).add(new THREE.Vector3(0, 0.07, z > 0 ? 0.05 : -0.05)));
    }
    const floor = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.1, 1.44), woodM); floor.position.set(-0.1, 0.4, 0); SL.add(floor);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.15, 1.44), red); back.position.set(-1.45, 1.0, 0); back.rotation.z = 0.18; SL.add(back);
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.6, 1.44), red); front.position.set(1.35, 0.68, 0); front.rotation.z = -0.3; SL.add(front);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.22, 1.3), velvetSeat); seat.position.set(0.15, 0.62, 0); SL.add(seat);
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.6, 1.3), velvetSeat); seatBack.position.set(-0.3, 0.95, 0); seatBack.rotation.z = 0.12; SL.add(seatBack);
    // Gifts stacked at the back, around the place for the bag
    const giftCols = [0xec2d5e, 0xf5b400, 0xffffff, 0xc81e4c, 0x1f8a5b];
    [[-1.05, 0.62, 0.42, 0.34, 0], [-1.05, 0.62, -0.44, 0.3, 1], [-0.72, 0.6, 0.46, 0.26, 2], [-1.1, 0.93, 0.4, 0.22, 3], [-0.72, 0.58, -0.48, 0.22, 4]].forEach(([x, y, z, s, c]) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), mat(giftCols[c], { roughness: 0.4, clearcoat: 0.6 })); box.position.set(x, y + s / 2 - 0.16, z); box.rotation.y = c * 0.4; SL.add(box);
      const rb = new THREE.Mesh(new THREE.BoxGeometry(s * 1.03, s * 1.03, s * 0.16), gold); rb.position.copy(box.position); rb.rotation.copy(box.rotation); SL.add(rb);
      const bow = new THREE.Mesh(new THREE.TorusKnotGeometry(s * 0.14, s * 0.045, 24, 6), gold); bow.position.set(x, box.position.y + s / 2 + s * 0.08, z); bow.rotation.x = Math.PI / 2; SL.add(bow);
    });
    // The string of lights: one draw call, glowing
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }), lightPts.length);
    const m4 = new THREE.Matrix4(); lightPts.forEach((p, i) => { m4.makeTranslation(p.x, p.y, p.z); bulbs.setMatrixAt(i, m4); }); SL.add(bulbs);
    const bulbGlow = new Float32Array(lightPts.length * 3); lightPts.forEach((p, i) => bulbGlow.set([p.x, p.y, p.z], i * 3));
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bulbGlow, 3));
    this.bulbs = new THREE.Points(bg, new THREE.PointsMaterial({ map: glowTexture('rgba(255,214,130,1)'), size: 0.75, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); SL.add(this.bulbs);
    const lantern = new THREE.PointLight(0xffd98a, 9, 14); lantern.position.set(1.5, 1.9, 0); SL.add(lantern);
    const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,217,138,1)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); lampGlow.scale.setScalar(1.1); lampGlow.position.set(1.85, 1.45, 0); SL.add(lampGlow);

    // The reindeer: three pairs in red and gold harness, the leader with a glowing nose
    const hide = mat(0x9a6538, { roughness: 0.8 }); const hideDark = mat(0x6b4423, { roughness: 0.8 }); const antler = mat(0xe6c592, { roughness: 0.6 }); const cream = mat(0xf3e2c8, { roughness: 0.9 });
    const strap = mat(0xb00d24, { roughness: 0.5 }); const hoofM = mat(0x1a120c); const eyeM = mat(0x111111, { roughness: 0.1 });
    const deerGlowTex = glowTexture('rgba(255,205,120,1)');
    DEER_X.forEach((dx, row) => [-0.8, 0.8].forEach((dz, col) => {
      const lead = row === DEER_X.length - 1 && col === 1;
      const d = new THREE.Group(); d.position.set(dx, 0, dz); d.scale.setScalar(1.25);
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.75, 8, 16), hide); body.rotation.z = Math.PI / 2; body.position.y = 1.02; d.add(body);
      const chest = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 10), cream); chest.position.set(0.5, 0.98, 0); chest.scale.set(0.8, 1, 0.9); d.add(chest);
      const head = new THREE.Group(); head.position.set(0.5, 1.2, 0); d.add(head);
      const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.4, 6, 12), hide); neck.position.set(0.12, 0.18, 0); neck.rotation.z = -0.6; head.add(neck);
      const hd = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), hide); hd.scale.set(1.35, 0.95, 0.9); hd.position.set(0.4, 0.48, 0); head.add(hd);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 10), lead ? new THREE.MeshStandardMaterial({ color: 0xff2a2a, emissive: 0xff2a2a, emissiveIntensity: 2.5 }) : hoofM); nose.position.set(0.66, 0.46, 0); head.add(nose);
      for (const s of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), eyeM); eye.position.set(0.48, 0.55, s * 0.14); head.add(eye);
        const a1 = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.46, 6), antler); a1.position.set(0.3, 0.84, s * 0.13); a1.rotation.set(s * 0.35, 0, 0.25); head.add(a1);
        const a2 = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.24, 6), antler); a2.position.set(0.36, 0.97, s * 0.22); a2.rotation.set(s * 0.9, 0, -0.5); head.add(a2);
        const a3 = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.2, 6), antler); a3.position.set(0.2, 0.95, s * 0.2); a3.rotation.set(s * 0.7, 0, 0.7); head.add(a3);
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), hideDark); ear.scale.set(0.5, 1, 1.4); ear.position.set(0.26, 0.6, s * 0.19); head.add(ear);
      }
      const tail = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), cream); tail.position.set(-0.7, 1.15, 0); d.add(tail);
      // Harness: collar with a bell, and a band round the body with gold studs
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.04, 8, 20), strap); collar.position.set(0.52, 1.25, 0); collar.rotation.set(0, Math.PI / 2, 0.5); d.add(collar);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), gold); bell.position.set(0.62, 1.05, 0); d.add(bell);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.035, 8, 22), strap); band.position.set(0.05, 1.02, 0); band.rotation.y = Math.PI / 2; d.add(band);
      for (const s of [-1, 1]) { const stud = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), gold); stud.position.set(0.05, 1.12, s * 0.3); d.add(stud); }
      const legs: THREE.Group[] = [];
      for (const [lx, lz] of [[0.42, 0.15], [0.42, -0.15], [-0.42, 0.15], [-0.42, -0.15]]) {
        const leg = new THREE.Group(); leg.position.set(lx, 0.85, lz);
        const l = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.62, 4, 8), hideDark); l.position.y = -0.4; leg.add(l);
        const hoof = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), hoofM); hoof.position.y = -0.8; leg.add(hoof);
        d.add(leg); legs.push(leg);
      }
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: deerGlowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); glow.scale.setScalar(3.4); glow.position.set(0.1, 1.0, 0); d.add(glow);
      R.add(d); this.deer.push({ g: d, legs, head, glow });
    }));
    // What ties the team to the sleigh: a gold pole down the middle, red traces along both sides, and the reins
    const lastX = DEER_X[DEER_X.length - 1];
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, lastX - 2.6, 8), gold); pole.rotation.z = Math.PI / 2; pole.position.set((lastX + 3.4) / 2, 1.15, 0); R.add(pole);
    for (const dx of DEER_X) { const yoke = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 8), gold); yoke.rotation.x = Math.PI / 2; yoke.position.set(dx + 0.62, 1.5, 0); R.add(yoke); }
    for (const z of [-0.8, 0.8]) {
      const pts = [new THREE.Vector3(2.9, 1.35, z * 0.9)]; for (const dx of DEER_X) pts.push(new THREE.Vector3(dx - 0.6, 1.22, z + (z > 0 ? 0.36 : -0.36)), new THREE.Vector3(dx + 0.62, 1.5, z + (z > 0 ? 0.3 : -0.3)));
      R.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.028, 6), strap));
      R.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(SEAT.x + 0.75, SEAT.y + 1.15, z * 0.3), new THREE.Vector3(3.2, 1.75, z * 0.6), new THREE.Vector3(DEER_X[0] + 1.0, 1.95, z)]), 24, 0.018, 6), woodM));
    }
    this.scene.add(R);

    // The magic bag: big, deep red velvet with a gold cord, glowing from inside
    const B = this.bag; B.position.copy(BAG); B.scale.setScalar(BAG_S);
    const sackM = mat(0x8a0f2a, { roughness: 0.92, sheen: 1, sheenColor: new THREE.Color(0xff7aa8), sheenRoughness: 0.45 });
    const sack = new THREE.Mesh(new THREE.SphereGeometry(0.62, 28, 22), sackM); sack.scale.set(1, 1.05, 0.95); sack.position.y = 0.6; B.add(sack);
    const neckM = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.5, 0.36, 22, 1, true), mat(0x9c1433, { roughness: 0.92, side: THREE.DoubleSide })); neckM.position.y = 1.2; B.add(neckM);
    this.bagMouth = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.07, 10, 28), mat(0xffffff, { roughness: 1 })); this.bagMouth.rotation.x = Math.PI / 2; this.bagMouth.position.y = 1.38; B.add(this.bagMouth);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.04, 8, 24), gold); tie.rotation.x = Math.PI / 2; tie.position.y = 1.1; B.add(tie);
    for (let i = 0; i < 7; i++) { const a = i * 0.9; const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), gold); st.position.set(Math.cos(a) * 0.6, 0.35 + (i % 3) * 0.25, Math.sin(a) * 0.57); st.scale.setScalar(0.8 + (i % 2) * 0.5); B.add(st); }
    const inside = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,211,110,1)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); inside.scale.setScalar(1.7); inside.position.y = 1.45; inside.name = 'glow'; B.add(inside);
    this.bagLight.position.y = 1.6; B.add(this.bagLight);
    this.scene.add(B);

    // The notes: what Santa learned, as glowing cards in the air
    notes.slice(0, 5).forEach((n, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: noteTexture(n), transparent: true, depthWrite: false, opacity: 0 }));
      s.scale.set(2.3, 1.0, 1);
      // Side by side on a wide screen; one staggered column above him on a phone.
      const tallScreen = this.camera.aspect < 0.8;
      const from = tallScreen
        ? new THREE.Vector3(STAND.x - 0.3 + (i % 2) * 0.9, 3.7 + i * 0.62, STAND.z + 0.6)
        : new THREE.Vector3(STAND.x - 2.2 + (i % 2) * 3.4 + (i === 4 ? -1.7 : 0), 4.6 - Math.floor(i / 2) * 1.15, STAND.z + 0.6 + (i % 2) * 0.3);
      s.position.copy(from);
      this.scene.add(s); this.notes.push({ s, from, at: 4.8 + i * 0.8 });
    });
    // Golden letters (from the summaries, never the transcript) and a stream of light that spiral into the bag
    const chars = (notes.map((n) => n.text).join('').replace(/[^\p{L}]/gu, '').toUpperCase() + 'LANGO').split('');
    for (let j = 0; j < 14; j++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: letterTexture(chars[(j * 3) % chars.length]), transparent: true, depthWrite: false, opacity: 0, blending: THREE.AdditiveBlending }));
      this.scene.add(s); this.letters.push(s);
    }
    const sn2 = 90; const sp2 = new Float32Array(sn2 * 3).fill(-999);
    const sg2 = new THREE.BufferGeometry(); sg2.setAttribute('position', new THREE.BufferAttribute(sp2, 3));
    this.stream = new THREE.Points(sg2, new THREE.PointsMaterial({ map: glowTexture('rgba(255,226,150,1)'), size: 0.22, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    this.stream.frustumCulled = false; this.scene.add(this.stream);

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
    this.model?.pose(this.puppet, this.face);
    if (!this.wait) this.renderer.render(this.scene, this.camera);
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
    const speaking = m === 'speaking';

    P.laugh = lerp(P.laugh, laughing ? 1 : 0, k);
    P.talk = lerp(P.talk, speaking && far < 0 ? 1 : 0, k);
    P.listen = lerp(P.listen, m === 'listening' && far < 0 ? 1 : 0, k);
    P.think = lerp(P.think, m === 'thinking' && far < 0 ? 1 : 0, k);
    P.wave = lerp(P.wave, (m === 'happy' && far < 0) || (far > 14.8 && far < 17.6 && !still) ? 1 : 0, k);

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
    if (this.model) {
      const F = this.face, o = this.mouthMesh.scale.y - 0.2; // 0..1, already smoothed
      const sp = speaking ? 1 : 0;
      F.open = Math.min(1, o * (0.95 - P.laugh * 0.2));
      F.round = sp * o * (0.5 + 0.5 * Math.sin(t * 6.3)) * 0.45;
      F.wide = sp * o * (0.5 + 0.5 * Math.sin(t * 4.1 + 2)) * 0.35;
      F.smile = Math.min(1, 0.22 + P.laugh * 0.75 + P.listen * 0.2 + P.wave * 0.5);
      F.blink = lerp(F.blink, this.blink > 0 && !still ? 1 : P.laugh * 0.55, 0.5);
      F.browUp = Math.min(1, P.listen * 0.7 + P.laugh * 0.3 + P.talk * (0.15 + Math.max(0, Math.sin(t * 2.1)) * 0.25));
      F.browDown = P.think * 0.55;
    }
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
    (this.treeLights.material as THREE.PointsMaterial).opacity = 0.8 + Math.sin(t * 2.4) * 0.18 * mo;
    if (!still) this.snowTime.value += dt; // with reduced motion the flakes hang still
    this.snowStill.value = still ? 1 : 0;
    this.snowPx.value = this.renderer.domElement.height;
    this.roomSnow.visible = far < 3; // the goodbye has its own snowfall
    (this.sparkles.material as THREE.PointsMaterial).opacity = far < 0 ? 0.55 + Math.sin(t * 3) * 0.25 : Math.max(0, 0.8 - far * 0.4);

    if (far < 0) {
      // Dragging turns him; he swings back to face you.
      this.yawVel *= 0.92; this.yaw = lerp(this.yaw + this.yawVel * 0.2, 0, 1 - Math.exp(-dt * 0.9));
      this.santa.position.set(0, drop, 0);
      this.santa.rotation.y = this.yaw + spin + Math.sin(t * 0.5) * 0.05 * mo;
      // Sitting: legs out in front, with a little kick when he laughs. The chair turns with him.
      this.legL.rotation.x = -1.42 - ha * 0.18; this.legR.rotation.x = -1.42 - (P.laugh * 0.18 - ha * 0.18);
      this.chair.rotation.y = this.yaw; this.setChair(still ? 1 : Math.max(0.001, ease(clamp01(t / 0.7))));
      this.camera.position.set(0, this.midY + 0.15, this.dist);
      this.camera.lookAt(0, this.midY, 0);
      return;
    }
    this.farewell(far, t, dt, still);
  }

  /** A point given in the sleigh team's own space, as a place in the world. */
  private inRig(out: THREE.Vector3, x: number, y: number, z: number) { return out.set(x, y, z).applyEuler(this.rig.rotation).add(this.rig.position); }

  /** The line has been said (or could not be): the goodbye may end. */
  voiceEnded() { this.voiceDone = true; }

  /** The goodbye, on one timeline (seconds). */
  private farewell(f: number, t: number, dt: number, still: boolean) {
    const T = still ? 14.6 : f; // reduced motion: a still picture of Santa aboard, reins in hand
    const R = this.rig; const P = this.v1, Q = this.v2, cam = this.v3, look = this.v4, M = this.v5, H = this.v6;
    const aspect = this.camera.aspect;

    // The sleigh: a short run on the snow (15.2), then it climbs away toward the moon (16.8 on)
    const g = clamp01((T - 15.2) / 1.6), fl = clamp01((T - 16.8) / 5.4), fl2 = fl * fl;
    const shake = T > 14.7 && T < 15.3 ? Math.sin(T * 60) * 0.02 : 0;
    R.position.set(RIG.x + 7 * g * g + fl * 36, Math.pow(fl, 1.5) * 36 + shake, RIG.z - fl2 * 105);
    R.rotation.set(0, fl * 0.9, Math.sin(Math.min(1, fl * 1.5) * Math.PI * 0.5) * 0.3 * (1 - fl * 0.35));

    // Santa: up from the chair, to the bag, later with the bag to the sleigh, and aboard
    const sit = 1 - span(T, 1.1, 1.8);
    const walk1 = span(T, 2.7, 4.2), walk2 = span(T, 10.8, 12.6), aboard = span(T, 13.3, 14.3);
    const stepping = (T > 2.7 && T < 4.2) || (T > 10.8 && T < 12.6);
    const step = stepping ? Math.sin(T * 9) : 0;
    P.set(0, 0, 0).lerp(STAND, walk1).lerp(BOARD, walk2);
    const yawBag = Math.atan2(BAG.x - STAND.x, BAG.z - STAND.z);
    let yaw = lerp(0, Math.atan2(STAND.x, STAND.z), span(T, 1.9, 2.7));
    yaw = lerp(yaw, yawBag, span(T, 4.1, 4.7));
    yaw = lerp(yaw, Math.atan2(BOARD.x - STAND.x, BOARD.z - STAND.z), span(T, 10.3, 10.9));
    yaw = lerp(yaw, Math.PI, span(T, 12.5, 13.0)); // he faces the sleigh to set the bag down
    yaw = lerp(yaw, Math.PI / 2, aboard);
    this.inRig(Q, SEAT.x, SEAT.y, SEAT.z);
    P.lerp(Q, aboard); P.y += Math.sin(aboard * Math.PI) * 1.7 + Math.abs(step) * 0.06;
    const seated = Math.max(sit, span(T, 13.9, 14.3));
    this.legL.rotation.x = step * 0.6 - 1.42 * seated; this.legR.rotation.x = -step * 0.6 - 1.42 * seated;
    this.setChair(1 - span(T, 1.7, 2.5)); this.chair.visible = this.chair.scale.x > 0.01;
    if (this.model) this.model.seatY = lerp(0.93, 0.5, span(T, 1.8, 2.4)); // the sleigh's bench is lower than his chair
    if (aboard >= 1) { this.santa.position.copy(Q); this.santa.quaternion.copy(R.quaternion).multiply(this.qSide); }
    else { this.santa.position.copy(P); this.santa.rotation.set(0, yaw, 0); }
    if (this.shadowMesh) this.shadowMesh.visible = aboard < 0.2;
    const waving = T > 14.8 && T < 17.6;
    if (aboard >= 1) this.head.rotation.y += -0.85 * span(T, 14.6, 15.0) * (1 - span(T, 17.4, 18.2)); // he looks at you

    // The bag: opens and glows, swallows the words, is tied, carried on his shoulder and set in the sleigh
    const openB = span(T, 4.2, 4.8) * (1 - span(T, 9.75, 10.2));
    const lifted = span(T, 10.2, 10.8), placed = span(T, 12.7, 13.3);
    this.bagMouth.scale.setScalar(0.3 + openB * 0.8);
    const glow = this.bagGlow!; glow.material.opacity = openB; glow.scale.setScalar(1.4 + openB * 0.7 + Math.sin(t * 6) * 0.1);
    this.bagLight.intensity = openB * 9;
    M.set(BAG.x, 1.5 * BAG_S, BAG.z); // the mouth of the bag
    H.set(STAND.x + Math.sin(yawBag) * 0.75, 2.15, STAND.z + Math.cos(yawBag) * 0.75); // between his hands
    let reach = 0, put = 0, gulp = 0;
    const c = STAND;
    this.notes.forEach((n, i) => {
      const appear = span(T, 0.5 + i * 0.25, 1.2 + i * 0.25);
      const d = T - n.at; const s = n.s;
      const r0 = Math.hypot(n.from.x - c.x, n.from.z - c.z) || 0.01, a0 = Math.atan2(n.from.z - c.z, n.from.x - c.x);
      let size = 1;
      if (d <= 0) { s.position.copy(n.from); s.position.y += Math.sin(t * 1.4 + i) * 0.08; }
      else if (d < 1.0) { // once around him, coming down to his hands' height
        const u = ease(d / 1.0); const a = a0 + u * Math.PI * 2, r = lerp(r0, 1.45, u);
        s.position.set(c.x + Math.cos(a) * r, lerp(n.from.y, 2.5, u), c.z + Math.sin(a) * r); size = lerp(1, 0.6, u);
      } else if (d < 1.45) { // he catches it
        const u = ease((d - 1.0) / 0.45); s.position.set(c.x + Math.cos(a0) * 1.45, 2.5, c.z + Math.sin(a0) * 1.45).lerp(H, u); size = lerp(0.6, 0.4, u); reach = Math.max(reach, Math.sin(u * Math.PI * 0.5));
      } else { // and puts it in the bag
        const u = ease((d - 1.45) / 0.45); s.position.copy(H).lerp(M, u); s.position.y += Math.sin(u * Math.PI) * 0.35; size = lerp(0.4, 0.1, u);
        if (u < 1) { put = Math.max(put, Math.sin(u * Math.PI)); reach = Math.max(reach, 1 - u); gulp = Math.max(gulp, u > 0.7 ? Math.sin(((u - 0.7) / 0.3) * Math.PI) : 0); }
      }
      s.material.opacity = appear * (1 - span(d, 1.75, 1.9)); s.visible = s.material.opacity > 0.01;
      s.material.rotation = d > 1.0 ? (i % 2 ? 0.5 : -0.5) * span(d, 1.0, 1.9) : 0;
      const k = aspect < 0.8 ? 0.78 : 1; s.scale.set(2.3 * size * k, 1.0 * size * k, 1);
    });
    // Letters and the stream of light: a spiral around him that narrows into the bag
    const spiral = (out: THREE.Vector3, u: number, a: number) => {
      const r = 2.0 * Math.pow(1 - u, 0.8) + 0.12, k = u * u;
      return out.set(lerp(c.x, M.x, k) + Math.cos(a) * r, lerp(0.5 + 3.1 * Math.sin(u * Math.PI * 0.8), M.y, k * u), lerp(c.z, M.z, k) + Math.sin(a) * r);
    };
    this.letters.forEach((s, j) => {
      const u = clamp01((T - (4.7 + j * 0.34)) / 1.8);
      spiral(s.position, u, j * 2.4 + u * Math.PI * 3);
      s.material.opacity = u > 0 && u < 1 ? Math.min(1, Math.sin(u * Math.PI) * 1.6) : 0; s.visible = s.material.opacity > 0.01;
      s.scale.setScalar(0.42 * (1 - 0.6 * u));
    });
    const streamOn = span(T, 4.6, 5.2) * (1 - span(T, 9.4, 9.9));
    (this.stream.material as THREE.PointsMaterial).opacity = streamOn; this.stream.visible = streamOn > 0;
    if (streamOn > 0) {
      const sp = this.stream.geometry.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < sp.count; k++) { const u = (T * 0.55 + k / sp.count) % 1; spiral(Q, u, k * 0.7 + u * Math.PI * 3); sp.setXYZ(k, Q.x, Q.y, Q.z); }
      sp.needsUpdate = true;
    }
    // Where the bag is
    const B = this.bag;
    const sx = Math.sin(yaw), cx = Math.cos(yaw);
    Q.set(P.x + 0.5 * cx - 0.35 * sx, P.y + 1.35, P.z - 0.5 * sx - 0.35 * cx); // over his right shoulder
    B.position.copy(BAG).lerp(Q, lifted);
    B.rotation.set(0, 0, 0);
    if (placed > 0) { this.inRig(Q, BAG_IN.x, BAG_IN.y, BAG_IN.z); B.position.lerp(Q, placed); B.position.y += Math.sin(placed * Math.PI) * 0.9; }
    if (placed >= 1) B.quaternion.copy(R.quaternion);
    const bs = BAG_S * lerp(1, 0.9, lifted);
    B.scale.set(bs * (1 + gulp * 0.12), bs * (1 - gulp * 0.08), bs * (1 + gulp * 0.12));

    // His arms on top of the pose: holding the bag open, catching, putting in, carrying, holding the reins
    const hold = openB * (1 - reach) * (1 - put);
    const carry = lifted * (1 - placed);
    const reins = span(T, 14.2, 14.7);
    const aR = this.armR.rotation, aL = this.armL.rotation, fR = this.foreR.rotation, fL = this.foreL.rotation;
    aR.x -= hold * 0.9 + reach * 2.2 + put * 1.0 + carry * 2.7 + reins * (waving ? 0 : 1.1); fR.x -= hold * 0.6 + reach * 0.3 + put * 0.9 + carry * 0.9 + reins * (waving ? 0 : 0.5);
    aL.x -= hold * 0.9 + reach * 2.2 + put * 1.0 + reins * 1.1; fL.x -= hold * 0.6 + reach * 0.3 + put * 0.9 + reins * 0.5;
    this.torso.rotation.x += put * 0.22 + span(T, 12.7, 13.0) * (1 - span(T, 13.1, 13.3)) * 0.25;

    // The reindeer: they paw and toss their heads, light gathers around them, then they gallop
    const energy = span(T, 13.6, 15.0), run = span(T, 15.1, 15.6), light = span(T, 14.2, 15.4);
    const tm = still ? 0 : t; // reduced motion: the team stands still
    this.deer.forEach((d, i) => {
      const ph = tm * (7 + run * 6) + i * 1.3;
      d.g.position.y = Math.abs(Math.sin(ph)) * (0.05 * energy + 0.16 * run);
      d.g.rotation.z = Math.sin(ph * 0.5) * 0.05 * energy * (1 - run);
      d.head.rotation.z = Math.sin(tm * 2.1 + i) * 0.06 + Math.sin(ph * 0.5 + 1) * 0.22 * energy * (1 - run * 0.6);
      d.legs.forEach((l, j) => { l.rotation.z = Math.sin(ph + (j < 2 ? 0 : Math.PI)) * 0.75 * run + (j === (i % 2) ? Math.max(0, Math.sin(ph)) * 0.5 * energy * (1 - run) : 0); });
      d.glow.material.opacity = light * (0.45 + Math.sin(tm * 5 + i) * 0.12); d.glow.visible = light > 0.01;
    });
    (this.bulbs.material as THREE.PointsMaterial).opacity = 0.7 + Math.sin(tm * 4) * 0.25;

    // The trail: new sparks at the back of the sleigh while it flies
    if ((g > 0.3 || fl > 0) && fl < 1 && !still) {
      for (let j = 0; j < 4; j++) {
        const i = this.trailHead = (this.trailHead + 1) % this.trailAge.length;
        this.inRig(Q, -3.2 + Math.random() * 0.6, 0.3 + Math.random() * 0.9, (Math.random() - 0.5) * 2.2);
        this.trailPos[i * 3] = Q.x; this.trailPos[i * 3 + 1] = Q.y; this.trailPos[i * 3 + 2] = Q.z; this.trailAge[i] = 0;
      }
    }
    if (g > 0.3 || fl > 0) {
      for (let i = 0; i < this.trailAge.length; i++) { this.trailAge[i] += dt; if (this.trailAge[i] < 9) this.trailPos[i * 3 + 1] -= dt * 0.35; }
      this.trail.geometry.attributes.position.needsUpdate = true;
    }
    (this.trail.material as THREE.PointsMaterial).opacity = g > 0.3 || fl > 0 ? 1 : 0;

    // Snow: it falls, and swirls up around the team before the take-off
    const swirl = light * (1 - fl);
    if (!still) { const sp = this.snow.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < sp.count; i++) { let y = sp.getY(i) - dt * (0.7 + (i % 5) * 0.12) + swirl * dt * Math.sin(t * 2 + i) * 2.2; if (y < 0) y += 18; if (y > 18) y -= 18; sp.setY(i, y); sp.setX(i, sp.getX(i) + (Math.sin(t + i) * 0.15 + Math.cos(t * 1.7 + i * 0.5) * 2.4 * swirl) * dt); } sp.needsUpdate = true; }

    // The camera, in shots. A tall phone screen stands further back.
    const zb = Math.max(1, Math.min(2.4, 1.0 / aspect)), zs = Math.min(1.55, zb);
    if (T < 4.3) { // he gets up and walks to his bag
      look.set(P.x * 0.8 + 0.2, 1.7 + (zb > 1.3 ? 1.2 * span(T, 0.4, 2.6) : 0), P.z * 0.5); cam.set(look.x - 0.4, look.y + 0.4, look.z + 7.4 * zb);
    } else if (T < 10.2) { // a slow arc around Santa and the bag while the words fly in
      const a = -0.4 + span(T, 4.3, 10.2) * 0.8, d = 7.2 * zb;
      look.set(1.4, 2.0 + (zb > 1.3 ? 1.3 : 0.5), 1.45); cam.set(look.x + Math.sin(a) * d, look.y + 0.7, look.z + Math.cos(a) * d);
    } else if (T < 13.3) { // the whole sleigh and team, seen from ahead of the reindeer, as he brings the bag
      look.set(RIG.x + 3.6, 1.9, RIG.z); cam.set(RIG.x + 15.5, 3.4 + T * 0.03, RIG.z + 8.5).sub(look).multiplyScalar(Math.min(2.1, zb)).add(look);
    } else if (T < 15.6) { // close on Santa in his seat
      this.inRig(look, SEAT.x, SEAT.y + 1.95, SEAT.z); cam.set(3.4 - (T - 13.3) * 0.25, 1.0, 4.2).multiplyScalar(zs * 1.15).add(look);
    } else if (T < 17.3) { // wide: the team runs
      this.inRig(look, 4.5, 1.7, 0); cam.set(RIG.x + 21, 2.4, RIG.z + 10).sub(look).multiplyScalar(zs).add(look); cam.y = Math.max(cam.y, 1.0);
    } else if (T < 19.2) { // from the side, low, as it leaves the ground
      this.inRig(look, 3.5, 1.4, 0); cam.set(look.x + 2.5, Math.max(0.7, look.y - 2.2), look.z + 13 * zs);
    } else { // from the air, behind it, as it flies to the moon
      if (!this.holdSet) { this.holdSet = true; this.inRig(this.hold, -9, 4.5, 5); }
      this.hold.y += dt * 1.2; cam.copy(this.hold); this.inRig(look, 2, 1.5, 0);
    }
    this.frame(still ? 0 : 1 - span(f, 0.2, 1.6));
    const cut = this.lastShot !== (T < 4.3 ? 0 : T < 10.2 ? 1 : T < 13.3 ? 2 : T < 15.6 ? 3 : T < 17.3 ? 4 : T < 19.2 ? 5 : 6);
    this.lastShot = T < 4.3 ? 0 : T < 10.2 ? 1 : T < 13.3 ? 2 : T < 15.6 ? 3 : T < 17.3 ? 4 : T < 19.2 ? 5 : 6;
    if (still || (cut && this.lastShot > 1)) this.camera.position.copy(cam); else this.camera.position.lerp(cam, 1 - Math.exp(-dt * 5));
    this.camera.lookAt(look);

    // The caption, his last line, and the fade to white once he has said it
    const cap = T > 4.6 && T < 10 && !still ? 'pack' : null;
    if (cap !== this.caption) { this.caption = cap; this.o.onCaption?.(cap); }
    if (!this.packSent && (still ? f > 0.2 : T >= 1.6)) { this.packSent = true; this.o.onPack?.(); }
    if (!this.cueSent && (still ? f > 0.5 : T >= 14.8)) { this.cueSent = true; if (this.o.onCue) this.o.onCue(); else this.voiceDone = true; }
    if (this.endAt < 0 && ((this.voiceDone && (still ? f > 2 : T >= 21.4)) || f >= (still ? 34 : 38))) this.endAt = f; // the cap is for a voice that never ends, so it is longer than everything he says
    this.o.onFade?.(this.endAt < 0 ? 0 : span(f, this.endAt, this.endAt + 0.9));
    if (this.endAt >= 0 && f >= this.endAt + 1 && !this.doneSent) { this.doneSent = true; this.o.onFarewellDone?.(); }
  }

  dispose() {
    this.disposed = true; this.gone.gone = true;
    this.stopLoad.abort(); if (this.slowTimer) clearTimeout(this.slowTimer);
    this.model?.dispose();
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
