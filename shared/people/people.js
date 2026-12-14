// 사람 캐릭터: 「신촌 캠퍼스 1997」(yonsei-1997) 의 인물 모델과 동작을 여러 게임이 같이 쓴다.
// 모델(p01 ~ p17.glb)은 Quaternius 의 CC0 모듈식 인물을 실제 사람 비율로 고쳐 만든 것이고, 동작은 같은 62뼈
// 골격(CharacterArmature)에 모션 캡처를 옮긴 리그(rig-umc.glb 남자, rig-women.glb 여자)에 들어 있다.
// 출처는 shared/assets/CREDITS.md.
//
// 모델의 부위(피부·옷·머리·신발 …)는 모두 단색이라, 부위를 하나의 스킨 메시로 합치고 색은 정점 색으로 싣는다.
// 그리기 한 번에 사람 하나. 원래 게임의 셰이더 가운데 가까이서 눈에 띄는 것만 옮겼다.
//  - 얼굴: 눈·눈썹·입은 모두가 같이 쓰는 작은 그림(faces.webp)에 그려져 있고, 피부의 UV 가 제 얼굴 칸을 가리킨다.
//    그림의 색을 피부색에 곱하고, 알파가 0 인 곳은 흰자위다. 옷 가슴의 글씨(YONSEI 등)도 같은 그림에서 온다
//  - 가려진 곳(머리카락 아래 이마, 턱 밑, 소매·바짓단 안, 다리 사이): 모델의 _OCC 값만큼 어둡게, 피부는 따뜻하게
//  - 천과 피부의 보송한 가장자리: 면이 시선에서 돌아설수록 은은하게 밝게
//  - 어깨·팔꿈치·무릎의 「덮개」 뼈(Cap·Elbow·Knee)는 클립이 움직이지 않으므로, 그리기 직전에 팔다리 회전의 절반을
//    따라가게 한다 (원래 게임의 characters.js capTurn)
//
// 쓰는 법
//   const people = new People();
//   const a = await people.make('p06');      // a.holder 를 장면에 넣는다. 발바닥이 holder 의 원점
//   a.play('idle'); ... 매 프레임 a.update(dt)
// 동작 이름
//   리그(rig-*.glb): idle, idle-shift, idle-look, idle-fold, talk, phone, emote-yes(손 흔들기), emote-no(고개 젓기),
//     interact-right(손 뻗기), walk, walk-slow, walk-brisk, walk-fast, run, sprint, step, sit, sit-talk
//   게임용(games-*.glb, scripts/people_clips.py): death(쓰러지기), hit(맞고 움찔), push(밀기), dance(춤),
//     cheer(주먹 쥐고 환호), jump(두 팔 들고 점프)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const DIR = new URL('../assets/models/people/', import.meta.url);
const DRACO = `https://cdn.jsdelivr.net/npm/three@0.${THREE.REVISION}.0/examples/jsm/libs/draco/gltf/`;

/** 이 저장소에 가져온 모델: 원래 게임에서의 이름과 옷차림 (characters.js PEOPLE · HERO). 다른 모델이 필요하면
 * yonsei-1997 의 web/public/assets/models/people/ 에서 같은 이름의 .glb 를 shared/assets/models/people/ 로 옮긴다 */
