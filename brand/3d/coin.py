"""
Qaqpa chrome coin: geometry, black studio, renders and a web GLB, all from one SVG mark.

Re-render everything for a new mark (one command, from any folder):

  /Applications/Blender.app/Contents/MacOS/Blender -b -t 6 -P \
    /Users/tairkaldybayev/codespace/zcash-hackathon/qaqpa/brand/3d/coin.py -- \
    --svg /Users/tairkaldybayev/codespace/zcash-hackathon/qaqpa/brand/mark-mono.svg \
    --out /Users/tairkaldybayev/codespace/zcash-hackathon/qaqpa/brand/3d

Writes into --out:
  renders/hero.png      1600x1000, 3/4 view, coin right of centre, background #0a0a0a
  renders/avatar.png    1024x1024, front-on, coin inside the circle crop, background #0a0a0a
  renders/turn-00.png .. turn-11.png   512x512, 30 degrees apart, transparent background
  coin.glb              web model: +Y up, faces +Z, radius 1 unit (= 20 mm), two materials
  studio-env.hdr        the turntable light rig as a 1024x512 equirect HDR for the web

Useful flags:
  --shots hero,avatar,turn,glb,env   which outputs to make (default: all)
  --quick                        half resolution, 24 samples, for fast checks
  --samples 160                  Cycles samples (adaptive, denoised)
  --device GPU|CPU               Metal GPU by default; CPU respects -t
  --finish proof|satin           proof: mirror field + satin mark (default)
                                 satin: satin field + mirror mark
  --relief emboss|deboss         raised mark (default) or cut into the face
  --mark-size 0.74               mark width as a fraction of the coin diameter
  --suffix _v2                   append to render file names (for iterations)

SVG support: path, rect, circle, ellipse, line, polyline, polygon, groups with
transforms, fill and stroke (circle/ellipse/rect strokes become exact rings,
other strokes are swept with a flat profile), currentColor, and clip-path (any
shapes inside the clipPath, applied as a boolean intersection). Fill colours
are ignored: everything that is painted becomes relief. Gradients, masks, text
and images are not supported; convert text to paths first.
"""

import argparse
import math
import os
import sys
import tempfile
import time
import xml.etree.ElementTree as ET

import addon_utils
import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

