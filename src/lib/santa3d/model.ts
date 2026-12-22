// The Santa character model (a rigged, skinned GLB with face shapes). It is an optional upgrade of the
// Santa built from code in world.ts: that one stays as the "puppet" that is posed every frame, and this
// model copies the puppet's pose onto its own skeleton, so every animation (sitting, talking, laughing,
// walking to the sleigh) is written once.
// The model file is a purchased asset. It is not kept in the repository; the app is told where it lives
// with EXPO_PUBLIC_SANTA_MODEL_URL. Without that address, or if the download fails, the code-built Santa
// is shown, exactly as before.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** The puppet's joints, as world.ts poses them. */
export type Puppet = {
  root: THREE.Object3D; torso: THREE.Object3D; head: THREE.Object3D;
  armL: THREE.Object3D; armR: THREE.Object3D; foreL: THREE.Object3D; foreR: THREE.Object3D;
  legL: THREE.Object3D; legR: THREE.Object3D;
};
export type Face = { open: number; smile: number; blink: number; browUp: number; browDown: number; round: number; wide: number };

type Joint = { bone: THREE.Bone; rest: THREE.Quaternion; fix: THREE.Quaternion };

const SCALE = 2.45; // the model is 1.5 tall; in the scene he stands about 3.7
const FACE_KEYS = ['vAh', 'vOO', 'vEE', 'smile', 'blink', 'browUp', 'browDown'] as const;

export class SantaModel {
  readonly group = new THREE.Group();
  private joints: Record<string, Joint> = {};
  private faces: { mesh: THREE.Mesh; at: Partial<Record<(typeof FACE_KEYS)[number], number>> }[] = [];
  /** How high his hips are when he stands, in the scene's units. */
  hipY = 2.1;
  /** The height of what he sits on (the chair's seat, the sleigh's bench). */
  seatY = 0.93;
  private q1 = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private q3 = new THREE.Quaternion(); private q4 = new THREE.Quaternion();
  private e = new THREE.Euler();
  private gInv = new THREE.Quaternion();
  private fingers: { bone: THREE.Bone; rest: THREE.Quaternion; axis: THREE.Vector3 }[] = [];

