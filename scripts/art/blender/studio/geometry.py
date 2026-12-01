"""Reusable bmesh primitives for stylised armour, cloth and weapons."""

from __future__ import annotations

import math

import bmesh
import bpy
from mathutils import Vector


def _finish(obj, mat, smooth: bool = True, subsurf: int = 0, bevel: float = 0.0):
    if bevel > 0.0:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(40)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if subsurf > 0:
        mod = obj.modifiers.new("subsurf", "SUBSURF")
        mod.levels = subsurf
        mod.render_levels = subsurf
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for poly in obj.data.polygons:
        poly.use_smooth = smooth
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def box(name, size, location, mat, bevel: float = 0.01, rotation=(0, 0, 0), subsurf: int = 0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _finish(obj, mat, smooth=False, subsurf=subsurf, bevel=bevel)


def tapered(name, bottom, top, height, location, mat, bevel: float = 0.008, rotation=(0, 0, 0)):
    """Rectangular frustum: `bottom`/`top` are (halfX, halfY) at each end."""
    bm = bmesh.new()
    bz, tz = -height / 2, height / 2
    ring = []
    for z, (hx, hy) in ((bz, bottom), (tz, top)):
        ring.append([bm.verts.new((sx * hx, sy * hy, z)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    for index in range(4):
        nxt = (index + 1) % 4
        bm.faces.new((ring[0][index], ring[0][nxt], ring[1][nxt], ring[1][index]))
    bm.faces.new(ring[0][::-1])
    bm.faces.new(ring[1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    bpy.context.view_layer.objects.active = obj
    return _finish(obj, mat, smooth=False, bevel=bevel)


def sphere(name, radius, location, mat, scale=(1, 1, 1), rotation=(0, 0, 0), segments: int = 24, rings: int = 16):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=segments, ring_count=rings, radius=radius, location=location, rotation=rotation
    )
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _finish(obj, mat, smooth=True)


def shell(name, radius, scale, location, mat, cut_z: float = 0.15, thickness: float = 0.022, rotation=(0, 0, 0), segments: int = 32):
    """Upper cap of a stretched sphere, solidified into an armour plate."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=20, radius=radius, location=(0, 0, 0))
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    bmesh.ops.bisect_plane(
        bm,
        geom=geom,
        plane_co=(0, 0, cut_z * radius * scale[2]),
        plane_no=(0, 0, 1),
        clear_outer=False,
        clear_inner=True,
    )
    bm.to_mesh(obj.data)
    bm.free()

    mod = obj.modifiers.new("solid", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = 1.0
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)

    obj.location = location
    obj.rotation_euler = rotation
    return _finish(obj, mat, smooth=False)


def cone(name, r1, r2, depth, location, mat, rotation=(0, 0, 0), vertices: int = 20):
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices, radius1=r1, radius2=r2, depth=depth, location=location, rotation=rotation
    )
    obj = bpy.context.object
    obj.name = name
    return _finish(obj, mat, smooth=True)


def tube(name, points, radii, mat, sides: int = 10, cap: bool = True):
    """Sweep a circle along a polyline; used for limbs, horns and trim."""
    bm = bmesh.new()
    rings = []
    for index, point in enumerate(points):
        if index < len(points) - 1:
            tangent = (Vector(points[index + 1]) - Vector(point)).normalized()
        else:
            tangent = (Vector(point) - Vector(points[index - 1])).normalized()
        up = Vector((0, 0, 1))
        if abs(tangent.dot(up)) > 0.95:
            up = Vector((0, 1, 0))
        side = tangent.cross(up).normalized()
        up = side.cross(tangent).normalized()
        ring = []
        for step in range(sides):
            angle = step / sides * math.tau
            offset = side * math.cos(angle) * radii[index] + up * math.sin(angle) * radii[index]
            ring.append(bm.verts.new(Vector(point) + offset))
        rings.append(ring)
    for index in range(len(rings) - 1):
        for step in range(sides):
            nxt = (step + 1) % sides
            bm.faces.new((rings[index][step], rings[index][nxt], rings[index + 1][nxt], rings[index + 1][step]))
    if cap:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    return _finish(obj, mat, smooth=True)


def loft_rings(name, rings, mat, sides: int = 16, cap: bool = True, smooth: bool = True):
    """Loft elliptical cross-sections: rings = [((x, y, z), rx, ry), ...]."""
    bm = bmesh.new()
    loops = []
    for (cx, cy, cz), rx, ry in rings:
        loop = []
        for step in range(sides):
            angle = step / sides * math.tau
            loop.append(bm.verts.new((cx + rx * math.cos(angle), cy + ry * math.sin(angle), cz)))
        loops.append(loop)
    for index in range(len(loops) - 1):
        for step in range(sides):
            nxt = (step + 1) % sides
            bm.faces.new((loops[index][step], loops[index][nxt], loops[index + 1][nxt], loops[index + 1][step]))
    if cap:
        bm.faces.new(loops[0][::-1])
        bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    return _finish(obj, mat, smooth=smooth)


def grid_sheet(name, nu: int, nv: int, fn, mat, thickness: float = 0.012):
    bm = bmesh.new()
    verts = [[bm.verts.new(fn(i / (nu - 1), j / (nv - 1))) for j in range(nv)] for i in range(nu)]
    for i in range(nu - 1):
        for j in range(nv - 1):
            bm.faces.new((verts[i][j], verts[i + 1][j], verts[i + 1][j + 1], verts[i][j + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    if thickness > 0:
        mod = obj.modifiers.new("solid", "SOLIDIFY")
        mod.thickness = thickness
        mod.offset = 0.0
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return _finish(obj, mat, smooth=True)


def ring(name, location, radius_x, radius_y, thickness, mat, segments: int = 24, rotation=(0, 0, 0)):
    """Flat torus used for gorgets, belts and shield rims."""
    bpy.ops.mesh.primitive_torus_add(
        major_radius=1.0,
        minor_radius=thickness,
        major_segments=segments,
        minor_segments=6,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.object
    obj.name = name
    obj.scale = (radius_x, radius_y, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _finish(obj, mat, smooth=True)


def rivets(prefix: str, points, radius: float, mat, parts):
    for index, point in enumerate(points):
        parts.append(sphere(f"{prefix}.{index}", radius, point, mat, segments=10, rings=6))
