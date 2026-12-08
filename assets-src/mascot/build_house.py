"""The penguin's house, in the same clay as the penguin.

    blender -b --factory-startup --python build_house.py -- --out renders --views sheet,room
        [--glb ../../src/components/PenguinHouse/house.glb]

Builds the room (a snow-block cut-away: floor, back and left walls, a round
window, a door), every item of config/houseCatalog.js and the four milk
containers the fridge shows. Each is one named empty with its parts under it:

    room, item_<id> (one per catalog item), fridge_door (child of item_fridge,
    pivot on the hinge), milk_<container>

Units are the penguin's (it is about 2.3 tall). The floor grid is CELL wide
per cell, HOUSE_GRID cells each way; the room's corner (cell 0, 0) is at the
origin, x along the back wall, the room running towards -Y (the viewer). An
item is modelled at rotation 0 centred on its footprint (w cells along X, d
along Y), standing on z = 0, its front towards -Y.

Materials are named "h_<colour>" (or h_glass*, h_glow*): the app rebuilds the
clay look from the base colour the GLB carries, like the penguin's.
"""

import math
import os
import random
import sys
import time

import bmesh
import bpy
from mathutils import Euler, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_penguin as P  # noqa: E402  clay materials, stage, render helpers

CELL = 0.8
GRID = (8, 8)
WALL_H = 2.7
WALL_T = 0.32

# keep in step with backend/src/config/houseCatalog.js (ids and footprints)
ITEMS = {
    "fridge": (1, 1), "plant": (1, 1), "rug": (2, 2), "stool": (1, 1), "snowman": (1, 1),
    "lamp": (1, 1), "fishbowl": (1, 1), "table": (2, 1), "armchair": (1, 1), "bookshelf": (2, 1),
    "bed": (2, 3), "sofa": (3, 1), "tv": (2, 1), "aquarium": (2, 1), "fireplace": (2, 1),
    "pool": (3, 3), "slide": (2, 3),
    # the cosy Christmas set
    "xmastree": (1, 1), "gifts": (1, 1), "rocker": (1, 1), "piano": (2, 1),
}
CONTAINERS = ("glass", "bottle", "jug", "churn")

PALETTE = {
    "snow": "#F3F6FA", "snowshade": "#DCE7F2", "ice": "#BFDDF0", "icedeep": "#7FB3D9",
    "floor": "#E3B886", "wood": "#C98A55", "wooddark": "#8F5A35", "red": "#E0473F",
    "coral": "#F07C5A", "teal": "#3FA7A3", "mustard": "#E8B23A", "navy": "#2B3A86",
    "cream": "#F4ECDC", "green": "#5DAE5B", "leaf": "#3E8E47", "terracotta": "#C8643B",
    "orange": "#F2891E", "black": "#1E1E24", "grey": "#9AA3AE", "steel": "#C9D1DA",
    "fridge": "#CFE9F6", "sky": "#9FD0F0", "water": "#5DB7E8", "sand": "#EBD39A",
    "pink": "#EC8FA6", "white": "#FFFFFF", "milk": "#FBF8F1",
    "woodmid": "#B57645", "floor2": "#D9A877", "pine": "#3F7F57", "roof": "#9C3B32", "gold": "#E8B23A",
}
GLASS = {"glass": "#DDEFFA", "glasswater": "#8FD0F2"}
GLOW = {"glow": "#FFD46B", "glowfire": "#FF8A3D", "glowfridge": "#EAF6FF"}

_mats = {}


def mat(name):
    """The clay of that colour (glass and glow get their own), made once."""
    if name in _mats:
        return _mats[name]
    if name in GLASS:
        m = P.gloss_material(f"h_{name}", GLASS[name], rough=0.05)
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Alpha"].default_value = 0.35
        m.blend_method = "BLEND" if hasattr(m, "blend_method") else None
    elif name in GLOW:
        m = P.plain_material(f"h_{name}", GLOW[name])
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Emission Color"].default_value = P.lin(GLOW[name])
            bsdf.inputs["Emission Strength"].default_value = 2.0
    else:
        m = P.clay_material(f"h_{name}", PALETTE[name], grain=60.0, bump=0.3)
    m["hex"] = (PALETTE | GLASS | GLOW)[name]
    _mats[name] = m
    return m


# ── building blocks ─────────────────────────────────────────────────────────

def _finish(ob, coll, bevel, segs, smooth=True):
    coll.objects.link(ob)
    if bevel > 0:
        b = ob.modifiers.new("Bevel", "BEVEL")
        b.width = bevel
        b.segments = segs
        b.limit_method = "ANGLE"
        b.harden_normals = False
    if smooth:
        for p in ob.data.polygons:
            p.use_smooth = True
        wn = ob.modifiers.new("Normals", "WEIGHTED_NORMAL")
        wn.keep_sharp = False
    return ob


def box(parent, name, size, loc, m, bevel=0.06, segs=3, rot=(0, 0, 0)):
    """A rounded box: size (x, y, z) full lengths, loc its centre."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat(m))
    ob = bpy.data.objects.new(name, me)
    ob.location = loc
    ob.rotation_euler = Euler(rot)
    ob.parent = parent
    return _finish(ob, parent.users_collection[0], min(bevel, min(size) * 0.45), segs)


def cyl(parent, name, r, h, loc, m, r2=None, verts=24, bevel=0.03, rot=(0, 0, 0)):
    """A cylinder (a cone when r2 differs), standing on loc."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.translate(bm, vec=Vector((0, 0, h / 2)), verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat(m))
    ob = bpy.data.objects.new(name, me)
    ob.location = loc
    ob.rotation_euler = Euler(rot)
    ob.parent = parent
    return _finish(ob, parent.users_collection[0], min(bevel, h * 0.4), 2)


def ball(parent, name, radii, loc, m, cuts=8, rot=(0, 0, 0)):
    bm = P.quad_sphere(cuts)
    bmesh.ops.scale(bm, vec=Vector(radii), verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat(m))
    ob = bpy.data.objects.new(name, me)
    ob.location = loc
    ob.rotation_euler = Euler(rot)
    ob.parent = parent
    return _finish(ob, parent.users_collection[0], 0, 0)


def ring(parent, name, major, minor, loc, m, rot=(0, 0, 0), seg=32):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=seg, minor_segments=10)
    ob = bpy.context.active_object
    ob.name = name
    for c in ob.users_collection:
        c.objects.unlink(ob)
    ob.data.materials.append(mat(m))
    ob.location = loc
    ob.rotation_euler = Euler(rot)
    ob.parent = parent
    return _finish(ob, parent.users_collection[0], 0, 0)


