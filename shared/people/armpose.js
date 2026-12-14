// Procedural arm pose for the shared Quaternius rig: both hands go to given points (two-bone IK), blended over the clip's own arm
// motion. The bones run along their local +Y, so a bone is "aimed" by turning its +Y towards a world direction. Call update()
// each frame AFTER the animation mixer has run and before the frame is rendered.
import * as THREE from 'three';

const _p = new THREE.Quaternion(), _w = new THREE.Quaternion(), _r = new THREE.Quaternion();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// turn a bone so that its local `axis` (unit) points along the world direction dir, w of the way from its pose; its
// parents' world matrices must be current
export function aimAxis(bone, axis, dir, w = 1) {
  bone.parent.getWorldQuaternion(_p);
  _w.copy(_p).multiply(bone.quaternion);
  _a.copy(axis).applyQuaternion(_w);
  _r.setFromUnitVectors(_a, dir);
  _w.premultiply(_r);
  _p.invert().multiply(_w).normalize();
  if (w >= 0.999) bone.quaternion.copy(_p); else bone.quaternion.slerp(_p, w);
  bone.updateWorldMatrix(false, true);
}
const aim = (bone, dir) => aimAxis(bone, UP, dir);

// two-bone IK: joint J, lengths l1 and l2, end wanted at E, the middle joint bending towards pole. Returns the middle
// joint's place (in out)
export function twoBone(J, E, l1, l2, pole, out) {
  const v = _c.copy(E).sub(J);
  const d = Math.min(Math.max(v.length(), Math.abs(l1 - l2) + 0.02), l1 + l2 - 0.004);
  v.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _d.copy(pole).addScaledVector(v, -pole.dot(v)).normalize();
  return out.copy(J).addScaledVector(v, a).addScaledVector(_d, h);
}

// The shoulder girdle goes with the arm, as a person's does (the scapulohumeral rhythm): past the first 30 degrees an
// arm lifted from hanging takes the collarbone and the shoulder blade with it, about one degree in six of the arm's
// (the shoulder's top then 2.5 cm higher with the arm level, 5 cm overhead, the neck looking shorter), and a reach
// forward draws the shoulder forward, an arm behind the back draws it back. The rig's Shoulder bone (the collar) is
// turned so, about the collarbone's inner end (`sc` from the middle line: the bone's own head lies 6 - 10 cm out, a
// turn about it bent the shoulder's top into a notch). Without it an arm raised overhead stood out of a level
// shoulder line, a doll's.
//  from   degrees of the arm's lift (from hanging, against the chest) the girdle starts at; `soft` rounds the start
//  rise   degrees of the collar's lift per degree of the arm's beyond it, up to `max`
//  fwd    degrees the collar comes forward with the arm reaching straight forward; back: back with it straight back
export const GIRDLE = { from: 30, soft: 12, rise: 0.17, max: 26, fwd: 9, back: 6, sc: 0.025 };
const _gq = new THREE.Quaternion(), _gr = new THREE.Quaternion(), _gv = new THREE.Vector3(), _gw = new THREE.Vector3();

// one side's turn of the collar for an upper arm along d (chest frame, unit): a quaternion in the chest's frame
function girdleTurn(G, sd, d, out) {
  const lift = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(-d.dot(G.up), -1, 1)));
  const x = (lift - GIRDLE.from) / GIRDLE.soft;
  const e = Math.min(GIRDLE.max, GIRDLE.rise * GIRDLE.soft * (x > 20 ? x : Math.log1p(Math.exp(x))));
  const f = d.dot(G.fwd), p = f > 0 ? GIRDLE.fwd * f : GIRDLE.back * f;
  const s = sd.sign, D = THREE.MathUtils.DEG2RAD;
  // (up about the chest's forward axis, then forward about its up)
  out.setFromAxisAngle(G.fwd, s * e * D);
  return out.premultiply(_gr.setFromAxisAngle(G.up, -s * p * D));
}

