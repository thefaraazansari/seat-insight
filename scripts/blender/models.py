"""Builds public/models/*.glb.  Run: blender -b -P scripts/blender/models.py
Coordinates below are the app's (x right, y up, z forward/outward); B() converts to Blender's Z-up."""

import colorsys
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "models")


def B(p):
    return Vector((p[0], -p[2], p[1]))


def lin(c):
    return tuple(((c >> s & 255) / 255) ** 2.2 for s in (16, 8, 0)) + (1,)


MATS = {}


def mat(name, color, rough=0.8, metal=0.0):
    if name not in MATS:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        p = m.node_tree.nodes["Principled BSDF"]
        p.inputs["Base Color"].default_value = lin(color)
        p.inputs["Roughness"].default_value = rough
        p.inputs["Metallic"].default_value = metal
        MATS[name] = m
    return MATS[name]


def obj(bm_op):
    bm_op()
    return bpy.context.object


def cone(a, b, r0, r1, seg=10):
    """Tapered tube from a to b."""
    a, b = B(a), B(b)
    d = b - a
    o = obj(lambda: bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=r0, radius2=r1, depth=d.length))
    o.matrix_world = Matrix.Translation((a + b) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    return o


def ball(p, r, scale=(1, 1, 1)):
    o = obj(lambda: bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=8, radius=r, location=B(p)))
    o.scale = (scale[0], scale[2], scale[1])
    return o


def box(p, size, bevel=0.0, rot=None):
    o = obj(lambda: bpy.ops.mesh.primitive_cube_add(size=1, location=B(p)))
    o.scale = (size[0], size[2], size[1])
    if rot:
        o.rotation_euler = rot
    if bevel:
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        m = o.modifiers.new("b", "BEVEL")
        m.width = bevel
        m.segments = 2
    return o


def join(objs, name, material):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target="MESH")
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.name = name
    o.data.materials.clear()
    o.data.materials.append(material)
    return o


def modify(o, kind, **kw):
    m = o.modifiers.new(kind, kind)
    for k, v in kw.items():
        setattr(m, k, v)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=m.name)


def organic(objs, name, material, tris, voxel=0.014):
    """Fuse overlapping primitives into one smooth skin, then thin it to about `tris` triangles."""
    o = join(objs, name, material)
    modify(o, "REMESH", mode="VOXEL", voxel_size=voxel)
    modify(o, "SMOOTH", factor=0.6, iterations=4)
    n = len(o.data.polygons) * 2
    modify(o, "DECIMATE", ratio=min(1, tris / n))
    o.data.materials.clear()
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


# ---------------------------------------------------------------- players
THIGH, SHIN = 0.46, 0.42


# Players are one smooth skin over a skeleton, bent by src/stadiums/allianz-arena-munich/Match.tsx (football)
# and src/stadiums/shared/Players.tsx (cricket).
HIP = THIGH + SHIN
A_POSE = 0.5  # radians the arms are held out while skinning, so they do not fuse to the body; straighten() undoes it


def limb_of(points):
    """A smooth limb through (point, radius) pairs, so it can swell like muscle."""
    parts = [cone(p, q, r, t, 20) for (p, r), (q, t) in zip(points, points[1:])]
    return parts + [ball(p, r * 0.98) for p, r in points]


def arm_point(side, t, z=0.0):
    """`t` metres down the held-out arm from the shoulder; side -1 is the player's right."""
    return (side * (0.18 + t * math.sin(A_POSE)), HIP + 0.475 - t * math.cos(A_POSE), z)


def flatten(o, depth=0.76):
    """A chest is wider than it is deep: squeeze a round tube front to back."""
    bpy.context.view_layer.update()
    o.matrix_world = Matrix.Scale(depth, 4, (0, 1, 0)) @ o.matrix_world
    return o


def app(co):
    return Vector((co.x, co.z, -co.y))


def place(o, turn, to):
    """Turn a part built round the origin about the app's z axis, then move it to `to`."""
    m = Matrix.Translation(B(to)) @ Matrix.Rotation(-turn, 4, "Y")
    o.data.transform(m)
    return o


def boot():
    """A football boot round its ankle: rounded upper, flat sole and studs."""
    upper = organic([ball((0, -0.012, -0.018), 0.05, (0.95, 0.85, 1)), cone((0, -0.014, -0.02), (0, -0.026, 0.13), 0.05, 0.034, 20),
                     ball((0, -0.026, 0.128), 0.037, (1.2, 0.75, 1.25)), cone((0, -0.01, -0.012), (0, 0.035, -0.012), 0.046, 0.042, 20)],
                    "boot", mat("boot", 0x16161B, 0.35), 420, 0.006)
    for v in upper.data.vertices:
        v.co.z = max(v.co.z, -0.044)  # flat underneath
    # the same outline as the boot above it, pressed flat
    sole = organic([ball((0, -0.049, -0.018), 0.047, (0.95, 0.5, 1)), cone((0, -0.049, -0.02), (0, -0.049, 0.126), 0.047, 0.035, 20),
                    ball((0, -0.049, 0.128), 0.037, (1.17, 0.5, 1.22))], "sole", mat("sole", 0x2A2A30, 0.4), 200, 0.005)
    for v in sole.data.vertices:
        v.co.z = min(-0.042, max(-0.056, v.co.z))
    return [upper, sole]


def hand(side, glove):
    """Palm, four fingers and a thumb, round its elbow; a keeper's glove is the same hand padded out."""
    k = 1.45 if glove else 1.0
    y = -0.29
    parts = [ball((0, y - 0.022, 0), 0.028 * k, (0.75, 1.25, 1.25)), cone((0, y + 0.03, 0), (0, y - 0.02, 0), 0.03 * k, 0.027 * k, 12)]
    for z in (-0.026, -0.009, 0.009, 0.026):
        tip = (0, y - 0.085 - (0.012 if glove else 0), z * k)
        parts += [cone((0, y - 0.035, z * k), tip, 0.0095 * k, 0.008 * k, 8), ball(tip, 0.008 * k)]
    thumb = (-side * 0.012, y - 0.055, 0.048 * k)
    parts += [cone((0, y - 0.005, 0.02), thumb, 0.012 * k, 0.009 * k, 8), ball(thumb, 0.009 * k)]
    name, material = ("gloves", mat("gloves", 0xF5F5F0, 0.55)) if glove else ("skin", mat("skin", 0xD9A06B, 0.55))
    return organic(parts, name, material, 380, 0.004)


