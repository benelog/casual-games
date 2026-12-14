"""사람 캐릭터(shared/people)의 게임용 동작: shared/assets/models/people/games-umc.glb, games-women.glb.

「신촌 캠퍼스 1997」(yonsei-1997 저장소) 의 인물 리그에는 걷기·서기·대화 같은 캠퍼스의 동작만 있다. 게임에서 쓰는
쓰러지기·맞기·밀기·춤·점프·환호는 그 저장소의 blender/mocap.py 로 같은 골격에 옮겨 따로 한 파일에 담는다
(그 저장소가 농구 동작을 hoops-*.glb 로 따로 두는 것과 같은 방식). 사람 모델·리그와 함께 쓰므로 뼈 이름과 축이 같다.

    YONSEI=~/source/yonsei-alumni/yonsei-1997 \\
      blender -b --factory-startup --python scripts/people_clips.py

동작의 원본(그 저장소의 assets_src/mocap/):
- Quaternius Universal Animation Library 1 · 2 (CC0): Death01, Hit_Chest, Push_Loop, Dance_Loop, Yes
- CMU Graphics Lab Motion Capture Database 13_41 (제자리 두 발 점프): 공중에서 팔을 머리 위로 (그 저장소의 b-jump 와 같다)
"""
import os
import shutil
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'shared', 'assets', 'models', 'people')
YONSEI = os.path.expanduser(os.environ.get('YONSEI', '~/source/yonsei-alumni/yonsei-1997'))
sys.path.insert(0, os.path.join(YONSEI, 'blender'))

# characters.py 는 불러오면 main() 을 돈다: --list 만 하고 돌아오게 한다
_argv = sys.argv
sys.argv = [_argv[0], '--', '--list']
import characters as C  # noqa: E402
import mocap as M  # noqa: E402
sys.argv = _argv

import bpy  # noqa: E402

# stand: (첫 프레임, 끝 프레임) 제자리 동작. loop=False 는 한 번 하고 마지막 자세로 멈춘다
# shot: 점프가 한 번 들어 있는 동작 (mocap.oneshot)
GAMES = {
    'death': dict(take=('ual1', 'Death01'), stand=(0, 72), loop=False, fade=0, fps=30),
    'hit': dict(take=('ual1', 'Hit_Chest'), stand=(0, 10), loop=False, fade=0, fps=30, hold_feet=True),
    'push': dict(take=('ual1', 'Push_Loop'), stand=(0, 80), fade=0, fps=30),
    'dance': dict(take=('ual1', 'Dance_Loop'), stand=(0, 30), fade=0, fps=30, hold_feet=True),
    'cheer': dict(take=('ual2', 'Yes'), stand=(0, 75), loop=False, fade=0, fps=30, hold_feet=True),
    'jump': dict(take=('cmu', '13_41'), shot=(140, 290), fps=30,
                 arms=dict(upper=(0.22, -0.22, 0.95), lower=(0.08, -0.12, 1.0), air=0.2)),
}
W = dict(sway=0.7, arm_out=10)  # 여자 리그: mocap.py CLIPS 와 같이


def build(rig):
    arm_objs = C.import_outfit(rig, C.RIG_SOURCE['rig-' + rig])
    arm = next(o for o in arm_objs if o.type == 'ARMATURE')
    for o in list(bpy.data.objects):
        if o is not arm:
            bpy.data.objects.remove(o, do_unlink=True)
    C.clear_anim(arm)
    s = C.HEIGHT[rig] / C.TOP[rig]
    C.relax_fingers(arm, [], rig, s)
    R = M.Rig(arm)
    acts = {}
    for name, spec in GAMES.items():
        spec = dict(spec)
        if rig == 'women' and 'shot' not in spec:
            spec.update(W)
        act, info = M.build_clip(arm, R, name, spec, bpy.context.scene.render.fps, s)
        acts[name] = act
        print(f'games {rig} {name}: {spec["take"][1]}  {info["seconds"]:.2f} s  {info["keys"]} keys')
    C.prune_actions(acts.values(), drop=C.is_umc_finger)
    for a in acts.values():
        for fc in C.fcurves(a):
            for k in fc.keyframe_points:
                k.interpolation = 'LINEAR'
    return C.finish_rig('games-' + rig, arm, acts, s, {})


def main():
    tmp = tempfile.mkdtemp()
    for rig in ('umc', 'women'):
        C.reset()
        objs = build(rig)
        path = os.path.join(tmp, f'games-{rig}.glb')
        C.export_glb(path, objs, True)
        C.quantize_weights(path)
        shutil.copyfile(path, os.path.join(OUT, f'games-{rig}.glb'))
        print(f'games-{rig}.glb {os.path.getsize(path) // 1024} KB')


main()