// The collars of a figure (`root`: a person, or a rig's scene in its rest pose): the chest's own axes and each
// collarbone's inner end, in the chest's frame
export class Girdle {
  constructor(root) {
    const f = (n) => root.getObjectByName(n);
    this.chest = f('Chest');
    const bones = ['L', 'R'].map((s) => f('Shoulder' + s));
    this.ok = !!this.chest && bones.every((b) => b && b.parent === this.chest);
    if (!this.ok) return;
    // the chest at rest, in the figure's frame (y up, facing +z, its left +x): from the skin's bind pose, or the
    // bones as they stand (a rig's scene)
    let skin = null;
    root.traverse((o) => { if (!skin && o.isSkinnedMesh && o.skeleton.bones.includes(this.chest)) skin = o; });
    const q = new THREE.Quaternion();
    if (skin) {
      new THREE.Matrix4().copy(skin.skeleton.boneInverses[skin.skeleton.bones.indexOf(this.chest)]).invert().decompose(_gv, q, _gw);
    } else {
      root.updateMatrixWorld(true);
      this.chest.getWorldQuaternion(q).premultiply(root.getWorldQuaternion(_gq).invert());
    }
    q.invert();
    this.up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    this.fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const lat = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    // metres to one of the chest's units: the shoulder joints' span, measured in the world and in the chest
    const [uL, uR] = ['L', 'R'].map((s) => f('UpperArm' + s));
    const span = uL && uR ? uL.getWorldPosition(_gv).distanceTo(uR.getWorldPosition(_gw)) : 0;
    const local = uL && uR ? this.chest.worldToLocal(uL.getWorldPosition(new THREE.Vector3())).distanceTo(this.chest.worldToLocal(uR.getWorldPosition(new THREE.Vector3()))) : 0;
    const unit = span > 0 && local > 0 ? local / span : 1;
    this.sides = bones.map((b, i) => {
      const sign = i === 0 ? 1 : -1, at = b.position.clone();
      const pivot = at.clone().addScaledVector(lat, sign * GIRDLE.sc * unit - at.dot(lat));
      return { b, sign, arm: b.children.find((c) => /^UpperArm/.test(c.name)) || null, off: pivot.sub(at),
        clip: { q: new THREE.Quaternion(), p: new THREE.Vector3() }, set: { q: new THREE.Quaternion(), p: new THREE.Vector3() }, on: false };
    });
  }

  // the collar of side i (0 = L) as the clip has it again, if what we set is still there (the mixer writes a bone
  // only when its track's value changes: a turn of ours left in would go on top of the next)
  release(i) {
    if (!this.ok) return;
    const sd = this.sides[i];
    // (each on its own: a clip may key the collar's turn and not its place)
    if (sd.on) {
      if (sd.b.quaternion.equals(sd.set.q)) sd.b.quaternion.copy(sd.clip.q);
      if (sd.b.position.equals(sd.set.p)) sd.b.position.copy(sd.clip.p);
      sd.b.updateWorldMatrix(false, true);
    }
    sd.on = false;
  }

  // the collar of side i put for an upper arm pointing along `dir` (world, unit), w of the way from the clip's.
  // The chest's world matrix must be current
  set(i, dir, w = 1) {
    if (!this.ok) return;
    this.release(i);
    if (w <= 0.001) return;
    const sd = this.sides[i];
    sd.clip.q.copy(sd.b.quaternion);
    sd.clip.p.copy(sd.b.position);
    const d = _gv.copy(dir).applyQuaternion(this.chest.getWorldQuaternion(_gq).invert());
    girdleTurn(this, sd, d, _gq);
    if (w < 0.999) _gq.slerp(_gr.identity(), 1 - w);
    // (about the collarbone's inner end: the bone's head goes round it)
    _gw.copy(sd.off).negate().applyQuaternion(_gq).add(sd.off);
    sd.b.position.add(_gw);
    sd.b.quaternion.premultiply(_gq);
    sd.set.q.copy(sd.b.quaternion);
    sd.set.p.copy(sd.b.position);
    sd.on = true;
    sd.b.updateWorldMatrix(false, true);
  }
}

