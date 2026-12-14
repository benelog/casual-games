// 컬링장의 사람들: 던지는 팀의 스킵·투구자·스위퍼 둘 (shared/people, 「신촌 캠퍼스 1997」의 인물).
// - 스킵: 조준하는 동안 하우스에서 브룸(조준 표시 기둥)을 두 손으로 잡고 서 있다. 던지면 하우스 뒤로 비켜선다
// - 투구자: 놓는 자리의 스톤 뒤에 낮게 웅크려 오른손으로 손잡이를 잡는다. 던지면 스톤을 따라 잠깐 미끄러진다
// - 스위퍼: 스톤 조금 앞 양옆에서 브러시를 짚고 기다리다가, 스톤이 가면 그 빠르기로 따라가고 쓸 때는 브러시를
//   좌우로 문지른다. 브러시는 사람이 쥔 자리에 맞춰 놓고, 팔은 그 손잡이로 IK 를 건다 (armpose.js)
// 리그에 컬링 동작이 없어서, 서기·걷기·뛰기 클립 위에 몸 숙이기(Stance)와 팔(ArmPose)을 얹어 자세를 만든다.
//
// 좌표는 physics.js 와 같다 (버튼이 원점, 던지는 사람 쪽이 +z, 스톤은 -z 쪽으로 간다).

import * as THREE from 'three';
import { People } from '../../shared/people/people.js';
import { ArmPose, Stance } from '../../shared/people/armpose.js';
import { shinOf } from '../../shared/people/ballpose.js';
import { RELEASE_Z, STONE_RADIUS } from './physics.js';

// 팀마다 [스킵, 투구자, 스위퍼, 스위퍼] 와 팀 색으로 바꿔 입는 윗옷 (재질 이름)
const TEAMS = [
  [
    ['p04', 'Purple'], // 성구
    ['p01', 'LightBrown'], // 승민
    ['p03', 'Purple'], // 동현
    ['p09', 'White'], // 지은
  ],
  [
    ['p16', 'Green'], // 정우
    ['p02', 'Check'], // 성훈
    ['p12', 'LimeGreen'], // 수진
    ['p10', 'White'], // 지영
  ],
];
const BROOM_TOP = 1.3; // 스킵 브룸 기둥의 높이 (scene.js buildMarkers)
const SKIP_BACK = 0.42; // 스킵은 브룸 뒤 이만큼에 선다
const SKIP_AWAY = new THREE.Vector3(1.9, 0, -2.5); // 던진 뒤 비켜서는 자리 (x 는 브룸 반대쪽)
const THROWER_BACK = 0.62; // 투구자: 스톤 뒤 이만큼
const SLIDE = 2.2; // 투구자가 놓은 뒤 미끄러지는 거리 (m)
// 놓은 뒤 이만큼(물리 초) 웅크린 채로 있다가 일어선다: 스톤을 뒤따라가는 카메라가 투구자를 지나간 뒤
const STAND_UP = 3.2;
const SWEEP_AHEAD = [0.55, 0.85]; // 스위퍼: 스톤 앞 이만큼
const SWEEP_SIDE = 0.78; // 스위퍼: 스톤 길에서 옆으로
const POLE = 1.25; // 브러시 막대 길이
const GRIP = [0.55, 0.93]; // 막대에서 아래 손·위 손의 자리 (브러시 머리에서부터, 막대 길이의 몫)
const UP = new THREE.Vector3(0, 1, 0);

const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

export class Crew {
  constructor(scene, colors) {
    this.scene = scene;
    this.colors = colors.map((c) => new THREE.Color(c).multiplyScalar(0.85));
    this.team = 0;
    this.mode = 'overview';
    this.broom = 0;
    this.time = 0;
  }

  async load() {
    const people = new People();
    this.teams = await Promise.all(
      TEAMS.map((members, team) =>
        Promise.all(members.map(([id, top]) => people.make(id, { colors: { [`${top}/top`]: this.colors[team] } }))),
      ),
    );
  }