def skeleton(role):
    """Bones as name -> (parent, head, end of its stretch of body, girth there, half-width of the bend at its head)."""
    sk = {"hips": (None, (0, HIP, 0), (0, HIP - 0.08, 0), 0.12, 0),
          "torso": ("hips", (0, HIP, 0), (0, HIP + 0.54, 0), 0.14, 0.08),
          "head": ("torso", (0, HIP + 0.558, 0), (0, HIP + 0.78, 0), 0.08, 0.04)}
    for x, side, tag in ((-0.095, -1, "L"), (0.095, 1, "R")):
        sk[f"thigh{tag}"] = ("hips", (x, HIP, 0), (x, SHIN, 0), 0.075, 0.09)
        sk[f"shin{tag}"] = (f"thigh{tag}", (x, SHIN, 0), (x, 0, 0), 0.05, 0.07)
        sk[f"foot{tag}"] = (f"shin{tag}", (x, 0, 0), (x, -0.03, 0.13), 0.04, 0.03)
        sk[f"arm{tag}"] = ("torso", arm_point(side, 0), arm_point(side, 0.3), 0.05, 0.08)
        sk[f"fore{tag}"] = (f"arm{tag}", arm_point(side, 0.3), arm_point(side, 0.59), 0.038, 0.06)
    return sk


def nearest_bone(sk, p):
    def gap(name):
        _, h, e, girth, _ = sk[name]
        h, d = Vector(h), Vector(e) - Vector(h)
        t = max(0, min(1, (p - h).dot(d) / d.length_squared))
        return (p - h - d * t).length - girth

    # the ribs under the armpit lie close to the held-out arm, but must not swing with it
    ribs = abs(p.x) < 0.175 and p.y < HIP + 0.44
    return min((n for n in sk if not (n.startswith("foot") or (ribs and n.startswith(("arm", "fore"))))), key=gap)


def weights(sk, p):
    """One bone, or two shared smoothly round the joint between them."""
    own = nearest_bone(sk, p)
    joints = [n for n in sk if sk[n][0] and own in (n, sk[n][0])]
    if not joints:
        return {own: 1}
    child = min(joints, key=lambda n: (p - Vector(sk[n][1])).length)
    parent, head, end, _, r = sk[child]
    if own == parent and (p - Vector(head)).length > 2 * r:
        return {own: 1}
    s = (p - Vector(head)).dot((Vector(end) - Vector(head)).normalized())
    u = max(0, min(1, (s + r) / (2 * r)))
    w = u * u * (3 - 2 * u)
    if own == parent and child.startswith("arm"):
        w *= max(0, min(1, (abs(p.x) - 0.13) / 0.05))  # only the top of the shoulder goes with the arm
    return {n: v for n, v in ((parent, 1 - w), (child, w)) if v > 0.001}


def dress(body, sk, sleeve, long_legs):
    """Cut the skin cleanly at every hem, then colour each piece."""
    cuts = []  # (bone, point on the cut, direction, material before it, material after it)
    for tag, side in (("L", -1), ("R", 1)):
        x = side * 0.095
        if long_legs:
            cuts += [(f"thigh{tag}", (x, HIP, 0), (0, -1, 0), "trousers", "trousers"),
                     (f"shin{tag}", (x, SHIN, 0), (0, -1, 0), "trousers", "trousers")]
        else:
            cuts += [(f"thigh{tag}", (x, HIP - 0.25, 0), (0, -1, 0), "trousers", "skin"),
                     (f"shin{tag}", (x, SHIN - 0.09, 0), (0, -1, 0), "skin", "socks")]
        down = (side * math.sin(A_POSE), -math.cos(A_POSE), 0)
        if sleeve > 0.3:
            cuts += [(f"arm{tag}", arm_point(side, 0), down, "kit", "kit"),
                     (f"fore{tag}", arm_point(side, 0.57), down, "kit", "skin")]
        else:
            cuts += [(f"arm{tag}", arm_point(side, sleeve), down, "kit", "skin"),
                     (f"fore{tag}", arm_point(side, 0), down, "skin", "skin")]
    cuts += [("torso", (0, HIP + 0.545, 0), (0, 1, 0), "kit", "skin"), ("torso", (0, HIP + 0.03, 0), (0, 1, 0), "trousers", "kit"),
             ("hips", (0, HIP + 0.03, 0), (0, 1, 0), "trousers", "kit")]
    bm = bmesh.new()
    bm.from_mesh(body.data)
    for bone, at, way, _, _ in cuts:
        faces = [f for f in bm.faces if nearest_bone(sk, app(f.calc_center_median())) == bone]
        geom = list({v for f in faces for v in f.verts}) + list({e for f in faces for e in f.edges}) + faces
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=B(at), plane_no=B(way))
    names = ["skin", "kit", "trousers", "socks"]
    body.data.materials.clear()
    for n in names:
        body.data.materials.append(mat(n, 0x2F6FD6 if n != "skin" else 0xD9A06B, 0.55 if n == "skin" else 0.8))
    for f in bm.faces:
        p = app(f.calc_center_median())
        bone = nearest_bone(sk, p)
        name = "skin"
        for b_, at, way, before, after in cuts:
            if b_ == bone:
                over = (p - Vector(at)).dot(Vector(way)) > 0
                name = after if over else before
                # the torso has two cuts: the neck wins above it, the waistband below
                if b_ == "torso" and not (over and name == "skin"):
                    continue
                break
        f.material_index = names.index(name)
        f.smooth = True
    bm.to_mesh(body.data)
    bm.free()


def hem(body, at, way, reach):
    """A narrow band round the body where it was cut by the plane through `at` facing `way`."""
    at, way = Vector(at), Vector(way).normalized()
    ring = [p for p in (app(v.co) for v in body.data.vertices) if abs((p - at).dot(way)) < 2e-4 and (p - at).length < reach]
    assert len(ring) > 8, ("no cut to follow", at)
    mid = sum(ring, Vector()) / len(ring)
    u = (ring[0] - mid).normalized()
    v = way.cross(u)
    ring.sort(key=lambda p: math.atan2((p - mid).dot(v), (p - mid).dot(u)))
    verts = [B(p + (p - mid).normalized() * 0.0025 + way * d) for p in ring for d in (-0.009, 0.009)]
    n = len(ring)
    faces = [(2 * i, 2 * ((i + 1) % n), 2 * ((i + 1) % n) + 1, 2 * i + 1) for i in range(n)]
    mesh = bpy.data.meshes.new("hem")
    mesh.from_pydata(verts, [], faces)
    o = bpy.data.objects.new("hem", mesh)
    bpy.context.collection.objects.link(o)
    return o


def straighten(o, sk):
    """Swing the held-out arms of a skinned mesh down to hang straight, which is the pose the app animates from."""
    names = {g.index: g.name.split("_", 1)[1] for g in o.vertex_groups}
    for v in o.data.vertices:
        p = app(v.co)
        moved = Vector()
        total = 0
        for g in v.groups:
            bone = names[g.group]
            q = p
            if bone.startswith(("arm", "fore")):
                side = -1 if bone.endswith("L") else 1
                shoulder = Vector(arm_point(side, 0))
                q = shoulder + Matrix.Rotation(-side * A_POSE, 3, "Z") @ (p - shoulder)
            moved += q * g.weight
            total += g.weight
        v.co = B(moved / total)


