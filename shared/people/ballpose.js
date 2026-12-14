// Basketball motions on the shared rig, for the court (hoops.js), the 1-minute shooting game (shootout.js) and the
// 캠퍼스 사람들 page (people.js): holding and catching the ball, the shot (the men one-handed: the right hand under
// the ball, the left at its side; the women the two-handed set shot of the day) and a feeder's pick-up off the
// ground and chest pass. No clip in the rig does any of it, so it is built here over the clip that plays.
//
// The ball's path is given in the person's own frame from where their shoulders are, so it suits every model's reach
// (the arm lengths differ between rigs). Each hand gets a place on the ball (a palm on its side, or the
// shooting palm under it) that gives where its wrist goes and how the hand lies; the arms go there by two-bone IK
// (armpose.js ArmPose) and the hands are turned to lie on the ball (Hands). The ball then goes where the hands really
// are: it never floats off a hand that cannot quite reach.
//
// Call pose() each frame after the person's mixer has run, and before the frame is drawn.
import * as THREE from 'three';
import { ArmPose, Stance, Hands } from './armpose.js';
import { isWoman } from './people.js';

export const R = 0.12, G = 9.8;
export const PALM = 0.075;           // wrist to the middle of the palm
// the middle of a palm on the ball from its centre: the palm's skin lies 2.1 cm (men) - 2.3 cm (women) off the line
// of the wrist and the knuckles' bones. R + 0.012 sank the palm 1 cm into the ball and, with the fingers bent
// (0.2), their tips 3 - 5 cm: under the ball only the back of the hand showed, as if it lay on that
export const ON = R + 0.018;
// the fingers along the ball (armpose.js Hands.curl: under 0 opens the rest hand's bend, characters.py FINGER_CURL):
// measured on a dunk, the palm's knuckle end and the fingers' middle on the ball, the tips 1 - 2 cm in it
export const OPEN = -0.1;
const CURL = OPEN;
// men shoot one-handed, women the two-handed set shot
export const oneHanded = (id) => !isWoman(id);
// TOP is the jump apex. The wrists finish the push just after it, at RELEASE.
export const SHOT = { DIP: 0.2, SET: 0.54, TOP: 0.62, RELEASE: 0.66, FLICK: 0.06, FOLLOW: 0.42 };
// the chest pass: the ball back to the chest, pushed out and let go at PUSH, the hands held out after it till FOLLOW
export const PASS = { PULL: 0.12, PUSH: 0.28, FOLLOW: 0.6 };
// catching a pass: the hands wait before the chest, turned to where
// it comes from (no further round than `yaw` to a side, `down` / `up` below and above level): the palms `back` rad
// round behind the pocket, facing the ball, the fingers `point` rad up from forward and opened till they are bent
// `bend` rad (armpose.js Hands.curlFor: read off the bones, the men's rest hand is bent further than the women's)
// until the ball is in them. Caught, the hands come round to the ball's sides and it comes in to the chest over
// `give` s.
// (Before, the hands lay on the two sides of the ball in the person's own frame wherever it came from and went out to
// where it was, metres off: a ball from the left met the back of the left hand. Measured over two games, the palm of
// the hand on the ball's side faced 135 degrees off it at the middle, the other hand's 26.)
export const CATCH = { back: 0.78, point: 1.3, yaw: 1.3, down: 0.6, up: 0.4, give: 0.22, bend: 0.55 };
// picking a ball up off the ground: bent down to it by DOWN, up with it at the chest by UP
export const PICK = { DOWN: 0.4, UP: 0.9 };
// Lift the person before pose(). The knees absorb the landing while the
// arms finish the shot or start reaching for the next pass.
const TAKEOFF = 0.34;
const AIR_TIME = 2 * (SHOT.TOP - TAKEOFF);
export const hopAt = (one, t) => (one ? 0.16 : 0.07) * bell((t - TAKEOFF) / AIR_TIME);
// Ease into the crouch, extend through takeoff and reverse on landing.
const crouch = u => u <= 0 || u >= 1 ? 0 : bell(u * u * (2 - u));
const landing = t => 0.055 * crouch(1 - (t - TAKEOFF - AIR_TIME) / 0.26);

export const dribblePeriod = sp => 0.6 - 0.12 * Math.min(1, sp / 6);

