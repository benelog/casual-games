// 코트의 사람들: 던지는 사람(3인칭에서 보인다)과, 골대 쪽 오른편에서 공을 주워 패스해 주는 친구.
// 「신촌 캠퍼스 1997」의 1분 슛 게임(shootout.js)과 같은 짜임이다: 친구는 발치의 공 더미에서 공을 주워 들고 있다가
// 슛이 손을 떠나면 바로 가슴 패스를 하고, 던지는 사람은 그 공을 받아 다음 슛을 한다.
// 사람과 공 다루는 자세(줍기·들기·받기·슛·패스)는 shared/people 의 것이다 (ballpose.js: 클립 위에 팔을 IK 로 얹는다).
//
// 좌표는 physics.js 와 같다 (림 바로 아래 바닥이 원점, 던지는 사람 쪽이 +z, 미터).

import * as THREE from 'three';
import { People } from '../../shared/people/people.js';
import { BallForm, PICK, PASS, SHOT, hopAt } from '../../shared/people/ballpose.js';
import { BACKSPIN, BALL_RADIUS, RIM_Y, releasePoint, spotPosition } from './physics.js';

/** 던지는 사람: 플레이어 1·2 (2인 대전). 남자는 한 손 슛, 여자는 그 시절의 두 손 슛 */
export const SHOOTERS = ['p01', 'p09'];
const FRIEND = 'p05'; // 줄무늬 티의 민수
// 친구의 자리: 던지는 자리에서 골대 쪽으로 AHEAD, 오른쪽으로 RIGHT (m). 공 더미는 그 발 앞
const AHEAD = 2.6;
const RIGHT = 1.8;
const HEAP = 3;
const STAND_BACK = 0.15; // 던지는 사람이 서는 자리: 자리 표시보다 이만큼 뒤
const CATCH_LEAD = 0.45; // 패스가 이만큼(초) 남으면 손을 뻗는다
const REFILL = 2; // 패스한 뒤 이만큼(초) 지나면 더미에 공이 다시 생긴다 (리바운드를 굴려 보낸 셈)

const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const _v = new THREE.Vector3();

export class Hoopers {
  /** scene: THREE.Scene. load() 로 사람을 받고, build(ballMesh) 로 장면에 세운다 */
  constructor(scene) {
    this.scene = scene;
    this.view = 'third';
    this.player = 0;
    this.has = false; // 던지는 사람(1인칭에서는 카메라의 손)이 공을 들고 있다
    this.onEvent = null; // ({ type: 'pass' | 'catch' }) => void
    this.yaw = 0;
    this.time = 0;
  }

  async load() {
    const people = new People();
    this.actors = await Promise.all([FRIEND, ...SHOOTERS].map((id) => people.make(id)));
  }

  /** ballMesh: () => 공 메시 하나 (장면에 넣지 않은 것) */
  build(ballMesh) {
    this.ballMesh = ballMesh;
    const [friend, ...shooters] = this.actors;
    this.shooters = shooters.map((actor) => ({ actor, form: new BallForm(actor), mode: 'free', t: 0, tr: null, w: 0, turn: 0 }));
    this.friend = { actor: friend, form: new BallForm(friend), mode: 'pick', t: 0, w: 0, slot: 0, carry: false };
    for (const a of [friend, ...shooters]) this.scene.add(a.holder);
    this.friendBall = this.ballMesh();
    this.passBall = this.ballMesh();
    this.heap = Array.from({ length: HEAP }, () => this.ballMesh());
    this.refill = new Array(HEAP).fill(0);
    for (const m of [this.friendBall, this.passBall, ...this.heap]) this.scene.add(m);
    this.friendBall.visible = this.passBall.visible = false;
    this.pass = null; // 날아가는 패스 { from, to, t, T, spin }
    this.waiters = [];
    this.setStage({ distance: 4.22, angle: 0 });
    this.setPlayer(0);
  }

  get shooter() {
    return this.shooters[this.player];
  }

  // ---------- 바깥에서 부르는 것 ----------