export const PEOPLE = {
  p01: { name: '승민', look: '게스 긴팔 티 · 연청바지' }, // 농구 1P, 컬링 빨강 투구자
  p02: { name: '성훈', look: '체크 남방 · 청바지' }, // 컬링 노랑 투구자
  p03: { name: '동현', look: '남색 후드티' }, // 양궁 파란 선수, 컬링 빨강 스위퍼
  p04: { name: '성구', look: '연세 점퍼 · 블랙진' }, // 양궁 빨간 선수, 컬링 빨강 스킵
  p05: { name: '민수', look: '줄무늬 티 · 진청바지' }, // 농구 패스해 주는 친구
  p06: { name: '준호', look: '콤비 재킷' }, // 포커 상대
  p08: { name: '교직원', look: '작업복 · 조끼' }, // 소코반 창고지기
  p09: { name: '지은', look: '연세 티 · 연청바지' }, // 농구 2P, 양궁 시상대, 컬링 빨강 스위퍼
  p10: { name: '지영', look: '분홍 니트 · 통바지' }, // 컬링 노랑 스위퍼
  p12: { name: '수진', look: '크림색 맨투맨 · 블랙진' }, // 컬링 노랑 스위퍼
  p14: { name: '교직원', look: '검은 재킷 · 흰 블라우스' }, // 블랙잭 딜러
  p16: { name: '정우', look: '초록 남방 · 면바지' }, // 컬링 노랑 스킵
};
export const WOMEN = new Set(['p09', 'p10', 'p11', 'p12', 'p13', 'p14', 'p15', 'p17']);
export const isWoman = (id) => WOMEN.has(String(id));
/** 모델이 서 있는 키 (m, 신발 신고 머리 꼭대기까지) */
export const tallOf = (id) => (isWoman(id) ? 1.6 : 1.765);
/** 눈높이 (m) */
export const eyeOf = (id) => (isWoman(id) ? 1.511 : 1.618);

const KIND = { cloth: 0, skin: 1, hair: 2, hard: 3 };
const kindOfPart = (name) =>
  name === 'Skin' ? KIND.skin : /^(Hair|Bridge)/.test(name) ? KIND.hair : /Glasses|feet/.test(name) ? KIND.hard : KIND.cloth;
const BLANK_UV = 0.9; // 얼굴 그림의 빈 칸 (5 x 5 의 마지막 칸 가운데)
const EYE_WHITE = '0.84, 0.83, 0.80';

let loader = null;
function gltfLoader() {
  if (!loader) {
    const draco = new DRACOLoader().setDecoderPath(DRACO);
    loader = new GLTFLoader().setDRACOLoader(draco);
  }
  return loader;
}
const load = (file) => gltfLoader().loadAsync(new URL(file, DIR).href);

// ---------------------------------------------------------------- 재질
let facesTex = null;
function facesTexture() {
  if (!facesTex) {
    facesTex = new THREE.TextureLoader().load(new URL('faces.webp', DIR).href);
    facesTex.colorSpace = THREE.SRGBColorSpace;
    facesTex.flipY = false; // glTF 의 UV: v 가 위에서부터
    facesTex.anisotropy = 4;
  }
  return facesTex;
}

/** 모든 사람이 같이 쓰는 재질 하나. options 로 envMapIntensity 등을 바꾼 재질이 필요하면 makePersonMaterial */
export function makePersonMaterial(options = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0.8, ...options });
  mat.map = facesTexture();
  mat.name = 'person';
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 part;\nvarying vec3 vPart;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPart;')
      .replace(
        '#include <map_fragment>',
        `// 얼굴의 선과 가슴의 글씨: 정점 색 위에 곱한다 (흰자위는 어느 피부에서나 희다). 가는 선이 멀리서도
        // 남도록 화면이 바라는 것보다 조금 선명한 밉맵을 읽는다
        vec4 drawn = texture2D( map, vMapUv, -0.75 );
        diffuseColor.rgb = mix( vec3( ${EYE_WHITE} ), diffuseColor.rgb * drawn.rgb, drawn.a );`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = vPart.x;
        float pCloth = 1.0 - step( 0.5, vPart.y ), pSkin = step( 0.5, vPart.y ) * ( 1.0 - step( 1.5, vPart.y ) );
        float pHair = step( 1.5, vPart.y ) * ( 1.0 - step( 2.5, vPart.y ) );
        roughnessFactor = mix( roughnessFactor, 0.5, pSkin );`,
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
        {
          // 가려진 곳: 피부는 따뜻하게(피부를 지나온 빛), 나머지는 회색으로. 머리카락은 아주 검게 하지 않는다
          vec3 pShade = mix( vec3( 1.0 ), mix( vec3( 0.35 * pHair ), vec3( 0.62, 0.40, 0.33 ), pSkin ), vPart.z * mix( 1.0, 0.75, pSkin ) );
          reflectedLight.indirectDiffuse *= pShade;
          reflectedLight.indirectSpecular *= 1.0 - vPart.z;
          reflectedLight.directDiffuse *= mix( vec3( 1.0 ), pShade, 0.4 );
          reflectedLight.directSpecular *= 1.0 - 0.6 * vPart.z;
          // 천의 보풀, 피부의 솜털: 면이 돌아서는 가장자리에 부드러운 빛
          float pEdge = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 );
          vec3 pLit = ( reflectedLight.directDiffuse + reflectedLight.indirectDiffuse ) / max( material.diffuseColor, vec3( 0.05 ) );
          reflectedLight.indirectDiffuse += pLit * pEdge * ( pCloth * 0.085 * mix( vec3( 1.0 ), material.diffuseColor, 0.6 ) + pSkin * 0.035 * vec3( 1.0, 0.78, 0.68 ) );
        }`,
      );
  };
  return mat;
}
let sharedMat = null;
const personMaterial = () => (sharedMat ||= makePersonMaterial());

