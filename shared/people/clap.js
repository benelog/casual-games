// 박수: 리그에 없는 동작이라 지금 돌고 있는 클립(서 있기 등) 위에 팔을 IK 로 얹는다 (armpose.js).
// 두 손이 가슴 앞에서 손바닥을 마주 보고, 초당 BEAT 번 벌어졌다 붙는다.
// 매 프레임 사람의 mixer 를 돌린 뒤, 그리기 전에 pose() 를 부른다. 그만할 때는 rest().
import * as THREE from 'three';
import { ArmPose, Hands } from './armpose.js';
import { PALM } from './ballpose.js';

const BEAT = 2.6; // 초당 박수
const OPEN = 0.1; // 손이 가장 벌어졌을 때 손바닥 사이 (m)

export class Clap {
  constructor(actor) {
    this.actor = actor;
    this.arms = new ArmPose(actor);
    this.hands = new Hands(actor);
    this.ok = this.arms.ok && this.hands.ok;
    if (!this.ok) return;
    // 어깨 자리 (사람 자신의 좌표): 손을 모을 가슴 높이와 왼쪽이 +x 인지
    const h = actor.holder;
    h.updateMatrixWorld(true);
    const [L, R] = this.arms.arms.map((a) => h.worldToLocal(a.up.getWorldPosition(new THREE.Vector3())));
    this.sx = Math.sign(L.x - R.x) || 1;
    this.wrists = this.arms.arms.map((a) => [a.wrist, a.wrist.quaternion.clone()]);
    this.center = new THREE.Vector3(0, (L.y + R.y) / 2 - 0.2, (L.z + R.z) / 2 + 0.3);
  }

  /** t: 박수를 시작한 뒤 지난 시간 (s), w: 팔이 클립에서 이 자세로 넘어온 정도 (0..1) */
  pose(t, w = 1) {
    if (!this.ok) return;
    const h = this.actor.holder;
    h.updateMatrixWorld(true);
    const hq = h.getWorldQuaternion(new THREE.Quaternion());
    const gap = 0.012 + OPEN * (0.5 - 0.5 * Math.cos(2 * Math.PI * BEAT * t));
    const point = new THREE.Vector3(0, 0.55, 0.83).normalize(); // 손끝은 앞쪽 위로
    const G = [];
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? this.sx : -this.sx;
      const n = new THREE.Vector3(-s, 0, 0); // 손바닥이 다른 손을 본다
      const P = this.center.clone().add(new THREE.Vector3(s * gap, 0, 0));
      const W = P.addScaledVector(point, -PALM).addScaledVector(n, -0.02);
      const pole = new THREE.Vector3(s * 0.8, -1, -0.2).applyQuaternion(hq).normalize();
      this.arms.applyArm(i, h.localToWorld(W), pole, w);
      G.push({ h: point.clone().applyQuaternion(hq), n: n.applyQuaternion(hq) });
    }
    this.hands.grip(G, w, 0);
  }

  /** 팔과 손을 클립의 것으로 돌려준다 */
  rest() {
    if (!this.ok) return;
    this.hands.grip(null, 0);
    this.arms.release();
    for (const [wrist, q] of this.wrists) wrist.quaternion.copy(q); // (클립이 손목을 움직이지 않을 때)
  }
}