  /** 브러시 두 개를 만들고 사람들을 장면에 세운다 */
  build() {
    const padMaterial = new THREE.MeshStandardMaterial({ color: 0x2b2f38, roughness: 0.9 });
    const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.6, roughness: 0.35 });
    const padGeometry = new THREE.BoxGeometry(0.24, 0.035, 0.075).translate(0, 0.018, 0);
    const poleGeometry = new THREE.CylinderGeometry(0.014, 0.014, POLE, 8).translate(0, POLE / 2, 0);
    this.crews = this.teams.map((actors) => {
      const [skip, thrower, ...sweepers] = actors.map((actor) => {
        this.scene.add(actor.holder);
        const p = { actor, arms: new ArmPose(actor), stance: new Stance(actor, shinOf(actor)), walk: null };
        return p;
      });
      for (const s of sweepers) {
        s.pad = new THREE.Mesh(padGeometry, padMaterial);
        s.pole = new THREE.Mesh(poleGeometry, poleMaterial);
        s.pad.castShadow = s.pole.castShadow = true;
        this.scene.add(s.pad, s.pole);
      }
      return { skip, thrower, sweepers, all: [skip, thrower, ...sweepers] };
    });
    this.setTeam(0);
    this.ready(0);
  }

  get crew() {
    return this.crews[this.team];
  }

  setTeam(team) {
    this.team = team;
    this.crews.forEach((c, i) => {
      for (const p of c.all) p.actor.holder.visible = i === team;
      for (const s of c.sweepers) s.pad.visible = s.pole.visible = i === team;
    });
  }

  /** 다음 투구를 기다리는 자리: 스킵은 브룸 뒤, 투구자는 스톤 뒤, 스위퍼는 스톤 앞 양옆 */
  ready(broom) {
    const c = this.crew;
    this.broom = broom ?? 0;
    place(c.skip, this.broom, -SKIP_BACK, 0);
    place(c.thrower, 0, RELEASE_Z + THROWER_BACK, Math.PI);
    c.sweepers.forEach((s, i) => {
      const side = i === 0 ? -1 : 1;
      place(s, side * SWEEP_SIDE, RELEASE_Z - SWEEP_AHEAD[i], Math.PI + side * 0.45);
      s.wobble = 0;
    });
    for (const p of c.all) {
      p.walk = null;
      p.actor.play('idle');
    }
    this.slide = null;
  }

  /** 조준: team 의 차례. 브룸이 움직이면 스킵이 따라간다 */
  aim(team, broom) {
    if (team !== this.team || this.mode !== 'aim') {
      this.setTeam(team);
      this.ready(broom);
    }
    this.mode = 'aim';
    this.broom = broom ?? 0;
    const skip = this.crew.skip;
    skip.actor.holder.position.x = this.broom;
  }

  /** 스톤을 놓았다: 투구자는 미끄러지고, 스킵은 비켜서고, 스위퍼는 따라간다 */
  run(stone) {
    this.mode = 'run';
    const c = this.crew;
    const v0 = Math.hypot(stone.vx, stone.vz);
    this.slide = { t: 0, v0, a: (v0 * v0) / (2 * SLIDE), z0: c.thrower.actor.holder.position.z };
    const away = SKIP_AWAY.clone();
    if (this.broom > 0) away.x = -away.x;
    walkTo(c.skip, away, 0);
  }

  /** 하우스 보기(엔드가 끝남) · 메뉴: 모두 제자리에 선다 */
  house(mode) {
    if (mode === 'overview') {
      this.setTeam(0);
      this.ready(0);
    }
    this.mode = mode;
  }

  /** 점수가 났다: 보이는 팀이 얻었으면 스킵이 엄지를 들고, 잃었으면 고개를 젓는다 (team 이 null 이면 블랭크) */
  react(team) {
    if (team === null) return;
    const skip = this.crew.skip;
    skip.actor.play(team === this.team ? 'cheer' : 'emote-no', { once: true });
  }

  /** dt: 실제 초, timeScale: 물리가 빨리 도는 배율. shooter: 굴러가는 스톤, sweep: 쓰는 세기 (0~1) */
  update(dt, { shooter = null, sweep = 0, timeScale = 1 } = {}) {
    if (!this.crews) return false;
    const c = this.crew;
    const sdt = dt * timeScale; // 물리 시간 (스톤과 같은 빠르기로 움직인다)
    this.time += sdt;
    // 스킵
    stepWalk(c.skip, sdt);
    c.skip.actor.update(sdt);
    c.skip.stance.release();
    if (this.mode === 'aim' && !c.skip.walk) {
      // 브룸 기둥을 두 손으로: 왼손이 위
      const h = c.skip.actor.holder;
      h.updateMatrixWorld(true);
      c.skip.arms.release();
      const x = this.broom;
      const hq = h.getWorldQuaternion(new THREE.Quaternion());
      c.skip.arms.applyArm(0, _a.set(x + 0.02, BROOM_TOP - 0.2, -0.05), new THREE.Vector3(1, -1, -0.3).applyQuaternion(hq).normalize(), 1);
      c.skip.arms.applyArm(1, _a.set(x - 0.02, BROOM_TOP - 0.45, -0.05), new THREE.Vector3(-1, -1, -0.3).applyQuaternion(hq).normalize(), 1);
    } else c.skip.arms.release();

    // 투구자
    const th = c.thrower;
    th.actor.update(sdt);
    let crouch = this.mode === 'aim' ? 1 : 0;
    if (this.slide) {
      const s = this.slide;
      s.t += sdt;
      const stop = s.v0 / Math.max(s.a, 1e-3);
      const t = Math.min(s.t, stop);
      th.actor.holder.position.z = s.z0 - (s.v0 * t - 0.5 * s.a * t * t);
      // 미끄러지는 동안 웅크린 채로, 카메라가 지나간 뒤 천천히 일어선다
      crouch = 1 - ease((s.t - Math.max(stop, STAND_UP)) / 1.5);
      if (crouch <= 0) this.slide = null;
    }
    this.crouch(th, crouch, this.mode === 'aim');

    // 스위퍼
    const moving = !!shooter && shooter.inPlay && shooter.moving;
    c.sweepers.forEach((s, i) => this.sweeper(s, i, sdt, moving ? shooter : null, sweep));
    return moving || !!this.slide || !!c.skip.walk;
  }

  /** 투구자의 웅크린 자세. k: 얼마나 (0 서 있음 ~ 1 놓기 직전), hold: 오른손이 손잡이를 잡는다 */
  crouch(p, k, hold) {
    p.arms.release();
    p.stance.apply(k > 0 ? { drop: 0.5 * k, lean: 0.95 * k, fwd: 0.12 * k } : undefined);
    if (k <= 0.01) return;
    const h = p.actor.holder;
    h.updateMatrixWorld(true);
    const hq = h.getWorldQuaternion(new THREE.Quaternion());
    // 오른손: 스톤 손잡이 (조준할 때) 또는 놓은 뒤 앞으로 뻗은 채. 왼손: 옆으로 짚어 균형을 잡는다
    const hand = hold ? _a.set(0, 0.17, RELEASE_Z + STONE_RADIUS * 0.3) : h.localToWorld(_a.set(-0.05, 0.3, 0.75));
    p.arms.applyArm(1, hand, new THREE.Vector3(-0.6, -1, 0).applyQuaternion(hq).normalize(), k);
    p.arms.applyArm(0, h.localToWorld(_b.set(0.55, 0.22, 0.35)), new THREE.Vector3(1, 0.2, -0.5).applyQuaternion(hq).normalize(), k);
  }

  /** 스위퍼 하나: stone 이 있으면 그 앞을 따라가며 쓴다 (sweep 만큼 세게), 없으면 브러시를 짚고 선다 */
  sweeper(s, i, sdt, stone, sweep) {
    const side = i === 0 ? -1 : 1; // 스톤이 가는 쪽을 보고 왼쪽(-1)·오른쪽(+1)
    const a = s.actor;
    const h = a.holder;
    let speed = 0;
    if (stone) {
      speed = Math.hypot(stone.vx, stone.vz);
      const fx = stone.vx / speed;
      const fz = stone.vz / speed;
      const rx = -fz; // 가는 쪽을 보고 오른쪽 (-z 로 가면 +x)
      const rz = fx;
      h.position.set(stone.x + fx * SWEEP_AHEAD[i] + rx * side * SWEEP_SIDE, 0, stone.z + fz * SWEEP_AHEAD[i] + rz * side * SWEEP_SIDE);
      // 가는 쪽을 보되 스톤 길 쪽으로 조금 돌아선다 (rotation.y 가 늘면 왼쪽으로 돈다)
      h.rotation.y = Math.atan2(fx, fz) + side * 0.45;
    }
    // 걸음: 스톤 빠르기에 가장 가까운 클립을 그 빠르기에 맞춰 (발이 미끄러지지 않게)
    const gait = speed > 0.05 ? nearestGait(a.speeds, speed) : null;
    if (gait) a.play(gait.name, { fade: 0.25, speed: THREE.MathUtils.clamp(speed / gait.speed, 0.5, 1.8) });
    else a.play('idle');
    a.update(sdt);
    // 브러시: 머리는 스톤 앞 얼음 위, 쓸 때는 좌우로 문지른다
    s.wobble = (s.wobble ?? 0) + sdt * 7 * sweep;
    const rub = stone && sweep > 0 ? Math.sin(s.wobble * Math.PI * 2 + i * Math.PI) * 0.12 * Math.min(1, sweep * 1.5) : 0;
    h.updateMatrixWorld(true);
    const local = (x, y, z) => h.localToWorld(new THREE.Vector3(x, y, z));
    // 사람 자신의 좌표: 앞이 +z, 왼쪽이 +x. 길 왼쪽(side -1)에 선 사람에게 스톤 길(브러시)은 오른쪽(-x)
    const toPath = side; // +1: 브러시가 사람 왼쪽(+x)
    const pad = local(toPath * 0.55 + rub, 0, stone ? 0.35 : 0.3);
    const top = local(toPath * 0.12, 1.08, stone ? 0.22 : 0.12);
    s.pad.position.copy(pad);
    s.pad.rotation.set(0, h.rotation.y, 0);
    const dir = _a.copy(top).sub(pad).normalize();
    s.pole.position.copy(pad);
    s.pole.quaternion.setFromUnitVectors(UP, dir);
    // 몸은 숙이고(쓸 때 더), 두 손은 막대: 브러시 쪽 손이 아래
    s.arms.release();
    s.stance.apply({ lean: stone ? 0.3 + 0.25 * sweep : 0.12, drop: 0 });
    const hq = h.getWorldQuaternion(new THREE.Quaternion());
    const low = pad.clone().addScaledVector(dir, POLE * GRIP[0]);
    const high = pad.clone().addScaledVector(dir, POLE * GRIP[1]);
    const lowArm = toPath > 0 ? 0 : 1; // (0 = 왼팔)
    s.arms.applyArm(lowArm, low, new THREE.Vector3(toPath, -1, 0).applyQuaternion(hq).normalize(), 1);
    s.arms.applyArm(1 - lowArm, high, new THREE.Vector3(-toPath, -1, -0.3).applyQuaternion(hq).normalize(), 1);
  }
}

