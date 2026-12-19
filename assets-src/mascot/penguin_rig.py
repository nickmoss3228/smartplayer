"""Skeleton, face rig, animation clips and glTF export for the malako penguin.

Imported by build_penguin.py, which sets `M` to itself before calling in, so the
helpers (materials, ellipsoid, render, ...) are shared without a circular import.

Coordinates are Blender's: the penguin faces -Y, up is +Z, +X is its LEFT side.
glTF export turns that into +Y up, facing +Z (towards a default three.js camera).

Bone names avoid dots: three.js strips them from node names when binding clips.
Two families of clips, so the app can layer them:
  body clips ("idle", "cheer", "dance", "happy", "curious") key only BODY_BONES
  face clips ("face_neutral", ...) key only FACE_BONES
"""

import math
import os
import time

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

M = None  # the build_penguin module, injected by it

LID_OPEN = 100    # degrees the lids are rolled back into the head when fully open
# the everyday eye (and the lid mesh's rest): the upper lid rests over the top of the
# eye, so he has eyelids, not bare eyeballs. Wide eyes roll it back past this. There is
# no lower lid (the user asked for upper lids only).
LID_REST_UP = -92   # v2: the eyes rest wide open, the lid rolled back out of sight (v1: -50)
BLINK_UP = 92                 # shut: the half-shell turned down over the whole front of the eye
# v3: the lids rest part-way down over the top of each eye in every face, as on the 2D penguin;
# only the surprised face rolls them right back (LID_REST_UP) for wide eyes
LID_HOODED = -74
SIDES = (("L", 1), ("R", -1))

BODY_BONES = ["root", "hips", "chest", "head", "tail",
              "flipper_L", "flipper_R", "hand_L", "hand_R",
              "leg_L", "leg_R", "foot_L", "foot_R", "toe_L", "toe_R"]
HAND_AT = 0.62   # where along the flipper the wrist is (the hand bone carries the rest)
# the beak is the mouth: "nose" carries the upper half, "mouth" the lower one (the jaw,
# hinged at the face), and the lip* bones bend each half's corners for smiles and frowns
LIP_BONES = ["lipUp_L", "lipUp_R", "lipLow_L", "lipLow_R"]
FACE_BONES = ["eye_L", "eye_R", "pupil_L", "pupil_R", "lidUp_L", "lidUp_R",
              "brow_L", "brow_R", "nose", "mouth", "tongue"] + LIP_BONES

SMILE_LIFT = 0.04   # how far a full smile lifts the corners of the beak (a frown drops them)
SIT_LEG = (0, -0.28, 0.02)   # sitting: the legs slide this far forward, out from under the belly


def sit_leg(k):
    """Part of the way to the sitting legs' slide (sitDown / standUp in between)."""
    return tuple(c * k for c in SIT_LEG)