def group(coll, name, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.3
    e.location = loc
    coll.objects.link(e)
    return e


# ── the room ────────────────────────────────────────────────────────────────
# A cosy wooden cabin, cut away at the front like a doll's house: plank floor,
# log walls on three sides (left, back, right), a big paned window in the back
# wall looking out on the snow, a door on the left, beams under a ceiling. The
# app's camera stands inside, in the open front, looking at the window wall.

WIN = dict(cx=0.66, w=2.3, z0=0.78, h=1.45)   # the big window: centre as a share of W, size


def planks_x(g, name, x0, x1, y, z0, z1, rng, row=0.3, shade=("wood", "woodmid")):
    """Horizontal logs between x0 and x1 at depth y (a back-wall strip), z0..z1."""
    z = z0
    i = 0
    while z < z1 - 1e-3:
        h = min(row, z1 - z)
        c = shade[0] if rng.random() < 0.6 else shade[1]
        box(g, f"{name}_{i}", (x1 - x0, WALL_T, h + 0.01), ((x0 + x1) / 2, y, z + h / 2), c, bevel=0.06, segs=2)
        z += h
        i += 1


def build_room(coll):
    g = group(coll, "room")
    W, D = GRID[0] * CELL, GRID[1] * CELL
    rng = random.Random(7)
    # plank floor, boards running front to back
    n = 10
    bw = (W + 2 * WALL_T) / n
    for i in range(n):
        c = ("floor", "floor2")[i % 2]
        box(g, f"room_floor_{i}", (bw + 0.004, D + WALL_T, 0.16),
            (-WALL_T + bw * (i + 0.5), -D / 2 + WALL_T / 2, -0.08), c, bevel=0.03, segs=2)
    box(g, "room_underlay", (W + 2 * WALL_T, D + WALL_T, 0.1), (W / 2, -D / 2 + WALL_T / 2, -0.14), "wooddark", bevel=0)
    # back wall with the window hole
    wx0 = W * WIN["cx"] - WIN["w"] / 2
    wx1 = W * WIN["cx"] + WIN["w"] / 2
    wz0, wz1 = WIN["z0"], WIN["z0"] + WIN["h"]
    yb = WALL_T / 2
    planks_x(g, "wall_b_low", -WALL_T, W + WALL_T, yb, 0.0, wz0, rng)
    planks_x(g, "wall_b_l", -WALL_T, wx0, yb, wz0, wz1, rng)
    planks_x(g, "wall_b_r", wx1, W + WALL_T, yb, wz0, wz1, rng)
    planks_x(g, "wall_b_top", -WALL_T, W + WALL_T, yb, wz1, WALL_H, rng)
    # the window: frame, sill, cross bars, glass (the snow outside shows through)
    fr = 0.09
    box(g, "win_frame_t", (WIN["w"] + 2 * fr, WALL_T + 0.08, fr), (W * WIN["cx"], yb - 0.02, wz1 + fr / 2), "white", bevel=0.03)
    box(g, "win_frame_b", (WIN["w"] + 2 * fr, WALL_T + 0.08, fr), (W * WIN["cx"], yb - 0.02, wz0 - fr / 2), "white", bevel=0.03)
    box(g, "win_frame_l", (fr, WALL_T + 0.08, WIN["h"]), (wx0 - fr / 2, yb - 0.02, (wz0 + wz1) / 2), "white", bevel=0.03)
    box(g, "win_frame_r", (fr, WALL_T + 0.08, WIN["h"]), (wx1 + fr / 2, yb - 0.02, (wz0 + wz1) / 2), "white", bevel=0.03)
    box(g, "win_sill", (WIN["w"] + 0.4, 0.3, 0.07), (W * WIN["cx"], -0.08, wz0 - fr - 0.02), "white", bevel=0.03)
    box(g, "win_bar_v", (0.05, 0.05, WIN["h"]), (W * WIN["cx"], yb - 0.02, (wz0 + wz1) / 2), "white", bevel=0.02)
    box(g, "win_bar_h", (WIN["w"], 0.05, 0.05), (W * WIN["cx"], yb - 0.02, wz0 + WIN["h"] * 0.55), "white", bevel=0.02)
    box(g, "win_glass", (WIN["w"], 0.02, WIN["h"]), (W * WIN["cx"], yb + 0.05, (wz0 + wz1) / 2), "glass", bevel=0)
    # snow on the sill outside and a little in the corners of the panes
    box(g, "win_snow", (WIN["w"] + 0.1, 0.18, 0.06), (W * WIN["cx"], WALL_T + 0.06, wz0 - 0.02), "snow", bevel=0.03)
    # left wall: logs along Y, a wooden door
    dz0, dz1 = D * 0.42, D * 0.42 + 1.0
    z = 0.0
    i = 0
    while z < WALL_H - 1e-3:
        h = min(0.3, WALL_H - z)
        c = "wood" if rng.random() < 0.6 else "woodmid"
        for k, (y0, y1) in enumerate(((0.0, dz0), (dz1, D)) if z < 1.75 else ((0.0, D),)):
            box(g, f"wall_l_{i}_{k}", (WALL_T, y1 - y0, h + 0.01), (-WALL_T / 2, -(y0 + y1) / 2, z + h / 2), c, bevel=0.06, segs=2)
        z += h
        i += 1
    box(g, "door", (0.08, dz1 - dz0 - 0.04, 1.82), (-0.04, -(dz0 + dz1) / 2, 0.91), "wooddark", bevel=0.04)
    for k in range(3):
        box(g, f"door_board_{k}", (0.09, 0.05, 1.6), (-0.06, -dz0 - 0.2 - k * 0.3, 0.87), "wood", bevel=0.02)
    ball(g, "door_knob", (0.05, 0.05, 0.05), (0.04, -dz1 + 0.15, 0.9), "mustard")
    # a wreath on the door
    ring(g, "door_wreath", 0.2, 0.06, (0.03, -(dz0 + dz1) / 2, 1.35), "leaf", rot=(0, math.pi / 2, 0))
    ball(g, "door_bow", (0.06, 0.06, 0.05), (0.07, -(dz0 + dz1) / 2, 1.16), "red")
    # right wall: logs along Y with a small round window
    z = 0.0
    i = 0
    while z < WALL_H - 1e-3:
        h = min(0.3, WALL_H - z)
        c = "wood" if rng.random() < 0.6 else "woodmid"
        box(g, f"wall_r_{i}", (WALL_T, D, h + 0.01), (W + WALL_T / 2, -D / 2, z + h / 2), c, bevel=0.06, segs=2)
        z += h
        i += 1
    # ceiling and two beams (seen at the top of the inside view)
    box(g, "ceiling", (W + 2 * WALL_T, D + WALL_T, 0.12), (W / 2, -D / 2 + WALL_T / 2, WALL_H + 0.06), "floor2", bevel=0.03)
    for k, y in enumerate((-D * 0.3, -D * 0.72)):
        box(g, f"beam_{k}", (W, 0.22, 0.2), (W / 2, y, WALL_H - 0.1), "wooddark", bevel=0.04)
    return g


def pine(g, name, x, y, s=1.0):
    cyl(g, f"{name}_trunk", 0.12 * s, 0.5 * s, (x, y, 0), "wooddark", bevel=0.02)
    for k, (r, z, h) in enumerate(((0.9, 0.4, 1.1), (0.7, 1.05, 0.95), (0.48, 1.6, 0.8))):
        cyl(g, f"{name}_c{k}", r * s, h * s, (x, y, z * s), "pine", r2=0.02, verts=16, bevel=0.02)
        cyl(g, f"{name}_s{k}", r * s * 0.55, h * s * 0.35, (x, y, (z + h * 0.62) * s), "snow", r2=0.02, verts=16, bevel=0.02)


def build_exterior(coll):
    """Outside, for the zoomed-out view: the gable roof with snow on it, a chimney,
    the snowy plot with pines, a path to the door. Also seen through the window."""
    g = group(coll, "exterior")
    W, D = GRID[0] * CELL, GRID[1] * CELL
    rise, over = 1.7, 0.4
    half = W / 2 + WALL_T + over
    slope = math.atan2(rise, half)
    ln = math.hypot(half, rise)
    depth = D + WALL_T + 2 * over
    yc = -D / 2 + WALL_T / 2
    top = WALL_H + 0.12
    for side in (-1, 1):
        cx = W / 2 + side * half / 2
        box(g, f"roof_{side}", (ln, depth, 0.16), (cx, yc, top + rise / 2), "roof", bevel=0.05,
            rot=(0, side * slope, 0))
        box(g, f"roof_snow_{side}", (ln * 0.98, depth * 0.98, 0.1), (cx - side * 0.06, yc, top + rise / 2 + 0.12), "snow",
            bevel=0.05, rot=(0, side * slope, 0))
    # the gable's back triangle (closes the attic behind the open front)
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in ((-WALL_T, 0, 0), (W + WALL_T, 0, 0), (W / 2, 0, rise))]
    bm.faces.new(vs)
    me = bpy.data.meshes.new("gable")
    bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=WALL_T)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat("woodmid"))
    ob = bpy.data.objects.new("gable", me)
    ob.location = (0, WALL_T, top)
    ob.parent = g
    _finish(ob, coll, 0.04, 2, smooth=False)
    # chimney, smoke-dark top
    box(g, "chimney", (0.5, 0.5, 1.6), (W * 0.25, -D * 0.25, top + 1.3), "terracotta", bevel=0.05)
    box(g, "chimney_cap", (0.62, 0.62, 0.12), (W * 0.25, -D * 0.25, top + 2.12), "snow", bevel=0.04)
    # the plot: a snowy ground, soft drifts, a path to the door (on the left)
    cyl(g, "ground", 15, 0.3, (W / 2, -D / 2, -0.32), "snow", verts=48, bevel=0.1)
    rng = random.Random(3)
    for k in range(9):
        a = rng.uniform(0, 2 * math.pi)
        r = rng.uniform(6.5, 11)
        ball(g, f"drift_{k}", (rng.uniform(1.0, 1.8), rng.uniform(0.8, 1.4), rng.uniform(0.35, 0.6)),
             (W / 2 + math.cos(a) * r, -D / 2 + math.sin(a) * r, -0.12), "snow")
    for k in range(5):
        box(g, f"path_{k}", (0.7, 0.55, 0.05), (-WALL_T - 0.6 - k * 0.75, -D * 0.42 - 0.5 - k * 0.15, -0.15),
            "snowshade", bevel=0.03, rot=(0, 0, 0.2))
    for k, (x, y, s) in enumerate(((W * 0.35, 4.2, 1.3), (W * 0.75, 5.5, 1.6), (W + 2.4, 2.2, 1.2),
                                    (-2.6, 2.8, 1.4), (-3.4, -3.8, 1.1), (W + 3.2, -4.6, 1.5),
                                    (W * 0.55, 8.5, 2.0), (-1.0, 7.0, 1.7), (W + 1.5, 7.8, 1.8))):
        pine(g, f"pine_{k}", x, y, s)
    return g