// A clip made without the collars moving (the pack's wave and reach: the rest are motion capture, the actor's collars
// in them) with them moved as Girdle does, from the rig's scene `root` in its rest pose. The upper arms keep the way
// they point (the girdle takes a share of the lift off them): the hand goes up with the shoulder. Sampled `fps` a second
export function girdleClip(root, clip, fps = 30) {
  const g = new Girdle(root);
  if (!g.ok) return clip;
  const bones = new Map();
  root.traverse((o) => { if (o.isBone) bones.set(o.name, { o, q: o.quaternion.clone(), p: o.position.clone(), s: o.scale.clone() }); });
  const tracks = clip.tracks.map((t) => {
    const [name, prop] = t.name.split('.');
    return { t, b: bones.get(name)?.o, prop, f: t.createInterpolant() };
  }).filter((x) => x.b && (x.prop === 'quaternion' || x.prop === 'position' || x.prop === 'scale'));
  const n = Math.max(2, Math.round(clip.duration * fps) + 1);
  const times = Float32Array.from({ length: n }, (_, k) => (clip.duration * k) / (n - 1));
  const out = g.sides.map(() => ({ q: new Float32Array(n * 4), p: new Float32Array(n * 3), arm: new Float32Array(n * 4) }));
  const dir = new THREE.Vector3(), aw = new THREE.Quaternion(), pw = new THREE.Quaternion(), last = g.sides.map(() => [new THREE.Quaternion(), new THREE.Quaternion()]);
  for (let k = 0; k < n; k++) {
    for (const { o, q, p, s } of bones.values()) { o.quaternion.copy(q); o.position.copy(p); o.scale.copy(s); }
    for (const x of tracks) {
      const v = x.f.evaluate(times[k]);
      if (x.prop === 'quaternion') x.b.quaternion.fromArray(v).normalize(); else x.b[x.prop].fromArray(v);
    }
    g.sides.forEach((sd) => { sd.on = false; });
    root.updateMatrixWorld(true);
    g.sides.forEach((sd, i) => {
      const arm = sd.arm, low = arm?.children.find((c) => /^LowerArm/.test(c.name));
      if (!arm || !low) return;
      dir.copy(low.getWorldPosition(_gw)).sub(arm.getWorldPosition(_gv)).normalize();
      arm.getWorldQuaternion(aw);
      g.set(i, dir);
      // (the upper arm pointing as before: its turn in the moved collar)
      arm.quaternion.copy(sd.b.getWorldQuaternion(pw).invert().multiply(aw));
      const [lq, la] = last[i];
      if (k && sd.b.quaternion.dot(lq) < 0) sd.b.quaternion.set(-sd.b.quaternion.x, -sd.b.quaternion.y, -sd.b.quaternion.z, -sd.b.quaternion.w);
      if (k && arm.quaternion.dot(la) < 0) arm.quaternion.set(-arm.quaternion.x, -arm.quaternion.y, -arm.quaternion.z, -arm.quaternion.w);
      lq.copy(sd.b.quaternion); la.copy(arm.quaternion);
      sd.b.quaternion.toArray(out[i].q, k * 4);
      sd.b.position.toArray(out[i].p, k * 3);
      arm.quaternion.toArray(out[i].arm, k * 4);
    });
  }
  for (const { o, q, p, s } of bones.values()) { o.quaternion.copy(q); o.position.copy(p); o.scale.copy(s); }
  root.updateMatrixWorld(true);
  const mine = new Set();
  const made = [];
  g.sides.forEach((sd, i) => {
    if (!sd.arm) return;
    for (const [prop, T, v] of [['quaternion', THREE.QuaternionKeyframeTrack, out[i].q], ['position', THREE.VectorKeyframeTrack, out[i].p]]) {
      mine.add(`${sd.b.name}.${prop}`);
      made.push(new T(`${sd.b.name}.${prop}`, times, v));
    }
    mine.add(`${sd.arm.name}.quaternion`);
    made.push(new THREE.QuaternionKeyframeTrack(`${sd.arm.name}.quaternion`, times, out[i].arm));
  });
  const c = new THREE.AnimationClip(clip.name, clip.duration, [...clip.tracks.filter((t) => !mine.has(t.name)), ...made]);
  c.optimize();
  return c;
}

