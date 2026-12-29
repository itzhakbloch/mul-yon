"""Blender 5.3 v2 builders for Hub M-emblems: maps, learning-zone, media."""

import math
from mathutils import Vector, Euler
from common import (
    clear_scene,
    configure_scene,
    setup_camera,
    setup_three_point_rim_lights,
    add_point_light,
    make_pbr_mat,
    make_textured_pbr_mat,
    make_alpha_glow_mat,
    make_alpha_dust_mat,
    add_empty,
    add_textured_disc,
    add_energy_ring_ribbon,
    add_beveled_box,
    add_cylinder,
    add_cone,
    add_sphere,
    add_torus,
    add_tube_along_points,
    add_curved_ribbon,
    add_play_triangle,
    build_m_solid,
    build_m_contour_tube,
    build_m_contour_segments,
    set_emission_strength,
)
from textures import (
    gen_terrain_strata,
    gen_grass_topo,
    gen_desert_sand,
    gen_river_water,
    gen_sandstorm_wisp,
    gen_compass_dial,
    gen_book_leather,
    gen_book_pages,
    gen_parchment_scroll,
    gen_mortarboard_fabric,
    gen_energy_glow_sprite,
    gen_brushed_metal,
    gen_subwoofer_cone,
    gen_film_strip_frames,
    gen_eq_gradient,
)