# ── the items (centred on their footprint, front towards -Y) ───────────────

def item_fridge(g, W, D):
    # a shallower body and a frame round its front leave a real space inside, behind the door
    box(g, "fridge_body", (0.68, 0.5, 1.5), (0, 0.07, 0.75), "fridge", bevel=0.1)
    for side in (-1, 1):
        box(g, f"fridge_side{side + 1}", (0.06, 0.12, 1.5), (side * 0.31, -0.235, 0.75), "fridge", bevel=0.02)
    box(g, "fridge_top", (0.68, 0.12, 0.08), (0, -0.235, 1.46), "fridge", bevel=0.02)
    box(g, "fridge_bottom", (0.68, 0.12, 0.1), (0, -0.235, 0.11), "fridge", bevel=0.02)
    box(g, "fridge_foot", (0.6, 0.5, 0.06), (0, 0.02, 0.03), "grey", bevel=0.02)
    # inside: a lit back, two glass shelves and some milk, seen when the door opens
    box(g, "fridge_inside", (0.56, 0.02, 1.3), (0, -0.18, 0.78), "glowfridge", bevel=0.005)
    for i, z in enumerate((0.55, 1.0)):
        box(g, f"fridge_shelf{i}", (0.56, 0.1, 0.02), (0, -0.235, z), "glass", bevel=0.006)
    cyl(g, "fridge_bottle", 0.04, 0.2, (-0.15, -0.235, 0.56), "milk", bevel=0.015)
    cyl(g, "fridge_bottle_cap", 0.022, 0.03, (-0.15, -0.235, 0.76), "navy", bevel=0.008)
    cyl(g, "fridge_jug", 0.045, 0.17, (0.0, -0.235, 0.56), "milk", r2=0.038, bevel=0.015)
    cyl(g, "fridge_bottle2", 0.04, 0.2, (0.14, -0.235, 0.56), "milk", bevel=0.015)
    cyl(g, "fridge_bottle2_cap", 0.022, 0.03, (0.14, -0.235, 0.76), "navy", bevel=0.008)
    cyl(g, "fridge_glass", 0.034, 0.11, (-0.08, -0.235, 1.01), "milk", r2=0.04, bevel=0.01)
    cyl(g, "fridge_glass2", 0.034, 0.11, (0.08, -0.235, 1.01), "milk", r2=0.04, bevel=0.01)
    # the door turns on a hinge on its RIGHT (the side the camera sees): it swings out
    # towards the room, never into the wall behind the fridge's left
    hinge = bpy.data.objects.new("fridge_door", None)
    hinge.location = (0.34, -0.29, 0)
    hinge.parent = g
    g.users_collection[0].objects.link(hinge)
    box(hinge, "fridge_door_panel", (0.68, 0.07, 1.42), (-0.34, -0.03, 0.77), "fridge", bevel=0.1)
    box(hinge, "fridge_handle", (0.05, 0.06, 0.42), (-0.6, -0.09, 0.95), "steel", bevel=0.025)
    ball(hinge, "fridge_magnet", (0.07, 0.025, 0.09), (-0.28, -0.075, 1.25), "milk")


