"""Blender 5.3 builders for Hub M-emblems: maps, learning-zone, media."""

import math
from mathutils import Vector, Euler
from common import (
    clear_scene,
    configure_scene,
    setup_camera,
    setup_three_point_rim_lights,
    make_pbr_mat,
    add_empty,
    add_beveled_box,
    add_cylinder,
    add_cone,
    add_sphere,
    add_octahedron,
    add_torus,
    add_tube_along_points,
    build_m_solid,
    build_m_contour_tube,
    set_emission_strength,
)


def build_maps(res_x, res_y, samples, use_bloom=True):
    """Topographic carved-terrain M with layered contour terraces, river, road loop, compass rose, and map pins."""
    clear_scene()
    bloom_ok = configure_scene(res_x, res_y, samples=samples, use_bloom=use_bloom)
    setup_camera(target=(0.0, -0.05, 1.40), distance=8.85, azim_deg=-20.0, elev_deg=17.0, lens=52.0)
    setup_three_point_rim_lights(
        key_color=(1.0, 0.96, 0.86),
        rim_left_color=(0.08, 0.90, 0.88),
        rim_right_color=(1.0, 0.50, 0.24),
        fill_color=(0.55, 0.78, 0.92),
        key_energy=225.0,
        rim_energy=295.0,
        fill_energy=82.0,
    )

    # 5 sharply stepped topographic contour strata visible on front & sides
    strata = [
        ("MP_L0_Base", (0.76, 0.54, 0.32), 0.72, 1.00, 1.00, 0.00, 0.12),
        ("MP_L1_Ochre", (0.84, 0.66, 0.30), 0.68, 0.94, 0.95, 0.02, -0.06),
        ("MP_L2_Olive", (0.44, 0.58, 0.24), 0.58, 0.88, 0.89, 0.04, -0.22),
        ("MP_L3_Sage", (0.28, 0.54, 0.34), 0.44, 0.81, 0.83, 0.06, -0.34),
        ("MP_L4_Pine", (0.14, 0.40, 0.26), 0.28, 0.74, 0.76, 0.08, -0.44),
    ]
    for name, col, depth, sx, sz, z_off, y_off in strata:
        mat = make_pbr_mat(f"{name}_Mat", col, metallic=0.04, roughness=0.56, coat=0.08)
        build_m_solid(name, depth=depth, y_offset=y_off, scale_x=sx, scale_z=sz, z_offset=z_off, bevel=0.028, segments=2, mat=mat)

    # Raised stepped front contour shelves on both shoulders for tactile topo look
    limestone = make_pbr_mat("MP_Limestone", (0.90, 0.86, 0.74), roughness=0.48, coat=0.08)
    for side, sx in (("L", -1.18), ("R", 1.18)):
        add_beveled_box(f"MP_Ridge_{side}", size=(0.48, 0.18, 0.32), location=(sx, -0.56, 2.18), bevel=0.032, segments=2, mat=limestone)
        add_beveled_box(f"MP_Peak_{side}", size=(0.28, 0.14, 0.20), location=(sx + (0.04 if side == "L" else -0.04), -0.63, 2.22), bevel=0.026, segments=2, mat=make_pbr_mat(f"MP_PeakMat_{side}", (0.95, 0.91, 0.80), roughness=0.44))

    # Glossy teal river ribbon carved into the front face of the M (following terrain arms)
    river_mat = make_pbr_mat("MP_River", (0.04, 0.78, 0.88), metallic=0.22, roughness=0.06, coat=1.0, emission_color=(0.04, 0.72, 0.86), emission_strength=0.95)
    river_pts = [
        (-1.26, -0.61, 1.98),
        (-1.08, -0.61, 1.56),
        (-0.84, -0.60, 1.24),
        (-0.34, -0.59, 0.96),
        (0.06, -0.59, 0.78),
        (0.68, -0.60, 1.22),
        (1.06, -0.61, 1.66),
        (1.22, -0.61, 0.92),
        (1.20, -0.61, 0.28),
    ]
    add_tube_along_points("MP_RiverRibbon", river_pts, radius=0.066, sides=12, mat=river_mat)

    # Closed miniature winding road hugging the M silhouette (never floats across hollow arch!)
    road_mat = make_pbr_mat("MP_Road", (0.14, 0.15, 0.19), roughness=0.60)
    dash_mat = make_pbr_mat("MP_RoadDash", (1.0, 0.78, 0.22), emission_color=(1.0, 0.70, 0.14), emission_strength=1.5)
    road_pts = [
        (-1.32, -0.60, 0.24),
        (-1.32, -0.60, 1.20),
        (-1.26, -0.60, 2.26),
        (-0.98, -0.60, 2.24),
        (-0.56, -0.60, 1.64),
        (0.00, -0.60, 1.02),
        (0.56, -0.60, 1.64),
        (0.98, -0.60, 2.24),
        (1.26, -0.60, 2.26),
        (1.32, -0.60, 1.20),
        (1.32, -0.60, 0.24),
        (1.02, -0.60, 0.24),
        (1.02, -0.60, 1.15),
        (0.94, -0.60, 1.80),
        (0.52, -0.60, 1.32),
        (0.00, -0.60, 0.74),
        (-0.52, -0.60, 1.32),
        (-0.94, -0.60, 1.80),
        (-1.02, -0.60, 1.15),
        (-1.02, -0.60, 0.24),
    ]
    # Smooth closed loop interpolation
    dense_road = []
    nr = len(road_pts)
    for i in range(nr):
        p0 = Vector(road_pts[(i - 1) % nr])
        p1 = Vector(road_pts[i])
        p2 = Vector(road_pts[(i + 1) % nr])
        p3 = Vector(road_pts[(i + 2) % nr])
        for k in range(3):
            t = k / 3.0
            t2 = t * t
            t3 = t2 * t
            pt = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            dense_road.append((pt.x, -0.59, pt.z))
    add_tube_along_points("MP_RoadLoop", dense_road, radius=0.044, sides=8, closed=True, mat=road_mat)
    for k in range(0, len(dense_road), 3):
        p = dense_road[k]
        add_sphere(f"MP_Dash_{k}", radius=0.013, u_segs=6, v_segs=6, location=(p[0], -0.635, p[2]), mat=dash_mat)

    # Sculpted brushed-brass & ivory Compass Rose medallion in the center V
    brass = make_pbr_mat("MP_Brass", (0.94, 0.70, 0.28), metallic=0.92, roughness=0.20, coat=0.5)
    ivory = make_pbr_mat("MP_Ivory", (0.96, 0.92, 0.82), roughness=0.28, coat=0.5)
    needle_n = make_pbr_mat("MP_NeedleCoral", (1.0, 0.26, 0.28), metallic=0.4, roughness=0.18, emission_color=(1.0, 0.22, 0.24), emission_strength=1.4)
    needle_s = make_pbr_mat("MP_NeedleCyan", (0.12, 0.88, 1.0), metallic=0.4, roughness=0.18, emission_color=(0.10, 0.86, 1.0), emission_strength=1.3)

    compass = add_empty("MP_Compass", location=(0.0, -0.58, 1.24))
    add_cylinder("MP_CompassDisc", radius=0.38, depth=0.10, segs=28, rotation=(math.radians(90), 0, 0), mat=ivory, parent=compass)
    add_torus("MP_CompassRim", major_r=0.38, minor_r=0.048, rotation=(math.radians(90), 0, 0), mat=brass, parent=compass)
    for a_i in range(4):
        ang = a_i * math.pi * 0.5
        add_cone(f"MP_CompassTick_{a_i}", r1=0.045, r2=0.008, depth=0.16, segs=4, location=(0.25 * math.sin(ang), -0.055, 0.25 * math.cos(ang)), rotation=(0, ang, 0), mat=brass, parent=compass)
    needle_pivot = add_empty("MP_NeedlePivot", location=(0.0, -0.08, 0.0), parent=compass)
    add_cone("MP_NeedleN", r1=0.055, r2=0.008, depth=0.28, segs=4, location=(0, 0, 0.14), mat=needle_n, parent=needle_pivot)
    add_cone("MP_NeedleS", r1=0.055, r2=0.008, depth=0.28, segs=4, location=(0, 0, -0.14), rotation=(math.pi, 0, 0), mat=needle_s, parent=needle_pivot)
    add_sphere("MP_NeedleCap", radius=0.058, u_segs=14, v_segs=10, mat=brass, parent=needle_pivot)

    # 3 glossy 3D teardrop map pins with pulse rings
    pin_specs = [
        ("MP_PinL", (-1.18, -0.22, 2.46), (0.04, 0.88, 1.0)),
        ("MP_PinR", (1.18, -0.22, 2.46), (0.04, 0.88, 1.0)),
        ("MP_PinLow", (1.42, -0.58, 0.62), (1.0, 0.24, 0.22)),
    ]
    pins = []
    for i, (pname, ppos, pcol) in enumerate(pin_specs):
        pmat = make_pbr_mat(f"{pname}_Mat", pcol, metallic=0.15, roughness=0.12, coat=1.0, emission_color=pcol, emission_strength=1.55)
        rmat = make_pbr_mat(f"{pname}_RingMat", pcol, emission_color=pcol, emission_strength=2.8, alpha=0.85)
        pin = add_empty(pname, location=ppos)
        add_cone(f"{pname}_Tip", r1=0.115, r2=0.012, depth=0.24, segs=18, location=(0, 0, 0.12), rotation=(math.pi, 0, 0), mat=pmat, parent=pin)
        add_sphere(f"{pname}_Head", radius=0.145, u_segs=18, v_segs=14, location=(0, 0, 0.28), mat=pmat, parent=pin)
        add_sphere(f"{pname}_Dot", radius=0.056, u_segs=12, v_segs=10, location=(0, -0.11, 0.28), mat=ivory, parent=pin)
        ring = add_torus(f"{pname}_Pulse", major_r=0.22, minor_r=0.022, location=(ppos[0], ppos[1], ppos[2] + 0.01), mat=rmat)
        pins.append((pin, ring, rmat, Vector(ppos), i * 2.09))

    # Bright coral-gold miniature vehicle marker gliding along the closed road loop
    car_mat = make_pbr_mat("MP_MarkerCar", (1.0, 0.42, 0.20), metallic=0.25, roughness=0.16, coat=1.0, emission_color=(1.0, 0.48, 0.18), emission_strength=2.4)
    car_pivot = add_empty("MP_CarPivot", location=dense_road[0])
    add_beveled_box("MP_CarBody", size=(0.15, 0.085, 0.095), location=(0, -0.055, 0), bevel=0.028, mat=car_mat, parent=car_pivot)
    add_sphere("MP_CarLight", radius=0.036, u_segs=10, v_segs=8, location=(0.06, -0.095, 0), mat=ivory, parent=car_pivot)

    def animate(theta):
        # Smooth car glide around the closed dense_road loop
        u = (theta / (2.0 * math.pi)) * len(dense_road)
        i0 = int(u) % len(dense_road)
        i1 = (i0 + 1) % len(dense_road)
        frac = u - math.floor(u)
        pos = Vector(dense_road[i0]).lerp(Vector(dense_road[i1]), frac)
        tang = (Vector(dense_road[i1]) - Vector(dense_road[i0])).normalized()
        car_pivot.location = pos
        car_pivot.rotation_euler = Euler((0.0, -math.atan2(tang.z, tang.x), 0.0), "XYZ")

        # Gentle compass needle oscillation
        needle_pivot.rotation_euler = Euler((0.0, math.radians(24) * math.sin(theta), 0.0), "XYZ")

        # Bobbing map pins + expanding pulse rings
        for pin, ring, rmat, base_pos, ph in pins:
            bob = 0.075 * math.sin(theta + ph)
            pin.location = Vector((base_pos.x, base_pos.y, base_pos.z + bob))
            ring_t = ((theta + ph) / (2.0 * math.pi)) % 1.0
            sc = 0.65 + 1.05 * ring_t
            ring.scale = (sc, sc, 1.0)
            set_emission_strength(rmat, 3.6 * (1.0 - ring_t))

    animate(0.2)
    return animate, bloom_ok