  /** 던지는 자리가 바뀌었다: 사람과 공 더미를 옮긴다 */
  setStage(stage) {
    this.stage = stage;
    const { distance, angle } = stage;
    const s = spotPosition(distance + STAND_BACK, angle);
    this.spot = new THREE.Vector3(s.x, 0, s.z);
    this.toHoop = new THREE.Vector3(-s.x, 0, -s.z).normalize();
    this.right = new THREE.Vector3(-this.toHoop.z, 0, this.toHoop.x);
    for (const sh of this.shooters ?? []) {
      sh.actor.holder.position.copy(this.spot);
      sh.actor.holder.rotation.y = Math.atan2(this.toHoop.x, this.toHoop.z);
    }
    if (!this.friend) return;
    const f = this.spot.clone().addScaledVector(this.toHoop, AHEAD).addScaledVector(this.right, RIGHT);
    this.friend.actor.holder.position.copy(f);
    this.faceFriend(1);
    // 공 더미: 친구 발 앞(던지는 사람 쪽)에 셋
    const toShooter = this.spot.clone().sub(f).setY(0).normalize();
    const side = new THREE.Vector3(-toShooter.z, 0, toShooter.x);
    this.slots = [
      [-0.27, 0],
      [0, 0.12],
      [0.27, 0],
    ].map(([a, b]) => f.clone().addScaledVector(toShooter, 0.5 + b).addScaledVector(side, a).setY(BALL_RADIUS));
    this.heap.forEach((m, i) => m.position.copy(this.slots[i]));
    // 날아가던 패스는 새 자리로 바로 넘긴다
    if (this.pass) this.pass.to = this.catchPoint();
  }

  /** 2인 대전: 지금 던지는 사람 */
  setPlayer(player) {
    this.player = player;
    this.shooters.forEach((sh, i) => {
      sh.actor.holder.visible = this.view === 'third' && i === player;
    });
    // 공은 자리에 딸린 것: 들고 있었으면 새 사람이 이어서 든다
    const sh = this.shooter;
    if (sh.release || (sh.mode === 'catch' && this.pass)) return;
    sh.mode = this.has ? 'hold' : 'free';
    sh.t = 1;
    sh.w = this.has ? 1 : 0;
  }

  setView(view) {
    this.view = view;
    this.setPlayer(this.player);
    if (this.pass) this.pass.to = this.catchPoint();
  }

  /** 조준 방향 (라디안, + 오른쪽). 3인칭에서 몸을 그만큼 돌린다 */
  setAim(yaw) {
    this.yaw = yaw ?? 0;
  }