def item_plant(g, W, D):
    cyl(g, "pot", 0.22, 0.34, (0, 0, 0), "terracotta", r2=0.27, bevel=0.04)
    cyl(g, "soil", 0.24, 0.03, (0, 0, 0.3), "wooddark", bevel=0)
    for i, (a, tilt, h) in enumerate([(0, 0.25, 0.55), (2.1, 0.35, 0.45), (4.2, 0.3, 0.5), (1.0, 0.12, 0.7), (3.3, 0.2, 0.62)]):
        x, y = 0.12 * math.cos(a), 0.12 * math.sin(a)
        ball(g, f"leaf{i}", (0.1, 0.05, h * 0.42), (x * 1.6, y * 1.6, 0.36 + h * 0.4), "leaf" if i % 2 else "green",
             rot=(tilt * math.sin(a), -tilt * math.cos(a), a))


def item_rug(g, W, D):
    cyl(g, "rug_outer", 0.76, 0.025, (0, 0, 0), "red", verts=48, bevel=0.01)
    cyl(g, "rug_ring", 0.58, 0.03, (0, 0, 0), "cream", verts=48, bevel=0.01)
    cyl(g, "rug_inner", 0.45, 0.035, (0, 0, 0), "red", verts=48, bevel=0.01)


def item_stool(g, W, D):
    cyl(g, "stool_seat", 0.25, 0.1, (0, 0, 0.42), "mustard", bevel=0.04)
    for i in range(3):
        a = i * 2 * math.pi / 3 + 0.5
        cyl(g, f"stool_leg{i}", 0.035, 0.44, (0.15 * math.cos(a), 0.15 * math.sin(a), 0), "wood", bevel=0.01,
            rot=(0.12 * math.sin(a), -0.12 * math.cos(a), 0))


def item_snowman(g, W, D):
    ball(g, "snow_low", (0.3, 0.3, 0.27), (0, 0, 0.26), "snow")
    ball(g, "snow_mid", (0.22, 0.22, 0.2), (0, 0, 0.66), "snow")
    ball(g, "snow_head", (0.16, 0.16, 0.15), (0, 0, 0.96), "snow")
    cyl(g, "carrot", 0.035, 0.16, (0, -0.14, 0.97), "orange", r2=0.002, rot=(math.pi / 2, 0, 0), bevel=0)
    for s in (-1, 1):
        ball(g, f"coal{s}", (0.022, 0.015, 0.022), (0.06 * s, -0.14, 1.02), "black")
    ring(g, "scarf", 0.17, 0.045, (0, 0, 0.83), "red", rot=(0.1, 0, 0))
    box(g, "scarf_end", (0.07, 0.03, 0.2), (0.08, -0.17, 0.74), "red", bevel=0.02, rot=(0.15, 0, 0.2))
    cyl(g, "hat_brim", 0.15, 0.025, (0, 0, 1.07), "black", bevel=0.01)
    cyl(g, "hat_top", 0.1, 0.16, (0, 0, 1.08), "black", bevel=0.02)


def item_lamp(g, W, D):
    cyl(g, "lamp_base", 0.2, 0.06, (0, 0, 0), "navy", bevel=0.03)
    cyl(g, "lamp_pole", 0.025, 1.25, (0, 0, 0.05), "steel", bevel=0)
    cyl(g, "lamp_bulb", 0.07, 0.12, (0, 0, 1.22), "glow", bevel=0.03)
    cyl(g, "lamp_shade", 0.3, 0.32, (0, 0, 1.18), "mustard", r2=0.17, bevel=0.03)


def item_fishbowl(g, W, D):
    cyl(g, "bowl_stand", 0.16, 0.55, (0, 0, 0), "wood", r2=0.12, bevel=0.03)
    ball(g, "bowl_water", (0.22, 0.22, 0.17), (0, 0, 0.74), "glasswater")
    ball(g, "bowl_glass", (0.26, 0.26, 0.22), (0, 0, 0.78), "glass")
    ball(g, "bowl_fish", (0.07, 0.035, 0.045), (0.04, -0.03, 0.76), "orange")
    cyl(g, "bowl_fishtail", 0.035, 0.05, (-0.04, -0.03, 0.76), "orange", r2=0.005, rot=(0, -math.pi / 2, 0), bevel=0)


def item_table(g, W, D):
    box(g, "table_top", (W - 0.14, D - 0.12, 0.09), (0, 0, 0.62), "wood", bevel=0.04)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cyl(g, f"table_leg{sx}{sy}", 0.045, 0.58, (sx * (W / 2 - 0.2), sy * (D / 2 - 0.16), 0), "wooddark", bevel=0.01)
    cyl(g, "table_cup", 0.06, 0.1, (0.25, 0, 0.665), "milk", bevel=0.02)


def item_armchair(g, W, D):
    box(g, "chair_base", (0.72, 0.68, 0.36), (0, 0, 0.22), "teal", bevel=0.1)
    box(g, "chair_back", (0.72, 0.18, 0.62), (0, 0.27, 0.62), "teal", bevel=0.09)
    for s in (-1, 1):
        box(g, f"chair_arm{s}", (0.14, 0.62, 0.36), (s * 0.33, 0.02, 0.5), "teal", bevel=0.07)
    box(g, "chair_cushion", (0.5, 0.5, 0.1), (0, -0.04, 0.44), "cream", bevel=0.05)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cyl(g, f"chair_leg{sx}{sy}", 0.03, 0.06, (sx * 0.28, sy * 0.26, 0), "wooddark", bevel=0)


def item_bookshelf(g, W, D):
    w, d, h = W - 0.1, 0.38, 1.75
    y = D / 2 - d / 2 - 0.02    # against the back of its footprint
    for s in (-1, 1):
        box(g, f"shelf_side{s}", (0.07, d, h), (s * (w / 2 - 0.035), y, h / 2), "wood", bevel=0.025)
    box(g, "shelf_back", (w, 0.04, h), (0, y + d / 2 - 0.02, h / 2), "wooddark", bevel=0.01)
    rng = random.Random(3)
    for k, z in enumerate((0.04, 0.6, 1.16, h - 0.04)):
        box(g, f"shelf_board{k}", (w, d, 0.06), (0, y, z), "wood", bevel=0.02)
        if k == 3:
            break
        x = -w / 2 + 0.1
        while x < w / 2 - 0.16:
            bw = rng.uniform(0.06, 0.11)
            bh = rng.uniform(0.32, 0.46)
            col = rng.choice(["red", "teal", "navy", "mustard", "coral", "green", "cream"])
            lean = rng.random() < 0.12
            box(g, f"book{k}_{x:.2f}", (bw, d * 0.75, bh), (x + bw / 2, y, z + 0.03 + bh / 2), col, bevel=0.012, segs=1,
                rot=(0, 0.18 if lean else 0, 0))
            x += bw + rng.uniform(0.005, 0.02)