# ----------------------------------------------------------------------------
# Face parts that only show in expressions: eyelids, mouth, tongue
# ----------------------------------------------------------------------------
def shell_object(name, bm, mat, coll):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def lid(name, radii, upper, mat, coll, center):
    """Half an eye-sized shell, closed by a flat disc, rolled back into the head (open)."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=36, v_segments=18, radius=1.0)
    kill = [v for v in bm.verts if (v.co.z < -1e-5 if upper else v.co.z > 1e-5)]
    bmesh.ops.delete(bm, geom=kill, context="VERTS")
    rim = [e for e in bm.edges if e.is_boundary]
    filled = bmesh.ops.holes_fill(bm, edges=rim, sides=0)["faces"]
    for f in bm.faces:
        f.smooth = f not in filled
    # built in the resting pose, so the lids show in Blender with no clip playing too
    roll = Matrix.Rotation(math.radians(LID_REST_UP if upper else -LID_REST_UP), 3, "X")
    for v in bm.verts:
        v.co = roll @ Vector((v.co.x * radii[0], v.co.y * radii[1], v.co.z * radii[2]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    # recalc can still leave the half-shell inside out; Blender draws both sides and
    # hides that, but three.js culls back faces and the lid vanishes. Face it outwards.
    mid = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
    if sum((f.calc_center_median() - mid).dot(f.normal) for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        bm.normal_update()
    ob = shell_object(name, bm, mat, coll)
    ob.location = center
    return ob


def add_face_parts(coll, info, mats):
    er = M.EYE_R
    # round in Y-Z (the axis it rolls around is X), a hair bigger than the eye
    r_yz = max(er[1], er[2]) * 1.06
    lid_r = (er[0] * 1.07, r_yz, r_yz)
    for tag, _side in SIDES:
        c = info["eye"][tag]
        lid(f"LidUp_{tag}", lid_r, True, mats["blue"], coll, c)


# ----------------------------------------------------------------------------
# Skeleton
# ----------------------------------------------------------------------------
def bone_layout(info):
    """name -> (head, tail, parent)."""
    v = Vector
    fwd = v((0, -1, 0))
    beak_fwd = info["beak_rot"] @ fwd
    b = {
        "root": (v((0, 0, 0)), v((0, 0, 0.3)), None),
        "hips": (v((0, 0, 0.5)), v((0, 0, 1.0)), "root"),
        "chest": (v((0, 0, 1.0)), v((0, -0.05, 1.38)), "hips"),
        "head": (v((0, -0.06, 1.38)), v((0, -0.14, 2.2)), "chest"),
        "tail": (info["tail"], info["tail"] + v((0, 0.12, 0)), "hips"),
        # both beak halves turn about the hinge at the back of the seam
        "nose": (info["hinge"], info["hinge"] + beak_fwd * 0.12, "head"),
        "mouth": (info["hinge"], info["hinge"] + beak_fwd * 0.1, "head"),
        "tongue": (info["tongue_rest"], info["tongue_rest"] + beak_fwd * 0.08, "mouth"),
    }
    for tag, _side in SIDES:
        c = info["beak_corner"][tag]
        b[f"lipUp_{tag}"] = (c, c + beak_fwd * 0.05, "nose")
        b[f"lipLow_{tag}"] = (c, c + beak_fwd * 0.05, "mouth")
    for tag, side in SIDES:
        c, pc = info["eye"][tag], info["pupil"][tag]
        # the whole eye (white, gaze and pupil, lid, brow) rides its own bone, which no clip keys:
        # the app is free to make the eyes pop up, wobble and lag on their own (MascotScene)
        b[f"eyeball_{tag}"] = (c, c + v((0, 0, 0.12)), "head")
        b[f"eye_{tag}"] = (c, c + fwd * 0.15, f"eyeball_{tag}")
        b[f"pupil_{tag}"] = (pc, pc + fwd * 0.08, f"eye_{tag}")
        b[f"lidUp_{tag}"] = (c, c + v((0, -0.1, 0.06)), f"eyeball_{tag}")
        bc, bn = info["brow"][tag]
        b[f"brow_{tag}"] = (bc, bc + bn * 0.08, f"eyeball_{tag}")
        piv = info["flipper"][tag]
        tip = piv + v((side * 0.06, -0.03, -0.34))
        wrist = piv + (tip - piv) * HAND_AT
        b[f"flipper_{tag}"] = (piv, wrist, "chest")
        # the hand: the flipper's last third, which bends at the wrist (greetings, gestures)
        b[f"hand_{tag}"] = (wrist, tip, f"flipper_{tag}")
        hip = v((side * 0.24, -0.05, 0.42))
        ax, ay = M.FOOT_ANKLE
        ankle = v((side * ax, ay, 0.08))
        b[f"leg_{tag}"] = (hip, ankle, "root")   # legs hang off the root: body squash leaves them be
        # the foot: ankle to the ball, along the turned-out foot; the toe bone carries the front,
        # so the foot rolls off it when walking, points when diving and curls or wiggles when sitting
        dx, dy = M.foot_dir(side)
        ball = v((side * ax + dx * M.FOOT_BALL, ay + dy * M.FOOT_BALL, 0.06))
        toe = v((side * ax + dx * M.FOOT_AHEAD, ay + dy * M.FOOT_AHEAD, 0.05))
        b[f"foot_{tag}"] = (ankle, ball, f"leg_{tag}")
        b[f"toe_{tag}"] = (ball, toe, f"foot_{tag}")
    return b


PART_BONES = {
    "Eye_L": "eyeball_L", "Eye_R": "eyeball_R", "Pupil_L": "pupil_L", "Pupil_R": "pupil_R",
    "Glint_L": "pupil_L", "Glint_R": "pupil_R",
    "LidUp_L": "lidUp_L", "LidUp_R": "lidUp_R",
    "Brow_L": "brow_L", "Brow_R": "brow_R",
    "Mouth": "head", "Tongue": "tongue", "Tail": "tail",     # Mouth: the throat, fixed in the face
    "Hair_C": "head", "Hair_L": "head", "Hair_R": "head", "Ear_L": "head", "Ear_R": "head",
    "Cheek_L": "head", "Cheek_R": "head",
    "Nostril_L": "nose", "Nostril_R": "nose",
}
# the beak halves are skinned: (object, main bone, corner bone prefix)
BEAK_HALVES = (("Nose", "nose", "lipUp"), ("BeakLow", "mouth", "lipLow"))


def rig(coll, info, mats):
    add_face_parts(coll, info, mats)
    arm_data = bpy.data.armatures.new("PenguinRig")
    arm = bpy.data.objects.new("Penguin", arm_data)
    coll.objects.link(arm)
    vl = bpy.context.view_layer
    vl.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    layout = bone_layout(info)
    for name, (head, tail, _p) in layout.items():
        eb = arm_data.edit_bones.new(name)
        eb.head, eb.tail = head, tail
        eb.use_deform = (name in ("hips", "chest", "head", "nose", "mouth")
                         or name.startswith(("foot_", "toe_", "lip", "flipper_", "hand_")))
    for name, (_h, _t, parent) in layout.items():
        if parent:
            arm_data.edit_bones[name].parent = arm_data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    arm_data.display_type = "STICK"
    arm.show_in_front = True

    # rigid parts ride their bones
    vl.update()
    for ob_name, bone in PART_BONES.items():
        ob = bpy.data.objects.get(ob_name)
        if ob is None:   # a part this design leaves out (v2 has no hair)
            continue
        mw = ob.matrix_world.copy()
        ob.parent = arm
        ob.parent_type = "BONE"
        ob.parent_bone = bone
        vl.update()
        ob.matrix_world = mw

    # props ride their bones too: headphones the head, the phone the right flipper
    for ob_name in info.get("props", []):
        ob = bpy.data.objects[ob_name]
        mw = ob.matrix_world.copy()
        ob.parent = arm
        ob.parent_type = "BONE"
        ob.parent_bone = "head" if ob_name.startswith("prop_headphones") else "flipper_R"
        vl.update()
        ob.matrix_world = mw

    # the wardrobe rides its bones: hats the head, outfits the chest, each shoe its foot
    for ob_name in info.get("wear", []):
        ob = bpy.data.objects[ob_name]
        mw = ob.matrix_world.copy()
        ob.parent = arm
        ob.parent_type = "BONE"
        ob.parent_bone = M.penguin_wardrobe.bone_for(ob_name)
        vl.update()
        ob.matrix_world = mw

    # the body is skinned: hips -> chest -> head, blended by height
    body = bpy.data.objects["Body"]
    groups = {n: body.vertex_groups.new(name=n) for n in ("hips", "chest", "head")}
    for vert in body.data.vertices:
        z = vert.co.z
        # the head owns everything from just under the mouth up, so the mouth never slides
        w_head = M.smoothstep(1.28, 1.50, z)
        w_chest = M.smoothstep(0.75, 1.1, z) * (1 - w_head)
        w_hips = 1.0 - w_head - w_chest
        for name, w in (("hips", w_hips), ("chest", w_chest), ("head", w_head)):
            if w > 1e-4:
                groups[name].add([vert.index], w, "REPLACE")
    mod = body.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    body.modifiers.move(len(body.modifiers) - 1, 0)   # deform first, then subdivide
    body.parent = arm

    # the feet are skinned too: heel on the foot bone, front on the toe bone, blended across the ball
    for tag, _side in SIDES:
        foot = bpy.data.objects[f"Foot_{tag}"]
        mw = foot.matrix_world.copy()
        g_foot = foot.vertex_groups.new(name=f"foot_{tag}")
        g_toe = foot.vertex_groups.new(name=f"toe_{tag}")
        dx, dy = M.foot_dir(_side)
        ax, ay = _side * M.FOOT_ANKLE[0], M.FOOT_ANKLE[1]
        for vert in foot.data.vertices:
            p = mw @ vert.co
            along = (p.x - ax) * dx + (p.y - ay) * dy   # how far ahead of the ankle, along the foot
            w_toe = M.smoothstep(M.FOOT_BALL - 0.08, M.FOOT_BALL + 0.08, along)   # across the ball
            if w_toe < 1:
                g_foot.add([vert.index], 1 - w_toe, "REPLACE")
            if w_toe > 0:
                g_toe.add([vert.index], w_toe, "REPLACE")
        mod = foot.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        foot.modifiers.move(len(foot.modifiers) - 1, 0)
        foot.parent = arm
        foot.matrix_world = mw

    # the flippers are skinned: the arm part on the flipper bone, the tip on the hand bone,
    # blended across the wrist, so a hand bone bends the tip of the flipper
    for tag, _side in SIDES:
        fl_ob = bpy.data.objects[f"Flipper_{tag}"]
        mw = fl_ob.matrix_world.copy()
        a = arm.matrix_world @ arm.data.bones[f"flipper_{tag}"].head_local
        d = arm.matrix_world @ arm.data.bones[f"hand_{tag}"].tail_local - a
        g_arm = fl_ob.vertex_groups.new(name=f"flipper_{tag}")
        g_hand = fl_ob.vertex_groups.new(name=f"hand_{tag}")
        for vert in fl_ob.data.vertices:
            t = ((mw @ vert.co) - a).dot(d) / d.length_squared
            w = M.smoothstep(HAND_AT - 0.14, HAND_AT + 0.12, t)
            if w < 1:
                g_arm.add([vert.index], 1 - w, "REPLACE")
            if w > 0:
                g_hand.add([vert.index], w, "REPLACE")
        mod = fl_ob.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        fl_ob.modifiers.move(len(fl_ob.modifiers) - 1, 0)
        fl_ob.parent = arm
        fl_ob.matrix_world = mw

    # the beak halves: each on its own bone, the sides near the face on the corner bones,
    # so lifting the corners curves the seam into a smile
    rx = M.NOSE_R[0]
    for ob_name, main, lip in BEAK_HALVES:
        half = bpy.data.objects[ob_name]
        mw = half.matrix_world.copy()
        g_main = half.vertex_groups.new(name=main)
        g_side = {tag: half.vertex_groups.new(name=f"{lip}_{tag}") for tag, _s in SIDES}
        for vert in half.data.vertices:
            x, y = vert.co.x, vert.co.y        # the beak's own frame: -Y towards the tip
            w = M.smoothstep(0.3, 0.9, abs(x) / rx) * M.smoothstep(-0.14, 0.02, y)
            if w < 1:
                g_main.add([vert.index], 1 - w, "REPLACE")
            if w > 0:
                g_side["L" if x > 0 else "R"].add([vert.index], w, "REPLACE")
        mod = half.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        half.modifiers.move(len(half.modifiers) - 1, 0)
        half.parent = arm
        half.matrix_world = mw

    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return arm


# ----------------------------------------------------------------------------
# Posing: rotations and moves are written in the armature's own axes
#   rotation X+: tip forward (nod down)     Y+: lean towards +X (its left)
#   rotation Z+: turn towards +X            location: armature axes
# ----------------------------------------------------------------------------
class Poser:
    def __init__(self, arm):
        self.arm = arm
        self.rest = {b.name: b.matrix_local.to_3x3().normalized() for b in arm.data.bones}

    def reset(self, bones):
        for name in bones:
            pb = self.arm.pose.bones[name]
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.location = (0, 0, 0)
            pb.scale = (1, 1, 1)

    def set(self, name, rot=None, loc=None, scl=None):
        pb = self.arm.pose.bones[name]
        r = self.rest[name]
        ri = r.inverted()
        if rot is not None:
            qw = Euler([math.radians(a) for a in rot], "XYZ").to_matrix()
            pb.rotation_quaternion = (ri @ qw @ r).to_quaternion()
        if loc is not None:
            pb.location = ri @ Vector(loc)
        if scl is not None:
            if isinstance(scl, (int, float)):
                scl = (scl, scl, scl)
            local = []
            for i in range(3):
                col = r.col[i]
                axis = max(range(3), key=lambda k: abs(col[k]))
                local.append(scl[axis])
            pb.scale = local

    def key(self, bones, frame):
        for name in bones:
            pb = self.arm.pose.bones[name]
            pb.keyframe_insert("rotation_quaternion", frame=frame)
            pb.keyframe_insert("location", frame=frame)
            pb.keyframe_insert("scale", frame=frame)


# the drink clip's flipper: raised to the beak (the shoulder slides up the side to get
# there; the flipper is short), and held at the chest after
DRINK_ROT, DRINK_LIFT = (40, 120), (0.16, -0.2, 0.3)
HOLD_ROT = (-70, 30, 30)               # armature-axis euler, searched so the glass stands upright
GLASS_TILT = 50                        # degrees the glass leans back towards him while he drinks
# drink v2: HOLD_ROT put the glass inside the v2 penguin's rounder belly, so it was only ever
# seen at his beak. These hold it out in front of him, upright and clear of the belly (a
# numeric search, Dec 18 2026): OUT at his chest, ADMIRE a little higher, nearer his eyes.
HOLD_OUT = {"rot": (-75, 30, -30), "loc": (0.12, -0.18, 0.2)}
HOLD_ADMIRE = {"rot": (-75, 30, -15), "loc": (0.16, -0.2, 0.3)}


def DRINK_FLIPPER(tilt):
    return {"rot": flap(-1, DRINK_ROT[0], DRINK_ROT[1] + tilt), "loc": DRINK_LIFT}


def orient_glass(poser, drinking):
    """Place the glass prop by where it must be while he drinks: its rim just under the
    beak, leaning back towards him. The glass rides flipper_R rigidly; we set its world
    matrix with the arm posed, Blender keeps it relative to the posed bone, and every
    other pose (the hold at the chest, the reach) follows from that."""
    arm = poser.arm
    glass = [ob for ob in arm.children if ob.name.startswith("prop_glass")]
    if not glass:
        return
    vl = bpy.context.view_layer
    arm.animation_data.action = None
    poser.reset(BODY_BONES)
    for bone, kw in drinking.items():
        poser.set(bone, **kw)
    vl.update()
    nose = bpy.data.objects["Nose"].evaluated_get(bpy.context.evaluated_depsgraph_get())
    pts = [nose.matrix_world @ v.co for v in nose.data.vertices]
    tip = min(pts, key=lambda p: p.y)
    root = max(pts, key=lambda p: p.y)
    rim = root + (tip - root) * 0.45 + Vector((0, 0, -0.06))
    t = math.radians(GLASS_TILT)
    up = Vector((0, math.sin(t), math.cos(t)))
    rot = Vector((0, 0, 1)).rotation_difference(up).to_matrix().to_4x4()
    base = rim - up * M.GLASS_H
    for ob in glass:
        ob.matrix_world = Matrix.Translation(base) @ rot
    vl.update()
    poser.reset(BODY_BONES)
    vl.update()


def flap(side, deg, fwd=0.0):
    """Flipper rotation: raise it outwards by deg (both sides alike), swing forward by fwd."""
    return (-fwd, -side * deg, 0)


def action_fcurves(act):
    """Every F-curve of an action (Blender 4.4+ keeps them in layers, strips and channel bags)."""
    if getattr(act, "layers", None):
        return [fc for layer in act.layers for strip in layer.strips
                for bag in strip.channelbags for fc in bag.fcurves]
    return list(act.fcurves)


def clip(poser, name, bones, frames, loop=False):
    """frames: [(frame, {bone: {rot, loc, scl}}), ...]; unnamed bones sit at rest.
    loop: the last key repeats the first; the curves are made cyclic, so the
    tangents run on through the seam instead of flattening out (a hitch every lap)."""
    arm = poser.arm
    arm.animation_data_create()
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    for frame, pose in frames:
        poser.reset(bones)
        for bone, kw in pose.items():
            poser.set(bone, **kw)
        poser.key(bones, frame)
    poser.reset(bones)
    if loop:
        for fc in action_fcurves(act):
            fc.modifiers.new("CYCLES")
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"
                kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"
            fc.update()
    return act


def lids(up=LID_HOODED, tilt=0.0):
    """Upper-lid angles, absolute: -100 fully open, ~0 half shut, BLINK_UP shut.
    tilt drops the inner corners (mischief)."""
    return {f"lidUp_{tag}": {"rot": (up - LID_REST_UP, -side * tilt, 0)} for tag, side in SIDES}


def brows(info, spec):
    """spec: (lift, tilt) for both, or {"L": (lift, tilt), "R": ...}. lift slides the brow
    up the forehead (scene units, negative frowns down); tilt raises the inner end (degrees,
    negative lowers it: cross)."""
    out = {}
    for tag, side in SIDES:
        lift, tilt = spec.get(tag, (0.0, 0.0)) if isinstance(spec, dict) else spec
        _c, n = info["brow"][tag]
        up = info["brow_up"][tag]
        # turn about the brow's own normal, so it tilts in the face's plane
        rot = Matrix.Rotation(math.radians(-side * tilt), 3, n).to_euler("XYZ")
        out[f"brow_{tag}"] = {"loc": tuple(up * lift), "rot": tuple(math.degrees(a) for a in rot)}
    return out


def beak(jaw=0.0, lift=0.0, smile=0.0, wide=1.0):
    """The beak as a mouth. jaw: degrees the lower half drops open; lift: degrees the
    upper half tips up with it (a wide, excited beak); smile: 1 lifts the corners into
    a smile, -1 drops them into a frown; a dict {"L": .., "R": ..} smirks; wide: how
    much both halves spread sideways (a big grin)."""
    p = {}
    if jaw or wide != 1.0:
        p["mouth"] = {"rot": (jaw, 0, 0), "scl": (wide, 1, 1)}
    if lift or wide != 1.0:
        p["nose"] = {"rot": (-lift, 0, 0), "scl": (wide, 1, 1)}
    for tag, _side in SIDES:
        s = smile.get(tag, 0.0) if isinstance(smile, dict) else smile
        if s:
            for half in ("lipUp", "lipLow"):
                p[f"{half}_{tag}"] = {"loc": (0, 0, s * SMILE_LIFT)}
    return p


def face(info, jaw=0.0, lift=0.0, smile=0.0, wide=1.0, up=LID_HOODED, tilt=0.0,
         gaze=None, pupil=1.0, tongue=None, brow=(0.0, 0.0)):
    p = lids(up, tilt)
    p.update(brows(info, brow))
    p.update(beak(jaw, lift, smile, wide))
    for tag, _side in SIDES:
        g = (gaze or {}).get(tag)
        if g:
            p[f"eye_{tag}"] = {"rot": g}
        if pupil != 1.0:
            p[f"pupil_{tag}"] = {"scl": pupil}
    if tongue:
        p["tongue"] = tongue
    return p


def make_actions(arm, info):
    scene = bpy.context.scene
    scene.render.fps = 30
    poser = Poser(arm)
    t = time.time()

    # ---------------- face clips (short holds; the app loops them) ----------
    hold = lambda pose: [(0, pose), (10, pose)]  # noqa: E731
    clip(poser, "face_neutral", FACE_BONES, hold(face(info)))
    # excited: beak wide open in a grin, the upper half tipping up with it
    clip(poser, "face_excited", FACE_BONES, hold(face(
        info, jaw=32, lift=6, smile=0.7, wide=1.15, up=LID_HOODED - 8, pupil=1.05, brow=(0.04, 4))))
    # crazy: wide eyes looking two ways, one brow shot up and the other screwed down,
    # a lopsided open beak and the tongue waggling left and right inside it. 0.8 s loop.
    def crazy(ph):
        s = math.sin(ph)
        return face(info, jaw=26, smile={"L": 0.8, "R": -0.3}, up=LID_HOODED - 6,
                    gaze={"L": (-16, 0, 14), "R": (14, 0, 12)},
                    tongue={"loc": (0.022 * s, -0.025, 0.004), "rot": (-6, 0, 26 * s)},
                    brow={"L": (0.05, 6), "R": (-0.005, -12)})
    clip(poser, "face_crazy", FACE_BONES, [(f, crazy(2 * math.pi * f / 24)) for f in range(0, 25, 3)], loop=True)
    # surprised: the beak drops open, corners a little down
    clip(poser, "face_surprised", FACE_BONES, hold(face(
        info, jaw=28, lift=4, smile=-0.25, up=-115, pupil=0.72, brow=(0.06, 6))))
    # mischievous: heavy lids, a sidelong look, one brow down and in, the other cocked, a smirk
    clip(poser, "face_mischievous", FACE_BONES, hold(face(
        info, smile={"L": 0.95, "R": 0.1}, up=-20, tilt=14, gaze={"L": (0, 0, 20), "R": (0, 0, 20)},
        brow={"L": (-0.012, -16), "R": (0.035, 4)})))
    # happy: a soft squint of the upper lids (no lower lids now), rosy cheeks doing the rest,
    # a big smile with the beak a little open
    clip(poser, "face_happy", FACE_BONES, hold(face(
        info, jaw=14, smile=1.0, wide=1.3, up=-28, tilt=-8, gaze={"L": (-14, 0, 0), "R": (-14, 0, 0)},
        brow=(0.028, 0))))
    # smiling: a warm, closed-beak smile that keeps breathing: the corners and the beak's
    # width swell and settle, the upper lids settle into a soft squint, the brows lift a
    # touch, and on the swell the beak parts a little. 2 s loop.
    def warm(ph):
        k = 0.5 - 0.5 * math.cos(ph)      # 0 -> 1 -> 0
        return face(info, jaw=5 * k, smile=0.75 + 0.25 * k, wide=1.08 + 0.12 * k,
                    up=LID_HOODED + 6 + 8 * k, brow=(0.014 + 0.01 * k, 3))
    clip(poser, "face_smiling", FACE_BONES, [(f, warm(2 * math.pi * f / 60)) for f in range(0, 61, 6)], loop=True)
    # sad: heavy lids with the inner corners raised, big pupils looking down, the beak shut
    # with its corners turned down, the brows' inner ends lifted
    clip(poser, "face_sad", FACE_BONES, hold(face(
        info, smile=-0.9, up=-22, tilt=-18, pupil=1.18,
        gaze={"L": (16, 0, 4), "R": (16, 0, -4)}, brow=(0.008, 20))))
    # talking: the beak opens and shuts in uneven syllables, a friendly half smile and a
    # little lift of the brows on the stressed beats. 0.8 s loop.
    syllables = [(0, 0), (3, 20), (6, 5), (9, 24), (12, 2), (14, 14), (17, 3), (20, 22), (24, 0)]
    clip(poser, "face_talking", FACE_BONES, [
        (f, face(info, jaw=j, lift=j * 0.12, smile=0.3, brow=(0.012 if j > 18 else 0.0, 2)))
        for f, j in syllables], loop=True)
    # pleading: puppy eyes for the hub card, when he wants you to come in. Eyes wide open
    # and looking up at us, huge pupils, the brows' inner ends high, a small wobbly frown
    # that trembles. 1.2 s loop.
    def puppy(ph):
        w = math.sin(ph)
        return face(info, smile=-0.35 + 0.08 * w, up=LID_HOODED - 10, pupil=1.42,
                    gaze={"L": (-14, 0, 3), "R": (-14, 0, -3)}, brow=(0.03 + 0.004 * w, 24))
    clip(poser, "face_pleading", FACE_BONES, [(f, puppy(2 * math.pi * f / 36)) for f in range(0, 37, 6)], loop=True)
    # crying: eyes squeezed shut, brows up and in, the beak open in a wail that catches
    # on each sob (the jaw drops and snaps up). 1.2 s loop.
    sobs = [(0, 14), (5, 34), (9, 16), (14, 36), (18, 12), (26, 30), (32, 18), (36, 14)]
    clip(poser, "face_crying", FACE_BONES, [
        (f, face(info, jaw=j, lift=j * 0.15, smile=-1.0, wide=1.15, up=-8, tilt=-24, brow=(0.014, 28)))
        for f, j in sobs], loop=True)
    # blink: only the upper lids come down (the lower ones stay put); the app closes the
    # lids over any open-eyed face
    blink_bones = [b for b in FACE_BONES if b.startswith("lid")]
    clip(poser, "blink", blink_bones, [
        (0, lids()), (2, lids(up=BLINK_UP)), (4, lids(up=BLINK_UP)), (7, lids())])

    # ---------------- body clips ---------------------------------------------
    B = BODY_BONES

    def fl(deg_l, deg_r=None, fwd=0.0):
        deg_r = deg_l if deg_r is None else deg_r
        return {"flipper_L": {"rot": flap(1, deg_l, fwd)}, "flipper_R": {"rot": flap(-1, deg_r, fwd)}}

    def merge(*parts):
        out = {}
        for p in parts:
            out.update(p)
        return out

    # idle: breathing and a little sway, 2.4 s loop
    clip(poser, "idle", B, [
        (0, {}),
        (18, merge({"hips": {"scl": (1.01, 1.01, 1.025)}, "chest": {"rot": (2, 0, 0)},
                    "head": {"rot": (-2, 3, 2)}}, fl(5))),
        (36, merge({"head": {"rot": (0, 0, 0)}}, fl(1))),
        (54, merge({"hips": {"scl": (1.01, 1.01, 1.025)}, "chest": {"rot": (2, 0, 0)},
                    "head": {"rot": (-2, -3, -2)}}, fl(5))),
        (72, {}),
    ], loop=True)

    # cheer: crouch, jump with flippers up and a kick, land, settle (one shot)
    clip(poser, "cheer", B, [
        (0, {}),
        (6, merge({"hips": {"loc": (0, 0, -0.06), "scl": (1.06, 1.06, 0.9)},
                   "chest": {"rot": (8, 0, 0)}, "head": {"rot": (6, 0, 0)}}, fl(12))),
        (12, merge({"root": {"loc": (0, 0, 0.34)}, "hips": {"scl": (0.95, 0.95, 1.08)},
                    "chest": {"rot": (-6, 0, 0)}, "head": {"rot": (-14, 0, 0)},
                    "leg_L": {"rot": (-38, 0, 0)}, "foot_L": {"rot": (-15, 0, 0)},
                    "leg_R": {"rot": (10, 0, 0)}}, fl(115, 115, 10))),
        (18, merge({"root": {"loc": (0, 0, 0.42)}, "hips": {"scl": (0.97, 0.97, 1.05)},
                    "head": {"rot": (-16, 0, 5)}, "leg_L": {"rot": (-58, 0, 0)},
                    "foot_L": {"rot": (-20, 0, 0)}, "leg_R": {"rot": (12, 0, 0)}}, fl(140, 140, 10))),
        (26, merge({"hips": {"loc": (0, 0, -0.05), "scl": (1.07, 1.07, 0.9)},
                    "chest": {"rot": (6, 0, 0)}}, fl(55))),
        (32, merge({"hips": {"scl": (0.98, 0.98, 1.03)}}, fl(25))),
        (40, {}),
    ])

    # dance: side-to-side waddle, flippers flapping, 1.6 s loop
    def waddle(s):
        lift, plant = ("R", "L") if s > 0 else ("L", "R")
        return merge({"root": {"rot": (0, 0, -10 * s), "loc": (0.06 * s, 0, 0.02)},
                      "hips": {"rot": (0, 8 * s, 0)}, "head": {"rot": (0, -10 * s, 4 * s)},
                      f"leg_{lift}": {"rot": (-24, 0, 0)}, f"foot_{lift}": {"rot": (-12, 0, 0)},
                      f"leg_{plant}": {"rot": (4, 0, 0)}},
                     fl(50 if s > 0 else 12, 12 if s > 0 else 50))
    bounce = merge({"root": {"loc": (0, 0, 0.07)}, "hips": {"scl": (0.98, 0.98, 1.04)}}, fl(30))
    clip(poser, "dance", B, [(0, waddle(1)), (12, bounce), (24, waddle(-1)), (36, bounce), (48, waddle(1))], loop=True)

    # happy: little hops with flapping flippers, 0.8 s loop
    clip(poser, "happy", B, [
        (0, merge({"hips": {"scl": (1.05, 1.05, 0.92)}}, fl(40))),
        (6, merge({"root": {"loc": (0, 0, 0.16)}, "hips": {"scl": (0.97, 0.97, 1.05)},
                   "head": {"rot": (-6, 0, 0)}}, fl(78))),
        (12, merge({"root": {"loc": (0, 0, 0.2)}, "head": {"rot": (-7, 0, 0)}}, fl(88))),
        (18, merge({"root": {"loc": (0, 0, 0.08)}}, fl(60))),
        (24, merge({"hips": {"scl": (1.05, 1.05, 0.92)}}, fl(40))),
    ], loop=True)

    # curious: lean in, tilt the head, flippers back; ends on a pose to hold
    lean = lambda tilt, nod: merge({  # noqa: E731
        "hips": {"rot": (4, 0, 0)}, "chest": {"rot": (14, 0, 0)}, "head": {"rot": (nod, 0, tilt)},
        "flipper_L": {"rot": (24, 6, 0)}, "flipper_R": {"rot": (24, -6, 0)}})
    clip(poser, "curious", B, [(0, {}), (14, lean(12, 16)), (24, lean(16, 18)), (36, lean(10, 16)), (48, lean(14, 17))])

    # ---- the landing's dive. The app moves and turns the whole penguin (it swims
    # facing the camera, turned head-down or head-up in the picture); these clips
    # only move its limbs. No root travel, so they never fight the app's path.
    pointed = {"foot_L": {"rot": (55, 0, 0)}, "foot_R": {"rot": (55, 0, 0)},
               "toe_L": {"rot": (28, 0, 0)}, "toe_R": {"rot": (28, 0, 0)}}  # toes down, streamlined

    # swim: one smooth stroke, 1.2 s loop, built from sines so every part flows
    # into the next: the flippers beat out and back with a forward twist on the
    # recovery, the chest and head counter-sway a beat behind, the legs flutter.
    def swim_pose(ph):
        s, c = math.sin(ph), math.cos(ph)
        beat = 75 + 35 * s
        twist = 14 * c
        sway = 3.5 * math.sin(ph - 0.8)
        kick = 9 * math.sin(ph + 1.6)
        return merge({"hips": {"scl": (0.97 - 0.01 * s, 0.97, 1.04 + 0.015 * s)},
                      "chest": {"rot": (2 * c, sway, 0)}, "head": {"rot": (-6 - 2 * c, -sway * 0.8, 0)},
                      "leg_L": {"rot": (kick, 0, 0)}, "leg_R": {"rot": (-kick, 0, 0)},
                      "foot_L": {"rot": (55 + kick * 0.6, 0, 0)}, "foot_R": {"rot": (55 - kick * 0.6, 0, 0)},
                      "toe_L": {"rot": (24 + 14 * math.sin(ph + 0.6), 0, 0)},
                      "toe_R": {"rot": (24 - 14 * math.sin(ph + 0.6), 0, 0)},
                      "tail": {"rot": (0, 0, 6 * math.sin(ph + 2.4))}}, fl(beat, beat, twist))
    clip(poser, "swim", B, [(f, swim_pose(2 * math.pi * f / 36)) for f in range(0, 37, 3)], loop=True)

    # dive: crouch, spring with the flippers swinging overhead, hold the streamlined
    # pose (one shot, holds its last pose; the app then cross-fades into "swim")
    streamline = merge({"hips": {"scl": (0.93, 0.93, 1.1)}, "head": {"rot": (-6, 0, 0)},
                        "leg_L": {"rot": (4, 0, 0)}, "leg_R": {"rot": (4, 0, 0)}}, pointed, fl(148, 148, 8))
    clip(poser, "dive", B, [
        (0, {}),
        (7, merge({"hips": {"loc": (0, 0, -0.08), "scl": (1.08, 1.08, 0.88)}, "chest": {"rot": (12, 0, 0)},
                   "head": {"rot": (10, 0, 0)}}, fl(22, 22, -28))),
        (12, merge({"hips": {"scl": (0.92, 0.92, 1.12)}, "chest": {"rot": (-8, 0, 0)},
                    "head": {"rot": (-14, 0, 0)}}, pointed, fl(140, 140, -4))),
        (18, streamline),
        (30, streamline),
    ])

    # wave: hello with the left flipper, a lean towards it (one shot, back to idle)
    # the hand bends at the wrist against the swing, so the wave flicks like a real hello
    def hello(deg, hand):
        return merge({"chest": {"rot": (0, 6, 0)}, "head": {"rot": (-4, 0, 8)},
                      "hand_L": {"rot": (0, -hand, 0)}}, fl(deg, 8, 12))
    clip(poser, "wave", B, [(0, {}), (8, hello(138, -20)), (15, hello(168, 28)), (22, hello(132, -28)),
                            (29, hello(168, 28)), (36, hello(138, -20)), (48, {})])

    # ---- the guide's gestures: the penguin who shows the learner round the app.
    # point: "look, up here". The left flipper raised up and out, held straight, the
    # body leaning a touch towards it and the head turned up to look where it points;
    # two little jabs of emphasis, then the point is held. 1.6 s loop, so it can hold
    # for as long as the card is shown.
    def pointing(jab, look):
        return merge({"hips": {"rot": (0, 0, 4)}, "chest": {"rot": (-3, 7, 3)},
                      "head": {"rot": (-14 - 3 * look, 0, 12 + 3 * look)},
                      "hand_L": {"rot": (0, 6 * jab, 0)}, "tail": {"rot": (0, 0, -6)}},
                     {"flipper_L": {"rot": flap(1, 152 + 10 * jab, 8)},
                      "flipper_R": {"rot": flap(-1, 14, 4)}})
    clip(poser, "point", B, [
        (0, pointing(0, 0)), (6, pointing(1, 0.5)), (10, pointing(0, 1)), (15, pointing(1, 1)),
        (20, pointing(0, 0.6)), (34, pointing(0.15, 0.2)), (48, pointing(0, 0)),
    ], loop=True)

    # present: "ta-da, here it is". A little crouch, then both flippers sweep open and
    # out towards the camera as he rises onto his toes with his head up, a held beat,
    # and back down. One shot, 1.4 s.
    def opened(k, up):
        return merge({"root": {"loc": (0, 0, 0.06 * up)},
                      "hips": {"scl": (1 + 0.04 * (1 - up) - 0.02 * up, 1 + 0.04 * (1 - up) - 0.02 * up,
                                       1 - 0.06 * (1 - up) + 0.04 * up)},
                      "chest": {"rot": (-5 * up, 0, 0)}, "head": {"rot": (-10 * up, 0, 4 * up)},
                      "foot_L": {"rot": (10 * up, 0, 0)}, "foot_R": {"rot": (10 * up, 0, 0)},
                      "hand_L": {"rot": (0, -16 * k, 0)}, "hand_R": {"rot": (0, -16 * k, 0)}},
                     fl(12 + 108 * k, 12 + 108 * k, 22 * k))
    clip(poser, "present", B, [
        (0, {}), (6, opened(0.1, 0)), (13, opened(1.05, 1)), (18, opened(1, 0.9)),
        (30, opened(0.95, 0.8)), (42, {}),
    ])

    # explain: talking with his flipper, the way people make a point. The right flipper
    # comes up in front of his chest and beats the words out, the head nods along and
    # the weight shifts a little. 2 s loop; the app pairs it with the talking face.
    def telling(beat, nod, shift):
        return merge({"hips": {"rot": (0, 0, 2 * shift)}, "chest": {"rot": (2 * nod, -4, -2 * shift)},
                      "head": {"rot": (6 * nod - 2, -6, 4 * shift)},
                      "hand_R": {"rot": (0, -22 * beat, 0)}},
                     {"flipper_R": {"rot": flap(-1, 88 + 26 * beat, 26 + 8 * beat)},
                      "flipper_L": {"rot": flap(1, 10, 6)}})
    clip(poser, "explain", B, [
        (0, telling(0, 0, 0)), (7, telling(1, 1, 0.5)), (14, telling(0.2, 0, 1)), (22, telling(1, 1, 0.4)),
        (30, telling(0, -0.4, -0.5)), (38, telling(0.8, 0.8, -0.8)), (48, telling(0.1, 0, -0.3)), (60, telling(0, 0, 0)),
    ], loop=True)

    # sad: the hungry penguin on the dashboard. Slumped, flippers hanging limp in
    # front, a slow sigh (breathe in, lift, let it all out) and a little shake of the head. 2.4 s loop.
    def slump(chest, head, shake, breath, droop):
        return merge({"hips": {"scl": (1 + 0.01 * breath, 1 + 0.01 * breath, 1 - 0.015 + 0.03 * breath)},
                      "chest": {"rot": (chest, 0, 0)}, "head": {"rot": (head, shake, -shake * 0.5)},
                      "tail": {"rot": (-6, 0, 0)}}, fl(droop, droop, 16))
    clip(poser, "sad", B, [
        (0, slump(14, 18, 0, 0, 5)),
        (20, slump(8, 10, 2, 1, 9)),
        (30, slump(6, 8, 0, 1.2, 10)),
        (44, slump(18, 22, -3, -0.6, 3)),
        (58, slump(15, 19, 3, -0.2, 4)),
        (72, slump(14, 18, 0, 0, 5)),
    ], loop=True)

    # sit: perched on the hero iceberg's sharp tip (or on the floor at home). The
    # body drops onto it (root down until the egg's bottom touches), the legs hang
    # over the front and swing in turn, the toes wiggle, the flippers rest out a
    # little for balance; a slow breath and a look around. 2.4 s loop. Root travel
    # is fine here: the app pins him to his spot.
    def perch(ph):
        c = math.cos(ph)
        swing = 9 * math.sin(ph)
        wiggle = math.sin(2 * ph)
        return merge({"root": {"loc": (0, 0, -0.23)},
                      "hips": {"scl": (1.05 + 0.008 * c, 1.05 + 0.008 * c, 0.93 + 0.012 * c)},
                      "chest": {"rot": (-3 + 1.5 * c, 0, 0)},
                      "head": {"rot": (-3, 7 * math.sin(ph), 2.5 * math.sin(ph))},
                      # legs out in front, nearly level, slid forward from under the belly
                      # so they never sink into it; the soles face forward, toes up
                      "leg_L": {"rot": (-76 + swing, 0, 6), "loc": SIT_LEG},
                      "leg_R": {"rot": (-76 - swing, 0, -6), "loc": SIT_LEG},
                      "foot_L": {"rot": (14 + 0.5 * swing, 0, 0)}, "foot_R": {"rot": (14 - 0.5 * swing, 0, 0)},
                      "toe_L": {"rot": (-12 + 16 * wiggle, 0, 0)}, "toe_R": {"rot": (-12 - 16 * wiggle, 0, 0)},
                      "tail": {"rot": (-20, 0, 0)}}, fl(13 + 2 * c, 13 + 2 * c, 5))
    clip(poser, "sit", B, [(f, perch(2 * math.pi * f / 72)) for f in range(0, 73, 6)], loop=True)
    seated = perch(0)

    # sitDown: from standing, a little crouch, lowers himself, a soft bump on landing,
    # ends on sit's first pose (holds it; the app then loops "sit"). One shot, 1 s.
    clip(poser, "sitDown", B, [
        (0, {}),
        (8, merge({"hips": {"loc": (0, 0, -0.05), "scl": (1.04, 1.04, 0.93)}, "chest": {"rot": (10, 0, 0)},
                   "head": {"rot": (6, 0, 0)}, "leg_L": {"rot": (-8, 0, 0)}, "leg_R": {"rot": (-8, 0, 0)}}, fl(14, 14, 12))),
        (17, merge({"root": {"loc": (0, 0, -0.14)}, "hips": {"scl": (1.03, 1.03, 0.95)}, "chest": {"rot": (4, 0, 0)},
                    "leg_L": {"rot": (-40, 0, 3), "loc": sit_leg(0.4)}, "leg_R": {"rot": (-40, 0, -3), "loc": sit_leg(0.4)},
                    "foot_L": {"rot": (-8, 0, 0)}, "foot_R": {"rot": (-8, 0, 0)}}, fl(24, 24, 4))),
        (23, merge({"root": {"loc": (0, 0, -0.25)}, "hips": {"scl": (1.08, 1.08, 0.89)}, "chest": {"rot": (-4, 0, 0)},
                    "leg_L": {"rot": (-70, 0, 5), "loc": sit_leg(0.85)}, "leg_R": {"rot": (-70, 0, -5), "loc": sit_leg(0.85)},
                    "foot_L": {"rot": (-16, 0, 0)}, "foot_R": {"rot": (-16, 0, 0)},
                    "toe_L": {"rot": (-22, 0, 0)}, "toe_R": {"rot": (-22, 0, 0)}}, fl(18, 18, 5))),
        (30, seated),
    ])

    # standUp: from sit, leans forward, flippers out, pushes up with a little stretch, back to rest. One shot, 1 s.
    clip(poser, "standUp", B, [
        (0, seated),
        (8, merge({"root": {"loc": (0, 0, -0.22)}, "chest": {"rot": (18, 0, 0)}, "head": {"rot": (8, 0, 0)},
                   "leg_L": {"rot": (-45, 0, 3), "loc": sit_leg(0.5)}, "leg_R": {"rot": (-45, 0, -3), "loc": sit_leg(0.5)},
                   "toe_L": {"rot": (-10, 0, 0)}, "toe_R": {"rot": (-10, 0, 0)}}, fl(30, 30, 22))),
        (16, merge({"root": {"loc": (0, 0, -0.08)}, "hips": {"scl": (1.03, 1.03, 0.95)}, "chest": {"rot": (10, 0, 0)},
                    "leg_L": {"rot": (-6, 0, 0)}, "leg_R": {"rot": (-6, 0, 0)},
                    "toe_L": {"rot": (-18, 0, 0)}, "toe_R": {"rot": (-18, 0, 0)}}, fl(36, 36, 10))),
        (23, merge({"root": {"loc": (0, 0, 0.02)}, "hips": {"scl": (0.97, 0.97, 1.05)}, "chest": {"rot": (-4, 0, 0)},
                    "head": {"rot": (-6, 0, 0)}}, fl(20))),
        (30, {}),
    ])

    # listen: the landing's "audio dictionary" card. A flipper cupped by the side of his
    # head (where an ear would be), head tilted into it, the body leaning a little
    # that way; a slow nod to what he hears, the cupped flipper giving a small pulse.
    # 2.4 s loop.
    def hearing(ph):
        nod = math.sin(2 * ph)
        return merge({"hips": {"scl": (1.0, 1.0, 1.0 + 0.01 * math.cos(ph))},
                      "chest": {"rot": (2, -5, 0)},
                      "head": {"rot": (-3 + 4 * nod, -9, -12 - 2 * math.sin(ph))},
                      # his right flipper: the side the app's camera sees
                      # on the (big) headphone cup: the shoulder slides up the side to reach it
                      "flipper_R": {"rot": (40, 120 + 3 * math.sin(2 * ph + 0.6), -15), "loc": (0, 0, 0.24)},
                      "flipper_L": {"rot": flap(1, 9 + 2 * math.cos(ph), 4)},
                      "tail": {"rot": (0, 0, 5 * math.sin(ph))}})
    clip(poser, "listen", B, [(f, hearing(2 * math.pi * f / 72)) for f in range(0, 73, 6)], loop=True)

    # phone: listening on his phone (with the headphones on, in the app). The right
    # flipper (the side the camera sees) swings forward and in, holding the phone
    # in front of his chest; his head bends to look at it and nods to what he
    # hears; the other flipper hangs easy. 2.4 s loop.
    def on_phone(ph):
        nod = math.sin(2 * ph)
        # he looks down at the phone and turns his head a little towards it; the body stays
        # upright (no sideways lean: that bent him in half), only a small forward lean
        return merge({"hips": {"scl": (1.0, 1.0, 1.0 + 0.01 * math.cos(ph))},
                      "chest": {"rot": (4, -2, -5)},
                      "head": {"rot": (11 + 2.5 * nod, -3, -12)},
                      "flipper_R": {"rot": flap(-1, 42 + 2 * math.sin(ph), 72 + 3 * math.sin(ph))},
                      "flipper_L": {"rot": flap(1, 8 + 2 * math.cos(ph), 4)},
                      "tail": {"rot": (0, 0, 4 * math.sin(ph))}})
    clip(poser, "phone", B, [(f, on_phone(2 * math.pi * f / 72)) for f in range(0, 73, 6)], loop=True)

    # reach: for the glass of milk beside him (on the camera's left, his right). He
    # leans towards it, the right flipper stretched out to it, up on his toes a
    # little; a small eager wiggle of the flipper. 1.6 s loop.
    def reaching(ph):
        s1 = math.sin(ph)
        return merge({"root": {"rot": (0, -4, 0)},
                      "hips": {"scl": (0.98, 0.98, 1.03 + 0.01 * s1)},
                      "chest": {"rot": (6, -10, -4)},
                      "head": {"rot": (-4, -16, -6)},
                      "flipper_R": {"rot": flap(-1, 96 + 5 * s1, 34 + 3 * math.sin(2 * ph))},
                      "flipper_L": {"rot": flap(1, 22, -10)},
                      "foot_L": {"rot": (6, 0, 0)}, "foot_R": {"rot": (10, 0, 0)},
                      "toe_L": {"rot": (-14, 0, 0)}, "toe_R": {"rot": (-18, 0, 0)}})
    clip(poser, "reach", B, [(f, reaching(2 * math.pi * f / 48)) for f in range(0, 49, 4)], loop=True)

    # drink (v2, Dec 18 2026): the milk moment as a cartoon beat, readable from across the room
    # and in the app's close-up. The glass prop rides his right flipper. He reaches out to his
    # right for the glass (0-28, as before; the room starts the clip at 28), draws it in and
    # holds it up to admire it, squashes down in anticipation, then stretches up and chugs:
    # leaning right back from the hips (the legs hang off the root, so his feet stay put and
    # the glass stays at his beak: both ride the chest), three big gulps, each a squash and a
    # stretch, bottoms up on the last. Then he snaps the glass down, squashes, and stretches
    # up with his free flipper flung out (the "ahh!"), and settles holding the empty glass.
    # One shot, 4.4 s; it holds the last pose. Gulps land on frames 62, 74 and 86.
    def body(lean=0.0, sq=0.0, chest=(0, 0, 0)):
        """hips: lean back (negative) or forward, squash (+) or stretch (-) keeping the volume."""
        z = 1.0 - sq
        w = 1.0 / math.sqrt(max(z, 0.5))
        return {"hips": {"rot": (lean, 0, 0), "scl": (w, w, z)}, "chest": {"rot": chest}}

    def sipping(gulp, tilt=0.0, lean=0.0):
        return merge(body(lean, 0.05 * gulp - 0.03 * (1 - gulp), (-10, -2, -4)),
                     {"head": {"rot": (-20 - 4 * gulp, -2, -6)},
                      "flipper_R": DRINK_FLIPPER(tilt + 4 * gulp),
                      "flipper_L": {"rot": flap(1, 22 + 10 * gulp, 10)},
                      "tail": {"rot": (-10, 0, 0)}})
    holding = merge({"hips": {"scl": (1.01, 1.01, 0.99)}, "chest": {"rot": (3, -2, -4)},
                     "head": {"rot": (6, -3, -8)},
                     "flipper_R": HOLD_OUT,
                     "flipper_L": {"rot": flap(1, 9, 4)}})
    # looking at the glass in his flipper, delighted: head down and round to it, leaning in
    admire = lambda sq, nod: merge(body(5, sq, (8, -6, -8)),   # noqa: E731
                                   {"head": {"rot": (14 + nod, -8, -18)},
                                    "flipper_R": HOLD_ADMIRE,
                                    "flipper_L": {"rot": flap(1, 16, 10)}})
    clip(poser, "drink", B, [
        (0, {}),
        # a glance and a lean towards the glass
        (8, merge({"chest": {"rot": (2, -4, -6)}, "head": {"rot": (-2, -8, -12)}, "flipper_R": {"rot": flap(-1, 10, -6)}})),
        # reaching out to his right
        (20, merge({"root": {"rot": (0, -4, 0)}, "hips": {"scl": (0.98, 0.98, 1.03)},
                    "chest": {"rot": (6, -10, -6)}, "head": {"rot": (-2, -16, -10)},
                    "flipper_R": {"rot": (-90, 40, -45)}, "flipper_L": {"rot": flap(1, 20, -8)},
                    "toe_L": {"rot": (-10, 0, 0)}, "toe_R": {"rot": (-14, 0, 0)}})),
        # took it: draws it in
        (30, merge({"chest": {"rot": (2, -4, -4)}, "head": {"rot": (2, -6, -8)},
                    "flipper_R": {"rot": (-80, 35, -10)}, "flipper_L": {"rot": flap(1, 10, 4)}})),
        # holds it up and looks at it ("ooh!"), a little bob of delight
        (37, admire(-0.03, 0)),
        (41, admire(0.02, 4)),
        # anticipation: a deep squash
        (46, admire(0.1, 6)),
        # up it goes: a big stretch as the glass meets the beak, leaning back
        (52, sipping(0.0, -6, -4)),
        (56, sipping(0.2, 0, -6)),
        # three gulps, leaning further back each time (not far: his face must stay to us)
        (62, sipping(1.0, 4, -7)), (68, sipping(0.0, 8, -8)),
        (74, sipping(1.0, 12, -9)), (80, sipping(0.0, 16, -10)),
        # bottoms up
        (86, sipping(1.0, 20, -11)), (93, sipping(0.0, 24, -12)),
        # snaps it down: squash, leaning forward
        (100, merge(holding, body(8, 0.12, (8, -2, -4)), {"head": {"rot": (16, -3, -6)},
                    "flipper_L": {"rot": flap(1, 20, 12)}})),
        # "ahh!": stretched up tall, head back, both flippers flung out, the empty glass raised
        (106, merge(holding, body(-6, -0.09, (-6, -2, -4)), {"head": {"rot": (-14, -2, -4)},
                    "flipper_L": {"rot": flap(1, 78, -6)}, "flipper_R": {"rot": flap(-1, 62, 14)},
                    "tail": {"rot": (14, 0, 0)}})),
        (112, merge(holding, body(-4, -0.06, (-4, -2, -4)), {"head": {"rot": (-10, -2, -4)},
                    "flipper_L": {"rot": flap(1, 70, -4)}, "flipper_R": {"rot": flap(-1, 56, 12)},
                    "tail": {"rot": (8, 0, 0)}})),
        # and down again, content
        (120, merge(holding, body(2, 0.04, (5, -2, -4)), {"head": {"rot": (9, -3, -6)}})),
        (132, holding),
    ])
    orient_glass(poser, sipping(0.0))

    # walk (v3): a bouncy, busy little trot on the spot (the app moves him), 0.8 s loop.
    # His feet live their own life, free of his body: each one is planted flat and slides
    # back under him at exactly the pace the app carries him (so it never skates), then
    # whips up behind with its toes down, sweeps forward in a high arc with its toes up and
    # slaps down flat, squashing on landing. The body bounces on every step (down as a foot
    # lands, up between), leans into the walk, rocks onto the standing foot and squashes
    # and stretches with the bounce; the flippers pump against the feet, the head bobs late.
    WALK_N = 24                        # frames a lap (two steps)
    STANCE = 0.56                      # of each foot's lap, on the floor
    STRIDE = 0.29                      # planted foot: from this far ahead to this far behind its rest
    LIFT = 0.24                        # how high a foot swings
    BOB = 0.17                         # how high the body bounces between steps (armature units)

    def bounce(t):
        """The body's height over a lap: low as each foot lands (t 0 and 0.5), up between."""
        return BOB * math.sin(2 * math.pi * t) ** 2

    def foot_at(t, phase):
        """One foot at lap time t: (y forward-back, z up, pitch, toe, squash) in the armature."""
        p = (t + phase) % 1.0
        if p < STANCE:
            u = p / STANCE
            y = -STRIDE + 2 * STRIDE * u           # ahead of its rest (-y is forward) sliding back
            z = 0.0
            pitch = 0.0
            toe = -14 * M.smoothstep(0.82, 1.0, u)  # rolling onto its toes just before it lifts
            land = max(0.0, 1.0 - u / 0.16)         # the slap: squashed flat, springing back
            squash = 0.28 * land * land
        else:
            u = (p - STANCE) / (1.0 - STANCE)
            e = u * u * (3 - 2 * u)
            y = STRIDE - 2 * STRIDE * e
            z = LIFT * math.sin(math.pi * u) ** 0.8
            # whips up toes-down behind, swings through, toes up reaching forward, flat to land
            pitch = 30 * math.sin(math.pi * min(1.0, u / 0.45)) * (1 - u) - 26 * math.sin(math.pi * u) * u
            toe = 10 * math.sin(math.pi * u)
            squash = -0.08 * math.sin(math.pi * u)   # a little stretched in the air
        return y, z, pitch, toe, squash

    def trot(f):
        t = f / WALK_N
        s, c = math.sin(2 * math.pi * t), math.cos(2 * math.pi * t)
        b = bounce(t)
        # squash as he lands (b low), stretch as he rises
        land = 1.0 - b / BOB
        st = 1.0 + 0.09 * (b / BOB) - 0.07 * land
        out = {"root": {"loc": (0, 0, b), "rot": (0, -9 * c, 0)},
               "hips": {"rot": (7, 0, 9 * s), "scl": (1.0 + 0.05 * land, 1.0 + 0.05 * land, st)},
               "chest": {"rot": (6 + 4 * land, 4 * c, -3 * s)},
               "head": {"rot": (-6 - 5 * land, 7 * c, -6 * s)},
               "tail": {"rot": (14 * land, 0, 16 * s)},
               "flipper_L": {"rot": flap(1, 26 + 14 * land, -34 * s)},
               "flipper_R": {"rot": flap(-1, 26 + 14 * land, 34 * s)}}
        for tag, side in SIDES:
            # the left foot lands at t 0, the right at t 0.5
            y, z, pitch, toe, squash = foot_at(t, 0.0 if side > 0 else 0.5)
            # in the armature: the root's bounce carries the foot up, so a planted foot is pushed
            # back down by the same; side to side it steps a touch out as it swings
            out[f"foot_{tag}"] = {"loc": (side * 0.03 * (z / LIFT), y, z - b),
                                  "rot": (pitch, 0, 0),
                                  "scl": (1.0 + squash, 1.0 + squash * 0.6, 1.0 - squash)}
            out[f"toe_{tag}"] = {"rot": (toe, 0, 0)}
        return out
    clip(poser, "walk", B, [(f, trot(f)) for f in range(0, WALK_N + 1)], loop=True)
    # then measure: each planted foot exactly flat on the floor, no swinging one below it
    plant_feet(arm, "walk", {f: {tag for tag, side in SIDES
                                 if ((f / WALK_N + (0.0 if side > 0 else 0.5)) % 1.0) < STANCE}
                             for f in range(0, WALK_N + 1)})

    # jump: crouch with the flippers back, spring off the toes, tuck at the top,
    # reach down for the floor, land soft and settle. One shot, 1.3 s, ends at rest.
    clip(poser, "jump", B, [
        (0, {}),
        (8, merge({"hips": {"loc": (0, 0, -0.1), "scl": (1.08, 1.08, 0.86)}, "chest": {"rot": (12, 0, 0)},
                   "head": {"rot": (8, 0, 0)}, "leg_L": {"rot": (8, 0, 0)}, "leg_R": {"rot": (8, 0, 0)},
                   "toe_L": {"rot": (-8, 0, 0)}, "toe_R": {"rot": (-8, 0, 0)}}, fl(22, 22, -30))),
        (13, merge({"root": {"loc": (0, 0, 0.22)}, "hips": {"scl": (0.93, 0.93, 1.1)}, "chest": {"rot": (-4, 0, 0)},
                    "head": {"rot": (-10, 0, 0)}, "foot_L": {"rot": (34, 0, 0)}, "foot_R": {"rot": (34, 0, 0)},
                    "toe_L": {"rot": (30, 0, 0)}, "toe_R": {"rot": (30, 0, 0)}}, fl(70, 70, 6))),
        (19, merge({"root": {"loc": (0, 0, 0.48)}, "hips": {"scl": (0.98, 0.98, 1.03)},
                    "head": {"rot": (-6, 0, 0)}, "leg_L": {"rot": (-26, 0, 0)}, "leg_R": {"rot": (-26, 0, 0)},
                    "foot_L": {"rot": (8, 0, 0)}, "foot_R": {"rot": (8, 0, 0)}}, fl(85, 85, 4))),
        (25, merge({"root": {"loc": (0, 0, 0.2)}, "leg_L": {"rot": (-4, 0, 0)}, "leg_R": {"rot": (-4, 0, 0)},
                    "foot_L": {"rot": (-10, 0, 0)}, "foot_R": {"rot": (-10, 0, 0)},
                    "toe_L": {"rot": (-14, 0, 0)}, "toe_R": {"rot": (-14, 0, 0)}}, fl(55, 55, 0))),
        (29, merge({"hips": {"loc": (0, 0, -0.08), "scl": (1.1, 1.1, 0.85)}, "chest": {"rot": (8, 0, 0)},
                    "head": {"rot": (6, 0, 0)}}, fl(30))),
        (34, merge({"hips": {"scl": (0.98, 0.98, 1.03)}, "chest": {"rot": (-2, 0, 0)}}, fl(14))),
        (40, {}),
    ])

    # ---- the room's own moves (2026-12-12): what he does at home between walks

    # patBelly: after a glass of milk (or two). Leans back, both flippers come round
    # to the front of his belly and pat it twice, a contented little bounce. One shot,
    # 1.6 s, ends at rest.
    def pat(k, lean=-6):
        return merge({"hips": {"scl": (1.02 + 0.02 * k, 1.02 + 0.02 * k, 0.98 - 0.02 * k)},
                      "chest": {"rot": (lean, 0, 0)}, "head": {"rot": (-8, 0, 0)},
                      "hand_L": {"rot": (0, 0, 0)}, "hand_R": {"rot": (0, 0, 0)},
                      "tail": {"rot": (-8, 0, 0)}}, fl(24, 24, 58 + 14 * k))
    clip(poser, "patBelly", B, [
        (0, {}),
        (8, pat(0)),
        (13, pat(1)), (18, pat(0)),
        (23, pat(1)), (28, pat(0)),
        (36, merge(pat(0, -3), {"root": {"loc": (0, 0, 0.03)}})),
        (48, {}),
    ])

    # sleep: dozing where he sits (the armchair). The sitting pose, slumped: the head
    # nods forward onto his chest, the flippers rest on his belly, slow deep breaths,
    # the toes still. 3.2 s loop.
    def dozing(ph):
        c = math.cos(ph)
        out = dict(seated)
        out.update({"hips": {"scl": (1.05 + 0.02 * c, 1.05 + 0.02 * c, 0.93 + 0.02 * c)},
                    "chest": {"rot": (8 + 2 * c, 0, 3)},
                    "head": {"rot": (20 + 3 * c, 4, 8)},
                    "toe_L": {"rot": (-6, 0, 0)}, "toe_R": {"rot": (-6, 0, 0)},
                    "tail": {"rot": (-20, 0, 0)}})
        out.update(fl(10 + 2 * c, 10 + 2 * c, 30))
        out["leg_L"] = {"rot": (-76, 0, 6), "loc": SIT_LEG}
        out["leg_R"] = {"rot": (-76, 0, -6), "loc": SIT_LEG}
        return out
    clip(poser, "sleep", B, [(f, dozing(2 * math.pi * f / 96)) for f in range(0, 97, 8)], loop=True)

    # lounge: lazing in the armchair, awake. Slid down with his bottom forward and laid right
    # back, the head tipped back against the chair and lolling slowly from side to side, the
    # flippers draped out to the sides over the arms, the legs stretched out, one foot
    # tapping lazily, slow deep breaths swelling the belly. 4 s loop.
    def lounging(ph):
        c = math.cos(ph)
        s = math.sin(ph)
        tap = max(0.0, math.sin(3 * ph))        # the left foot taps three times a lap
        out = dict(seated)
        out.update({"root": {"loc": (0, -0.06, -0.25)},
                    "hips": {"rot": (-8, 0, 0), "scl": (1.06 + 0.02 * c, 1.06 + 0.02 * c, 0.92 + 0.02 * c)},
                    "chest": {"rot": (-14 - 2 * c, 0, 2 * s)},
                    "head": {"rot": (-12 + 2 * c, 10 * s, 6 * s)},
                    "tail": {"rot": (-24, 0, 0)}})
        out.update(fl(58 + 3 * c, 58 + 3 * c, -12))
        out["leg_L"] = {"rot": (-82 + 3 * s, 0, 10), "loc": SIT_LEG}
        out["leg_R"] = {"rot": (-80, 0, -10), "loc": SIT_LEG}
        out["foot_L"] = {"rot": (20 - 22 * tap, 0, 0)}
        out["foot_R"] = {"rot": (18, 0, 0)}
        out["toe_L"] = {"rot": (-10 - 10 * tap, 0, 0)}
        out["toe_R"] = {"rot": (-8, 0, 0)}
        return out
    clip(poser, "lounge", B, [(f, lounging(2 * math.pi * f / 120)) for f in range(0, 121, 6)], loop=True)

    # warm: at the fire, flippers held out to it, rubbing his hands (the hand bones
    # turn against each other), a happy little rock from foot to foot. 2 s loop.
    def warming(ph):
        s, c = math.sin(ph), math.cos(ph)
        rub = 18 * math.sin(2 * ph)
        return merge({"root": {"rot": (0, 0, 3 * s)},
                      "hips": {"scl": (1.0, 1.0, 1.0 + 0.012 * c)},
                      "chest": {"rot": (6, 0, 0)}, "head": {"rot": (-4, 0, -3 * s)},
                      "hand_L": {"rot": (rub, 0, 0)}, "hand_R": {"rot": (-rub, 0, 0)},
                      "leg_L": {"rot": (-6 * max(0.0, s), 0, 0)}, "leg_R": {"rot": (-6 * max(0.0, -s), 0, 0)},
                      "toe_L": {"rot": (-10 * max(0.0, s), 0, 0)}, "toe_R": {"rot": (-10 * max(0.0, -s), 0, 0)},
                      "tail": {"rot": (0, 0, 8 * s)}}, fl(34, 34, 62))
    clip(poser, "warm", B, [(f, warming(2 * math.pi * f / 60)) for f in range(0, 61, 5)], loop=True)

    # stretch: a big morning stretch. Up on his toes, flippers high, leaning back,
    # a wobble at the top, then a shake-out back to rest. One shot, 2 s.
    tall = merge({"root": {"loc": (0, 0, 0.06)}, "hips": {"scl": (0.94, 0.94, 1.1)},
                  "chest": {"rot": (-10, 0, 0)}, "head": {"rot": (-18, 0, 0)},
                  "foot_L": {"rot": (20, 0, 0)}, "foot_R": {"rot": (20, 0, 0)},
                  "toe_L": {"rot": (-24, 0, 0)}, "toe_R": {"rot": (-24, 0, 0)}}, fl(155, 155, 6))
    clip(poser, "stretch", B, [
        (0, {}),
        (8, merge({"hips": {"loc": (0, 0, -0.04), "scl": (1.05, 1.05, 0.93)}, "chest": {"rot": (8, 0, 0)}}, fl(20, 20, -10))),
        (20, tall),
        (28, merge(tall, {"root": {"loc": (0, 0, 0.07), "rot": (0, 0, 4)}, "head": {"rot": (-20, 0, 6)}})),
        (36, merge(tall, {"root": {"loc": (0, 0, 0.06), "rot": (0, 0, -4)}, "head": {"rot": (-20, 0, -6)}})),
        (44, merge({"hips": {"scl": (1.04, 1.04, 0.95)}, "chest": {"rot": (4, 0, 0)}}, fl(40))),
        (49, merge({"root": {"rot": (0, 0, 3)}}, fl(25, 30))),
        (54, merge({"root": {"rot": (0, 0, -3)}}, fl(30, 25))),
        (60, {}),
    ])

    # ---- the hub card's moods (2026-12-12): loops that make you want to tap him
    # His flippers are shorter than his belly is wide, so to meet in front the
    # shoulders slide forward round the belly (as in the drink). Poses for flipper_L
    # from a numeric search over rotations and slides (tips within 1.5 cm of the
    # target, nothing inside the body); flipper_R mirrors them.
    CLAP_SHUT = ((-75, 50, -60), (-0.3, -0.45, 0.0))   # tips touching, in front of the chest
    CLAP_OPEN = ((-70, 80, 0), (-0.15, -0.3, 0.05))     # tips apart, ready to clap
    CLASP = ((-45, 50, -30), (-0.3, -0.45, 0.0))        # held together at the top of the belly

    def mix(a, b, k):
        return tuple(x + (y - x) * k for x, y in zip(a, b))

    def flips(pose_a, pose_b=None, k=0.0):
        rot, loc = pose_a
        if pose_b:
            rot, loc = mix(pose_a[0], pose_b[0], k), mix(pose_a[1], pose_b[1], k)
        return {"flipper_L": {"rot": rot, "loc": loc},
                "flipper_R": {"rot": (rot[0], -rot[1], -rot[2]), "loc": (-loc[0], loc[1], loc[2])}}

    # clap: happy little hops, clapping in front of his chest at the top of every hop,
    # head bobbing. 1 s loop (two claps).
    def clapping(k, up):
        # k: 1 flippers together, 0 apart; up: 0 crouched, 1 at the top of the hop
        return merge({"root": {"loc": (0, 0, 0.16 * up)},
                      "hips": {"scl": (1.0 + 0.05 * (1 - up), 1.0 + 0.05 * (1 - up), 0.93 + 0.11 * up)},
                      "chest": {"rot": (-4 * up, 0, 0)}, "head": {"rot": (-10 * up + 4 * (1 - up), 0, 0)},
                      "foot_L": {"rot": (16 * up, 0, 0)}, "foot_R": {"rot": (16 * up, 0, 0)},
                      "toe_L": {"rot": (14 * up, 0, 0)}, "toe_R": {"rot": (14 * up, 0, 0)}},
                     flips(CLAP_OPEN, CLAP_SHUT, k))
    clip(poser, "clap", B, [
        (0, clapping(0, 0)), (5, clapping(0.4, 0.7)), (8, clapping(1, 1)), (11, clapping(0.3, 0.6)),
        (15, clapping(0, 0)), (20, clapping(0.4, 0.7)), (23, clapping(1, 1)), (26, clapping(0.3, 0.6)),
        (30, clapping(0, 0)),
    ], loop=True)

    # groove: a bouncy party dance, the kind the dancing animals do online. On the beat
    # he bounces; he steps to one side swinging both flippers across and up that way,
    # hips popping, head bobbing the other way; then the other side; then two quick
    # "raise the roof" pumps with both flippers high. 2 s loop (4 beats at 120 bpm).
    def sway(side, bob):
        lift, plant = ("L", "R") if side > 0 else ("R", "L")
        return merge({"root": {"loc": (0.07 * side, 0, 0.05 * bob), "rot": (0, 0, 9 * side)},
                      "hips": {"rot": (0, -10 * side, 6 * side), "scl": (1.0 + 0.03 * (1 - bob), 1.0 + 0.03 * (1 - bob), 1.0 - 0.05 * (1 - bob))},
                      "chest": {"rot": (-3, 6 * side, -8 * side)}, "head": {"rot": (-6 * bob, -10 * side, 10 * side)},
                      f"leg_{lift}": {"rot": (-18, 0, 0)}, f"foot_{lift}": {"rot": (-10, 0, 0)},
                      f"leg_{plant}": {"rot": (4, 0, 0)},
                      "tail": {"rot": (0, 0, -14 * side)}},
                     fl(118 if side > 0 else 40, 40 if side > 0 else 118, 18))
    def pump(up):
        return merge({"root": {"loc": (0, 0, 0.09 * up)},
                      "hips": {"scl": (1.0 + 0.05 * (1 - up), 1.0 + 0.05 * (1 - up), 1.0 - 0.08 * (1 - up) + 0.03 * up)},
                      "chest": {"rot": (-6 * up, 0, 0)}, "head": {"rot": (-12 * up, 0, 0)},
                      "hand_L": {"rot": (0, 0, 20 * up)}, "hand_R": {"rot": (0, 0, -20 * up)},
                      "tail": {"rot": (0, 0, 0)}}, fl(110 + 50 * up, 110 + 50 * up, 10))
    clip(poser, "groove", B, [
        (0, sway(1, 0)), (8, sway(1, 1)), (15, sway(-1, 0)), (23, sway(-1, 1)),
        (30, pump(0)), (37, pump(1)), (45, pump(0)), (52, pump(1)), (60, sway(1, 0)),
    ], loop=True)

    # cry: sitting on the floor, hugging himself and sobbing. Shoulders heave on each
    # sob (the chest jerks up and the head drops), the hug tightens with it, the legs
    # kick a little; a slow rock from side to side. 2.4 s loop. (The tears are the app's.)
    def sobbing(ph):
        sob = max(0.0, math.sin(3 * ph)) ** 2           # three sobs a lap
        out = dict(seated)
        out.update({"root": {"loc": (0, 0, -0.23 + 0.02 * sob), "rot": (0, 0, 5 * math.sin(ph))},
                    "hips": {"scl": (1.05 - 0.02 * sob, 1.05 - 0.02 * sob, 0.93 + 0.05 * sob)},
                    "chest": {"rot": (12 - 8 * sob, 0, 0)},
                    "head": {"rot": (16 - 12 * sob, 0, 6 * math.sin(ph))},
                    "tail": {"rot": (-20, 0, 0)}})
        out.update(flips(CLASP, CLAP_OPEN, 0.25 * (1 - sob)))
        kick = 12 * math.sin(2 * ph)
        out["leg_L"] = {"rot": (-76 + kick, 0, 6), "loc": SIT_LEG}
        out["leg_R"] = {"rot": (-76 - kick, 0, -6), "loc": SIT_LEG}
        return out
    clip(poser, "cry", B, [(f, sobbing(2 * math.pi * f / 72)) for f in range(0, 73, 3)], loop=True)

    # plead: close to us, flippers clasped in front of his chest and wringing a little,
    # swaying gently from side to side, head tilted, bobbing up on his toes now and then
    # as if to say "please?". 2 s loop.
    def begging(ph):
        s = math.sin(ph)
        bob = max(0.0, math.sin(2 * ph))
        return merge({"root": {"rot": (0, 0, 4 * s), "loc": (0, 0, 0.03 * bob)},
                      "hips": {"scl": (1.0, 1.0, 1.0 + 0.02 * bob)},
                      "chest": {"rot": (6, 3 * s, 0)}, "head": {"rot": (-12, 0, 12 + 4 * s)},
                      "foot_L": {"rot": (10 * bob, 0, 0)}, "foot_R": {"rot": (10 * bob, 0, 0)},
                      "toe_L": {"rot": (-14 * bob, 0, 0)}, "toe_R": {"rot": (-14 * bob, 0, 0)},
                      "tail": {"rot": (0, 0, 8 * s)}}, flips(CLASP, CLAP_OPEN, 0.12 + 0.12 * math.sin(4 * ph)))
    clip(poser, "plead", B, [(f, begging(2 * math.pi * f / 60)) for f in range(0, 61, 5)], loop=True)

    # ---- the log for the fire (Dec 18 2026). The app pins the log between his flipper tips
    # (RoomPenguin.tsx), so these only need the flippers held together in front of him.
    # HOLD: clasped round a log at the top of his belly.
    HOLD = flips(CLASP, CLAP_SHUT, 0.3)

    # pickUp: bends right over the basket, flippers out to it, grabs the log (frame 18, where
    # the app gives it to him) and heaves it up with an "oof" (a stretch), ending in the carry
    # stance. One shot, 1.4 s.
    clip(poser, "pickUp", B, [
        (0, {}),
        (7, merge({"hips": {"scl": (0.97, 0.97, 1.05)}, "head": {"rot": (14, 0, 0)}}, flips(CLASP, CLAP_OPEN, 0.6))),
        (16, merge({"hips": {"rot": (30, 0, 0), "scl": (1.05, 1.05, 0.92)}, "chest": {"rot": (14, 0, 0)},
                    "head": {"rot": (8, 0, 0)}, "tail": {"rot": (-16, 0, 0)}}, flips(CLAP_OPEN, CLAP_SHUT, 0.2))),
        (21, merge({"hips": {"rot": (32, 0, 0), "scl": (1.07, 1.07, 0.9)}, "chest": {"rot": (14, 0, 0)},
                    "head": {"rot": (6, 0, 0)}, "tail": {"rot": (-18, 0, 0)}}, HOLD)),
        # heave: up and a little back, stretched
        (30, merge({"hips": {"rot": (-8, 0, 0), "scl": (0.95, 0.95, 1.09)}, "chest": {"rot": (-4, 0, 0)},
                    "head": {"rot": (-10, 0, 0)}, "tail": {"rot": (10, 0, 0)}}, HOLD)),
        (36, merge({"hips": {"rot": (-3, 0, 0), "scl": (1.04, 1.04, 0.96)}, "head": {"rot": (-2, 0, 0)}}, HOLD)),
        (42, merge({"hips": {"rot": (-4, 0, 0), "scl": (1.02, 1.02, 0.98)}, "head": {"rot": (-3, 0, 0)}}, HOLD)),
    ])

    # carry: the trot with the log clasped to his chest, leaning back a touch under its weight,
    # the flippers bobbing with each step instead of pumping. Same lap as the walk, 0.8 s loop.
    def carrying(f):
        out = trot(f)
        b = bounce(f / WALK_N) / BOB
        out["hips"]["rot"] = (-5, 0, out["hips"]["rot"][2] * 0.6)
        out["chest"]["rot"] = (-2 - 3 * b, out["chest"]["rot"][1], out["chest"]["rot"][2])
        out.update(flips(CLASP, CLAP_SHUT, 0.3 + 0.08 * b))
        return out
    clip(poser, "carry", B, [(f, carrying(f)) for f in range(0, WALK_N + 1)], loop=True)

    # toss: on goes the log. A wind-up (leaning back, the log hoisted up to his chin), then he
    # flings it forward and up, leaning right into it (released at frame 13: the app flies the
    # log into the fire from there), follows through and comes back up, pleased. One shot, 1.2 s.
    UP_HIGH = ((-95, 50, -30), (-0.3, -0.45, 0.05))
    FLING = ((-80, 85, 10), (-0.15, -0.3, 0.05))
    clip(poser, "toss", B, [
        (0, merge({"hips": {"rot": (-4, 0, 0), "scl": (1.02, 1.02, 0.98)}}, HOLD)),
        (9, merge({"hips": {"rot": (-16, 0, 0), "scl": (1.05, 1.05, 0.93)}, "chest": {"rot": (-8, 0, 0)},
                   "head": {"rot": (-12, 0, 0)}, "tail": {"rot": (14, 0, 0)}}, flips(UP_HIGH))),
        (13, merge({"hips": {"rot": (22, 0, 0), "scl": (0.95, 0.95, 1.09)}, "chest": {"rot": (10, 0, 0)},
                    "head": {"rot": (2, 0, 0)}, "tail": {"rot": (-14, 0, 0)}}, flips(FLING))),
        (19, merge({"hips": {"rot": (16, 0, 0), "scl": (1.0, 1.0, 1.02)}, "chest": {"rot": (8, 0, 0)},
                    "head": {"rot": (-4, 0, 0)}}, flips(FLING, CLAP_OPEN, 0.5))),
        (28, merge({"hips": {"rot": (2, 0, 0), "scl": (1.03, 1.03, 0.97)}, "head": {"rot": (-6, 0, 0)}}, fl(20))),
        (36, {}),
    ])

    # on the floor: the lowest foot exactly on it in the standing clips, and never through it
    # in the ones with hops (their hops stay)
    ground_clips(arm, ["reach", "drink", "stretch", "clap", "plead", "pickUp", "toss"], lift=True)
    # the walk keeps its bounce: only feet that dip through the floor are lifted
    ground_clips(arm, ["jump", "dance", "groove", "carry"], lift=False)

    arm.animation_data.action = None
    poser.reset(B + FACE_BONES)
    print(f"actions in {time.time() - t:.1f}s:", [a.name for a in bpy.data.actions])