// Half a bounce, mirrored on the way up. The hand pushes for the first third, then
// gravity alone accelerates the ball. Both height and speed agree at release.
export function bounceDrop(height, half, phase) {
  const t = Math.abs(phase - Math.round(phase)) * 2 * half, push = half / 3;
  const extra = (height - 0.5 * G * half * half) / (push * (half - push / 2));
  return 0.5 * G * t * t + extra * (t < push ? t * t / 2 : push * (t - push / 2));
}

const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const bell = (u) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u));
const lerp = (a, b, u) => a + (b - a) * u;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEG = Math.PI / 180;
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const _e = new THREE.Euler();

// ---------------------------------------------------------------- the ball
function ballTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#c8581c'; x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 1500; i++) {                              // pebbled leather
    x.fillStyle = `rgba(${i % 2 ? '255,170,100' : '80,30,5'},0.08)`;
    x.fillRect(Math.random() * 256, Math.random() * 128, 2, 2);
  }
  x.strokeStyle = '#1a0d05'; x.lineWidth = 3;
  x.beginPath(); x.moveTo(0, 64); x.lineTo(256, 64); x.stroke();                       // equator seam
  for (const cx of [0, 128, 256]) { x.beginPath(); x.moveTo(cx, 0); x.lineTo(cx, 128); x.stroke(); }
  for (const cx of [64, 192]) {                                                        // curved side seams
    x.beginPath(); x.ellipse(cx, 64, 46, 80, 0, -Math.PI / 2, Math.PI / 2); x.stroke();
    x.beginPath(); x.ellipse(cx, 64, 46, 80, 0, Math.PI / 2, 3 * Math.PI / 2); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
let BALL = null;
// a ball mesh (all balls share one geometry and material); patch: something to do to the material once (main.js: the
// atmosphere's cloud shadows and fog)
export function makeBall(patch = null) {
  if (!BALL) {
    BALL = { geo: new THREE.SphereGeometry(R, 24, 16), mat: new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.75 }) };
    patch?.(BALL.mat);
  }
  const m = new THREE.Mesh(BALL.geo, BALL.mat);
  m.name = 'basketball';
  m.castShadow = true;
  return m;
}

// each foot from its knee in the knee's frame, as the person stands now (armpose.js Stance)
export function shinOf(actor) {
  actor.holder.updateMatrixWorld(true);
  const s = actor.holder.scale.y || 1;
  return ['L', 'R'].map((side) => {
    const knee = actor.root.getObjectByName('LowerLeg' + side), foot = actor.root.getObjectByName('Foot' + side);
    if (!knee || !foot) return new THREE.Vector3(0, 0.4, 0);
    const kq = knee.getWorldQuaternion(new THREE.Quaternion()).invert();
    return foot.getWorldPosition(new THREE.Vector3()).sub(knee.getWorldPosition(new THREE.Vector3())).applyQuaternion(kq).divideScalar(s);
  });
}

// a hand on the ball, in the person's own frame: W where the wrist goes, h the way the hand points, n the way the palm
// faces (unit, at right angles)
const frame = (W, h, n) => ({ W, h, n });
function blend(a, b, u) {
  if (u <= 0) return a;
  if (u >= 1) return b;
  const qa = basis(a, new THREE.Quaternion()), qb = basis(b, _q2);
  qa.slerp(qb, u);
  return frame(a.W.clone().lerp(b.W, u), X.clone().applyQuaternion(qa), Y.clone().applyQuaternion(qa));
}

// Keep palm contact as the hand rolls from one grip to the next.
function roll(B, a, b, u) {
  const hand = blend(a, b, u);
  hand.W.copy(B).addScaledVector(hand.n, -ON).addScaledVector(hand.h, -PALM);
  return hand;
}

// Both hands continue forward after a push, palms angled down and out.
function followThrough(hand, side, down, u) {
  if (u <= 0) return hand;
  const h = new THREE.Vector3(0, -Math.sin(down), Math.cos(down));
  const n = new THREE.Vector3(side * 0.6, -0.8 * h.z, 0.8 * h.y);
  const W = hand.W.clone().add(_a.set(side * 0.04, -0.02, 0.04));
  return blend(hand, frame(W, h, n), u);
}

function basis(f, out) {
  _c.crossVectors(f.h, f.n);
  _m.makeBasis(f.h, f.n, _c);
  return out.setFromRotationMatrix(_m);
}

// ---------------------------------------------------------------- the person with the ball
export class BallForm {
  constructor(actor) { this.setActor(actor); }