def crown(name, material, y, r, cut, front=None):
    """A dome over the skull, open below the height `cut` (and, at the back, below `front` if given)."""
    o = join([ball((0, y, -0.006), r, (1, 0.8, 1.08))], name, material)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    low = front if front is not None else cut
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=B((0, low, 0)),
                           plane_no=B((0, 1, 0)), clear_inner=True)
    if front is not None:  # open the face: drop what is in front and below the brow
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if app(f.calc_center_median()).y < cut
                                   and app(f.calc_center_median()).z > 0.02], context="FACES")
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(o.data)
    bm.free()
    return o


def cricket_gear(sk, n):
    """What the cricketers put on, as separate pieces the app keeps or takes off: name -> (object, bone per vertex)."""
    white = mat("pad", 0xEEEEEA, 0.6)
    hat = mat("hat", 0x2F6FD6, 0.5)
    cap = join([crown("cap", hat, n + 0.232, 0.112, n + 0.224),
                box((0, n + 0.228, 0.125), (0.11, 0.012, 0.085), 0.005)], "cap", hat)
    brim = join([cone((0, n + 0.226, -0.006), (0, n + 0.238, -0.006), 0.19, 0.18, 28)], "brim", hat)
    helmet = crown("helmet", hat, n + 0.215, 0.128, n + 0.228, n + 0.14)
    helmet = join([helmet, box((0, n + 0.232, 0.135), (0.15, 0.014, 0.07), 0.006)], "helmet", hat)
    bars = []
    for y in (0.09, 0.125, 0.16):
        pts = [(-0.105, n + y, 0.05), (-0.065, n + y, 0.138), (0.065, n + y, 0.138), (0.105, n + y, 0.05)]
        bars += [cone(a, b, 0.0045, 0.0045, 6) for a, b in zip(pts, pts[1:])]
    bars += [cone((x, n + 0.09, 0.139), (x, n + 0.22, 0.139), 0.0045, 0.0045, 6) for x in (-0.062, 0.062)]
    grille = join(bars, "grille", mat("grille", 0xC9CED6, 0.3, 0.8))
    gear = {"cap": (cap, "head"), "brim": (brim, "head"), "helmet": (helmet, "head"), "grille": (grille, "head")}
    for x, tag, side in ((-0.095, "L", -1), (0.095, "R", 1)):
        pad = [box((x + d, SHIN - 0.1, 0.062), (0.044, 0.52, 0.05), 0.02) for d in (-0.046, 0, 0.046)]
        pad.append(box((x, SHIN + 0.01, 0.085), (0.15, 0.11, 0.05), 0.022))  # the knee roll
        gear[f"pad{tag}"] = (join(pad, f"pad{tag}", white), f"shin{tag}")
        glove = hand(side, True)
        glove = place(glove, side * A_POSE, arm_point(side, 0.3))
        gear[f"glove{tag}"] = (glove, f"fore{tag}")
    return gear


def footballer(role="fielder", keeper=False, cricket=False, long_sleeves=False):
    """Shorts, long socks, boots, bare head; a keeper gets long sleeves and gloves. A cricketer wears long trousers."""
    skin = mat("skin", 0xD9A06B, 0.55)
    sk = skeleton(role)
    parts = [ball((0, HIP - 0.005, -0.008), 0.112, (1.18, 0.85, 0.86)), flatten(cone((0, HIP - 0.03, 0), (0, HIP + 0.07, 0), 0.128, 0.118, 24), 0.82)]
    for x, side in ((-0.095, -1), (0.095, 1)):
        def leg(y, r, z=0.0):
            return ((x, HIP - y, z), r)

        parts += limb_of([((side * 0.072, HIP - 0.01, 0), 0.07), ((side * 0.088, HIP - 0.14, 0), 0.072), leg(0.25, 0.07)])
        parts += limb_of([leg(0.25, 0.066), leg(0.3, 0.064, 0.004), leg(0.4, 0.049), leg(THIGH, 0.052, 0.002),
                          leg(THIGH + 0.08, 0.051, -0.006)])
        parts += limb_of([leg(THIGH + 0.09, 0.056, -0.006), leg(THIGH + 0.15, 0.062, -0.012), leg(THIGH + 0.26, 0.046, -0.004),
                          leg(THIGH + 0.37, 0.034), leg(HIP, 0.038)])
        girth = [(0, 0.062), (0.08, 0.058), (0.15, 0.051), (0.22, 0.046), (0.3, 0.037), (0.38, 0.043), (0.57, 0.028)]
        parts += limb_of([(arm_point(side, t), r * (1.12 if keeper and t > 0.2 else 1)) for t, r in girth])
    for (y0, r0), (y1, r1) in (((-0.005, 0.133), (0.2, 0.128)), ((0.2, 0.128), (0.4, 0.155)), ((0.4, 0.155), (0.48, 0.15))):
        parts.append(flatten(cone((0, HIP + y0, 0), (0, HIP + y1, 0), r0, r1, 32)))
    parts += [ball((0, HIP + 0.47, -0.004), 0.09, (2.05, 0.68, 1.1)), flatten(cone((0, HIP + 0.48, 0), (0, HIP + 0.575, 0), 0.15, 0.062, 32))]
    # the slope of muscle from neck to shoulder
    parts += [cone((0, HIP + 0.58, -0.012), (e * 0.13, HIP + 0.495, -0.008), 0.045, 0.036, 20) for e in (-1, 1)]
    n = HIP + 0.558  # the neck joint
    parts += [cone((0, n - 0.05, -0.004), (0, n + 0.09, 0.005), 0.062, 0.052, 20), ball((0, n + 0.185, 0.002), 0.098, (0.93, 1.1, 1.04)),
              ball((0, n + 0.13, 0.03), 0.066, (1.02, 0.9, 1.05)), ball((0, n + 0.108, 0.062), 0.03, (1.2, 0.8, 1)),
              cone((0, n + 0.19, 0.092), (0, n + 0.15, 0.108), 0.008, 0.015, 10)]
    parts += [ball((e * 0.094, n + 0.165, 0), 0.024, (0.45, 1.25, 0.9)) for e in (-1, 1)]
    body = organic(parts, f"{role}_body", skin, 7600, 0.0065)
    sleeve = 0.57 if keeper or long_sleeves else 0.15
    dress(body, sk, sleeve, cricket)

    def skinned(o, per_vertex):
        groups = {n: o.vertex_groups.new(name=f"{role}_{n}") for n in sk}
        for v in o.data.vertices:
            for name, w in per_vertex(app(v.co)).items():
                groups[name].add([v.index], w, "REPLACE")
        return o

    # collar, cuffs and hems in the trim colour, lying along the cuts so they bend with the skin
    hems = [((0, HIP + 0.545, 0), (0, 1, 0), 0.14)]
    for x, side in ((-0.095, -1), (0.095, 1)):
        t = sleeve
        hems.append((arm_point(side, t), (side * math.sin(A_POSE), -math.cos(A_POSE), 0), 0.085))
        if not cricket:
            hems += [((x, HIP - 0.25, 0), (0, -1, 0), 0.092), ((x, SHIN - 0.09, 0), (0, -1, 0), 0.085)]
    trim = join([hem(body, *h) for h in hems], "trim", mat("trim", 0xFFFFFF, 0.8))
    skinned(trim, lambda p: weights(sk, p))

    extras = []  # stiff pieces, each tied wholly to one bone
    for x, side, tag in ((-0.095, -1, "L"), (0.095, 1, "R")):
        for o in boot():
            extras.append((place(o, 0, (x, 0, 0)), f"foot{tag}"))
        extras.append((place(hand(side, keeper), side * A_POSE, arm_point(side, 0.3)), f"fore{tag}"))
    whites = join([ball((e * 0.032, n + 0.184, 0.094), 0.011, (1.35, 0.7, 0.6)) for e in (-1, 1)], "whites", mat("whites", 0xEDE8E2, 0.3))
    eyes = join([ball((e * 0.031, n + 0.184, 0.1005), 0.0052, (1, 1, 0.5)) for e in (-1, 1)], "eyes", mat("eyes", 0x1A130E, 0.25))
    brows = join([cone((e * 0.015, n + 0.205, 0.101), (e * 0.054, n + 0.207, 0.089), 0.005, 0.0035, 8) for e in (-1, 1)],
                 "hair", mat("hair", 0x2A2118, 0.75))
    lips = join([ball((0, n + 0.132, 0.097), 0.011, (1.9, 0.62, 0.7))], "lips", mat("lips", 0xA0605A, 0.45))
    hair = organic([ball((0, n + 0.232, -0.008), 0.098, (0.99, 0.74, 1.07)), ball((0, n + 0.19, -0.032), 0.09, (1.02, 0.95, 0.86))],
                   "hair", mat("hair", 0x2A2118, 0.75), 600, 0.006)
    extras += [(o, "head") for o in (whites, eyes, brows, lips, hair)]
    skinned(body, lambda p: weights(sk, p))
    for o, bone in extras:
        skinned(o, lambda p, bone=bone: {bone: 1})
    bpy.ops.object.select_all(action="DESELECT")
    for o in [body, trim, *[o for o, _ in extras]]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()

    gear = cricket_gear(sk, n) if cricket else {}
    for name, (o, bone) in gear.items():
        o.name = f"{role}_{name}"
        skinned(o, lambda p, bone=bone: {bone: 1})
    for o in (body, *[o for o, _ in gear.values()]):
        straighten(o, sk)
    for tag, side in (("L", -1), ("R", 1)):
        x = side * 0.18
        sk[f"fore{tag}"] = (f"arm{tag}", (x, HIP + 0.175, 0), (x, HIP - 0.115, 0), 0.038, 0.06)

    rig = bpy.data.objects.new(role, bpy.data.armatures.new(role))
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    bones = {}
    for name, (parent, head, *_rest) in sk.items():
        bone = rig.data.edit_bones.new(f"{role}_{name}")
        bone.head = B(head)
        bone.tail = B(head) + Vector((0, 0, 0.1))  # every bone straight up, so the app's joints are unrotated
        bone.roll = 0
        if parent:
            bone.parent = bones[parent]
        bones[name] = bone
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in (body, *[o for o, _ in gear.values()]):
        o.parent = rig
        o.modifiers.new("rig", "ARMATURE").object = rig