def item_bed(g, W, D):
    box(g, "bed_frame", (W - 0.1, D - 0.1, 0.28), (0, 0, 0.2), "wood", bevel=0.06)
    box(g, "bed_head", (W - 0.1, 0.14, 0.95), (0, D / 2 - 0.12, 0.48), "wooddark", bevel=0.06)
    box(g, "bed_mattress", (W - 0.22, D - 0.3, 0.22), (0, -0.06, 0.42), "cream", bevel=0.09)
    box(g, "bed_blanket", (W - 0.16, D * 0.6, 0.12), (0, -D * 0.18, 0.52), "navy", bevel=0.06)
    box(g, "bed_fold", (W - 0.16, 0.16, 0.14), (0, D * 0.12, 0.55), "ice", bevel=0.06)
    box(g, "bed_pillow", (W * 0.55, 0.36, 0.14), (0, D / 2 - 0.42, 0.58), "white", bevel=0.07)


def item_sofa(g, W, D):
    box(g, "sofa_base", (W - 0.1, D - 0.08, 0.34), (0, -0.02, 0.22), "coral", bevel=0.1)
    box(g, "sofa_back", (W - 0.1, 0.2, 0.62), (0, D / 2 - 0.12, 0.6), "coral", bevel=0.1)
    for s in (-1, 1):
        box(g, f"sofa_arm{s}", (0.18, D - 0.1, 0.46), (s * (W / 2 - 0.14), -0.02, 0.44), "coral", bevel=0.08)
    n = 3
    cw = (W - 0.5) / n
    for i in range(n):
        box(g, f"sofa_cushion{i}", (cw - 0.04, D - 0.32, 0.12), (-(W - 0.5) / 2 + cw * (i + 0.5), -0.07, 0.44), "cream", bevel=0.05)
    box(g, "sofa_pillow", (0.3, 0.12, 0.3), (W / 2 - 0.42, D / 2 - 0.3, 0.62), "mustard", bevel=0.06, rot=(0.25, 0, 0.3))


def item_tv(g, W, D):
    box(g, "tv_stand", (W - 0.2, D - 0.24, 0.46), (0, 0.04, 0.23), "wood", bevel=0.05)
    box(g, "tv_drawer", (W * 0.35, 0.03, 0.14), (-W * 0.18, -D / 2 + 0.17, 0.25), "wooddark", bevel=0.015)
    box(g, "tv_body", (1.0, 0.5, 0.72), (0, 0.06, 0.82), "grey", bevel=0.1)
    box(g, "tv_screen", (0.78, 0.04, 0.54), (0, -0.2, 0.82), "icedeep", bevel=0.06)
    for s in (-1, 1):
        cyl(g, f"tv_antenna{s}", 0.014, 0.42, (s * 0.1, 0.1, 1.15), "steel", bevel=0, rot=(0, s * 0.45, 0))
        ball(g, f"tv_knob{s}", (0.035, 0.035, 0.035), (s * 0.12 + 0.3, -0.2, 0.62), "black")


def item_aquarium(g, W, D):
    box(g, "aqua_stand", (W - 0.14, D - 0.2, 0.55), (0, 0.02, 0.275), "navy", bevel=0.05)
    gw, gd, gh = W - 0.24, D - 0.3, 0.7
    box(g, "aqua_water", (gw - 0.06, gd - 0.06, gh * 0.82), (0, 0.02, 0.58 + gh * 0.41), "glasswater", bevel=0.02)
    box(g, "aqua_sand", (gw - 0.07, gd - 0.07, 0.07), (0, 0.02, 0.6), "sand", bevel=0.02)
    box(g, "aqua_glass", (gw, gd, gh), (0, 0.02, 0.56 + gh / 2), "glass", bevel=0.03)
    box(g, "aqua_lid", (gw + 0.04, gd + 0.04, 0.06), (0, 0.02, 0.56 + gh + 0.02), "navy", bevel=0.025)
    for i, (x, h) in enumerate([(-0.4, 0.38), (-0.3, 0.28), (0.35, 0.42)]):
        ball(g, f"aqua_weed{i}", (0.05, 0.03, h / 2), (x, 0.08, 0.64 + h / 2), "green")
    for i, (x, z, c) in enumerate([(-0.05, 0.95, "orange"), (0.2, 0.8, "pink"), (-0.25, 1.05, "mustard")]):
        ball(g, f"aqua_fish{i}", (0.07, 0.03, 0.045), (x, -0.02, z), c)


def item_fireplace(g, W, D):
    w, d, h = W - 0.14, 0.5, 1.15
    y = D / 2 - d / 2 - 0.02
    box(g, "fire_body", (w, d, h), (0, y, h / 2), "terracotta", bevel=0.08)
    box(g, "fire_mantel", (w + 0.12, d + 0.1, 0.1), (0, y - 0.02, h + 0.04), "wooddark", bevel=0.04)
    box(g, "fire_hole", (w * 0.55, 0.06, 0.55), (0, y - d / 2 + 0.01, 0.38), "black", bevel=0.05)
    cyl(g, "fire_arch", w * 0.275, 0.06, (0, y - d / 2 + 0.04, 0.65), "black", rot=(math.pi / 2, 0, 0), bevel=0)
    for i, (x, r) in enumerate([(-0.1, 0.4), (0.1, -0.35)]):
        cyl(g, f"fire_log{i}", 0.05, 0.4, (x - 0.2, y - d / 2 + 0.05, 0.16), "wood", rot=(0, math.pi / 2, r), bevel=0.01)
    ball(g, "fire_flame", (0.13, 0.08, 0.22), (0, y - d / 2 + 0.02, 0.36), "glowfire")
    ball(g, "fire_flame2", (0.08, 0.06, 0.14), (0.02, y - d / 2 - 0.01, 0.33), "glow")
    for i, (x, c) in enumerate([(-0.45, "milk"), (0.4, "green")]):
        cyl(g, f"mantel_thing{i}", 0.06, 0.16, (x, y, h + 0.09), c, bevel=0.02)
    # stockings hanging from the mantel
    for i, (x, c) in enumerate([(-0.3, "red"), (0.3, "teal")]):
        box(g, f"stocking{i}", (0.14, 0.05, 0.26), (x, y - d / 2 - 0.08, h - 0.15), c, bevel=0.04)
        box(g, f"stocking{i}_toe", (0.14, 0.05, 0.1), (x + 0.06, y - d / 2 - 0.08, h - 0.27), c, bevel=0.04)
        box(g, f"stocking{i}_cuff", (0.16, 0.06, 0.06), (x, y - d / 2 - 0.08, h - 0.03), "white", bevel=0.02)


def item_pool(g, W, D):
    r = W / 2 - 0.08
    cyl(g, "pool_tub", r, 0.42, (0, 0, 0), "ice", verts=48, bevel=0.06)
    ring(g, "pool_rim", r - 0.06, 0.09, (0, 0, 0.42), "snow", seg=48)
    cyl(g, "pool_water", r - 0.1, 0.38, (0, 0, 0.06), "water", verts=48, bevel=0.02)
    ring(g, "pool_float", 0.28, 0.1, (0.25, -0.2, 0.44), "pink")
    ball(g, "duck_body", (0.12, 0.09, 0.08), (-0.35, 0.3, 0.46), "mustard")
    ball(g, "duck_head", (0.06, 0.06, 0.06), (-0.27, 0.3, 0.56), "mustard")
    cyl(g, "duck_beak", 0.025, 0.05, (-0.21, 0.3, 0.55), "orange", rot=(0, math.pi / 2, 0), bevel=0)


