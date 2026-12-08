"""The penguin's wardrobe: hats, shoes and clothes (config/wardrobeCatalog.js).

Every piece is a rigid object named wear_<id>_<part>, hidden in every render;
the rig hangs it on a bone (hats on the head, an outfit on the chest, each shoe
on its foot) and the app shows the pieces of what the learner wears. The
colours of the catalog are not here: the app recolours his back (Clay.Body).

Materials are named Clay.W_<hex>: the app builds its clay from that name, so a
new colour needs no change in the app.
"""

import math

import bmesh
from mathutils import Euler, Vector

M = None  # the build_penguin module, injected by it

# ids of the 3D items, by slot (the colours have no geometry)
HATS = ("beanie", "cap", "santa", "tophat", "crown")
SHOES = ("rainboots", "sneakers", "valenki", "skates")
OUTFITS = ("scarf", "bowtie", "sweater", "cape")

_mats = {}


def wmat(hexcol, rough=0.8):
    key = hexcol.lower().lstrip("#")
    if key not in _mats:
        _mats[key] = M.clay_material(f"Clay.W_{key}", f"#{key}", rough=rough, sss=0.06, sheen=0.25, bump=0.25)
    return _mats[key]


def bone_for(name):
    """The bone a wear_* object rides."""
    item = name.split("_")[1]
    if item in HATS:
        return "head"
    if item in SHOES:
        return "foot_L" if name.endswith("_L") else "foot_R"
    return "chest"


# ── small shape helpers ────────────────────────────────────────────────────

def dome(name, r, loc, mat, coll, cuts=10):
    """The upper half of an ellipsoid with radii r, its flat base at loc."""
    bm = M.quad_sphere(cuts)
    bmesh.ops.scale(bm, vec=Vector(r), verts=bm.verts)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0),
                           plane_no=(0, 0, 1), clear_inner=True)
    edges = [e for e in bm.edges if e.is_boundary]
    bmesh.ops.holes_fill(bm, edges=edges)
    ob = M.mesh_object(name, bm, mat, coll, subsurf=1)
    ob.location = loc
    return ob


def cone(name, r0, r1, depth, loc, mat, coll, rot=(0, 0, 0), verts=24):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r0, radius2=r1, depth=depth)
    ob = M.mesh_object(name, bm, mat, coll, subsurf=0)
    ob.location = loc
    ob.rotation_euler = Euler(rot)
    return ob


def ring(name, center, rx, ry, radius, mat, coll, z_of=None, n=32):
    """A closed tube along an ellipse round `center` (a brim, a cuff, a scarf)."""
    pts = []
    for k in range(n + 1):
        a = 2 * math.pi * k / n
        p = Vector((center.x + rx * math.cos(a), center.y + ry * math.sin(a), center.z))
        if z_of:
            p.z = z_of(a)
        pts.append(p)
    return M.tube(name, pts, radius, mat, coll, ring=10, subsurf=1)


def ball(name, r, loc, mat, coll):
    return M.ellipsoid(name, (r, r, r), mat, coll, loc, cuts=6)


# ── hats: sit on the crown of the head ─────────────────────────────────────

def head_top(cast):
    hit, _n = cast((0.0, -0.12, 5.0), (0, 0, -1))
    return hit