/** 사람을 (x, z) 에 heading(라디안, 0 이면 +z 를 본다)으로 세운다 */
function place(p, x, z, heading) {
  p.actor.holder.position.set(x, 0, z);
  p.actor.holder.rotation.y = heading;
}

/** 걸어서 to 로 가고, 닿으면 face(라디안) 쪽을 본다 */
function walkTo(p, to, face) {
  p.walk = { to: to.clone(), face };
  p.actor.play('walk');
}

function stepWalk(p, dt) {
  const w = p.walk;
  if (!w) return;
  const h = p.actor.holder;
  const d = _b.copy(w.to).sub(h.position).setY(0);
  const left = d.length();
  const step = (p.actor.speeds?.walk ?? 1.3) * dt;
  if (left <= step) {
    h.position.copy(w.to);
    h.rotation.y = w.face;
    p.walk = null;
    p.actor.play('idle');
    return;
  }
  h.position.addScaledVector(d, step / left);
  h.rotation.y = Math.atan2(d.x, d.z);
}

const GAITS = ['walk-slow', 'walk', 'walk-brisk', 'sprint', 'run'];
function nearestGait(speeds, v) {
  let best = null;
  for (const name of GAITS) {
    const s = speeds?.[name];
    if (!s) continue;
    if (!best || Math.abs(Math.log(v / s)) < Math.abs(Math.log(v / best.speed))) best = { name, speed: s };
  }
  return best;
}