def item_slide(g, W, D):
    # steps at the back, the slide curling down to the front
    top = 1.35
    for i in range(5):
        z = (i + 1) * top / 5
        box(g, f"slide_step{i}", (0.62, 0.22, 0.08), (0, D / 2 - 0.15 - i * 0.02, z - 0.04), "ice", bevel=0.03)
    for s in (-1, 1):
        box(g, f"slide_rail{s}", (0.06, 0.12, top + 0.4), (s * 0.34, D / 2 - 0.18, (top + 0.4) / 2), "steel", bevel=0.02)
    box(g, "slide_deck", (0.74, 0.42, 0.1), (0, D / 2 - 0.42, top), "ice", bevel=0.04)
    n = 10
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n
        y0, y1 = D / 2 - 0.62 - t0 * (D - 0.85), D / 2 - 0.62 - t1 * (D - 0.85)
        z0 = top * (1 - t0) ** 1.6 + 0.08
        z1 = top * (1 - t1) ** 1.6 + 0.08
        length = math.hypot(y1 - y0, z1 - z0)
        ang = math.atan2(z0 - z1, y0 - y1)
        box(g, f"slide_run{i}", (0.62, length + 0.03, 0.07), (0, (y0 + y1) / 2, (z0 + z1) / 2), "icedeep", bevel=0.02, segs=2,
            rot=(ang, 0, 0))
        for s in (-1, 1):
            box(g, f"slide_side{i}{s}", (0.06, length + 0.03, 0.14), (s * 0.33, (y0 + y1) / 2, (z0 + z1) / 2 + 0.06), "ice",
                bevel=0.025, segs=2, rot=(ang, 0, 0))


def item_xmastree(g, W, D):
    cyl(g, "tree_pot", 0.2, 0.22, (0, 0, 0), "red", r2=0.24, bevel=0.03)
    for k, (r, z, h) in enumerate(((0.42, 0.2, 0.6), (0.34, 0.6, 0.55), (0.25, 0.98, 0.5), (0.15, 1.32, 0.42))):
        cyl(g, f"tree_c{k}", r, h, (0, 0, z), "pine", r2=0.02, verts=18, bevel=0.02)
    rng = random.Random(11)
    for k in range(14):
        z = rng.uniform(0.32, 1.45)
        r = 0.42 * (1 - (z - 0.2) / 1.55) + 0.03
        a = rng.uniform(0, 2 * math.pi)
        c = ("red", "gold", "teal", "white")[k % 4]
        ball(g, f"tree_ball{k}", (0.045, 0.045, 0.045), (math.cos(a) * r, math.sin(a) * r, z), c, cuts=4)
    # a garland of little lights spiralling down
    for k in range(18):
        t = k / 17
        z = 1.5 - t * 1.15
        r = 0.42 * (1 - (z - 0.2) / 1.55) + 0.02
        a = t * 4 * math.pi
        ball(g, f"tree_light{k}", (0.025, 0.025, 0.025), (math.cos(a) * r, math.sin(a) * r, z), "glow", cuts=3)
    ball(g, "tree_star", (0.09, 0.03, 0.09), (0, 0, 1.78), "glow", cuts=4, rot=(0, math.pi / 4, 0))


def item_gifts(g, W, D):
    for k, (x, y, s, c, rib) in enumerate(((-0.12, 0.05, 0.3, "red", "gold"), (0.16, -0.06, 0.24, "teal", "white"),
                                           (0.02, 0.0, 0.18, "mustard", "red"))):
        z = 0.3 if k == 2 else 0.0
        box(g, f"gift{k}", (s, s, s * 0.85), (x, y, z + s * 0.425), c, bevel=0.03)
        box(g, f"gift{k}_rx", (s + 0.01, 0.05, s * 0.85 + 0.01), (x, y, z + s * 0.425), rib, bevel=0.01)
        box(g, f"gift{k}_ry", (0.05, s + 0.01, s * 0.85 + 0.01), (x, y, z + s * 0.425), rib, bevel=0.01)
        ball(g, f"gift{k}_bow", (0.06, 0.04, 0.04), (x, y, z + s * 0.85 + 0.02), rib, cuts=4)


def item_rocker(g, W, D):
    for side in (-1, 1):
        # curved runners: short boards along an arc, so it rocks
        R = 1.3
        for k in range(7):
            a = math.radians(-36 + k * 12)
            box(g, f"rock_runner{side}_{k}", (0.05, R * math.radians(12) + 0.02, 0.05),
                (side * 0.22, R * math.sin(a), R + 0.03 - R * math.cos(a)), "wooddark", bevel=0.015, rot=(a, 0, 0))
        for k, y in enumerate((-0.18, 0.18)):
            box(g, f"rock_leg{side}_{k}", (0.05, 0.05, 0.38), (side * 0.22, y, 0.22), "wooddark", bevel=0.015)
    box(g, "rock_seat", (0.5, 0.46, 0.07), (0, 0, 0.42), "wood", bevel=0.03)
    box(g, "rock_back", (0.5, 0.07, 0.62), (0, 0.24, 0.76), "wood", bevel=0.03, rot=(-0.18, 0, 0))
    box(g, "rock_cushion", (0.42, 0.4, 0.08), (0, -0.01, 0.49), "coral", bevel=0.04)
    for side in (-1, 1):
        box(g, f"rock_arm{side}", (0.05, 0.42, 0.05), (side * 0.25, 0.0, 0.62), "wooddark", bevel=0.02)
        box(g, f"rock_post{side}", (0.05, 0.05, 0.2), (side * 0.25, -0.18, 0.52), "wooddark", bevel=0.02)
    # a knitted blanket over the arm
    box(g, "rock_blanket", (0.08, 0.3, 0.34), (0.27, 0.02, 0.5), "red", bevel=0.04)