// ---------------------------------------------------------------- 모델 합치기
// 부위별 스킨 메시를 하나로 합친다. ranges: 부위(재질 이름)마다 정점 범위와 원래 색 (recolor 에 쓴다)
function mergeParts(root, glasses) {
  const parts = [];
  root.traverse((o) => {
    if (o.isSkinnedMesh) parts.push(o);
  });
  if (!parts.length) return null;
  const first = parts[0];
  const ranges = [];
  let at = 0;
  const geos = [];
  for (const m of parts) {
    const name = m.material.name;
    if (name === 'Glasses' && !glasses) continue; // 안경은 쓰는 사람만
    const src = m.geometry;
    const n = src.attributes.position.count;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.attributes.position);
    g.setAttribute('normal', src.attributes.normal);
    // UV 는 피부와 글씨가 있는 옷에만 있다. 나머지는 그림의 빈 칸을 가리킨다
    const uv = new Float32Array(n * 2).fill(BLANK_UV);
    const su = src.attributes.uv;
    if (su) for (let i = 0; i < n; i++) (uv[i * 2] = su.getX(i)), (uv[i * 2 + 1] = su.getY(i));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const si = src.attributes.skinIndex;
    const sw = src.attributes.skinWeight;
    const idx = new Uint16Array(n * 4);
    const wt = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 4; k++) (idx[i * 4 + k] = si.getComponent(i, k)), (wt[i * 4 + k] = sw.getComponent(i, k));
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wt, 4));
    const c = m.material.color;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    // 거칠기, 종류, 가려진 정도 (모델의 _OCC, 한 바이트)
    const kind = kindOfPart(name);
    const so = src.attributes._occ;
    const part = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) part.set([/Hair/.test(name) ? 0.55 : kind === KIND.hard ? 0.5 : 0.85, kind, so ? so.getX(i) / 255 : 0], i * 3);
    g.setAttribute('part', new THREE.Float32BufferAttribute(part, 3));
    // 바지 정점 표시 (_LEG 의 네 번째 바이트가 255): 상의만 바꿀 때 쓴다
    const leg = src.attributes._leg;
    let trousers = null;
    if (leg && kind === KIND.cloth) {
      trousers = new Uint8Array(n);
      for (let i = 0; i < n; i++) trousers[i] = leg.array[i * 4 + 3] === 255 ? 1 : 0;
    }
    g.setIndex(src.index ? Array.from(src.index.array) : Array.from({ length: n }, (_, i) => i));
    ranges.push({ name, start: at, count: n, color: c.clone(), trousers });
    at += n;
    geos.push(g);
  }
  const merged = mergeGeometries(geos, false);
  const mesh = new THREE.SkinnedMesh(merged, personMaterial());
  mesh.name = first.name;
  mesh.position.copy(first.position);
  mesh.quaternion.copy(first.quaternion);
  mesh.scale.copy(first.scale);
  first.parent.add(mesh);
  mesh.bind(first.skeleton, first.bindMatrix);
  for (const p of parts) {
    p.parent.remove(p);
    p.geometry.dispose();
  }
  return ranges;
}

