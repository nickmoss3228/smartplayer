"""Build the malako penguin mascot in Blender and render reference views.

Run headless:
  "D:/Programs/Blender 4.5/blender.exe" -b --factory-startup --python build_penguin.py -- \
      --out renders --views turnaround,hero --samples 64

The reference sheet is reference-sheet.webp next to this file. All shapes are
procedural so the script is the source of truth; the .blend it saves is output.
"""

import argparse
import math
import os
import sys
import time

import bmesh
import bpy
from mathutils import Euler, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import penguin_rig  # noqa: E402  (the skeleton, face rig, animations and export)
import penguin_wardrobe  # noqa: E402  (hats, shoes and clothes)

# ----------------------------------------------------------------------------
# Proportions (Blender units; the character faces -Y, up is +Z)
# ----------------------------------------------------------------------------
# v2 (reference-v2/proportions.webp): one chubby pear, no neck, widest low down,
# as wide as 0.64 of his height; the face sits inside a rounded dome on top
H = 1.86         # height of the body (head + body are one form)
Z0 = 0.09        # bottom of the body above the ground: the feet peek out under it
W = 0.78         # half width at the widest
D_FRONT = 0.68   # half depth towards the belly
D_BACK = 0.62    # half depth towards the back
LEAN = 0.03      # a hint of forward lean at the top

COLORS = {
    "body": "#3F7FEA",
    "belly": "#F1F4FE",
    "stripe": "#F1F4FE",   # v2 has no edge line round the belly: the line takes the belly's colour
    "nose": "#F6A623",
    "feet": "#F6A623",
    "eye": "#FFFFFF",
    "pupil": "#1A2D6E",
    "brow": "#1D3577",
    "snow": "#EEF3F9",
    "sky": "#C4D8EE",
}


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "renders"))
    ap.add_argument("--views", default="turnaround,hero")
    ap.add_argument("--samples", type=int, default=64)
    ap.add_argument("--scale", type=float, default=1.0, help="resolution multiplier")
    ap.add_argument("--glb", default="", help="export the rigged, animated model to this .glb")
    ap.add_argument("--still", default="", help="render a transparent still of the penguin to this file")
    ap.add_argument("--still-sit", default="", help="and one sitting (the landing's perch), to this file")
    ap.add_argument("--portraits", default="", help="render head portraits for every colour and hat into this folder")
    ap.add_argument("--level-portraits", default="", help="render the avatar of every level into this folder")
    ap.add_argument("--item-thumbs", default="", help="render a small picture of every wardrobe piece into this folder")
    return ap.parse_args(argv)


def lin(hexcol, a=1.0):
    h = hexcol.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, a)


def smoothstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