  /** `stop` ends the download when the screen is left or the wait is over, so no mobile data is spent for nothing. */
  static async load(url: string, signal: { gone: boolean }, stop: AbortSignal, onFound?: () => void): Promise<SantaModel | null> {
    const res = await fetch(url, { signal: stop });
    if (!res.ok) throw new Error('model ' + res.status);
    onFound?.(); // the server has the file and is sending it
    const data = await res.arrayBuffer();
    if (signal.gone) return null;
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '');
    if (signal.gone) { disposeTree(gltf.scene); return null; }
    return new SantaModel(gltf.scene);
  }

  private constructor(scene: THREE.Object3D) {
    this.group.add(scene);
    this.group.scale.setScalar(SCALE);
    scene.updateMatrixWorld(true);
    const bones: Record<string, THREE.Bone> = {};
    scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if ((o as THREE.Bone).isBone) bones[o.name.replace('CC_Base_', '')] = o as THREE.Bone;
      if (m.isMesh) {
        m.frustumCulled = false; // a skinned mesh moves away from the box it was measured in
        if (m.morphTargetDictionary) {
          const at: Partial<Record<(typeof FACE_KEYS)[number], number>> = {};
          for (const k of FACE_KEYS) if (m.morphTargetDictionary[k] != null) at[k] = m.morphTargetDictionary[k];
          this.faces.push({ mesh: m, at });
        }
      }
    });
    // The model's own left and right are told from where the bones are, not from their names.
    const sideOf = (name: string) => { const a = bones['L_' + name], b = bones['R_' + name]; if (!a || !b) return null; const ax = a.getWorldPosition(new THREE.Vector3()).x; const bx = b.getWorldPosition(new THREE.Vector3()).x; return ax < bx ? { neg: a, pos: b } : { neg: b, pos: a }; };
    const inv = scene.getWorldQuaternion(new THREE.Quaternion()).invert();
    const add = (key: string, bone: THREE.Bone | undefined, fix?: THREE.Quaternion) => {
      if (!bone) return;
      // Its resting direction, in the model's own space.
      this.joints[key] = { bone, rest: inv.clone().multiply(bone.getWorldQuaternion(new THREE.Quaternion())), fix: fix || new THREE.Quaternion() };
    };
    // The model rests with its arms straight out; the puppet's arms rest hanging down.
    const down = (sign: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), sign * Math.PI / 2);
    add('spine', bones.Spine01); add('head', bones.Head);
    const up = sideOf('Upperarm'), fo = sideOf('Forearm'), th = sideOf('Thigh'), ca = sideOf('Calf'), ha = sideOf('Hand');
    add('armL', up?.neg, down(1)); add('armR', up?.pos, down(-1));
    add('foreL', fo?.neg, down(1)); add('foreR', fo?.pos, down(-1));
    add('handL', ha?.neg, down(1)); add('handR', ha?.pos, down(-1));
    add('legL', th?.neg); add('legR', th?.pos); add('calfL', ca?.neg); add('calfR', ca?.pos);
    if (th) this.hipY = th.neg.getWorldPosition(new THREE.Vector3()).y;
    // Fingers curl a little, so the hands are relaxed mittens and not flat paddles.
    for (const [name, b] of Object.entries(bones)) {
      if (!/^(L|R)_(Index|Mid|Ring|Pinky)[1-3]$/.test(name)) continue;
      const child = b.children.find((c) => (c as THREE.Bone).isBone);
      const along = child ? child.position.clone().normalize() : new THREE.Vector3(0, 1, 0);
      // Curl around the axis that takes the finger toward the palm (down, in the resting pose).
      const wq = b.getWorldQuaternion(new THREE.Quaternion());
      const downLocal = new THREE.Vector3(0, -1, 0).applyQuaternion(wq.clone().invert());
      const axis = new THREE.Vector3().crossVectors(along, downLocal).normalize();
      if (axis.lengthSq() > 0.5) this.fingers.push({ bone: b, rest: b.quaternion.clone(), axis });
    }
    for (const f of this.fingers) f.bone.quaternion.copy(f.rest).multiply(this.q1.setFromAxisAngle(f.axis, 0.45));
  }

  /** Turn one bone so that, in the model's space, it is `turn` applied to its resting direction. */
  private aim(key: string, turn: THREE.Quaternion) {
    const j = this.joints[key]; if (!j) return;
    const parent = j.bone.parent!;
    parent.updateWorldMatrix(true, false);
    // parent, in the model's space (the group's own direction was read once for this frame, in pose)
    this.q3.copy(this.gInv).multiply(parent.getWorldQuaternion(this.q4));
    j.bone.quaternion.copy(this.q3.invert()).multiply(turn).multiply(j.fix).multiply(j.rest);
    // (turn * fix * rest) is the wanted direction; the line above expresses it for the bone's parent.
  }

  /** Copy the puppet's pose and the face. Call once a frame, after the puppet has been posed. */
  pose(p: Puppet, face: Face) {
    // How much he is sitting: the puppet's legs point forward when he sits.
    const sit = Math.max(0, Math.min(1, -(p.legL.rotation.x + p.legR.rotation.x) / 2 / 1.42));
    this.group.position.set(0, (p.torso.position.y - 0.55) - sit * Math.max(0, this.hipY - this.seatY - 0.1 * SCALE), sit * 0.1);
    this.group.updateWorldMatrix(true, false);
    this.group.getWorldQuaternion(this.gInv).invert();
    const T = this.q1.copy(p.torso.quaternion);
    this.aim('spine', T);
    this.aim('head', this.q2.copy(T).multiply(p.head.quaternion));
    for (const s of ['L', 'R'] as const) {
      const arm = s === 'L' ? p.armL : p.armR, fore = s === 'L' ? p.foreL : p.foreR, leg = s === 'L' ? p.legL : p.legR;
      this.q2.copy(T).multiply(arm.quaternion); this.aim('arm' + s, this.q2);
      this.q2.multiply(fore.quaternion); this.aim('fore' + s, this.q2); this.aim('hand' + s, this.q2);
      // Thigh from the puppet's leg; the knee bends as the leg comes up, so he sits with his feet down.
      const rx = leg.rotation.x;
      this.q2.setFromEuler(this.e.set(rx * 1.02, 0, (s === 'L' ? -1 : 1) * sit * 0.16)); this.aim('leg' + s, this.q2);
      const knee = Math.max(0, -rx - 0.55) * 1.72;
      this.q2.setFromEuler(this.e.set(rx * 1.02 + knee, 0, 0)); this.aim('calf' + s, this.q2);
    }
    for (const f of this.faces) {
      const w = f.mesh.morphTargetInfluences!; const a = f.at;
      if (a.vAh != null) w[a.vAh] = face.open;
      if (a.vOO != null) w[a.vOO] = face.round;
      if (a.vEE != null) w[a.vEE] = face.wide;
      if (a.smile != null) w[a.smile] = face.smile;
      if (a.blink != null) w[a.blink] = face.blink;
      if (a.browUp != null) w[a.browUp] = face.browUp;
      if (a.browDown != null) w[a.browDown] = face.browDown;
    }
  }

  dispose() { disposeTree(this.group); }
}

function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    m.geometry?.dispose?.();
    m.skeleton?.dispose?.();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    mats.forEach((x) => { for (const v of Object.values(x)) if ((v as THREE.Texture)?.isTexture) { ((v as THREE.Texture).source?.data as ImageBitmap | undefined)?.close?.(); (v as THREE.Texture).dispose(); } x.dispose(); });
  });
}