// ---------------------------------------------------------------- 관절 덮개
// 어깨(Cap)·팔꿈치(Elbow)·무릎(Knee) 의 덮개 뼈는 팔다리 회전의 절반을 따라간다. 어깨는 팔이 매달린 방향
// (노드의 hang)에서 멀어질수록 조금 부풀고 위로 올라간다 (characters.js capTurn 그대로)
const CAP = { gain: 0.2, max: 1.3, lift: 0.032, full: 1.3 };
const _cv = new THREE.Vector3();
const _cc = new THREE.Vector3();
const _half = new THREE.Quaternion();
function capTurn(cap, arm) {
  const q0 = cap.quaternion;
  const q = arm.quaternion;
  const s = q0.dot(q) < 0 ? -1 : 1;
  _half.set(q0.x + s * q.x, q0.y + s * q.y, q0.z + s * q.z, q0.w + s * q.w).normalize();
  cap.position.copy(arm.position);
  const h = cap.userData.hang;
  if (h) {
    _cv.set(0, 1, 0).applyQuaternion(arm.quaternion);
    const far = 1 - (_cv.x * h[0] + _cv.y * h[1] + _cv.z * h[2]);
    const k = Math.min(CAP.max, 1 + CAP.gain * far);
    cap.scale.set(k, 1, k);
    _cc.set(0, 1, 0).applyQuaternion(_half);
    const along = _cc.x * h[0] + _cc.y * h[1] + _cc.z * h[2];
    _cv.set(along * _cc.x - h[0], along * _cc.y - h[1], along * _cc.z - h[2]);
    const len = _cv.length();
    if (len > 1e-4) cap.position.addScaledVector(_cv, (CAP.lift * Math.min(1, (far / CAP.full) ** 2)) / len);
  }
  cap.matrix.compose(cap.position, _half, cap.scale);
  cap.matrixWorld.multiplyMatrices(cap.parent.matrixWorld, cap.matrix);
}
function jointCaps(root, mesh) {
  const caps = [];
  for (const side of ['L', 'R']) {
    for (const [name, limb] of [['Cap', 'UpperArm'], ['Elbow', 'LowerArm'], ['Knee', 'LowerLeg']]) {
      const cap = root.getObjectByName(name + side);
      const bone = root.getObjectByName(limb + side);
      if (cap && bone) caps.push([cap, bone]);
    }
  }
  if (!caps.length) return;
  for (const [cap] of caps) cap.matrixAutoUpdate = cap.matrixWorldAutoUpdate = false;
  const sk = mesh.skeleton;
  const update = sk.update;
  sk.update = function () {
    for (const [cap, bone] of caps) capTurn(cap, bone);
    update.call(this);
  };
}

// ---------------------------------------------------------------- 사람
export class People {
  /** hoops: 농구 동작(b-shot, b-dribble, b-stand, b-jump …, 원래 게임의 hoops-*.glb)도 받는다 */
  constructor({ hoops = false } = {}) {
    this.hoops = hoops;
    this.models = new Map(); // id -> Promise<{ scene, ranges, rig, lift }>
    this.rigs = new Map(); // name -> Promise<clips>
    this.loaded = new Map(); // id -> { src, clips }
  }

