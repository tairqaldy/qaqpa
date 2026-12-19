"""
Sprite frames for the CSS coin loader (brand/motion/css).

The B-10 "coin gate" as a solid chrome coin: the two leaves ARE the coin
(40 mm across, 3.4 mm thick, 1.15 mm rounded edges, the same as brand/3d),
and the pointed doorway and the slit go right through it. This reuses
brand/3d/coin.py (SVG import, curve bevel, chrome material, studio, render
settings) by running that file without its main(), so the light and the
finish match the other renders.

  /Applications/Blender.app/Contents/MacOS/Blender -b -t 6 -P \
    /Users/tairkaldybayev/codespace/zcash-hackathon/qaqpa/brand/motion/css/sprite.py -- \
    [--size 384] [--samples 128] [--open-samples 512] [--frames 36] [--open-frames 16] [--test]

B-10 is mirror-symmetric, so half a turn is a whole loop: the turn covers 180
degrees, 5 degrees a frame (frame 0 face-on, frame 18 edge-on).
Writes, all transparent, --size px square (2x the strip size):
  frames/turn-00..35.png    the coin closed
  frames/light-00..35.png   the light alone (white, alpha = how much light it adds)
  frames/open-00..15.png    the leaves swing open on the --ease-spring curve while
                            the coin drifts 12 degrees on, light behind the doorway
and the strips next to this script, at half --size and at --size (@2x):
  coin-turn.webp,  coin-turn@2x.webp    36 frames side by side
  coin-light.webp                       36 frames of the doorway light: white, alpha = light
                                        (soft, so one size serves every coin)
  coin-open.webp,  coin-open@2x.webp    16 frames
--test renders frames 0, 9, 18 of the turn and 0, 8, 15 of the opening into
frames/test/ and makes no strips.
"""

import argparse
import os
import sys
import tempfile
import time

import bmesh
import bpy
import numpy as np
from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
BRAND = os.path.abspath(os.path.join(HERE, "..", ".."))
COIN = os.path.join(BRAND, "3d", "coin.py")
B10 = os.path.join(BRAND, "explore", "gate", "B-10.svg")

# tokens.css --ease-spring, as (time, value) pairs: the one spring, the gate.
SPRING = [(0, 0), (.035, .06), (.08, .24), (.15, .53), (.23, .8), (.32, .97),
          (.40, 1.035), (.47, 1.04), (.58, 1.02), (.72, 1.004), (1, 1)]
OPEN_DEG = 52          # how far each leaf swings back
OPEN_YAW = -12         # the coin drifts on this far while it opens, so the depth reads
GLOW = 3.0             # emission of the light behind the doorway
DOOR_GAP = 0.03        # light distance behind the face, in coin radii
DOOR_Z = -1.2          # where the light ends up when the gate is open
BLOOM = 0.1            # soft bloom on the open frames
ROUGH = 0.12           # chrome roughness (coin.py uses 0.045 for the field)


def own_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser(prog="sprite.py")
    p.add_argument("--size", type=int, default=384)
    p.add_argument("--samples", type=int, default=128)
    p.add_argument("--open-samples", type=int, default=512)
    p.add_argument("--frames", type=int, default=36)
    p.add_argument("--open-frames", type=int, default=16)
    p.add_argument("--test", action="store_true")
    return p.parse_args(argv)


A = own_args()
OUT = os.path.join(HERE, "frames", "test") if A.test else os.path.join(HERE, "frames")


def load_coin_lib():
    """Run coin.py's definitions (not its main) with arguments it accepts."""
    saved = sys.argv
    sys.argv = [saved[0], "--", "--svg", B10, "--out", OUT, "--samples", str(A.samples)]
    src = open(COIN, encoding="utf-8").read()
    cut = src.rstrip().rfind("\nmain()")
    ns = {"__name__": "coin_lib", "__file__": COIN}
    exec(compile(src[:cut], COIN, "exec"), ns)
    sys.argv = saved
    return ns


C = load_coin_lib()
R, HALF_T, EDGE_R = C["R"], C["HALF_T"], C["EDGE_R"]


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def node_material(name):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    m.node_tree.nodes.clear()
    return m, m.node_tree


def emission(name, strength):
    m, nt = node_material(name)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (1, 1, 1, 1)
    em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m, em