def item_piano(g, W, D):
    w = W - 0.1
    box(g, "piano_body", (w, 0.42, 1.0), (0, 0.12, 0.6), "black", bevel=0.05)
    box(g, "piano_lid", (w + 0.04, 0.46, 0.06), (0, 0.12, 1.12), "black", bevel=0.03)
    box(g, "piano_keybed", (w - 0.1, 0.28, 0.08), (0, -0.2, 0.7), "black", bevel=0.03)
    box(g, "piano_keys", (w - 0.2, 0.18, 0.04), (0, -0.22, 0.75), "white", bevel=0.01)
    for k in range(10):
        box(g, f"piano_black{k}", (0.04, 0.1, 0.04), (-w / 2 + 0.2 + k * (w - 0.4) / 9, -0.18, 0.78), "black", bevel=0.005)
    box(g, "piano_stand", (w * 0.5, 0.02, 0.22), (0, -0.08, 0.95), "cream", bevel=0.01, rot=(0.2, 0, 0))
    for side in (-1, 1):
        box(g, f"piano_leg{side}", (0.08, 0.1, 0.62), (side * (w / 2 - 0.1), -0.22, 0.31), "black", bevel=0.03)
    cyl(g, "piano_candle", 0.03, 0.14, (w / 2 - 0.15, 0.12, 1.15), "cream", bevel=0.01)
    ball(g, "piano_flame", (0.02, 0.02, 0.04), (w / 2 - 0.15, 0.12, 1.32), "glow", cuts=3)
    # a stool
    cyl(g, "piano_stool", 0.18, 0.45, (0, -0.55, 0), "wooddark", bevel=0.03)
    cyl(g, "piano_stool_top", 0.2, 0.06, (0, -0.55, 0.45), "red", bevel=0.03)


# ── milk containers (for the fridge) ────────────────────────────────────────

def milk_glass(g):
    cyl(g, "glass_milk", 0.085, 0.2, (0, 0, 0.01), "milk", r2=0.1, bevel=0.02)
    cyl(g, "glass_wall", 0.095, 0.26, (0, 0, 0), "glass", r2=0.115, bevel=0.02)


def milk_bottle(g):
    cyl(g, "bottle_milk", 0.12, 0.34, (0, 0, 0.01), "milk", bevel=0.05)
    cyl(g, "bottle_neck", 0.12, 0.14, (0, 0, 0.35), "milk", r2=0.055, bevel=0.02)
    cyl(g, "bottle_cap", 0.06, 0.05, (0, 0, 0.48), "navy", bevel=0.015)
    cyl(g, "bottle_label", 0.123, 0.11, (0, 0, 0.12), "sky", bevel=0.01)


def milk_jug(g):
    cyl(g, "jug_body", 0.17, 0.42, (0, 0, 0), "milk", r2=0.13, bevel=0.06)
    cyl(g, "jug_lip", 0.13, 0.06, (0, 0, 0.41), "milk", r2=0.15, bevel=0.02)
    ring(g, "jug_handle", 0.1, 0.028, (0.17, 0, 0.24), "milk", rot=(math.pi / 2, 0, 0), seg=20)
    cyl(g, "jug_stripe", 0.165, 0.05, (0, 0, 0.22), "sky", r2=0.155, bevel=0.01)


def milk_churn(g):
    cyl(g, "churn_body", 0.22, 0.5, (0, 0, 0), "steel", bevel=0.05)
    cyl(g, "churn_shoulder", 0.22, 0.14, (0, 0, 0.5), "steel", r2=0.12, bevel=0.03)
    cyl(g, "churn_neck", 0.12, 0.1, (0, 0, 0.63), "steel", bevel=0.02)
    cyl(g, "churn_lid", 0.14, 0.06, (0, 0, 0.73), "grey", bevel=0.025)
    for s in (-1, 1):
        ring(g, f"churn_handle{s}", 0.07, 0.022, (s * 0.2, 0, 0.55), "grey", rot=(math.pi / 2, 0, math.pi / 2), seg=16)
    cyl(g, "churn_band", 0.225, 0.06, (0, 0, 0.18), "sky", bevel=0.01)


def build_items(coll):
    items = {}
    for iid, (w, d) in ITEMS.items():
        g = group(coll, f"item_{iid}")
        globals()[f"item_{iid}"](g, w * CELL, d * CELL)
        items[iid] = g
    milk = {}
    for cid in CONTAINERS:
        g = group(coll, f"milk_{cid}")
        globals()[f"milk_{cid}"](g)
        milk[cid] = g
    return items, milk


# ── renders and export ─────────────────────────────────────────────────────

def all_under(e):
    return [e] + list(e.children_recursive)


def show_only(groups):
    keep = set()
    for g in groups:
        keep.update(o.name for o in all_under(g))
    for ob in bpy.data.objects:
        if ob.type in ("MESH", "EMPTY") and ob.name != "Floor":
            ob.hide_render = ob.name not in keep
    # the room brings its own floor: the stage's shadow catcher would sit right on it
    floor = bpy.data.objects.get("Floor")
    if floor:
        floor.hide_render = any(g.name == "room" for g in groups)


def ortho_cam(target, scale, elev=32, azim=38):
    cam = bpy.data.objects.get("SheetCam") or bpy.data.objects.new("SheetCam", bpy.data.cameras.new("SheetCam"))
    if cam.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = scale
    e, a = math.radians(elev), math.radians(azim)
    dist = 30
    cam.location = Vector(target) + Vector((math.sin(a) * math.cos(e) * dist, -math.cos(a) * math.cos(e) * dist, math.sin(e) * dist))
    P.look_at(cam, Vector(target))
    bpy.context.scene.camera = cam
    return cam


def sheet(items, milk, out, scale):
    """Every item alone, then the containers, tiled into one image."""
    tmp = os.path.join(out, "_tmp_house")
    os.makedirs(tmp, exist_ok=True)
    tiles = []
    for iid, g in list(items.items()) + [(f"milk_{k}", v) for k, v in milk.items()]:
        show_only([g])
        w, d = ITEMS.get(iid, (1, 1))
        span = max(w, d) * CELL
        h = 1.9 if iid in ("bookshelf", "lamp", "fridge", "slide") else 1.3
        if iid.startswith("milk_"):
            span, h = 0.6, 0.8
        ortho_cam((0, 0, h * 0.42), max(span * 1.45, h * 1.35))
        path = os.path.join(tmp, f"{iid}.png")
        P.render(path, (360, 360), scale)
        tiles.append((iid, path))
    tile_sheet(tiles, os.path.join(out, "house_items.png"), cols=6)


MILK_H = {"glass": 0.27, "bottle": 0.54, "jug": 0.48, "churn": 0.8}


def thumbs(items, milk, out):
    """Each item and container alone on a transparent ground (its soft shadow kept), for the shop and the fridge."""
    scene = bpy.context.scene
    scene.render.film_transparent = True
    os.makedirs(out, exist_ok=True)
    for iid, g in list(items.items()) + [(f"milk_{k}", v) for k, v in milk.items()]:
        show_only([g])
        w, d = ITEMS.get(iid, (1, 1))
        span = max(w, d) * CELL
        h = 1.9 if iid in ("bookshelf", "lamp", "fridge", "slide") else 1.3
        if iid.startswith("milk_"):
            # framed to its own height (a glass is a third of a churn), no floor: on a tiny tile the shadow reads as a smear
            h = MILK_H[iid[5:]]
            floor = bpy.data.objects.get("Floor")
            if floor:
                floor.hide_render = True
            ortho_cam((0, 0, h * 0.5), h * 1.3)
            P.render(os.path.join(out, f"{iid}.png"), (256, 256), 1.0)
            continue
        ortho_cam((0, 0, h * 0.42), max(span * 1.35, h * 1.25))
        P.render(os.path.join(out, f"{iid}.png"), (256, 256), 1.0)
    scene.render.film_transparent = False