  // measured as the person stands now (any standing or walking clip will do: the shoulders hardly move)
  setActor(actor) {
    this.actor = actor;
    this.arms = new ArmPose(actor);
    this.hands = new Hands(actor);
    this.stance = new Stance(actor, shinOf(actor));
    this.one = oneHanded(actor.id);
    this.ok = this.arms.ok;
    if (!this.ok) return;
    const h = actor.holder;
    h.updateMatrixWorld(true);
    const loc = (b) => h.worldToLocal(b.getWorldPosition(new THREE.Vector3()));
    const [L, Rt] = this.arms.arms;
    const sl = loc(L.up), sr = loc(Rt.up);
    this.sh = [sl, sr];
    const len = (a) => loc(a.up).distanceTo(loc(a.low)) + loc(a.low).distanceTo(loc(a.wrist));
    this.A = (len(L) + len(Rt)) / 2;
    this.sx = Math.sign(sl.x - sr.x) || 1;            // the left hand's side of the body (+X or -X of the holder)
    const Sy = (sl.y + sr.y) / 2, Sz = (sl.z + sr.z) / 2, rs = -this.sx;
    const v = (x, y, z) => new THREE.Vector3(x, y, z);
    this.K = {
      hold: v(0, Sy - 0.21, Sz + 0.25),
      // one hand: down by the right hip, up the right side to over the right eye (the face stays clear under the
      // ball, the eyes on the rim); two hands: from the chest up before the chin, let go up and out
      dip: v(this.one ? rs * 0.09 : 0, Sy - 0.36, Sz + 0.22),
      set: this.one ? v(rs * 0.12, Sy + 0.41, Sz + 0.23) : v(0, Sy + 0.1, Sz + 0.28),
      top: v(0, Sy + 0.48, Sz + 0.42),               // two hands: where the ball leaves them
      pull: v(0, Sy - 0.25, Sz + 0.17),
      push: v(0, Sy - 0.08, Sz + 0.61),
      ground: v(0, R, Sz + 0.4),                     // a ball to pick up: before the feet
    };
    // one hand: the arm straight up and forward (a little in) at the release, the palm still under the back of the
    // ball as it rolls off the fingers; THETA: the palm's angle up from forward at the set point and there
    const dir = v(-rs * 0.1, 0.88, 0.46).normalize();
    this.wTop = sr.clone().addScaledVector(dir, this.A * 1.09);
    this.fTop = Math.atan2(dir.y, dir.z);           // the forearm's angle up from forward
    this.nSet = 70 * DEG; this.nTop = this.fTop - 45 * DEG;
    this.K.top1 = this.under(null, this.nTop, this.wTop).ball;
    // Keep the elbows below the wrists and slightly behind them at the chest.
    this.restPoles = [0, 1].map(i => this.pole(i, 0.55, 1, -0.35));
    this.last = null;                                // the last frame's hands, for the arms coming down
    this.grab = null;                                // a catch's turn of the hands (reach)
    this.open = clamp(this.hands.curlFor(CATCH.bend), -0.6, OPEN);      // the fingers open for a ball on its way
    this.ball = null; this.from = new THREE.Vector3();
  }

  // the shooting palm under the ball (one hand), palm at angle t up from forward; from the ball's centre B, or from
  // the wrist W
  under(B, t, W = null) {
    const n = new THREE.Vector3(0, Math.sin(t), Math.cos(t)), h = new THREE.Vector3(0, Math.cos(t), -Math.sin(t));
    if (W) return { ball: W.clone().addScaledVector(h, PALM).addScaledVector(n, ON), f: frame(W.clone(), h, n) };
    return { ball: B, f: frame(B.clone().addScaledVector(n, -ON).addScaledVector(h, -PALM), h, n) };
  }

  // hand i (0 = L, 1 = R) on the ball's side, the palm `back` rad round behind it; the hand pointing `up` rad up from
  // forward. q: the pair of hands turned about the ball by it (a catch: towards where the ball comes from)
  side(B, i, back, up, q = null) {
    const s = i === 0 ? this.sx : -this.sx;
    const d = new THREE.Vector3(s * Math.cos(back), 0, -Math.sin(back));
    const n = d.clone().negate();
    const h = new THREE.Vector3(0, Math.sin(up), Math.cos(up));
    h.addScaledVector(n, -h.dot(n)).normalize();
    if (q) { d.applyQuaternion(q); n.applyQuaternion(q); h.applyQuaternion(q); }
    return frame(B.clone().addScaledVector(d, ON).addScaledVector(h, -PALM), h, n);
  }