def door_emission(name):
    """Light shaped like the doorway, in coin units (radius 1): B-10's
    pointed arch with a soft spill past its edges, brightest at the floor and
    fading upward, a trace in the slit, kept inside the coin's circle. Invisible from behind, so the light behind one face never covers
    the other face when the coin turns round."""
    m, nt = node_material(name)
    N = nt.nodes.new
    out = N("ShaderNodeOutputMaterial")
    em = N("ShaderNodeEmission")
    em.inputs["Color"].default_value = (1, 1, 1, 1)
    tr = N("ShaderNodeBsdfTransparent")
    mix = N("ShaderNodeMixShader")
    tc = N("ShaderNodeTexCoord")
    xyz = N("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], xyz.inputs[0])

    def math(op, a, b=None):
        n = N("ShaderNodeMath")
        n.operation = op
        for k, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[k].default_value = v
            else:
                nt.links.new(v, n.inputs[k])
        return n.outputs[0]

    def ramp(v, lo, hi, a, b):
        n = N("ShaderNodeMapRange")
        n.interpolation_type = "SMOOTHSTEP"
        nt.links.new(v, n.inputs["Value"])
        for k, val in (("From Min", lo), ("From Max", hi), ("To Min", a), ("To Max", b)):
            n.inputs[k].default_value = val
        return n.outputs["Result"]

    x, y = xyz.outputs["X"], xyz.outputs["Y"]
    # B-10's pointed doorway: jambs at |x| = .375, each side of the arch a
    # circle of radius .75 centred on the other jamb's line at y = -.385.
    ax = math("ABSOLUTE", x)
    dx = math("ADD", ax, 0.375)
    dy = math("MAXIMUM", math("ADD", y, 0.385), 0.0)
    dd = math("SQRT", math("ADD", math("MULTIPLY", dx, dx), math("MULTIPLY", dy, dy)))
    door = ramp(dd, 0.70, 0.86, 1.0, 0.0)                        # soft spill past the jambs
    rise = ramp(y, -0.95, 0.35, 1.0, 0.3)                        # floor bright, fading up
    slit = math("MULTIPLY", ramp(ax, 0.02, 0.07, 0.14, 0.0), ramp(y, 0.1, 0.3, 0.0, 1.0))
    r = math("SQRT", math("ADD", math("MULTIPLY", x, x), math("MULTIPLY", y, y)))
    circ = ramp(r, 0.92, 1.04, 1.0, 0.0)
    geo = N("ShaderNodeNewGeometry")
    front = math("SUBTRACT", 1.0, geo.outputs["Backfacing"])
    shape = math("MAXIMUM", math("MULTIPLY", door, rise), slit)
    fac = math("MULTIPLY", shape, math("MULTIPLY", circ, front))
    nt.links.new(fac, mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    return m, em


def build_leaves(tmp):
    """B-10 extruded to coin thickness with a rounded edge all round."""
    C["ARGS"].mark_size = 512 / 384          # leaf circle (r 192 of 512) = coin radius
    C["MARK_BEVEL"] = EDGE_R                  # build_mark: slab from -bevel to RELIEF
    C["RELIEF"] = 2 * HALF_T - EDGE_R
    vbox, items = C["flatten_svg"](B10)
    both = C["build_mark"](vbox, items, tmp, 24, 6, "leaves")
    both.data.transform(Matrix.Translation((0, 0, -(HALF_T - EDGE_R))))  # centre on z = 0
    mat = C["metal"]("chrome", ROUGH)
    leaves = []
    for sign, name in ((-1, "leaf_l"), (1, "leaf_r")):
        bm = bmesh.new()
        bm.from_mesh(both.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.x * sign < 0], context="VERTS")
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        me.materials.clear()
        me.materials.append(mat)
        obj = link(bpy.data.objects.new(name, me))
        C["smooth"](obj, 35)
        leaves.append(obj)
    zs = [v.co.z for v in both.data.vertices]
    xs = [v.co.x for v in both.data.vertices]
    print(f"[sprite] leaves z {min(zs)/C['MM']:.2f}..{max(zs)/C['MM']:.2f} mm, "
          f"x {min(xs)/C['MM']:.2f}..{max(xs)/C['MM']:.2f} mm")
    C["remove"](both)
    return leaves


def build_door(name, z, flip):
    """The doorway light: a square of coin size just behind one face, facing
    the coin; door_emission() gives it the doorway's shape."""
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in ((-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0))]
    face = bm.faces.new(vs)
    bm.normal_update()
    facing = 1.0 if flip else -1.0     # normal must point at the coin: +z behind, -z in front
    if face.normal.z * facing > 0:
        bmesh.ops.reverse_faces(bm, faces=[face])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    mat, em = door_emission(name + "_light")
    em.inputs["Strength"].default_value = GLOW
    me.materials.append(mat)
    door = link(bpy.data.objects.new(name, me))
    door.location = (0, 0, z)
    door.scale = (R, R, 1)
    door.visible_shadow = False
    camera_only(door, True)
    return door, em


def camera_only(obj, on):
    """On: only the camera sees the light, so the chrome faces never mirror it."""
    for k in ("visible_diffuse", "visible_glossy", "visible_transmission",
              "visible_volume_scatter"):
        setattr(obj, k, not on)