export class ArmPose {
  constructor(actor) {
    this.setActor(actor);
  }

  setActor(actor) {
    this.actor = actor;
    const f = (n) => actor.root.getObjectByName(n);
    this.arms = ['L', 'R'].map((s) => ({ up: f('UpperArm' + s), low: f('LowerArm' + s), wrist: f('Wrist' + s), s }));
    this.body = f('Body');
    this.ok = this.arms.every((a) => a.up && a.low && a.wrist) && !!this.body;
    this.girdle = new Girdle(actor.root);
  }

  // the collars back as the clip has them (when the arms are left to the clip: apply() with w = 0 does it too)
  release(i = -1) {
    if (!this.ok) return;
    for (let k = 0; k < 2; k++) if (i < 0 || i === k) this.girdle.release(k);
  }

  // targets: [leftHandWorld, rightHandWorld]; hints: matching elbow direction hints (world vectors); w: 0..1 blend
  // bodyUp: metres to lift the hips (a hop)
  apply(targets, hints, w, bodyUp = 0) {
    if (!this.ok) return;
    if (w <= 0.001) this.release();
    if (w <= 0.001 && !bodyUp) return;
    this.actor.holder.updateMatrixWorld(true);
    if (bodyUp) this.body.position.y += bodyUp;
    if (w <= 0.001) return;
    for (let i = 0; i < 2; i++) this.applyArm(i, targets[i], hints[i], w);
  }

  // one arm (0 = L, 1 = R): its wrist to the world point H, the elbow towards pole, w of the way from the clip's arm.
  // The holder's world matrix must be current
  applyArm(i, H, pole, w) {
    if (!this.ok) return;
    if (w <= 0.001) { this.girdle.release(i); return; }
    const arm = this.arms[i];
    // the collar first, as the arm will point (its turn moves the shoulder joint: the arm is then solved from there)
    this.girdle.release(i);
    arm.up.updateWorldMatrix(true, false);
    const E0 = this.solve(arm, H, pole);
    this.girdle.set(i, E0.sub(arm.up.getWorldPosition(_b)).normalize(), w);
    const q0 = arm.up.quaternion.clone(), q1 = arm.low.quaternion.clone();
    const E = this.solve(arm, H, pole), S = arm.up.getWorldPosition(new THREE.Vector3());
    const Hn = this.reach;
    aim(arm.up, E.clone().sub(S).normalize());
    aim(arm.low, Hn.sub(E).normalize());
    if (w < 0.999) {                                       // blend towards the pose from the clip's own arms
      const n0 = arm.up.quaternion.clone(), n1 = arm.low.quaternion.clone();
      arm.up.quaternion.copy(q0).slerp(n0, w);
      arm.low.quaternion.copy(q1).slerp(n1, w);
      arm.up.updateWorldMatrix(false, true);
    }
  }

  // two-bone IK of one arm from where its shoulder joint is now: the elbow's place (new), the hand's in this.reach
  solve(arm, H, pole) {
    arm.up.getWorldPosition(_b);                           // shoulder joint
    arm.low.getWorldPosition(_c);                          // elbow
    arm.wrist.getWorldPosition(_d);
    const l1 = _b.distanceTo(_c), l2 = _c.distanceTo(_d);
    const S = _b.clone();
    const v = H.clone().sub(S);
    let d = v.length();
    d = Math.min(Math.max(d, Math.abs(l1 - l2) + 0.02), l1 + l2 - 0.01);
    v.normalize();
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const p = pole.clone();
    p.addScaledVector(v, -p.dot(v)).normalize();
    this.reach = S.clone().addScaledVector(v, d);
    return S.clone().addScaledVector(v, a).addScaledVector(p, h);
  }
}