# ---------------------------------------------------------------- stadium pieces
def group(name, parts):
    e = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(e)
    for p in parts:
        p.name = f"{name}_{p.name.split('.')[0]}"
        p.parent = e
    return e


def bar(a, b, r, seg=6):
    return cone(a, b, r, r, seg)


def profile(pts, x0, x1):
    """Extrude a closed (z, y) outline across x0..x1."""
    n = len(pts)
    v = [B((x, y, z)) for x in (x0, x1) for z, y in pts]
    f = [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    f += [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
    me = bpy.data.meshes.new("p")
    me.from_pydata(v, [], f)
    o = bpy.data.objects.new("p", me)
    bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    return o


def facade_wankhede():
    """One 6 m wide, 20 m tall bay: flared white concrete rib, rounded floor slabs, recessed blue glass."""
    white = [profile([(0, 0), (1.1, 0), (0.75, 5), (0.9, 12), (2.0, 20.6), (1.45, 20.6), (0.2, 12), (0, 0.5)], -3, -2.55)]
    for y in (5.4, 10.4, 15.4):
        white.append(box((0, y, 0.55), (6, 0.5, 1.1), 0.18))
    white.append(box((0, 20.1, 0.7), (6, 0.6, 1.4), 0.2))
    glass = [box((0, y, 0.15), (5.9, 4.3, 0.12)) for y in (8, 13, 17.8)]
    frame = [box((x, 13, 0.24), (0.12, 14.6, 0.1)) for x in (-1, 1)]
    dark = [box((0.2, 2.6, 0.1), (5.4, 5.2, 0.1))]
    base = [box((x, 2.5, 0.6), (0.45, 5, 0.6), 0.15) for x in (0.2,)]
    return group("facadeWankhede", [join(white + base, "concrete", mat("concrete", 0xE4E0D4)),
                                    join(glass, "glass", mat("glass", 0x3E6C93, 0.15, 0.6)),
                                    join(frame, "steel", mat("steel", 0xCFD4DB, 0.4, 0.6)),
                                    join(dark, "dark", mat("dark", 0x24262C))])


def facade_mcg():
    """One 6 m bay: full height glazing behind paired slender fins, thin floor lines, V columns at the base."""
    fins = [profile([(0.2, 5.5), (0.9, 5.5), (1.5, 20.4), (0.2, 20.4)], x, x + 0.16) for x in (-2.9, -1.4, 0.1, 1.6)]
    bands = [box((0, y, 0.4), (6, 0.28, 0.8), 0.08) for y in (5.4, 10.4, 15.4)]
    bands.append(box((0, 20.3, 0.75), (6, 0.45, 1.6), 0.15))
    glass = [box((0, 12.9, 0.12), (6, 14.8, 0.1))]
    dark = [box((0, 2.7, 0.08), (6, 5.4, 0.1))]
    cols = [bar((0, 0, 1.5), (x, 5.4, 0.7), 0.17, 8) for x in (-2, 2)]
    return group("facadeMcg", [join(fins + bands, "concrete", mat("concreteM", 0xD6D2C6)),
                               join(glass, "glass", mat("glassM", 0x2C4458, 0.12, 0.7)),
                               join(dark, "dark", mat("dark", 0x24262C)),
                               join(cols, "steel", mat("steel", 0xCFD4DB, 0.4, 0.6))])


def gate():
    """Entrance: two tapered pylons, curved canopy, sign board (the sign itself is drawn by the app) and turnstiles."""
    stone = [profile([(-0.9, 0), (0.9, 0), (0.45, 10), (-0.45, 10)], x - 0.7, x + 0.7) for x in (-9.3, 9.3)]
    board = [box((0, 8, 0), (18, 2.4, 0.8), 0.12)]
    n = 16
    arc = [(-10.5 + 21 * i / n, 9.6 + 2.2 * math.sin(math.pi * i / n)) for i in range(n + 1)]
    steel = [bar((a[0], a[1], z), (b[0], b[1], z), 0.18, 8) for z in (-1.2, 1.2) for a, b in zip(arc, arc[1:])]
    steel += [bar((x, y, -1.2), (x, y, 1.2), 0.09) for x, y in arc[::2]]
    steel += [bar((x, 9.2, 0), (x, y, 0), 0.08) for x, y in arc[2:-1:2]]
    turn = [box((x, 0.6, 0), (0.25, 1.2, 1.2), 0.08) for x in range(-7, 8, 2)]
    return group("gate", [join(stone, "stone", mat("concrete", 0xE4E0D4)), join(board, "board", mat("board", 0x10366B, 0.5)),
                          join(steel, "steel", mat("steel", 0xCFD4DB, 0.4, 0.6)), join(turn, "turn", mat("dark", 0x24262C))])


def roof_y(u):
    return 7 * u + 1.8 * math.sin(math.pi * u)  # same curve as roofCurve() in createLayout.ts


def truss():
    """One roof rib, z 0 (front edge) to 1 (back), stretched by the app. y is in metres above the front edge."""
    n = 10
    top = [(0, roof_y(i / n) + 0.45, i / n) for i in range(n + 1)]
    low = [(0, roof_y(i / n) - 0.3 - 2.2 * (i / n) ** 1.5, i / n) for i in range(n + 1)]
    spine = [profile([(i / n, roof_y(i / n) + 1.05), ((i + 1) / n, roof_y((i + 1) / n) + 1.05),
                      ((i + 1) / n, roof_y((i + 1) / n) + 1.35), (i / n, roof_y(i / n) + 1.35)], -0.14, 0.14) for i in range(n)]
    web = []
    for i in range(n):
        web += [bar(low[i], low[i + 1], 0.14), bar(top[i + 1], low[i + 1], 0.07), bar(top[i], low[i + 1], 0.07)]
    return group("truss", [join(spine + web, "steel", mat("steel", 0xCFD4DB, 0.4, 0.6))])


def mast():
    """Lattice floodlight mast, 1 unit tall (the app stretches it to each tower's height)."""
    n = 14
    half = lambda u: 1.7 - 1.05 * u
    legs = [(1, 1), (1, -1), (-1, -1), (-1, 1)]
    at = lambda u, k: (legs[k % 4][0] * half(u), u, legs[k % 4][1] * half(u))
    parts = []
    for k in range(4):
        parts.append(cone(at(0, k), at(1, k), 0.2, 0.13, 6))
        for i in range(n):
            parts.append(bar(at(i / n, k), at((i + 1) / n, k + 1), 0.06, 4))
            parts.append(bar(at((i + 1) / n, k), at((i + 1) / n, k + 1), 0.06, 4))
    return group("mast", [join(parts, "steel", mat("steel", 0xD5D9E0, 0.45, 0.5))])


def head(name, w, h):
    """Lamp bank: casing, frame, two service walkways with rails and braces back to the mast."""
    casing = [box((0, 0, -0.45), (w, h, 0.5), 0.15)]
    frame = [bar((x, -h / 2, -0.9), (x, h / 2, -0.9), 0.14) for x in (-w / 2, -w / 6, w / 6, w / 2)]
    frame += [bar((-w / 2, y, -0.9), (w / 2, y, -0.9), 0.14) for y in (-h / 2, 0, h / 2)]
    frame += [bar((x, -h / 2, -0.9), (0, -h / 2 - 2.5, -1.6), 0.18) for x in (-w / 3, w / 3)]
    for y in (-h / 2 - 0.3, h / 2 + 0.3):
        frame.append(box((0, y, -1.2), (w + 0.6, 0.15, 1.2)))
        frame.append(bar((-w / 2, y + 1, -1.75), (w / 2, y + 1, -1.75), 0.06, 4))
        frame += [bar((-w / 2 + w * i / 8, y, -1.75), (-w / 2 + w * i / 8, y + 1, -1.75), 0.05, 4) for i in range(9)]
    return group(name, [join(casing, "casing", mat("casing", 0x8A919D, 0.6, 0.3)),
                        join(frame, "steel", mat("steel", 0xD5D9E0, 0.45, 0.5))])


# ---------------------------------------------------------------- seat and spectators
# Seen by the ten thousand, so every triangle counts.
def mesh_object(name, verts, faces, smooth=True, colors=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([B(v) for v in verts], [], faces)
    for p in me.polygons:
        p.use_smooth = smooth
    if colors:
        c = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        for i, col in enumerate(colors):
            c.data[i].color = (*col, 1)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def seat():
    """Moulded shell: a back that curves round the sitter and rolls over into a dished pan."""
    # (y, z, half width, how far the edges come forward)
    rows = [(0.0, -0.2, 0.17, 0.0), (0.34, -0.2, 0.19, 0.03), (0.62, -0.26, 0.205, 0.045), (0.78, -0.29, 0.19, 0.04),
            (0.83, -0.29, 0.14, 0.02)]
    pan = [(0.33, -0.15, 0.2, 0.0), (0.315, 0.08, 0.205, 0.0), (0.3, 0.2, 0.19, 0.0), (0.245, 0.235, 0.17, 0.0)]
    verts, faces = [], []

    def sheet(rows, thick, up):
        for layer in (0, 1):
            for y, z, w, wrap in rows:
                for u in (-1, -0.6, 0, 0.6, 1):
                    dy, dz = (0, -thick * layer) if up else (-thick * layer, 0)
                    lift = (abs(u) ** 2) * (wrap if up else 0.02)
                    verts.append((u * w, y + dy + (0 if up else lift), z + dz + (lift if up else 0)))
        start = len(verts) - len(rows) * 10
        at = lambda layer, r, c: start + layer * len(rows) * 5 + r * 5 + c
        for r in range(len(rows) - 1):
            for c in range(4):
                faces.append((at(0, r, c), at(0, r, c + 1), at(0, r + 1, c + 1), at(0, r + 1, c)))
                faces.append((at(1, r, c), at(1, r + 1, c), at(1, r + 1, c + 1), at(1, r, c + 1)))
            for c in (0, 4):
                faces.append((at(0, r, c), at(0, r + 1, c), at(1, r + 1, c), at(1, r, c)))
        for c in range(4):
            faces.append((at(0, len(rows) - 1, c), at(0, len(rows) - 1, c + 1), at(1, len(rows) - 1, c + 1),
                          at(1, len(rows) - 1, c)))

    sheet(rows, 0.045, True)
    sheet(pan, 0.05, False)
    o = mesh_object("seat", verts, faces)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    modify(o, "EDGE_SPLIT", split_angle=math.radians(50))


def limb(a, b, r0, r1, verts, faces, seg=4):
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    s = d.orthogonal().normalized()
    t = d.cross(s)
    n = len(verts)
    for p, r in ((a, r0), (b, r1)):
        for i in range(seg):
            q = i / seg * 2 * math.pi
            verts.append(tuple(p + (s * math.cos(q) + t * math.sin(q)) * r))
    faces += [(n + i, n + (i + 1) % seg, n + seg + (i + 1) % seg, n + seg + i) for i in range(seg)]
    faces.append(tuple(range(n + seg, n + 2 * seg)))


def blob(c, r, verts, faces, sy=1.15):
    """An icosahedron: 20 triangles, round enough for a head seen from a few rows away."""
    g = (1 + 5 ** 0.5) / 2
    pts = [(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g),
           (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)]
    n = len(verts)
    for p in pts:
        v = Vector(p).normalized() * r
        verts.append((c[0] + v.x, c[1] + v.y * sy, c[2] + v.z))
    for f in [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6),
              (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10),
              (8, 6, 7), (9, 8, 1)]:
        faces.append(tuple(n + i for i in f))


def sphere(c, r, verts, faces, seg=10, rings=7):
    n = len(verts)
    for i in range(1, rings):
        a = math.pi * i / rings
        for k in range(seg):
            q = 2 * math.pi * k / seg
            verts.append((c[0] + r * math.sin(a) * math.cos(q), c[1] + r * 1.15 * math.cos(a), c[2] + r * math.sin(a) * math.sin(q)))
    top = len(verts)
    verts += [(c[0], c[1] + r * 1.15, c[2]), (c[0], c[1] - r * 1.15, c[2])]
    at = lambda i, k: n + i * seg + k % seg
    for k in range(seg):
        faces.append((top, at(0, k + 1), at(0, k)))
        faces.append((top + 1, at(rings - 2, k), at(rings - 2, k + 1)))
        faces += [(at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)) for i in range(rings - 2)]


def fan(name, hands, standing=False):
    """A spectator, seated unless `standing`. `hands` is where the elbow and hand go on the right side (mirrored on the left)."""
    v, f, col = [], [], []
    shade = lambda c: col.extend([c] * (len(v) - len(col)))
    limb((0, 0.38, -0.1), (0, 0.66, -0.08), 0.14, 0.19, v, f, 6)
    limb((0, 0.66, -0.08), (0, 0.86, -0.07), 0.19, 0.11, v, f, 6)
    for side in (-1, 1):
        elbow, hand = [(side * x, y, z) for x, y, z in hands[side > 0]]
        limb((side * 0.18, 0.8, -0.07), elbow, 0.055, 0.045, v, f)
        limb(elbow, hand, 0.042, 0.032, v, f)
    shade((1, 1, 1))  # shirt, tinted per person by the app
    lift = 0.42 if standing else 0  # the same upper body, up on straight legs
    v[:] = [(x, y + lift, z) for x, y, z in v]
    for side in (-0.09, 0.09):
        if standing:
            limb((side, 0.8, -0.08), (side, 0.43, -0.04), 0.085, 0.07, v, f)
            limb((side, 0.43, -0.04), (side, 0.02, -0.03), 0.065, 0.05, v, f)
        else:
            limb((side, 0.4, -0.08), (side, 0.42, 0.24), 0.085, 0.07, v, f)
            limb((side, 0.42, 0.24), (side, 0.04, 0.28), 0.065, 0.05, v, f)
    shade((0.12, 0.13, 0.18))  # trousers
    skin_v, skin_f = [], []
    sphere((0, 1.0, -0.06), 0.11, skin_v, skin_f)  # the one part seen close up
    for side in (-1, 1):
        blob((side * hands[side > 0][1][0], hands[side > 0][1][1], hands[side > 0][1][2]), 0.038, skin_v, skin_f, 1)
    skin_v[:] = [(x, y + lift, z) for x, y, z in skin_v]
    g = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(g)
    for o in (mesh_object(f"{name}_shirt", v, f, True, col), mesh_object(f"{name}_skin", skin_v, skin_f)):
        o.parent = g


def fans():
    lap = ((0.23, 0.6, 0.02), (0.1, 0.52, 0.2))
    up = ((0.3, 0.8, 0.04), (0.2, 1.04, 0.1))
    phone = ((0.22, 0.66, 0.1), (0.07, 0.86, 0.22))
    fan("fanSit", (lap, lap))
    fan("fanCheer", (up, up), standing=True)
    fan("fanPhone", (lap, phone))


# ---------------------------------------------------------------- trees
def seeded(seed):
    state = [seed]

    def rnd():
        state[0] = (state[0] * 16807) % 2147483647
        return state[0] / 2147483647

    return rnd


def tree(name, seed, far):
    """A fractal tree one unit tall: every branch forks into smaller tilted copies, with leaf clumps at the ends."""
    rnd = seeded(seed)
    verts, faces, colors = [], [], []
    up = Vector((0, 1, 0))
    paint = lambda c: colors.extend([c] * (len(verts) - len(colors)))
    bark = tuple(x ** 2.2 for x in (0.36, 0.29, 0.22))

    def leaves(at, r):
        n = len(verts)
        if far:
            d = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]
            verts.extend(tuple(at + Vector(p) * r) for p in d)
            faces.extend(tuple(n + i for i in f) for f in [(0, 2, 4), (4, 2, 1), (1, 2, 5), (5, 2, 0), (4, 3, 0),
                                                           (1, 3, 4), (5, 3, 1), (0, 3, 5)])
        else:
            blob(tuple(at), r, verts, faces, 0.8)
        # ragged outline, and darker leaves low inside the crown
        for i in range(n, len(verts)):
            v = Vector(verts[i])
            d = v - at
            verts[i] = tuple(at + d * (1 + 0.35 * math.sin(d.x * 71 + d.y * 137 + d.z * 193 + at.x * 50)))
        light = 0.6 + 0.55 * min(1, max(0, at.y - 0.4) / 0.5)
        rgb = colorsys.hls_to_rgb(0.22 + rnd() * 0.08, 0.3 + rnd() * 0.12, 0.45)
        paint(tuple((x ** 2.2) * light for x in rgb))

    def grow(base, d, length, radius, depth):
        end = base + d * length
        if depth == (1 if far else 0):
            leaves(base.lerp(end, 0.4), 0.2 if far else 0.125)
            if not far:
                leaves(end + Vector((rnd() - 0.5, rnd() * 0.6, rnd() - 0.5)) * 0.14, 0.095)
            return
        if not far or depth == 3:
            limb(base, end, radius, radius * 0.65, verts, faces, 3 if far else 5)
            paint(bark)
        forks = 3 if depth > 1 else 2
        turn = rnd() * 6.28
        side = Vector((1, 0, 0)).cross(d)
        if side.length_squared < 0.01:
            side = Vector((0, 0, 1))
        side.normalize()
        for k in range(forks):
            axis = Matrix.Rotation(turn + k / forks * 6.28, 3, d) @ side
            nxt = Matrix.Rotation(0.55 + rnd() * 0.45, 3, axis) @ d
            nxt.y += 0.2  # branches reach for the light
            grow(end, nxt.normalized(), length * (0.68 + rnd() * 0.12), radius * 0.6, depth - 1)

    grow(Vector((0, 0, 0)), up, 0.34, 0.055, 3)
    mesh_object(name, verts, faces, True, colors)