def lowest_foot(arm):
    """The lowest point of either foot, in world units, as the scene stands now."""
    dg = bpy.context.evaluated_depsgraph_get()
    low = 9.0
    for tag, _side in SIDES:
        e = bpy.data.objects[f"Foot_{tag}"].evaluated_get(dg)
        me = e.to_mesh()
        mw = e.matrix_world
        low = min(low, min((mw @ v.co).z for v in me.vertices))
        e.to_mesh_clear()
    return low


def foot_low(arm, tag):
    """The lowest point of one foot, in world units, as the scene stands now."""
    dg = bpy.context.evaluated_depsgraph_get()
    e = bpy.data.objects[f"Foot_{tag}"].evaluated_get(dg)
    me = e.to_mesh()
    mw = e.matrix_world
    low = min((mw @ v.co).z for v in me.vertices)
    e.to_mesh_clear()
    return low


def plant_feet(arm, name, planted):
    """Fix a clip's feet by measuring them: at each key, a foot in `planted[frame]` is set
    exactly on the floor, and any other foot is lifted if it dips through it. The foot bones
    move straight up or down (in the armature), key by key."""
    scene = bpy.context.scene
    act = bpy.data.actions[name]
    arm.animation_data.action = act
    frames = sorted(planted)
    k = 1.0 / arm.matrix_world.to_scale().z   # world units to armature units
    for _ in range(3):
        worst = 0.0
        for f in frames:
            scene.frame_set(f)
            for tag, _side in SIDES:
                low = foot_low(arm, tag)
                want = 0.0 if tag in planted[f] else max(low, 0.0)
                d = want - low
                worst = max(worst, abs(d))
                if abs(d) < 1e-4:
                    continue
                pb = arm.pose.bones[f"foot_{tag}"]
                up = pb.bone.matrix_local.to_3x3().normalized().inverted() @ Vector((0, 0, 1))
                pb.location = pb.location + up * d * k
                pb.keyframe_insert("location", frame=f, group=f"foot_{tag}")
        if worst < 2e-3:
            break
    for fc in action_fcurves(act):
        if fc.data_path.startswith('pose.bones["foot_') and fc.data_path.endswith(".location"):
            if not any(m.type == "CYCLES" for m in fc.modifiers):
                fc.modifiers.new("CYCLES")
            fc.update()