  // the hands out for a ball on its way: L where it is, T where it will come into the hands (the person's frame).
  // Keep the approach angle for the hands and shoulders until the ball settles.
  reach(L, T) {
    const g = this.grab || (this.grab = { start: this.last, q: new THREE.Quaternion(), T: new THREE.Vector3(), d: new THREE.Vector3(0, 0, 1) });
    const dist = _a.copy(L).sub(T).length();
    if (dist > 0.04) g.d.copy(_a).divideScalar(dist);           // (nearer: as it came)
    const d = g.d;
    const yaw = clamp(Math.atan2(d.x, d.z), -CATCH.yaw, CATCH.yaw);
    g.twist = 0.36 * yaw;
    g.q.setFromEuler(_e.set(-clamp(Math.asin(clamp(d.y, -1, 1)), -CATCH.down, CATCH.up), yaw, 0, 'YXZ'));
    g.T.copy(T);
    // Meet the ball at the catch point. Chasing its last few centimetres pulled
    // the wrists back at pass speed, before the ball was even in the hands.
    return { f: [0, 1].map(i => this.side(T, i, CATCH.back, CATCH.point, g.q)),
      curl: lerp(OPEN, this.open, ease(dist / this.A)) };
  }

  // the elbows: down and out, or (the shooting arm) forward and down under the ball
  pole(i, out, down, fwd) { return new THREE.Vector3((i === 0 ? this.sx : -this.sx) * out, -down, fwd); }

  // where the ball is held at the chest, world; fp, eyeH: as for pose()
  holdPoint(fp = 0, eyeH = 1.6, out = new THREE.Vector3()) {
    const h = this.actor.holder;
    h.updateMatrixWorld(true);
    out.copy(this.K.hold);
    if (fp > 0) out.lerp(_a.set(0, eyeH / (h.scale.y || 1) - 0.3, 0.56), fp);
    return h.localToWorld(out);
  }