def trees():
    for i, seed in enumerate((11, 47, 93)):
        tree(f"tree{i}", seed, False)
        tree(f"tree{i}far", seed, True)


# ---------------------------------------------------------------- baked ambient occlusion
def paint(o, values, domain):
    c = o.data.color_attributes.new("Color", "FLOAT_COLOR", domain)
    for i, v in enumerate(values):
        c.data[i].color = (*v, 1)
    o.data.color_attributes.active_color = c


def meshes_under(root):
    return [o for o in [root, *root.children_recursive] if o.type == "MESH"]


def ray_ao(roots, reach=0.12, rays=24):
    """Darkens creases: each vertex looks around itself and dims by how much is in the way. One pass per model."""
    bpy.context.view_layer.update()
    for root in roots:
        parts = meshes_under(root)
        verts, faces = [], []
        for o in parts:
            start = len(verts)
            verts += [o.matrix_world @ v.co for v in o.data.vertices]
            faces += [[start + i for i in f.vertices] for f in o.data.polygons]
        tree_ = BVHTree.FromPolygons(verts, faces)
        dirs = []
        for i in range(rays):
            z = 1 - 2 * (i + 0.5) / rays
            a = i * 2.39996
            dirs.append(Vector((math.cos(a) * math.sqrt(1 - z * z), math.sin(a) * math.sqrt(1 - z * z), z)))
        for o in parts:
            turn = o.matrix_world.to_3x3()
            values = []
            for v in o.data.vertices:
                n = (turn @ v.normal).normalized()
                at = o.matrix_world @ v.co + n * 0.006
                hit = sum(tree_.ray_cast(at, d if d.dot(n) > 0 else -d, reach)[0] is not None for d in dirs)
                k = 0.5 + 0.5 * (1 - hit / rays)
                values.append((k, k, k))
            paint(o, values, "POINT")


