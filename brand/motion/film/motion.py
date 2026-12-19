"""
Qaqpa coin motion: short MP4 clips for Telegram, rendered in Blender.

Re-render everything (one command, from any folder):

  /Applications/Blender.app/Contents/MacOS/Blender -b -t 6 -P \
    /Users/tairkaldybayev/codespace/zcash-hackathon/qaqpa/brand/motion/film/motion.py

Writes next to this file:
  loader-loop.mp4    512x512,   2.0 s loop: the coin turns 360 degrees, a glint crosses the chrome
  hero-loop.mp4      1080x1350, 6.0 s loop: the coin floats, turns slowly, a light band sweeps it
  youre-in.mp4       1080x1080, 3.5 s: turn to face-on, slit glows ("Payment seen"),
                     the two leaves part with one spring, light through the doorway ("You're in")
  youre-in-c2.mp4    the same story with the C-2 "coin Q" mark (light floods the Q's doorway)
  <clip>-poster.png  one still per clip, same size as the clip
  frames/<clip>-fNNN.png   key frames for review

Flags (after --):
  --clips loader,hero,youre-in,youre-in-c2   which clips (default: all four)
  --keyframes        only the key-frame PNGs (fast look before a full render)
  --no-video         skip the MP4 (posters and key frames only)
  --samples 40       Cycles samples (adaptive, OpenImageDenoise)
  --device GPU|CPU   Metal GPU by default
  --rough 0.08       chrome roughness
  --edge-mm 0.5      rounded edge radius (coin.py uses 1.15 mm on its disc)
  --swing out|in     B-10 leaves swing toward the viewer (out, default) or away
  --no-text          leave the "Payment seen" / "You're in" lines out

Geometry, materials, studio boxes and the render setup are reused from
../../3d/coin.py (executed as a library: its main() is not run, coin.py is
not modified). The coin here is the mark itself: B-10 is a 40 mm chrome coin
parted into two leaves around a pointed doorway, so each leaf is its own
object with a hinge on the outer rim and the gate can open.
"""

import argparse
import math
import os
import sys
import time
import types

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
BRAND = os.path.abspath(os.path.join(HERE, "..", ".."))
COIN_PY = os.path.join(BRAND, "3d", "coin.py")
FPS = 30

# Linear values that AgX (Medium High Contrast look) shows as a given sRGB grey.
# Measured with a flat world in this Blender (5.3): 0.0105 -> 10 (#0a0a0a),
# 0.375 -> 163 (#a3a3a3), 2.88 -> 237 (#ededed).
BG_LINEAR = 0.0105
TEXT_MUTED = 0.375
TEXT_WHITE = 2.88

FONTS = os.path.join(HERE, "fonts")  # OFL copies kept next to this script
FONT_DISPLAY = [  # Instrument Serif (tokens.css --font-display), then its fallbacks
    os.path.join(FONTS, "InstrumentSerif-Regular-latin.woff"),
    "/Library/Fonts/InstrumentSerif-Regular.ttf",
    os.path.expanduser("~/Library/Fonts/InstrumentSerif-Regular.ttf"),
    "/System/Library/Fonts/Supplemental/Iowan Old Style.ttc",
    "/System/Library/Fonts/Supplemental/Georgia.ttf",
]
FONT_SANS = [  # Geist (tokens.css --font-sans), then system sans
    os.path.join(FONTS, "Geist-Regular.ttf"),
    "/Library/Fonts/Geist-Regular.ttf",
    os.path.expanduser("~/Library/Fonts/Geist-Regular.ttf"),
    "/System/Library/Fonts/Helvetica.ttc",
]


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser(prog="motion.py")
    p.add_argument("--clips", default="loader,seen,confirm,hero,youre-in,youre-in-c2")
    p.add_argument("--drop-lights", default="", help="comma list of studio boxes to switch off (tests)")
    p.add_argument("--no-flatfix", action="store_true", help="old shading of the flat faces (tests)")
    p.add_argument("--keyframes", action="store_true")
    p.add_argument("--no-video", action="store_true")
    p.add_argument("--samples", type=int, default=40)
    p.add_argument("--device", default="GPU", choices=["GPU", "CPU"])
    p.add_argument("--swing", default="out", choices=["in", "out"])
    p.add_argument("--no-text", action="store_true")
    p.add_argument("--out", default=HERE)
    p.add_argument("--rough", type=float, default=0.08, help="chrome roughness")
    p.add_argument("--edge-mm", type=float, default=0.5, help="rounded edge radius, mm")
    p.add_argument("--suffix", default="")
    p.add_argument("--only-frames", default="", help="comma list of frames for --keyframes")
    return p.parse_args(argv)


ARGS = parse_args()


# ----------------------------------------------------------------------------
# coin.py as a library
# ----------------------------------------------------------------------------


def load_coin_lib():
    with open(COIN_PY) as fh:
        src = fh.read().rstrip()
    if not src.endswith("main()"):
        raise SystemExit("coin.py no longer ends with main(); update load_coin_lib()")
    src = src[: -len("main()")]
    saved = sys.argv
    sys.argv = ["coin.py", "--", "--svg", os.path.join(BRAND, "mark-mono.svg"),
                "--out", HERE, "--samples", str(ARGS.samples), "--device", ARGS.device]
    ns = {"__name__": "qaqpa_coin_lib", "__file__": COIN_PY}
    try:
        exec(compile(src, COIN_PY, "exec"), ns)
    finally:
        sys.argv = saved
    return types.SimpleNamespace(**ns)


