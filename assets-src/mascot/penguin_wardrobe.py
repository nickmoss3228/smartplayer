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
from mathutils import Euler, Matrix, Vector

M = None  # the build_penguin module, injected by it

# ids of the 3D items, by slot (the colours have no geometry)
HATS = ("beanie", "cap", "santa", "tophat", "crown", "beret", "party", "viking")
SHOES = ("rainboots", "sneakers", "valenki", "skates")
OUTFITS = ("scarf", "bowtie", "sweater", "cape", "medal")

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

# v2: the eyes sit on top of the head, and there is no room on it behind them:
# a hat seated back there slid off the back of his head and hid behind the eyes
# (seen from the front, it didn't show). So a hat perches ON his eyes, like a
# cartoon frog's: each is still modelled round a rim at `base` (sized for the v1
# head), then moved to sit over the eyes' tops, scaled and tipped back a little.
# The rim's centre is HAT_Y back of the crown's middle, at the head's surface
# there raised by -HAT_SINK (a negative sink lifts it clear, onto the eyes).
# PENGUIN_HAT="y,sink,tilt,scale" overrides these, for trying a seat.
HAT_Y = -0.02         # how far back of the crown's middle (+y is his back)
HAT_SINK = -0.26      # below the head's surface there (negative: above it, on the eyes)
HAT_TILT = 8          # degrees the hat tips back
HAT_SCALE = 0.92
_env = __import__("os").environ.get("PENGUIN_HAT")
if _env:
    HAT_Y, HAT_SINK, HAT_TILT, HAT_SCALE = (float(v) for v in _env.split(","))


def head_top(cast, y=HAT_Y):
    hit, _n = cast((0.0, y, 5.0), (0, 0, -1))
    return hit


def seat_hat(obs, base, cast):
    top = head_top(cast)
    anchor = Vector((0.0, HAT_Y, top.z - HAT_SINK))
    m = (Matrix.Translation(anchor) @ Matrix.Rotation(math.radians(-HAT_TILT), 4, "X")
         @ Matrix.Scale(HAT_SCALE, 4) @ Matrix.Translation(-base))
    for ob in obs:
        ob.matrix_basis = m @ ob.matrix_basis
    return obs


def build_hats(coll, cast):
    base = Vector((0.0, 0.0, 0.0))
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

    # beret: a soft flat disc tipped to his right, a band and a little stalk on top
    plum, plum_dk = wmat("#5b3f78", 0.95), wmat("#432d5a", 0.95)
    out.append(M.ellipsoid("wear_beret_cap", (0.52, 0.49, 0.13), plum, coll, base + Vector((0.07, 0.0, 0.13)),
                           rotation=(0, math.radians(-12), 0), cuts=8))
    out.append(ring("wear_beret_band", base + Vector((0, 0, 0.06)), 0.43, 0.41, 0.045, plum_dk, coll))
    out.append(cone("wear_beret_stalk", 0.03, 0.012, 0.09, base + Vector((0.08, 0.0, 0.29)), plum_dk, coll, verts=12))

    # party hat: an upright striped cone with a pompom
    sun, pink, sky = wmat("#f2c94c"), wmat("#e0457b"), wmat("#3f7fd0")
    ph, pr = 0.6, 0.32
    pbot = base + Vector((0, 0.0, 0.01))
    out.append(cone("wear_party_cone", pr, 0.01, ph, pbot + Vector((0, 0, ph / 2)), sun, coll, verts=32))
    for k, f in enumerate((0.22, 0.5)):
        out.append(ring(f"wear_party_stripe{k}", pbot + Vector((0, 0, ph * f)), pr * (1 - f) + 0.005,
                        pr * (1 - f) + 0.005, 0.03, pink, coll))
    out.append(ball("wear_party_pom", 0.08, pbot + Vector((0, 0, ph + 0.03)), sky, coll))

    # viking helmet: a steel dome, a leather band and two horns curving up and out
    steel, leather, horn = wmat("#9aa3ad", 0.45), wmat("#8a5a2b"), wmat("#f3ead8")
    out.append(dome("wear_viking_dome", (0.49, 0.47, 0.37), base, steel, coll))
    out.append(ring("wear_viking_band", base + Vector((0, 0, 0.03)), 0.49, 0.47, 0.06, leather, coll))
    out.append(cone("wear_viking_ridge", 0.04, 0.04, 0.5, base + Vector((0, 0, 0.33)), leather, coll,
                    rot=(math.radians(90), 0, 0), verts=12))
    for side in (1, -1):
        tag = "L" if side > 0 else "R"
        a = math.radians(48)
        root = base + Vector((side * 0.4, 0.0, 0.2))
        axis = Vector((side * math.sin(a), 0, math.cos(a)))
        out.append(cone(f"wear_viking_horn_{tag}", 0.085, 0.015, 0.36, root + axis * 0.18, horn, coll,
                        rot=(0, side * a, 0), verts=16))
    return seat_hat(out, base, cast)