def fill_gaps():
    """coin.py's turntable ring has dark gaps; at 15-degree steps every other
    face mirrors one and goes black, which flickers at 24 px. Dimmer boxes in
    the gaps keep a soft band on every frame."""
    for k, az in enumerate((30, 95, 152, 208, 265, 330)):
        C["softbox"](f"fill{k}", C["sph"](az, 22, 11), (0, 0, 0), (4.0, 4.2), 1.1, 0.5, 0.4)


def hinge(rig, leaf, x):
    """Parent a leaf to an empty on its outer back edge, so it swings like a door."""
    h = link(bpy.data.objects.new(leaf.name + "_hinge", None))
    h.parent = rig
    h.location = (x, 0, -HALF_T)
    leaf.parent = h
    leaf.matrix_parent_inverse = Matrix.Translation((-x, 0, HALF_T))
    h.rotation_mode = "XYZ"
    return h


def spin(rig, tilt_deg, yaw_deg):
    """Like coin.py's pose(), but the yaw turns the coin about its own tilted
    vertical axis, so the back face leans away from the camera just like the
    front one and catches the same light (pose() leans it forward: black)."""
    m = (Matrix.Rotation(np.radians(90 - tilt_deg), 4, "X")
         @ Matrix.Rotation(np.radians(yaw_deg), 4, "Y"))
    rig.rotation_mode = "XYZ"
    rig.rotation_euler = m.to_euler("XYZ")