def build_hats(coll, cast):
    top = head_top(cast)
    base = top + Vector((0, 0.0, -0.22))   # the hat's rim: just above the brows
    out = []

    # beanie: a knitted dome, a turned-up cuff, a pompom
    red, white = wmat("#d9433f"), wmat("#f6f2ec")
    out.append(dome("wear_beanie_dome", (0.5, 0.48, 0.42), base, red, coll))
    out.append(ring("wear_beanie_cuff", base + Vector((0, 0, 0.03)), 0.5, 0.48, 0.07, white, coll))
    out.append(ball("wear_beanie_pom", 0.12, base + Vector((0, 0, 0.48)), white, coll))

    # cap: a low dome and a visor over the beak
    blue, yellow = wmat("#3f7fd0"), wmat("#f2c94c")
    out.append(dome("wear_cap_dome", (0.46, 0.44, 0.27), base + Vector((0, 0, 0.02)), blue, coll))
    visor = M.ellipsoid("wear_cap_visor", (0.32, 0.3, 0.035), yellow, coll,
                        base + Vector((0, -0.52, 0.02)), rotation=(math.radians(-6), 0, 0), cuts=6)
    out.append(visor)
    out.append(ball("wear_cap_button", 0.045, base + Vector((0, 0, 0.29)), yellow, coll))

    # santa: a red cone leaning back, a fur rim, a pompom at its tip
    lean = math.radians(28)
    h = 0.62
    tip = base + Vector((0, math.sin(lean) * h, math.cos(lean) * h))
    out.append(cone("wear_santa_cone", 0.42, 0.06, h, base + (tip - base) * 0.5 + Vector((0, 0, 0.02)), red, coll,
                    rot=(-lean, 0, 0)))
    out.append(ring("wear_santa_fur", base + Vector((0, 0, 0.02)), 0.46, 0.44, 0.085, white, coll))
    out.append(ball("wear_santa_pom", 0.11, tip + Vector((0, 0.02, 0.02)), white, coll))

    # top hat: a tall cylinder, a brim, a band
    black, band = wmat("#2a2a33", 0.6), wmat("#c0392b")
    out.append(cone("wear_tophat_crown", 0.29, 0.31, 0.46, base + Vector((0, 0.02, 0.27)), black, coll))
    out.append(cone("wear_tophat_brim", 0.5, 0.5, 0.045, base + Vector((0, 0.02, 0.05)), black, coll, verts=32))
    out.append(cone("wear_tophat_band", 0.30, 0.30, 0.08, base + Vector((0, 0.02, 0.10)), band, coll))

    # crown: a gold band with five points and a gem on each
    gold, gem = wmat("#f2b630", 0.45), wmat("#e0457b", 0.4)
    c = base + Vector((0, 0.0, 0.12))
    out.append(cone("wear_crown_band", 0.31, 0.33, 0.16, c, gold, coll, verts=32))
    for k in range(5):
        a = math.pi / 2 + 2 * math.pi * k / 5   # the first point straight ahead (-Y)
        p = c + Vector((0.3 * math.cos(a), -0.3 * math.sin(a), 0.15))
        out.append(cone(f"wear_crown_point{k}", 0.075, 0.0, 0.16, p, gold, coll, verts=12))
        out.append(ball(f"wear_crown_gem{k}", 0.034, p + Vector((0, 0, 0.1)), gem, coll))
    return out


# ── shoes: built round each foot, in the foot's own frame ─────────────────

def place_on_foot(ob, side):
    ob.location = Vector((side * M.FOOT_X, M.FOOT_Y, 0.0)) + ob.location
    ob.rotation_euler = Euler((0, 0, math.radians(side * 15)))


def shaft(name, side, r, top, mat, coll):
    """A boot's leg, up round the penguin's leg (world frame, not the foot's)."""
    ob = cone(name, r, r * 0.92, top - 0.06, Vector((side * 0.245, -0.06, 0.06 + (top - 0.06) / 2)), mat, coll)
    return ob


def shoe_body(prefix, side, upper, sole, coll, high=0.15):
    tag = "L" if side > 0 else "R"
    so = M.rounded_box(f"{prefix}_sole_{tag}", (0.7, 1.0, 0.07), Vector((0, -0.02, 0.035)), sole, coll, bevel=0.03)
    up = M.ellipsoid(f"{prefix}_upper_{tag}", (0.33, 0.48, high), upper, coll, Vector((0, -0.04, 0.07)), cuts=8)
    for ob in (so, up):
        place_on_foot(ob, side)
    return [so, up]


def build_shoes(coll):
    out = []
    for side in (1, -1):
        tag = "L" if side > 0 else "R"
        # rain boots: yellow, a tall shaft
        y, ys = wmat("#4fae5a"), wmat("#2f7d3b")   # green: yellow would vanish into his feet
        out += shoe_body("wear_rainboots", side, y, ys, coll)
        out.append(shaft(f"wear_rainboots_shaft_{tag}", side, 0.12, 0.36, y, coll))
        # sneakers: white with a red sole and a stripe
        w, r = wmat("#f4f5f7"), wmat("#e04b4b")
        out += shoe_body("wear_sneakers", side, w, r, coll, high=0.13)
        st = M.rounded_box(f"wear_sneakers_stripe_{tag}", (0.04, 0.5, 0.06), Vector((side * 0.31, -0.04, 0.09)), r, coll,
                           bevel=0.015)
        place_on_foot(st, side)
        out.append(st)
        # valenki: grey felt boots, tall and soft
        f, fs = wmat("#8e8a86", 0.95), wmat("#6f6b67", 0.95)
        out += shoe_body("wear_valenki", side, f, fs, coll, high=0.16)
        out.append(shaft(f"wear_valenki_shaft_{tag}", side, 0.14, 0.42, f, coll))
        # skates: a white boot and a steel blade under it
        sk, steel = wmat("#f4f5f7"), wmat("#b9c3cf", 0.3)
        out += shoe_body("wear_skates", side, sk, sk, coll)
        out.append(shaft(f"wear_skates_shaft_{tag}", side, 0.12, 0.28, sk, coll))
        bl = M.rounded_box(f"wear_skates_blade_{tag}", (0.035, 0.95, 0.07), Vector((0, -0.03, -0.03)), steel, coll,
                           bevel=0.012)
        place_on_foot(bl, side)
        out.append(bl)
    return out