  // mode: 'hold' (at the chest; t: s since the ball came into the hands, for the first of it after a 'catch'),
  // 'catch' (hands out for the ball coming in: `at` where it is, `to` where it will come into the hands, world; the
  // chest's hold point if not given), 'shot' (t: s since the
  // press, tr: when it was let go, null while held on), 'pick' (t: s into picking up the ball at `at`, world),
  // 'pass' (t: s into the chest pass), 'free' (the arms coming down: w going to 0)
  // reach: progress from the previous pose to the catch (0..1)
  // w: how far the arms follow this (0..1) instead of the clip; fp: how far the view is in the person's eyes (player.js
  // cam.fp: the body is not drawn, and the ball is held before the eyes instead), eyeH: their eyes' height
  // Sets this.ball (world: the ball in the hands, null when it is not) and this.from (where it was last in them: where
  // a shot or a pass leaves the hands). A shot's jump is the caller's to make (hopAt), before this
  pose(mode, { t = mode === 'hold' ? Infinity : 0, tr = null, w = 1, reach = 1, at = null, to = null, fp = 0, eyeH = 1.6 } = {}) {
    this.ball = null;
    if (!this.ok) return;
    // A quick shot may start while the ball is still coming in to the chest.
    if (this.grab && mode === 'hold') this.grab.elapsed = t;
    const caught = mode === 'shot' ? (this.grab?.elapsed ?? 0) + t : t;
    const settling = (mode === 'hold' || mode === 'shot') && caught < CATCH.give;
    if (mode !== 'catch' && !settling) this.grab = null;
    this.arms.release();                        // (the collars as the clip has them, before the shoulders are read)
    const a = this.actor, h = a.holder;
    h.updateMatrixWorld(true);
    let st = null, B = null, f = null, poles = null, fpB = null, carry = true, corr = 1, curl = CURL;
    const K = this.K;
    if (mode === 'free') {
      if (!this.last || w <= 0.001) { this.rest(); return; }
      ({ f, poles } = this.last);
      carry = false;
    } else if (mode === 'catch') {
      poles = this.restPoles;
      ({ f, curl } = this.reach(h.worldToLocal(at.clone()), to ? h.worldToLocal(to.clone()) : K.hold));
      const start = this.grab.start;
      if (start) {
        // Lower the hands in front of the face, keeping the elbows soft.
        f = f.map((x, i) => {
          const hand = blend(start.f[i], x, reach);
          hand.W.z += 0.12 * 4 * reach * (1 - reach);
          return hand;
        });
        poles = poles.map((p, i) => start.poles[i].clone().lerp(p, reach));
        curl = lerp(CURL, curl, reach);
        w *= lerp(start.w, 1, reach);
      } else w *= reach;
      st = { drop: tr === null ? 0 : landing(t), twist: this.grab.twist * reach };
      carry = false;
    } else if (mode === 'hold' || mode === 'shot') {
      if (mode === 'shot') {
        ({ B, f, poles, fpB, st, carry } = this.shot(t, tr));
      } else {
        B = K.hold.clone();
        f = [0, 1].map(i => this.side(B, i, 0.15, 1.1));
        poles = this.restPoles;
        fpB = new THREE.Vector3(0, -0.3, 0.56);
      }
      if (this.grab) {
        const g = this.grab, u = ease(caught / CATCH.give);
        B.addScaledVector(_a.subVectors(g.T, K.hold), 1 - u);
        f = f.map((x, i) => roll(B, this.side(B, i, CATCH.back, CATCH.point, g.q), x, u));
        st = { ...st, twist: g.twist * (1 - u) };
      }
    } else if (mode === 'pick') {
      const G0 = h.worldToLocal(at.clone()), dn = ease(t / PICK.DOWN), up = ease((t - PICK.DOWN) / (PICK.UP - PICK.DOWN));
      const k = dn * (1 - up);
      // Sit back and shift towards the chosen ball so both arms can reach it.
      st = { drop: 0.37 * k, lean: 1.29 * k, sway: 0.6 * G0.x * k, fwd: -0.1 * k };
      B = G0.clone().lerp(K.hold, up);
      const hu = lerp(-0.6, 1.1, up);
      f = [0, 1].map(i => this.side(B, i, lerp(0.1, 0.15, up), hu));
      poles = this.restPoles.map((p, i) => this.pole(i, 0.8, 1, -0.3).lerp(p, up));
      carry = t > PICK.DOWN;
      corr = ease(up / 0.4);
      w *= ease(t / PICK.DOWN);
    } else if (mode === 'pass') {
      ({ B, f, poles, st, carry } = this.passAt(t));
      fpB = null;
    }
    this.stance.apply(st || undefined);
    // the hands there, and the ball where they are
    const hq = h.getWorldQuaternion(_q);
    const W = f.map((x) => h.localToWorld(x.W.clone()));
    for (let i = 0; i < 2; i++) this.arms.applyArm(i, W[i], poles[i].clone().applyQuaternion(hq).normalize(), w);
    const G2 = f.map((x) => ({ h: x.h.clone().applyQuaternion(hq), n: x.n.clone().applyQuaternion(hq) }));
    this.hands.grip(G2, w, curl * w);
    this.last = { f, poles, w };
    if (!B || !carry) return;
    const Bw = h.localToWorld(B.clone());
    // the ball goes with the hands that hold it (the shooting hand alone, once the guide hand is only at its side)
    const real = this.arms.arms.map((x) => x.wrist.getWorldPosition(new THREE.Vector3()));
    const use = mode === 'shot' && this.one ? [1] : [0, 1];
    const e = new THREE.Vector3();
    for (const i of use) e.add(real[i].sub(W[i]));
    e.multiplyScalar((corr * w ** 4) / use.length);
    Bw.add(e);
    if (fp > 0 && fpB) {
      const eye = _c.set(0, eyeH / (h.scale.y || 1), 0).add(fpB);
      Bw.lerp(h.localToWorld(eye), Math.min(1, fp));
    }
    this.ball = Bw;
    this.from.copy(Bw);
  }