def ground_clips(arm, names, lift):
    """Move the root up or down at each key of these clips so the lowest foot is on the floor.
    lift: also bring down feet that float (standing clips); without it, only pull sinking feet up."""
    scene = bpy.context.scene
    root = arm.pose.bones["root"]
    # the armature's up, in the root bone's own axes (as Poser.set turns a loc)
    up = arm.data.bones["root"].matrix_local.to_3x3().normalized().inverted() @ Vector((0, 0, 1))
    for name in names:
        act = bpy.data.actions.get(name)
        if not act:
            continue
        arm.animation_data.action = act
        curves = action_fcurves(act)
        frames = sorted({round(kp.co.x) for fc in curves for kp in fc.keyframe_points})
        looped = any(m.type == "CYCLES" for fc in curves for m in fc.modifiers)
        for _ in range(3):   # the root's up is not quite the world's: settle it in a few passes
            fixes = []
            for f in frames:
                scene.frame_set(f)
                low = lowest_foot(arm)
                if (lift and abs(low) > 1e-4) or low < -1e-4:
                    fixes.append((f, root.location - up * low))
            for f, loc in fixes:
                scene.frame_set(f)
                root.location = loc
                root.keyframe_insert("location", frame=f, group="root")
            if not fixes:
                break
        for fc in action_fcurves(act):
            if fc.data_path == 'pose.bones["root"].location':
                if looped and not any(m.type == "CYCLES" for m in fc.modifiers):
                    fc.modifiers.new("CYCLES")
                for kp in fc.keyframe_points:
                    kp.interpolation = "BEZIER"
                    kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"
                fc.update()