  /** 던지는 사람이 공을 받을 때까지 기다린다 */
  feed() {
    if (this.has) return Promise.resolve();
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  /** 새 판·메뉴: 손에 든 공과 날아가던 패스를 치우고 처음부터 */
  reset() {
    this.has = false;
    this.pass = null;
    this.passBall.visible = false;
    for (const sh of this.shooters) {
      sh.release?.(null); // (슛 동작 중이었으면 그 슛은 없던 것으로)
      sh.release = null;
      sh.tr = null;
      sh.mode = 'free';
      sh.w = 0;
      sh.turn = 0;
      sh.form.rest();
      sh.actor.holder.position.y = 0;
    }
    const f = this.friend;
    if (f.mode === 'pass') this.goFriend(f.carry ? 'ready' : 'pick');
    for (const resolve of this.waiters.splice(0)) resolve();
  }

  /**
   * 슛. 1인칭이면 바로, 3인칭이면 던지는 사람이 무릎을 굽혔다 뛰어올라 공을 놓을 때 끝난다.
   * 공이 손을 떠나는 자리를 돌려준다 (physics.launch 의 from)
   */
  shoot(yaw = 0) {
    if (!this.has) return Promise.resolve(null);
    if (this.view !== 'third') {
      this.has = false;
      return Promise.resolve(releasePoint(this.stage.distance, this.stage.angle));
    }
    const sh = this.shooter;
    sh.mode = 'shot';
    sh.t = 0;
    sh.tr = null;
    sh.yaw = yaw; // (조준 화살표는 놓는 순간 사라지지만 몸은 던지는 쪽을 본다)
    return new Promise((resolve) => {
      sh.release = resolve;
    });
  }

  /** 3인칭에서 손에 든 공의 자리 (없으면 null)와 회전 */
  handBall(rotation) {
    // 슛을 놓은 프레임에도 공을 그린다. 물리 엔진의 공은 다음 프레임부터 보인다.
    const sh = this.shooter;
    if (this.view !== 'third' || (!this.has && sh.mode !== 'shot')) return null;
    const p = sh.form.ball;
    if (rotation && p && sh.mode === 'shot') {
      // 손목을 젖혔다가 손끝에서 역회전을 건다. 놓을 때 각도는 0, 각속도는 launch와 같다.
      const start = SHOT.RELEASE - SHOT.FLICK;
      const wind = ease((sh.t - SHOT.DIP) / (start - SHOT.DIP));
      const flick = Math.max(0, (sh.t - start) / SHOT.FLICK);
      const heading = Math.atan2(-p.x, -p.z) - sh.yaw;
      const axis = _v.set(-Math.cos(heading), 0, Math.sin(heading));
      rotation.setFromAxisAngle(axis, 0.5 * BACKSPIN * SHOT.FLICK * (flick ** 2 - wind));
    } else rotation?.identity();
    return p;
  }

  // ---------- 매 프레임 ----------

  /** 움직이는 것이 있으면 true */
  update(dt) {
    if (!this.friend) return false;
    this.time += dt;
    // 공이 도착한 프레임에 바로 손에 그린다.
    this.updatePass(dt);
    this.updateShooter(dt);
    this.updateFriend(dt);
    for (let i = 0; i < HEAP; i++) {
      if (this.refill[i] > 0 && this.time >= this.refill[i]) this.refill[i] = 0;
      const f = this.friend;
      const taken = (i === f.slot && f.carry) || this.refill[i] > 0;
      this.heap[i].visible = !taken;
    }
    return !!this.pass || this.shooter.mode === 'shot' || this.friend.mode !== 'ready';
  }

  updateShooter(dt) {
    const third = this.view === 'third';
    for (const [i, sh] of this.shooters.entries()) {
      // 점프 중에 1인칭으로 바꿔도 시작한 슛은 손을 떠날 때까지 진행한다.
      if (i !== this.player || (!third && !sh.release)) continue;
      const a = sh.actor;
      a.update(dt);
      sh.t += dt;
      a.holder.position.y = 0;
      // 조준하는 쪽으로 몸을 돌린다 (yaw 가 + 면 오른쪽: physics.launch 와 같이)
      const yaw = sh.mode === 'shot' && sh.tr === null ? sh.yaw : this.yaw;
      sh.turn += (yaw - sh.turn) * (1 - Math.exp(-dt * 16));
      a.holder.rotation.y = Math.atan2(this.toHoop.x, this.toHoop.z) - sh.turn;
      const form = sh.form;
      const remaining = this.pass ? this.pass.T - this.pass.t : Infinity;
      // 다음 패스를 받으러 팔을 내리는 동안에도 착지는 끝까지 이어 간다.
      if (sh.mode === 'shot' && sh.tr !== null && (this.has || remaining < CATCH_LEAD)) sh.mode = 'catch';
      if (sh.mode === 'shot') {
        // 프레임 간격에 관계없이 같은 자세에서 놓는다.
        if (sh.tr === null && sh.t >= SHOT.RELEASE) sh.t = sh.tr = SHOT.RELEASE;
        a.holder.position.y = hopAt(form.one, sh.t);
        form.pose('shot', { t: sh.t, tr: sh.tr });
        if (sh.tr !== null && sh.release) {
          // 놓는 순간: 공이 이 자리에서 날아간다
          this.has = false;
          const from = form.from.clone();
          sh.release({ x: from.x, y: from.y, z: from.z });
          sh.release = null;
        }
        if (sh.tr !== null && sh.t > sh.tr + SHOT.FOLLOW + 0.25) {
          sh.mode = 'free';
          sh.t = 0;
          sh.w = 1;
        }
      } else if (this.has) {
        sh.mode = 'hold';
        form.pose('hold', { t: sh.t });
      } else if (remaining < CATCH_LEAD) {
        sh.mode = 'catch';
        form.pose('catch', {
          t: sh.t, tr: sh.tr, at: this.passBall.position, to: this.pass.to,
          reach: ease((CATCH_LEAD - remaining) / 0.34),
        });
      } else {
        // 팔을 내린다
        sh.mode = 'free';
        sh.w = Math.max(0, sh.w - dt / 0.35);
        form.pose('free', { w: ease(sh.w) });
      }
    }
  }

  goFriend(mode) {
    const f = this.friend;
    f.mode = mode;
    f.t = 0;
    if (mode === 'pick') {
      // 더미에 남은 공 가운데 하나 (모두 비었으면 차례대로)
      const free = [0, 1, 2].filter((i) => !this.refill[i]);
      f.slot = free.length ? free[Math.floor(Math.random() * free.length)] : (f.slot + 1) % HEAP;
      this.refill[f.slot] = 0;
      f.carry = false;
    }
  }

  /** 친구가 받을 사람(1인칭은 카메라) 쪽을 본다. k: 이번 프레임에 돌아가는 몫 */
  faceFriend(k) {
    const h = this.friend.actor.holder;
    _v.copy(this.catchPoint()).sub(h.position);
    const want = Math.atan2(_v.x, _v.z);
    let d = want - h.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    h.rotation.y += d * k;
  }

  updateFriend(dt) {
    const f = this.friend;
    const a = f.actor;
    a.update(dt);
    f.t += dt;
    this.faceFriend(1 - Math.exp(-dt * 6));
    const form = f.form;
    switch (f.mode) {
      case 'pick':
        form.pose('pick', { t: f.t, at: this.slots[f.slot] });
        if (f.t > PICK.DOWN) f.carry = true;
        if (f.t >= PICK.UP) this.goFriend('ready');
        break;
      case 'ready':
        form.pose('hold');
        // 슛이 손을 떠났고 공을 받을 사람이 빈손이면 바로 패스
        if (!this.has && !this.pass) this.goFriend('pass');
        break;
      case 'pass':
        if (f.carry) f.t = Math.min(f.t, PASS.PUSH);
        form.pose('pass', { t: f.t });
        if (f.carry && f.t >= PASS.PUSH) {
          f.carry = false;
          this.throwPass(form.from.clone());
          this.refill[f.slot] = this.time + REFILL;
        }
        if (f.t >= PASS.FOLLOW) {
          f.w = 1;
          this.goFriend('free');
        }
        break;
      case 'free':
        f.w = Math.max(0, f.w - dt / 0.3);
        form.pose('free', { w: ease(f.w) });
        if (f.w <= 0) this.goFriend('pick');
        break;
    }
    this.friendBall.visible = f.carry && !!form.ball;
    if (this.friendBall.visible) this.friendBall.position.copy(form.ball);
  }

  /** 공을 받는 자리: 3인칭은 던지는 사람의 가슴 앞, 1인칭은 공을 놓는 자리(화면 아래 가운데) */
  catchPoint() {
    if (this.view === 'third' && this.shooter?.form.ok) {
      const p = this.shooter.form.holdPoint();
      // 가슴에 닿기 전에 양손으로 먼저 받아 몸 쪽으로 당긴다.
      return p.addScaledVector(_v.copy(this.friend.actor.holder.position).sub(p).setY(0).normalize(), 0.14);
    }
    const p = releasePoint(this.stage.distance, this.stage.angle);
    return new THREE.Vector3(p.x, p.y, p.z);
  }

  throwPass(from) {
    const to = this.catchPoint();
    const d = from.distanceTo(to);
    this.pass = { from, to, t: 0, T: 0.3 + d * 0.065, lift: 0.08 + d * 0.035 };
    this.passBall.position.copy(from);
    this.passBall.visible = true;
    this.onEvent?.({ type: 'pass' });
  }

  updatePass(dt) {
    const p = this.pass;
    if (!p) return;
    // 받는 사람이 움직이면(3인칭: 숨쉬기·조준) 받는 자리도 따라간다
    p.to = this.catchPoint();
    p.t += dt;
    const u = Math.min(1, p.t / p.T);
    this.passBall.position.lerpVectors(p.from, p.to, u);
    this.passBall.position.y += 4 * p.lift * u * (1 - u);
    this.passBall.rotation.x -= dt * 14;
    if (u < 1) return;
    this.pass = null;
    this.passBall.visible = false;
    this.has = true;
    this.shooter.tr = null;
    this.shooter.t = 0; // (받은 손이 공을 가슴으로 가져온다: BallForm 'hold' 의 처음)
    this.onEvent?.({ type: 'catch' });
    for (const resolve of this.waiters.splice(0)) resolve();
  }
}

/** 3인칭 카메라: 던지는 사람의 오른쪽 어깨 뒤 위에서 골대를 본다 */
export function thirdPersonCamera(stage, portrait) {
  const s = spotPosition(stage.distance + STAND_BACK, stage.angle);
  const back = new THREE.Vector3(s.x, 0, s.z).normalize();
  const right = new THREE.Vector3(back.z, 0, -back.x);
  const position = new THREE.Vector3(s.x, 0, s.z)
    .addScaledVector(back, portrait ? 3.6 : 2.9)
    .addScaledVector(right, portrait ? 0.45 : 0.8)
    .setY(portrait ? 2.55 : 2.25);
  const look = new THREE.Vector3(0, RIM_Y - 0.55, 0).lerp(new THREE.Vector3(s.x, 1.3, s.z), 0.42);
  return { position, look };
}