def build_maps(res_x, res_y, samples, use_bloom=True):
    """Sculpted topographic carved-terrain M: strata cliffs, lush wind-swaying trees, desert sandstorms, flowing river & compass rose."""
    clear_scene()
    bloom_ok = configure_scene(
        res_x, res_y, samples=samples, use_bloom=use_bloom,
        world_color=(0.040, 0.052, 0.068), world_strength=0.26,
        exposure=-0.04, bloom_strength=0.34, bloom_threshold=0.82,
    )
    setup_camera(target=(0.0, -0.05, 1.32), distance=8.95, azim_deg=23.0, elev_deg=19.0, lens=54.0)
    setup_three_point_rim_lights(
        key_color=(1.0, 0.94, 0.82),
        rim_left_color=(0.12, 0.90, 0.88),
        rim_right_color=(1.0, 0.62, 0.30),
        fill_color=(0.56, 0.78, 0.90),
        key_energy=245.0,
        rim_energy=270.0,
        fill_energy=90.0,
        top_energy=155.0,
    )
    add_point_light("MP_WaterBounce", (0.0, -0.95, 1.05), (0.14, 0.86, 0.98), 55.0, radius=0.55, use_shadow=False)

    strata_tex = gen_terrain_strata("MP_Strata", w=512, h=256, seed=101)
    grass_tex = gen_grass_topo("MP_Grass", size=256, seed=107)
    sand_tex = gen_desert_sand("MP_Sand", size=256, seed=113)
    water_tex = gen_river_water("MP_Water", size=256, seed=127)
    wisp_img = gen_sandstorm_wisp("MP_SandWisp", size=128, seed=131)
    compass_tex = gen_compass_dial("MP_CompassDial", size=256)

    strata_mat = make_textured_pbr_mat(
        "MP_StrataMat", albedo_img=strata_tex["albedo"], rough_img=strata_tex["rough"],
        bump_img=strata_tex["bump"], bump_strength=0.72, bump_distance=0.04, uv_scale=(0.8, 1.15),
    )
    grass_mat = make_textured_pbr_mat(
        "MP_GrassMat", albedo_img=grass_tex["albedo"], rough_img=grass_tex["rough"],
        bump_img=grass_tex["bump"], bump_strength=0.58, bump_distance=0.03, uv_scale=(1.1, 1.1),
    )
    sand_mat = make_textured_pbr_mat(
        "MP_SandMat", albedo_img=sand_tex["albedo"], rough_img=sand_tex["rough"],
        bump_img=sand_tex["bump"], bump_strength=0.60, bump_distance=0.03, uv_scale=(1.2, 1.2),
    )
    water_mat, water_map, water_bsdf = make_textured_pbr_mat(
        "MP_WaterMat", albedo_img=water_tex["albedo"], rough_img=water_tex["rough"],
        bump_img=water_tex["bump"], bump_strength=0.45, emit_img=water_tex["emissive"],
        emission_strength=1.45, coat=1.0, coat_roughness=0.04, extension="REPEAT", return_controls=True,
    )
    dial_mat = make_textured_pbr_mat(
        "MP_DialMat", albedo_img=compass_tex["albedo"], rough_img=compass_tex["rough"],
        bump_img=compass_tex["bump"], bump_strength=0.32, coat=0.45,
    )
    trunk_mat = make_pbr_mat("MP_Trunk", (0.34, 0.21, 0.12), roughness=0.82)
    pine_mat_a = make_pbr_mat("MP_PineA", (0.14, 0.44, 0.20), roughness=0.68)
    pine_mat_b = make_pbr_mat("MP_PineB", (0.28, 0.58, 0.22), roughness=0.66)
    bush_mat = make_pbr_mat("MP_Bush", (0.36, 0.64, 0.24), roughness=0.64)
    brass_mat = make_pbr_mat("MP_Brass", (0.94, 0.68, 0.26), metallic=0.92, roughness=0.20, coat=0.5)
    ivory_mat = make_pbr_mat("MP_Ivory", (0.96, 0.92, 0.84), roughness=0.25, coat=0.6)

    # Chunky stratified bedrock M + stepped carved grass terraces on front/shoulders
    build_m_solid("MP_BedrockM", depth=0.96, bevel=0.042, segments=2, mat=strata_mat, uv_scale=0.58)
    build_m_solid("MP_Terrace1", depth=0.18, y_offset=-0.46, scale_x=0.93, scale_z=0.94, z_offset=0.03, bevel=0.03, segments=2, mat=grass_mat, uv_scale=0.62)
    build_m_solid("MP_Terrace2", depth=0.12, y_offset=-0.52, scale_x=0.84, scale_z=0.86, z_offset=0.06, bevel=0.025, segments=2, mat=grass_mat, uv_scale=0.70)

    # Raised mossy plateau caps on top of both M shoulders
    for side, sx in (("L", -1.18), ("R", 1.18)):
        add_beveled_box(f"MP_TopGrass_{side}", size=(0.76, 0.96, 0.08), location=(sx, 0.0, 2.54), bevel=0.028, mat=grass_mat, uv_scale=1.1)

    # 3 Flush carved sandy desert terrace patches tucked organically along lower bases & right shoulder slope
    dune_specs = [
        ("MP_DuneL", (-1.18, -0.51, 0.42), (0.64, 0.14, 0.56), (0.0, 0.0, 0.0)),
        ("MP_DuneR", (1.20, -0.51, 0.40), (0.62, 0.14, 0.52), (0.0, 0.0, 0.0)),
        ("MP_DuneMid", (1.16, -0.51, 1.94), (0.56, 0.12, 0.42), (0.0, 0.0, 0.0)),
    ]
    for dname, dloc, dscale, drot in dune_specs:
        add_beveled_box(dname, size=dscale, location=dloc, rotation=drot, bevel=0.045, segments=2, mat=sand_mat, uv_scale=1.6)

    # Smooth Catmull-Rom interpolated winding glossy teal river ribbon flowing downstream!
    river_ctrl = [
        Vector((-1.28, -0.57, 2.38)),
        Vector((-1.14, -0.58, 1.96)),
        Vector((-0.90, -0.59, 1.56)),
        Vector((-0.48, -0.59, 1.18)),
        Vector((0.00, -0.59, 0.90)),
        Vector((0.46, -0.59, 1.24)),
        Vector((0.86, -0.59, 1.52)),
        Vector((1.08, -0.59, 1.12)),
        Vector((1.18, -0.59, 0.72)),
        Vector((1.20, -0.59, 0.18)),
    ]
    river_pts = []
    nr = len(river_ctrl)
    for i in range(nr - 1):
        p0 = river_ctrl[max(0, i - 1)]
        p1 = river_ctrl[i]
        p2 = river_ctrl[i + 1]
        p3 = river_ctrl[min(nr - 1, i + 2)]
        for k in range(5):
            t = k / 5.0
            t2, t3 = t * t, t * t * t
            pt = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            river_pts.append((pt.x, pt.y, pt.z))
    river_pts.append((river_ctrl[-1].x, river_ctrl[-1].y, river_ctrl[-1].z))
    add_tube_along_points("MP_RiverRibbon", river_pts, radius=0.078, sides=12, mat=water_mat, v_tile=3.0)

    # 24 Lush, clearly readable miniature 3D trees & bushes standing upright on shoulders & angled front ledges!
    tree_spots = [
        # Top-left forest plateau (prominent upright conifers & leafy trees!)
        (-1.42, -0.24, 2.57, "pine", 1.55), (-1.22, 0.16, 2.57, "pine", 1.40),
        (-0.96, -0.22, 2.57, "round", 1.42), (-1.04, 0.20, 2.57, "bush", 1.32),
        # Left slope front ledges (angled gently outward so silhouettes pop & sway visibly!)
        (-1.34, -0.58, 2.18, "pine", 1.32), (-1.02, -0.58, 2.16, "round", 1.28),
        (-1.32, -0.58, 1.66, "pine", 1.28), (-1.10, -0.58, 1.30, "bush", 1.22),
        (-0.88, -0.58, 1.88, "pine", 1.24), (-0.64, -0.58, 1.58, "round", 1.22),
        # Center valley flank
        (-0.44, -0.58, 1.52, "pine", 1.22), (0.48, -0.58, 1.56, "round", 1.26),
        (-0.32, -0.58, 0.84, "bush", 1.15), (0.36, -0.58, 0.86, "bush", 1.15),
        # Top-right forest plateau
        (0.94, -0.22, 2.57, "pine", 1.52), (1.16, 0.18, 2.57, "round", 1.40),
        (1.42, -0.18, 2.57, "pine", 1.50), (1.36, 0.22, 2.57, "bush", 1.30),
        # Right slope front ledges
        (1.00, -0.58, 2.26, "pine", 1.28), (1.38, -0.58, 2.22, "round", 1.26),
        (0.96, -0.58, 1.58, "pine", 1.28), (1.36, -0.58, 1.46, "bush", 1.22),
        (1.38, -0.58, 1.12, "pine", 1.26), (0.94, -0.58, 0.90, "round", 1.18),
    ]
    foliage = []
    for ti, (tx, ty, tz, kind, sc) in enumerate(tree_spots):
        is_front = abs(ty + 0.58) < 0.05
        root_rot = (math.radians(-42), 0.0, 0.0) if is_front else (0.0, 0.0, 0.0)
        piv = add_empty(f"MP_Tree_{ti}", location=(tx, ty, tz), rotation=root_rot)
        if kind == "pine":
            add_cylinder(f"MP_Trunk_{ti}", radius=0.018 * sc, depth=0.10 * sc, segs=6, location=(0, 0, 0.05 * sc), mat=trunk_mat, parent=piv)
            add_cone(f"MP_ConeA_{ti}", r1=0.090 * sc, r2=0.010, depth=0.20 * sc, segs=8, location=(0, 0, 0.16 * sc), mat=pine_mat_a if ti % 2 == 0 else pine_mat_b, parent=piv)
            add_cone(f"MP_ConeB_{ti}", r1=0.070 * sc, r2=0.006, depth=0.17 * sc, segs=8, location=(0, 0, 0.26 * sc), mat=pine_mat_b if ti % 2 == 0 else pine_mat_a, parent=piv)
        elif kind == "round":
            add_cylinder(f"MP_Trunk_{ti}", radius=0.018 * sc, depth=0.12 * sc, segs=6, location=(0, 0, 0.06 * sc), mat=trunk_mat, parent=piv)
            add_sphere(f"MP_Canopy_{ti}", radius=0.098 * sc, u_segs=10, v_segs=8, location=(0, 0, 0.18 * sc), scale=(1.05, 1.0, 0.88), mat=pine_mat_b, parent=piv)
        else:
            add_sphere(f"MP_BushLeaf_{ti}", radius=0.076 * sc, u_segs=10, v_segs=8, location=(0, 0, 0.055 * sc), scale=(1.2, 1.0, 0.78), mat=bush_mat, parent=piv)
        foliage.append((piv, root_rot, tx * 1.4 + tz * 0.9, sc))

    # Localized soft sandstorm dust wisps hovering STRICTLY over the desert dune patches!
    dust_mat_a, _, dust_op_a = make_alpha_dust_mat("MP_DustMatA", wisp_img, opacity=0.68, return_controls=True)
    dust_mat_b, _, dust_op_b = make_alpha_dust_mat("MP_DustMatB", wisp_img, opacity=0.62, return_controls=True)
    sandstorms = []
    for si, (sname, dloc, dscale, _) in enumerate(dune_specs):
        dm = dust_mat_a if si % 2 == 0 else dust_mat_b
        sp_obj = add_textured_disc(
            f"MP_Storm_{si}", radius=dscale[0] * 0.62, segs=24,
            location=(dloc[0], dloc[1] - 0.15, dloc[2] + 0.03),
            mat=dm, visible_shadow=False,
        )
        sandstorms.append((sp_obj, Vector((dloc[0], dloc[1] - 0.15, dloc[2] + 0.03)), si * 2.09))

    # Sculpted brass & textured ivory Compass Rose medallion in the center V
    compass = add_empty("MP_Compass", location=(0.0, -0.60, 1.24))
    add_cylinder("MP_CompassBase", radius=0.39, depth=0.10, segs=32, rotation=(math.radians(90), 0, 0), mat=brass_mat, parent=compass)
    add_textured_disc("MP_CompassFace", radius=0.35, segs=32, location=(0, -0.056, 0), mat=dial_mat, parent=compass)
    add_torus("MP_CompassRim", major_r=0.385, minor_r=0.042, rotation=(math.radians(90), 0, 0), mat=brass_mat, parent=compass)
    needle_n = make_pbr_mat("MP_NeedleCoral", (1.0, 0.24, 0.24), metallic=0.35, roughness=0.18, emission_color=(1.0, 0.20, 0.20), emission_strength=1.5)
    needle_s = make_pbr_mat("MP_NeedleCyan", (0.10, 0.88, 1.0), metallic=0.35, roughness=0.18, emission_color=(0.10, 0.86, 1.0), emission_strength=1.4)
    needle_pivot = add_empty("MP_NeedlePivot", location=(0.0, -0.085, 0.0), parent=compass)
    add_cone("MP_NeedleN", r1=0.055, r2=0.008, depth=0.28, segs=4, location=(0, 0, 0.14), mat=needle_n, parent=needle_pivot)
    add_cone("MP_NeedleS", r1=0.055, r2=0.008, depth=0.28, segs=4, location=(0, 0, -0.14), rotation=(math.pi, 0, 0), mat=needle_s, parent=needle_pivot)
    add_sphere("MP_NeedleCap", radius=0.056, u_segs=14, v_segs=10, mat=brass_mat, parent=needle_pivot)

    # 2 glossy cyan map pins perched on top corners + pulse rings
    pin_specs = [
        ("MP_PinL", (-1.18, -0.18, 2.58), (0.08, 0.92, 1.0)),
        ("MP_PinR", (1.18, -0.18, 2.58), (0.08, 0.92, 1.0)),
    ]
    pins = []
    for i, (pname, ppos, pcol) in enumerate(pin_specs):
        pmat = make_pbr_mat(f"{pname}_Mat", pcol, metallic=0.15, roughness=0.10, coat=1.0, emission_color=pcol, emission_strength=1.8)
        rmat = make_pbr_mat(f"{pname}_RingMat", pcol, emission_color=pcol, emission_strength=3.0, alpha=0.85)
        pin = add_empty(pname, location=ppos)
        add_cone(f"{pname}_Tip", r1=0.115, r2=0.012, depth=0.24, segs=18, location=(0, 0, 0.12), rotation=(math.pi, 0, 0), mat=pmat, parent=pin)
        add_sphere(f"{pname}_Head", radius=0.148, u_segs=18, v_segs=14, location=(0, 0, 0.28), mat=pmat, parent=pin)
        add_sphere(f"{pname}_Dot", radius=0.058, u_segs=12, v_segs=10, location=(0, -0.12, 0.28), mat=ivory_mat, parent=pin)
        ring = add_torus(f"{pname}_Pulse", major_r=0.21, minor_r=0.020, location=(ppos[0], ppos[1], ppos[2] + 0.02), mat=rmat, visible_shadow=False)
        pins.append((pin, ring, rmat, Vector(ppos), i * math.pi))

    def animate(theta):
        u = theta / (2.0 * math.pi)
        # 1. Flowing river water caustics (exact 2 seamless cycles downstream!)
        water_map.inputs["Location"].default_value = (0.0, -u * 2.0, 0.0)
        water_bsdf.inputs["Emission Strength"].default_value = 1.25 + 0.55 * (0.5 + 0.5 * math.sin(2.0 * theta))

        # 2. Localized desert-only sandstorms swirl & breathe gently over sandy patches
        for sp_obj, base_loc, ph in sandstorms:
            sp_obj.rotation_euler = Euler((0.0, -2.0 * theta + ph, 0.0), "XYZ")
            drift_x = 0.055 * math.sin(theta + ph)
            drift_z = 0.045 * math.cos(2.0 * theta + ph)
            sc = 0.90 + 0.22 * (0.5 + 0.5 * math.sin(theta + ph))
            sp_obj.location = Vector((base_loc.x + drift_x, base_loc.y, base_loc.z + drift_z))
            sp_obj.scale = (sc, sc, sc)
        dust_op_a.inputs[1].default_value = 0.58 + 0.26 * (0.5 + 0.5 * math.sin(theta))
        dust_op_b.inputs[1].default_value = 0.54 + 0.26 * (0.5 + 0.5 * math.cos(theta))

        # 3. Greenery visibly swaying in gusting wind (staggered phase wave across all 26 trees/bushes!)
        for piv, base_rot, ph, _ in foliage:
            sway_y = math.radians(13.0) * math.sin(theta + ph) + math.radians(5.0) * math.sin(2.0 * theta + ph * 1.3)
            sway_x = math.radians(7.0) * math.cos(theta + ph * 0.7)
            piv.rotation_euler = Euler((base_rot[0] + sway_x, base_rot[1] + sway_y, base_rot[2]), "XYZ")

        # Compass needle wobble & map pin bob/pulse ring
        needle_pivot.rotation_euler = Euler((0.0, math.radians(22) * math.sin(theta), 0.0), "XYZ")
        for pin, ring, rmat, base_pos, ph in pins:
            pin.location = Vector((base_pos.x, base_pos.y, base_pos.z + 0.065 * math.sin(theta + ph)))
            rt = ((theta + ph) / (2.0 * math.pi)) % 1.0
            sc = 0.65 + 1.05 * rt
            ring.scale = (sc, sc, 1.0)
            set_emission_strength(rmat, 3.6 * (1.0 - rt))

    animate(0.15)
    return animate, bloom_ok