# ----------------------------------------------------------------------------
# Export
# ----------------------------------------------------------------------------
def export_glb(arm, path):
    """One GLB: skinned body, bone-parented parts, every clip, Draco-compressed."""
    obs = [arm] + list(arm.children_recursive)
    saved = {}
    for ob in obs:
        for mod in getattr(ob, "modifiers", []):
            if mod.type == "SUBSURF":
                saved[(ob.name, mod.name)] = mod.levels
                mod.levels = 0   # the base meshes are dense enough for the web
    arm.animation_data.action = None
    Poser(arm).reset(BODY_BONES + FACE_BONES)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in obs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = arm
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=True,
        export_yup=True, export_texcoords=False, export_normals=True,
        export_materials="EXPORT", export_vertex_color="ACTIVE",
        export_skins=True, export_animations=True, export_animation_mode="ACTIONS",
        export_force_sampling=True, export_optimize_animation_size=True,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_draco_position_quantization=14, export_draco_normal_quantization=10,
        export_draco_color_quantization=12,
        export_cameras=False, export_lights=False,
    )
    for (ob_name, mod_name), lv in saved.items():
        bpy.data.objects[ob_name].modifiers[mod_name].levels = lv
    print(f"exported {path}: {os.path.getsize(path) / 1024:.0f} KiB")