def tile_sheet(tiles, path, cols):
    imgs = [bpy.data.images.load(p) for _, p in tiles]
    w, h = imgs[0].size
    rows = math.ceil(len(imgs) / cols)
    out = bpy.data.images.new("sheet", cols * w, rows * h, alpha=False)
    import numpy as np
    canvas = np.ones((rows * h, cols * w, 4), dtype=np.float32)
    for i, im in enumerate(imgs):
        px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
        r, c = divmod(i, cols)
        canvas[(rows - 1 - r) * h:(rows - r) * h, c * w:(c + 1) * w] = px
    out.pixels = canvas.ravel()
    out.filepath_raw = path
    out.file_format = "PNG"
    out.save()
    print(f"sheet {path}")


SAMPLE_ROOM = [  # (item, x, z, rot) — a furnished room to judge the whole
    ("fridge", 7, 0, 0), ("fireplace", 1, 0, 0), ("xmastree", 0, 1, 0), ("gifts", 0, 2, 0),
    ("bookshelf", 3, 0, 0), ("rug", 2, 2, 0), ("sofa", 1, 5, 2), ("armchair", 4, 3, 3),
    ("rocker", 0, 4, 1), ("piano", 5, 0, 0), ("lamp", 7, 2, 0), ("plant", 7, 6, 0),
    ("table", 2, 3, 0),
]


def place(g, w, d, x, z, rot):
    fw, fd = (d, w) if rot % 2 else (w, d)
    g.location = ((x + fw / 2) * CELL, -(z + fd / 2) * CELL, 0)
    g.rotation_euler = Euler((0, 0, -rot * math.pi / 2))


def persp_cam(loc, target, lens):
    cam = bpy.data.objects.get("RoomCam") or bpy.data.objects.new("RoomCam", bpy.data.cameras.new("RoomCam"))
    if cam.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(cam)
    cam.data.type = "PERSP"
    cam.data.lens = lens
    cam.data.clip_end = 200
    cam.location = Vector(loc)
    P.look_at(cam, Vector(target))
    bpy.context.scene.camera = cam
    return cam


def room_render(room, exterior, items, out, scale):
    for iid, x, z, rot in SAMPLE_ROOM:
        w, d = ITEMS[iid]
        place(items[iid], w, d, x, z, rot)
    show_only([room, exterior] + [items[i] for i, *_ in SAMPLE_ROOM])
    W, D = GRID[0] * CELL, GRID[1] * CELL
    # inside: standing in the open front, looking at the window and the fireplace (the app's room view)
    persp_cam((W / 2, -D - 1.2, 1.65), (W / 2, -D * 0.25, 1.05), 22)
    P.render(os.path.join(out, "house_room.png"), (1280, 860), scale)
    # outside: the whole house and its plot, front open like a doll's house (the app's zoomed-out view)
    persp_cam((W / 2 + 7, -D - 13, 7.5), (W / 2, -D / 2, 1.6), 30)
    P.render(os.path.join(out, "house_outside.png"), (1280, 860), scale)
    for g in items.values():
        g.location = (0, 0, 0)
        g.rotation_euler = Euler((0, 0, 0))


def mini_render(room, exterior, items, out, scale):
    """The hub card's miniature: the furnished cabin alone, roof and chimney on,
    cut open at the front, on a transparent ground (the card draws the snow)."""
    scene = bpy.context.scene
    for iid, x, z, rot in SAMPLE_ROOM:
        w, d = ITEMS[iid]
        place(items[iid], w, d, x, z, rot)
    show_only([room, exterior] + [items[i] for i, *_ in SAMPLE_ROOM])
    for ob in all_under(exterior):
        if ob.name.startswith(("ground", "drift_", "path_", "pine_")):
            ob.hide_render = True
    scene.render.film_transparent = True
    # the denoiser needs more memory than a busy machine may have; more samples instead
    denoise = scene.cycles.use_denoising
    if os.environ.get("HOUSE_NO_DENOISE") or os.environ.get("NO_DENOISE"):
        scene.cycles.use_denoising = False
    W, D = GRID[0] * CELL, GRID[1] * CELL
    persp_cam((W / 2 + 6.5, -D - 10.5, 6.2), (W / 2, -D / 2, 1.9), 40)
    P.render(os.path.join(out, "house_mini.png"), (960, 760), scale)
    scene.cycles.use_denoising = denoise
    scene.render.film_transparent = False
    for g in items.values():
        g.location = (0, 0, 0)
        g.rotation_euler = Euler((0, 0, 0))


def export_glb(coll, path):
    """One GLB: the room, every item, the containers. Clay swapped for plain colours the app rebuilds."""
    for m in list(_mats.values()):
        if not m.name.startswith("h_glass") and not m.name.startswith("h_glow"):
            m.node_tree.nodes.clear()
            bsdf = m.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
            outn = m.node_tree.nodes.new("ShaderNodeOutputMaterial")
            m.node_tree.links.new(bsdf.outputs[0], outn.inputs[0])
            bsdf.inputs["Base Color"].default_value = P.lin(m["hex"])
            bsdf.inputs["Roughness"].default_value = 0.85
    for ob in bpy.data.objects:
        ob.hide_render = False
    bpy.ops.object.select_all(action="DESELECT")
    for ob in coll.all_objects:
        ob.select_set(True)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=True,
        export_yup=True, export_texcoords=False, export_normals=True,
        export_materials="EXPORT", export_animations=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_draco_position_quantization=14, export_draco_normal_quantization=10,
        export_cameras=False, export_lights=False,
    )
    print(f"exported {path}: {os.path.getsize(path) / 1024:.0f} KiB")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="renders")
    ap.add_argument("--views", default="sheet,room")
    ap.add_argument("--glb", default="")
    ap.add_argument("--scale", type=float, default=1.0)
    ap.add_argument("--samples", type=int, default=48)
    args = ap.parse_args(argv)
    out = os.path.abspath(args.out)
    os.makedirs(out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    t = time.time()
    P.setup_stage(args.samples)
    coll = bpy.data.collections.new("House")
    bpy.context.scene.collection.children.link(coll)
    room = build_room(coll)
    exterior = build_exterior(coll)
    items, milk = build_items(coll)
    print(f"built in {time.time() - t:.1f}s")
    views = set(v for v in args.views.split(",") if v)
    if "sheet" in views:
        sheet(items, milk, out, args.scale)
    if "thumbs" in views:
        thumbs(items, milk, os.path.join(out, "house_thumbs"))
    if "room" in views:
        room_render(room, exterior, items, out, args.scale)
    if "mini" in views:
        mini_render(room, exterior, items, out, args.scale)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "house.blend"))
    if args.glb:
        export_glb(coll, os.path.abspath(args.glb))


if __name__ == "__main__":
    main()