def soft_ao(o, base, up):
    """Cheap occlusion for hard surfaces: undersides and the foot of a thing sit in shade."""
    k = 1.0
    if up.z < -0.5:
        k = 0.65
    return k * (0.72 + 0.28 * min(1, max(0, o.z) / base))


def shade_parts(roots, base=3.0):
    bpy.context.view_layer.update()
    for root in roots:
        for o in meshes_under(root):
            turn = o.matrix_world.to_3x3()
            values = [None] * len(o.data.loops)
            for f in o.data.polygons:
                n = (turn @ f.normal).normalized()
                for li in f.loop_indices:
                    k = soft_ao(o.matrix_world @ o.data.vertices[o.data.loops[li].vertex_index].co, base, n)
                    values[li] = (k, k, k)
            paint(o, values, "CORNER")


# ---------------------------------------------------------------- painted models (vehicles, trains, landmarks)
class Painted:
    """Collects closed shapes, each in one colour, into a single flat-shaded mesh."""

    def __init__(self):
        self.verts, self.faces, self.colors = [], [], []

    def solid(self, rings, color):
        """A skin over equal-length rings of points, capped at both ends."""
        start, n = len(self.verts), len(rings[0])
        for ring in rings:
            self.verts += ring
        for r in range(len(rings) - 1):
            a, b = start + r * n, start + (r + 1) * n
            self.faces += [(a + i, a + (i + 1) % n, b + (i + 1) % n, b + i) for i in range(n)]
        self.faces.append(tuple(start + i for i in range(n)))
        self.faces.append(tuple(start + (len(rings) - 1) * n + i for i in range(n)))
        self.colors += [color] * (n * len(rings))

    def box(self, c, size, color):
        x, y, z = c
        w, h, d = (v / 2 for v in size)
        self.solid([[(x - w, y + j, z - d), (x + w, y + j, z - d), (x + w, y + j, z + d), (x - w, y + j, z + d)]
                    for j in (-h, h)], color)

    def side(self, pts, color):
        """A side view (z, y, half width) stretched across the vehicle."""
        self.solid([[(sx * w, y, z) for z, y, w in pts] for sx in (-1, 1)], color)

    def along(self, section, z0, z1, color):
        """A cross section (x, y) run from z0 to z1."""
        self.solid([[(x, y, z) for x, y in section] for z in (z0, z1)], color)

    def turned(self, c, profile_, color, seg=12, axis="y"):
        """Rings of (radius, height) about an axis: wheels, towers, domes, spires."""
        x, y, z = c
        rings = []
        for r, h in profile_:
            ring = []
            for i in range(seg):
                a = 2 * math.pi * i / seg
                u, v = r * math.cos(a), r * math.sin(a)
                ring.append((x + h, y + u, z + v) if axis == "x" else (x + u, y + h, z + v))
            rings.append(ring)
        self.solid(rings, color)

    def build(self, name, base):
        o = mesh_object(name, self.verts, self.faces, False)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(o.data)
        bm.free()
        o.data.update()
        values = [None] * len(o.data.loops)
        for f in o.data.polygons:
            for li in f.loop_indices:
                vi = o.data.loops[li].vertex_index
                k = soft_ao(o.data.vertices[vi].co, base, f.normal)
                values[li] = tuple(c * k for c in self.colors[vi])
        paint(o, values, "CORNER")
        return o