# ── shoes: built round each foot, in the foot's own frame ─────────────────
#
# One shape for all of them, so they read as shoes and not as planks: a sole
# cut to a rounded footprint (wide at the toes, narrow at the heel) and an
# upper lofted from the sole's edge up and in to an opening round the leg,
# which sits over the heel. Each pair then adds its own trim: a shaft, laces,
# a stripe, a blade.

LEG_LOCAL = Vector((0.0, 0.23))   # the leg, in the foot's frame (toes towards -Y)
OPENING = 0.105                   # the opening round the leg
SKATE_LIFT = 0.14                 # the skate boot stands this high on its blade


def place_on_foot(ob, side):
    ob.location = Vector((side * M.FOOT_X, M.FOOT_Y, 0.0)) + ob.location
    ob.rotation_euler = Euler((0, 0, math.radians(side * 15)))


def footprint(scale=1.0, n=48):
    """The sole's outline, counter-clockwise: an egg with the wide end at the toes."""
    pts = []
    for k in range(n):
        s = 2 * math.pi * k / n
        rx = (0.265 + 0.075 * -math.sin(s)) * scale
        pts.append(Vector((rx * math.cos(s), -0.085 + 0.465 * scale * math.sin(s))))
    return pts


def _ray_hit(poly, origin, d):
    """Where a ray from `origin` along `d` leaves the closed polygon `poly` (2D)."""
    best = None
    for i in range(len(poly)):
        p, q = poly[i], poly[(i + 1) % len(poly)]
        e = q - p
        den = d.x * e.y - d.y * e.x
        if abs(den) < 1e-9:
            continue
        w = p - origin
        t = (w.x * e.y - w.y * e.x) / den
        u = (w.x * d.y - w.y * d.x) / den
        if t > 0 and 0 <= u <= 1 and (best is None or t < best):
            best = t
    return origin + d * best


def shoe_sole(name, side, mat, coll, thick=0.06, scale=1.04):
    tag = "L" if side > 0 else "R"
    bm = bmesh.new()
    bottom = [bm.verts.new((v.x, v.y, 0.0)) for v in footprint(scale)]
    face = bm.faces.new(bottom)
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    for v in [g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)]:
        v.co.z = thick
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = M.mesh_object(f"{name}_{tag}", bm, mat, coll, subsurf=1)
    bev = ob.modifiers.new("bevel", "BEVEL")
    bev.width, bev.segments = 0.02, 3
    ob.modifiers.move(len(ob.modifiers) - 1, 0)   # bevel before the subdivision
    place_on_foot(ob, side)
    return ob


def shoe_upper(name, side, mat, coll, base=0.05, top=0.26, toe=0.15, n=40):
    """The upper: rings from the sole's edge to the opening, high at the heel, low over the toes."""
    tag = "L" if side > 0 else "R"
    edge = footprint(1.0, n=64)
    rows = []
    # (how far in from the edge to the opening, height at the toe end, height at the heel end)
    for t, zt, zh in ((0.0, base, base), (0.12, toe * 0.8, top * 0.62), (0.32, toe, top * 0.82),
                      (0.6, toe * 1.15, top * 0.95), (0.85, top * 0.96, top), (1.0, top, top)):
        row = []
        for k in range(n + 1):
            a = 2 * math.pi * k / n
            d = Vector((math.cos(a), math.sin(a)))
            far = _ray_hit(edge, LEG_LOCAL, d)
            near = LEG_LOCAL + d * OPENING
            p = far.lerp(near, t)
            front = max(0.0, -d.y)          # 1 straight towards the toes
            z = zh + (zt - zh) * front ** 0.8
            row.append(Vector((p.x, p.y, z)))
        rows.append(row)
    ob = grid_mesh(f"{name}_{tag}", rows, mat, coll, closed=True, thickness=0.018)
    place_on_foot(ob, side)
    return ob


def leg_world(side):
    return Vector((side * 0.24, -0.05, 0.0))


def shaft(name, side, r, bottom, top, mat, coll, flare=1.08):
    """A boot's leg, up round the penguin's leg (world frame, not the foot's)."""
    tag = "L" if side > 0 else "R"
    c = leg_world(side) + Vector((0, 0, (bottom + top) / 2))
    return cone(f"{name}_{tag}", r, r * flare, top - bottom, c, mat, coll, verts=28)


def cuff(name, side, r, z, thick, mat, coll):
    tag = "L" if side > 0 else "R"
    c = leg_world(side) + Vector((0, 0, z))
    return ring(f"{name}_{tag}", c, r, r, thick, mat, coll)


def laces(name, side, mat, coll, count=3, z0=0.17, rise=0.03, width=0.17):
    """Short bars across the top of the foot, in front of the opening."""
    tag = "L" if side > 0 else "R"
    out = []
    for k in range(count):
        y = LEG_LOCAL.y - OPENING - 0.06 - 0.075 * k
        z = z0 + rise * (count - 1 - k) / max(1, count - 1)
        ob = M.rounded_box(f"{name}{k}_{tag}", (width - 0.02 * k, 0.03, 0.022), Vector((0, y, z)), mat, coll,
                           bevel=0.009, rotation=(math.radians(-28), 0, 0))
        place_on_foot(ob, side)
        out.append(ob)
    return out