# ── clothes: round the body ────────────────────────────────────────────────

def shell_rows(t0, t1, offset, rows=10, n=40, a0=0.0, a1=2 * math.pi, flare=0.0):
    """Points on the body surface pushed out by `offset`, rows from t0 to t1, round a0..a1."""
    grid = []
    for i in range(rows + 1):
        t = t0 + (t1 - t0) * i / rows
        z = 2 * t - 1
        row = []
        for k in range(n + 1):
            a = a0 + (a1 - a0) * k / n
            d = Vector((math.cos(a), math.sin(a), z))
            p = M.body_point(d)
            axis = M.body_point((0, 0, z))      # the body's centre line at this height
            push = Vector((p.x - axis.x, p.y - axis.y, 0))
            if push.length > 1e-6:
                push.normalize()
            row.append(p + push * (offset + flare * (1 - i / rows)))
        grid.append(row)
    return grid


def grid_mesh(name, grid, mat, coll, closed, thickness=0.02):
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in (row[:-1] if closed else row)] for row in grid]
    for r0, r1 in zip(vs, vs[1:]):
        m = len(r0)
        for k in range(m if closed else m - 1):
            bm.faces.new((r0[k], r0[(k + 1) % m], r1[(k + 1) % m], r1[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thickness)
    return M.mesh_object(name, bm, mat, coll, subsurf=1)


def neck_ring_z(t):
    return M.zt(t)


def build_outfits(coll, cast):
    out = []
    t_neck = 0.655
    # scarf: a thick red ring round the neck and a tail hanging down the front-right
    red, stripe = wmat("#d9433f"), wmat("#f6f2ec")
    pts = shell_rows(t_neck, t_neck, 0.05, rows=1, n=36)[0]
    out.append(M.tube("wear_scarf_ring", pts, 0.075, red, coll, ring=10, subsurf=1))
    front, _n = cast((0.16, -5.0, M.zt(t_neck - 0.01)), (0, 1, 0))
    tail = [front + Vector((0, -0.07, 0)), front + Vector((0.04, -0.13, -0.18)), front + Vector((0.07, -0.15, -0.38))]
    out.append(M.tube("wear_scarf_tail", tail, 0.065, red, coll, ring=10, subsurf=1))
    out.append(M.rounded_box("wear_scarf_band", (0.13, 0.03, 0.04), tail[-1] + Vector((0, -0.01, 0.06)), stripe, coll,
                             bevel=0.012))

    # bow tie: two wings and a knot under the beak
    bow, knot = wmat("#e0457b"), wmat("#b8335f")
    c, _n = cast((0.0, -5.0, M.zt(0.6)), (0, 1, 0))
    c = c + Vector((0, -0.04, 0))
    for side in (1, -1):
        tag = "L" if side > 0 else "R"
        # each wing a flattened egg, tilted up and out from the knot
        out.append(M.ellipsoid(f"wear_bowtie_wing_{tag}", (0.105, 0.035, 0.07), bow, coll,
                               c + Vector((side * 0.1, 0.0, 0.0)), rotation=(0, side * math.radians(-12), 0), cuts=6))
    out.append(ball("wear_bowtie_knot", 0.055, c + Vector((0, -0.01, 0)), knot, coll))

    # sweater: a knitted shell over the chest and belly, cuffs top and bottom
    green, cuff = wmat("#4c9a6a", 0.95), wmat("#f6f2ec", 0.95)
    t_lo, t_hi = 0.15, 0.62
    out.append(grid_mesh("wear_sweater_body", shell_rows(t_lo, t_hi, 0.03, rows=12, n=40), green, coll, closed=True))
    out.append(M.tube("wear_sweater_collar", shell_rows(t_hi, t_hi, 0.05, rows=1, n=36)[0], 0.045, cuff, coll,
                      ring=8, subsurf=1))
    out.append(M.tube("wear_sweater_hem", shell_rows(t_lo, t_lo, 0.05, rows=1, n=36)[0], 0.045, cuff, coll,
                      ring=8, subsurf=1))

    # cape: hangs from the shoulders down his back, wider at the hem
    cape, clasp = wmat("#c0392b"), wmat("#f2b630", 0.45)
    back = shell_rows(0.18, t_neck, 0.05, rows=12, n=24, a0=math.radians(20), a1=math.radians(160), flare=0.14)
    out.append(grid_mesh("wear_cape_cloth", back[::-1], cape, coll, closed=False, thickness=0.025))
    out.append(M.tube("wear_cape_collar", shell_rows(t_neck, t_neck, 0.06, rows=1, n=36)[0], 0.04, cape, coll,
                      ring=8, subsurf=1))
    cfront, _n = cast((0.0, -5.0, M.zt(t_neck)), (0, 1, 0))
    out.append(ball("wear_cape_clasp", 0.05, cfront + Vector((0, -0.07, 0)), clasp, coll))
    return out


def build_wardrobe(coll, cast, info):
    obs = build_hats(coll, cast) + build_shoes(coll) + build_outfits(coll, cast)
    for ob in obs:
        ob.hide_render = True
    return obs


# ── portraits: his head and shoulders in every colour and hat, for the app's
#    small pictures (navbar, profile, players), so they need no 3D ────────────

def catalog_colors():
    """(id, hex) of every colour in backend/src/config/wardrobeCatalog.js, the one source of truth."""
    import os
    import re
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "backend", "src", "config",
                        "wardrobeCatalog.js")
    text = open(path, encoding="utf-8").read()
    return re.findall(r'\{ id: "([a-z]+)", slot: "color", hex: "(#[0-9a-f]{6})"', text)


_body_now = None


def set_body_color(hexcol):
    """Recolour his back and flippers: every unlinked colour input that holds the current body colour."""
    import bpy
    global _body_now
    old = M.lin(_body_now or M.COLORS["body"])
    for name in ("Clay.Body", "Clay.Blue"):
        for n in bpy.data.materials[name].node_tree.nodes:
            for inp in n.inputs:
                if inp.is_linked or inp.type != "RGBA":
                    continue
                v = tuple(inp.default_value)
                if all(abs(a - b) < 1e-4 for a, b in zip(v[:3], old[:3])):
                    inp.default_value = M.lin(hexcol)
    _body_now = hexcol


def portraits(arm, out_dir, size=256):
    import os
    import bpy
    rig = M.penguin_rig
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    rig.pose_at(arm, bpy.data.actions["face_neutral"], 0)
    # head and hat, down to the top of the belly; room above for the tallest hat
    cam = rig.camera("PortraitCam", (-1.2, -5.2, 2.3), (0, -0.08, 1.78), 50)
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle = math.radians(21)
    floor = bpy.data.objects.get("Floor")
    if floor:
        floor.hide_render = True
    scene.render.film_transparent = True
    fmt = scene.render.image_settings
    fmt.file_format, fmt.color_mode, fmt.quality = "WEBP", "RGBA", 86
    hats = (None,) + HATS
    for cid, hexcol in catalog_colors():
        set_body_color(hexcol)
        for hat in hats:
            for ob in bpy.data.objects:
                if ob.name.startswith("wear_"):
                    ob.hide_render = ob.name.split("_")[1] != hat
                elif ob.name.startswith("Hair_"):
                    ob.hide_render = hat is not None
            path = os.path.join(out_dir, f"{cid}_{hat or 'none'}.webp")
            if os.environ.get("PORTRAITS_RESUME") and os.path.exists(path):
                continue   # a run that crashed part-way picks up where it stopped
            M.render(path, (size, size), 1.0)
    fmt.file_format = "PNG"
    scene.render.film_transparent = False
    for ob in bpy.data.objects:
        if ob.name.startswith("wear_"):
            ob.hide_render = True
        elif ob.name.startswith("Hair_"):
            ob.hide_render = False