def build_learning_zone(res_x, res_y, samples, use_bloom=True):
    """Academic-sci-fi M of stacked hardcover books, tilted mortarboard, glowing DNA helix, and orbital atom rings."""
    clear_scene()
    bloom_ok = configure_scene(res_x, res_y, samples=samples, use_bloom=use_bloom)
    setup_camera(target=(0.0, -0.05, 1.32), distance=8.2, azim_deg=-20.0, elev_deg=15.0, lens=52.0)
    setup_three_point_rim_lights(
        key_color=(1.0, 0.96, 0.90),
        rim_left_color=(0.15, 0.92, 1.0),
        rim_right_color=(0.98, 0.72, 0.25),
        fill_color=(0.45, 0.62, 1.0),
        key_energy=215.0,
        rim_energy=300.0,
    )

    page_mat = make_pbr_mat("LZ_Pages", (0.94, 0.90, 0.80), roughness=0.62)
    gold_band = make_pbr_mat("LZ_Gold", (0.96, 0.74, 0.26), metallic=0.92, roughness=0.20, coat=0.5)
    cyan_glow = make_pbr_mat("LZ_CyanGlow", (0.04, 0.88, 1.0), emission_color=(0.04, 0.82, 1.0), emission_strength=2.6)
    blue_glow = make_pbr_mat("LZ_BlueGlow", (0.16, 0.44, 1.0), emission_color=(0.14, 0.40, 1.0), emission_strength=2.5)
    gold_glow = make_pbr_mat("LZ_GoldGlow", (1.0, 0.70, 0.16), emission_color=(1.0, 0.62, 0.12), emission_strength=2.4)
    holo_frame = make_pbr_mat("LZ_HoloM", (0.10, 0.24, 0.42), metallic=0.72, roughness=0.22, coat=0.85)

    # Subtle metallic-cyan inner M skeleton tying the stacked books into an unmistakable M
    build_m_solid("LZ_BackboneM", depth=0.38, y_offset=0.14, scale_x=0.96, scale_z=0.96, bevel=0.04, segments=2, mat=holo_frame)
    build_m_contour_tube("LZ_HoloRail", y_pos=0.34, radius=0.032, outset=0.03, mat=cyan_glow)

    # Stacked hardcover books forming both vertical M pillars
    book_palette = [
        (0.68, 0.16, 0.20),  # crimson
        (0.14, 0.30, 0.68),  # cobalt
        (0.12, 0.48, 0.36),  # emerald
        (0.80, 0.52, 0.16),  # warm ochre
        (0.42, 0.18, 0.56),  # plum
        (0.14, 0.52, 0.62),  # teal
        (0.76, 0.24, 0.18),  # brick
        (0.20, 0.36, 0.72),  # royal blue
    ]
    def add_book(name, loc, size, rot_z, cover_col):
        bk = add_empty(name, location=loc, rotation=(0, 0, rot_z))
        c_mat = make_pbr_mat(f"{name}_Cover", cover_col, roughness=0.38, coat=0.22)
        w, d, h = size
        # Recessed cream page block + top/bottom covers + rounded spine + gold bands
        add_beveled_box(f"{name}_Pages", size=(w - 0.06, d - 0.05, h - 0.04), location=(0.02, 0.0, 0.0), bevel=0.008, mat=page_mat, parent=bk)
        add_beveled_box(f"{name}_Top", size=(w, d, 0.034), location=(0, 0, h * 0.5 - 0.017), bevel=0.008, mat=c_mat, parent=bk)
        add_beveled_box(f"{name}_Bot", size=(w, d, 0.034), location=(0, 0, -h * 0.5 + 0.017), bevel=0.008, mat=c_mat, parent=bk)
        add_beveled_box(f"{name}_Spine", size=(w, 0.065, h), location=(0, -d * 0.5 + 0.025, 0), bevel=0.018, mat=c_mat, parent=bk)
        for bx in (-w * 0.30, w * 0.30):
            add_beveled_box(f"{name}_Band_{int(bx*100)}", size=(0.032, 0.072, h + 0.006), location=(bx, -d * 0.5 + 0.025, 0), bevel=0.005, mat=gold_band, parent=bk)

    for side_idx, sx in enumerate((-1.18, 1.18)):
        z = 0.14
        for bi in range(8):
            bh = 0.27 if bi % 2 == 0 else 0.23
            bw = 0.78 - 0.04 * (bi % 3)
            bd = 0.88 - 0.05 * ((bi + side_idx) % 2)
            ox = 0.04 * math.sin(bi * 1.7 + side_idx * 2.1)
            rz = math.radians(6.5 * math.sin(bi * 1.3 + side_idx * 1.9))
            col = book_palette[(bi + side_idx * 3) % len(book_palette)]
            add_book(f"LZ_Book_{side_idx}_{bi}", (sx + ox, -0.06, z + bh * 0.5), (bw, bd, bh), rz, col)
            z += bh + 0.015

    # Diagonal M-bridge beams forming a crisp center V tucked cleanly behind the atom rings
    for side, sgn in (("L", -1.0), ("R", 1.0)):
        add_beveled_box(
            f"LZ_Bridge_{side}",
            size=(0.36, 0.46, 1.44),
            location=(sgn * 0.44, 0.08, 1.56),
            rotation=(0, sgn * math.radians(34), 0),
            bevel=0.032,
            mat=make_pbr_mat(f"LZ_BridgeMat_{side}", (0.14, 0.34, 0.68) if side == "L" else (0.58, 0.16, 0.26), roughness=0.34, coat=0.45),
        )
        add_beveled_box(
            f"LZ_BridgeEdge_{side}",
            size=(0.052, 0.49, 1.38),
            location=(sgn * 0.44, 0.06, 1.56),
            rotation=(0, sgn * math.radians(34), 0),
            bevel=0.012,
            mat=cyan_glow,
        )

    # Rolled cream parchment scroll with crimson ribbon in the center V
    scroll_pivot = add_empty("LZ_Scroll", location=(0.0, -0.44, 0.96), rotation=(math.radians(10), math.radians(34), 0))
    add_cylinder("LZ_ScrollPaper", radius=0.11, depth=0.78, segs=20, rotation=(0, math.radians(90), 0), mat=page_mat, bevel=0.02, parent=scroll_pivot)
    add_torus("LZ_ScrollRibbon", major_r=0.115, minor_r=0.024, rotation=(0, math.radians(90), 0), mat=make_pbr_mat("LZ_Ribbon", (0.86, 0.16, 0.20), roughness=0.32), parent=scroll_pivot)

    # Tilted mortarboard graduation cap perched on top of the right pillar
    cap_pivot = add_empty("LZ_CapPivot", location=(1.18, -0.06, 2.48), rotation=(math.radians(10), math.radians(-14), math.radians(22)))
    cap_mat = make_pbr_mat("LZ_CapMat", (0.09, 0.10, 0.14), roughness=0.36, coat=0.25)
    add_cylinder("LZ_CapSkull", radius=0.32, depth=0.22, segs=24, location=(0, 0, -0.06), mat=cap_mat, parent=cap_pivot)
    add_beveled_box("LZ_CapBoard", size=(0.94, 0.94, 0.06), location=(0, 0, 0.09), rotation=(0, 0, math.radians(45)), bevel=0.015, mat=cap_mat, parent=cap_pivot)
    add_sphere("LZ_CapBtn", radius=0.045, location=(0, 0, 0.14), mat=gold_band, parent=cap_pivot)
    tassel_pivot = add_empty("LZ_TasselPivot", location=(0.0, 0.0, 0.14), parent=cap_pivot)
    add_tube_along_points("LZ_TasselCord", [(0, 0, 0), (0.34, -0.34, 0.0), (0.48, -0.44, -0.06), (0.50, -0.46, -0.32)], radius=0.016, sides=8, mat=gold_band, parent=tassel_pivot)
    add_cone("LZ_TasselDrop", r1=0.056, r2=0.022, depth=0.18, segs=14, location=(0.50, -0.46, -0.40), mat=gold_band, parent=tassel_pivot)

    # Glowing teal 3D DNA double-helix on the left flank
    dna_pivot = add_empty("LZ_DNAPivot", location=(-1.62, -0.26, 1.32))
    dna_pts_a, dna_pts_b = [], []
    dna_h = 1.65
    steps = 16
    for k in range(steps + 1):
        t = k / steps
        ang = t * 2.0 * math.pi * 1.5
        zz = -dna_h * 0.5 + t * dna_h
        r = 0.21
        pa = (r * math.cos(ang), r * math.sin(ang), zz)
        pb = (-r * math.cos(ang), -r * math.sin(ang), zz)
        dna_pts_a.append(pa)
        dna_pts_b.append(pb)
        if 0 < k < steps and k % 2 == 1:
            add_tube_along_points(f"LZ_DNARung_{k}", [pa, pb], radius=0.018, sides=8, mat=gold_glow if k % 4 == 1 else blue_glow, parent=dna_pivot)
    add_tube_along_points("LZ_DNAStrandA", dna_pts_a, radius=0.032, sides=10, mat=cyan_glow, parent=dna_pivot)
    add_tube_along_points("LZ_DNAStrandB", dna_pts_b, radius=0.032, sides=10, mat=blue_glow, parent=dna_pivot)

    # 3 interlocking orbital atom rings wrapping the center V + orbiting electrons
    atom_center = add_empty("LZ_AtomCenter", location=(0.0, -0.40, 1.72))
    add_sphere("LZ_Nucleus", radius=0.12, u_segs=18, v_segs=14, mat=gold_glow, parent=atom_center)
    ring_specs = [
        ((math.radians(68), math.radians(18), 0), 0.72, cyan_glow),
        ((math.radians(68), math.radians(-42), math.radians(24)), 0.78, blue_glow),
        ((math.radians(18), math.radians(12), math.radians(-18)), 0.66, gold_glow),
    ]
    orbits = []
    for i, (rot, rad, rmat) in enumerate(ring_specs):
        op = add_empty(f"LZ_Orbit_{i}", rotation=rot, parent=atom_center)
        add_torus(f"LZ_Ring_{i}", major_r=rad, minor_r=0.020, major_segs=48, minor_segs=10, mat=rmat, parent=op)
        el = add_sphere(f"LZ_Electron_{i}", radius=0.068, u_segs=14, v_segs=10, location=(rad, 0, 0), mat=rmat, parent=op)
        orbits.append((op, el, rad, rot, i))

    def animate(theta):
        # Smooth seamless orbital rotation & electron orbits
        for op, el, rad, base_rot, idx in orbits:
            sgn = 1.0 if idx % 2 == 0 else -1.0
            a = sgn * theta + idx * 1.1
            el.location = Vector((rad * math.cos(a), rad * math.sin(a), 0.0))
            op.rotation_euler = Euler((base_rot[0] + 0.10 * math.sin(theta + idx), base_rot[1], base_rot[2] + 0.12 * math.cos(theta + idx)), "XYZ")

        # 2-strand DNA helix uses pi rotation for exact seamless symmetry
        dna_pivot.rotation_euler = Euler((0, 0, theta * 1.0), "XYZ")

        # Mortarboard gentle bob & golden tassel sway
        cap_pivot.location.z = 2.48 + 0.055 * math.sin(theta)
        cap_pivot.rotation_euler = Euler((math.radians(10) + 0.04 * math.sin(theta), math.radians(-14) + 0.05 * math.cos(theta), math.radians(22)), "XYZ")
        tassel_pivot.rotation_euler = Euler((0, math.radians(8) * math.sin(theta), 0), "XYZ")

        # Breathing sci-fi glow accents
        set_emission_strength(cyan_glow, 3.2 + 0.9 * math.sin(theta))
        set_emission_strength(gold_glow, 2.7 + 0.8 * math.cos(theta))

    animate(0.0)
    return animate, bloom_ok