def rgb(c):
    return lin(c)[:3]


def grey(v):
    return (v, v, v)


def wheels(m, x, y, zs, r, t=0.24):
    for z in zs:
        for sx in (-1, 1):
            m.turned((sx * x, y, z), [(r, -t / 2), (r, t / 2)], grey(0.015), 10, "x")
            m.turned((sx * (x + t / 2), y, z), [(r * 0.5, -0.02), (r * 0.5, 0.02)], grey(0.35), 8, "x")


def vehicles():
    """+z is forward. A grey level of 1 takes the vehicle's own tint in the app; darker stays dark."""
    for name, body, cabin in (("car", 1.0, 1.0), ("taxi", 0.03, 1.0)):
        m = Painted()
        m.side([(-2.1, 0.45, 0.82), (-2.1, 0.95, 0.84), (-1.55, 1.08, 0.9), (1.0, 1.05, 0.9), (2.0, 0.82, 0.82),
                (2.1, 0.42, 0.8), (1.7, 0.32, 0.86), (-1.7, 0.32, 0.86)], grey(body))
        m.side([(-1.45, 1.02, 0.84), (-0.95, 1.6, 0.68), (0.25, 1.63, 0.68), (1.05, 1.02, 0.84)], grey(0.05))
        m.side([(-1.0, 1.58, 0.69), (-0.9, 1.68, 0.66), (0.18, 1.7, 0.66), (0.32, 1.6, 0.69)], grey(cabin))
        for z in (-0.35,):
            m.box((0, 1.33, z), (1.56, 0.56, 0.09), grey(cabin))
        for x in (-0.6, 0.6):
            m.box((x, 0.78, 2.08), (0.34, 0.14, 0.06), grey(0.8))
            m.box((x, 0.82, -2.1), (0.34, 0.14, 0.06), (0.35, 0.01, 0.01))
        wheels(m, 0.8, 0.34, (-1.35, 1.35), 0.34)
        m.build(name, 1.0)

    m = Painted()
    m.side([(-5.25, 0.45, 1.28), (-5.25, 3.2, 1.28), (-4.9, 3.5, 1.2), (4.7, 3.5, 1.2), (5.1, 3.15, 1.26),
            (5.25, 1.2, 1.28), (5.2, 0.45, 1.26)], grey(1.0))
    for i in range(7):
        m.box((0, 2.35, -4.3 + i * 1.3), (2.62, 0.95, 1.05), grey(0.05))
    m.box((0, 2.1, 5.2), (2.3, 1.5, 0.12), grey(0.05))
    m.box((0, 3.57, 0), (2.0, 0.14, 8.6), grey(0.7))
    for x in (-0.9, 0.9):
        m.box((x, 0.85, 5.24), (0.4, 0.2, 0.08), grey(0.8))
    wheels(m, 1.14, 0.52, (-3.4, 3.5), 0.52, 0.34)
    m.build("bus", 1.5)

    m = Painted()
    m.side([(-1.35, 0.4, 0.66), (-1.35, 1.0, 0.68), (0.5, 0.95, 0.66), (0.95, 1.1, 0.55), (1.32, 0.75, 0.3),
            (1.3, 0.4, 0.3)], grey(0.08))
    m.side([(-1.35, 1.55, 0.66), (-1.2, 1.86, 0.62), (0.55, 1.86, 0.6), (0.95, 1.6, 0.52), (0.6, 1.62, 0.6)], grey(1.0))
    m.box((0, 1.28, -1.28), (1.26, 0.6, 0.12), grey(1.0))
    for x in (-0.58, 0.58):
        m.box((x, 1.3, 0.7), (0.07, 0.6, 0.07), grey(0.08))
        m.box((x, 1.3, -0.45), (0.07, 0.6, 0.07), grey(0.08))
    m.box((0, 1.32, 0.88), (1.0, 0.5, 0.04), grey(0.12))
    wheels(m, 0.6, 0.28, (-0.9,), 0.28, 0.18)
    m.turned((0, 0.28, 1.18), [(0.28, -0.09), (0.28, 0.09)], grey(0.015), 10, "x")
    m.build("auto", 0.9)