def build_learning_zone(res_x, res_y, samples, use_bloom=True):
    """Gilded leather books, mortarboard, wax-sealed scroll, DNA helix, electric pulsing neurons & high-speed spinning atom."""
    clear_scene()
    bloom_ok = configure_scene(
        res_x, res_y, samples=samples, use_bloom=use_bloom,
        world_color=(0.032, 0.044, 0.088), world_strength=0.22,
        exposure=-0.04, bloom_strength=0.46, bloom_threshold=0.74,
    )
    setup_camera(target=(0.0, -0.05, 1.36), distance=8.95, azim_deg=21.0, elev_deg=16.0, lens=54.0)
    setup_three_point_rim_lights(
        key_color=(1.0, 0.94, 0.86),
        rim_left_color=(0.14, 0.92, 1.0),
        rim_right_color=(1.0, 0.72, 0.28),
        fill_color=(0.38, 0.62, 1.0),
        key_energy=210.0,
        rim_energy=340.0,
        fill_energy=80.0,
        top_energy=150.0,
    )
    add_point_light("LZ_AtomGlow", (0.0, -0.85, 1.92), (0.28, 0.92, 1.0), 120.0, radius=0.45, use_shadow=False)

    pages_tex = gen_book_pages("LZ_Pages", w=256, h=128, seed=151)
    scroll_tex = gen_parchment_scroll("LZ_ScrollTex", size=256, seed=157)
    cap_tex = gen_mortarboard_fabric("LZ_CapTex", size=256, seed=163)
    spark_img = gen_energy_glow_sprite("LZ_SparkImg", size=128, color=(0.32, 0.95, 1.0))

    pages_mat = make_textured_pbr_mat(
        "LZ_PagesMat", albedo_img=pages_tex["albedo"], rough_img=pages_tex["rough"],
        bump_img=pages_tex["bump"], bump_strength=0.45, uv_scale=(1.4, 1.0),
    )
    scroll_mat = make_textured_pbr_mat(
        "LZ_ScrollMat", albedo_img=scroll_tex["albedo"], rough_img=scroll_tex["rough"],
        bump_img=scroll_tex["bump"], bump_strength=0.35,
    )
    cap_mat = make_textured_pbr_mat(
        "LZ_CapMat", albedo_img=cap_tex["albedo"], rough_img=cap_tex["rough"],
        bump_img=cap_tex["bump"], bump_strength=0.45,
    )
    gold_mat = make_pbr_mat("LZ_Gold", (0.96, 0.74, 0.24), metallic=0.92, roughness=0.18, coat=0.6)
    crimson_mat = make_pbr_mat("LZ_Crimson", (0.86, 0.14, 0.18), roughness=0.32, coat=0.35)
    cyan_glow = make_pbr_mat("LZ_CyanGlow", (0.08, 0.90, 1.0), emission_color=(0.08, 0.88, 1.0), emission_strength=3.0)
    blue_glow = make_pbr_mat("LZ_BlueGlow", (0.18, 0.56, 1.0), emission_color=(0.16, 0.52, 1.0), emission_strength=2.6)
    holo_body = make_pbr_mat("LZ_HoloBody", (0.08, 0.18, 0.36), metallic=0.72, roughness=0.22, coat=0.88)
    spark_mat = make_alpha_glow_mat("LZ_SparkMat", spark_img, emission_strength=4.5, opacity=0.95)

    # Holographic glowing cyan M outline unifying the stacked books & center V
    build_m_solid("LZ_BackboneM", depth=0.32, y_offset=0.14, scale_x=0.96, scale_z=0.96, bevel=0.04, segments=2, mat=holo_body)
    build_m_contour_tube("LZ_HoloRailF", y_pos=-0.36, radius=0.028, outset=0.02, mat=cyan_glow)
    build_m_contour_tube("LZ_HoloRailB", y_pos=0.32, radius=0.026, outset=0.025, mat=blue_glow)

    # Pre-generate 5 rich pebbled leather bookbinding textures with gold-foil borders
    leather_colors = [
        (0.64, 0.18, 0.22),  # rich burgundy
        (0.18, 0.34, 0.72),  # royal navy
        (0.18, 0.56, 0.38),  # emerald
        (0.58, 0.24, 0.68),  # regal plum
        (0.74, 0.44, 0.18),  # warm cognac
    ]
    leather_mats = []
    for li, lcol in enumerate(leather_colors):
        lt = gen_book_leather(f"LZ_Leather_{li}", base_rgb=lcol, size=256, seed=149 + li * 11)
        leather_mats.append(make_textured_pbr_mat(
            f"LZ_LeatherMat_{li}", albedo_img=lt["albedo"], rough_img=lt["rough"],
            bump_img=lt["bump"], bump_strength=0.62, metal_img=lt["metal"], coat=0.28,
        ))

    def _add_book(name, loc, size, rot, l_idx):
        bk = add_empty(name, location=loc, rotation=rot)
        c_mat = leather_mats[l_idx % len(leather_mats)]
        w, d, h = size
        add_beveled_box(f"{name}_Pages", size=(w - 0.06, d - 0.05, h - 0.04), location=(0.02, 0.0, 0.0), bevel=0.008, mat=pages_mat, parent=bk)
        add_beveled_box(f"{name}_Top", size=(w, d, 0.036), location=(0, 0, h * 0.5 - 0.018), bevel=0.008, mat=c_mat, parent=bk)
        add_beveled_box(f"{name}_Bot", size=(w, d, 0.036), location=(0, 0, -h * 0.5 + 0.018), bevel=0.008, mat=c_mat, parent=bk)
        add_beveled_box(f"{name}_Spine", size=(w, 0.068, h), location=(0, -d * 0.5 + 0.026, 0), bevel=0.018, mat=c_mat, parent=bk)
        for bx in (-w * 0.28, w * 0.28):
            add_beveled_box(f"{name}_Band_{int(bx*100)}", size=(0.034, 0.076, h + 0.008), location=(bx, -d * 0.5 + 0.026, 0), bevel=0.005, mat=gold_mat, parent=bk)

    # Stacked gilded hardcover books forming left & right M pillars + angled V spines
    for side_idx, sx in enumerate((-1.18, 1.18)):
        z = 0.06
        for bi in range(8):
            bh = 0.28 if bi % 2 == 0 else 0.24
            bw = 0.80 - 0.04 * (bi % 3)
            bd = 0.86 - 0.05 * ((bi + side_idx) % 2)
            ox = 0.04 * math.sin(bi * 1.6 + side_idx * 2.1)
            rz = math.radians(6.5 * math.sin(bi * 1.3 + side_idx * 1.9))
            _add_book(f"LZ_Book_{side_idx}_{bi}", (sx + ox, -0.04, z + bh * 0.5), (bw, bd, bh), (0, 0, rz), bi + side_idx * 2)
            z += bh + 0.014

    # Diagonal gilded book bridges creating crisp M center V
    _add_book("LZ_DiagBookL", (-0.44, -0.08, 1.56), (1.36, 0.54, 0.28), (math.radians(8), math.radians(52), 0), 3)
    _add_book("LZ_DiagBookR", (0.44, -0.08, 1.56), (1.36, 0.54, 0.28), (math.radians(-8), math.radians(-52), 0), 0)

    # Rolled cream parchment scroll with crimson ribbon & wax seal nestled in center V
    scroll_pivot = add_empty("LZ_ScrollPivot", location=(0.0, -0.44, 0.94), rotation=(math.radians(10), math.radians(32), 0))
    add_cylinder("LZ_ScrollBody", radius=0.11, depth=0.76, segs=20, rotation=(0, math.radians(90), 0), mat=scroll_mat, bevel=0.018, parent=scroll_pivot)
    add_torus("LZ_ScrollRibbon", major_r=0.114, minor_r=0.024, rotation=(0, math.radians(90), 0), mat=crimson_mat, parent=scroll_pivot)
    add_cylinder("LZ_WaxSeal", radius=0.058, depth=0.024, segs=14, location=(0.0, -0.118, 0.0), rotation=(math.radians(90), 0, 0), mat=crimson_mat, parent=scroll_pivot)

    # Tilted woven mortarboard graduation cap perched prominently top-right
    cap_pivot = add_empty("LZ_CapPivot", location=(1.16, -0.04, 2.50), rotation=(math.radians(10), math.radians(-14), math.radians(22)))
    add_cylinder("LZ_CapSkull", radius=0.31, depth=0.22, segs=24, location=(0, 0, -0.06), mat=cap_mat, parent=cap_pivot)
    add_beveled_box("LZ_CapBoard", size=(0.92, 0.92, 0.058), location=(0, 0, 0.085), rotation=(0, 0, math.radians(45)), bevel=0.014, mat=cap_mat, parent=cap_pivot)
    add_sphere("LZ_CapBtn", radius=0.044, location=(0, 0, 0.135), mat=gold_mat, parent=cap_pivot)
    tassel_pivot = add_empty("LZ_TasselPivot", location=(0.0, 0.0, 0.135), parent=cap_pivot)
    add_tube_along_points("LZ_TasselCord", [(0, 0, 0), (0.34, -0.34, 0.0), (0.48, -0.44, -0.06), (0.50, -0.46, -0.34)], radius=0.016, sides=8, mat=gold_mat, parent=tassel_pivot)
    add_cone("LZ_TasselDrop", r1=0.058, r2=0.022, depth=0.18, segs=14, location=(0.50, -0.46, -0.42), mat=gold_mat, parent=tassel_pivot)

    # Glowing translucent cyan DNA double-helix flanking the RIGHT side (matching reference!)
    dna_pivot = add_empty("LZ_DNAPivot", location=(1.58, -0.28, 1.18))
    dna_pts_a, dna_pts_b = [], []
    dna_rungs = []
    dna_h = 1.48
    steps = 16
    for k in range(steps + 1):
        t = k / steps
        ang = t * 2.0 * math.pi * 1.5
        zz = -dna_h * 0.5 + t * dna_h
        r = 0.19
        pa = (r * math.cos(ang), r * math.sin(ang), zz)
        pb = (-r * math.cos(ang), -r * math.sin(ang), zz)
        dna_pts_a.append(pa)
        dna_pts_b.append(pb)
        if 0 < k < steps and k % 2 == 1:
            rm = make_pbr_mat(f"LZ_RungMat_{k}", (0.28, 0.94, 1.0), emission_color=(0.24, 0.92, 1.0), emission_strength=2.2)
            add_tube_along_points(f"LZ_DNARung_{k}", [pa, pb], radius=0.018, sides=8, mat=rm, parent=dna_pivot, visible_shadow=False)
            dna_rungs.append((rm, t))
    add_tube_along_points("LZ_DNAStrandA", dna_pts_a, radius=0.028, sides=10, mat=cyan_glow, parent=dna_pivot, visible_shadow=False)
    add_tube_along_points("LZ_DNAStrandB", dna_pts_b, radius=0.028, sides=10, mat=blue_glow, parent=dna_pivot, visible_shadow=False)

    # Branching glowing neural/circuit network radiating outward from left/bottom/right with electric impulses!
    neuron_paths = [
        [(-1.55, -0.24, 1.58), (-1.78, -0.28, 1.82), (-1.94, -0.28, 2.06)],
        [(-1.55, -0.24, 1.32), (-1.82, -0.28, 1.36), (-1.98, -0.28, 1.18)],
        [(-1.55, -0.24, 0.88), (-1.76, -0.28, 0.72), (-1.92, -0.28, 0.56)],
        [(-1.26, -0.34, 0.08), (-1.42, -0.38, -0.10), (-1.56, -0.38, -0.18)],
        [(-0.82, -0.32, 1.88), (-0.98, -0.38, 2.18), (-1.12, -0.38, 2.48)],
        [(1.55, -0.24, 1.62), (1.76, -0.28, 1.86), (1.92, -0.28, 2.04)],
        [(1.55, -0.24, 0.84), (1.78, -0.28, 0.70), (1.94, -0.28, 0.54)],
        [(-0.62, -0.38, 0.44), (-0.34, -0.44, 0.28), (0.00, -0.44, 0.22)],
        [(0.62, -0.38, 0.44), (0.34, -0.44, 0.28), (0.00, -0.44, 0.22)],
        [(-1.55, -0.24, 2.12), (-1.72, -0.28, 2.34), (-1.82, -0.28, 2.52)],
    ]
    axon_mat = make_pbr_mat("LZ_Axon", (0.14, 0.74, 1.0), emission_color=(0.14, 0.74, 1.0), emission_strength=1.8)
    sparks = []
    synapses = []
    for ni, pts in enumerate(neuron_paths):
        add_tube_along_points(f"LZ_Axon_{ni}", pts, radius=0.020, sides=6, mat=axon_mat, visible_shadow=False)
        end_p = pts[-1]
        syn_m = make_pbr_mat(f"LZ_SynMat_{ni}", (0.45, 0.96, 1.0), emission_color=(0.45, 0.96, 1.0), emission_strength=1.8)
        syn_o = add_sphere(f"LZ_SynNode_{ni}", radius=0.044, u_segs=10, v_segs=8, location=end_p, mat=syn_m, visible_shadow=False)
        synapses.append((syn_o, syn_m, ni))
        # High-energy electric impulse spark racing rapidly along each axon path (2x/3x integer harmonics!)
        sp_m = make_pbr_mat(f"LZ_ImpulseMat_{ni}", (0.88, 1.0, 1.0), emission_color=(0.75, 0.98, 1.0), emission_strength=7.5)
        sp_o = add_sphere(f"LZ_Impulse_{ni}", radius=0.042, u_segs=10, v_segs=8, location=pts[0], mat=sp_m, visible_shadow=False)
        harm = 2 if ni % 2 == 0 else 3
        sparks.append((sp_o, pts, harm, (ni * 0.27) % 1.0, syn_o, syn_m))

    # Bright cyan glowing orbital atom floating prominently above the center V cradle (HIGH-SPEED SPIN!)
    atom_center = add_empty("LZ_AtomCenter", location=(0.0, -0.44, 2.04))
    nuc_mat = make_pbr_mat("LZ_NucleusMat", (1.0, 0.96, 0.84), emission_color=(0.56, 0.96, 1.0), emission_strength=5.2)
    add_sphere("LZ_Nucleus", radius=0.11, u_segs=18, v_segs=14, mat=nuc_mat, parent=atom_center, visible_shadow=False)
    add_textured_disc("LZ_NucFlare", radius=0.38, segs=24, location=(0, -0.05, 0), mat=spark_mat, parent=atom_center, visible_shadow=False)
    orbit_specs = [
        ((math.radians(66), math.radians(16), 0.0), 0.66, 3, (0.14, 0.95, 1.0)),
        ((math.radians(66), math.radians(-46), math.radians(22)), 0.72, -4, (0.34, 0.72, 1.0)),
        ((math.radians(18), math.radians(12), math.radians(-20)), 0.58, 3, (1.0, 0.86, 0.34)),
    ]
    orbits = []
    for oi, (rot, rad, speed_harm, col) in enumerate(orbit_specs):
        op = add_empty(f"LZ_Orbit_{oi}", rotation=rot, parent=atom_center)
        rm = make_pbr_mat(f"LZ_OrbitRing_{oi}", col, emission_color=col, emission_strength=3.4)
        em = make_pbr_mat(f"LZ_Electron_{oi}", (1.0, 1.0, 1.0), emission_color=col, emission_strength=6.8)
        add_torus(f"LZ_Ring_{oi}", major_r=rad, minor_r=0.020, major_segs=48, minor_segs=10, mat=rm, parent=op, visible_shadow=False)
        el = add_sphere(f"LZ_El_{oi}", radius=0.068, u_segs=14, v_segs=10, location=(rad, 0, 0), mat=em, parent=op, visible_shadow=False)
        # Trailing second ghost bead to accentuate high-speed motion blur feel
        trail = add_sphere(f"LZ_ElTrail_{oi}", radius=0.044, u_segs=10, v_segs=8, location=(rad, 0, 0), mat=rm, parent=op, visible_shadow=False)
        orbits.append((op, el, trail, rad, rot, speed_harm, oi))

    def animate(theta):
        # 1. Atom spinning at HIGH SPEED (exact 3x and -4x integer revolutions over 24 frames!)
        for op, el, trail, rad, base_rot, speed_harm, idx in orbits:
            ang = speed_harm * theta + idx * 1.15
            el.location = Vector((rad * math.cos(ang), rad * math.sin(ang), 0.0))
            trail_ang = ang - math.copysign(0.32, speed_harm)
            trail.location = Vector((rad * math.cos(trail_ang), rad * math.sin(trail_ang), 0.0))
            op.rotation_euler = Euler((base_rot[0] + 0.08 * math.sin(2.0 * theta + idx), base_rot[1], base_rot[2] + (1 if speed_harm > 0 else -1) * theta), "XYZ")
        set_emission_strength(nuc_mat, 4.4 + 2.2 * (0.5 + 0.5 * math.sin(3.0 * theta)))

        # 2. Neurons pulsing like electricity: sparks race along paths & flare synapse nodes sharply!
        for sp_o, pts, harm, phase_off, syn_o, syn_m in sparks:
            t_run = ((harm * theta) / (2.0 * math.pi) + phase_off) % 1.0
            if t_run < 0.5:
                p = Vector(pts[0]).lerp(Vector(pts[1]), t_run * 2.0)
            else:
                p = Vector(pts[1]).lerp(Vector(pts[2]), (t_run - 0.5) * 2.0)
            sp_o.location = p
            # Synapse node flares electric white-cyan right when spark arrives (t_run near 1.0 or 0.0)
            dist_end = min(abs(t_run - 0.96), abs(t_run + 0.04))
            flare = math.exp(-((dist_end / 0.14) ** 2))
            sc = 0.85 + 0.95 * flare
            syn_o.scale = (sc, sc, sc)
            col = (0.32 + 0.68 * flare, 0.90 + 0.10 * flare, 1.0)
            set_emission_strength(syn_m, 1.2 + 6.5 * flare, color=col)

        # DNA rotates & sends electric wave pulsing upward (2x integer harmonic)
        dna_pivot.rotation_euler = Euler((0, 0, theta), "XYZ")
        for rm, rt in dna_rungs:
            wv = 0.5 + 0.5 * math.sin(2.0 * theta - rt * 2.0 * math.pi)
            set_emission_strength(rm, 1.0 + 4.8 * (wv ** 2))

        # Mortarboard tassel sway & scroll subtle float
        cap_pivot.location.z = 2.50 + 0.045 * math.sin(theta)
        tassel_pivot.rotation_euler = Euler((0, math.radians(10) * math.sin(theta), 0), "XYZ")
        scroll_pivot.location.z = 0.94 + 0.032 * math.cos(theta)

    animate(0.0)
    return animate, bloom_ok