def build_media(res_x, res_y, samples, use_bloom=True):
    """Studio cinema & music hardware M (no humans): film reel, film strip, subwoofer, headphones, play emblem & EQ bars."""
    clear_scene()
    bloom_ok = configure_scene(res_x, res_y, samples=samples, use_bloom=use_bloom)
    setup_camera(target=(0.0, -0.05, 1.40), distance=8.75, azim_deg=-20.0, elev_deg=15.0, lens=52.0)
    setup_three_point_rim_lights(
        key_color=(1.0, 0.95, 0.94),
        rim_left_color=(0.04, 0.88, 1.0),
        rim_right_color=(1.0, 0.10, 0.48),
        fill_color=(0.50, 0.30, 1.0),
        key_energy=195.0,
        rim_energy=355.0,
    )

    gunmetal = make_pbr_mat("MD_Gunmetal", (0.12, 0.13, 0.19), metallic=0.88, roughness=0.22, coat=0.72)
    steel = make_pbr_mat("MD_Steel", (0.76, 0.80, 0.86), metallic=0.96, roughness=0.20, coat=0.45)
    rubber = make_pbr_mat("MD_Rubber", (0.05, 0.05, 0.07), roughness=0.56)
    coral_glow = make_pbr_mat("MD_CoralGlow", (1.0, 0.12, 0.38), emission_color=(1.0, 0.10, 0.34), emission_strength=2.9)
    cyan_glow = make_pbr_mat("MD_CyanGlow", (0.04, 0.88, 1.0), emission_color=(0.04, 0.82, 1.0), emission_strength=2.6)
    violet_glow = make_pbr_mat("MD_VioletGlow", (0.72, 0.14, 1.0), emission_color=(0.68, 0.12, 1.0), emission_strength=2.7)
    amber_sprocket = make_pbr_mat("MD_Amber", (1.0, 0.60, 0.10), emission_color=(1.0, 0.52, 0.08), emission_strength=2.2)

    # Sleek gunmetal beveled M hardware chassis
    build_m_solid("MD_ChassisM", depth=0.92, bevel=0.055, segments=3, mat=gunmetal)
    build_m_contour_tube("MD_NeonTrimF", y_pos=-0.49, radius=0.032, outset=0.015, mat=coral_glow)
    build_m_contour_tube("MD_NeonTrimB", y_pos=0.48, radius=0.030, outset=0.015, mat=cyan_glow)

    # Brushed-steel cinema film reel perched prominently on the upper-left M shoulder
    reel_pivot = add_empty("MD_ReelPivot", location=(-1.16, -0.46, 2.24), rotation=(0, 0, 0))
    add_torus("MD_ReelOuter", major_r=0.56, minor_r=0.062, major_segs=40, minor_segs=14, rotation=(math.radians(90), 0, 0), mat=steel, parent=reel_pivot)
    add_cylinder("MD_ReelHub", radius=0.16, depth=0.18, segs=24, rotation=(math.radians(90), 0, 0), mat=steel, bevel=0.02, parent=reel_pivot)
    add_cylinder("MD_ReelCenter", radius=0.065, depth=0.22, segs=16, rotation=(math.radians(90), 0, 0), mat=coral_glow, parent=reel_pivot)
    for sp in range(5):
        ang = sp * (2.0 * math.pi / 5.0)
        add_beveled_box(
            f"MD_Spoke_{sp}",
            size=(0.11, 0.12, 0.44),
            location=(0.33 * math.sin(ang), 0.0, 0.33 * math.cos(ang)),
            rotation=(0, ang, 0),
            bevel=0.018,
            mat=steel,
            parent=reel_pivot,
        )
        add_sphere(f"MD_SpokePin_{sp}", radius=0.036, location=(0.24 * math.sin(ang + 0.628), -0.06, 0.24 * math.cos(ang + 0.628)), mat=cyan_glow, parent=reel_pivot)

    # Sleek perforated dark film strip arching smoothly from the reel toward the center V
    strip_pts = [
        (-1.02, -0.55, 2.74),
        (-0.56, -0.58, 2.52),
        (-0.18, -0.59, 1.98),
        (0.14, -0.58, 1.56),
        (0.56, -0.56, 1.24),
    ]
    add_tube_along_points("MD_FilmEdgeT", [(p[0], p[1], p[2] + 0.12) for p in strip_pts], radius=0.026, sides=8, mat=rubber)
    add_tube_along_points("MD_FilmEdgeB", [(p[0], p[1], p[2] - 0.12) for p in strip_pts], radius=0.026, sides=8, mat=rubber)
    for idx in range(10):
        u = idx / 9.0
        seg = min(len(strip_pts) - 2, int(u * (len(strip_pts) - 1)))
        lu = u * (len(strip_pts) - 1) - seg
        p0, p1 = Vector(strip_pts[seg]), Vector(strip_pts[seg + 1])
        pm = p0.lerp(p1, lu)
        tang = (p1 - p0).normalized()
        rz = -math.atan2(tang.z, tang.x)
        add_beveled_box(f"MD_Frame_{idx}", size=(0.14, 0.03, 0.21), location=pm, rotation=(0, rz, 0), bevel=0.005, mat=rubber)
        add_beveled_box(f"MD_FrameGlow_{idx}", size=(0.08, 0.04, 0.11), location=(pm.x, pm.y - 0.01, pm.z), rotation=(0, rz, 0), bevel=0.003, mat=cyan_glow if idx % 2 == 0 else amber_sprocket)

    # Glossy subwoofer speaker cone inset on the right pillar
    sp_center = (1.18, -0.50, 1.12)
    add_torus("MD_SubBezel", major_r=0.39, minor_r=0.048, location=sp_center, rotation=(math.radians(90), 0, 0), mat=steel)
    add_torus("MD_SubSurround", major_r=0.32, minor_r=0.045, location=(sp_center[0], sp_center[1] - 0.01, sp_center[2]), rotation=(math.radians(90), 0, 0), mat=rubber)
    add_torus("MD_SubGlow", major_r=0.41, minor_r=0.016, location=(sp_center[0], sp_center[1] - 0.04, sp_center[2]), rotation=(math.radians(90), 0, 0), mat=violet_glow)
    cone_pivot = add_empty("MD_ConePivot", location=(sp_center[0], sp_center[1] + 0.02, sp_center[2]))
    add_cone("MD_SubCone", r1=0.31, r2=0.11, depth=0.16, segs=28, rotation=(math.radians(90), 0, 0), mat=gunmetal, parent=cone_pivot)
    add_sphere("MD_DustCap", radius=0.115, u_segs=20, v_segs=14, location=(0, -0.06, 0), scale=(1, 0.55, 1), mat=make_pbr_mat("MD_Dust", (0.12, 0.12, 0.16), metallic=0.85, roughness=0.10, coat=1.0), parent=cone_pivot)

    # Sleek studio over-ear headphones perched cleanly on top of the right pillar
    hp_pivot = add_empty("MD_Headphones", location=(1.18, -0.10, 2.34), rotation=(math.radians(-6), math.radians(10), math.radians(-16)))
    band_pts = []
    for k in range(17):
        ang = math.radians(-10) + (math.radians(200) * k / 16.0)
        band_pts.append((0.46 * math.cos(ang), 0.0, 0.22 + 0.42 * math.sin(ang)))
    add_tube_along_points("MD_HPBand", band_pts, radius=0.056, sides=12, mat=rubber, parent=hp_pivot)
    add_tube_along_points("MD_HPBandTrim", [(p[0], p[1] - 0.02, p[2] + 0.02) for p in band_pts], radius=0.022, sides=8, mat=steel, parent=hp_pivot)
    for side, sgn in (("L", -1.0), ("R", 1.0)):
        add_cylinder(f"MD_HPCup_{side}", radius=0.20, depth=0.16, segs=24, location=(sgn * 0.46, 0.0, 0.12), rotation=(0, math.radians(90), 0), bevel=0.04, mat=gunmetal, parent=hp_pivot)
        add_torus(f"MD_HPRing_{side}", major_r=0.155, minor_r=0.018, location=(sgn * 0.545, 0.0, 0.12), rotation=(0, math.radians(90), 0), mat=cyan_glow if side == "L" else violet_glow, parent=hp_pivot)

    # Center V glowing coral-magenta Play-button emblem inside a neon circle
    play_pivot = add_empty("MD_PlayPivot", location=(0.0, -0.56, 1.18))
    add_torus("MD_PlayRing", major_r=0.36, minor_r=0.036, rotation=(math.radians(90), 0, 0), mat=coral_glow, parent=play_pivot)
    add_cylinder("MD_PlayBack", radius=0.32, depth=0.08, segs=28, location=(0, 0.04, 0), rotation=(math.radians(90), 0, 0), mat=rubber, parent=play_pivot)
    # 3-sided prism rotated to point cleanly RIGHT as a crisp Play triangle (>)
    add_cone("MD_PlayTri", r1=0.21, r2=0.21, depth=0.10, segs=3, location=(0.03, -0.04, 0), rotation=(math.radians(90), math.radians(90), 0), mat=coral_glow, parent=play_pivot)

    # 6 vertical glowing cyan-to-violet equalizer bars along the lower-left leg
    eq_bars = []
    for i in range(6):
        ex = -1.43 + i * 0.102
        t = i / 5.0
        col = (0.04 + 0.72 * t, 0.88 - 0.72 * t, 1.0)
        em = make_pbr_mat(f"MD_EQ_{i}", col, emission_color=col, emission_strength=2.4)
        bar = add_beveled_box(f"MD_EQBar_{i}", size=(0.068, 0.08, 1.0), location=(ex, -0.52, 0.42), bevel=0.012, mat=em)
        eq_bars.append((bar, em, i))

    def animate(theta):
        # Seamless full-circle film reel rotation (visible spoke motion every frame)
        reel_pivot.rotation_euler = Euler((0.0, -theta, 0.0), "XYZ")

        # Beat-synchronized subwoofer cone excursion
        beat = 0.5 * (1.0 - math.cos(2.0 * theta))
        cone_pivot.location.y = sp_center[1] + 0.02 - 0.075 * beat
        set_emission_strength(violet_glow, 2.0 + 1.8 * beat)

        # Play emblem soft breathing scale & glow
        ps = 1.0 + 0.07 * math.sin(theta)
        play_pivot.scale = (ps, ps, ps)
        set_emission_strength(coral_glow, 2.4 + 1.2 * (0.5 + 0.5 * math.sin(theta)))

        # Equalizer traveling periodic wave
        for bar, em, idx in eq_bars:
            h_val = 0.28 + 0.72 * (0.5 + 0.5 * math.sin(theta + idx * 0.92))
            bar.scale.z = h_val
            bar.location.z = 0.26 + 0.5 * h_val
            set_emission_strength(em, 1.7 + 1.8 * h_val)

    animate(0.0)
    return animate, bloom_ok