  // the shot at time t (tr: let go then, or null)
  shot(t, tr) {
    const K = this.K, one = this.one, rs = -this.sx;
    const dip = ease(t / SHOT.DIP), lift = ease((t - SHOT.DIP) / (SHOT.SET - SHOT.DIP));
    // Overlap lift and extension so the ball never stops at the set point.
    const extend = SHOT.SET - 0.07;
    const drive = ease((t - extend) / (SHOT.RELEASE - extend));
    // The ball accelerates off the fingers while the wrists are already turning.
    const flick = t - (SHOT.RELEASE - SHOT.FLICK);
    const push = clamp(flick / SHOT.FLICK, 0, 1) ** 3;
    const follow = ease(flick / 0.2);
    const carry = tr === null || t <= tr;
    const bend = crouch(t / TAKEOFF);
    const st = { drop: (one ? 0.1 : 0.08) * bend + landing(t), lean: 0.06 * bend };
    // Bring the ball around the chin, then extend through the release. Keep
    // the guide elbow below the ball instead of swinging across the forehead.
    const B = K.hold.clone().lerp(K.dip, dip).lerp(K.set, lift);
    B.z += (one ? 0.09 : 0.04) * 4 * lift * (1 - lift);
    B.lerp(one ? K.top1 : K.top, drive);
    const fpB = new THREE.Vector3(0, -0.3, 0.56).lerp(_b.set(0, -0.5, 0.48), dip)
      .lerp(_b.set(one ? rs * 0.1 : 0, one ? 0.38 : -0.12, one ? 0.46 : 0.5), lift)
      .lerp(_b.set(one ? rs * 0.06 : 0, one ? 0.5 : 0.36, one ? 0.6 : 0.55), drive);
    let f, poles;
    if (one) {
      const turn = ease((t - 0.08) / (SHOT.SET - 0.08));
      poles = [this.restPoles[0].clone().lerp(this.pole(0, 0.5, 1, 0.65), lift),
        this.restPoles[1].clone().lerp(this.pole(1, 0.14, 0.9, 0.7), lift)];
      const guide = this.side(B, 0, lerp(0.15, 0.24, lift), lerp(1.1, 1.25, lift));
      guide.W.x += this.sx * (0.018 * drive + 0.057 * follow);
      guide.W.y -= 0.085 * drive ** 3 + 0.045 * follow;
      const angle = lerp(this.nSet, this.nTop, drive);
      const shot = this.under(B, angle).f;
      const palm = roll(B, this.side(B, 1, 0.15, 1.1), shot, turn);
      if (follow > 0) {
        // Pivot at the wrist and move contact from the palm to the fingertips.
        const tip = this.under(null, angle - 70 * DEG * follow, palm.W);
        B.copy(tip.ball).addScaledVector(tip.f.h, 0.11 * push).addScaledVector(tip.f.n, 0.022 * push);
        f = [guide, tip.f];
      } else f = [guide, palm];
    } else {
      poles = this.restPoles.map((p, i) => p.clone().lerp(this.pole(i, 0.38, 0.9, 0.4), lift));
      f = [0, 1].map(i => {
        const hand = this.side(B, i, 0.15 + 0.3 * lift + 0.15 * drive, 1.1 + 0.2 * lift - 0.45 * drive);
        return followThrough(hand, i === 0 ? this.sx : -this.sx, 0.35, follow);
      });
      // Both hands push up and forward together, along the flight path.
      B.add(_a.set(0, 0.11, 0.06).multiplyScalar(push));
    }
    return { B, f, poles, fpB, st, carry };
  }

  // the chest pass at time t
  passAt(t) {
    const K = this.K;
    let B, carry = true;
    const P = this.restPoles.map((p, i) => p.clone().lerp(this.pole(i, 0.85, 0.65, 0), ease(t / PASS.PUSH)));
    const shift = ease((t - PASS.PULL) / (PASS.PUSH - PASS.PULL)) * (1 - ease((t - PASS.PUSH) / (PASS.FOLLOW - PASS.PUSH)));
    const st = { lean: 0.14 * shift, fwd: 0.07 * shift };
    let f;
    if (t < PASS.PULL) {
      B = K.hold.clone().lerp(K.pull, ease(t / PASS.PULL));
      const u = ease(t / PASS.PULL);
      f = [this.side(B, 0, lerp(0.15, 0.55, u), lerp(1.1, 0.75, u)), this.side(B, 1, lerp(0.15, 0.55, u), lerp(1.1, 0.75, u))];
    } else if (t <= PASS.PUSH) {
      B = K.pull.clone().lerp(K.push, ease((t - PASS.PULL) / (PASS.PUSH - PASS.PULL)));
      f = [this.side(B, 0, 0.55, 0.75), this.side(B, 1, 0.55, 0.75)];
    } else {
      // let go: the arms out after it, the thumbs down
      const u = ease((t - PASS.PUSH) / 0.23);
      f = [0, 1].map(i => followThrough(this.side(K.push, i, 0.55, 0.75), i === 0 ? this.sx : -this.sx, 0.2, u));
      carry = false;
    }
    return { B, f, poles: P, st, carry };
  }

  // the arms, the hands and the stance back to the clip's
  rest() {
    if (!this.ok) return;
    // The celebrations also pose the fingers, even though there is no ball pose to fade out.
    this.hands.grip(null, 0);
    this.stance.apply();
    this.arms.release();
    this.last = null;
    this.grab = null;
  }
}