// A standing figure's stance on planted feet: squat, lean forward or sideways, shift the hips. In this rig the legs
// hang from Body and the feet are separate bones under Root, so lowering Body leaves the feet where they are and the
// legs are bent to them here. Call apply() each frame after the mixer (and before ArmPose); apply() with nothing
// gives the clip's own pose back.
//
// The lean is shared out down the back: most of it the pelvis (Body) turning over the hip joints, the rest up the
// joints of the spine. All of it on the one joint over the pelvis folded the waist flat, as a hinge does: the skin
// there hangs partly on Body, which stood upright (the women's a third of it up to 1.1 m: bent down to a ball, their
// waist was a few centimetres thick seen from the side). Above the chest joint nothing changes: the hips move (a few
// centimetres forward and down) so that the chest is where that one hinge had it, turned as far. The arms' reach was
// worked out for that (ballpose.js, birthday.js).
const BACK = [['Body', 0.6], ['Hips', 0.2], ['Abdomen', 0.1], ['Torso', 0.1]];
const _hq = new THREE.Quaternion(), _lq = new THREE.Quaternion(), _bq = new THREE.Quaternion(), _tq = new THREE.Quaternion(), _wq = new THREE.Quaternion();
const _j = new THREE.Vector3(), _k = new THREE.Vector3(), _e = new THREE.Vector3(), _pl = new THREE.Vector3(), _ax = new THREE.Vector3(), _ch = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);

export class Stance {
  // shin: where each foot bone sits from its knee, in the knee's frame, at rest ([L, R])
  constructor(actor, shin) {
    this.shin = shin;
    this.setActor(actor);
  }

  setActor(actor) {
    this.release();
    this.actor = actor;
    const f = (n) => actor.root.getObjectByName(n);
    this.body = f('Body');
    this.hips = f('Hips');
    this.head = f('Head');
    this.chest = f('Chest');
    const kept = (b, share = 0) => ({ b, share, clip: new THREE.Quaternion(), set: new THREE.Quaternion(), on: false });
    this.back = BACK.map(([n, share]) => kept(f(n), share));
    this.legs = ['L', 'R'].map((s) => ({ up: f('UpperLeg' + s), low: f('LowerLeg' + s), foot: f('Foot' + s) }));
    this.ok = !!this.body && !!this.hips && !!this.chest && this.back.every((x) => x.b) && this.legs.every((l) => l.up && l.low && l.foot);
    if (this.ok) this.hipsRest = this.hips.quaternion.clone();     // no clip turns Hips: ours to turn and put back
    // what apply() turns and moves besides: the head, and Body's place
    this.turned = this.ok ? [...this.back, ...(this.head ? [kept(this.head)] : [])] : [];
    this.at = { clip: new THREE.Vector3(), set: new THREE.Vector3(), on: false };
  }

  // what the last apply() turned and moved, back as the clip had it. The mixer writes a bone only when its track's
  // value has changed, so a turn of ours can outlast the frame: left in, the next one would go on top of it
  release() {
    if (!this.ok) return;
    for (const x of this.turned) {
      if (x.on && x.b.quaternion.equals(x.set)) x.b.quaternion.copy(x.clip);
      x.on = false;
    }
    if (this.at.on && this.body.position.equals(this.at.set)) this.body.position.copy(this.at.clip);
    this.at.on = false;
    this.hips.quaternion.copy(this.hipsRest);
  }