C = load_coin_lib()
R, HALF_T = C.R, C.HALF_T
# coin.py rounds its disc with a 1.15 mm edge; on the parted leaves that reads
# as a thick dark outline around every piece, so the leaves get a crisper edge.
EDGE_R = ARGS.edge_mm * C.MM


# ----------------------------------------------------------------------------
# Easing
# ----------------------------------------------------------------------------


def clamp01(x):
    return max(0.0, min(1.0, x))


def smoothstep(a, b, x):
    t = clamp01((x - a) / (b - a))
    return t * t * (3 - 2 * t)


def ease_out_cubic(t):
    t = clamp01(t)
    return 1 - (1 - t) ** 3


def ease_out_quad(t):
    t = clamp01(t)
    return 1 - (1 - t) ** 2


def spring(t, zeta=0.5, wn=11.0):
    """Step response of a damped spring, 0 -> 1 with one overshoot."""
    if t <= 0:
        return 0.0
    wd = wn * math.sqrt(1 - zeta * zeta)
    return 1 - math.exp(-zeta * wn * t) * (math.cos(wd * t) + zeta * wn / wd * math.sin(wd * t))


# ----------------------------------------------------------------------------
# Mark outlines, in coin units (radius 1 = 20 mm), y up, coin centre at origin
# ----------------------------------------------------------------------------


def arc(cx, cy, r, a0, a1, step=0.5):
    n = max(2, int(math.ceil(abs(a1 - a0) / step)) + 1)
    out = []
    for k in range(n):
        a = math.radians(a0 + (a1 - a0) * k / (n - 1))
        out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out


def b10_left_leaf():
    """Left leaf of B-10.svg: coin r 192 at (256, 256), slit 14 wide, pointed
    door half-width 72 springing at y 330, door arcs r 144 centred on the
    opposite jamb. Counter-clockwise."""
    u = 1 / 192.0
    s, jx, ys, rd = 7 * u, 72 * u, (256 - 330) * u, 144 * u
    a_top = math.degrees(math.atan2(math.sqrt(1 - s * s), -s))
    a_bot = math.degrees(math.atan2(-math.sqrt(1 - jx * jx), -jx)) % 360
    ya = ys + math.sqrt(rd * rd - (s + jx) ** 2)
    a_apex = math.degrees(math.atan2(ya - ys, -s - jx))
    pts = arc(0, 0, 1, a_top, a_bot)          # outer rim, top of slit -> door foot
    pts += arc(jx, ys, rd, 180.0, a_apex)     # jamb (implicit) then door arc to apex
    return [(x * R, y * R) for x, y in pts]   # apex -> top closes along the slit


def c2_outline():
    """C-2.svg in its own frame: disc r 168, door 176 wide with a round top
    (r 88 on y -8), floor at y 90; the tail H64..212 V90..146 runs out through
    the rim. Outer CCW, door hole CW."""
    u = 1 / 168.0
    hw, floor, sy, dr = 88 * u, -90 * u, 8 * u, 88 * u
    tx1, ttop, tbot = 212 * u, -90 * u, -146 * u
    a0 = math.degrees(math.atan2(ttop, math.sqrt(1 - ttop * ttop)))
    a1 = math.degrees(math.atan2(tbot, math.sqrt(1 - tbot * tbot))) + 360
    outer = arc(0, 0, 1, a0, a1) + [(tx1, tbot), (tx1, ttop)]
    hole = [(-hw, floor)] + arc(0, sy, dr, 180.0, 0.0) + [(hw, floor)]
    return [[(x * R, y * R) for x, y in poly] for poly in (outer, hole)]