  // 리그의 동작과 게임용 동작(games-*.glb: scripts/people_clips.py)을 함께
  rig(name) {
    if (!this.rigs.has(name)) {
      const kind = name.replace(/^rig-/, '');
      const files = [name, `games-${kind}`, ...(this.hoops ? [`hoops-${kind}`] : [])];
      this.rigs.set(
        name,
        Promise.all(files.map((f) => load(`${f}.glb`))).then((gs) => {
          // 걷기·뛰기 클립이 땅 위를 가는 속도 (m/s, 리그 파일의 extras.speeds): 발이 미끄러지지 않게 재생 속도를 맞출 때
          let speeds = {};
          gs[0].scene.traverse((o) => {
            if (typeof o.userData?.speeds === 'string') {
              try {
                speeds = JSON.parse(o.userData.speeds);
              } catch {
                // 읽지 못하면 속도 없이
              }
            }
          });
          return { clips: gs.flatMap((g) => g.animations), speeds };
        }),
      );
    }
    return this.rigs.get(name);
  }

  model(id) {
    if (!this.models.has(id)) {
      this.models.set(
        id,
        load(`${id}.glb`).then((g) => {
          let rig = 'rig-umc';
          let glasses = false;
          let lift = 0;
          g.scene.traverse((o) => {
            if (typeof o.userData?.rig === 'string') {
              rig = o.userData.rig;
              glasses = !!o.userData.glasses;
              lift = +o.userData.lift || 0;
            }
          });
          const ranges = mergeParts(g.scene, glasses);
          return { scene: g.scene, ranges, rig, lift };
        }),
      );
    }
    return this.models.get(id);
  }

  /** 여러 모델을 미리 받아 둔다. 그다음에는 makeNow 로 바로 만들 수 있다 */
  preload(ids) {
    return Promise.all(ids.map((id) => this.load(id)));
  }

  async load(id) {
    const src = await this.model(id);
    const { clips, speeds } = await this.rig(src.rig);
    this.loaded.set(id, { src, clips, speeds });
    return this.loaded.get(id);
  }

  /**
   * 사람 하나를 만든다.
   * colors: { 재질이름: 색 } 으로 부위 색을 바꾼다. '재질이름/top' 은 그 재질 가운데 바지를 뺀 부분
   * material: 다른 재질을 쓰고 싶을 때 (makePersonMaterial 로 만든 것)
   */
  async make(id, options = {}) {
    await this.load(id);
    return this.makeNow(id, options);
  }

  /** preload 로 받아 둔 모델로 바로 만든다 */
  makeNow(id, { colors = null, material = null } = {}) {
    const ready = this.loaded.get(id);
    if (!ready) throw new Error(`person ${id}: not loaded`);
    const { src, clips, speeds } = ready;
    const root = skeletonClone(src.scene);
    let mesh = null;
    root.traverse((o) => {
      if (o.isSkinnedMesh) mesh = o;
    });
    if (colors) mesh.geometry = recolored(mesh.geometry, src.ranges, colors);
    if (material) mesh.material = material;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // 움직이는 팔다리가 잘리지 않게 경계 구를 넉넉히
    mesh.geometry.computeBoundingSphere();
    mesh.boundingSphere = mesh.geometry.boundingSphere.clone();
    mesh.boundingSphere.radius *= 1.35;
    jointCaps(root, mesh);
    root.position.y = src.lift;
    const holder = new THREE.Group();
    holder.name = `person-${id}`;
    holder.add(root);
    const actor = new Actor(id, holder, root, mesh, clips);
    actor.speeds = speeds; // { walk: 1.35, run: 4.48, … } m/s
    actor.update(0); // 첫 자세 (IK 가 어깨 자리를 재려면 클립의 자세가 들어가 있어야 한다)
    return actor;
  }
}

function recolored(geo, ranges, colors) {
  const g = geo.clone();
  const col = g.attributes.color;
  const c = new THREE.Color();
  for (const p of ranges) {
    const top = colors[`${p.name}/top`];
    const all = colors[p.name];
    if (all == null && top == null) continue;
    c.set(all ?? top);
    for (let i = 0; i < p.count; i++) {
      if (all == null && p.trousers?.[i]) continue;
      col.setXYZ(p.start + i, c.r, c.g, c.b);
    }
  }
  col.needsUpdate = true;
  return g;
}