def build_media(res_x, res_y, samples, use_bloom=True):
    """Studio hardware M (zero humans): brushed-steel 5-hole film reel, colorful film strip, subwoofer, headphones, EQ bars & PLAY badges."""
    clear_scene()
    bloom_ok = configure_scene(
        res_x, res_y, samples=samples, use_bloom=use_bloom,
        world_color=(0.036, 0.030, 0.068), world_strength=0.22,
        exposure=-0.04, bloom_strength=0.46, bloom_threshold=0.72,
    )
    setup_camera(target=(0.0, -0.05, 1.38), distance=8.95, azim_deg=21.0, elev_deg=16.0, lens=54.0)
    setup_three_point_rim_lights(
        key_color=(1.0, 0.94, 0.92),
        rim_left_color=(0.08, 0.88, 1.0),
        rim_right_color=(1.0, 0.18, 0.44),
        fill_color=(0.56, 0.30, 1.0),
        key_energy=205.0,
        rim_energy=360.0,
        fill_energy=82.0,
        top_energy=155.0,
    )
    add_point_light("MD_SubGlow", (1.18, -0.95, 1.15), (1.0, 0.28, 0.22), 95.0, radius=0.45, use_shadow=False)
    add_point_light("MD_EqGlow", (-1.18, -0.95, 0.95), (0.14, 0.82, 1.0), 85.0, radius=0.45, use_shadow=False)

    gun_tex = gen_brushed_metal("MD_GunmetalTex", base_rgb=(0.13, 0.14, 0.20), radial=False, seed=173)
    steel_rad_tex = gen_brushed_metal("MD_SteelRadial", base_rgb=(0.82, 0.86, 0.94), radial=True, seed=177)
    sub_tex = gen_subwoofer_cone("MD_SubConeTex", size=256)
    strip_tex = gen_film_strip_frames("MD_FilmStripTex", w=512, h=128)
    eq_tex = gen_eq_gradient("MD_EqGradTex", w=64, h=256)

    gun_mat = make_textured_pbr_mat(
        "MD_GunmetalMat", albedo_img=gun_tex["albedo"], rough_img=gun_tex["rough"],
        bump_img=gun_tex["bump"], bump_strength=0.42, metallic=0.88, coat=0.72, uv_scale=(1.2, 1.2),
    )
    steel_mat = make_textured_pbr_mat(
        "MD_SteelMat", albedo_img=steel_rad_tex["albedo"], rough_img=steel_rad_tex["rough"],
        bump_img=steel_rad_tex["bump"], bump_strength=0.36, metallic=0.96, coat=0.50,
    )
    rubber_mat = make_pbr_mat("MD_Rubber", (0.055, 0.055, 0.075), roughness=0.56)
    sub_mat, _, sub_bsdf = make_textured_pbr_mat(
        "MD_SubConeMat", albedo_img=sub_tex["albedo"], rough_img=sub_tex["rough"],
        bump_img=sub_tex["bump"], bump_strength=0.65, emit_img=sub_tex["emissive"],
        emission_strength=2.6, metallic=0.35, coat=0.65, return_controls=True,
    )
    strip_mat, strip_map, strip_bsdf = make_textured_pbr_mat(
        "MD_FilmStripMat", albedo_img=strip_tex["albedo"], emit_img=strip_tex["emissive"],
        emission_strength=2.2, roughness=0.14, coat=1.0, extension="REPEAT", return_controls=True,
    )
    eq_mat_base, _, eq_bsdf = make_textured_pbr_mat(
        "MD_EqGradMat", albedo_img=eq_tex["albedo"], emit_img=eq_tex["emissive"],
        emission_strength=2.8, roughness=0.18, coat=0.8, return_controls=True,
    )
    coral_glow = make_pbr_mat("MD_CoralGlow", (1.0, 0.16, 0.36), emission_color=(1.0, 0.14, 0.32), emission_strength=3.0)
    cyan_glow = make_pbr_mat("MD_CyanGlow", (0.06, 0.90, 1.0), emission_color=(0.06, 0.88, 1.0), emission_strength=2.8)
    violet_glow = make_pbr_mat("MD_VioletGlow", (0.76, 0.18, 1.0), emission_color=(0.72, 0.16, 1.0), emission_strength=2.8)

    # Brushed gunmetal beveled M hardware chassis + 16-segment chasing multi-color trim rails
    build_m_solid("MD_ChassisM", depth=0.92, bevel=0.052, segments=3, mat=gun_mat, uv_scale=0.58)
    build_m_contour_tube("MD_NeonTrimB", y_pos=0.48, radius=0.030, outset=0.015, mat=cyan_glow)
    trim_mats = []
    def _mk_trim(seg_i):
        m = make_pbr_mat(f"MD_Trim_{seg_i:02d}", (1.0, 0.22, 0.48), emission_color=(1.0, 0.20, 0.46), emission_strength=2.2)
        trim_mats.append(m)
        return m
    build_m_contour_segments("MD_TrimF", y_pos=-0.49, radius=0.034, outset=0.015, num_segs=16, mat_factory=_mk_trim)

    # Brushed-steel 5-hole cinema film reel mounted on upper-left shoulder (spins 1x seamlessly)
    reel_pivot = add_empty("MD_ReelPivot", location=(-1.16, -0.46, 2.26))
    add_torus("MD_ReelRim", major_r=0.54, minor_r=0.060, major_segs=40, minor_segs=14, rotation=(math.radians(90), 0, 0), mat=steel_mat, parent=reel_pivot)
    add_cylinder("MD_ReelHub", radius=0.17, depth=0.16, segs=24, rotation=(math.radians(90), 0, 0), mat=steel_mat, bevel=0.02, parent=reel_pivot)
    add_cylinder("MD_ReelCenter", radius=0.070, depth=0.20, segs=16, rotation=(math.radians(90), 0, 0), mat=coral_glow, parent=reel_pivot)
    for sp in range(5):
        ang = sp * (2.0 * math.pi / 5.0)
        add_beveled_box(f"MD_Spoke_{sp}", size=(0.11, 0.10, 0.42), location=(0.33 * math.sin(ang), 0.0, 0.33 * math.cos(ang)), rotation=(0, ang, 0), bevel=0.016, mat=steel_mat, parent=reel_pivot)
        add_sphere(f"MD_SpokeLED_{sp}", radius=0.038, location=(0.24 * math.sin(ang + 0.628), -0.055, 0.24 * math.cos(ang + 0.628)), mat=cyan_glow, parent=reel_pivot, visible_shadow=False)

    # Glossy perforated dark film strip sweeping over left reel -> top center -> right valley (clearing subwoofer!)
    strip_pts = [
        (-1.12, -0.55, 2.74), (-0.76, -0.58, 2.66), (-0.38, -0.59, 2.34),
        (-0.08, -0.59, 1.92), (0.30, -0.58, 1.72), (0.72, -0.56, 1.78),
        (1.04, -0.55, 1.96),
    ]
    add_curved_ribbon("MD_FilmStrip", strip_pts, width=0.26, mat=strip_mat, normal_hint=(0, -1, 0), u_tile=1.35, visible_shadow=False)

    # Sculpted studio speaker subwoofer with glowing concentric coral/orange cone on right leg
    sp_center = (1.18, -0.50, 1.18)
    add_torus("MD_SubBezel", major_r=0.40, minor_r=0.048, location=sp_center, rotation=(math.radians(90), 0, 0), mat=steel_mat)
    add_torus("MD_SubSurround", major_r=0.33, minor_r=0.042, location=(sp_center[0], sp_center[1] - 0.01, sp_center[2]), rotation=(math.radians(90), 0, 0), mat=rubber_mat)
    add_torus("MD_SubGlow", major_r=0.42, minor_r=0.018, location=(sp_center[0], sp_center[1] - 0.04, sp_center[2]), rotation=(math.radians(90), 0, 0), mat=coral_glow, visible_shadow=False)
    cone_pivot = add_empty("MD_ConePivot", location=(sp_center[0], sp_center[1] + 0.01, sp_center[2]))
    add_textured_disc("MD_SubConeDisc", radius=0.33, segs=36, location=(0, -0.025, 0), mat=sub_mat, parent=cone_pivot)
    add_sphere("MD_DustCap", radius=0.105, u_segs=18, v_segs=12, location=(0, -0.045, 0), scale=(1.0, 0.48, 1.0), mat=rubber_mat, parent=cone_pivot)

    # Glossy over-ear studio headphones mounted on top-right pillar
    hp_pivot = add_empty("MD_Headphones", location=(1.18, -0.08, 2.34), rotation=(math.radians(-6), math.radians(10), math.radians(-16)))
    band_pts = [(0.45 * math.cos(math.radians(-10) + math.radians(200) * k / 16.0), 0.0, 0.22 + 0.40 * math.sin(math.radians(-10) + math.radians(200) * k / 16.0)) for k in range(17)]
    add_tube_along_points("MD_HPBand", band_pts, radius=0.056, sides=12, mat=rubber_mat, parent=hp_pivot)
    add_tube_along_points("MD_HPBandTrim", [(p[0], p[1] - 0.02, p[2] + 0.02) for p in band_pts], radius=0.022, sides=8, mat=steel_mat, parent=hp_pivot)
    hp_ring_l = make_pbr_mat("MD_HPRingL", (0.08, 0.90, 1.0), emission_color=(0.08, 0.88, 1.0), emission_strength=3.0)
    hp_ring_r = make_pbr_mat("MD_HPRingR", (0.86, 0.20, 1.0), emission_color=(0.82, 0.16, 1.0), emission_strength=3.0)
    for side, sgn, hrm in (("L", -1.0, hp_ring_l), ("R", 1.0, hp_ring_r)):
        add_cylinder(f"MD_HPCup_{side}", radius=0.20, depth=0.16, segs=24, location=(sgn * 0.45, 0.0, 0.12), rotation=(0, math.radians(90), 0), bevel=0.04, mat=gun_mat, parent=hp_pivot)
        add_torus(f"MD_HPRing_{side}", major_r=0.155, minor_r=0.020, location=(sgn * 0.535, 0.0, 0.12), rotation=(0, math.radians(90), 0), mat=hrm, parent=hp_pivot, visible_shadow=False)

    # Dense vertical multi-color equalizer bars (18 bars sweeping across left leg & center V!)
    eq_bars = []
    for i in range(18):
        if i < 6:
            ex = -1.44 + i * 0.104
            base_z = 0.56
            max_h = 0.88
        else:
            t = (i - 6) / 11.0
            ex = -0.68 + t * 1.36
            base_z = 0.94 - 0.18 * math.sin(t * math.pi)
            max_h = 0.72 + 0.26 * math.cos((t - 0.5) * math.pi)
        em_m, _, em_bsdf = make_textured_pbr_mat(
            f"MD_EQMat_{i:02d}", albedo_img=eq_tex["albedo"], emit_img=eq_tex["emissive"],
            emission_strength=3.0, roughness=0.18, coat=0.7, return_controls=True,
        )
        bar = add_beveled_box(f"MD_EQBar_{i:02d}", size=(0.056, 0.068, 1.0), location=(ex, -0.52, base_z + max_h * 0.5), bevel=0.010, mat=em_m, uv_scale=1.0, visible_shadow=False)
        eq_bars.append((bar, em_bsdf, base_z, max_h, i))

    # Crisp RIGHT-POINTING PLAY triangle badges (▶) on center V + both lower bases!
    play_badges = []
    play_specs = [
        ("Center", (0.0, -0.56, 1.18), 0.34, 0.19),
        ("BaseL", (-1.18, -0.53, 0.34), 0.16, 0.095),
        ("BaseR", (1.18, -0.53, 0.34), 0.16, 0.095),
    ]
    for pname, ploc, ring_r, tri_r in play_specs:
        pm = make_pbr_mat(f"MD_PlayMat_{pname}", (1.0, 0.18, 0.42), emission_color=(1.0, 0.16, 0.38), emission_strength=3.2)
        pp = add_empty(f"MD_PlayPivot_{pname}", location=ploc)
        add_torus(f"MD_PlayRing_{pname}", major_r=ring_r, minor_r=ring_r * 0.11, rotation=(math.radians(90), 0, 0), mat=pm, parent=pp, visible_shadow=False)
        add_cylinder(f"MD_PlayBack_{pname}", radius=ring_r * 0.88, depth=0.06, segs=24, location=(0, 0.03, 0), rotation=(math.radians(90), 0, 0), mat=rubber_mat, parent=pp)
        add_play_triangle(f"MD_PlayTri_{pname}", radius=tri_r, depth=0.08, location=(0.015 * (tri_r / 0.19), -0.04, 0), mat=pm, parent=pp, visible_shadow=False)
        play_badges.append((pp, pm))

    def animate(theta):
        u = theta / (2.0 * math.pi)
        # 1. Brushed-steel film reel spins smoothly (exact 1x full 2*pi rotation)
        reel_pivot.rotation_euler = Euler((0.0, -theta, 0.0), "XYZ")

        # 2. Film-strip colorful frames chase smoothly along the ribbon (exact 1x periodic wrap)
        strip_map.inputs["Location"].default_value = (-u * 1.0, 0.0, 0.0)
        strip_bsdf.inputs["Emission Strength"].default_value = 2.0 + 1.0 * (0.5 + 0.5 * math.sin(2.0 * theta))

        # 3. Energetic multi-band equalizer wave (2x & 3x rhythmic harmonics!)
        for bar, em_bsdf, base_z, max_h, idx in eq_bars:
            w = 0.5 + 0.5 * math.sin(2.0 * theta + idx * 0.72)
            w2 = 0.5 + 0.5 * math.cos(3.0 * theta - idx * 0.55)
            h_frac = 0.24 + 0.76 * (0.65 * w + 0.35 * w2)
            h_now = max_h * h_frac
            bar.scale.z = h_now
            bar.location.z = base_z + h_now * 0.5
            em_bsdf.inputs["Emission Strength"].default_value = 1.6 + 2.6 * h_frac

        # 4. Multi-color chasing neon trim & headphone LED rings (magenta -> cyan -> coral -> amber)
        palette = [
            (1.0, 0.14, 0.56),
            (0.06, 0.90, 1.0),
            (1.0, 0.34, 0.20),
            (1.0, 0.76, 0.12),
        ]
        head = (2.0 * u) * 16.0
        for i, m in enumerate(trim_mats):
            d = min((i - head) % 16.0, (head - i) % 16.0)
            p = math.exp(-(d * d) / 3.8)
            col = palette[(i + int(head)) % len(palette)]
            set_emission_strength(m, 0.45 + 3.8 * p, color=col)
        c_idx = int((2.0 * u) * 4.0) % 4
        set_emission_strength(hp_ring_l, 2.2 + 2.2 * (0.5 + 0.5 * math.sin(2.0 * theta)), color=palette[c_idx])
        set_emission_strength(hp_ring_r, 2.2 + 2.2 * (0.5 + 0.5 * math.cos(2.0 * theta)), color=palette[(c_idx + 1) % 4])

        # 5. Subwoofer cone thumps inward/outward with the beat (2x bass pulse!)
        beat = (0.5 * (1.0 - math.cos(2.0 * theta))) ** 1.4
        cone_pivot.location.y = sp_center[1] + 0.01 - 0.085 * beat
        sub_bsdf.inputs["Emission Strength"].default_value = 2.0 + 2.8 * beat
        set_emission_strength(coral_glow, 2.2 + 2.4 * beat)

        # 6. Play badges brighten/pulse in sequence
        for bi, (pp, pm) in enumerate(play_badges):
            bp = 0.5 + 0.5 * math.sin(2.0 * theta + bi * 1.4)
            ps = 1.0 + 0.08 * bp
            pp.scale = (ps, ps, ps)
            set_emission_strength(pm, 2.0 + 2.6 * bp)

    animate(0.0)
    return animate, bloom_ok