def solid(name, polys, offset_sign=-1.0):
    """Extrude a 2D outline into a 3.4 mm slab with a round 1.15 mm edge."""
    cu = bpy.data.curves.new(name + "_cu", "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    for poly in polys:
        sp = cu.splines.new("POLY")
        sp.points.add(len(poly) - 1)
        for p, (x, y) in zip(sp.points, poly):
            p.co = (x, y, 0.0, 1.0)
        sp.use_cyclic_u = True
        sp.use_smooth = True
    cu.extrude = HALF_T - EDGE_R
    cu.bevel_depth = EDGE_R
    cu.bevel_resolution = 6
    cu.offset = offset_sign * EDGE_R
    cobj = bpy.data.objects.new(name + "_cu", cu)
    bpy.context.scene.collection.objects.link(cobj)
    obj = C.bake_to_mesh(cobj, name)
    C.remove(cobj)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    C.smooth(obj, 35)
    if not ARGS.no_flatfix:
        flat_faces_sharp(obj)
    return obj


def flat_faces_sharp(obj):
    """Mark the edges between the flat faces and the round edge sharp. With
    auto-smooth at 35 degrees, the face's border normals were averaged with
    the first bevel step (about 12 degrees off), and the long fill triangles
    interpolated those bent normals. On a mirror that drew one hard horizontal
    line from the door apex to the rim on every face-on frame."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.normal_update()
    n = 0
    for e in bm.edges:
        if len(e.link_faces) != 2:
            continue
        a, b = (abs(f.normal.z) > 0.9999 for f in e.link_faces)
        if a != b:
            e.smooth = False
            n += 1
    bm.to_mesh(obj.data)
    bm.free()
    print(f"[motion] {obj.name}: {n} face-border edges marked sharp")


def checked_solid(name, polys, expect_min_x):
    """Build, and flip the bevel offset if the silhouette grew instead of
    staying on the outline (the sign depends on spline direction)."""
    obj = solid(name, polys, -1.0)
    mx = min(v.co.x for v in obj.data.vertices)
    if abs(mx - expect_min_x) > 0.5 * EDGE_R:
        C.remove(obj)
        obj = solid(name, polys, 1.0)
        mx = min(v.co.x for v in obj.data.vertices)
    zs = [v.co.z for v in obj.data.vertices]
    print(f"[motion] {name}: min x {mx:+.4f} (want {expect_min_x:+.4f}), "
          f"z {min(zs)/C.MM:.2f}..{max(zs)/C.MM:.2f} mm, {len(obj.data.vertices)} verts")
    return obj


# ----------------------------------------------------------------------------
# Materials
# ----------------------------------------------------------------------------


def new_material(name):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    m.node_tree.nodes.clear()
    return m, m.node_tree


def glow_material(name, band_soft=0.06 * R, vgrad=None):
    """Emission added on top of full transparency, in the rig's space: a
    vertical band of light |x| < halfwidth, fading out towards the coin's rim.
    Invisible at intensity 0. Seen through the slit it is a filament (SEEN).
    On CONFIRMED the band widens past the coin (band term 1 everywhere) and
    the radial range becomes 0..1.05 R, so the light is a soft round disc that
    fills the opened gate (a lit column between lit door arcs read as a bottle).
    vgrad = (y_floor, y_top, value_at_top): brighter at the floor, for C-2."""
    m, nt = new_material(name)
    n, ln = nt.nodes, nt.links
    out = n.new("ShaderNodeOutputMaterial")
    tc = n.new("ShaderNodeTexCoord")
    sep = n.new("ShaderNodeSeparateXYZ")
    ln.new(tc.outputs["Object"], sep.inputs[0])
    length = n.new("ShaderNodeVectorMath")
    length.operation = "LENGTH"
    ln.new(tc.outputs["Object"], length.inputs[0])
    radial = n.new("ShaderNodeMapRange")
    radial.name = "radial"
    radial.interpolation_type = "SMOOTHSTEP"
    radial.inputs["From Min"].default_value = 0.35 * R
    radial.inputs["From Max"].default_value = 0.97 * R
    radial.inputs["To Min"].default_value = 1.0
    radial.inputs["To Max"].default_value = 0.0
    ln.new(length.outputs["Value"], radial.inputs["Value"])
    absx = n.new("ShaderNodeMath")
    absx.operation = "ABSOLUTE"
    ln.new(sep.outputs["X"], absx.inputs[0])
    hw = n.new("ShaderNodeValue")
    hw.name = "halfwidth"
    hw.outputs[0].default_value = 0.05
    edge1 = n.new("ShaderNodeMath")
    edge1.operation = "ADD"
    edge1.inputs[1].default_value = band_soft  # soft edge of the band
    ln.new(hw.outputs[0], edge1.inputs[0])
    band = n.new("ShaderNodeMapRange")
    band.interpolation_type = "SMOOTHSTEP"
    band.inputs["To Min"].default_value = 1.0
    band.inputs["To Max"].default_value = 0.0
    ln.new(absx.outputs[0], band.inputs["Value"])
    ln.new(hw.outputs[0], band.inputs["From Min"])
    ln.new(edge1.outputs[0], band.inputs["From Max"])
    val = n.new("ShaderNodeValue")
    val.name = "intensity"
    val.outputs[0].default_value = 0.0
    m1 = n.new("ShaderNodeMath")
    m1.operation = "MULTIPLY"
    ln.new(radial.outputs["Result"], m1.inputs[0])
    ln.new(band.outputs["Result"], m1.inputs[1])
    shape = m1.outputs[0]
    if vgrad is not None:
        vg = n.new("ShaderNodeMapRange")
        vg.interpolation_type = "SMOOTHSTEP"
        vg.inputs["From Min"].default_value = vgrad[0]
        vg.inputs["From Max"].default_value = vgrad[1]
        vg.inputs["To Min"].default_value = 1.0
        vg.inputs["To Max"].default_value = vgrad[2]
        ln.new(sep.outputs["Y"], vg.inputs["Value"])
        m3 = n.new("ShaderNodeMath")
        m3.operation = "MULTIPLY"
        ln.new(shape, m3.inputs[0])
        ln.new(vg.outputs["Result"], m3.inputs[1])
        shape = m3.outputs[0]
    m2 = n.new("ShaderNodeMath")
    m2.operation = "MULTIPLY"
    ln.new(shape, m2.inputs[0])
    ln.new(val.outputs[0], m2.inputs[1])
    em = n.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (1, 1, 1, 1)
    ln.new(m2.outputs[0], em.inputs["Strength"])
    tr = n.new("ShaderNodeBsdfTransparent")
    add = n.new("ShaderNodeAddShader")
    ln.new(tr.outputs[0], add.inputs[0])
    ln.new(em.outputs[0], add.inputs[1])
    ln.new(add.outputs[0], out.inputs["Surface"])
    return m, val, hw, radial


def text_material(name, level):
    m, nt = new_material(name)
    n, ln = nt.nodes, nt.links
    out = n.new("ShaderNodeOutputMaterial")
    em = n.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (1, 1, 1, 1)
    em.inputs["Strength"].default_value = level
    tr = n.new("ShaderNodeBsdfTransparent")
    mix = n.new("ShaderNodeMixShader")
    val = n.new("ShaderNodeValue")
    val.name = "alpha"
    val.outputs[0].default_value = 0.0
    ln.new(val.outputs[0], mix.inputs[0])
    ln.new(tr.outputs[0], mix.inputs[1])
    ln.new(em.outputs[0], mix.inputs[2])
    ln.new(mix.outputs[0], out.inputs["Surface"])
    return m, val


def set_background():
    """Black for every ray that lights the coin; #0a0a0a only where the camera
    sees the background directly, so no compositing is needed for video."""
    w = bpy.context.scene.world
    nt = w.node_tree
    n, ln = nt.nodes, nt.links
    out = next(x for x in n if x.type == "OUTPUT_WORLD")
    black = n.get("Background")
    black.inputs["Color"].default_value = (0, 0, 0, 1)
    black.inputs["Strength"].default_value = 1.0
    grey = n.new("ShaderNodeBackground")
    grey.inputs["Color"].default_value = (BG_LINEAR, BG_LINEAR, BG_LINEAR, 1)
    grey.inputs["Strength"].default_value = 1.0
    lp = n.new("ShaderNodeLightPath")
    mix = n.new("ShaderNodeMixShader")
    ln.new(lp.outputs["Is Camera Ray"], mix.inputs[0])
    ln.new(black.outputs[0], mix.inputs[1])
    ln.new(grey.outputs[0], mix.inputs[2])
    ln.new(mix.outputs[0], out.inputs["Surface"])


# ----------------------------------------------------------------------------
# Scene objects
# ----------------------------------------------------------------------------


def empty(name, parent=None, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.parent = parent
    e.location = loc
    return e


def disc(name, radius, parent, z):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=160, radius=radius)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = (0, 0, z)
    return obj


def load_font(paths):
    for p in paths:
        if os.path.exists(p):
            try:
                f = bpy.data.fonts.load(p)
                print(f"[motion] font {os.path.basename(p)}")
                return f
            except Exception as e:  # noqa: BLE001
                print(f"[motion] font {p} failed: {e}")
    print("[motion] no brand font found, using Blender's built-in font")
    return None


class Model:
    """holder (float/push) -> tilter (lean of the spin axis) -> rig (stand up,
    spin about the coin's own vertical axis) -> parts; glow disc behind.
    coin.py's pose() turns about the world vertical after tilting, so a tilted
    coin wobbles and leans forward at 180 degrees; here the spin is inside the
    tilt, which keeps B-10's half-turn symmetry (needed for the hero loop)."""

    def __init__(self, kind):
        self.kind = kind
        self.holder = empty("holder")
        self.tilter = empty("tilter", self.holder)
        self.tilter.rotation_mode = "XYZ"
        self.rig = empty("rig", self.tilter)
        self.rig.rotation_mode = "XYZ"
        chrome = C.metal("chrome", ARGS.rough)
        self.leaves = []
        if kind == "b10":
            left = b10_left_leaf()
            right = [(-x, y) for x, y in reversed(left)]
            for side, poly in ((-1, left), (1, right)):
                obj = checked_solid(f"leaf_{'L' if side < 0 else 'R'}", [poly],
                                    -R if side < 0 else 7 / 192.0 * R)
                obj.data.materials.append(chrome)
                # Hinge on the outer rim: mesh origin at x = side * R.
                obj.data.transform(Matrix.Translation((-side * R, 0, 0)))
                obj.parent = self.rig
                obj.location = (side * R, 0, 0)
                obj.rotation_mode = "XYZ"
                self.leaves.append((obj, side))
            self.centre_shift = 0.0
        else:
            body = checked_solid("coin_q", c2_outline(), -R)
            body.data.materials.append(chrome)
            body.parent = self.rig
            self.body = body
        # Light behind the coin: invisible until the payment is seen.
        self.glow = disc("glow", 1.05 * R, self.rig, -0.22 * R)
        if kind == "b10":
            gm, self.glow_val, self.glow_w, self.radial = glow_material("glow_mat")
        else:
            # C-2's door has depth: brightest on the floor in the middle,
            # darker towards the jambs and the arch, so it reads as light
            # coming in, not a flat grey or white panel (a tombstone).
            gm, self.glow_val, self.glow_w, self.radial = glow_material(
                "glow_mat", band_soft=0.75 * R, vgrad=(-0.54 * R, 0.62 * R, 0.4))
            self.radial.inputs["From Min"].default_value = 0.25 * R
            self.radial.inputs["From Max"].default_value = 1.15 * R
        self.glow.data.materials.append(gm)
        self.glow.visible_shadow = False

    def key(self, f, yaw=0.0, tilt=0.0, loc=(0, 0, 0), swing=0.0, slide=0.0, glow=0.0,
            glow_w=0.05, radial=None):
        if radial is not None:
            for sock, v in zip(("From Min", "From Max"), radial):
                self.radial.inputs[sock].default_value = v
                self.radial.inputs[sock].keyframe_insert("default_value", frame=f)
        self.holder.location = loc
        self.holder.keyframe_insert("location", frame=f)
        self.tilter.rotation_euler = (math.radians(-tilt), 0, 0)  # + tilt: top leans back
        self.tilter.keyframe_insert("rotation_euler", frame=f)
        self.rig.rotation_euler = (math.radians(90), 0, math.radians(yaw))
        self.rig.keyframe_insert("rotation_euler", frame=f)
        sgn = 1.0 if ARGS.swing == "in" else -1.0
        for obj, side in self.leaves:
            # side -1 (left): +angle sends the inner edge away from the viewer.
            obj.rotation_euler = (0, math.radians(-side * sgn * swing), 0)
            obj.location = (side * (R + slide), 0, 0)
            obj.keyframe_insert("rotation_euler", frame=f)
            obj.keyframe_insert("location", frame=f)
        self.glow_val.outputs[0].default_value = glow
        self.glow_val.outputs[0].keyframe_insert("default_value", frame=f)
        self.glow_w.outputs[0].default_value = glow_w
        self.glow_w.outputs[0].keyframe_insert("default_value", frame=f)


class Caption:
    def __init__(self, cam, text, font, px, level, y_px, res, dist=2.0):
        w_units = dist * cam.data.sensor_width / cam.data.lens  # frame width at dist
        unit = w_units / res[0]
        cu = bpy.data.curves.new("txt_" + text, "FONT")
        cu.body = text
        if font is not None:
            cu.font = font
        cu.align_x = "CENTER"
        cu.align_y = "CENTER"
        cu.size = px * unit
        cu.resolution_u = 6
        obj = bpy.data.objects.new("txt_" + text, cu)
        bpy.context.scene.collection.objects.link(obj)
        obj.parent = cam
        self.base_y = (res[1] / 2 - y_px) * unit
        self.unit = unit
        obj.location = (0, self.base_y, -dist)
        m, self.alpha = text_material("txtmat_" + text, level)
        obj.data.materials.append(m)
        obj.visible_shadow = False
        obj.visible_glossy = False
        obj.visible_diffuse = False
        self.obj = obj

    def key(self, f, alpha, rise_px=0.0):
        self.alpha.outputs[0].default_value = alpha
        self.alpha.outputs[0].keyframe_insert("default_value", frame=f)
        self.obj.location.y = self.base_y + rise_px * self.unit
        self.obj.keyframe_insert("location", frame=f)


def make_camera(name, loc, target, lens, shift_y=0.0):
    cam = C.camera(name, loc, target, lens, 0.0, shift_y)
    cam.data.sensor_fit = "HORIZONTAL"
    return cam


# ----------------------------------------------------------------------------
# Render settings
# ----------------------------------------------------------------------------


def base_scene(w, h, frames):
    C.clear_scene()
    prefs = bpy.context.preferences.edit
    prefs.keyframe_new_interpolation_type = "LINEAR"
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    sc.render.fps, sc.render.fps_base = FPS, 1.0
    sc.frame_start, sc.frame_end = 1, frames
    return sc


def finish_render_settings(sc):
    C.setup_render()  # Cycles, Metal, adaptive samples, OIDN, AgX MHC
    cy = sc.cycles
    cy.samples = ARGS.samples
    cy.adaptive_threshold = 0.015
    cy.max_bounces = 6
    cy.glossy_bounces = 4
    cy.diffuse_bounces = 1
    cy.transparent_max_bounces = 4
    try:
        cy.denoising_use_gpu = True
    except Exception:
        pass
    sc.render.film_transparent = False
    sc.render.use_persistent_data = True
    sc.render.use_motion_blur = True
    sc.render.motion_blur_shutter = 0.5
    set_background()


def set_png(sc):
    s = sc.render.image_settings
    try:
        s.media_type = "IMAGE"
    except Exception:
        pass
    s.file_format = "PNG"
    s.color_mode = "RGB"
    s.color_depth = "8"


def set_video(sc):
    s = sc.render.image_settings
    try:
        s.media_type = "VIDEO"
    except Exception:
        pass
    s.file_format = "FFMPEG"
    s.color_mode = "RGB"
    try:
        s.color_depth = "8"  # 8-bit H.264 -> yuv420p
    except Exception:
        pass
    ff = sc.render.ffmpeg
    ff.format = "MPEG4"
    ff.codec = "H264"
    ff.constant_rate_factor = "HIGH"
    ff.ffmpeg_preset = "GOOD"
    ff.gopsize = FPS
    ff.audio_codec = "NONE"


def render_still(sc, frame, path):
    set_png(sc)
    sc.frame_set(frame)
    sc.render.filepath = path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    dt = time.time() - t0
    print(f"[motion] still {os.path.relpath(path, HERE)} frame {frame} in {dt:.1f}s")
    return dt


def render_video(sc, path):
    set_video(sc)
    tmp = path + ".part"
    sc.render.filepath = tmp
    sc.render.use_file_extension = False
    t0 = time.time()
    bpy.ops.render.render(animation=True)
    dt = time.time() - t0
    if os.path.exists(tmp):
        os.replace(tmp, path)
    else:  # some versions append the frame range
        d = os.path.dirname(tmp)
        cand = [x for x in os.listdir(d) if x.startswith(os.path.basename(tmp))]
        os.replace(os.path.join(d, cand[0]), path)
    mb = os.path.getsize(path) / 1e6
    print(f"[motion] video {os.path.basename(path)} {sc.frame_end} frames in {dt:.1f}s, {mb:.2f} MB")
    return dt, mb


# ----------------------------------------------------------------------------
# Clips
# ----------------------------------------------------------------------------


TURN_LIGHTS = {"sweep", "top", "rim_r", "rim_l", "wall", "floor",
               "ring0", "ring1", "ring2", "ring3", "ring4"}
HERO_LIGHTS = {"sweep", "top", "rim_r", "rim_l", "wall", "floor"}


def box_nodes(obj):
    return obj.data.materials[0].node_tree.nodes


def set_feather(obj, feather):
    """coin.py's soft boxes fade their edges with SMOOTHSTEP map ranges whose
    From Max is the feather (0.5 = fades all the way to the centre)."""
    for nd in box_nodes(obj):
        if nd.type == "MAP_RANGE" and nd.interpolation_type == "SMOOTHSTEP":
            nd.inputs["From Max"].default_value = feather


def scale_strength(obj, k):
    em = next(n for n in box_nodes(obj) if n.type == "EMISSION")
    mul = em.inputs["Strength"].links[0].from_node
    mul.inputs[1].default_value *= k


def soften_studio(lights):
    """Review fixes for the state clips and the demo reel (the hero keeps
    coin.py's boxes, so re-rendering it reproduces the shipped file).
    - sweep: its lower edge (feather 0.2) mirrored as one hard horizontal
      line across every face-on frame, at the door apex, drawing a T or a
      cross with the slit. Feather 0.7 turns the edge into a long gradient.
    - top: same treatment, so no second line appears in the tilted poses.
    - rings: five separate squares read as LED panels along the rim in
      edge-on frames; wider, much softer boxes merge into one band."""
    set_feather(lights["sweep"], 0.7)
    scale_strength(lights["sweep"], 1.25)
    set_feather(lights["top"], 0.6)
    for k in range(5):
        o = lights[f"ring{k}"]
        set_feather(o, 0.62)
        o.scale = (1.9, 1.2, 1.0)
        scale_strength(o, 0.85)
    for k in [x.strip() for x in ARGS.drop_lights.split(",") if x.strip()]:
        lights[k].hide_render = True


# One camera, one light set and one pose for every state clip (loader, seen,
# confirm), so the app can chain WAITING -> SEEN -> CONFIRMED without a cut:
# frame 1 of each is the same face-on coin.
STATE_SIZE = (512, 512)
STATE_CAM = ((0, -6.6, 1.05), (0, 0, 0), 85)
STATE_TILT = 8.0
SEEN_LO, SEEN_HI = 0.10, 0.42
SWEEP_UP = float(os.environ.get('QAQPA_SWEEP_UP', '12'))


def seen_glow(u):
    """SEEN breath, one cycle per loop: 0.10 at u = 0, 0.42 at u = 0.5."""
    return SEEN_LO + (SEEN_HI - SEEN_LO) * (0.5 - 0.5 * math.cos(2 * math.pi * u))


def state_scene(n_frames):
    sc = base_scene(*STATE_SIZE, n_frames)
    m = Model("b10")
    lights = C.build_studio()
    C.set_lights(lights, TURN_LIGHTS)
    soften_studio(lights)
    cam = make_camera("cam", *STATE_CAM)
    sc.camera = cam
    m.key(1, yaw=0, tilt=STATE_TILT)
    C.aim_sweep(lights["sweep"], m.rig, cam, SWEEP_UP, -3, roll=0.35)
    glint = Strip("glint", (0.55, 12.0), 10.0, el=7.0)
    return sc, m, cam, glint


def b10_open(ct, glow_before):
    """CONFIRMED for B-10, ct = seconds since the spring starts. The leaves
    open almost fully (75 degrees, slid 0.15 R out), so the opening becomes
    the whole coin; the light becomes a soft round disc capped at 1.6, which
    fades in over 0.6 s from 0.1 s before the spring instead of flashing."""
    open_ = spring(ct) if ct > 0 else 0.0
    flood = smoothstep(-0.1, 0.5, ct)
    swing, slide = 75.0 * open_, 0.15 * R * open_
    gap = R + slide - (R - 7 / 192.0 * R) * math.cos(math.radians(swing))
    glow = glow_before * (1 - flood) + 1.6 * flood
    glow_w = max(0.05 * R, gap + 0.012 * R, 0.05 * R + 1.15 * R * flood)
    radial = (0.35 * R * (1 - flood), (0.97 + 0.08 * flood) * R)
    return dict(swing=swing, slide=slide, glow=glow, glow_w=glow_w, radial=radial)


SEEN_RADIAL = (0.35 * R, 0.97 * R)


class Strip:
    """A tall, thin soft box that rides with the face's mirror direction and
    slides across the face once per window, so the glint moves slowly and
    reads as a sweep (a fixed light crosses a flat turning mirror in a frame)."""

    def __init__(self, name, size, strength, el, dist=10.0, roll=0.0):
        self.obj = C.softbox(name, (0, -dist, 0), (0, 0, 0), size, strength, 0.45)
        em = next(n for n in self.obj.data.materials[0].node_tree.nodes if n.type == "EMISSION")
        self.sock = em.inputs["Strength"].links[0].from_node.inputs[1]
        self.strength, self.el, self.dist, self.roll = strength, el, dist, roll
        self.prev = None

    def key(self, f, rig, cam, p, width):
        """p runs 0 -> 1 across one face-visible window (0.5 = face-on).
        The light sits at the azimuth of the visible face's mirror direction
        (measured from the posed rig, like coin.py's aim_sweep), offset by
        width * (1 - 2p) degrees, so it slides across the face once."""
        bpy.context.view_layer.update()
        c = rig.matrix_world.translation
        n = (rig.matrix_world.to_3x3() @ Vector((0, 0, 1))).normalized()
        v = (cam.matrix_world.translation - c).normalized()
        if n.dot(v) < 0:
            n = -n  # the back face is the one we see
        r = (2 * n.dot(v) * n - v).normalized()
        az_r = math.degrees(math.atan2(-r.x, -r.y))
        el_r = math.degrees(math.asin(max(-1.0, min(1.0, r.z))))
        az = az_r + width * (1.0 - 2.0 * p)
        self.last = (az_r, el_r)
        self.el = el_r
        o = self.obj
        o.location = C.sph(az, self.el, self.dist)
        q = (Vector((0, 0, 0)) - o.location).to_track_quat("-Z", "Y")
        q = q @ Euler((0, 0, self.roll)).to_quaternion()
        if self.prev is not None and q.dot(self.prev) < 0:
            q.negate()  # keep keys on one hemisphere for motion-blur sub-frames
        self.prev = q.copy()
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = q
        o.keyframe_insert("location", frame=f)
        o.keyframe_insert("rotation_quaternion", frame=f)
        fade = smoothstep(0.0, 0.2, p) * (1.0 - smoothstep(0.8, 1.0, p))
        self.sock.default_value = self.strength * fade
        self.sock.keyframe_insert("default_value", frame=f)


def frac(x):
    return x - math.floor(x)


def eased_half_turn(u, k=0.55):
    """Half a turn per loop (B-10 is symmetric, so 180 degrees looks like 360),
    slow near face-on (u = 0) and quicker through edge-on (u = 0.5)."""
    return -180.0 * (u - k * math.sin(2 * math.pi * u) / (2 * math.pi))


def loader_glint_p(u):
    """One glint per loop. It crosses the face while the coin eases back into
    face-on (u 0.62 -> 1) and is gone at u = 0, so frame 1 is the clean shared
    pose that seen-loop and confirm start from. Between u 0 and 0.62 the strip
    waits, invisible, on the side it enters from."""
    uu = frac(u)
    if uu >= 0.62:
        return (uu - 0.62) / 0.38
    return 1.0 if uu < 0.31 else 0.0


def clip_loader():
    """WAITING. 3 s loop, about 60 degrees/s on average and slower at face-on,
    so the mark stays readable for most of the loop (was 360 degrees in 2 s)."""
    N = 90
    sc, m, cam, glint = state_scene(N)
    for f in range(0, N + 2):  # 0 and N+1 for motion blur
        u = (f - 1) / N
        m.key(f, yaw=eased_half_turn(u), tilt=STATE_TILT, radial=SEEN_RADIAL)
        glint.key(f, m.rig, cam, loader_glint_p(u), width=14.0)
    finish_render_settings(sc)
    return sc, {"key": [1, 16, 31, 46, 61, 71, 79, 86], "poster": 1}


def clip_seen():
    """SEEN. 2.4 s loop, face-on and still; a filament of light breathes in
    the slit (0.10 -> 0.42 -> 0.10). Frame 1 = loader frame 1 + glow 0.10."""
    N = 72
    sc, m, cam, glint = state_scene(N)
    glint.key(1, m.rig, cam, 0.0, width=14.0)  # strip off, as at loader frame 1
    for f in range(0, N + 2):
        u = (f - 1) / N
        m.key(f, yaw=0, tilt=STATE_TILT, glow=seen_glow(u), glow_w=0.05 * R,
              radial=SEEN_RADIAL)
    finish_render_settings(sc)
    return sc, {"key": [1, 19, 37, 55], "poster": 37}


def clip_confirm():
    """CONFIRMED. Plays once: frame 1 = seen-loop frame 1 (pose and glow 0.10),
    a 0.25 s beat, the light comes up, the gate opens with one spring, hold."""
    N = 72
    sc, m, cam, glint = state_scene(N)
    glint.key(1, m.rig, cam, 0.0, width=14.0)
    for f in range(0, N + 2):
        t = (f - 1) / FPS
        k = b10_open(t - 0.35, SEEN_LO)
        if f <= 1:
            k = dict(swing=0.0, slide=0.0, glow=SEEN_LO, glow_w=0.05 * R, radial=SEEN_RADIAL)
        m.key(f, yaw=0, tilt=STATE_TILT, **k)
    finish_render_settings(sc)
    return sc, {"key": [1, 12, 16, 20, 26, 34, 72], "poster": 72}


def hero_yaw(u, k=0.55):
    """Half a turn per loop (B-10 is symmetric, so 180 degrees looks like 360),
    slow near the 3/4 view and quicker through edge-on."""
    return -22.0 - 180.0 * (u - k * math.sin(2 * math.pi * u) / (2 * math.pi))


def clip_hero():
    N = 180
    sc = base_scene(1080, 1350, N)
    m = Model("b10")
    lights = C.build_studio()
    C.set_lights(lights, TURN_LIGHTS)
    cam = make_camera("cam", (0, -7.7, 1.0), (0, 0, 0.05), 85, shift_y=-0.02)
    sc.camera = cam
    m.key(1, yaw=-22, tilt=7)
    C.aim_sweep(lights["sweep"], m.rig, cam, 18, -3, roll=0.35)
    band = Strip("band", (1.0, 14.0), 7.0, el=10.0, roll=0.15)
    for f in range(0, N + 2):  # 0 and N+1 for motion blur
        u = (f - 1) / N
        yaw = hero_yaw(u)
        tilt = 7 + 2.0 * math.sin(2 * math.pi * u + 0.6)
        bob = 0.055 * math.sin(2 * math.pi * u + math.pi / 2)
        m.key(f, yaw=yaw, tilt=tilt, loc=(0, 0, bob))
        # One slow band across the face per loop, during the slow 3/4 part.
        band.key(f, m.rig, cam, frac(u + 0.5), width=20.0)
    finish_render_settings(sc)
    return sc, {"key": [1, 20, 40, 70, 90, 120, 160], "poster": 1}


def youre_in_timeline(t):
    """Shared timing (seconds) for the 3.5 s 'You're in' clip."""
    turn = ease_out_quad(t / 0.95)
    seen_on = smoothstep(0.9, 1.2, t)
    pulse = 0.5 - 0.5 * math.cos(2 * math.pi * max(0.0, t - 0.9) / 0.95)
    confirm_t = t - 1.95
    return turn, seen_on, pulse, confirm_t


def clip_youre_in(kind):
    N = 105
    sc = base_scene(1080, 1080, N)
    m = Model(kind)
    lights = C.build_studio()
    C.set_lights(lights, HERO_LIGHTS | {"ring1", "ring3"})
    soften_studio(lights)
    if kind == "b10":
        # Door boxes on the horizon, 71 degrees either side. A leaf swung 30
        # degrees mirrors about 60 degrees off axis: the box's soft edge lies
        # across the open leaf (a gradient), and the spring's overshoot (~35
        # degrees, mirror ~70) carries a glint across each leaf.
        for k, az in enumerate((71, -71)):
            C.softbox(f"door{k}", C.sph(az, 2, 10), (0, 0, 0), (2.6, 7.5), 2.4, 0.4)
    cx = 0.0 if kind == "b10" else 0.12  # C-2: centre the Q (disc + tail), as the SVG does
    cam = make_camera("cam", (cx, -10.4, 0.45), (cx, 0, -0.36), 85)  # coin above centre
    sc.camera = cam
    m.key(1, yaw=0, tilt=0)
    C.aim_sweep(lights["sweep"], m.rig, cam, 17, 8, roll=0.55)
    font_d = load_font(FONT_DISPLAY)
    font_s = load_font(FONT_SANS)
    caps = None
    if not ARGS.no_text:
        seen = Caption(cam, "Payment seen", font_s, 54, TEXT_MUTED, 868, (1080, 1080))
        inn = Caption(cam, "You\u2019re in", font_d, 92, TEXT_WHITE, 868, (1080, 1080))
        caps = (seen, inn)
    for f in range(0, N + 2):  # 0 and N+1 for motion blur
        t = (f - 1) / FPS
        turn, seen_on, pulse, ct = youre_in_timeline(t)
        # Starts on a lit 3/4 pose (frame 1 is what Telegram shows before play).
        yaw = -35.0 * (1 - turn)
        glow = seen_on * (SEEN_LO + (SEEN_HI - SEEN_LO) * pulse)  # SEEN: a slow breath
        open_ = spring(ct) if ct > 0 else 0.0
        push = 0.35 * smoothstep(0.0, 3.5, t)           # slow camera push-in
        if kind == "b10":
            k = b10_open(ct, glow)
            m.key(f, yaw=yaw, tilt=0, loc=(0, -push, 0), **k)
        else:
            # One spring: the coin leans 4 degrees toward the viewer as the
            # light comes up; the face keeps part of the sweep, so it still
            # reads as chrome, and the doorway is the brightest thing in frame.
            flood = smoothstep(-0.1, 0.5, ct)
            m.key(f, yaw=yaw, tilt=-4.0 * open_, loc=(0, -push - 0.08 * open_, 0),
                  glow=glow * (1 - flood) + 2.4 * flood, glow_w=0.12 * R)
        if caps:
            a_seen = smoothstep(0.95, 1.25, t) * (1 - smoothstep(1.9, 2.05, t))
            a_in = smoothstep(2.1, 2.45, t)
            caps[0].key(f, a_seen, rise_px=-8 * (1 - smoothstep(0.95, 1.3, t)))
            caps[1].key(f, a_in, rise_px=-10 * (1 - ease_out_cubic((t - 2.1) / 0.5)))
    finish_render_settings(sc)
    return sc, {"key": [1, 16, 36, 52, 62, 70, 80, 105], "poster": 105}


CLIPS = {
    "loader": ("loader-loop", clip_loader),
    "seen": ("seen-loop", clip_seen),
    "confirm": ("confirm", clip_confirm),
    "hero": ("hero-loop", clip_hero),
    "youre-in": ("youre-in", lambda: clip_youre_in("b10")),
    "youre-in-c2": ("youre-in-c2", lambda: clip_youre_in("c2")),
}


def main():
    t_all = time.time()
    out = os.path.abspath(ARGS.out)
    fdir = os.path.join(out, "frames")
    os.makedirs(fdir, exist_ok=True)
    report = []
    for key in [c.strip() for c in ARGS.clips.split(",") if c.strip()]:
        stem, build = CLIPS[key]
        t0 = time.time()
        sc, plan = build()
        print(f"[motion] {stem}: scene built in {time.time() - t0:.1f}s")
        frames = plan["key"]
        if ARGS.only_frames:
            frames = [int(x) for x in ARGS.only_frames.split(",")]
        tk = 0.0
        if ARGS.keyframes:
            for f in frames:
                tk += render_still(sc, f, os.path.join(fdir, f"{stem}{ARGS.suffix}-f{f:03d}.png"))
            report.append((stem, f"{len(frames)} key frames in {tk:.1f}s"))
            continue
        tp = render_still(sc, plan["poster"], os.path.join(out, f"{stem}-poster.png"))
        if not ARGS.no_video:
            dt, mb = render_video(sc, os.path.join(out, f"{stem}.mp4"))
            report.append((stem, f"{sc.frame_end} frames in {dt:.0f}s ({dt / sc.frame_end:.2f}s/frame), "
                                 f"{mb:.2f} MB; poster {tp:.1f}s"))
        else:
            report.append((stem, f"poster {tp:.1f}s"))
    print("[motion] SUMMARY")
    for stem, line in report:
        print(f"[motion]   {stem}: {line}")
    print(f"[motion]   total wall time {time.time() - t_all:.1f}s")


main()