const LOWER = /^(Root|Body|Hips|UpperLeg|LowerLeg|Foot|PT|Knee)/;

/** 장면 속 사람 하나: holder(장면에 넣는 그룹), root(골격), mesh, mixer 와 동작 */
export class Actor {
  constructor(id, holder, root, mesh, clips) {
    this.id = id;
    this.holder = holder;
    this.root = root;
    this.mesh = mesh;
    this.mixer = new THREE.AnimationMixer(root);
    this.actions = {};
    for (const clip of clips) this.actions[clip.name] = this.mixer.clipAction(clip);
    this.current = null;
    this.after = 'idle';
    this.mixer.addEventListener('finished', (e) => {
      if (e.action === this.current && this.after) this.play(this.after);
    });
    this.play('idle', { fade: 0, offset: Math.random() * 4 });
  }

  has(name) {
    return !!this.actions[name];
  }

  /**
   * 두 동작을 합친 동작: 다리와 골반은 base(예: 'sit')에서, 윗몸은 name 에서. 앉은 채로 손을 흔드는 것처럼
   * 서서 하는 손짓을 다른 자세 위에 얹는다. 이름 'base+name' 으로 actions 에 더하고 그 이름을 돌려준다.
   * until: name 의 앞부분(초)만 쓴다 (예: 쓰러지기의 두 팔을 내던지는 데까지)
   */
  blend(base, name, { until = null } = {}) {
    const key = `${base}+${name}${until ? `@${until}` : ''}`;
    if (this.actions[key]) return key;
    const a = this.actions[base]?.getClip();
    let b = this.actions[name]?.getClip();
    if (!a || !b) return base;
    if (until) b = THREE.AnimationUtils.subclip(b, key, 0, Math.round(until * 30), 30);
    const bone = (t) => t.name.split('.')[0];
    const tracks = [
      ...a.tracks.filter((t) => LOWER.test(bone(t))),
      ...b.tracks.filter((t) => !LOWER.test(bone(t))),
    ];
    this.actions[key] = this.mixer.clipAction(new THREE.AnimationClip(key, b.duration, tracks));
    return key;
  }

  /**
   * 동작을 바꾼다. once: 한 번만 하고 then(기본 'idle') 으로 돌아간다. hold: 한 번 하고 마지막 자세로 멈춘다
   * speed: 재생 속도, offset: 시작 시각 (s)
   */
  play(name, { once = false, hold = false, then = 'idle', fade = 0.3, speed = 1, offset = 0 } = {}) {
    const next = this.actions[name];
    if (!next) return null;
    if (next === this.current && !once && !hold) {
      next.setEffectiveTimeScale(speed);
      return next;
    }
    const prev = this.current;
    next.reset();
    next.setLoop(once || hold ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = once || hold;
    next.setEffectiveTimeScale(speed);
    next.time = offset;
    next.play();
    if (prev && prev !== next && fade > 0) prev.crossFadeTo(next, fade, false);
    else if (prev && prev !== next) prev.stop();
    this.current = next;
    this.after = once ? then : null;
    return next;
  }

  /** 지금 동작이 끝나지 않고 돌고 있는가 (한 번만 하는 동작이 진행 중인가) */
  get busy() {
    const c = this.current;
    return !!c && c.loop === THREE.LoopOnce && c.isRunning();
  }

  update(dt) {
    this.mixer.update(dt);
  }

  /** 지금 자세에서 뼈 하나의 월드 위치 */
  bonePosition(name, out = new THREE.Vector3()) {
    const b = this.root.getObjectByName(name);
    if (!b) return out.set(0, 0, 0);
    this.holder.updateMatrixWorld(true);
    return b.getWorldPosition(out);
  }
}