# ----------------------------------------------------------------------------
# Preview sheets and the fallback still
# ----------------------------------------------------------------------------
def camera(name, loc, target, lens):
    scene = bpy.context.scene
    cam = bpy.data.objects.get(name)
    if cam is None:
        cam = bpy.data.objects.new(name, bpy.data.cameras.new(name))
        scene.collection.objects.link(cam)
    cam.data.lens = lens
    cam.location = Vector(loc)
    M.look_at(cam, target)
    scene.camera = cam
    return cam


def pose_at(arm, action, frame):
    Poser(arm).reset(BODY_BONES + FACE_BONES)
    arm.animation_data.action = action
    bpy.context.scene.frame_set(frame)


def grid(paths, cols, out):
    imgs = [bpy.data.images.load(p) for p in paths]
    w, h = imgs[0].size
    rows = math.ceil(len(imgs) / cols)
    canvas = np.ones((rows * h, cols * w, 4), np.float32)
    for i, img in enumerate(imgs):
        a = np.array(img.pixels[:], np.float32).reshape(h, w, 4)
        r, c = divmod(i, cols)
        canvas[(rows - 1 - r) * h:(rows - r) * h, c * w:(c + 1) * w] = a
    sheet = bpy.data.images.new("sheet", cols * w, rows * h, alpha=True)
    sheet.pixels.foreach_set(canvas.ravel())
    sheet.filepath_raw = out
    sheet.file_format = "PNG"
    sheet.save()
    for img in imgs:
        bpy.data.images.remove(img)
    print("sheet", out)


