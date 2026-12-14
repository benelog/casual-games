# 공용 에셋 출처

여러 게임이 같이 쓰는 파일이다. 사람 캐릭터의 동작 일부(아래 「사람 캐릭터」)를 빼면 모두 CC0 또는 퍼블릭 도메인이라 출처 표기 의무는 없지만 기록해 둔다.

| 경로 | 내용 | 쓰는 게임 | 출처 | 라이선스 |
| --- | --- | --- | --- | --- |
| `hdri/warm_bar_1k.hdr` | 환경 조명 | 포커, 블랙잭, 다트, 볼링, 알까기 | [Poly Haven — warm_bar](https://polyhaven.com/a/warm_bar) | CC0 |
| `textures/velour_velvet_*` | 테이블 펠트 (노멀·러프니스) | 포커, 블랙잭 | [Poly Haven — velour_velvet](https://polyhaven.com/a/velour_velvet) | CC0 |
| `textures/brown_leather_*` | 테이블 레일 가죽 | 포커, 블랙잭 | [Poly Haven — brown_leather](https://polyhaven.com/a/brown_leather) | CC0 |
| `textures/dark_wood_*` | 테이블 목재, 카드 슈, 칩 트레이, 바닥 | 포커, 블랙잭, 알까기 | [Poly Haven — dark_wood](https://polyhaven.com/a/dark_wood) | CC0 |
| `cards/` | 카드 앞면·뒷면 무늬 | 포커, 블랙잭 | [hayeah/playing-cards-assets](https://github.com/hayeah/playing-cards-assets) (Byron Knoll 의 Vector Playing Cards 기반) | 퍼블릭 도메인 |
| `chips/` | 칩 윗면 | 포커, 블랙잭 | [Kenney — Boardgame Pack](https://kenney.nl/assets/boardgame-pack) | CC0 |

## 사람 캐릭터 (`models/people/`)

포커의 상대, 블랙잭의 딜러, 양궁 선수, 소코반의 창고지기, 농구의 슈터와 패스해 주는 친구, 컬링의 두 팀은 「신촌 캠퍼스 1997」
(yonsei-1997 저장소)의 인물을 가져와 쓴다. 불러오고 그리는 코드는 `shared/people/` 에 있다.

| 경로 | 내용 | 쓰는 게임 | 출처 | 라이선스 |
| --- | --- | --- | --- | --- |
| `p01.glb` … `p16.glb` | 인물 모델 (승민, 성훈, 동현, 성구, 민수, 준호, 교직원, 지은, 지영, 수진, 교직원, 정우). 부위별 단색, 가려진 정도(`_OCC`)·바지 좌표(`_LEG`) 정점 속성, Draco 압축 | 모두 | 「신촌 캠퍼스 1997」 `blender/characters.py` 로 만든 것. 바탕은 Quaternius [Ultimate Modular Men](https://quaternius.com/packs/ultimatemodularmen.html) · [Ultimate Modular Women](https://quaternius.com/packs/ultimatemodularwomen.html) | CC0 |
| `faces.webp` | 모두가 같이 쓰는 얼굴(눈·눈썹·입)과 옷 글씨 그림 | 모두 | 「신촌 캠퍼스 1997」 `blender/faces.py` | CC0 |
| `rig-umc.glb`, `rig-women.glb` | 남자·여자 골격과 동작: 서기·걷기·뛰기·앉기·대화·손 흔들기 등 | 모두 | 「신촌 캠퍼스 1997」 `blender/mocap.py` 가 아래 모션 캡처를 골격에 옮긴 것 | 아래 |
| `games-umc.glb`, `games-women.glb` | 게임용 동작: 쓰러지기·맞기·밀기·춤·환호·점프 | 포커, 소코반, 양궁, 컬링 | `scripts/people_clips.py` 가 같은 도구로 아래 모션 캡처를 옮긴 것 | 아래 |

동작의 원본 (리그 파일에 옮겨 루프로 자르고 고쳐 씀):

- 걷기·서기·통화: [The 100STYLE Dataset](https://www.ianxmason.com/100style/) - Ian Mason (Mason, Starke, Komura 2022), CC BY 4.0
- 여자 걸음·서기·대화, 남자의 체중 이동·두리번: [Open Motion Project](https://accad.osu.edu/research/motion-lab/mocap-system-and-data) by ACCAD/The Ohio State University, CC BY 3.0
- 남자 걸음·뛰기, 점프: The data used in this project was obtained from [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu). The database was created with funding from NSF EIA-0196217.
- 앉기·대화·팔짱·손 흔들기, 쓰러지기·맞기·밀기·춤·환호: Quaternius [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) 1 · 2 와 위 인물 팩의 클립, CC0

공을 들고 받고 던지고 패스하는 자세, 박수, 컬링의 투구·스위핑 자세는 클립이 아니라 코드(`shared/people/ballpose.js`, `armpose.js`,
`clap.js`: 「신촌 캠퍼스 1997」의 것)가 지금 도는 동작 위에 팔을 IK 로 얹어 만든다.