# ----------------------------------------------------------------------------
# Arguments
# ----------------------------------------------------------------------------


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser(prog="coin.py")
    p.add_argument("--svg", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--shots", default="hero,avatar,turn,glb,env")
    p.add_argument("--samples", type=int, default=160)
    p.add_argument("--quick", action="store_true")
    p.add_argument("--device", default="GPU", choices=["GPU", "CPU"])
    p.add_argument("--finish", default="proof", choices=["proof", "satin"])
    p.add_argument("--relief", default="emboss", choices=["emboss", "deboss"])
    p.add_argument("--mark-size", type=float, default=0.74)
    p.add_argument("--suffix", default="")
    p.add_argument("--glb-max-kb", type=int, default=480)
    return p.parse_args(argv)


ARGS = parse_args()

# ----------------------------------------------------------------------------
# Dimensions. 1 Blender unit = 20 mm, so the coin radius is 1.0.
# ----------------------------------------------------------------------------

MM = 1.0 / 20.0
R = 20 * MM                # 40 mm coin
HALF_T = 1.7 * MM          # 3.4 mm thick
EDGE_R = 1.15 * MM         # rounded edge radius
RELIEF = 0.6 * MM          # emboss height (or deboss depth)
MARK_BEVEL = 0.09 * MM     # rounded shoulder on the relief, catches light
BG_SRGB = (10, 10, 10)     # #0a0a0a

SVGNS = "http://www.w3.org/2000/svg"
ET.register_namespace("", SVGNS)
SHAPES = {"path", "rect", "circle", "ellipse", "polygon", "polyline", "line"}
SKIP = {"defs", "clipPath", "mask", "symbol", "title", "desc", "metadata",
        "style", "linearGradient", "radialGradient", "pattern", "filter",
        "text", "image"}


def local(tag):
    return tag.split("}")[-1]


def num(v, default=0.0):
    if v is None:
        return default
    v = v.strip()
    for unit in ("px", "pt", "mm", "cm", "in", "%"):
        if v.endswith(unit):
            v = v[: -len(unit)]
    try:
        return float(v)
    except ValueError:
        return default


def style_of(el):
    d = {}
    for k in ("fill", "stroke", "stroke-width", "clip-path", "transform",
              "display", "visibility", "fill-opacity", "opacity"):
        if el.get(k) is not None:
            d[k] = el.get(k).strip()
    st = el.get("style")
    if st:
        for part in st.split(";"):
            if ":" in part:
                k, v = part.split(":", 1)
                d[k.strip()] = v.strip()
    return d


# ----------------------------------------------------------------------------
# SVG flattening: one temporary SVG per painted thing, fills only
# ----------------------------------------------------------------------------


def ring_path(cx, cy, rx_out, ry_out, rx_in, ry_in):
    def ell(rx, ry):
        return (f"M{cx - rx} {cy} A{rx} {ry} 0 1 0 {cx + rx} {cy} "
                f"A{rx} {ry} 0 1 0 {cx - rx} {cy} Z ")
    d = ell(rx_out, ry_out)
    if rx_in > 0 and ry_in > 0:
        d += ell(rx_in, ry_in)
    return d


def stroke_to_fill(tag, el, w):
    """Exact ring for closed primitives; None means 'sweep the path'."""
    if tag == "circle":
        cx, cy, r = num(el.get("cx")), num(el.get("cy")), num(el.get("r"))
        return ring_path(cx, cy, r + w / 2, r + w / 2, r - w / 2, r - w / 2)
    if tag == "ellipse":
        cx, cy = num(el.get("cx")), num(el.get("cy"))
        rx, ry = num(el.get("rx")), num(el.get("ry"))
        return ring_path(cx, cy, rx + w / 2, ry + w / 2, rx - w / 2, ry - w / 2)
    if tag == "rect" and not el.get("rx") and not el.get("ry"):
        x, y = num(el.get("x")), num(el.get("y"))
        rw, rh = num(el.get("width")), num(el.get("height"))
        h = w / 2
        d = (f"M{x - h} {y - h} H{x + rw + h} V{y + rh + h} H{x - h} Z ")
        if rw > w and rh > w:
            d += f"M{x + h} {y + h} H{x + rw - h} V{y + rh - h} H{x + h} Z"
        return d
    return None


def clean_copy(el, fill):
    keep = {k: v for k, v in el.attrib.items()
            if k not in ("style", "stroke", "stroke-width", "clip-path",
                         "transform", "fill", "class", "id", "mask", "filter")}
    keep["fill"] = fill
    if fill == "none":
        keep["stroke"] = "#000"
    return ET.Element(f"{{{SVGNS}}}{local(el.tag)}", keep)


def flatten_svg(path):
    root = ET.parse(path).getroot()
    vb = root.get("viewBox")
    if vb:
        vx, vy, vw, vh = [float(x) for x in vb.replace(",", " ").split()]
    else:
        vx, vy = 0.0, 0.0
        vw, vh = num(root.get("width"), 512), num(root.get("height"), 512)
    clips = {cp.get("id"): cp for cp in root.iter(f"{{{SVGNS}}}clipPath")}
    items = []

    def clip_shapes(cid, transforms):
        cp = clips.get(cid)
        out = []
        if cp is None:
            return out
        tf = transforms + ([cp.get("transform")] if cp.get("transform") else [])
        for ch in cp.iter():
            if local(ch.tag) in SHAPES:
                t2 = tf + ([ch.get("transform")] if ch.get("transform") else [])
                out.append((clean_copy(ch, "#000"), t2))
        return out

    def walk(el, inherited, transforms, clip_chain):
        tag = local(el.tag)
        if tag in SKIP:
            return
        own = style_of(el)
        if own.get("display") == "none" or own.get("visibility") == "hidden":
            return
        st = dict(inherited)
        for k in ("fill", "stroke", "stroke-width"):
            if k in own:
                st[k] = own[k]
        tf = transforms + ([own["transform"]] if "transform" in own else [])
        chain = list(clip_chain)
        if "clip-path" in own and own["clip-path"].startswith("url("):
            cid = own["clip-path"][4:].strip(")#' \"")
            chain.append(clip_shapes(cid, tf))
        if tag in SHAPES:
            fill = st.get("fill", "#000")
            stroke = st.get("stroke", "none")
            if fill != "none" and tag not in ("line", "polyline"):
                items.append({"kind": "fill", "el": clean_copy(el, "#000"),
                              "tf": tf, "clips": chain})
            sw = num(st.get("stroke-width"), 1.0)
            if stroke != "none" and sw > 0:
                d = stroke_to_fill(tag, el, sw)
                if d is not None:
                    ring = ET.Element(f"{{{SVGNS}}}path", {"d": d, "fill": "#000"})
                    items.append({"kind": "fill", "el": ring, "tf": tf, "clips": chain})
                else:
                    items.append({"kind": "sweep", "el": clean_copy(el, "none"),
                                  "tf": tf, "clips": chain, "width": sw})
        for ch in el:
            walk(ch, st, tf, chain)

    walk(root, {}, [], [])
    return (vx, vy, vw, vh), items


def write_svg(path, vbox, el, transforms):
    vx, vy, vw, vh = vbox
    svg = ET.Element(f"{{{SVGNS}}}svg", {"viewBox": f"{vx} {vy} {vw} {vh}",
                                         "width": f"{vw}", "height": f"{vh}"})
    parent = svg
    for t in transforms:
        parent = ET.SubElement(parent, f"{{{SVGNS}}}g", {"transform": t})
    parent.append(el)
    ET.ElementTree(svg).write(path)


# ----------------------------------------------------------------------------
# Blender helpers
# ----------------------------------------------------------------------------


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("io_curve_svg", default_set=True)
    addon_utils.enable("io_scene_gltf2", default_set=True)


def import_svg(path):
    before = set(bpy.data.objects)
    bpy.ops.import_curve.svg(filepath=path)
    return [o for o in bpy.data.objects if o not in before and o.type == "CURVE"]


def remove(obj):
    data = obj.data
    bpy.data.objects.remove(obj, do_unlink=True)
    if data is not None and data.users == 0:
        if isinstance(data, bpy.types.Mesh):
            bpy.data.meshes.remove(data)
        elif isinstance(data, bpy.types.Curve):
            bpy.data.curves.remove(data)


def bake_to_mesh(obj, name):
    """Evaluate modifiers / curve geometry into a plain mesh object."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    me.transform(ev.matrix_world)
    new = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(new)
    return new


def boolean(target, cutter, op):
    mod = target.modifiers.new("bool", "BOOLEAN")
    mod.operation = op
    mod.solver = "EXACT"
    mod.object = cutter
    out = bake_to_mesh(target, target.name)
    remove(target)
    return out


def join_meshes(objs, name):
    bm = bmesh.new()
    for o in objs:
        tmp = o.data.copy()
        tmp.transform(o.matrix_world)
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    for o in objs:
        remove(o)
    return obj


def smooth(obj, angle=32):
    me = obj.data
    me.shade_smooth()
    try:
        me.set_sharp_from_angle(angle=math.radians(angle))
    except Exception:
        pass


# ----------------------------------------------------------------------------
# Mark geometry
# ----------------------------------------------------------------------------


def build_mark(vbox, items, tmpdir, curve_res, bevel_res, label):
    vx, vy, vw, vh = vbox
    # Measure how the importer maps the viewBox into Blender space.
    ref_path = os.path.join(tmpdir, "ref.svg")
    write_svg(ref_path, vbox, ET.Element(f"{{{SVGNS}}}rect", {
        "x": str(vx), "y": str(vy), "width": str(vw), "height": str(vh)}), [])
    ref = import_svg(ref_path)[0]
    pts = [ref.matrix_world @ Vector(c) for c in ref.bound_box]
    minx, maxx = min(p.x for p in pts), max(p.x for p in pts)
    miny, maxy = min(p.y for p in pts), max(p.y for p in pts)
    remove(ref)
    size = ARGS.mark_size * 2 * R
    s = size / max(maxx - minx, maxy - miny)
    centre = Vector(((minx + maxx) / 2, (miny + maxy) / 2, 0))
    norm = Matrix.Scale(s, 4) @ Matrix.Translation(-centre)

    # Relief: solid from z=-MARK_BEVEL (buried) to z=RELIEF.
    ext = max((RELIEF - MARK_BEVEL) / 2, 0.0005)
    zc = -MARK_BEVEL + MARK_BEVEL + ext  # centre of the extruded slab

    def unit_radius(cu):
        # Curve.transform() also scales point radius, which multiplies bevel
        # and extrude; reset it so the sizes below are in final units.
        for sp in cu.splines:
            for pt in list(sp.bezier_points) + list(sp.points):
                pt.radius = 1.0

    def prep_curve(obj, depth_ext, bevel):
        cu = obj.data
        cu.transform(norm @ obj.matrix_world)
        obj.matrix_world = Matrix.Identity(4)
        unit_radius(cu)
        cu.dimensions = "2D"
        cu.fill_mode = "BOTH"
        cu.resolution_u = curve_res
        for sp in cu.splines:
            sp.resolution_u = curve_res
            sp.use_smooth = True
        cu.extrude = depth_ext
        cu.bevel_depth = bevel
        cu.bevel_resolution = bevel_res
        cu.offset = -bevel
        return obj

    def clip_solids(chain, n):
        solids = []
        for shapes in chain:
            parts = []
            for j, (el, tf) in enumerate(shapes):
                p = os.path.join(tmpdir, f"clip_{n}_{len(solids)}_{j}.svg")
                write_svg(p, vbox, el, tf)
                for c in import_svg(p):
                    prep_curve(c, 1.0, 0.0)
                    parts.append(bake_to_mesh(c, "clip"))
                    remove(c)
            if parts:
                solids.append(join_meshes(parts, "clip") if len(parts) > 1 else parts[0])
        return solids

    pieces = []
    for n, it in enumerate(items):
        p = os.path.join(tmpdir, f"item_{n}.svg")
        write_svg(p, vbox, it["el"], it["tf"])
        curves = import_svg(p)
        for c in curves:
            if it["kind"] == "fill":
                prep_curve(c, ext, MARK_BEVEL)
            else:  # sweep a flat rectangle along an open or closed stroke
                cu = c.data
                cu.transform(norm @ c.matrix_world)
                c.matrix_world = Matrix.Identity(4)
                unit_radius(cu)
                w = it["width"] * s
                prof = bpy.data.curves.new("profile", "CURVE")
                prof.dimensions = "2D"
                sp = prof.splines.new("POLY")
                sp.points.add(3)
                hh = RELIEF / 2 + MARK_BEVEL / 2
                for k, (px, py) in enumerate([(-w / 2, -hh), (w / 2, -hh),
                                              (w / 2, hh), (-w / 2, hh)]):
                    sp.points[k].co = (px, py, 0, 1)
                sp.use_cyclic_u = True
                pobj = bpy.data.objects.new("profile", prof)
                bpy.context.scene.collection.objects.link(pobj)
                cu.dimensions = "3D"
                cu.twist_mode = "Z_UP"
                cu.bevel_mode = "OBJECT"
                cu.bevel_object = pobj
                cu.use_fill_caps = True
                cu.resolution_u = curve_res
            c.location.z = zc
            m = bake_to_mesh(c, f"{label}_part")
            if it["kind"] == "sweep":
                remove(c.data.bevel_object)
            remove(c)
            for clip in clip_solids(it["clips"], n):
                m = boolean(m, clip, "INTERSECT")
                remove(clip)
            pieces.append(m)
    mark = join_meshes(pieces, label)
    bm = bmesh.new()
    bm.from_mesh(mark.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mark.data)
    bm.free()
    smooth(mark, 35)
    return mark


# ----------------------------------------------------------------------------
# Coin body (lathe of a 2D profile)
# ----------------------------------------------------------------------------


def build_body(segments, arc_steps, name="coin_body"):
    prof = []
    # Top face: centre outwards (a few rings keep long thin triangles away).
    flat_r = R - EDGE_R
    for k in range(0, 4):
        prof.append((flat_r * k / 3, HALF_T))
    # Rounded edge, top quarter.
    for k in range(1, arc_steps + 1):
        a = math.pi / 2 * (1 - k / arc_steps)
        prof.append((flat_r + EDGE_R * math.cos(a),
                     HALF_T - EDGE_R + EDGE_R * math.sin(a)))
    # Straight side band, then mirror.
    side = HALF_T - EDGE_R
    if side > 1e-6:
        prof.append((R, 0.0))
    lower = [(r, -z) for (r, z) in reversed(prof) if abs(z) > 1e-9]
    prof = prof + lower

    bm = bmesh.new()
    rings = []
    for (r, z) in prof:
        ring = []
        if r < 1e-9:
            ring = [bm.verts.new((0, 0, z))]
        else:
            for i in range(segments):
                t = 2 * math.pi * i / segments
                ring.append(bm.verts.new((r * math.cos(t), r * math.sin(t), z)))
        rings.append(ring)
    for a, b in zip(rings[:-1], rings[1:]):
        if len(a) == 1:
            for i in range(segments):
                bm.faces.new((a[0], b[i], b[(i + 1) % segments]))
        elif len(b) == 1:
            for i in range(segments):
                bm.faces.new((a[i], b[0], a[(i + 1) % segments]))
        else:
            for i in range(segments):
                j = (i + 1) % segments
                bm.faces.new((a[i], b[i], b[j], a[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    smooth(obj, 30)
    return obj


# ----------------------------------------------------------------------------
# Materials
# ----------------------------------------------------------------------------


def metal(name, rough, color=(0.9, 0.9, 0.91), coat=0.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = 1.0
    b.inputs["Roughness"].default_value = rough
    if "Specular Tint" in b.inputs and b.inputs["Specular Tint"].type == "RGBA":
        b.inputs["Specular Tint"].default_value = (1, 1, 1, 1)
    if coat > 0 and "Coat Weight" in b.inputs:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = 0.02
    m.use_backface_culling = True  # closed meshes: glTF doubleSided = false
    m.diffuse_color = (*color, 1)
    m.metallic = 1.0
    m.roughness = rough
    return m


def finish_materials():
    if ARGS.finish == "proof":
        field = metal("chrome_mirror", 0.045)
        mark = metal("chrome_satin", 0.3, color=(0.95, 0.95, 0.95))
    else:
        field = metal("chrome_satin", 0.2)
        mark = metal("chrome_mirror", 0.06)
    return field, mark


# ----------------------------------------------------------------------------
# Coin assembly
# ----------------------------------------------------------------------------


def build_coin(vbox, items, tmpdir, lod):
    if lod == "render":
        seg, arc, cres, bres = 256, 10, 24, 3
    else:
        seg, arc, cres, bres = 128, 6, 10, 1
    body = build_body(seg, arc)
    front = build_mark(vbox, items, tmpdir, cres, bres, "mark_front")
    field_mat, mark_mat = finish_materials()
    if ARGS.relief == "emboss":
        front.matrix_world = Matrix.Translation((0, 0, HALF_T))
        back = bpy.data.objects.new("mark_back", front.data.copy())
        bpy.context.scene.collection.objects.link(back)
        back.matrix_world = Matrix.Rotation(math.pi, 4, "Y") @ Matrix.Translation((0, 0, HALF_T))
        mark = join_meshes([front, back], "coin_mark")
        mark.data.materials.append(mark_mat)
        body.data.materials.append(field_mat)
        smooth(mark, 35)
        return body, mark
    # Deboss: cut the mark into both faces; the cut walls get the mark material.
    front.matrix_world = (Matrix.Translation((0, 0, HALF_T - RELIEF))
                          @ Matrix.Diagonal((1, 1, 3, 1)))
    back = bpy.data.objects.new("mark_back", front.data.copy())
    bpy.context.scene.collection.objects.link(back)
    back.matrix_world = Matrix.Rotation(math.pi, 4, "Y") @ front.matrix_world
    cutter = join_meshes([front, back], "cutter")
    cutter.data.materials.append(mark_mat)
    body.data.materials.append(field_mat)
    body = boolean(body, cutter, "DIFFERENCE")
    remove(cutter)
    smooth(body, 35)
    return body, None


# ----------------------------------------------------------------------------
# Studio
# ----------------------------------------------------------------------------


def softbox_material(name, strength, feather=0.3, top_bias=0.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (1, 1, 1, 1)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["UV"], sep.inputs[0])

    def edge_mask(sock):
        a = nt.nodes.new("ShaderNodeMath"); a.operation = "SUBTRACT"
        a.inputs[1].default_value = 0.5
        nt.links.new(sock, a.inputs[0])
        b = nt.nodes.new("ShaderNodeMath"); b.operation = "ABSOLUTE"
        nt.links.new(a.outputs[0], b.inputs[0])
        c = nt.nodes.new("ShaderNodeMath"); c.operation = "SUBTRACT"
        c.inputs[0].default_value = 0.5
        nt.links.new(b.outputs[0], c.inputs[1])
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.interpolation_type = "SMOOTHSTEP"
        mr.inputs["From Min"].default_value = 0.0
        mr.inputs["From Max"].default_value = max(feather, 1e-4)
        nt.links.new(c.outputs[0], mr.inputs["Value"])
        return mr.outputs["Result"]

    mx = edge_mask(sep.outputs["X"])
    my = edge_mask(sep.outputs["Y"])
    mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"
    nt.links.new(mx, mul.inputs[0]); nt.links.new(my, mul.inputs[1])
    last = mul.outputs[0]
    if top_bias > 0:
        g = nt.nodes.new("ShaderNodeMapRange")
        g.inputs["From Min"].default_value = 0.0
        g.inputs["From Max"].default_value = 1.0
        g.inputs["To Min"].default_value = 1.0 - top_bias
        g.inputs["To Max"].default_value = 1.0
        nt.links.new(sep.outputs["Y"], g.inputs["Value"])
        mul2 = nt.nodes.new("ShaderNodeMath"); mul2.operation = "MULTIPLY"
        nt.links.new(last, mul2.inputs[0]); nt.links.new(g.outputs["Result"], mul2.inputs[1])
        last = mul2.outputs[0]
    s = nt.nodes.new("ShaderNodeMath"); s.operation = "MULTIPLY"
    s.inputs[1].default_value = strength
    nt.links.new(last, s.inputs[0])
    nt.links.new(s.outputs[0], em.inputs["Strength"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return m


def softbox(name, loc, target, size, strength, feather=0.3, top_bias=0.0, roll=0.0):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    sx, sy = size[0] / 2, size[1] / 2
    vs = [bm.verts.new(v) for v in [(-sx, -sy, 0), (sx, -sy, 0), (sx, sy, 0), (-sx, sy, 0)]]
    f = bm.faces.new(vs)
    for loop, co in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        loop[uv].uv = co
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    d = Vector(target) - Vector(loc)
    q = d.to_track_quat("-Z", "Y")
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = q @ Euler((0, 0, roll)).to_quaternion()
    obj.data.materials.append(softbox_material(name + "_mat", strength, feather, top_bias))
    obj.visible_camera = False
    obj.visible_shadow = False
    return obj


def build_studio():
    w = bpy.data.worlds.new("black")
    try:
        w.use_nodes = True
    except Exception:
        pass
    bg = w.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0, 0, 0, 1)
    bg.inputs["Strength"].default_value = 0.0
    bpy.context.scene.world = w
    lights = {}
    # Fixed boxes, placed by direction from the coin: az = degrees left of the
    # camera axis (camera at -Y), el = degrees up. All boxes aim at the coin.
    # Overhead box: top edge highlight, top shoulders of the relief.
    lights["top"] = softbox("top", sph(10, 72, 10), (0, 0, 0), (10.0, 5.0), 2.2, 0.35)
    # Thin vertical strips behind left and right: crisp rim lines on the edge.
    lights["rim_r"] = softbox("rim_r", sph(-118, 8, 10), (0, 0, 0), (0.55, 11.0), 22.0, 0.3)
    lights["rim_l"] = softbox("rim_l", sph(128, 14, 10), (0, 0, 0), (0.4, 11.0), 12.0, 0.3)
    # Broad soft wall on the right: a wide gradient band along the visible edge.
    lights["wall"] = softbox("wall", sph(-104, 16, 11), (0, 0, 0), (7.0, 10.0), 2.2, 0.45, 0.5)
    # Dim low fill so the bottom edge keeps its shape.
    lights["floor"] = softbox("floor", sph(-25, -42, 10), (0, 0, 0), (10.0, 4.0), 0.35, 0.45)
    # Sweep: placed per shot by aim_sweep() relative to the face's mirror
    # direction, so the field shows a soft gradient and the satin mark sits in light.
    lights["sweep"] = softbox("sweep", (0, -10, 0), (0, 0, 0), (8.0, 7.0), 4.0, 0.2, 0.35)
    # Turntable only: a ring of soft boxes around the coin at mid height, with
    # dark gaps between them, so the mirror face has something to show at every
    # angle of the turn and the gaps still give chrome its black bands.
    for k, az in enumerate((65, 125, 180, 235, 295)):
        lights[f"ring{k}"] = softbox(f"ring{k}", sph(az, 22, 11), (0, 0, 0),
                                     (4.6, 4.2), 2.6, 0.32, 0.4)
    return lights


def sph(az, el, dist):
    az, el = math.radians(az), math.radians(el)
    return (-dist * math.cos(el) * math.sin(az), -dist * math.cos(el) * math.cos(az),
            dist * math.sin(el))


def aim_sweep(light, rig, cam, up_deg, side_deg, dist=11.0, roll=0.0):
    """Put the sweep box near the mirror direction of the coin face."""
    bpy.context.view_layer.update()
    n = (rig.matrix_world.to_3x3() @ Vector((0, 0, 1))).normalized()
    c = rig.matrix_world.translation
    v = (cam.location - c).normalized()
    r = (2 * n.dot(v) * n - v).normalized()
    up = (Vector((0, 0, 1)) - Vector((0, 0, 1)).dot(r) * r).normalized()
    side = r.cross(up).normalized()
    d = (r + math.tan(math.radians(up_deg)) * up
         + math.tan(math.radians(side_deg)) * side).normalized()
    light.location = c + d * dist
    q = (c - light.location).to_track_quat("-Z", "Y")
    light.rotation_mode = "QUATERNION"
    light.rotation_quaternion = q @ Euler((0, 0, roll)).to_quaternion()


def set_lights(lights, on):
    for k, o in lights.items():
        hide = k not in on
        o.hide_render = hide
        o.hide_viewport = hide


# ----------------------------------------------------------------------------
# Render setup and output
# ----------------------------------------------------------------------------


def setup_render():
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    cy = sc.cycles
    if ARGS.device == "GPU":
        try:
            prefs = bpy.context.preferences.addons["cycles"].preferences
            prefs.compute_device_type = "METAL"
            prefs.get_devices()
            for d in prefs.devices:
                d.use = d.type != "CPU"
            cy.device = "GPU"
        except Exception as e:  # noqa: BLE001
            print("GPU not available, using CPU:", e)
            cy.device = "CPU"
    cy.samples = 24 if ARGS.quick else ARGS.samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.01
    cy.use_denoising = True
    try:
        cy.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    cy.max_bounces = 8
    cy.glossy_bounces = 6
    cy.diffuse_bounces = 2
    cy.transmission_bounces = 2
    cy.caustics_reflective = False
    cy.caustics_refractive = False
    cy.blur_glossy = 0.5
    cy.filter_width = 1.2
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "8"
    vs = sc.view_settings
    vs.view_transform = "AgX"
    for look in ("AgX - Medium High Contrast", "Medium High Contrast", "None"):
        try:
            vs.look = look
            break
        except TypeError:
            continue
    vs.exposure = 0.0


def camera(name, loc, target, lens, shift_x=0.0, shift_y=0.0):
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = lens
    cam_data.sensor_width = 36
    cam_data.shift_x = shift_x
    cam_data.shift_y = shift_y
    cam = bpy.data.objects.new(name, cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = loc
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y")
    return cam


def render(path, w, h, cam, background):
    sc = bpy.context.scene
    k = 0.5 if ARGS.quick else 1.0
    sc.render.resolution_x = int(w * k)
    sc.render.resolution_y = int(h * k)
    sc.render.resolution_percentage = 100
    sc.camera = cam
    sc.render.filepath = path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    dt = time.time() - t0
    if background:
        composite_bg(path)
    print(f"[coin] rendered {os.path.basename(path)} {sc.render.resolution_x}x"
          f"{sc.render.resolution_y} in {dt:.1f}s")
    return dt


def composite_bg(path):
    """Put the transparent render on #0a0a0a in display space, save as RGB."""
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    a = px[..., 3:4]
    bgc = np.array(BG_SRGB, dtype=np.float32) / 255.0
    rgb = px[..., :3] * a + bgc * (1.0 - a)
    outp = np.concatenate([rgb, np.ones((h, w, 1), np.float32)], axis=2)
    out = bpy.data.images.new("bgout", w, h, alpha=False)
    out.pixels.foreach_set(outp.ravel())
    out.filepath_raw = path
    out.file_format = "PNG"
    out.save()
    bpy.data.images.remove(img)
    bpy.data.images.remove(out)


def make_rig(body, mark):
    rig = bpy.data.objects.new("coin", None)
    bpy.context.scene.collection.objects.link(rig)
    for o in (body, mark):
        if o is not None:
            o.parent = rig
    return rig


def pose(rig, tilt_back_deg, yaw_deg):
    rig.rotation_mode = "XYZ"
    rig.rotation_euler = Euler((math.radians(90 - tilt_back_deg), 0, math.radians(yaw_deg)), "XYZ")


# ----------------------------------------------------------------------------
# GLB
# ----------------------------------------------------------------------------


def export_glb(body, mark, path, max_kb):
    sc = bpy.context.scene
    objs = [o for o in (body, mark) if o is not None]
    # Bake the standing pose into the vertices so every glTF node is identity:
    # Blender -Y (face normal) becomes glTF +Z, Blender +Z (up) becomes glTF +Y.
    stand = Matrix.Rotation(math.radians(90), 4, "X")
    for o in objs:
        o.data.transform(stand)
        o.matrix_world = Matrix.Identity(4)
    ratio = 1.0
    for attempt in range(6):
        for o in sc.objects:
            o.select_set(o in objs)
        bpy.context.view_layer.objects.active = objs[0]
        if mark is not None and ratio < 1.0:
            for m in list(mark.modifiers):
                mark.modifiers.remove(m)
            dec = mark.modifiers.new("decimate", "DECIMATE")
            dec.ratio = ratio
        bpy.ops.export_scene.gltf(
            filepath=path, export_format="GLB", use_selection=True,
            export_apply=True, export_yup=True, export_texcoords=False,
            export_normals=True, export_materials="EXPORT", export_cameras=False,
            export_lights=False, export_extras=False)
        kb = os.path.getsize(path) / 1024
        print(f"[coin] glb {kb:.0f} KB (mark decimate ratio {ratio:.2f})")
        if kb <= max_kb:
            return kb, ratio
        ratio *= 0.7
    return kb, ratio


# ----------------------------------------------------------------------------
# Main
# ----------------------------------------------------------------------------


def main():
    t_start = time.time()
    shots = set(s.strip() for s in ARGS.shots.split(","))
    out = os.path.abspath(ARGS.out)
    rdir = os.path.join(out, "renders")
    os.makedirs(rdir, exist_ok=True)
    vbox, items = flatten_svg(ARGS.svg)
    print(f"[coin] {len(items)} painted items from {ARGS.svg}")
    sfx = ARGS.suffix
    times = {}

    with tempfile.TemporaryDirectory() as tmp:
        if shots & {"hero", "avatar", "turn", "env"}:
            clear_scene()
            body, mark = build_coin(vbox, items, tmp, "render")
            rig = make_rig(body, mark)
            lights = build_studio()
            setup_render()
            vcount = sum(len(o.data.vertices) for o in (body, mark) if o)
            print(f"[coin] render mesh: {vcount} vertices")
            for o in (body, mark):
                if o:
                    zs = [v.co.z for v in o.data.vertices]
                    xs = [v.co.x for v in o.data.vertices]
                    print(f"[coin]   {o.name}: z {min(zs)/MM:.2f}..{max(zs)/MM:.2f} mm, "
                          f"x {min(xs)/MM:.2f}..{max(xs)/MM:.2f} mm")

            if "hero" in shots:
                pose(rig, 14, -32)
                set_lights(lights, {"sweep", "top", "rim_r", "rim_l", "wall", "floor"})
                cam = camera("cam_hero", (0.6, -12.6, 2.4), (0.6, 0, 0.05), 85, shift_x=-0.19)
                aim_sweep(lights["sweep"], rig, cam, 19, -3, roll=0.35)
                times["hero"] = render(os.path.join(rdir, f"hero{sfx}.png"), 1600, 1000, cam, True)

            if "avatar" in shots:
                pose(rig, 0, 0)
                set_lights(lights, {"sweep", "top", "rim_r", "rim_l", "wall", "floor"})
                cam = camera("cam_avatar", (0, -7.6, 0), (0, 0, 0), 100)
                aim_sweep(lights["sweep"], rig, cam, 17, 8, roll=0.55)
                times["avatar"] = render(os.path.join(rdir, f"avatar{sfx}.png"), 1024, 1024, cam, True)

            if "turn" in shots:
                set_lights(lights, {"sweep", "top", "rim_r", "rim_l", "wall", "floor",
                                    "ring0", "ring1", "ring2", "ring3", "ring4"})
                cam = camera("cam_turn", (0, -6.3, 1.0), (0, 0, 0), 85)
                pose(rig, 8, 0)
                aim_sweep(lights["sweep"], rig, cam, 18, -3, roll=0.35)  # fixed for all frames
                tt = 0.0
                for i in range(12):
                    pose(rig, 8, -i * 30)
                    tt += render(os.path.join(rdir, f"turn-{i:02d}{sfx}.png"), 512, 512, cam, False)
                times["turn (12 frames)"] = tt

            if "env" in shots:
                # The turntable studio as an equirectangular HDR, for the web
                # (drei <Environment files="studio-env.hdr" />), so the live
                # coin sees the same boxes as the renders.
                for o in (body, mark):
                    if o:
                        o.hide_render = True
                for o in lights.values():
                    o.visible_camera = True
                cam = camera("cam_env", (0, 0, 0), (0, 1, 0), 50)
                cam.rotation_quaternion = Euler((math.radians(90), 0, 0)).to_quaternion()
                cam.data.type = "PANO"
                try:
                    cam.data.panorama_type = "EQUIRECTANGULAR"
                except AttributeError:
                    cam.data.cycles.panorama_type = "EQUIRECTANGULAR"
                sc = bpy.context.scene
                sc.render.film_transparent = False
                sc.render.image_settings.file_format = "HDR"
                sc.render.image_settings.color_mode = "RGB"
                sc.cycles.samples = 32
                sc.cycles.use_denoising = False
                k = 0.5 if ARGS.quick else 1.0
                sc.render.resolution_x, sc.render.resolution_y = int(1024 * k), int(512 * k)
                sc.camera = cam
                sc.render.filepath = os.path.join(out, "studio-env.hdr")
                t0 = time.time()
                bpy.ops.render.render(write_still=True)
                times["env"] = time.time() - t0

        if "glb" in shots:
            clear_scene()
            body, mark = build_coin(vbox, items, tmp, "web")
            kb, ratio = export_glb(body, mark, os.path.join(out, "coin.glb"), ARGS.glb_max_kb)
            vcount = sum(len(o.data.vertices) for o in (body, mark) if o)
            times["glb"] = f"{kb:.0f} KB, {vcount} vertices before decimation, ratio {ratio:.2f}"

    print("[coin] SUMMARY")
    for k, v in times.items():
        print(f"[coin]   {k}: {v if isinstance(v, str) else f'{v:.1f}s'}")
    print(f"[coin]   total wall time {time.time() - t_start:.1f}s")


main()