  // drop: metres the hips come down; lean: rad forward from the hips; side: rad towards the figure's +X;
  // sway, fwd: metres the hips move towards +X / the way the figure faces
  // twist: turn the upper torso towards +X in radians, keeping the feet planted
  apply({ drop = 0, lean = 0, side = 0, sway = 0, fwd = 0, twist = 0 } = {}) {
    if (!this.ok) return;
    const h = this.actor.holder;
    this.release();
    const mag = Math.abs(drop) + Math.abs(sway) + Math.abs(fwd), bent = Math.abs(lean) + Math.abs(side);
    if (mag < 1e-4 && bent < 1e-4 && Math.abs(twist) < 1e-4) return;
    h.updateMatrixWorld(true);
    h.getWorldQuaternion(_hq);
    for (const x of this.turned) x.clip.copy(x.b.quaternion);
    this.at.clip.copy(this.body.position);
    if (mag >= 1e-4) {
      this.body.getWorldPosition(_j);
      _j.add(_e.set(sway, -drop, fwd).applyQuaternion(_hq));
      this.body.position.copy(this.body.parent.worldToLocal(_j));
      this.body.updateWorldMatrix(false, true);
    }
    if (bent >= 1e-4) {
      // the chest joint and the back's last bone as one hinge over the pelvis would leave them
      const whole = this.turn(lean, side, _wq);
      this.hips.getWorldPosition(_j);
      const chest = this.chest.getWorldPosition(_ch).sub(_j).applyQuaternion(whole).add(_j);
      const last = this.back[this.back.length - 1].b;
      const lastQ = whole.multiply(last.getWorldQuaternion(_bq));
      // each bone's share, in the figure's own frame; the last one takes what is left of the whole
      for (const x of this.back) {
        if (x.b !== last) this.turn(lean * x.share, side * x.share, _tq);
        x.b.parent.getWorldQuaternion(_bq);
        if (x.b === last) x.b.quaternion.copy(_bq.invert().multiply(lastQ));
        else x.b.quaternion.premultiply(_lq.copy(_bq).invert().multiply(_tq).multiply(_bq)).normalize();
        x.b.updateWorldMatrix(false, true);
      }
      // the hips to where that puts the chest right
      this.body.getWorldPosition(_j).add(chest.sub(this.chest.getWorldPosition(_k)));
      this.body.position.copy(this.body.parent.worldToLocal(_j));
      this.body.updateWorldMatrix(false, true);
      // the head stays up as the back goes over (the clips drive Head, so this lasts the frame)
      if (this.head && lean > 0.2) { this.head.quaternion.multiply(_lq.setFromAxisAngle(X, -0.55 * (lean - 0.2))); this.head.updateWorldMatrix(false, true); }
    }
    if (twist) {
      const torso = this.back[this.back.length - 1].b;
      const axis = _ax.copy(UP).applyQuaternion(_hq).applyQuaternion(torso.parent.getWorldQuaternion(_bq).invert());
      torso.quaternion.premultiply(_tq.setFromAxisAngle(axis, twist));
      torso.updateWorldMatrix(false, true);
    }
    for (const x of this.turned) { x.set.copy(x.b.quaternion); x.on = true; }
    this.at.set.copy(this.body.position); this.at.on = true;
    // the legs to the feet: knees forward, and apart as the squat deepens
    const w = Math.min(1, (mag + 0.3 * bent) / 0.04), wide = Math.min(1, Math.max(0, drop) / 0.45);
    if (!w) return;
    this.legs.forEach((leg, i) => {
      leg.up.getWorldPosition(_j); leg.low.getWorldPosition(_k); leg.foot.getWorldPosition(_e);
      const l1 = _j.distanceTo(_k), l2 = this.shin[i].length() * l1 / leg.low.position.length();
      const sg = Math.sign(h.worldToLocal(_pl.copy(_j)).x) || 1;
      _pl.set(sg * (0.15 + 1.1 * wide), 0, 1).applyQuaternion(_hq);
      twoBone(_j, _e, l1, l2, _pl, _k);
      aimAxis(leg.up, _ax.copy(leg.low.position).normalize(), _k.sub(_j).normalize(), w);
      leg.low.getWorldPosition(_k);
      aimAxis(leg.low, _ax.copy(this.shin[i]).normalize(), _e.sub(_k).normalize(), w);
    });
  }

  // a lean forward and to the side in the figure's own frame, as a turn in the world (_hq: the holder's)
  turn(lean, side, out) {
    out.setFromAxisAngle(X, lean).multiply(_bq.setFromAxisAngle(Z, -side));
    return out.premultiply(_hq).multiply(_bq.copy(_hq).invert());
  }
}

// The hands of the shared rig closing round something: the wrist turned so the hand lies across it with the palm on
// it, and the fingers curled. No clip moves the finger bones, so they are ours to curl and must be put back (grip
// with w = 0). Make it while the fingers are at rest.
const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _t = new THREE.Vector3(), _u = new THREE.Vector3();
const CURL = { 1: 0.15, 2: 1.15, 3: 1.05, 4: 0.6 }, THUMB = { 1: 0.75, 2: 0.5, 3: 0.4 };