def expression_sheet(arm, out, scale):
    scene = bpy.context.scene
    samples = scene.cycles.samples
    scene.cycles.samples = min(samples, 32)
    camera("FaceCam", (-0.9, -4.6, 2.05), (0, -0.25, 1.72), 85)
    tmp = os.path.join(out, "_tmp")
    os.makedirs(tmp, exist_ok=True)
    names = ["face_neutral", "face_excited", "face_crazy", "face_surprised",
             "face_mischievous", "face_happy", "face_smiling", "face_sad", "face_talking", "blink"]
    paths = []
    for name in names:
        pose_at(arm, bpy.data.actions[name], {"blink": 3, "face_talking": 9, "face_smiling": 30}.get(name, 5))
        p = os.path.join(tmp, f"{name}.png")
        M.render(p, (480, 480), scale)
        paths.append(p)
    grid(paths, 4, os.path.join(out, "expressions.png"))
    arm.animation_data.action = None
    Poser(arm).reset(BODY_BONES + FACE_BONES)   # or later renders keep the last face (a blink)
    scene.cycles.samples = samples


def action_sheet(arm, out, scale):
    # PENGUIN_SHEET=walk,jump renders just those rows (the whole sheet takes minutes)
    only = set(filter(None, os.environ.get("PENGUIN_SHEET", "").split(",")))
    # PENGUIN_PROPS=1 shows the headphones and the phone in the sheet
    if os.environ.get("PENGUIN_PROPS"):
        for ob in bpy.data.objects:
            if ob.name.startswith("prop_"):
                ob.hide_render = False
    scene = bpy.context.scene
    samples = scene.cycles.samples
    scene.cycles.samples = min(samples, 24)
    camera("ActCam", (-3.6, -8.4, 2.4), (0, 0, 1.3), 55)
    tmp = os.path.join(out, "_tmp")
    os.makedirs(tmp, exist_ok=True)
    paths = []
    for name, frames in (("idle", (0, 18, 36, 54)), ("cheer", (6, 12, 18, 26)),
                         ("dance", (0, 12, 24, 36)), ("happy", (0, 6, 12, 18)),
                         ("curious", (0, 14, 24, 48)), ("swim", (0, 8, 15, 23)),
                         ("dive", (0, 7, 12, 24)), ("wave", (8, 15, 22, 29)), ("sad", (0, 30, 44, 58)),
                         ("sit", (0, 18, 36, 54)), ("walk", (0, 8, 16, 24)), ("jump", (8, 13, 19, 29)),
                         ("sitDown", (8, 17, 23, 30)), ("standUp", (0, 8, 16, 23)),
                         ("listen", (0, 18, 36, 54)), ("phone", (0, 18, 36, 54)), ("reach", (0, 12, 24, 36)), ("drink", (62, 74, 86, 93)),
                         ("patBelly", (8, 13, 23, 36)), ("sleep", (0, 24, 48, 72)), ("warm", (0, 15, 30, 45)),
                         ("stretch", (8, 20, 28, 49)), ("pickUp", (0, 18, 30, 42)),
                         ("carry", (0, 6, 12, 18)), ("toss", (0, 9, 13, 28)),
                         ("point", (0, 6, 15, 34)), ("present", (6, 13, 30, 42)), ("explain", (0, 7, 22, 38))):
        if only and name not in only:
            continue
        for f in frames:
            pose_at(arm, bpy.data.actions[name], f)
            p = os.path.join(tmp, f"{name}_{f:02d}.png")
            M.render(p, (360, 440), scale)
            paths.append(p)
    grid(paths, 4, os.path.join(out, "actions.png"))
    arm.animation_data.action = None
    Poser(arm).reset(BODY_BONES + FACE_BONES)
    scene.cycles.samples = samples