# ----------------------------------------------------------------------------
# Materials
# ----------------------------------------------------------------------------
def clay_material(name, hexcol, rough=0.8, sss=0.12, sheen=0.3, bump=0.45, grain=95.0, belly=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nodes, links = nt.nodes, nt.links
    p = nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = lin(hexcol)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Subsurface Weight"].default_value = sss
    p.inputs["Subsurface Scale"].default_value = 0.03
    p.inputs["Sheen Weight"].default_value = sheen
    p.inputs["Sheen Roughness"].default_value = 0.55
    p.inputs["Specular IOR Level"].default_value = 0.35

    tc = nodes.new("ShaderNodeTexCoord")
    # fine grain: the slightly gritty surface of plasticine
    n1 = nodes.new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value = grain
    n1.inputs["Detail"].default_value = 8.0
    n1.inputs["Roughness"].default_value = 0.7
    # soft dents: thumb-pressed unevenness
    n2 = nodes.new("ShaderNodeTexNoise")
    n2.inputs["Scale"].default_value = 6.0
    n2.inputs["Detail"].default_value = 2.0
    v = nodes.new("ShaderNodeTexVoronoi")
    v.inputs["Scale"].default_value = 28.0
    links.new(tc.outputs["Object"], n1.inputs["Vector"])
    links.new(tc.outputs["Object"], n2.inputs["Vector"])
    links.new(tc.outputs["Object"], v.inputs["Vector"])

    mix1 = nodes.new("ShaderNodeMath")
    mix1.operation = "MULTIPLY_ADD"
    mix1.inputs[1].default_value = 0.35
    links.new(v.outputs["Distance"], mix1.inputs[0])
    links.new(n1.outputs["Fac"], mix1.inputs[2])
    mix2 = nodes.new("ShaderNodeMath")
    mix2.operation = "MULTIPLY_ADD"
    mix2.inputs[1].default_value = 1.6
    links.new(n2.outputs["Fac"], mix2.inputs[0])
    links.new(mix1.outputs[0], mix2.inputs[2])

    # slight colour variation, like hand-kneaded plasticine
    n3 = nodes.new("ShaderNodeTexNoise")
    n3.inputs["Scale"].default_value = 3.5
    n3.inputs["Detail"].default_value = 3.0
    links.new(tc.outputs["Object"], n3.inputs["Vector"])
    hsv = nodes.new("ShaderNodeHueSaturation")
    hsv.inputs["Color"].default_value = lin(hexcol)
    mr = nodes.new("ShaderNodeMapRange")
    mr.inputs["To Min"].default_value = 0.93
    mr.inputs["To Max"].default_value = 1.06
    links.new(n3.outputs["Fac"], mr.inputs["Value"])
    links.new(mr.outputs["Result"], hsv.inputs["Value"])
    links.new(hsv.outputs["Color"], p.inputs["Base Color"])

    b = nodes.new("ShaderNodeBump")
    b.inputs["Strength"].default_value = bump
    b.inputs["Distance"].default_value = 0.012
    links.new(mix2.outputs[0], b.inputs["Height"])
    links.new(b.outputs["Normal"], p.inputs["Normal"])
    if belly:
        add_belly_regions(nodes, links, hsv, b, p)
    return m


def add_belly_regions(nodes, links, hsv, grain_bump, principled):
    """Paint the belly and its yellow edge from the body's `belly` distance attribute."""
    attr = nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "belly"
    sep = nodes.new("ShaderNodeSeparateColor")
    links.new(attr.outputs["Color"], sep.inputs["Color"])
    unpack = nodes.new("ShaderNodeMath")      # d = (R - 0.5) / BELLY_PACK
    unpack.operation = "MULTIPLY_ADD"
    unpack.inputs[1].default_value = 1.0 / BELLY_PACK
    unpack.inputs[2].default_value = -0.5 / BELLY_PACK
    links.new(sep.outputs["Red"], unpack.inputs[0])

    class _Out:   # keep the names below: dist.outputs["Fac"], fade.outputs["Fac"]
        def __init__(self, sock):
            self.outputs = {"Fac": sock}
    dist = _Out(unpack.outputs[0])
    fade = _Out(sep.outputs["Green"])

    inside = nodes.new("ShaderNodeMapRange")   # 1 inside the belly, 0 outside, crisp edge
    inside.inputs["From Min"].default_value = 0.003
    inside.inputs["From Max"].default_value = -0.003
    links.new(dist.outputs["Fac"], inside.inputs["Value"])

    absd = nodes.new("ShaderNodeMath")
    absd.operation = "ABSOLUTE"
    links.new(dist.outputs["Fac"], absd.inputs[0])
    band = nodes.new("ShaderNodeMapRange")     # the yellow line straddling the edge
    band.inputs["From Min"].default_value = STRIPE_W
    band.inputs["From Max"].default_value = STRIPE_W * 0.75
    links.new(absd.outputs[0], band.inputs["Value"])
    stripe = nodes.new("ShaderNodeMath")
    stripe.operation = "MULTIPLY"
    links.new(band.outputs["Result"], stripe.inputs[0])
    links.new(fade.outputs["Fac"], stripe.inputs[1])

    mix_belly = nodes.new("ShaderNodeMix")
    mix_belly.data_type = "RGBA"
    mix_belly.inputs["A"].default_value = lin(COLORS["body"])
    mix_belly.inputs["B"].default_value = lin(COLORS["belly"])
    links.new(inside.outputs["Result"], mix_belly.inputs["Factor"])
    mix_stripe = nodes.new("ShaderNodeMix")
    mix_stripe.data_type = "RGBA"
    mix_stripe.inputs["B"].default_value = lin(COLORS["stripe"])
    links.new(mix_belly.outputs["Result"], mix_stripe.inputs["A"])
    links.new(stripe.outputs[0], mix_stripe.inputs["Factor"])
    links.new(mix_stripe.outputs["Result"], hsv.inputs["Color"])

    # the stripe is a thin rolled coil: give it a rounded raised profile
    coil = nodes.new("ShaderNodeMapRange")
    coil.interpolation_type = "SMOOTHERSTEP"
    coil.inputs["From Min"].default_value = STRIPE_W
    coil.inputs["From Max"].default_value = 0.0
    links.new(absd.outputs[0], coil.inputs["Value"])
    coil_h = nodes.new("ShaderNodeMath")
    coil_h.operation = "MULTIPLY"
    links.new(coil.outputs["Result"], coil_h.inputs[0])
    links.new(fade.outputs["Fac"], coil_h.inputs[1])
    cb = nodes.new("ShaderNodeBump")
    cb.inputs["Strength"].default_value = 0.8
    cb.inputs["Distance"].default_value = 0.01
    links.new(coil_h.outputs[0], cb.inputs["Height"])
    links.new(grain_bump.outputs["Normal"], cb.inputs["Normal"])
    links.new(cb.outputs["Normal"], principled.inputs["Normal"])


def gloss_material(name, hexcol, rough=0.12):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = lin(hexcol)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Coat Weight"].default_value = 0.4
    return m


def plain_material(name, hexcol, rough=0.9):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = lin(hexcol)
    p.inputs["Roughness"].default_value = rough
    return m


# ----------------------------------------------------------------------------
# Mesh helpers
# ----------------------------------------------------------------------------
def quad_sphere(cuts):
    """A unit sphere made of quads (a spherified cube): no poles to pinch."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    for vert in bm.verts:
        x, y, z = vert.co
        vert.co = Vector((
            x * math.sqrt(max(0.0, 1 - y * y / 2 - z * z / 2 + y * y * z * z / 3)),
            y * math.sqrt(max(0.0, 1 - z * z / 2 - x * x / 2 + z * z * x * x / 3)),
            z * math.sqrt(max(0.0, 1 - x * x / 2 - y * y / 2 + x * x * y * y / 3)),
        ))
    return bm


def mesh_object(name, bm, mat, coll, subsurf=2):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    if subsurf:
        mod = ob.modifiers.new("Subdivision", "SUBSURF")
        mod.levels = subsurf
        mod.render_levels = subsurf
    return ob


def ellipsoid(name, radii, mat, coll, location, rotation=(0, 0, 0), cuts=10, deform=None, subsurf=1):
    bm = quad_sphere(cuts)
    rx, ry, rz = radii
    for vert in bm.verts:
        co = Vector((vert.co.x * rx, vert.co.y * ry, vert.co.z * rz))
        vert.co = deform(co) if deform else co
    ob = mesh_object(name, bm, mat, coll, subsurf)
    ob.location = location
    ob.rotation_euler = Euler(rotation)
    return ob


# ----------------------------------------------------------------------------
# The body: an egg, fuller at the bottom, narrower at the head, leaning forward
# ----------------------------------------------------------------------------
# The outline is two shapes blended together, as on the sheet: an egg-shaped
# body, and a round head sitting half inside its top. A smooth union leaves a
# soft dip where they meet, so the head reads as its own mass without a neck.
BODY_TOP_T = 1.0      # v2: the body is the whole height
WIDEST_T = 0.29       # where he is widest (low: a pear)
HEAD_T = 0.79         # (v1's separate head; v2 sets its radius to 0)
HEAD_HALF_T = 0.21
HEAD_R = 0.0
HEAD_BLEND = 0.04


def smooth_max(a, b, k):
    h = max(0.0, min(1.0, 0.5 + 0.5 * (a - b) / k))
    return b + (a - b) * h + k * h * (1 - h)


def body_radius(t):
    """v2: a broad, nearly flat bottom, widest at WIDEST_T, rounding up into a dome."""
    if t <= 0.0 or t >= 1.0:
        return 0.0
    c = WIDEST_T
    if t < c:
        u = (c - t) / c
        return max(0.0, 1 - u ** 2.6) ** (1 / 2.6)
    u = (t - c) / (1 - c)
    return max(0.0, 1 - u * u) ** 0.45 * (1 - 0.22 * u)


def head_radius(t):
    if HEAD_R <= 0:
        return 0.0
    q = (t - HEAD_T) / HEAD_HALF_T
    return HEAD_R * math.sqrt(max(0.0, 1 - q * q))


def egg_radius(t):
    if HEAD_R <= 0:
        return body_radius(t)
    return smooth_max(body_radius(t), head_radius(t), HEAD_BLEND)


def body_point(d):
    x, y, z = d
    t = (z + 1) / 2
    h = math.hypot(x, y)
    hx, hy = (x / h, y / h) if h > 1e-9 else (0.0, 0.0)
    r = egg_radius(t)
    depth = D_BACK + (D_FRONT - D_BACK) * smoothstep(0.5, -0.5, hy)
    # the hunch: the upper half leans forward, the back stays rounded
    lean = -LEAN * smoothstep(0.5, 0.9, t)
    return Vector((W * r * hx, depth * r * hy + lean, Z0 + H * t))


# The belly is painted on the body, not a separate piece. As on the 2D puppet
# (Mascot2D/PenguinPuppet.tsx BELLY): a narrow white strip starts right under the
# beak (its tip hides behind it), widens down the chest into a big belly that
# covers most of his front low down, and carries on under the body there, so its
# lower end is never seen. BELLY_PROFILE: the half angle it covers around the
# body at each height t, taken off the 2D outline (its width as a share of the
# body's, turned into an angle).
BELLY_PROFILE = ((0.0, 52), (0.30, 52), (0.42, 44), (0.52, 37), (0.62, 31), (0.72, 25),
                 (0.80, 19), (0.85, 14), (0.875, 9), (0.89, 5))
BELLY_TOP_T = 0.90              # the tip: just under the beak (NOSE_T 0.905), behind it
BELLY_RAISE = 0.022             # how far the belly stands out of the body
STRIPE_W = 0.02                 # half width of the yellow line
BELLY_PACK = 4.0                # distance scale when packed into a colour channel


def belly_half_angle(t):
    """The belly's half angle (radians) around the body at height t; 0 above its tip."""
    if t >= BELLY_TOP_T:
        return 0.0
    pts = BELLY_PROFILE + ((BELLY_TOP_T, 0),)
    for (t0, a0), (t1, a1) in zip(pts, pts[1:]):
        if t <= t1:
            k = 0.0 if t1 == t0 else (t - t0) / (t1 - t0)
            return math.radians(a0 + (a1 - a0) * max(0.0, k))
    return 0.0


def belly_distance(hx, hy, t):
    """Approximate signed distance (scene units) to the belly edge; negative inside."""
    phi = abs(math.atan2(hx, -hy))
    r_h = 0.5 * (W + D_FRONT) * max(egg_radius(t), 0.05)
    up = (t - BELLY_TOP_T) * H                      # to the tip, straight up
    if t >= BELLY_TOP_T:
        return math.hypot(phi * r_h, up)
    side = (phi - belly_half_angle(t)) * r_h        # to the nearest side edge
    return max(side, up)


def build_body(coll, mat):
    bm = quad_sphere(32)
    # One float colour attribute carries the belly to the app as well (glTF COLOR_0):
    # R = signed distance to the belly edge, packed as 0.5 + d * BELLY_PACK;
    # G = how strongly the yellow line shows (it fades out under the body).
    col_layer = bm.verts.layers.float_color.new("belly")
    dists = {}
    for vert in bm.verts:
        d = vert.co.normalized()
        t = (d.z + 1) / 2
        h = math.hypot(d.x, d.y)
        hx, hy = (d.x / h, d.y / h) if h > 1e-9 else (0.0, -1.0)
        dist = belly_distance(hx, hy, t)
        dists[vert.index] = dist
        packed = max(0.0, min(1.0, 0.5 + dist * BELLY_PACK))
        vert[col_layer] = (packed, smoothstep(0.05, 0.16, t), 0.0, 1.0)
        vert.co = body_point(d)
    bm.normal_update()
    for vert in bm.verts:
        vert.co += vert.normal * BELLY_RAISE * smoothstep(0.0, 0.07, -dists[vert.index])
    ob = mesh_object("Body", bm, mat, coll, subsurf=2)
    attrs = ob.data.color_attributes
    attrs.active_color = attrs["belly"]
    attrs.render_color_index = attrs.active_color_index
    return ob


def make_caster(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    tree = BVHTree.FromObject(ob, dg)

    def cast(origin, direction):
        loc, normal, _i, _d = tree.ray_cast(Vector(origin), Vector(direction).normalized())
        if loc is None:
            raise RuntimeError(f"ray from {origin} missed the body")
        return loc, normal.normalized()

    return cast


def zt(t):
    return Z0 + H * t


# ----------------------------------------------------------------------------
# Face: eyes, pupils, nose
# ----------------------------------------------------------------------------
# v2: big tall eyes almost touching, high on the dome; a small beak right under them
# v2's eyes sit ON TOP of the head, not in the face: their lower third sunk into the
# crown, the rest standing above the body's outline (reference-v2/proportions.webp)
EYE_T = 0.85        # (unused in v2: the eyes are placed by EYE_Z, not cast onto the face)
EYE_X = 0.235       # a little apart, as on the 2D puppet (they were nearly touching at 0.205)
EYE_Y = -0.13       # forward of the crown's middle (v3: from -0.1)
EYE_Z = Z0 + H + 0.03   # their centre, at the top of the head (v3: +0.01 first, then +0.06; now a touch lower)
# How the eyes sit: "on" rests each on top of the head, lifted just clear of it (two balls on his
# head, which the app bounces); "set" leaves them at EYE_Z, sunk a little into the head (the
# version saved as saved/penguin_eyes_set_in_head.glb).
EYE_REST = "set"
EYE_CLEAR = 0.006          # "on": the gap left under each eye
EYE_R = (0.195, 0.145, 0.26)   # big tall ovals; round enough front-to-back for the lids
EYE_SINK = 0.05
NOSE_T = 0.905
NOSE_R = (0.14, 0.095, 0.085)   # a small rounded diamond
NOSE_LEN = 1.25
NOSE_TAPER = 0.72
NOSE_DIP = 24
PUPIL_R = (0.115, 0.038, 0.14)  # big navy pupils
GLINT_R = 0.036                 # the white catch-light in each pupil


def build_face(coll, cast, mats):
    mat_eye, mat_pupil = mats["eye"], mats["pupil"]
    info = {"eye": {}, "pupil": {}}
    for side in (1, -1):
        c = Vector((side * EYE_X, EYE_Y, EYE_Z))
        tag = "L" if side > 0 else "R"
        eye = ellipsoid(f"Eye_{tag}", EYE_R, mat_eye, coll, c, cuts=10)
        if EYE_REST == "on":
            # lift it until no part of it is inside the head: under every point of the eye,
            # find the head's surface straight below and keep the eye above it
            bpy.context.view_layer.update()
            mw = eye.matrix_world
            need = -1.0
            for v in eye.data.vertices:
                p = mw @ v.co
                try:
                    hit, _n = cast((p.x, p.y, 5.0), (0, 0, -1))
                except RuntimeError:
                    continue   # past the head's edge: nothing below to clip
                need = max(need, hit.z - p.z)
            if need > -EYE_CLEAR:
                eye.location.z += need + EYE_CLEAR
                c = c + Vector((0, 0, need + EYE_CLEAR))
        # gaze ahead and a little up, a touch towards the nose (the sheet's look)
        g = Vector((-side * 0.06, -1.0, 0.12)).normalized()
        pc = c + Vector((g.x * EYE_R[0], g.y * EYE_R[1], g.z * EYE_R[2])) * 0.93
        pupil = ellipsoid(f"Pupil_{tag}", PUPIL_R, mat_pupil, coll, pc, cuts=8)
        # a white glint, up and out on the pupil, riding the pupil's bone
        ellipsoid(f"Glint_{tag}", (GLINT_R, GLINT_R * 0.5, GLINT_R), mat_eye, coll,
                  pc + Vector((side * 0.034, -0.03, 0.048)), cuts=4)
        info["eye"][tag] = c
        info["pupil"][tag] = pc
    build_beak(coll, cast, mats, info)
    build_brows(coll, cast, mats["brow"], info)
    build_hair(coll, cast, mats["brow"], info)
    build_ears(coll, cast, mats, info)   # v3: dark dots again, pressed flush (v2 hid them in the head's blue)
    build_cheeks(coll, cast, mats["cheek"])
    return info


# Ears: no flaps, just a small flat dot of darker clay on each side of the head,
# pressed in almost flush, where the headphones' cups sit (PHONES_T, y 0.06).
EAR_R = (0.011, 0.055, 0.062)   # depth along the head's normal, then width and height (v3: a little bigger, to show)


# v3 ears: drawn on, like a cartoon's: a black curl on each side of the head, up by the
# eyes and a little forward. It starts as a round dot, curls up over the top, down the
# back and round underneath, and ends in a small rounded tail, open toward his face (the
# user's sketch). A flat stroke laid onto the head's surface point by point, sunk so it
# stands out only a hair: it reads as drawn, not as a shape stuck on.
EAR_T = 0.865      # height on the egg: level with the bottom of the eyes
EAR_Y = -0.07      # forward of the head's middle, toward the face
EAR_SIZE = 0.08    # the curl's outer radius
EAR_INK = 0.02     # the stroke's half width along the curl
EAR_DOT = 0.036    # the dot it starts from, and the tail's round end (radii)
EAR_TAIL = 0.021
EAR_DEPTH = 0.007  # the stroke's half thickness into the head
EAR_PROUD = 0.0015 # how far it stands out of the head


def ear_curl(cast, hit, n, side):
    """The curl's centre line on the head: [(point, half width)], start (the dot) to tail."""
    back = Vector((0, 1, 0))
    t1 = (back - n * back.dot(n)).normalized()    # along the head, backward (away from the face)
    t2 = n.cross(t1).normalized()                 # along the head, upward
    if t2.z < 0:
        t2 = -t2
    pts = []
    steps = 40
    for i in range(steps + 1):
        s = i / steps
        # in the sketch's own frame (x away from the face, y up): from left of the middle, up
        # over the top, down the far side, round the bottom, ending back toward the face
        ang = math.radians(170 - 330 * s)
        rad = EAR_SIZE * (0.3 + 0.7 * smoothstep(0.0, 0.35, s)) * (1.0 - 0.1 * smoothstep(0.75, 1.0, s))
        x, y = rad * math.cos(ang), rad * math.sin(ang) - 0.012
        probe = hit + t1 * x + t2 * y + n * 0.3
        try:
            on, _n = cast(probe, -n)
        except RuntimeError:
            continue
        w = EAR_INK * (1.0 + 0.35 * (1 - smoothstep(0.0, 0.3, s))) * (1.0 - 0.25 * smoothstep(0.7, 1.0, s))
        pts.append((on, w))
    return pts


def ear_mesh(name, pts, n, mat, coll):
    """A flat, round-ended stroke through `pts`, its middle EAR_DEPTH under the surface."""
    bm = bmesh.new()
    seg = 10
    sink = n * (EAR_DEPTH - EAR_PROUD)
    rings = []
    for i, (p, w) in enumerate(pts):
        a = pts[max(0, i - 1)][0]
        b = pts[min(len(pts) - 1, i + 1)][0]
        tang = (b - a).normalized()
        side = n.cross(tang).normalized()
        c = p - sink
        rings.append([bm.verts.new(c + side * (w * math.cos(2 * math.pi * k / seg)) + n * (EAR_DEPTH * math.sin(2 * math.pi * k / seg)))
                      for k in range(seg)])
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new((r0[k], r0[(k + 1) % seg], r1[(k + 1) % seg], r1[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    # the round dot it starts from and the tail's round end: flat discs of ink
    for (p, _w), r in ((pts[0], EAR_DOT), (pts[-1], EAR_TAIL)):
        geom = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=8, radius=1.0)
        q = Vector((1, 0, 0)).rotation_difference(n).to_matrix()
        for v in geom["verts"]:
            v.co = (p - sink) + q @ Vector((v.co.x * EAR_DEPTH, v.co.y * r, v.co.z * r))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return mesh_object(name, bm, mat, coll, subsurf=0)


def build_ears(coll, cast, mats, info):
    info["ear"] = {}
    for side in (1, -1):
        tag = "L" if side > 0 else "R"
        hit, n = cast((side * 5.0, EAR_Y, zt(EAR_T)), (-side, 0, 0))
        ear_mesh(f"Ear_{tag}", ear_curl(cast, hit, n, side), n, mats["earRim"], coll)
        info["ear"][tag] = hit.copy()


CHEEK_X, CHEEK_T = 0.26, 0.865          # just under the eyes' outer halves, either side of the beak
CHEEK_R = (0.012, 0.078, 0.07)         # a flat round blush (thin along the face's normal)


def build_cheeks(coll, cast, mat):
    """Rosy cheeks: soft pink ovals pressed almost flush into the face."""
    for side in (1, -1):
        tag = "L" if side > 0 else "R"
        hit, n = cast((side * CHEEK_X, -5.0, zt(CHEEK_T)), (0, 1, 0))
        ob = ellipsoid(f"Cheek_{tag}", CHEEK_R, mat, coll, hit - n * (CHEEK_R[0] - 0.005), cuts=6)
        ob.rotation_euler = Vector((1, 0, 0)).rotation_difference(n).to_euler("XYZ")


# The beak is the mouth: an upper and a lower half of the red clay carrot, meeting
# on a seam. The lower half hinges at the face and drops open; the facing sides
# are dark (the inside of the mouth), the tongue lies on the lower half, and a
# dark throat on the face fills the back of the gap. Each half is skinned to its
# bone plus two corner bones, which bend the seam up (a smile) or down (a frown).
BEAK_SEAM = -0.012    # the seam's height in the beak's frame: the upper half is the bigger one
BEAK_UP_RZ = 0.062    # thickness of the upper half above the seam
BEAK_LOW_RZ = 0.045   # and of the lower half below it
BEAK_LOW_LEN = 0.84   # the lower half is shorter: the upper one overhangs at the tip
BEAK_FLAT = 0.12      # how flat the facing sides are (0 = flat)
BEAK_OUT = 0.05       # how far the beak's centre stands out of the face


def beak_half(name, upper, mats, coll):
    rx, ry, _ = NOSE_R
    rz = BEAK_UP_RZ if upper else BEAK_LOW_RZ
    length = NOSE_LEN * (1.0 if upper else BEAK_LOW_LEN)
    bm = quad_sphere(12)
    for v in bm.verts:
        x, y, z = v.co.x * rx * (1.0 if upper else 0.94), v.co.y * ry, v.co.z * rz
        if (z < 0) if upper else (z > 0):
            z *= BEAK_FLAT                      # the facing side: nearly flat
        if y < 0:                               # drawn out to a rounded point
            k = min(1.0, -y / ry)
            f = 1.0 - NOSE_TAPER * k ** 1.4
            x, y, z = x * f, y * length, z * f
        # sit on the seam, with a hair of a gap so the two never fight for one surface
        shift = rz * BEAK_FLAT + 0.001
        v.co = Vector((x, y, BEAK_SEAM + (z + shift if upper else z - shift)))
    bm.normal_update()
    ob = mesh_object(name, bm, mats["nose"], coll, subsurf=1)
    ob.data.materials.append(mats["mouth"])
    for poly in ob.data.polygons:   # the side facing the other half is the inside of the mouth
        nz = poly.normal.z
        if (nz < -0.6) if upper else (nz > 0.6):
            poly.material_index = 1
    return ob


# Nostrils: two small dark dots pressed into the top of the upper beak near its base, a
# little apart, flush with it (they ride the beak's bone).
NOSTRIL_R = (0.004, 0.014, 0.009)   # depth along the beak's surface normal, then width and length
NOSTRIL_X = 0.036
NOSTRIL_BACK = -0.045               # along the beak from its base (forward is -Y)


def build_nostrils(coll, mat):
    bpy.context.view_layer.update()
    beak = bpy.data.objects["Nose"]
    on_beak = make_caster(beak)   # works in the beak's own frame (the caster's tree is built there)
    for side in (1, -1):
        tag = "L" if side > 0 else "R"
        hit_l, n_l = on_beak((side * NOSTRIL_X, NOSTRIL_BACK, 0.5), (0, 0, -1))
        hit = beak.matrix_world @ hit_l
        n = (beak.matrix_world.to_3x3() @ n_l).normalized()
        ob = ellipsoid(f"Nostril_{tag}", NOSTRIL_R, mat, coll, hit - n * (NOSTRIL_R[0] - 0.0015), cuts=4)
        # flat against the beak, the long way along it, toed out a touch
        q = Vector((1, 0, 0)).rotation_difference(n)
        ob.rotation_euler = (q @ Euler((math.radians(side * 12), 0, 0)).to_quaternion()).to_euler("XYZ")


def build_beak(coll, cast, mats, info):
    loc, n = cast((0.0, -5.0, zt(NOSE_T)), (0, 1, 0))
    origin = loc + n * BEAK_OUT
    rot = Euler((math.radians(NOSE_DIP), 0, 0))
    to_world = lambda p: origin + rot.to_matrix() @ Vector(p)  # noqa: E731
    for name, upper in (("Nose", True), ("BeakLow", False)):
        ob = beak_half(name, upper, mats, coll)
        ob.location = origin
        ob.rotation_euler = rot
    rx, ry, _ = NOSE_R
    build_nostrils(coll, mats["nostril"])
    info["nose"] = origin.copy()
    info["beak_rot"] = rot.to_matrix()
    info["hinge"] = to_world((0, ry * 0.5, BEAK_SEAM))          # inside the face, at the back of the seam
    info["beak_corner"] = {tag: to_world((side * rx * 0.8, 0.02, BEAK_SEAM))
                           for tag, side in (("L", 1), ("R", -1))}
    # the tongue lies on the lower half's floor, its back under the hinge
    tongue_c = to_world((0, -0.022, BEAK_SEAM - 0.004))
    info["tongue_rest"] = tongue_c
    ellipsoid("Tongue", (0.045, 0.062, 0.016), mats["tongue"], coll, tongue_c, rotation=rot, cuts=8)
    # the throat: a dark oval on the face behind the seam, covered by the beak's root when shut
    throat = to_world((0, BEAK_OUT * 0.92, BEAK_SEAM - 0.006))
    ellipsoid("Mouth", (0.056, 0.02, 0.034), mats["mouth"], coll, throat, rotation=rot, cuts=8, subsurf=0)


# A tuft of hair: three little coils of the brows' clay on top of the head, in front
# of where the headphones' band goes, the middle one tallest and curling forward.
HAIR_Y = -0.11        # where on top of the head (forward of the middle)
HAIR = ()             # v2 has no tuft (v1: three coils of (x, height, curl, lean, thickness))


def build_hair(coll, cast, mat, info):
    names = []
    for i, (dx, h, curl, lean, r) in enumerate(HAIR):
        top, n = cast((dx, HAIR_Y, 5.0), (0, 0, -1))

        def deform(co, h=h, curl=curl, lean=lean):
            t = max(0.0, min(1.0, co.z / h))
            f = 1.0 - 0.85 * t ** 1.3                # thins to a soft point
            return Vector((co.x * f + lean * t * t, co.y * f - curl * t * t, co.z))

        bm = quad_sphere(6)
        for v in bm.verts:   # a capsule standing on its base, the bottom third sunk into the head
            v.co = Vector((v.co.x * r, v.co.y * r, (v.co.z + 1) * 0.5 * h * 1.3 - h * 0.3))
            v.co = deform(v.co)
        ob = mesh_object(f"Hair_{'CLR'[i]}", bm, mat, coll, subsurf=1)
        ob.location = top
        ob.rotation_euler = Vector((0, 0, 1)).rotation_difference(n).to_euler("XYZ")
        names.append(ob.name)
    info["hair"] = names


# Eyebrows: a short rolled coil of darker clay pressed onto the forehead over each
# eye, arched in the middle and thinning to its ends.
BROW_T = 0.968        # height on the body: on the dome, just over the eyes
BROW_X = 0.2          # out from the middle (the eyes sit at EYE_X)
BROW_R = (0.14, 0.022, 0.024)    # half length, depth, thickness: a thin arc
BROW_ARCH = 0.03      # how much the middle stands above the ends
BROW_SINK = 0.016     # pressed this far into the head
BROW_GAP = 0.035      # v2: how far the brow floats above the top of its eye
BROW_DROOP = 7        # degrees the outer end sits lower than the inner one


def build_brows(coll, cast, mat, info):
    info["brow"], info["brow_up"] = {}, {}
    rx = BROW_R[0]

    def deform(co):
        u = co.x / rx
        f = 1.0 - 0.45 * u * u                     # thinner towards the ends
        return Vector((co.x, co.y * f + 0.012 * u * u, co.z * f + BROW_ARCH * (1 - u * u)))

    for side in (1, -1):
        tag = "L" if side > 0 else "R"
        # v2: over the top of the eye, not on the face: just above the eyeball, facing forward and up
        ec = info["eye"]["L" if side > 0 else "R"]
        n = Vector((0, -0.75, 0.66)).normalized()
        loc = ec + Vector((side * 0.012, -0.03, EYE_R[2] + BROW_GAP)) + n * BROW_SINK
        # the coil's own -Y faces out of the head, its X runs along the brow
        q = Vector((0, -1, 0)).rotation_difference(n)
        droop = Euler((0, math.radians(side * BROW_DROOP), 0)).to_quaternion()
        ob = ellipsoid(f"Brow_{tag}", BROW_R, mat, coll, loc - n * BROW_SINK + n * BROW_R[1],
                       cuts=8, deform=deform)
        ob.rotation_euler = (q @ droop).to_euler("XYZ")
        up = Vector((0, 0, 1))
        info["brow"][tag] = (ob.location.copy(), n.copy())
        info["brow_up"][tag] = (up - n * up.dot(n)).normalized()   # up the forehead, along its surface


# ----------------------------------------------------------------------------
# Flippers, legs, feet, tail
# ----------------------------------------------------------------------------
FLIPPER_T = 0.56    # the flippers' root, as a share of the body's height (v1: 0.48)
FLIPPER_R = (0.085, 0.19, 0.4)
FOOT_R = (0.245, 0.43, 0.14)   # the old round paddle's radii: the webbed foot keeps its footprint
LEG_R = (0.075, 0.075, 0.12)   # v2: short, hidden under the body
WEB_T = 0.045                  # the webbing's thickness
TOES = ((-0.30, -0.35), (0.0, -0.43), (0.30, -0.35))   # toe tips, foot-local (toes point -Y)
HEEL = (0.0, 0.31, 0.11)       # heel centre (x, y) and radius
PADDLE_R = (0.21, 0.3, 0.09)  # (v2's first feet, round paddles; unused)
FOOT_X, FOOT_Y = 0.31, -0.26   # where the round paddles sat: the wardrobe's shoes still go there (to refit)
# The feet as on the 2D puppet: big flat slabs, toes turned well out, reaching past
# his sides. The ankle (under the leg) is the foot's origin and the bones' root;
# the foot runs FOOT_BACK behind it and FOOT_AHEAD ahead of it, along FOOT_TURN
# from straight ahead. penguin_rig.py builds the foot and toe bones along it.
FOOT_ANKLE = (0.27, -0.17)     # x (each side) and y of the ankle
FOOT_TURN = math.radians(42)   # toes turned out from straight ahead
FOOT_BACK = 0.10
FOOT_AHEAD = 0.62
FOOT_HALF_W = (0.125, 0.175)   # half width at the heel and at the toes
FOOT_T = 0.125                # thickness
FOOT_BALL = 0.36               # where the toe bone takes over, ahead of the ankle


# Foot experiments (mascot-preview shows them side by side). The feet above are the
# first slabs (saved as saved/penguin_before_feet_experiment.glb); since 2026-12-13 the
# penguin has the small round ones, so they are the default here. FEET=slab brings the
# first ones back, FEET=big the bigger, wider-apart ones.
#   round (default): smaller, shorter and rounder, a little less turned out
#   slab:  the first slabs, as above
#   big:   1.5 times as far apart, set back toward the middle under him, longer and wider
FEET = os.environ.get("FEET", "round")
if FEET == "big":
    FOOT_ANKLE = (0.27 * 1.5, -0.06)
    FOOT_BACK = 0.14
    FOOT_AHEAD = 0.74
    FOOT_HALF_W = (0.15, 0.215)
    FOOT_T = 0.13
elif FEET == "round":
    FOOT_TURN = math.radians(30)
    FOOT_BACK = 0.12
    FOOT_AHEAD = 0.34
    FOOT_HALF_W = (0.16, 0.19)
    FOOT_T = 0.12
    FOOT_BALL = 0.2


def foot_dir(side):
    """Unit vector (x, y) the toes point along, for a side (+1 his left, -1 his right)."""
    return (side * math.sin(FOOT_TURN), -math.cos(FOOT_TURN))


def flipper_deform(co):
    rx, ry, rz = FLIPPER_R
    if co.z < 0:   # taper towards a sharp tip
        k = (-co.z / rz) ** 1.5
        f = 1.0 - 0.82 * k
        co = Vector((co.x * f, co.y * f, co.z))
    co.z -= 0.2    # pivot near the root, not the middle
    return co


def build_limbs(coll, cast, mat_body, mat_feet):
    info = {"flipper": {}}
    for side in (1, -1):
        tag = "L" if side > 0 else "R"
        loc, n = cast((side * 5.0, -0.12, zt(FLIPPER_T)), (-side, 0, 0))
        pivot = loc - n * 0.03
        info["flipper"][tag] = pivot.copy()
        fl = ellipsoid(f"Flipper_{tag}", FLIPPER_R, mat_body, coll, pivot,
                       rotation=(math.radians(-10), math.radians(-side * 19), math.radians(side * 8)),
                       cuts=10, deform=flipper_deform)

        # v3: no legs. The feet go their own way under him (the walk carries them far from
        # the body), and the orange stubs that joined them showed under his belly.

        foot = slab_foot(f"Foot_{tag}", mat_feet, coll)
        foot.location = (side * FOOT_ANKLE[0], FOOT_ANKLE[1], 0.0)
        foot.rotation_euler = Euler((0, 0, side * FOOT_TURN))

    loc, n = cast((0.0, 5.0, zt(0.13)), (0, -1, 0))
    tail = ellipsoid("Tail", (0.085, 0.09, 0.075), mat_body, coll, loc + n * 0.035,
                     rotation=(math.radians(25), 0, 0), cuts=8)
    info["tail"] = tail.location.copy()
    return info


def slab_foot(name, mat, coll):
    """The 2D puppet's foot in 3D: a long flat slab, round at both ends and wider at
    the toes, its top a gentle dome, its sole flat. Foot-local: the ankle at the
    origin, the sole at z 0, the toes towards -Y."""
    rings, seg = 20, 28
    outline = []
    for i in range(rings + 1):
        u = i / rings                                         # 0 heel .. 1 toes
        y = FOOT_BACK - u * (FOOT_BACK + FOOT_AHEAD)
        w = FOOT_HALF_W[0] + (FOOT_HALF_W[1] - FOOT_HALF_W[0]) * smoothstep(0.0, 0.8, u)
        # rounded ends: within one half-width of either end the outline closes like a circle
        length = FOOT_BACK + FOOT_AHEAD
        end = min(u, 1 - u) * length
        if end < w:
            w *= math.sqrt(max(0.0, 1 - (1 - end / w) ** 2))
        outline.append((y, max(w, 0.004)))
    bm = bmesh.new()
    grid = []
    for y, w in outline:
        row = []
        for j in range(seg):
            a = 2 * math.pi * j / seg
            cx, cz = math.cos(a), math.sin(a)
            x = w * cx
            # the top domes a little, the sides stand up, the sole is flat
            z = FOOT_T * (0.5 + 0.5 * (abs(cz) ** 0.6) * (1 if cz > 0 else -1))
            z = max(z, 0.0) + (0.012 * (1 - abs(cx)) if cz > 0 else 0.0)
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for i in range(rings):
        for j in range(seg):
            a, b = grid[i][j], grid[i][(j + 1) % seg]
            c, d = grid[i + 1][(j + 1) % seg], grid[i + 1][j]
            bm.faces.new((a, b, c, d))
    bm.faces.new(list(reversed(grid[0])))
    bm.faces.new(grid[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return mesh_object(name, bm, mat, coll, subsurf=1)


def paddle_foot(name, mat, coll):
    """v2's foot: a flat rounded paddle, a little wider at the toes. Foot-local like
    webbed_foot: the sole at z 0, the toes towards -Y, the heel at +Y."""
    rx, ry, rz = PADDLE_R
    bm = quad_sphere(10)
    for v in bm.verts:
        x, y, z = v.co
        z = z * rz if z > 0 else z * rz * 0.25        # a flat sole
        x *= rx * (1.0 + 0.18 * max(0.0, -y))          # wider at the toes
        v.co = Vector((x, y * ry - 0.06, z + rz * 0.25))
    bm.normal_update()
    return mesh_object(name, bm, mat, coll, subsurf=1)


def webbed_foot(name, mat, coll):
    """A cartoon duck's foot: a flat webbed paddle fanning out from a narrow heel to three
    toes, the webbing scalloped back between them, a raised ridge running along each toe.
    Faceted, not round: straight sides, crisp toe corners, only a small bevel on the edges.
    Foot-local: the sole at z 0, the toes towards -Y, the heel at +Y."""
    hx, hy, hr = HEEL
    pts = []
    # round heel, from its right side over the back to its left side
    for k in range(9):
        th = math.pi * k / 8
        pts.append((hr * math.cos(th), hy + hr * math.sin(th)))
    # the left edge runs straight down to the left toe; scallops between the toes; the
    # right edge back up to the heel (the outline goes anticlockwise seen from above)
    tips = sorted(TOES)
    for i, (x, y) in enumerate(tips):
        pts.append((x, y))
        if i + 1 < len(tips):
            nx, ny = tips[i + 1]
            for k in range(1, 6):
                t = k / 6
                mx, my = x + (nx - x) * t, y + (ny - y) * t
                pts.append((mx, my + 0.11 * math.sin(math.pi * t)))   # bows back between the toes
    bm = bmesh.new()
    verts = [bm.verts.new((x, y, 0.0)) for x, y in pts]
    face = bm.faces.new(verts)
    face.normal_update()
    if face.normal.z > 0:
        bmesh.ops.reverse_faces(bm, faces=[face])   # the sole faces down
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    top = [v for v in ext["geom"] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=Vector((0, 0, WEB_T)), verts=top)
    # bevel only the slab's real edges (before anything else adds geometry)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.012, segments=2, affect="EDGES",
                    clamp_overlap=True)
    # a ridge along each toe, from the heel's front out to the tip: flattened, tapered,
    # squared off (6 sides), so the foot reads in 3D from every angle
    for x, y in TOES:
        a = Vector((x * 0.15, hy - 0.06, WEB_T))
        b = Vector((x * 0.93, y + 0.03, WEB_T))
        ridge(bm, a, b, 0.055, 0.026, 0.55)
    # a heel pad where the leg lands
    ridge(bm, Vector((0, hy + 0.02, WEB_T)), Vector((0, hy - 0.10, WEB_T)), 0.085, 0.07, 0.6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return mesh_object(name, bm, mat, coll, subsurf=0)


def ridge(bm, a, b, r0, r1, flat, sides=6, rings=6):
    """A tapered, flattened six-sided bar from a to b (lying on the foot), capped both ends."""
    axis = (b - a)
    t = axis.normalized()
    u = t.cross(Vector((0, 0, 1))).normalized()
    v = Vector((0, 0, 1))
    loops = []
    for i in range(rings + 1):
        k = i / rings
        c = a + axis * k
        r = r0 + (r1 - r0) * k
        loops.append([bm.verts.new(c + u * (r * math.cos(2 * math.pi * j / sides + math.pi / sides))
                                   + v * (r * flat * math.sin(2 * math.pi * j / sides + math.pi / sides)))
                      for j in range(sides)])
    for l0, l1 in zip(loops, loops[1:]):
        for j in range(sides):
            bm.faces.new((l0[j], l0[(j + 1) % sides], l1[(j + 1) % sides], l1[j]))
    bm.faces.new(list(reversed(loops[0])))
    bm.faces.new(loops[-1])


# ----------------------------------------------------------------------------
# Props, hidden unless a scene asks for them: headphones and a phone.
# Rigid parts named prop_*; the rig hangs them on their bones (headphones on
# the head, the phone on the right flipper, the side the app's camera sees),
# and the app shows them per scene (Mascot's `wear`).
# ----------------------------------------------------------------------------
def tube(name, points, radius, mat, coll, ring=10, subsurf=1):
    """A round tube along a polyline of Vectors (open ends capped flat)."""
    bm = bmesh.new()
    rings = []
    for i, p in enumerate(points):
        a = points[max(i - 1, 0)]
        b = points[min(i + 1, len(points) - 1)]
        t = (b - a).normalized()
        u = t.cross(Vector((0, 1, 0)))
        if u.length < 1e-4:
            u = t.cross(Vector((1, 0, 0)))
        u.normalize()
        v = t.cross(u).normalized()
        rings.append([bm.verts.new(p + (u * math.cos(k * 2 * math.pi / ring) + v * math.sin(k * 2 * math.pi / ring)) * radius)
                      for k in range(ring)])
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(ring):
            bm.faces.new((r0[k], r0[(k + 1) % ring], r1[(k + 1) % ring], r1[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_object(name, bm, mat, coll, subsurf)


def rounded_box(name, size, loc, mat, coll, bevel=0.02, rotation=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=3, affect="EDGES")
    ob = mesh_object(name, bm, mat, coll, subsurf=0)
    ob.location = loc
    ob.rotation_euler = Euler(rotation)
    return ob


PHONES_T = 0.80   # the cups' height on the head, as a share of the egg (the eyes are at 0.83)


CUP_R, CUP_D = 0.26, 0.19    # headphone cup radius and depth


def build_props(coll, cast, info):
    gear = clay_material("Clay.Gear", "#F3F6FA", rough=0.55, sss=0.05, sheen=0.2, bump=0.15)
    accent = clay_material("Clay.GearAccent", "#7FC3EA", rough=0.6, sss=0.05, sheen=0.2, bump=0.15)
    shell = gloss_material("Gloss.Phone", "#1F2A44", rough=0.25)
    screen = clay_material("Glow.Screen", "#A6E3FF", rough=0.3, sss=0.0, sheen=0.0, bump=0.0)
    props = []

    # headphones: a cup on each side of the head, a band over the top
    z = zt(PHONES_T)
    y = 0.06
    sides = {}
    for side in (1, -1):
        hit, n = cast((side * 5.0, y, z), (-side, 0, 0))
        # big cushioned cups (the user wanted them much bigger): the inner face sits on the head
        c = hit + Vector((side * (CUP_D / 2 + 0.005), 0, 0))
        sides[side] = c
        tag = "L" if side > 0 else "R"
        cup = cylinder_x(f"prop_headphones_cup_{tag}", CUP_R, CUP_D, c, accent, coll)
        cap = cylinder_x(f"prop_headphones_cap_{tag}", CUP_R * 0.74, 0.06,
                         c + Vector((side * (CUP_D / 2 + 0.025), 0, 0)), gear, coll)
        props += [cup, cap]
    top, _n = cast((0.0, y, 5.0), (0, 0, -1))
    a = abs(sides[1].x) + 0.03
    b = top.z - z + 0.21          # stands well off the head
    arc = [Vector((a * math.cos(th), y, z + b * math.sin(th))) for th in [math.pi * k / 18 for k in range(19)]]
    props.append(tube("prop_headphones_band", arc, 0.085, gear, coll))

    # the phone, along the right flipper near its tip, screen facing forward (the clip swings it up to the eyes)
    piv = info["flipper"]["R"]
    tip = piv + Vector((-0.06, -0.03, -0.34))
    c = piv + (tip - piv) * 0.85 + Vector((0.02, -0.11, 0.0))
    props.append(rounded_box("prop_phone_body", (0.24, 0.035, 0.40), c, shell, coll, bevel=0.03))
    props.append(rounded_box("prop_phone_screen", (0.205, 0.008, 0.34), c + Vector((0, -0.021, 0)), screen, coll, bevel=0.015))
    props += build_glass(coll, info)
    for ob in props:
        ob.hide_render = True    # hidden in every render unless a view shows them
    return props


GLASS_R, GLASS_H = 0.16, 0.44   # the glass's top radius and height (1.5x: it read too small next to the logo's glass)
MILK_FILL = 0.78                 # how full it starts


def glass_material(name, hexcol, alpha):
    """See-through clay-glass (the app swaps in its own material by name)."""
    m = gloss_material(name, hexcol, rough=0.18)
    m.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = alpha
    m.surface_render_method = "BLENDED"
    return m


def build_glass(coll, info):
    """The glass of milk from the logo (HeroMark): pale-blue walls, a dark-blue rim, white
    milk. Held upright in the right flipper near its tip; the "drink" clip brings it up.
    The milk's origin is its bottom, so the app drains it by scaling its height."""
    walls = glass_material("Glass.Walls", "#E2F1FA", 0.42)
    rim_m = clay_material("Clay.GlassRim", "#1E4F7A", rough=0.5, sss=0.03, sheen=0.1, bump=0.1)
    milk_m = clay_material("Clay.Milk", "#FFFFFF", rough=0.45, sss=0.25, sheen=0.1, bump=0.05)
    piv = info["flipper"]["R"]
    tip = piv + Vector((-0.06, -0.03, -0.34))
    base = piv + (tip - piv) * 0.86 + Vector((0.0, -0.12, -0.08))   # bottom centre of the glass
    r0 = GLASS_R * 0.82                                            # tapers in to the foot

    # walls: an open-topped tapered cup with a little thickness
    bm = bmesh.new()
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=28,
                                radius1=r0, radius2=GLASS_R, depth=GLASS_H)
    bmesh.ops.translate(bm, vec=Vector((0, 0, GLASS_H / 2)), verts=bm.verts)
    top = [f for f in bm.faces if f.normal.z > 0.9]
    bmesh.ops.delete(bm, geom=top, context="FACES_ONLY")
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=0.008)
    body = mesh_object("prop_glass_body", bm, walls, coll, subsurf=0)
    body.location = base

    # the rim: a dark-blue ring around the lip
    ring = []
    for k in range(29):
        th = 2 * math.pi * k / 28
        ring.append(Vector((GLASS_R * math.cos(th), GLASS_R * math.sin(th), GLASS_H)))
    rim = tube("prop_glass_rim", ring, 0.011, rim_m, coll, ring=8, subsurf=0)
    rim.location = base

    # milk: a solid column with its origin at the bottom
    h = GLASS_H * MILK_FILL
    r1 = r0 + (GLASS_R - r0) * MILK_FILL
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=28,
                          radius1=r0 - 0.012, radius2=r1 - 0.012, depth=h - 0.012)
    bmesh.ops.translate(bm, vec=Vector((0, 0, (h - 0.012) / 2 + 0.012)), verts=bm.verts)
    milk = mesh_object("prop_glass_milk", bm, milk_m, coll, subsurf=0)
    milk.location = base
    return [body, rim, milk]


def cylinder_x(name, r, depth, loc, mat, coll, verts=24):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r, depth=depth)
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if not e.is_manifold or True], offset=min(r, depth) * 0.25,
                    segments=2, affect="EDGES")
    ob = mesh_object(name, bm, mat, coll, subsurf=0)
    ob.location = loc
    ob.rotation_euler = Euler((0, math.pi / 2, 0))
    return ob


def build_penguin():
    coll = bpy.data.collections.new("Penguin")
    bpy.context.scene.collection.children.link(coll)
    mats = {
        "body": clay_material("Clay.Body", COLORS["body"], sheen=0.65, bump=0.18, belly=True),
        "blue": clay_material("Clay.Blue", COLORS["body"], sheen=0.65, bump=0.18),
        "nose": clay_material("Clay.Nose", COLORS["nose"], rough=0.62, sss=0.04, sheen=0.08),
        "feet": clay_material("Clay.Feet", COLORS["feet"], sss=0.18),
        "eye": clay_material("Clay.Eye", COLORS["eye"], rough=0.45, sss=0.1, sheen=0.1, bump=0.08),
        "pupil": gloss_material("Gloss.Pupil", COLORS["pupil"]),
        "brow": clay_material("Clay.Brow", COLORS["brow"], rough=0.85, sss=0.05),
        "mouth": gloss_material("Gloss.Mouth", "#5A1020", rough=0.35),
        "tongue": clay_material("Clay.Tongue", "#EC6A82", rough=0.5, sss=0.2, bump=0.15),
        "cheek": clay_material("Clay.Cheek", "#F49AB4", rough=0.7, sss=0.25, sheen=0.3, bump=0.2),
        "ear": clay_material("Clay.Ear", "#16203F", rough=0.85, sss=0.05),
        "earRim": clay_material("Clay.EarRim", "#141414", rough=0.9, sss=0.0),
        "earHole": clay_material("Clay.EarHole", "#06080E", rough=0.9, sss=0.0),
        "nostril": clay_material("Clay.Nostril", "#6E3A0C", rough=0.8, sss=0.05),
    }
    body = build_body(coll, mats["body"])
    cast = make_caster(body)
    info = build_face(coll, cast, mats)
    info.update(build_limbs(coll, cast, mats["blue"], mats["feet"]))
    info["props"] = [ob.name for ob in build_props(coll, cast, info)]
    info["wear"] = [ob.name for ob in penguin_wardrobe.build_wardrobe(coll, cast, info)]
    return coll, info, mats


# ----------------------------------------------------------------------------
# Stage, lights, cameras, rendering
# ----------------------------------------------------------------------------
def setup_stage(samples):
    scene = bpy.context.scene
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = lin(COLORS["sky"])
    bg.inputs["Strength"].default_value = 0.55
    wn, wl = world.node_tree.nodes, world.node_tree.links
    backdrop = wn.new("ShaderNodeBackground")
    backdrop.inputs["Color"].default_value = lin("#EAF1F8")
    lp = wn.new("ShaderNodeLightPath")
    mix = wn.new("ShaderNodeMixShader")
    wl.new(lp.outputs["Is Camera Ray"], mix.inputs[0])
    wl.new(bg.outputs[0], mix.inputs[1])
    wl.new(backdrop.outputs[0], mix.inputs[2])
    wl.new(mix.outputs[0], wn["World Output"].inputs["Surface"])

    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=400)
    floor = mesh_object("Floor", bm, plain_material("Snow", COLORS["snow"]), scene.collection, subsurf=0)
    floor.is_shadow_catcher = True   # only the shadows show, over the backdrop colour

    key = bpy.data.objects.new("Key", bpy.data.lights.new("Key", "SUN"))
    key.data.energy = 2.8
    key.data.angle = math.radians(22)
    key.rotation_euler = Euler((math.radians(48), 0, math.radians(-32)))
    rim = bpy.data.objects.new("Rim", bpy.data.lights.new("Rim", "SUN"))
    rim.data.energy = 1.6
    rim.data.angle = math.radians(10)
    rim.rotation_euler = Euler((math.radians(-58), 0, math.radians(-40)))
    for ob in (key, rim):
        scene.collection.objects.link(ob)

    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    # NO_DENOISE=1: the denoiser needs more memory than a busy machine may have (more samples instead)
    scene.cycles.use_denoising = not os.environ.get("NO_DENOISE")
    try:
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.exposure = -0.15
    except TypeError:
        pass
    pick_device(scene)
    return floor


def pick_device(scene):
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for dev_type in ("OPTIX", "CUDA", "HIP", "ONEAPI"):
        try:
            prefs.compute_device_type = dev_type
            prefs.get_devices()
        except TypeError:
            continue
        devs = [d for d in prefs.devices if d.type == dev_type]
        if devs:
            for d in devs:
                d.use = True
            scene.cycles.device = "GPU"
            print("Cycles device:", dev_type, [d.name for d in devs])
            return
    scene.cycles.device = "CPU"
    print("Cycles device: CPU")


def look_at(cam, target):
    direction = Vector(target) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def render(path, res, scale):
    scene = bpy.context.scene
    scene.render.resolution_x = int(res[0] * scale)
    scene.render.resolution_y = int(res[1] * scale)
    scene.render.resolution_percentage = 100
    scene.render.filepath = path
    t = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"rendered {path} in {time.time() - t:.1f}s")


def turnaround(coll, out, scale):
    """Five orthographic views like the sheet: 3/4 front, front, side, 3/4 back, back."""
    scene = bpy.context.scene
    coll_layer = scene.view_layers[0].layer_collection.children[coll.name]
    coll_layer.exclude = True
    instances = []
    for i, angle in enumerate((-35, 0, 90, 145, 180)):
        inst = bpy.data.objects.new(f"View{i}", None)
        inst.instance_type = "COLLECTION"
        inst.instance_collection = coll
        inst.location = ((i - 2) * 2.05, 0, 0)
        inst.rotation_euler = Euler((0, 0, math.radians(angle)))
        scene.collection.objects.link(inst)
        instances.append(inst)

    cam_data = bpy.data.cameras.new("TurnCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 10.6
    cam = bpy.data.objects.new("TurnCam", cam_data)
    scene.collection.objects.link(cam)
    target = Vector((0, 0, 1.25))
    tilt = math.radians(6)
    cam.location = target + Vector((0, -30 * math.cos(tilt), 30 * math.sin(tilt)))
    look_at(cam, target)
    scene.camera = cam
    render(os.path.join(out, "turnaround.png"), (2600, 780), scale)

    for inst in instances:
        bpy.data.objects.remove(inst)
    coll_layer.exclude = False


def show_look(items):
    """Show exactly these wardrobe items (bare feet hidden under shoes)."""
    shoes = any(i in penguin_wardrobe.SHOES for i in items)
    for ob in bpy.data.objects:
        if ob.name.startswith("wear_"):
            ob.hide_render = ob.name.split("_")[1] not in items
    for foot in ("Foot_L", "Foot_R"):
        bpy.data.objects[foot].hide_render = shoes


def wardrobe_sheet(coll, out, scale):
    """One strip per look (3/4 front, side, 3/4 back), every hat, shoe and outfit at least once."""
    W_ = penguin_wardrobe
    n = max(len(W_.HATS), len(W_.SHOES), len(W_.OUTFITS))
    looks = [(W_.HATS[i % len(W_.HATS)], W_.SHOES[i % len(W_.SHOES)], W_.OUTFITS[i % len(W_.OUTFITS)])
             for i in range(n)]
    scene = bpy.context.scene
    coll_layer = scene.view_layers[0].layer_collection.children[coll.name]
    coll_layer.exclude = True
    instances = []
    for i, angle in enumerate((-35, 90, 155)):
        inst = bpy.data.objects.new(f"WView{i}", None)
        inst.instance_type = "COLLECTION"
        inst.instance_collection = coll
        inst.location = ((i - 1) * 2.1, 0, 0)
        inst.rotation_euler = Euler((0, 0, math.radians(angle)))
        scene.collection.objects.link(inst)
        instances.append(inst)
    cam_data = bpy.data.cameras.new("WardCam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 6.6
    cam = bpy.data.objects.new("WardCam", cam_data)
    scene.collection.objects.link(cam)
    target = Vector((0, 0, 1.2))
    tilt = math.radians(8)
    cam.location = target + Vector((0, -30 * math.cos(tilt), 30 * math.sin(tilt)))
    look_at(cam, target)
    scene.camera = cam
    for i, look in enumerate(looks):
        show_look(look)
        render(os.path.join(out, f"wardrobe_{i}_{'-'.join(look)}.png"), (1050, 540), scale)
    show_look(())
    for inst in instances:
        bpy.data.objects.remove(inst)
    coll_layer.exclude = False


def hero(out, scale):
    scene = bpy.context.scene
    cam_data = bpy.data.cameras.new("HeroCam")
    cam_data.lens = 70
    cam = bpy.data.objects.new("HeroCam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = Vector((-3.4, -7.6, 2.6))
    look_at(cam, (0, 0, 1.25))
    scene.camera = cam
    render(os.path.join(out, "hero.png"), (1100, 1300), scale)


def closeup(out, scale):
    scene = bpy.context.scene
    cam_data = bpy.data.cameras.new("CloseCam")
    cam_data.lens = 85
    cam = bpy.data.objects.new("CloseCam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = Vector((-1.6, -4.2, 2.4))
    look_at(cam, (0, -0.2, 1.75))
    scene.camera = cam
    render(os.path.join(out, "closeup.png"), (1000, 1000), scale)


def main():
    args = parse_args()
    out = os.path.abspath(args.out)
    os.makedirs(out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    t = time.time()
    penguin_rig.M = sys.modules[__name__]
    penguin_wardrobe.M = sys.modules[__name__]
    setup_stage(args.samples)
    coll, info, mats = build_penguin()
    arm = penguin_rig.rig(coll, info, mats)
    penguin_rig.make_actions(arm, info)
    print(f"built in {time.time() - t:.1f}s")
    # Open in Material Preview, not the grey Solid default, so the GUI shows colour.
    for screen in bpy.data.screens:
        for area in screen.areas:
            for space in area.spaces:
                if space.type == 'VIEW_3D':
                    space.shading.type = 'MATERIAL'
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "penguin.blend"))
    if args.glb:
        penguin_rig.export_glb(arm, os.path.abspath(args.glb))
    # PENGUIN_WEAR=beanie,rainboots,scarf shows those wardrobe pieces in the renders
    worn = set(filter(None, os.environ.get("PENGUIN_WEAR", "").split(",")))
    for ob in bpy.data.objects:
        if ob.name.startswith("wear_") and ob.name.split("_")[1] in worn:
            ob.hide_render = False
            if ob.name.startswith("wear_") and ob.name.split("_")[1] in penguin_wardrobe.HATS:
                for hair in ("Hair_C", "Hair_L", "Hair_R"):
                    if hair in bpy.data.objects:
                        bpy.data.objects[hair].hide_render = True
            if ob.name.split("_")[1] in penguin_wardrobe.SHOES:   # shoes hide his bare feet, as in the app
                for foot in ("Foot_L", "Foot_R"):
                    bpy.data.objects[foot].hide_render = True
    views = set(v for v in args.views.split(",") if v)
    if "expressions" in views:
        penguin_rig.expression_sheet(arm, out, args.scale)
    if "actions" in views:
        penguin_rig.action_sheet(arm, out, args.scale)
    if args.still:
        penguin_rig.still(arm, os.path.abspath(args.still))
    if args.still_sit:
        penguin_rig.still(arm, os.path.abspath(args.still_sit), body="sit")
    if args.portraits:
        penguin_wardrobe.portraits(arm, os.path.abspath(args.portraits))
    if args.item_thumbs:
        penguin_wardrobe.item_thumbs(arm, os.path.abspath(args.item_thumbs))
    if args.level_portraits:
        penguin_wardrobe.level_portraits(arm, os.path.abspath(args.level_portraits))
    if "turnaround" in views:
        turnaround(coll, out, args.scale)
    if "wardrobe" in views:
        wardrobe_sheet(coll, out, args.scale)
    if "hero" in views:
        hero(out, args.scale)
    if "closeup" in views:
        closeup(out, args.scale)


if __name__ == "__main__":
    main()