def build_shoes(coll):
    out = []
    for side in (1, -1):
        tag = "L" if side > 0 else "R"

        # rain boots: glossy green, a tall shaft with a rolled rim, a darker sole
        g, gs = wmat("#4fae5a", 0.3), wmat("#2f7d3b", 0.5)
        out.append(shoe_sole("wear_rainboots_sole", side, gs, coll))
        out.append(shoe_upper("wear_rainboots_upper", side, g, coll, top=0.24, toe=0.16))
        out.append(shaft("wear_rainboots_shaft", side, 0.115, 0.18, 0.4, g, coll))
        out.append(cuff("wear_rainboots_rim", side, 0.128, 0.4, 0.022, gs, coll))

        # sneakers: white with a red sole, a red toe cap, laces and a collar
        w, r, grey = wmat("#f4f5f7"), wmat("#e04b4b"), wmat("#8f98a3")
        out.append(shoe_sole("wear_sneakers_sole", side, r, coll, thick=0.075))
        out.append(shoe_upper("wear_sneakers_upper", side, w, coll, top=0.22, toe=0.14))
        out += laces("wear_sneakers_lace", side, grey, coll, z0=0.17)
        out.append(cuff("wear_sneakers_collar", side, OPENING + 0.005, 0.225, 0.028, r, coll))

        # valenki: soft grey felt, tall and wide, no separate sole, a turned-down top
        f, fd = wmat("#8e8a86", 0.97), wmat("#77736f", 0.97)
        out.append(shoe_sole("wear_valenki_sole", side, fd, coll, thick=0.05, scale=1.02))
        out.append(shoe_upper("wear_valenki_upper", side, f, coll, top=0.26, toe=0.17))
        out.append(shaft("wear_valenki_shaft", side, 0.135, 0.2, 0.42, f, coll, flare=1.05))
        out.append(cuff("wear_valenki_fold", side, 0.15, 0.405, 0.035, fd, coll))

        # skates: a white boot laced up the front, a steel blade on two posts, curled at the toe;
        # the whole boot stands on the blade, SKATE_LIFT above the ground (his feet are hidden in shoes)
        sk, steel, lace = wmat("#f4f5f7"), wmat("#b9c3cf", 0.3), wmat("#9aa3ad")
        skate = []
        skate.append(shoe_sole("wear_skates_sole", side, sk, coll, thick=0.05))
        skate.append(shoe_upper("wear_skates_upper", side, sk, coll, top=0.24, toe=0.15))
        skate += laces("wear_skates_lace", side, lace, coll, count=2, z0=0.17)
        for k, y in enumerate((-0.3, 0.17)):
            post = M.rounded_box(f"wear_skates_post{k}_{tag}", (0.07, 0.08, 0.1), Vector((0, y, -0.05)), steel,
                                 coll, bevel=0.012)
            place_on_foot(post, side)
            skate.append(post)
        plate = M.rounded_box(f"wear_skates_blade_{tag}", (0.03, 0.82, 0.05), Vector((0, -0.08, -0.115)), steel, coll,
                              bevel=0.012)
        place_on_foot(plate, side)
        skate.append(plate)
        curl = [Vector((0, -0.47, -0.115)), Vector((0, -0.55, -0.1)), Vector((0, -0.59, -0.05)),
                Vector((0, -0.57, -0.01))]
        cu = M.tube(f"wear_skates_curl_{tag}", curl, 0.02, steel, coll, ring=8, subsurf=1)
        place_on_foot(cu, side)
        skate.append(cu)
        for ob in skate:
            ob.location.z += SKATE_LIFT
        out += skate
        out.append(shaft("wear_skates_shaft", side, 0.115, 0.18 + SKATE_LIFT, 0.4, sk, coll, flare=1.04))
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

    # medal: a ribbon round the neck, two straps down the chest to a gold disc
    ribbon, gold, gold_dk = wmat("#3f7fd0"), wmat("#f2b630", 0.45), wmat("#d99a1e", 0.45)
    out.append(M.tube("wear_medal_ribbon", shell_rows(t_neck - 0.015, t_neck - 0.015, 0.015, rows=1, n=36)[0], 0.026, ribbon, coll,
                      ring=8, subsurf=1))
    mc, _n = cast((0.0, -5.0, M.zt(0.5)), (0, 1, 0))
    disc = mc + Vector((0, -0.06, 0))
    for side in (1, -1):
        tag = "L" if side > 0 else "R"
        top, _n = cast((side * 0.13, -5.0, M.zt(t_neck - 0.01)), (0, 1, 0))
        out.append(M.tube(f"wear_medal_strap_{tag}", [top + Vector((0, -0.03, 0)), disc + Vector((side * 0.03, 0, 0.11))],
                          0.024, ribbon, coll, ring=8, subsurf=1))
    out.append(cone("wear_medal_disc", 0.12, 0.12, 0.035, disc, gold, coll, rot=(math.radians(90), 0, 0), verts=32))
    out.append(cone("wear_medal_boss", 0.07, 0.07, 0.02, disc + Vector((0, -0.022, 0)), gold_dk, coll,
                    rot=(math.radians(90), 0, 0), verts=24))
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