export class Hands {
  constructor(actor) { this.setActor(actor); }

  setActor(actor) {
    this.actor = actor;
    actor.holder.updateMatrixWorld(true);
    const f = (n) => actor.root.getObjectByName(n);
    const yOf = (b) => new THREE.Vector3(0, 1, 0).applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()));
    this.sides = ['L', 'R'].map((s) => {
      const wrist = f('Wrist' + s), i2 = f('Index2' + s), i4 = f('Index4' + s), m2 = f('Middle2' + s);
      if (!wrist || !i2 || !i4 || !m2) return null;
      const wq = wrist.getWorldQuaternion(new THREE.Quaternion()).invert();
      // along the hand, and the palm's side (the way the fingers already bend)
      const along = m2.getWorldPosition(new THREE.Vector3()).sub(wrist.getWorldPosition(new THREE.Vector3())).normalize();
      const palm = yOf(i4).sub(yOf(i2));
      palm.addScaledVector(along, -palm.dot(along)).normalize();
      const fingers = [];
      for (const name of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) for (let k = 1; k <= 4; k++) {
        const b = f(name + k + s), a = (name === 'Thumb' ? THUMB : CURL)[k];
        if (!b || !a) continue;
        // the axis the bone turns about to bend towards the palm, in its own frame
        const axis = yOf(b).cross(palm).normalize().applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()).invert());
        fingers.push({ b, rest: b.quaternion.clone(), axis, a });
      }
      // how far the four fingers are bent as they rest: the last bone's way from the second's (rad, their mean). The
      // men's rest hand is bent further (77 degrees) than the women's (56)
      const four = ['Index', 'Middle', 'Ring', 'Pinky'].map((n) => [f(n + 2 + s), f(n + 4 + s)]).filter(([a, b]) => a && b);
      const bend = four.reduce((sum, [a, b]) => sum + yOf(a).angleTo(yOf(b)), 0) / (four.length || 1);
      return { wrist, along: along.applyQuaternion(wq), palm: palm.applyQuaternion(wq), fingers, bend };
    });
    this.ok = this.sides.every(Boolean);
  }

  // the curl (for curl() and grip()) that leaves the fingers bent by `bend` rad, second bone to last: the same hand
  // whatever a model's fingers rest at (the two hands' mean)
  curlFor(bend) {
    if (!this.ok) return 0;
    return (bend - (this.sides[0].bend + this.sides[1].bend) / 2) / (CURL[3] + CURL[4]);
  }

  // curl the fingers of hand i (0 = L, 1 = R) c of the way shut
  curl(i, c) {
    if (!this.ok) return;
    for (const g of this.sides[i].fingers) g.b.quaternion.copy(g.rest).multiply(_bq.setFromAxisAngle(g.axis, g.a * c));
  }

  // G: per hand { h: the way the hand points, n: the way the palm faces } (world, unit, at right angles); w: 0..1;
  // c: how far the fingers close (w: round a wrist or an ankle; less to lie spread on a ball). After ArmPose.apply
  grip(G, w, c = w) {
    if (!this.ok) return;
    this.sides.forEach((sd, i) => {
      this.curl(i, c);
      if (w <= 0.001 || !G) return;
      const { h, n } = G[i];
      _m1.makeBasis(sd.along, sd.palm, _t.crossVectors(sd.along, sd.palm));
      _m2.makeBasis(h, n, _u.crossVectors(h, n));
      _lq.setFromRotationMatrix(_m2.multiply(_m1.transpose()));
      sd.wrist.parent.getWorldQuaternion(_bq);
      _lq.premultiply(_bq.invert()).normalize();
      if (w >= 0.999) sd.wrist.quaternion.copy(_lq); else sd.wrist.quaternion.slerp(_lq, w);
      sd.wrist.updateWorldMatrix(false, true);
    });
  }
}