def still(arm, path, body=None):
    """Transparent still (rest pose, or the first frame of a body clip) for the app to show while the 3D model loads."""
    scene = bpy.context.scene
    pose_at(arm, bpy.data.actions["face_neutral"], 0)
    if body:
        # both clips at once, written straight onto the bones (an action would reset the other's)
        Poser(arm).reset(BODY_BONES + FACE_BONES)
        arm.animation_data.action = None
        for act in (bpy.data.actions["face_neutral"], bpy.data.actions[body]):
            for fc in action_fcurves(act):
                arm.path_resolve(fc.data_path)[fc.array_index] = fc.evaluate(0)
        bpy.context.view_layer.update()
    # the app's camera (MascotScene.tsx), in Blender axes: three (x, y, z) = Blender (x, z, -y)
    cam = camera("StillCam", (-2.1, -5.6, 1.9), (0, 0, 1.15), 50)
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle = math.radians(32)
    floor = bpy.data.objects.get("Floor")
    if floor:
        floor.hide_render = True   # the app draws its own soft contact shadow
    scene.render.film_transparent = True
    fmt = scene.render.image_settings
    fmt.file_format = "WEBP"
    fmt.color_mode = "RGBA"
    fmt.quality = 88
    M.render(path, (560, 720), 1.0)
    fmt.file_format = "PNG"
    scene.render.film_transparent = False
    if floor:
        floor.hide_render = False
    arm.animation_data.action = None
    Poser(arm).reset(BODY_BONES + FACE_BONES)   # the sitting still writes onto the bones: undo it