def spring(t):
    for (t0, v0), (t1, v1) in zip(SPRING[:-1], SPRING[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * (t - t0) / (t1 - t0)
    return 1.0


def ease_out(t):
    return 1 - (1 - t) ** 3


def half(px):
    """2x2 box downscale in premultiplied space, straight alpha out."""
    h, w = px.shape[0] // 2 * 2, px.shape[1] // 2 * 2
    p = px[:h, :w].copy()
    p[..., :3] *= p[..., 3:4]
    p = p.reshape(h // 2, 2, w // 2, 2, 4).mean(axis=(1, 3))
    p[..., :3] /= np.maximum(p[..., 3:4], 1e-6)
    return p


# ----------------------------------------------------------------------------
# Image work in display space (8-bit PNG values / 255), straight alpha on disk
# ----------------------------------------------------------------------------


def load_px(path):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)


def blur(a, sigma):
    r = max(1, int(3 * sigma))
    x = np.arange(-r, r + 1, dtype=np.float32)
    k = np.exp(-x * x / (2 * sigma * sigma))
    k /= k.sum()
    p = np.pad(a, r)
    p = np.apply_along_axis(lambda m: np.convolve(m, k, mode="valid"), 1, p)
    return np.apply_along_axis(lambda m: np.convolve(m, k, mode="valid"), 0, p)


def silhouette(alpha, pad=0):
    """Each row filled between the coin's outermost pixels: the coin plus its
    doorway and slit, nothing beside it."""
    solid = alpha > 0.1
    mask = np.zeros_like(alpha)
    for y in np.nonzero(solid.any(axis=1))[0]:
        xs = np.nonzero(solid[y])[0]
        mask[y, max(0, xs[0] - pad):xs[-1] + pad + 1] = 1.0
    return mask


def light_of(lit, dark, clip_to_coin=False):
    """How much the light added to a frame, as one channel, plus bloom."""
    lp = lit[..., :3] * lit[..., 3:4]
    dp = dark[..., :3] * dark[..., 3:4]
    add = np.clip(lp - dp, 0, 1).mean(axis=2)
    add = np.clip((add - 0.04) / 0.96, 0, 1)   # drop denoiser speckle between the two renders
    if clip_to_coin:   # near edge-on the light shows as slivers beside the coin
        add *= silhouette(dark[..., 3])
    s = lit.shape[0]
    bloom = 0.55 * blur(add, s * 0.025) + 0.45 * blur(add, s * 0.07)
    return np.clip(add, 0, 1), np.clip(bloom, 0, 1)


def save_png(px, path):
    h, w = px.shape[:2]
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=True)
    img.pixels.foreach_set(np.clip(px, 0, 1).astype(np.float32).ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def save_strips(frames, name, quality=85):
    """name.webp at half size and name@2x.webp at full size."""
    save_strip([half(f) for f in frames], os.path.join(HERE, name + ".webp"), quality)
    save_strip(frames, os.path.join(HERE, name + "@2x.webp"), quality)


def save_strip(frames, path, quality=85):
    strip = np.clip(np.concatenate(frames, axis=1), 0, 1).astype(np.float32)
    h, w = strip.shape[:2]
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=True)
    img.pixels.foreach_set(strip.ravel())
    img.filepath_raw = path
    img.file_format = "WEBP"
    img.save(filepath=path, quality=quality)
    bpy.data.images.remove(img)
    print(f"[sprite] {os.path.basename(path)} {w}x{h}, {os.path.getsize(path) / 1024:.0f} KB")


# ----------------------------------------------------------------------------


def main():
    t_start = time.time()
    os.makedirs(OUT, exist_ok=True)
    size, n, m = A.size, A.frames, A.open_frames
    C["clear_scene"]()
    with tempfile.TemporaryDirectory() as tmp:
        left, right = build_leaves(tmp)
    zf = -(HALF_T + DOOR_GAP * R)
    door_f, em_f = build_door("door_front", zf, False)   # lights the doorway from behind, seen from the front
    door_b, em_b = build_door("door_back", -zf, True)    # the same for the back view
    rig = C["make_rig"](left, right)
    door_f.parent = rig
    door_b.parent = rig
    lights = C["build_studio"]()
    fill_gaps()
    C["setup_render"]()
    C["set_lights"](lights, {"sweep", "top", "rim_r", "rim_l", "wall", "floor",
                             "ring0", "ring1", "ring2", "ring3", "ring4"})
    cam = C["camera"]("cam_turn", (0, -6.3, 1.0), (0, 0, 0), 85)
    C["pose"](rig, 8, 0)
    C["aim_sweep"](lights["sweep"], rig, cam, 18, -3, roll=0.35)
    render = C["render"]
    sc = bpy.context.scene

    turn_ids = [0, n // 4, n // 2] if A.test else list(range(n))
    open_ids = [0, m // 2, m - 1] if A.test else list(range(m))

    def lights_on(on):
        door_f.hide_render = not on
        door_b.hide_render = not on

    # Half a turn (B-10 is mirror-symmetric): closed coin, then the same frame
    # with light behind the doorway.
    turn, light = [], []
    for i in turn_ids:
        yaw = i * 180 / n
        spin(rig, 8, -yaw)
        lights_on(False)
        p_dark = os.path.join(OUT, f"turn-{i:02d}.png")
        render(p_dark, size, size, cam, False)
        lights_on(True)
        p_lit = os.path.join(OUT, f"lit-{i:02d}.png")
        render(p_lit, size, size, cam, False)
        dark, lit = load_px(p_dark), load_px(p_lit)
        os.remove(p_lit)
        add, bloom = light_of(lit, dark, clip_to_coin=True)
        glow = np.zeros_like(lit)
        glow[..., :3] = 1.0
        edge_on = min(1.0, abs(np.cos(np.radians(yaw))) * 3)  # 0 at 90 degrees
        glow[..., 3] = np.clip(add + 0.4 * bloom, 0, 1) * edge_on
        turn.append(dark)
        light.append(glow)
        save_png(glow, os.path.join(OUT, f"light-{i:02d}.png"))

    # Opening: starts at turn frame 0, the leaves swing back on the spring while
    # the coin drifts on OPEN_YAW degrees, and the doorway light steps back
    # behind them (fast, so the leaves never cut it). It keeps its shape and size.
    sc.cycles.samples = A.open_samples
    door_b.hide_render = True
    camera_only(door_f, False)   # now the leaves may catch the light as they open
    hl = hinge(rig, left, -R)
    hr = hinge(rig, right, R)
    opening = []
    for j in open_ids:
        t = j / (m - 1)
        a = OPEN_DEG * spring(t)
        spin(rig, 8, OPEN_YAW * ease_out(t))
        hl.rotation_euler = (0, np.radians(a), 0)
        hr.rotation_euler = (0, -np.radians(a), 0)
        u = min(1.0, t / 0.35)
        door_f.location = (0, 0, zf + (DOOR_Z * R - zf) * (1 - (1 - u) ** 2))
        door_f.hide_render = True
        p_dark = os.path.join(OUT, f"open-dark-{j:02d}.png")
        render(p_dark, size, size, cam, False)
        door_f.hide_render = False
        p_lit = os.path.join(OUT, f"open-{j:02d}.png")
        render(p_lit, size, size, cam, False)
        dark, lit = load_px(p_dark), load_px(p_lit)
        os.remove(p_dark)
        _, bloom = light_of(lit, dark)
        b = bloom[..., None] * BLOOM
        prem = lit[..., :3] * lit[..., 3:4]
        a_out = lit[..., 3:4] * (1 - b) + b
        rgb = (prem * (1 - b) + b) / np.maximum(a_out, 1e-6)
        frame = np.concatenate([rgb, a_out], axis=2)
        save_png(frame, p_lit)
        opening.append(frame)

    if not A.test:
        save_strips(turn, "coin-turn")
        save_strip([half(f) for f in light], os.path.join(HERE, "coin-light.webp"))   # soft: 1x is enough
        save_strips(opening, "coin-open")
    print(f"[sprite] done in {time.time() - t_start:.1f}s")

main()