def arc(half, y0, y1, seg=6):
    """Cross section of a coach: flat floor, straight sides, rounded roof."""
    pts = [(-half, y0)]
    for i in range(seg + 1):
        a = math.pi * (1 - i / seg)
        pts.append((half * math.cos(a), y1 + 0.65 * max(0, math.sin(a)) ** 0.6))
    return pts + [(half, y0)]


def coach(name, length, half, y0, y1, bands, roof, windows_y):
    h = length / 2
    m = Painted()
    m.along(arc(half, y0, y1), -h + 0.35, h - 0.35, rgb(0xF2F4F7))
    for z0, z1 in ((-h, -h + 0.35), (h - 0.35, h)):
        m.along(arc(half - 0.12, y0 + 0.06, y1 - 0.12), z0, z1, rgb(0x3A3F48))
    for y, t, color in bands:
        m.box((0, y, 0), (half * 2 + 0.04, t, length - 0.76), rgb(color))
    m.box((0, y1 + 0.7, 0), (1.7, 0.22, length - 3), rgb(roof))
    for z in (-h + 3.2, h - 3.2):
        m.box((0, y0 - 0.25, z), (half * 1.7, 0.4, 3.2), rgb(0x1B1D21))
        wheels(m, half - 0.35, y0 - 0.45, (z - 1.0, z + 1.0), 0.45, 0.18)
    m.build(name, 2.0)
    w = Painted()
    n = int((length - 3) // 1.55)
    for i in range(n):
        z = (i - (n - 1) / 2) * 1.55
        door = i in (2, n - 3)
        w.box((0, windows_y - (0.45 if door else 0), z), (half * 2 + 0.09, 1.9 if door else 0.95, 1.1), grey(1.0))
    w.box((0, windows_y + 0.1, h - 0.01), (half * 1.3, 0.9, 0.05), grey(1.0))
    w.build(name + "Win", 0.1)


def trains():
    coach("emu", 20.4, 1.65, 0.75, 4.05, [(1.55, 1.6, 0xF55AAE), (3.6, 0.3, 0xFFD3E8)], 0xC9CED6, 2.95)
    coach("metro", 20.0, 1.55, 0.7, 3.6, [(1.5, 0.7, 0x2F6FB0), (3.55, 0.18, 0x2F6FB0)], 0xB9C0CA, 2.75)


def export(file, builders, ao=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    for f in builders:
        f()
    if ao:
        ao([o for o in bpy.data.objects if not o.parent])
    path = os.path.abspath(os.path.join(OUT, file))
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_apply=True, export_texcoords=False,
                              export_vertex_color="ACTIVE", export_active_vertex_color_when_no_material=True)
    tris = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for p in o.data.polygons)
    print("MODEL", file, os.path.getsize(path) // 1024, "KB", tris, "tris")


export("players.glb", [lambda: footballer("cricketer", cricket=True)], ray_ao)
export("footballer.glb", [footballer, lambda: footballer("keeper", True),
                          lambda: footballer("sleeves", long_sleeves=True)], ray_ao)
export("stadium.glb", [facade_wankhede, facade_mcg, gate, truss, mast, lambda: head("headWhite", 15, 14),
                       lambda: head("headBank", 11, 6)], shade_parts)
export("crowd.glb", [seat, fans])
export("trees.glb", [trees])
export("vehicles.glb", [vehicles, trains])
