"""Blender 5.3 v2 builders for Hub M-emblems: multiverse, shops, games."""

import math
import bpy
import bmesh
from mathutils import Vector, Euler
from common import (
    clear_scene,
    configure_scene,
    setup_camera,
    setup_three_point_rim_lights,
    add_area_light,
    add_point_light,
    make_pbr_mat,
    make_textured_pbr_mat,
    make_alpha_glow_mat,
    add_empty,
    add_textured_quad,
    add_textured_disc,
    add_energy_ring_ribbon,
    add_beveled_box,
    add_cylinder,
    add_cone,
    add_sphere,
    add_octahedron,
    add_torus,
    add_tube_along_points,
    build_m_solid,
    build_m_contour_tube,
    build_m_contour_segments,
    set_emission_strength,
    _finalize_mesh,
)
from textures import (
    render_sign_texture,
    gen_galaxy_vortex,
    gen_halo_streak_band,
    gen_planet_banded,
    gen_planet_ring_band,
    gen_skyscraper_facade,
    gen_nebula_backdrop,
    gen_brick_lux,
    gen_limestone_trim,
    gen_cobblestone,
    gen_awning_stripes,
    gen_upper_window,
    gen_shop_interior_backdrop,
    gen_lamp_halo,
    gen_arcade_cabinet_tex,
    gen_coin_door_tex,
    _gm_gen_pro_side_art,
    _gm_gen_v_strut_art,
    _gm_gen_deck_plate_tex,
    _gm_gen_crt_game_frames,
)


def build_multiverse(res_x, res_y, samples, use_bloom=True):
    """Textured glassy-violet/cyan/gold M housing a swirling galaxy, skyline spires, 3 orbiting planets & glowing energy halos."""
    clear_scene()
    bloom_ok = configure_scene(
        res_x, res_y, samples=samples, use_bloom=use_bloom,
        world_color=(0.035, 0.032, 0.088), world_strength=0.22,
        exposure=-0.04, bloom_strength=0.46, bloom_threshold=0.72,
    )
    setup_camera(target=(0.0, 0.0, 1.32), distance=9.15, azim_deg=21.0, elev_deg=16.0, lens=54.0)
    setup_three_point_rim_lights(
        key_color=(1.0, 0.90, 0.80),
        rim_left_color=(0.14, 0.86, 1.0),
        rim_right_color=(0.94, 0.24, 1.0),
        fill_color=(0.48, 0.38, 1.0),
        key_energy=210.0,
        rim_energy=360.0,
        fill_energy=82.0,
        top_energy=155.0,
    )
    add_point_light("MV_CoreGlow", (0.0, -0.85, 1.72), (1.0, 0.72, 0.42), 140.0, radius=0.45, use_shadow=False)
    add_point_light("MV_CyanBounce", (-1.8, -0.9, 1.2), (0.18, 0.86, 1.0), 85.0, radius=0.5, use_shadow=False)

    # Procedural textures
    neb_tex = gen_nebula_backdrop("MV_Nebula", size=256, seed=53)
    vortex_img = gen_galaxy_vortex(512, seed=11)
    halo_gold_img = gen_halo_streak_band("MV_HaloGold", 512, 64, col_a=(1.0, 0.76, 0.24), col_b=(1.0, 0.42, 0.86), seed=19)
    halo_cyan_img = gen_halo_streak_band("MV_HaloCyan", 512, 64, col_a=(0.16, 0.90, 1.0), col_b=(0.72, 0.26, 1.0), seed=29)
    sky_tex = gen_skyscraper_facade("MV_Skyscraper", size=256, seed=41)
    saturn_tex = gen_planet_banded("MV_GasGiant", [(0.86, 0.56, 0.28), (0.98, 0.84, 0.56), (0.58, 0.32, 0.68)], cratered=False, seed=23)
    saturn_ring_img = gen_planet_ring_band("MV_SaturnRing", 256, 64)
    moon_tex = gen_planet_banded("MV_Moon", [(0.56, 0.56, 0.68), (0.86, 0.84, 0.92), (1.0, 0.96, 0.88)], cratered=True, seed=37)
    coral_tex = gen_planet_banded("MV_CoralPlanet", [(0.34, 0.22, 0.76), (0.96, 0.44, 0.54), (0.28, 0.88, 1.0)], cratered=False, seed=47)

    # Glassy-cosmic M shell (deep dark violet nebula core + crisp glowing neon trims)
    frame_mat = make_textured_pbr_mat(
        "MV_GlassFrame",
        albedo_img=neb_tex["albedo"],
        emit_img=neb_tex["emissive"],
        emission_strength=0.68,
        metallic=0.78,
        roughness=0.14,
        coat=1.0,
        coat_roughness=0.04,
        uv_scale=(0.55, 0.55),
    )
    inner_mat = make_textured_pbr_mat(
        "MV_NebulaCore",
        albedo_img=neb_tex["albedo"],
        emit_img=neb_tex["emissive"],
        emission_strength=1.05,
        metallic=0.45,
        roughness=0.16,
        coat=1.0,
        uv_scale=(0.72, 0.72),
    )
    rim_cyan = make_pbr_mat("MV_RimCyan", (0.14, 0.90, 1.0), metallic=0.25, roughness=0.12, emission_color=(0.10, 0.88, 1.0), emission_strength=3.0)
    rim_violet = make_pbr_mat("MV_RimViolet", (0.80, 0.20, 1.0), metallic=0.25, roughness=0.12, emission_color=(0.76, 0.16, 1.0), emission_strength=2.9)
    rim_gold = make_pbr_mat("MV_RimGold", (1.0, 0.74, 0.24), metallic=0.90, roughness=0.14, coat=0.8, emission_color=(1.0, 0.66, 0.16), emission_strength=1.8)

    build_m_solid("MV_Frame", depth=0.88, bevel=0.070, segments=3, mat=frame_mat, uv_scale=0.36)
    build_m_solid("MV_Recess", depth=0.94, scale_x=0.90, scale_z=0.90, bevel=0.030, segments=2, mat=inner_mat, uv_scale=0.45)
    build_m_contour_tube("MV_NeonFront", y_pos=-0.49, radius=0.028, outset=-0.012, mat=rim_cyan)
    build_m_contour_tube("MV_NeonBack", y_pos=0.48, radius=0.028, outset=0.018, mat=rim_violet)
    build_m_contour_tube("MV_GoldEdge", y_pos=-0.46, radius=0.018, outset=0.042, mat=rim_gold)

    # Multi-layered swirling spiral galaxy vortex nestled prominently in the center V window
    gal_mat_a, _, gal_emit_a, _ = make_alpha_glow_mat("MV_VortexMatA", vortex_img, emission_strength=3.8, opacity=1.0, return_controls=True)
    gal_mat_b, _, gal_emit_b, _ = make_alpha_glow_mat("MV_VortexMatB", vortex_img, emission_strength=2.4, opacity=0.78, return_controls=True)

    galaxy_root = add_empty("MV_GalaxyRoot", location=(0.0, -0.58, 1.70), rotation=(math.radians(-16), math.radians(8), 0.0))
    gal_disc_a = add_textured_disc("MV_VortexA", radius=1.06, segs=48, location=(0, -0.02, 0), mat=gal_mat_a, parent=galaxy_root)
    gal_disc_b = add_textured_disc("MV_VortexB", radius=0.84, segs=40, location=(0, 0.04, 0), rotation=(0, 0.9, 0), mat=gal_mat_b, parent=galaxy_root)
    gal_core_mat = make_pbr_mat("MV_GalCore", (1.0, 0.96, 0.82), emission_color=(1.0, 0.84, 0.44), emission_strength=5.2)
    add_sphere("MV_GalCoreBulb", radius=0.11, u_segs=16, v_segs=12, location=(0, -0.03, 0), scale=(1.0, 0.42, 1.0), mat=gal_core_mat, parent=galaxy_root, visible_shadow=False)

    # Luminous translucent golden + violet-cyan halo energy rings wrapping the M & galaxy (NOT solid tori!)
    ring1_mat, ring1_map, ring1_emit, _ = make_alpha_glow_mat(
        "MV_HaloBand1", halo_gold_img, emission_strength=3.3, opacity=0.95, uv_scale=(1.0, 1.0), extension="REPEAT", return_controls=True
    )
    ring2_mat, ring2_map, ring2_emit, _ = make_alpha_glow_mat(
        "MV_HaloBand2", halo_cyan_img, emission_strength=3.2, opacity=0.92, uv_scale=(1.0, 1.0), extension="REPEAT", return_controls=True
    )
    ring3_mat, ring3_map, ring3_emit, _ = make_alpha_glow_mat(
        "MV_HaloBand3", halo_gold_img, emission_strength=2.9, opacity=0.86, uv_scale=(2.0, 1.0), extension="REPEAT", return_controls=True
    )

    halo_pivot_1 = add_empty("MV_HaloPivot1", location=(0.0, -0.10, 1.46), rotation=(math.radians(66), math.radians(-24), math.radians(14)))
    add_energy_ring_ribbon("MV_HaloRing1", major_r=1.82, band_w=0.32, segs=80, scale=(1.12, 0.82, 1.0), mat=ring1_mat, parent=halo_pivot_1, flat=True)
    halo_pivot_2 = add_empty("MV_HaloPivot2", location=(0.0, -0.12, 1.54), rotation=(math.radians(74), math.radians(26), math.radians(-16)))
    add_energy_ring_ribbon("MV_HaloRing2", major_r=1.68, band_w=0.28, segs=80, scale=(1.10, 0.78, 1.0), mat=ring2_mat, parent=halo_pivot_2, flat=True)
    halo_pivot_3 = add_empty("MV_HaloPivot3", location=(0.02, -0.58, 1.70), rotation=(math.radians(62), math.radians(-14), 0.0))
    add_energy_ring_ribbon("MV_HaloRing3", major_r=0.96, band_w=0.22, segs=64, scale=(1.14, 0.92, 1.0), mat=ring3_mat, parent=halo_pivot_3, flat=True)

    # Glossy futuristic city skyline spires nestled on the right foot
    spire_mat = make_textured_pbr_mat(
        "MV_SpireMat",
        albedo_img=sky_tex["albedo"],
        rough_img=sky_tex["rough"],
        bump_img=sky_tex["bump"],
        bump_strength=0.45,
        emit_img=sky_tex["emissive"],
        emission_strength=2.2,
        metallic=0.72,
        coat=0.85,
        uv_scale=(1.4, 1.0),
    )
    city_base = add_empty("MV_CityBase", location=(1.14, -0.58, 0.03))
    tower_specs = [
        (-0.34, 0.02, 0.14, 0.13, 0.56),
        (-0.20, -0.05, 0.16, 0.15, 0.88),
        (-0.04, 0.03, 0.18, 0.16, 1.18),
        (0.12, -0.06, 0.15, 0.14, 0.82),
        (0.26, 0.02, 0.13, 0.13, 0.60),
        (-0.12, 0.08, 0.12, 0.12, 0.66),
        (0.06, 0.09, 0.13, 0.12, 0.52),
        (0.36, -0.05, 0.10, 0.11, 0.38),
    ]
    for idx, (tx, ty, tw, td, th) in enumerate(tower_specs):
        add_beveled_box(f"MV_Tower_{idx}", size=(tw, td, th), location=(tx, ty, th * 0.5), bevel=0.012, segments=2, mat=spire_mat, parent=city_base, uv_scale=1.6)
        if th >= 0.78:
            add_cone(f"MV_Needle_{idx}", r1=0.015, r2=0.003, depth=0.22, segs=10, location=(tx, ty, th + 0.11), mat=rim_gold, parent=city_base)
    city_ring_mat, city_ring_map, _, _ = make_alpha_glow_mat("MV_CityHalo", halo_gold_img, emission_strength=3.0, opacity=0.92, extension="REPEAT", return_controls=True)
    add_energy_ring_ribbon("MV_CityHaloRing", major_r=0.52, band_w=0.14, segs=48, location=(0.0, 0.0, 0.34), rotation=(math.radians(16), math.radians(-12), 0), mat=city_ring_mat, parent=city_base)

    # 3 Sculpted textured planets
    p1_mat = make_textured_pbr_mat(
        "MV_GasGiantMat", albedo_img=saturn_tex["albedo"], rough_img=saturn_tex["rough"],
        bump_img=saturn_tex["bump"], bump_strength=0.28, coat=0.6,
        emit_img=saturn_tex["albedo"], emission_strength=0.38,
    )
    p1_ring_mat = make_alpha_glow_mat("MV_SaturnRingMat", saturn_ring_img, emission_strength=1.55, opacity=0.92, extension="REPEAT")
    p1_pivot = add_empty("MV_P1_Pivot", location=(-1.48, -0.62, 2.08))
    p1_mesh = add_sphere("MV_Planet1", radius=0.30, u_segs=32, v_segs=20, mat=p1_mat, parent=p1_pivot)
    p1_ring = add_energy_ring_ribbon("MV_Planet1_Ring", major_r=0.52, band_w=0.28, segs=64, rotation=(math.radians(24), math.radians(-20), 0), mat=p1_ring_mat, parent=p1_pivot)

    p2_mat = make_textured_pbr_mat(
        "MV_MoonMat", albedo_img=moon_tex["albedo"], rough_img=moon_tex["rough"],
        bump_img=moon_tex["bump"], bump_strength=0.55,
        emit_img=moon_tex["albedo"], emission_strength=0.35,
    )
    p2_pivot = add_empty("MV_P2_Pivot", location=(0.56, -0.45, 2.58))
    p2_mesh = add_sphere("MV_Planet2", radius=0.145, u_segs=24, v_segs=16, mat=p2_mat, parent=p2_pivot)

    p3_mat = make_textured_pbr_mat(
        "MV_CoralPlanetMat", albedo_img=coral_tex["albedo"], rough_img=coral_tex["rough"],
        bump_img=coral_tex["bump"], bump_strength=0.30, coat=0.85,
        emit_img=coral_tex["albedo"], emission_strength=0.55,
    )
    p3_pivot = add_empty("MV_P3_Pivot", location=(-1.28, -0.62, 0.72))
    p3_mesh = add_sphere("MV_Planet3", radius=0.19, u_segs=28, v_segs=18, mat=p3_mat, parent=p3_pivot)

    # Rich twinkling starfield motes inside safe margins
    star_specs = [
        (-1.76, -0.35, 2.52, 0.056), (-1.68, 0.10, 1.38, 0.044), (-1.52, -0.50, 0.34, 0.040),
        (-0.82, -0.62, 2.66, 0.052), (-0.28, -0.68, 2.52, 0.042), (0.18, -0.66, 2.72, 0.048),
        (0.92, -0.60, 2.74, 0.056), (1.68, -0.32, 2.48, 0.060), (1.78, 0.08, 1.72, 0.044),
        (1.74, -0.22, 0.94, 0.048), (-0.42, -0.64, 0.36, 0.044), (0.36, -0.64, 0.38, 0.040),
        (-1.02, -0.66, 1.98, 0.036), (1.06, -0.68, 2.02, 0.038), (0.04, -0.72, 1.02, 0.036),
        (-0.56, -0.68, 1.44, 0.038), (0.64, -0.66, 1.32, 0.042), (1.42, -0.52, 2.18, 0.040),
    ]
    stars = []
    for i, (sx, sy, sz, sr) in enumerate(star_specs):
        sc = (1.0, 0.94, 0.78) if i % 3 == 0 else ((0.45, 0.95, 1.0) if i % 3 == 1 else (1.0, 0.60, 0.95))
        sm = make_pbr_mat(f"MV_StarMat_{i}", sc, emission_color=sc, emission_strength=4.5)
        so = add_octahedron(f"MV_Star_{i}", radius=sr, location=(sx, sy, sz), scale=(0.8, 0.8, 1.3), mat=sm)
        stars.append((so, sm, i * (2.0 * math.pi / 6.0)))

    def animate(theta):
        u = theta / (2.0 * math.pi)
        # Galaxy core steadily swirls (exact integer full rotations)
        gal_disc_a.rotation_euler = Euler((0.0, -theta, 0.0), "XYZ")
        gal_disc_b.rotation_euler = Euler((0.0, theta, 0.0), "XYZ")
        gal_emit_a.inputs["Strength"].default_value = 3.5 + 0.65 * math.sin(2.0 * theta)

        # Halo energy rings visibly rotate with traveling streaks (1x / 2x exact periodic wrap)
        ring1_map.inputs["Location"].default_value = (-u * 2.0, 0.0, 0.0)
        ring2_map.inputs["Location"].default_value = (u * 2.0, 0.0, 0.0)
        ring3_map.inputs["Location"].default_value = (-u * 1.0, 0.0, 0.0)
        city_ring_map.inputs["Location"].default_value = (u * 2.0, 0.0, 0.0)
        halo_pivot_1.rotation_euler = Euler((math.radians(66) + 0.07 * math.sin(theta), math.radians(-24) + 0.06 * math.cos(theta), math.radians(14)), "XYZ")
        halo_pivot_2.rotation_euler = Euler((math.radians(74) + 0.06 * math.cos(theta), math.radians(26) + 0.07 * math.sin(theta), math.radians(-16)), "XYZ")
        halo_pivot_3.rotation_euler = Euler((math.radians(62), math.radians(-14), -theta), "XYZ")

        # Keep all 3 planets anchored at hero positions; spin each around its own local axis (1x exact loop).
        p1_pivot.location = Vector((-1.48, -0.62, 2.08))
        p1_mesh.rotation_euler = Euler((math.radians(10), math.radians(-12), theta), "XYZ")
        p1_ring.rotation_euler = Euler((math.radians(24), math.radians(-20), theta), "XYZ")

        p2_pivot.location = Vector((0.56, -0.45, 2.58))
        p2_mesh.rotation_euler = Euler((0.0, math.radians(8), -theta), "XYZ")

        p3_pivot.location = Vector((-1.28, -0.62, 0.72))
        p3_mesh.rotation_euler = Euler((math.radians(-8), 0.0, theta), "XYZ")

        # Twinkling starfield motes (integer 2x harmonic)
        for so, sm, ph in stars:
            tw = 0.5 + 0.5 * math.sin(2.0 * theta + ph)
            sc = 0.62 + 0.58 * tw
            so.scale = (sc, sc, sc)
            set_emission_strength(sm, 1.8 + 4.0 * tw)

    animate(0.0)
    return animate, bloom_ok


def build_shops(res_x, res_y, samples, use_bloom=True):
    """Warm brick-and-cream miniature mall/storefront M-arch with signs, lanterns, awnings & backlit moving window silhouettes."""
    clear_scene()
    bloom_ok = configure_scene(
        res_x, res_y, samples=samples, use_bloom=use_bloom,
        world_color=(0.050, 0.042, 0.068), world_strength=0.26,
        exposure=-0.04, bloom_strength=0.38, bloom_threshold=0.80,
    )
    setup_camera(target=(0.0, -0.10, 1.20), distance=9.45, azim_deg=22.0, elev_deg=17.0, lens=54.0)
    setup_three_point_rim_lights(
        key_color=(1.0, 0.90, 0.74),
        rim_left_color=(1.0, 0.62, 0.28),
        rim_right_color=(0.45, 0.78, 1.0),
        fill_color=(0.94, 0.72, 0.54),
        key_energy=250.0,
        rim_energy=260.0,
        fill_energy=95.0,
        top_energy=150.0,
    )
    # Warm interior & street lantern accent glows (shadow-off)
    add_point_light("SH_GlowL", (-1.18, -0.82, 0.58), (1.0, 0.72, 0.30), 75.0, radius=0.35, use_shadow=False)
    add_point_light("SH_GlowR", (1.18, -0.82, 0.58), (1.0, 0.72, 0.30), 75.0, radius=0.35, use_shadow=False)
    add_point_light("SH_GlowMid", (0.0, -0.78, 1.15), (1.0, 0.74, 0.34), 68.0, radius=0.45, use_shadow=False)

    # Procedural textures (splash_logo.glb architectural quality bar!)
    brick_tex = gen_brick_lux("SH_BrickLux", size=256, seed=61)
    lime_tex = gen_limestone_trim("SH_Limestone", size=256, seed=67)
    cobble_tex = gen_cobblestone("SH_Cobble", size=256, seed=71)
    awn_red_tex = gen_awning_stripes("SH_AwningRed", (0.86, 0.11, 0.09), (0.97, 0.90, 0.78), stripes=8)
    awn_grn_tex = gen_awning_stripes("SH_AwningGrn", (0.14, 0.44, 0.28), (0.95, 0.88, 0.76), stripes=8)
    up_win_a = gen_upper_window("SH_UpWinA", warm_tint=(1.0, 0.74, 0.30))
    up_win_b = gen_upper_window("SH_UpWinB", warm_tint=(1.0, 0.60, 0.24))
    interior_tex = gen_shop_interior_backdrop("SH_Interior", w=256, h=128)
    interior_sweep_img = gen_lamp_halo("SH_InteriorSweep", 128, color=(1.0, 0.80, 0.38))
    halo_img = gen_lamp_halo("SH_LampHalo", 128, color=(1.0, 0.74, 0.30))

    sign_mall = render_sign_texture("SH_SignMall", "MALL", w=512, h=160, bg_rgb=(0.30, 0.08, 0.06), fg_rgb=(1.0, 0.90, 0.62), border_rgb=(0.92, 0.68, 0.28), glow_rgb=(1.0, 0.70, 0.22), pad_x=0.10, pad_y=0.20)
    sign_shop = render_sign_texture("SH_SignShop", "SHOP", w=512, h=160, bg_rgb=(0.48, 0.11, 0.09), fg_rgb=(1.0, 0.95, 0.82), border_rgb=(0.96, 0.74, 0.34), glow_rgb=(1.0, 0.74, 0.28), pad_x=0.10, pad_y=0.20)
    sign_mkt = render_sign_texture("SH_SignMarket", "MARKET", w=512, h=160, bg_rgb=(0.92, 0.82, 0.62), fg_rgb=(0.24, 0.11, 0.06), border_rgb=(0.76, 0.46, 0.18), glow_rgb=(1.0, 0.78, 0.34), pad_x=0.07, pad_y=0.22)

    brick_mat = make_textured_pbr_mat(
        "SH_BrickMat", albedo_img=brick_tex["albedo"], rough_img=brick_tex["rough"],
        bump_img=brick_tex["bump"], bump_strength=0.68, bump_distance=0.03, uv_scale=(1.35, 1.35),
    )
    lime_mat = make_textured_pbr_mat(
        "SH_LimeMat", albedo_img=lime_tex["albedo"], rough_img=lime_tex["rough"],
        bump_img=lime_tex["bump"], bump_strength=0.45, uv_scale=(1.2, 1.2),
    )
    cobble_mat = make_textured_pbr_mat(
        "SH_CobbleMat", albedo_img=cobble_tex["albedo"], rough_img=cobble_tex["rough"],
        bump_img=cobble_tex["bump"], bump_strength=0.62, uv_scale=(2.4, 0.8),
    )
    awn_red = make_textured_pbr_mat("SH_AwnRedMat", albedo_img=awn_red_tex["albedo"], rough_img=awn_red_tex["rough"], bump_img=awn_red_tex["bump"], bump_strength=0.35, uv_scale=(1.0, 1.0))
    awn_grn = make_textured_pbr_mat("SH_AwnGrnMat", albedo_img=awn_grn_tex["albedo"], rough_img=awn_grn_tex["rough"], bump_img=awn_grn_tex["bump"], bump_strength=0.35, uv_scale=(1.0, 1.0))
    iron_mat = make_pbr_mat("SH_WroughtIron", (0.09, 0.09, 0.12), metallic=0.84, roughness=0.34)
    brass_mat = make_pbr_mat("SH_Brass", (0.94, 0.68, 0.26), metallic=0.92, roughness=0.22, coat=0.5)
    roof_dark = make_pbr_mat("SH_RoofDark", (0.13, 0.11, 0.12), roughness=0.82)
    foliage_mat = make_pbr_mat("SH_Foliage", (0.18, 0.56, 0.24), roughness=0.64)
    wood_mat = make_pbr_mat("SH_CrateWood", (0.48, 0.30, 0.16), roughness=0.72)

    win_a_mat, _, win_a_bsdf = make_textured_pbr_mat("SH_UpWinAMat", albedo_img=up_win_a["albedo"], emit_img=up_win_a["emissive"], emission_strength=1.9, roughness=0.18, coat=0.9, return_controls=True)
    win_b_mat, _, win_b_bsdf = make_textured_pbr_mat("SH_UpWinBMat", albedo_img=up_win_b["albedo"], emit_img=up_win_b["emissive"], emission_strength=1.7, roughness=0.18, coat=0.9, return_controls=True)
    interior_mat, interior_map, interior_bsdf = make_textured_pbr_mat(
        "SH_InteriorGlowMat", albedo_img=interior_tex["albedo"], emit_img=interior_tex["emissive"],
        emission_strength=2.9, roughness=0.45, return_controls=True,
    )
    sweep_mat, _, sweep_emit, sweep_op = make_alpha_glow_mat(
        "SH_InteriorSweepMat", interior_sweep_img, emission_strength=2.2, opacity=0.58, return_controls=True
    )
    glass_pane_mat = make_pbr_mat("SH_StoreGlass", (0.76, 0.88, 0.96), metallic=0.10, roughness=0.06, coat=1.0, alpha=0.18)
    bulb_mat = make_pbr_mat("SH_LanternBulb", (1.0, 0.86, 0.50), emission_color=(1.0, 0.72, 0.26), emission_strength=4.8)
    halo_mat, _, halo_emit, halo_op = make_alpha_glow_mat("SH_LanternHaloMat", halo_img, emission_strength=2.8, opacity=0.78, return_controls=True)

    # Core architectural M massing in rich running-bond brick
    build_m_solid("SH_BaseM", depth=0.96, bevel=0.036, segments=2, mat=brick_mat, uv_scale=0.62)

    # Towers, limestone cornices, upper windows, wrought-iron balconies, awnings & recessed glowing storefronts
    interior_sweeps = []
    for side_i, (side, sx) in enumerate((("L", -1.185), ("R", 1.185))):
        add_beveled_box(f"SH_RoofCap_{side}", size=(0.90, 1.10, 0.11), location=(sx, 0.0, 2.58), bevel=0.018, mat=lime_mat)
        add_beveled_box(f"SH_RoofDark_{side}", size=(0.74, 0.94, 0.06), location=(sx, 0.0, 2.65), bevel=0.012, mat=roof_dark)
        add_beveled_box(f"SH_Parapet_{side}", size=(0.82, 1.02, 0.07), location=(sx, 0.0, 2.67), bevel=0.012, mat=lime_mat)
        add_beveled_box(f"SH_Belt_{side}", size=(0.82, 1.04, 0.08), location=(sx, 0.0, 1.40), bevel=0.014, mat=lime_mat)
        add_beveled_box(f"SH_Plinth_{side}", size=(0.84, 1.06, 0.10), location=(sx, 0.0, 0.05), bevel=0.012, mat=lime_mat)
        # Rooftop chimney / AC vents for silhouette richness
        add_beveled_box(f"SH_Chimney_{side}", size=(0.18, 0.18, 0.24), location=(sx - 0.18 if side == "L" else sx + 0.18, 0.18, 2.74), bevel=0.01, mat=brick_mat)
        add_beveled_box(f"SH_ChimCap_{side}", size=(0.22, 0.22, 0.045), location=(sx - 0.18 if side == "L" else sx + 0.18, 0.18, 2.86), bevel=0.008, mat=lime_mat)

        # Corner limestone pilasters
        for px in (-0.34, 0.34):
            add_beveled_box(f"SH_Pilaster_{side}_{int(px*10)}", size=(0.085, 1.00, 2.52), location=(sx + px, 0.0, 1.28), bevel=0.009, mat=lime_mat)

        # Upper-floor windows with warm splash_win gradient + sills + awnings + iron balcony rail
        for wi, wx in enumerate((-0.17, 0.17)):
            add_beveled_box(f"SH_UpFrame_{side}_{wi}", size=(0.25, 0.08, 0.50), location=(sx + wx, -0.49, 2.02), bevel=0.01, mat=lime_mat)
            add_textured_quad(f"SH_UpGlass_{side}_{wi}", width=0.20, height=0.44, location=(sx + wx, -0.535, 2.02), mat=win_a_mat if (wi + side_i) % 2 == 0 else win_b_mat)
            add_beveled_box(f"SH_UpSill_{side}_{wi}", size=(0.28, 0.12, 0.045), location=(sx + wx, -0.52, 1.75), bevel=0.006, mat=lime_mat)
            add_beveled_box(f"SH_UpAwn_{side}_{wi}", size=(0.26, 0.18, 0.06), location=(sx + wx, -0.56, 2.30), rotation=(math.radians(28), 0, 0), bevel=0.008, mat=awn_grn if side == "L" else awn_red, uv_scale=2.8)
        # Upper wrought-iron Juliet balcony
        add_beveled_box(f"SH_BalcRail_{side}", size=(0.64, 0.03, 0.03), location=(sx, -0.58, 1.84), bevel=0.005, mat=iron_mat)
        for bi in range(7):
            bx = sx - 0.29 + bi * (0.58 / 6.0)
            add_cylinder(f"SH_BalcBar_{side}_{bi}", radius=0.010, depth=0.14, segs=8, location=(bx, -0.58, 1.77), mat=iron_mat)

        # Ground-floor signboard directly above storefront awning (SHOP / MARKET)
        s_tex = sign_shop if side == "L" else sign_mkt
        s_mat, _, s_bsdf = make_textured_pbr_mat(f"SH_SignMat_{side}", albedo_img=s_tex["albedo"], emit_img=s_tex["emissive"], emission_strength=1.55, roughness=0.28, coat=0.6, return_controls=True)
        add_beveled_box(f"SH_SignBox_{side}", size=(0.68, 0.10, 0.23), location=(sx, -0.50, 1.24), bevel=0.012, mat=iron_mat)
        add_textured_quad(f"SH_SignFace_{side}", width=0.63, height=0.195, location=(sx, -0.556, 1.24), mat=s_mat)

        # Crisp sloped red-and-cream striped storefront awning
        add_beveled_box(f"SH_Awning_{side}", size=(0.68, 0.36, 0.075), location=(sx, -0.60, 0.99), rotation=(math.radians(30), 0, 0), bevel=0.012, mat=awn_red, uv_scale=1.5)
        add_beveled_box(f"SH_AwningValance_{side}", size=(0.68, 0.04, 0.08), location=(sx, -0.76, 0.88), bevel=0.006, mat=awn_red, uv_scale=1.5)

        # Recessed warmly lit lower display window with glossy transparent glass & moving dark silhouettes INSIDE!
        add_beveled_box(f"SH_ShopFrameT_{side}", size=(0.64, 0.12, 0.07), location=(sx, -0.50, 0.84), bevel=0.01, mat=iron_mat)
        add_beveled_box(f"SH_ShopFrameB_{side}", size=(0.64, 0.14, 0.09), location=(sx, -0.50, 0.14), bevel=0.01, mat=lime_mat)
        for jx in (-0.29, 0.29):
            add_beveled_box(f"SH_ShopJamb_{side}_{int(jx*10)}", size=(0.075, 0.15, 0.72), location=(sx + jx, -0.50, 0.49), bevel=0.008, mat=iron_mat)
        # Bright warm interior backdrop with smooth drifting light glow (no blocky figures)
        add_textured_quad(f"SH_InteriorBack_{side}", width=0.52, height=0.62, location=(sx, -0.495, 0.49), mat=interior_mat)
        sweep_disc = add_textured_disc(
            f"SH_InteriorGlow_{side}", radius=0.22, segs=24,
            location=(sx, -0.522, 0.50), mat=sweep_mat, visible_shadow=False,
        )
        interior_sweeps.append((sweep_disc, sx, 0.14, side_i * math.pi, 0.50, -0.522))
        # Glossy storefront glass sitting in front of the warm interior glow
        add_textured_quad(f"SH_FrontGlass_{side}", width=0.54, height=0.62, location=(sx, -0.545, 0.49), mat=glass_pane_mat, visible_shadow=False)
        # Crisp thin dark center mullion bar
        add_beveled_box(f"SH_MullionV_{side}", size=(0.022, 0.03, 0.62), location=(sx, -0.552, 0.49), bevel=0.003, mat=iron_mat)

        # Side blade icon plaques (teal left, coral right — bold & readable!)
        blade_col = (0.14, 0.78, 0.88) if side == "L" else (0.98, 0.42, 0.24)
        blade_x = -1.62 if side == "L" else 1.62
        blade_mat = make_pbr_mat(f"SH_BladeMat_{side}", blade_col, emission_color=blade_col, emission_strength=2.2, roughness=0.25)
        add_beveled_box(f"SH_Blade_{side}", size=(0.14, 0.06, 0.44), location=(blade_x, -0.34, 1.98), bevel=0.014, mat=iron_mat)
        add_beveled_box(f"SH_BladeGlow_{side}", size=(0.08, 0.08, 0.34), location=(blade_x, -0.34, 1.98), bevel=0.008, mat=blade_mat)
        add_beveled_box(f"SH_BladeArm_{side}", size=(0.12, 0.04, 0.04), location=(sx + (-0.40 if side == "L" else 0.40), -0.34, 2.08), bevel=0.005, mat=iron_mat)

    # Central MALL bridge fascia + crisp illuminated sign + wrought-iron upper walkway balustrade!
    mall_sign_mat, _, mall_sign_bsdf = make_textured_pbr_mat("SH_MallSignMat", albedo_img=sign_mall["albedo"], emit_img=sign_mall["emissive"], emission_strength=2.0, roughness=0.22, coat=0.75, return_controls=True)
    add_beveled_box("SH_MallPediment", size=(0.96, 0.24, 0.34), location=(0.0, -0.46, 1.88), bevel=0.02, mat=lime_mat)
    add_textured_quad("SH_MallSignQuad", width=0.86, height=0.26, location=(0.0, -0.588, 1.88), mat=mall_sign_mat)
    # Upper walkway connecting the two towers behind the V
    add_beveled_box("SH_BridgeDeck", size=(1.64, 0.36, 0.10), location=(0.0, -0.34, 0.86), bevel=0.014, mat=lime_mat)
    add_beveled_box("SH_BridgeRailTop", size=(1.60, 0.036, 0.036), location=(0.0, -0.50, 1.18), bevel=0.006, mat=iron_mat)
    for bi in range(13):
        bx = -0.74 + bi * (1.48 / 12.0)
        add_cylinder(f"SH_BridgeBar_{bi}", radius=0.011, depth=0.30, segs=8, location=(bx, -0.50, 1.03), mat=iron_mat)

    # Glowing lower arched mall gallery with crisp dark mullions & smooth warm interior light drift
    add_textured_quad("SH_CenterGalleryBack", width=1.42, height=0.72, location=(0.0, -0.22, 0.40), mat=interior_mat)
    mid_sweep = add_textured_disc(
        "SH_CenterInteriorGlow", radius=0.40, segs=24,
        location=(0.0, -0.29, 0.42), mat=sweep_mat, visible_shadow=False,
    )
    interior_sweeps.append((mid_sweep, 0.0, 0.38, 0.6, 0.42, -0.29))
    add_textured_quad("SH_CenterGalleryGlass", width=1.42, height=0.72, location=(0.0, -0.36, 0.40), mat=glass_pane_mat, visible_shadow=False)
    add_beveled_box("SH_CenterLintel", size=(1.64, 0.26, 0.08), location=(0.0, -0.36, 0.78), bevel=0.012, mat=lime_mat)
    for mx in (-0.42, 0.0, 0.42):
        add_beveled_box(f"SH_GalleryMul_{int(mx*100)}", size=(0.038, 0.06, 0.70), location=(mx, -0.37, 0.40), bevel=0.005, mat=iron_mat)
    add_beveled_box("SH_GalleryMulH", size=(1.44, 0.05, 0.032), location=(0.0, -0.37, 0.58), bevel=0.004, mat=iron_mat)

    # Glowing brass wall lanterns with soft alpha halos
    lantern_pos = [(-1.52, -0.54, 1.08), (-0.84, -0.54, 1.08), (0.84, -0.54, 1.08), (1.52, -0.54, 1.08)]
    for li, lpos in enumerate(lantern_pos):
        add_cylinder(f"SH_LanternCap_{li}", radius=0.056, depth=0.04, segs=10, location=(lpos[0], lpos[1], lpos[2] + 0.06), mat=iron_mat)
        add_sphere(f"SH_LanternBulb_{li}", radius=0.048, u_segs=12, v_segs=10, location=lpos, mat=bulb_mat, visible_shadow=False)
        add_textured_disc(f"SH_LanternHalo_{li}", radius=0.28, segs=24, location=(lpos[0], lpos[1] - 0.06, lpos[2]), mat=halo_mat, visible_shadow=False)

    # Textured cobblestone apron + potted shrubs + market crates with produce
    add_beveled_box("SH_CobbleApron", size=(3.64, 0.82, 0.11), location=(0.0, -0.68, -0.055), bevel=0.02, mat=cobble_mat, uv_scale=0.95)
    add_beveled_box("SH_ApronCurb", size=(3.68, 0.06, 0.07), location=(0.0, -1.08, -0.045), bevel=0.01, mat=lime_mat)
    for px in (-1.62, 1.62, -0.64, 0.64):
        add_cylinder(f"SH_Pot_{int(px*100)}", radius=0.10, depth=0.16, segs=12, location=(px, -0.84, 0.08), mat=brick_mat)
        add_sphere(f"SH_Shrub_{int(px*100)}", radius=0.135, u_segs=14, v_segs=10, location=(px, -0.84, 0.24), scale=(1.0, 1.0, 0.88), mat=foliage_mat)
    # Market crates out front right & left
    produce_cols = [(0.92, 0.26, 0.18), (0.98, 0.72, 0.14), (0.30, 0.72, 0.24)]
    for ci, cx in enumerate((-1.42, 0.94, 1.44)):
        add_beveled_box(f"SH_Crate_{ci}", size=(0.24, 0.18, 0.13), location=(cx, -0.86, 0.065), bevel=0.01, mat=wood_mat)
        pm = make_pbr_mat(f"SH_Produce_{ci}", produce_cols[ci % 3], roughness=0.42)
        for fi in range(3):
            add_sphere(f"SH_Fruit_{ci}_{fi}", radius=0.042, u_segs=10, v_segs=8, location=(cx - 0.06 + fi * 0.06, -0.86, 0.14), mat=pm)

    def animate(theta):
        # Smooth warm interior light drift across storefronts & center gallery (exact 2*pi loop)
        for disc, center_x, amp, ph, base_z, base_y in interior_sweeps:
            disc.location = Vector((
                center_x + amp * math.sin(theta + ph),
                base_y,
                base_z + 0.05 * math.cos(2.0 * theta + ph),
            ))
        if interior_map is not None:
            interior_map.inputs["Location"].default_value = (0.06 * math.sin(theta), 0.0, 0.0)

        # Warm lantern halo shimmer & subtle inviting interior breathing (exact 2x / 1x integer harmonics)
        shimmer = 0.5 + 0.5 * math.sin(2.0 * theta)
        halo_emit.inputs["Strength"].default_value = 2.4 + 1.1 * shimmer
        halo_op.inputs[1].default_value = 0.65 + 0.24 * shimmer
        set_emission_strength(bulb_mat, 4.0 + 1.8 * shimmer)
        sweep_emit.inputs["Strength"].default_value = 1.85 + 0.75 * math.sin(2.0 * theta)
        sweep_op.inputs[1].default_value = 0.46 + 0.22 * shimmer
        interior_bsdf.inputs["Emission Strength"].default_value = 2.65 + 0.55 * math.sin(theta)
        win_a_bsdf.inputs["Emission Strength"].default_value = 1.65 + 0.45 * math.sin(theta)
        win_b_bsdf.inputs["Emission Strength"].default_value = 1.55 + 0.45 * math.cos(theta)
        mall_sign_bsdf.inputs["Emission Strength"].default_value = 1.7 + 0.4 * shimmer

    animate(0.0)
    return animate, bloom_ok


_GM_HALO_BY_MAT = {}


def _gm_bsdf_of(mat):
    if not mat or not mat.use_nodes:
        return None
    return next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)


def _gm_add_ao_and_grain(mat, ao_dist=0.38, ao_strength=0.72, grain_scale=95.0, grain_bump=0.06, grain_rough=0.08):
    """Inject real EEVEE Ambient Occlusion crevice darkening + fine crinkle-coat micro-grain."""
    bsdf = _gm_bsdf_of(mat)
    if bsdf is None:
        return mat
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links

    base_in = bsdf.inputs["Base Color"]
    ao = nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 8
    ao.inputs["Distance"].default_value = ao_dist
    ao.location = (-520, 260)

    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.clamp_factor = True
    mix.inputs[0].default_value = ao_strength
    mix.location = (-260, 220)
    rgba_ins = [s for s in mix.inputs if s.type == "RGBA"]
    rgba_out = [s for s in mix.outputs if s.type == "RGBA"][0]
    a_sock, b_sock = rgba_ins[0], rgba_ins[1]

    if base_in.is_linked:
        src = base_in.links[0].from_socket
        links.remove(base_in.links[0])
        links.new(src, a_sock)
    else:
        a_sock.default_value = tuple(base_in.default_value)
    links.new(ao.outputs["Color"], b_sock)
    links.new(rgba_out, base_in)

    if grain_bump > 0.0 or grain_rough > 0.0:
        tc = nodes.new("ShaderNodeTexCoord")
        tc.location = (-780, -180)
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = grain_scale
        noise.inputs["Detail"].default_value = 6.0
        noise.inputs["Roughness"].default_value = 0.65
        noise.location = (-580, -180)
        links.new(tc.outputs["Object"], noise.inputs["Vector"])

        if grain_bump > 0.0:
            bump = nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value = grain_bump
            bump.inputs["Distance"].default_value = 0.008
            bump.location = (-280, -240)
            norm_in = bsdf.inputs["Normal"]
            if norm_in.is_linked:
                prev_n = norm_in.links[0].from_socket
                links.remove(norm_in.links[0])
                links.new(prev_n, bump.inputs["Normal"])
            links.new(noise.outputs["Fac"], bump.inputs["Height"])
            links.new(bump.outputs["Normal"], norm_in)

        if grain_rough > 0.0 and not bsdf.inputs["Roughness"].is_linked:
            mr = nodes.new("ShaderNodeMapRange")
            base_r = float(bsdf.inputs["Roughness"].default_value)
            mr.inputs["From Min"].default_value = 0.25
            mr.inputs["From Max"].default_value = 0.75
            mr.inputs["To Min"].default_value = max(0.04, base_r - grain_rough * 0.5)
            mr.inputs["To Max"].default_value = min(0.88, base_r + grain_rough * 0.5)
            mr.location = (-320, -40)
            links.new(noise.outputs["Fac"], mr.inputs["Value"])
            links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])
    return mat


def _gm_make_gradient_neon_mat(name, stops, axis="Z", emit_strength=2.25):
    """True gas-filled neon tube shader with smooth color gradient + HueSat shift hook."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (620, 0)
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.name = "Principled BSDF"
    bsdf.location = (300, 0)
    bsdf.inputs["Roughness"].default_value = 0.10
    bsdf.inputs["Coat Weight"].default_value = 0.85
    bsdf.inputs["Coat Roughness"].default_value = 0.04
    bsdf.inputs["Emission Strength"].default_value = emit_strength

    tc = nodes.new("ShaderNodeTexCoord")
    tc.location = (-680, 0)
    sep = nodes.new("ShaderNodeSeparateXYZ")
    sep.location = (-480, 0)
    cr = nodes.new("ShaderNodeValToRGB")
    cr.name = "ColorRamp"
    cr.location = (-240, 0)
    hsv = nodes.new("ShaderNodeHueSaturation")
    hsv.name = "HueSat"
    hsv.location = (40, 0)
    hsv.inputs["Hue"].default_value = 0.5
    hsv.inputs["Saturation"].default_value = 1.08
    hsv.inputs["Value"].default_value = 1.0

    elems = cr.color_ramp.elements
    elems[0].position = stops[0][0]
    elems[0].color = stops[0][1]
    elems[1].position = stops[-1][0]
    elems[1].color = stops[-1][1]
    for pos, col in stops[1:-1]:
        el = elems.new(pos)
        el.color = col

    links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    links.new(sep.outputs[axis], cr.inputs["Fac"])
    links.new(cr.outputs["Color"], hsv.inputs["Color"])
    links.new(hsv.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(hsv.outputs["Color"], bsdf.inputs["Emission Color"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def _gm_set_neon_hue_and_strength(mat, hue, strength):
    """Animate HueSat Hue and BSDF Emission Strength while keeping ColorRamp links intact."""
    if mat is None or mat.node_tree is None:
        return
    nodes = mat.node_tree.nodes
    hsv = nodes.get("HueSat")
    if hsv is not None:
        hsv.inputs["Hue"].default_value = float(hue) % 1.0
    bsdf = nodes.get("Principled BSDF")
    if bsdf is not None and "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = float(strength)


def _gm_make_chase_bulb_mat(name, rgb):
    """Dark glossy tinted bulb lens so OFF reads cleanly dark and ON blazes brightly."""
    base = (rgb[0] * 0.22, rgb[1] * 0.22, rgb[2] * 0.22)
    return make_pbr_mat(
        name, base, metallic=0.0, roughness=0.08, coat=0.95, coat_roughness=0.02,
        emission_color=rgb, emission_strength=0.12,
    )


def _gm_make_jewel_button_mat(name, deep_rgb, rim_rgb, emit_center=0.10, emit_rim=1.45):
    """Backlit translucent Sanwa-style candy glass shader: rich dark core, glowing neon edge."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (440, 0)
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.name = "Principled BSDF"
    bsdf.location = (120, 0)
    bsdf.inputs["Roughness"].default_value = 0.035
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Specular IOR Level"].default_value = 0.92
    bsdf.inputs["Coat Weight"].default_value = 1.0
    bsdf.inputs["Coat Roughness"].default_value = 0.015

    lw = nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.36
    lw.location = (-460, 0)

    cr_col = nodes.new("ShaderNodeValToRGB")
    cr_col.location = (-220, 120)
    cr_col.color_ramp.elements[0].position = 0.0
    cr_col.color_ramp.elements[0].color = (*deep_rgb, 1.0)
    cr_col.color_ramp.elements[1].position = 0.85
    cr_col.color_ramp.elements[1].color = (*rim_rgb, 1.0)

    mr_emit = nodes.new("ShaderNodeMapRange")
    mr_emit.inputs["From Min"].default_value = 0.0
    mr_emit.inputs["From Max"].default_value = 0.90
    mr_emit.inputs["To Min"].default_value = emit_center
    mr_emit.inputs["To Max"].default_value = emit_rim
    mr_emit.location = (-220, -140)

    links.new(lw.outputs["Facing"], cr_col.inputs["Fac"])
    links.new(lw.outputs["Facing"], mr_emit.inputs["Value"])
    links.new(cr_col.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(cr_col.outputs["Color"], bsdf.inputs["Emission Color"])
    links.new(mr_emit.outputs["Result"], bsdf.inputs["Emission Strength"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def _gm_extrude_profile_yz(name, profile_yz, x_center, width, bevel=0.024, segments=2, mat=None, uv_scale=0.6, visible_shadow=True):
    """Extrude a 2D (y, z) arcade side-profile along X centered at x_center with beveled edges."""
    bm = bmesh.new()
    hx = width * 0.5
    lv = [bm.verts.new((x_center - hx, y, z)) for y, z in profile_yz]
    rv = [bm.verts.new((x_center + hx, y, z)) for y, z in profile_yz]
    bm.faces.new(lv[::-1])
    bm.faces.new(rv)
    n = len(profile_yz)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((lv[i], lv[j], rv[j], rv[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel > 0.0 and segments > 0:
        edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.link_faces[0].normal.dot(e.link_faces[1].normal) < 0.86]
        if edges:
            bmesh.ops.bevel(bm, geom=edges, offset=min(bevel, hx * 0.45), segments=segments, profile=0.55, affect="EDGES", clamp_overlap=True)
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=38.0, uv_scale=uv_scale, visible_shadow=visible_shadow)


def _gm_add_slim_neon_channel(prefix, pts, ch_r, core_r, ch_mat, core_mat, closed=False, parent=None, n_off=(0.0, 0.0, 0.0)):
    add_tube_along_points(f"{prefix}_Ch", pts, radius=ch_r, sides=10, closed=closed, mat=ch_mat, parent=parent, visible_shadow=False)
    cpts = [(p[0] + n_off[0], p[1] + n_off[1], p[2] + n_off[2]) for p in pts]
    return add_tube_along_points(f"{prefix}_Core", cpts, radius=core_r, sides=10, closed=closed, mat=core_mat, parent=parent, visible_shadow=False)


def _gm_build_lathe_solid(name, profile_rz, segs=40, mat=None, edge_split_deg=28.0, parent=None, visible_shadow=True):
    bm = bmesh.new()
    rings = []
    for r, z in profile_rz:
        if r <= 1e-6:
            rings.append([bm.verts.new((0.0, 0.0, z))])
        else:
            ring = []
            for j in range(segs):
                ang = (2.0 * math.pi * j) / segs
                ring.append(bm.verts.new((r * math.cos(ang), r * math.sin(ang), z)))
            rings.append(ring)
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        if len(a) == 1 and len(b) == segs:
            for j in range(segs):
                bm.faces.new((a[0], b[(j + 1) % segs], b[j]))
        elif len(a) == segs and len(b) == 1:
            for j in range(segs):
                bm.faces.new((a[j], a[(j + 1) % segs], b[0]))
        elif len(a) == segs and len(b) == segs:
            for j in range(segs):
                jn = (j + 1) % segs
                bm.faces.new((a[j], a[jn], b[jn], b[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=edge_split_deg, parent=parent, visible_shadow=visible_shadow)


def _gm_make_real_arcade_btn_mat(name, lin_rgb, halo_lin_rgb=None, rough=0.13, coat=0.92, coat_rough=0.035):
    """High-gloss injection-molded arcade acrylic/polycarbonate in true LINEAR RGB (zero chalky SSS/emit)."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (440, 0)
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.name = "Principled BSDF"
    bsdf.location = (120, 0)
    bsdf.inputs["Base Color"].default_value = (*lin_rgb, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = rough
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.78
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.0
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = 0.0

    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    _GM_HALO_BY_MAT[name] = halo_lin_rgb if halo_lin_rgb is not None else lin_rgb
    return _gm_add_ao_and_grain(mat, ao_dist=0.09, ao_strength=0.72, grain_scale=280.0, grain_bump=0.012, grain_rough=0.025)


def _gm_get_collar_mats():
    flange = bpy.data.materials.get("GM_BtnFlange")
    if flange is None:
        flange = _gm_add_ao_and_grain(
            make_pbr_mat("GM_BtnFlange", (0.115, 0.130, 0.175), metallic=0.38, roughness=0.28, coat=0.45, coat_roughness=0.14),
            ao_dist=0.10, ao_strength=0.68, grain_scale=230.0, grain_bump=0.025, grain_rough=0.05,
        )
    gap = bpy.data.materials.get("GM_BtnWell")
    if gap is None:
        gap = make_pbr_mat("GM_BtnWell", (0.004, 0.005, 0.009), roughness=0.92)
    return flange, gap


def _gm_add_jewel_btn(prefix, loc, rot, radius, housing_mat, chrome_mat, cap_mat, parent=None):
    """Real molded arcade button: stationary gunmetal flange + well + per-button LED halo + depressible glossy cap."""
    flange_mat, well_mat = _gm_get_collar_mats()
    piv = add_empty(f"{prefix}_Piv", location=loc, rotation=rot, parent=parent)

    flange_profile = [
        (0.0, 0.0),
        (radius * 1.24, 0.0),
        (radius * 1.22, 0.008),
        (radius * 1.15, 0.022),
        (radius * 1.01, 0.026),
        (radius * 0.94, 0.024),
        (radius * 0.90, 0.006),
        (0.0, 0.006),
    ]
    _gm_build_lathe_solid(f"{prefix}_Flange", flange_profile, segs=40, mat=flange_mat, edge_split_deg=32.0, parent=piv, visible_shadow=True)
    add_cylinder(f"{prefix}_Well", radius=radius * 0.93, depth=0.010, segs=32, location=(0, 0, 0.011), mat=well_mat, parent=piv, visible_shadow=False)

    halo_mat = None
    halo_rgb = _GM_HALO_BY_MAT.get(cap_mat.name if cap_mat else "", None)
    if halo_rgb is not None:
        halo_mat = make_pbr_mat(f"GM_Halo_{prefix}", halo_rgb, roughness=0.18, emission_color=halo_rgb, emission_strength=1.55)
        add_torus(f"{prefix}_Halo", major_r=radius * 0.905, minor_r=max(0.0032, radius * 0.068), major_segs=36, minor_segs=10, location=(0, 0, 0.018), mat=halo_mat, parent=piv, visible_shadow=False)

    h_rim = 0.026 + 0.72 * radius
    dish = 0.21 * radius
    cap_profile = [
        (0.0, 0.009),
        (radius * 0.88, 0.009),
        (radius * 0.89, 0.025),
        (radius * 0.86, h_rim - 0.009),
        (radius * 0.82, h_rim - 0.002),
        (radius * 0.74, h_rim + 0.002),
        (radius * 0.65, h_rim + 0.001),
        (radius * 0.62, h_rim - 0.003),
        (radius * 0.57, h_rim - 0.003),
        (radius * 0.44, h_rim - dish * 0.62),
        (radius * 0.24, h_rim - dish * 0.92),
        (0.0, h_rim - dish),
    ]
    cap = _gm_build_lathe_solid(f"{prefix}_Cap", cap_profile, segs=40, mat=cap_mat, edge_split_deg=28.0, parent=piv, visible_shadow=True)
    return cap, halo_mat


def _gm_add_joystick(prefix, loc, rot, ball_r, shaft_h, housing_mat, chrome_mat, ball_mat, ring_mat=None, parent=None):
    """Arcade joystick with stationary mounting washer/ring/collar and pivoting shaft/ball."""
    base = add_empty(f"{prefix}_Base", location=loc, rotation=rot, parent=parent)
    add_cylinder(f"{prefix}_Washer", radius=ball_r * 1.48, depth=0.022, segs=28, mat=housing_mat, parent=base, visible_shadow=False)
    if ring_mat is not None:
        add_torus(f"{prefix}_Glow", major_r=ball_r * 1.44, minor_r=0.011, major_segs=32, minor_segs=10, location=(0, 0, 0.012), mat=ring_mat, parent=base, visible_shadow=False)
    add_cylinder(f"{prefix}_Collar", radius=ball_r * 0.60, depth=0.044, segs=22, location=(0, 0, 0.022), bevel=0.008, mat=chrome_mat, parent=base, visible_shadow=False)
    stick_piv = add_empty(f"{prefix}_Piv", location=(0, 0, 0.02), parent=base)
    add_cylinder(f"{prefix}_Shaft", radius=ball_r * 0.22, depth=shaft_h, segs=18, location=(0, 0, shaft_h * 0.5), mat=chrome_mat, parent=stick_piv, visible_shadow=False)
    add_sphere(f"{prefix}_Ball", radius=ball_r, u_segs=28, v_segs=20, location=(0, 0, shaft_h + ball_r * 0.72 - 0.02), mat=ball_mat, parent=stick_piv, visible_shadow=False)
    return stick_piv


def _gm_add_hex_decal(name, pts_xy, z_top, x_min, x_max, y_min, y_max, mat, parent=None):
    """Create a flat hexagonal decal mesh with exact planar UV locked to local (x, y) coords."""
    bm = bmesh.new()
    verts = [bm.verts.new((x * 0.986, y * 0.986, z_top)) for x, y in pts_xy]
    face = bm.faces.new(verts)
    if face.normal.z < 0.0:
        face.normal_flip()
    uv_layer = bm.loops.layers.uv.verify()
    sx = max(1e-6, x_max - x_min)
    sy = max(1e-6, y_max - y_min)
    for loop in face.loops:
        co = loop.vert.co
        loop[uv_layer].uv = ((co.x - x_min) / sx, (co.y - y_min) / sy)
    return _finalize_mesh(name, bm, mat=mat, smooth=False, edge_split_deg=60.0, auto_uv=False, parent=parent, visible_shadow=False)


def _gm_build_hex_deck(name, w_back, w_front, depth_b, depth_f, height, bevel, mat, parent):
    """Build beveled hexagonal center command console hull/plate."""
    pts_xy = [
        (-w_back * 0.5, depth_b),
        (w_back * 0.5, depth_b),
        (w_back * 0.5, 0.04),
        (w_front * 0.5, -depth_f),
        (-w_front * 0.5, -depth_f),
        (-w_back * 0.5, 0.04),
    ]
    bm = bmesh.new()
    bot = [bm.verts.new((x, y, -height * 0.5)) for x, y in pts_xy]
    top = [bm.verts.new((x, y, height * 0.5)) for x, y in pts_xy]
    bm.faces.new(bot[::-1])
    bm.faces.new(top)
    n = len(pts_xy)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot[i], bot[j], top[j], top[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.link_faces[0].normal.dot(e.link_faces[1].normal) < 0.88]
    if edges:
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, profile=0.55, affect="EDGES", clamp_overlap=True)
    return _finalize_mesh(name, bm, mat=mat, smooth=True, edge_split_deg=38.0, parent=parent), pts_xy


def build_games(res_x, res_y, samples, use_bloom=True):
    """Sharpened v11 twin industrial arcade cabinets with live CRT gameplay & chasing exterior lights."""
    _GM_HALO_BY_MAT.clear()
    clear_scene()
    bloom_ok = configure_scene(
        res_x, res_y, samples=samples, use_bloom=use_bloom,
        world_color=(0.010, 0.012, 0.028), world_strength=0.10,
        exposure=0.02, bloom_strength=0.20, bloom_threshold=1.06,
    )
    scene = bpy.context.scene
    try:
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        pass

    setup_camera(target=(0.03, -0.14, 1.19), distance=9.08, azim_deg=26.5, elev_deg=19.0, lens=66.0)

    # Museum-grade studio lighting: strictly 1 shadow-casting light (V6_Key) -> zero Shadow buffer full
    add_area_light("V6_Key", (3.8, -5.8, 4.9), (0.0, -0.1, 1.22), (1.0, 0.90, 0.78), 220.0, size=3.4, use_shadow=True)
    add_area_light("V6_TopEdge", (-0.6, -2.6, 6.2), (0.0, -0.1, 1.3), (0.52, 0.62, 1.0), 22.0, size=5.2, size_y=1.8, use_shadow=False)
    add_area_light("V6_RimL", (-5.2, 1.8, 2.7), (-1.1, 0.0, 1.25), (1.0, 0.36, 0.08), 390.0, size=2.6, size_y=4.8, use_shadow=False)
    add_area_light("V6_RimR", (5.2, 1.8, 2.7), (1.1, 0.0, 1.25), (0.02, 0.80, 1.0), 420.0, size=2.6, size_y=4.8, use_shadow=False)
    add_area_light("V6_Fill", (-3.8, -5.2, 1.2), (0.0, 0.0, 1.15), (0.42, 0.48, 0.96), 38.0, size=4.6, use_shadow=False)
    add_area_light("V6_BackMag", (0.0, 5.2, 2.9), (0.0, 0.0, 1.25), (0.98, 0.14, 0.64), 165.0, size=4.8, size_y=2.8, use_shadow=False)
    add_point_light("V6_KissL", (-1.18, -1.25, 1.10), (1.0, 0.34, 0.04), 8.5, radius=0.45, use_shadow=False)
    add_point_light("V6_KissR", (1.18, -1.25, 1.10), (0.02, 0.82, 1.0), 8.5, radius=0.45, use_shadow=False)
    add_point_light("V6_KissC", (0.0, -1.25, 0.86), (1.0, 0.08, 0.64), 9.0, radius=0.42, use_shadow=False)
    add_area_light("V8_BtnSpec", (-1.4, -3.2, 2.8), (0.0, -0.68, 1.05), (0.94, 0.96, 1.0), 34.0, size=1.8, size_y=0.42, use_shadow=False)
    # Low front under-deck bounce lighting up coin doors, plinths & V-apex without washing the top half
    add_area_light("V10_LowBounce", (0.0, -4.4, 0.26), (0.0, -0.45, 0.50), (0.58, 0.66, 1.0), 96.0, size=5.6, size_y=1.15, use_shadow=False)
    add_point_light("V10_CoinKissL", (-1.72, -1.20, 0.44), (1.0, 0.50, 0.16), 12.5, radius=0.45, use_shadow=False)
    add_point_light("V10_CoinKissR", (1.72, -1.20, 0.44), (0.14, 0.80, 1.0), 13.5, radius=0.45, use_shadow=False)
    add_point_light("V10_ApexKiss", (0.0, -1.08, 0.26), (0.86, 0.22, 0.92), 11.5, radius=0.50, use_shadow=False)

    # Procedural textures + 16-frame live CRT gameplay loops
    cab_tex = gen_arcade_cabinet_tex("GM_CabTex", size=512, seed=89)
    side_tex = _gm_gen_pro_side_art("GM_SideArt", w=256, h=512)
    v_tex = _gm_gen_v_strut_art("GM_VStrutArt", w=128, h=512)
    deck_tex = _gm_gen_deck_plate_tex("GM_DeckDecal", w=768, h=384)
    coin_tex = gen_coin_door_tex("GM_CoinDoor", w=256, h=384)
    crt_l_imgs = _gm_gen_crt_game_frames("GM_CRT_L", variant="shooter", frames=16, size=384)
    crt_r_imgs = _gm_gen_crt_game_frames("GM_CRT_R", variant="maze", frames=16, size=384)
    marq_l_tex = render_sign_texture(
        "GM_MarqL", "ARCADE", w=512, h=144,
        bg_rgb=(0.04, 0.02, 0.08), fg_rgb=(1.0, 0.66, 0.10),
        border_rgb=(1.0, 0.28, 0.04), glow_rgb=(1.0, 0.30, 0.04),
        pad_x=0.06, pad_y=0.20,
    )
    marq_r_tex = render_sign_texture(
        "GM_MarqR", "PLAY", w=512, h=144,
        bg_rgb=(0.02, 0.04, 0.12), fg_rgb=(0.18, 0.94, 1.0),
        border_rgb=(1.0, 0.14, 0.58), glow_rgb=(0.95, 0.18, 0.58),
        pad_x=0.13, pad_y=0.20,
    )

    # Distinct REAL material hierarchy (matte crinkle laminate vs brushed steel vs chrome vs glass)
    body_mat = _gm_add_ao_and_grain(make_textured_pbr_mat(
        "GM_CabBody", albedo_img=cab_tex["albedo"], rough_img=cab_tex["rough"],
        bump_img=cab_tex["bump"], bump_strength=0.45, metallic=0.12, coat=0.18, coat_roughness=0.28, uv_scale=(0.6, 0.6),
    ), ao_dist=0.42, ao_strength=0.78, grain_scale=110.0, grain_bump=0.08, grain_rough=0.0)
    deck_mat = _gm_add_ao_and_grain(make_pbr_mat(
        "GM_DeckSteel", (0.048, 0.052, 0.082), metallic=0.72, roughness=0.34, coat=0.28, coat_roughness=0.18,
    ), ao_dist=0.28, ao_strength=0.75, grain_scale=140.0, grain_bump=0.06, grain_rough=0.08)
    inlay_mat = _gm_add_ao_and_grain(make_pbr_mat(
        "GM_InlayMatte", (0.020, 0.022, 0.038), metallic=0.15, roughness=0.58, coat=0.12,
    ), ao_dist=0.25, ao_strength=0.75, grain_scale=160.0, grain_bump=0.05, grain_rough=0.08)
    gunmetal_mat = _gm_add_ao_and_grain(make_pbr_mat(
        "GM_Gunmetal", (0.145, 0.158, 0.215), metallic=0.92, roughness=0.26, coat=0.22,
    ), ao_dist=0.26, ao_strength=0.72, grain_scale=180.0, grain_bump=0.04, grain_rough=0.06)
    lower_steel_mat = _gm_add_ao_and_grain(make_pbr_mat(
        "V10_LowerSteel", (0.20, 0.22, 0.295), metallic=0.80, roughness=0.26, coat=0.26,
    ), ao_dist=0.24, ao_strength=0.56, grain_scale=175.0, grain_bump=0.04, grain_rough=0.06)
    housing_mat = _gm_add_ao_and_grain(make_pbr_mat(
        "GM_Housing", (0.028, 0.030, 0.046), metallic=0.55, roughness=0.36, coat=0.32,
    ), ao_dist=0.20, ao_strength=0.75, grain_scale=150.0, grain_bump=0.04, grain_rough=0.06)
    chrome_mat = make_pbr_mat("GM_Chrome", (0.94, 0.96, 1.0), metallic=1.0, roughness=0.05)
    void_mat = make_pbr_mat("GM_Void", (0.004, 0.005, 0.010), roughness=0.92)
    glass_mat = make_pbr_mat("GM_CRTGlass", (0.72, 0.88, 1.0), metallic=0.0, roughness=0.05, coat=0.88, coat_roughness=0.02, alpha=0.06)

    side_art_mat = make_textured_pbr_mat(
        "GM_SideArtMat", albedo_img=side_tex["albedo"], rough_img=side_tex["rough"],
        emit_img=side_tex["emit"], emission_strength=1.10, metallic=0.35, coat=0.32, extension="CLIP",
    )
    v_art_mat = _gm_add_ao_and_grain(make_textured_pbr_mat(
        "GM_VArtMat", albedo_img=v_tex["albedo"], emit_img=v_tex["emit"],
        emission_strength=1.0, roughness=0.44, metallic=0.42, extension="CLIP",
    ), ao_dist=0.30, ao_strength=0.65, grain_scale=120.0, grain_bump=0.04, grain_rough=0.06)
    deck_decal_mat = make_textured_pbr_mat(
        "GM_DeckDecalMat", albedo_img=deck_tex["albedo"], emit_img=deck_tex["emit"],
        emission_strength=0.95, roughness=0.38, coat=0.40, extension="CLIP",
    )
    coin_mat = _gm_add_ao_and_grain(make_textured_pbr_mat(
        "GM_CoinMat", albedo_img=coin_tex["albedo"], rough_img=coin_tex["rough"],
        bump_img=coin_tex["bump"], bump_strength=0.82, metallic=0.56, coat=0.18,
    ), ao_dist=0.20, ao_strength=0.52, grain_scale=180.0, grain_bump=0.04, grain_rough=0.0)

    # Dedicated Emission Color image swap (dark phosphor Base Color, zero stale GPU buffer risk)
    crt_l_mat, _, crt_l_bsdf = make_textured_pbr_mat(
        "GM_CRTL", albedo_img=None, base_color=(0.010, 0.010, 0.032),
        emit_img=crt_l_imgs[0], emission_strength=1.65, roughness=0.08, coat=0.65,
        extension="CLIP", return_controls=True,
    )
    crt_r_mat, _, crt_r_bsdf = make_textured_pbr_mat(
        "GM_CRTR", albedo_img=None, base_color=(0.010, 0.010, 0.032),
        emit_img=crt_r_imgs[0], emission_strength=1.65, roughness=0.08, coat=0.65,
        extension="CLIP", return_controls=True,
    )
    crt_l_tex_node = crt_l_mat.node_tree.nodes["TexEmit"]
    crt_r_tex_node = crt_r_mat.node_tree.nodes["TexEmit"]

    marq_l_mat, _, marq_l_bsdf = make_textured_pbr_mat(
        "GM_MarqLMat", albedo_img=marq_l_tex["albedo"], emit_img=marq_l_tex["emissive"],
        emission_strength=1.38, roughness=0.10, coat=0.92, return_controls=True,
    )
    marq_r_mat, _, marq_r_bsdf = make_textured_pbr_mat(
        "GM_MarqRMat", albedo_img=marq_r_tex["albedo"], emit_img=marq_r_tex["emissive"],
        emission_strength=1.38, roughness=0.10, coat=0.92, return_controls=True,
    )

    # Separate GRADIENT gas-neon materials for out-of-phase brightness swings + HueSat color shifts
    # (ColorRamp links stay 100% intact!)
    warm_stops = [
        (0.0, (1.0, 0.36, 0.02, 1.0)),
        (0.45, (1.0, 0.08, 0.42, 1.0)),
        (0.78, (0.58, 0.06, 1.0, 1.0)),
        (1.0, (0.0, 0.78, 1.0, 1.0)),
    ]
    cool_stops = [
        (0.0, (0.0, 0.78, 1.0, 1.0)),
        (0.42, (0.28, 0.14, 1.0, 1.0)),
        (0.76, (1.0, 0.08, 0.56, 1.0)),
        (1.0, (1.0, 0.54, 0.04, 1.0)),
    ]
    horiz_stops = [
        (0.0, (1.0, 0.36, 0.02, 1.0)),
        (0.32, (1.0, 0.06, 0.58, 1.0)),
        (0.68, (0.42, 0.10, 1.0, 1.0)),
        (1.0, (0.0, 0.80, 1.0, 1.0)),
    ]
    accent_stops = [
        (0.0, (0.04, 0.68, 1.0, 1.0)),
        (0.55, (0.98, 0.10, 0.60, 1.0)),
        (1.0, (1.0, 0.48, 0.06, 1.0)),
    ]
    g_cab_l_out = _gm_make_gradient_neon_mat("V6_NeonWarm", warm_stops, axis="Z", emit_strength=2.35)
    g_cab_l_in = _gm_make_gradient_neon_mat("V6_NeonCool", cool_stops, axis="Z", emit_strength=2.35)
    g_cab_r_out = _gm_make_gradient_neon_mat("GM_CabR_Out", cool_stops, axis="Z", emit_strength=2.35)
    g_cab_r_in = _gm_make_gradient_neon_mat("GM_CabR_In", warm_stops, axis="Z", emit_strength=2.35)
    g_v_out = _gm_make_gradient_neon_mat("GM_VNeon_Out", cool_stops, axis="Z", emit_strength=2.35)
    g_v_in = _gm_make_gradient_neon_mat("GM_VNeon_In", warm_stops, axis="Z", emit_strength=2.35)
    g_deck_top = _gm_make_gradient_neon_mat("V6_NeonHoriz", horiz_stops, axis="X", emit_strength=2.35)
    g_deck_bot = _gm_make_gradient_neon_mat("GM_Deck_Bot", warm_stops, axis="X", emit_strength=2.35)
    g_cab_deck_l = _gm_make_gradient_neon_mat("GM_CabDeck_L", horiz_stops, axis="X", emit_strength=2.35)
    g_cab_deck_r = _gm_make_gradient_neon_mat("GM_CabDeck_R", horiz_stops, axis="X", emit_strength=2.35)
    g_lip_strip = _gm_make_gradient_neon_mat("GM_LipStrip_Grad", horiz_stops, axis="X", emit_strength=2.35)
    g_accent = _gm_make_gradient_neon_mat("V6_NeonAccent", accent_stops, axis="Z", emit_strength=1.95)
    g_plinth_lr = _gm_make_gradient_neon_mat("V10_PlinthLR", [
        (0.0, (1.0, 0.42, 0.04, 1.0)),
        (0.5, (0.64, 0.16, 1.0, 1.0)),
        (1.0, (0.0, 0.80, 1.0, 1.0)),
    ], axis="X", emit_strength=1.55)
    g_plinth_rl = _gm_make_gradient_neon_mat("V10_PlinthRL", [
        (0.0, (0.0, 0.80, 1.0, 1.0)),
        (0.5, (0.96, 0.12, 0.60, 1.0)),
        (1.0, (1.0, 0.42, 0.04, 1.0)),
    ], axis="X", emit_strength=1.55)

    n_pin_amber = make_pbr_mat("GM_PinAmber", (1.0, 0.44, 0.04), emission_color=(1.0, 0.40, 0.02), emission_strength=3.2)
    n_cyan = make_pbr_mat("GM_CyanSolid", (0.0, 0.74, 1.0), emission_color=(0.0, 0.72, 1.0), emission_strength=2.2)
    n_mag = make_pbr_mat("GM_MagSolid", (1.0, 0.06, 0.58), emission_color=(1.0, 0.06, 0.58), emission_strength=2.2)
    n_amber = make_pbr_mat("GM_AmbSolid", (1.0, 0.42, 0.02), emission_color=(1.0, 0.38, 0.02), emission_strength=2.2)
    tb_ring_mat = make_pbr_mat("GM_TBRing", (0.0, 0.84, 1.0), emission_color=(0.0, 0.82, 1.0), emission_strength=2.2)
    roof_trim_l_mat = _gm_make_chase_bulb_mat("GM_RoofTrim_L", (1.0, 0.46, 0.04))
    roof_trim_r_mat = _gm_make_chase_bulb_mat("GM_RoofTrim_R", (0.02, 0.88, 1.0))
    chase_palette = (
        (0.02, 0.90, 1.0),   # cyan
        (1.0, 0.08, 0.62),   # magenta
        (1.0, 0.58, 0.02),   # amber
        (0.06, 1.0, 0.42),   # emerald
    )

    # Backlit translucent ruby glass joystick ball + saturated linear-RGB candy acrylic buttons
    ruby_ball = _gm_make_jewel_button_mat("GM_RubyBall", deep_rgb=(0.48, 0.008, 0.015), rim_rgb=(1.0, 0.14, 0.10), emit_center=0.06, emit_rim=1.05)
    btn_mats = {
        "red":    _gm_make_real_arcade_btn_mat("GM_BtnRed", (0.83, 0.008, 0.011), (1.0, 0.08, 0.10)),
        "amber":  _gm_make_real_arcade_btn_mat("GM_BtnAmb", (0.95, 0.42, 0.004), (1.0, 0.54, 0.04)),
        "blue":   _gm_make_real_arcade_btn_mat("GM_BtnBlu", (0.005, 0.15, 0.95), (0.06, 0.58, 1.0)),
        "green":  _gm_make_real_arcade_btn_mat("GM_BtnGrn", (0.005, 0.57, 0.055), (0.08, 0.92, 0.30)),
        "mag":    _gm_make_real_arcade_btn_mat("GM_BtnMag", (0.87, 0.014, 0.26), (1.0, 0.10, 0.52)),
        "orange": _gm_make_real_arcade_btn_mat("GM_BtnOrg", (0.95, 0.10, 0.003), (1.0, 0.30, 0.03)),
    }

    # ---- 1. Twin Giant Straight Industrial Arcade Cabinets ----
    cab_profile = [
        (-0.52, 0.00),
        (0.50, 0.00),
        (0.52, 0.08),
        (0.52, 2.40),
        (0.36, 2.52),
        (-0.62, 2.52),
        (-0.68, 2.18),
        (-0.52, 2.12),
        (-0.52, 1.44),
        (-0.86, 1.38),
        (-0.88, 1.18),
        (-0.54, 1.12),
        (-0.54, 0.08),
    ]
    outer_loop = [
        (-0.535, 0.08),
        (-0.535, 1.12),
        (-0.880, 1.18),
        (-0.860, 1.38),
        (-0.518, 1.44),
        (-0.518, 2.12),
        (-0.680, 2.18),
        (-0.618, 2.522),
        (0.360, 2.522),
    ]
    inner_loop = [
        (-0.468, 0.14),
        (-0.468, 1.08),
        (-0.785, 1.16),
        (-0.770, 1.34),
        (-0.448, 1.41),
        (-0.448, 2.09),
        (-0.598, 2.15),
        (-0.545, 2.45),
        (0.320, 2.45),
    ]

    cab_joy_l = None
    cab_joy_r = None
    cab_btns_l = []
    cab_btns_r = []
    ind_pill_mats = []
    marq_bulbs_l = []
    marq_bulbs_r = []
    side_pips_l = []
    side_pips_r = []
    low_bars_l = []
    low_bars_r = []

    for side, sx, marq_m, crt_m, n_out_l, n_out_r in (
        ("L", -1.24, marq_l_mat, crt_l_mat, g_cab_l_out, g_cab_l_in),
        ("R", 1.24, marq_r_mat, crt_r_mat, g_cab_r_in, g_cab_r_out),
    ):
        add_beveled_box(f"GM_Plinth_{side}", size=(1.00, 1.00, 0.10), location=(sx, 0.0, 0.05), bevel=0.016, mat=lower_steel_mat)
        add_beveled_box(f"V10_PlinthBarF_{side}", size=(0.90, 0.014, 0.013), location=(sx, -0.504, 0.050), bevel=0.003, mat=(g_plinth_lr if side == "L" else g_plinth_rl), visible_shadow=False)
        add_beveled_box(f"GM_CoreRear_{side}", size=(0.86, 0.80, 2.34), location=(sx, 0.10, 1.24), bevel=0.022, mat=body_mat, uv_scale=0.55)
        add_beveled_box(f"GM_LowerFront_{side}", size=(0.86, 0.22, 1.10), location=(sx, -0.39, 0.63), bevel=0.018, mat=body_mat, uv_scale=0.55)
        # Molded steel roof deck + recessed louvre panel
        add_beveled_box(f"GM_Roof_{side}", size=(1.02, 1.14, 0.09), location=(sx, -0.07, 2.475), bevel=0.022, mat=body_mat, uv_scale=0.55)
        add_beveled_box(f"GM_RoofSteel_{side}", size=(0.76, 0.72, 0.042), location=(sx, 0.02, 2.534), bevel=0.012, mat=gunmetal_mat, visible_shadow=False)
        for ri in range(4):
            add_beveled_box(f"GM_RoofVent_{side}_{ri}", size=(0.56, 0.045, 0.016), location=(sx, -0.14 + ri * 0.11, 2.556), bevel=0.004, mat=void_mat, visible_shadow=False)
        add_beveled_box(f"GM_RoofTrim_{side}", size=(0.68, 0.018, 0.012), location=(sx, -0.35, 2.548), bevel=0.003, mat=(roof_trim_l_mat if side == "L" else roof_trim_r_mat), visible_shadow=False)

        # Thick beveled cheeks + slim precision recessed gradient neon trims
        for ch_name, ch_dx, n_core in (
            ("Out", -0.475, n_out_l),
            ("In", 0.475, n_out_r),
        ):
            cx = sx + ch_dx
            _gm_extrude_profile_yz(f"GM_Cheek_{side}_{ch_name}", cab_profile, cx, width=0.092, bevel=0.020, segments=2, mat=body_mat, uv_scale=0.52)
            out_dir = -0.048 if ch_dx < 0 else 0.048
            _gm_add_slim_neon_channel(
                f"GM_TrimOut_{side}_{ch_name}", [(cx + out_dir * 0.48, y, z) for y, z in outer_loop],
                ch_r=0.020, core_r=0.0115, ch_mat=gunmetal_mat, core_mat=n_core,
                n_off=(out_dir * 0.24, -0.014, 0.0),
            )
            _gm_add_slim_neon_channel(
                f"GM_TrimIn_{side}_{ch_name}", [(cx + out_dir * 0.90, y, z) for y, z in inner_loop],
                ch_r=0.014, core_r=0.008, ch_mat=housing_mat, core_mat=g_accent,
                n_off=(out_dir * 0.18, -0.008, 0.0),
            )

        # High-density industrial brushed side-art panel + chrome bolts
        side_x = sx + (-0.526 if side == "L" else 0.526)
        rot_z = math.radians(-90) if side == "L" else math.radians(90)
        add_textured_quad(f"GM_SideArt_{side}", width=0.80, height=1.84, location=(side_x, 0.06, 1.07), rotation=(0, 0, rot_z), mat=side_art_mat)
        for by in (-0.34, 0.42):
            for bz in (0.18, 1.15, 2.24):
                add_cylinder(f"GM_Bolt_{side}_{int(by*10)}_{int(bz*10)}", radius=0.018, depth=0.018, segs=10, location=(side_x, by, bz), rotation=(0, math.radians(90), 0), bevel=0.004, mat=chrome_mat, visible_shadow=False)

        # Overhanging glowing Marquee Bay + socketed crown chase bulbs + speaker grille
        add_beveled_box(f"GM_MarqBack_{side}", size=(0.86, 0.16, 0.28), location=(sx, -0.52, 2.33), bevel=0.010, mat=housing_mat)
        add_beveled_box(f"GM_MarqTop_{side}", size=(0.88, 0.16, 0.036), location=(sx, -0.62, 2.475), bevel=0.008, mat=gunmetal_mat)
        add_beveled_box(f"GM_MarqBot_{side}", size=(0.88, 0.16, 0.038), location=(sx, -0.58, 2.185), bevel=0.008, mat=gunmetal_mat)
        add_textured_quad(f"GM_MarqFace_{side}", width=0.82, height=0.25, location=(sx, -0.608, 2.33), rotation=(math.radians(-8), 0, 0), mat=marq_m)
        for bi, bdx in enumerate((-0.35, -0.21, -0.07, 0.07, 0.21, 0.35)):
            col = chase_palette[(bi + (0 if side == "L" else 2)) % 4]
            bmat = _gm_make_chase_bulb_mat(f"GM_MBulb_{side}_{bi}", col)
            add_cylinder(f"GM_MBulbSock_{side}_{bi}", radius=0.026, depth=0.018, segs=16, location=(sx + bdx, -0.704, 2.475), rotation=(math.radians(90), 0, 0), bevel=0.004, mat=gunmetal_mat, visible_shadow=False)
            add_sphere(f"GM_MBulbLens_{side}_{bi}", radius=0.021, u_segs=14, v_segs=10, location=(sx + bdx, -0.713, 2.475), scale=(1.0, 0.72, 1.0), mat=bmat, visible_shadow=False)
            (marq_bulbs_l if side == "L" else marq_bulbs_r).append(bmat)
        add_beveled_box(f"GM_SpeakerPanel_{side}", size=(0.82, 0.10, 0.095), location=(sx, -0.50, 2.125), bevel=0.008, mat=gunmetal_mat)
        for sp_i in range(11):
            sp_x = sx - 0.31 + sp_i * 0.062
            add_beveled_box(f"GM_SpSlot_{side}_{sp_i}", size=(0.022, 0.032, 0.056), location=(sp_x, -0.546, 2.125), bevel=0.003, mat=void_mat, visible_shadow=False)

        # Deep unobstructed CRT monitor bay
        add_beveled_box(f"GM_CRTShelf_{side}", size=(0.86, 0.28, 0.05), location=(sx, -0.44, 1.48), bevel=0.010, mat=housing_mat)
        bz_piv = add_empty(f"GM_CRTPiv_{side}", location=(sx, -0.45, 1.78), rotation=(math.radians(-12), 0, 0))
        add_beveled_box(f"GM_CRTBack_{side}", size=(0.84, 0.05, 0.56), location=(0.0, 0.045, 0.0), bevel=0.010, mat=housing_mat, parent=bz_piv)
        add_beveled_box(f"GM_CRTBezelT_{side}", size=(0.85, 0.09, 0.056), location=(0.0, 0.0, 0.275), bevel=0.010, mat=gunmetal_mat, parent=bz_piv)
        add_beveled_box(f"GM_CRTBezelB_{side}", size=(0.85, 0.09, 0.056), location=(0.0, 0.0, -0.275), bevel=0.010, mat=gunmetal_mat, parent=bz_piv)
        add_beveled_box(f"GM_CRTBezelL_{side}", size=(0.056, 0.09, 0.58), location=(-0.395, 0.0, 0.0), bevel=0.010, mat=gunmetal_mat, parent=bz_piv)
        add_beveled_box(f"GM_CRTBezelR_{side}", size=(0.056, 0.09, 0.58), location=(0.395, 0.0, 0.0), bevel=0.010, mat=gunmetal_mat, parent=bz_piv)
        add_textured_quad(f"GM_CRTScreen_{side}", width=0.74, height=0.51, location=(0.0, 0.018, 0.0), mat=crt_m, parent=bz_piv)
        add_textured_quad(f"GM_CRTGlass_{side}", width=0.74, height=0.51, location=(0.0, -0.018, 0.0), mat=glass_mat, parent=bz_piv, visible_shadow=False)

        # Jutting Cabinet Steel Control Deck + stationary washer/ring + pivoting shaft/ruby ball
        cab_dp = add_empty(f"GM_CabDeckPiv_{side}", location=(sx, -0.68, 1.29), rotation=(math.radians(17), 0, 0))
        add_beveled_box(f"GM_CabDeck_{side}", size=(0.88, 0.44, 0.16), bevel=0.024, mat=deck_mat, parent=cab_dp)
        add_beveled_box(f"GM_CabPlate_{side}", size=(0.78, 0.36, 0.022), location=(0, -0.01, 0.075), bevel=0.006, mat=inlay_mat, parent=cab_dp)
        add_beveled_box(f"GM_CabDeckNeon_{side}", size=(0.84, 0.018, 0.018), location=(0, -0.220, 0.012), bevel=0.004, mat=(g_cab_deck_l if side == "L" else g_cab_deck_r), parent=cab_dp, visible_shadow=False)
        jp = _gm_add_joystick(f"CabJoy_{side}", (-0.24, -0.03, 0.088), (0, 0, 0), 0.068, 0.18, housing_mat, chrome_mat, ruby_ball, ring_mat=(n_amber if side == "L" else n_cyan), parent=cab_dp)
        if side == "L":
            cab_joy_l = jp
        else:
            cab_joy_r = jp

        if side == "L":
            # ARCADE (Space Shooter): staggered 3-button warm fire arc + twin 1P/2P pills + 1 safety toggle
            shooter_btns = (
                (0.03, -0.075, 0.048, "red"),
                (0.165, -0.005, 0.042, "orange"),
                (0.285, -0.075, 0.042, "amber"),
            )
            for bi, (bx_c, by_c, br_c, bkey) in enumerate(shooter_btns):
                cap, hmat = _gm_add_jewel_btn(f"GM_CB_L_{bi}", (bx_c, by_c, 0.086), (0, 0, 0), br_c, housing_mat, chrome_mat, btn_mats[bkey], parent=cab_dp)
                cab_btns_l.append((cap, hmat, cap.location.copy()))
            ind_flange, _ = _gm_get_collar_mats()
            for si, (sdx, lin_c, glow_c) in enumerate((
                (0.115, (0.94, 0.36, 0.004), (1.0, 0.50, 0.04)),
                (0.230, (0.83, 0.010, 0.015), (1.0, 0.12, 0.14)),
            )):
                pm = make_pbr_mat(f"GM_LPill_{si}", lin_c, roughness=0.14, coat=0.90, coat_roughness=0.03, emission_color=glow_c, emission_strength=0.45)
                add_beveled_box(f"GM_LPillCol_{si}", size=(0.074, 0.046, 0.016), location=(sdx, 0.112, 0.092), bevel=0.005, mat=ind_flange, parent=cab_dp, visible_shadow=True)
                add_beveled_box(f"GM_LPillCap_{si}", size=(0.056, 0.030, 0.022), location=(sdx, 0.112, 0.102), bevel=0.005, mat=pm, parent=cab_dp, visible_shadow=True)
                ind_pill_mats.append((pm, 0.45))
            add_cylinder("GM_CabSWBase_L", radius=0.020, depth=0.018, segs=14, location=(-0.05, 0.115, 0.093), bevel=0.003, mat=chrome_mat, parent=cab_dp, visible_shadow=False)
            add_cylinder("GM_CabSWTop_L", radius=0.007, depth=0.050, segs=12, location=(-0.05, 0.115, 0.120), rotation=(math.radians(-20), 0, 0), mat=chrome_mat, parent=cab_dp, visible_shadow=False)
        else:
            # PLAY (Cyber-Maze): recessed pearl-cyan arcade trackball + 3 buttons + rotary dial
            tb_flange, tb_well = _gm_get_collar_mats()
            tb_mat = make_pbr_mat("GM_Trackball", (0.72, 0.84, 0.96), metallic=0.04, roughness=0.07, coat=1.0, coat_roughness=0.02)
            tb_piv = add_empty("GM_TBPiv", location=(0.03, -0.025, 0.086), parent=cab_dp)
            add_cylinder("GM_TBBezel", radius=0.084, depth=0.022, segs=32, location=(0, 0, 0.008), bevel=0.007, mat=tb_flange, parent=tb_piv, visible_shadow=True)
            add_cylinder("GM_TBWell", radius=0.068, depth=0.014, segs=28, location=(0, 0, 0.015), mat=tb_well, parent=tb_piv, visible_shadow=False)
            add_torus("GM_TBGlow", major_r=0.070, minor_r=0.0055, major_segs=32, minor_segs=10, location=(0, 0, 0.021), mat=tb_ring_mat, parent=tb_piv, visible_shadow=False)
            add_sphere("GM_TBBall", radius=0.060, u_segs=28, v_segs=18, location=(0, 0, 0.006), mat=tb_mat, parent=tb_piv, visible_shadow=True)

            maze_btns = (
                (0.205, -0.082, 0.044, "blue"),
                (0.285, 0.022, 0.044, "green"),
                (0.170, 0.095, 0.032, "mag"),
            )
            for bi, (bx_c, by_c, br_c, bkey) in enumerate(maze_btns):
                cap, hmat = _gm_add_jewel_btn(f"GM_CB_R_{bi}", (bx_c, by_c, 0.086), (0, 0, 0), br_c, housing_mat, chrome_mat, btn_mats[bkey], parent=cab_dp)
                cab_btns_r.append((cap, hmat, cap.location.copy(), 0.010 if bkey == "mag" else 0.013))
            add_cylinder("GM_RDialBase", radius=0.028, depth=0.022, segs=20, location=(-0.06, 0.115, 0.094), bevel=0.004, mat=gunmetal_mat, parent=cab_dp, visible_shadow=True)
            add_torus("GM_RDialGlow", major_r=0.030, minor_r=0.0045, major_segs=24, minor_segs=8, location=(-0.06, 0.115, 0.089), mat=n_mag, parent=cab_dp, visible_shadow=False)
            add_cylinder("GM_RDialCap", radius=0.018, depth=0.020, segs=16, location=(-0.06, 0.115, 0.110), bevel=0.004, mat=chrome_mat, parent=cab_dp, visible_shadow=False)

        # REAL 3D Cast-Steel Coin Door
        add_beveled_box(f"GM_CoinFrame_{side}", size=(0.56, 0.07, 0.78), location=(sx, -0.495, 0.54), bevel=0.016, mat=lower_steel_mat)
        add_beveled_box(f"GM_CoinInner_{side}", size=(0.48, 0.04, 0.70), location=(sx, -0.514, 0.54), bevel=0.008, mat=housing_mat)
        add_textured_quad(f"GM_CoinFace_{side}", width=0.45, height=0.67, location=(sx, -0.536, 0.54), mat=coin_mat)
        for ci, cdx in enumerate((-0.11, 0.02)):
            add_beveled_box(f"GM_CoinBezel_{side}_{ci}", size=(0.088, 0.030, 0.145), location=(sx + cdx, -0.544, 0.67), bevel=0.007, mat=lower_steel_mat, visible_shadow=False)
            add_beveled_box(f"GM_CoinSlit_{side}_{ci}", size=(0.014, 0.018, 0.068), location=(sx + cdx, -0.556, 0.692), bevel=0.002, mat=void_mat, visible_shadow=False)
            add_sphere(f"GM_CoinPin_{side}_{ci}", radius=0.010, u_segs=10, v_segs=8, location=(sx + cdx, -0.558, 0.630), scale=(1.0, 0.55, 1.0), mat=n_pin_amber, visible_shadow=False)
        add_cylinder(f"GM_CoinLock_{side}", radius=0.024, depth=0.024, segs=18, location=(sx + 0.135, -0.544, 0.68), rotation=(math.radians(90), 0, 0), bevel=0.004, mat=chrome_mat, visible_shadow=False)
        add_beveled_box(f"GM_CoinHatch_{side}", size=(0.18, 0.026, 0.15), location=(sx - 0.065, -0.544, 0.39), bevel=0.005, mat=lower_steel_mat, visible_shadow=False)
        add_beveled_box(f"GM_CoinHatchIn_{side}", size=(0.14, 0.018, 0.11), location=(sx - 0.065, -0.550, 0.39), bevel=0.003, mat=void_mat, visible_shadow=False)
        add_beveled_box(f"GM_CoinFlapLip_{side}", size=(0.14, 0.022, 0.014), location=(sx - 0.065, -0.556, 0.440), bevel=0.003, mat=chrome_mat, visible_shadow=False)
        for rx_b in (-0.24, 0.24):
            for rz_b in (0.19, 0.89):
                add_cylinder(f"GM_CRivet_{side}_{int(rx_b*100)}_{int(rz_b*100)}", radius=0.014, depth=0.016, segs=10, location=(sx + rx_b, -0.530, rz_b), rotation=(math.radians(90), 0, 0), bevel=0.003, mat=chrome_mat, visible_shadow=False)
        # Lower outer vertical trim chase pips (4 per cabinet, dark gunmetal sockets)
        pip_x = sx + (-0.365 if side == "L" else 0.365)
        for pi, pz in enumerate((0.24, 0.46, 0.68, 0.90)):
            pcol = chase_palette[(pi + (0 if side == "L" else 1)) % 4]
            pmat = _gm_make_chase_bulb_mat(f"GM_SidePip_{side}_{pi}", pcol)
            add_beveled_box(f"GM_SidePipSock_{side}_{pi}", size=(0.066, 0.018, 0.036), location=(pip_x, -0.508, pz), bevel=0.004, mat=gunmetal_mat, visible_shadow=False)
            add_beveled_box(f"GM_SidePipLens_{side}_{pi}", size=(0.048, 0.018, 0.022), location=(pip_x, -0.517, pz), bevel=0.004, mat=pmat, visible_shadow=False)
            (side_pips_l if side == "L" else side_pips_r).append(pmat)
        # Inner kickplate equalizer chase bars (4 distinct materials per side)
        bar_cols = ((0.02, 0.90, 1.0), (0.02, 0.90, 1.0), (1.0, 0.08, 0.62), (1.0, 0.58, 0.02))
        for bar_i in range(4):
            bz = 0.24 + bar_i * 0.060
            bm_bar = _gm_make_chase_bulb_mat(f"GM_LowBarMat_{side}_{bar_i}", bar_cols[bar_i])
            add_beveled_box(f"GM_LowBar_{side}_{bar_i}", size=(0.095, 0.014, 0.012), location=(sx + (0.37 if side == "L" else -0.37), -0.525, bz), bevel=0.003, mat=bm_bar, visible_shadow=False)
            (low_bars_l if side == "L" else low_bars_r).append(bm_bar)

    # ---- 2. Straight Architectural Steel V-Frame with Gussets, Chase Pips & Slim Gradient Neon ----
    v_top_l, v_bot_l = (-0.76, 0.04, 2.24), (-0.16, 0.04, 0.34)
    v_top_r, v_bot_r = (0.76, 0.04, 2.24), (0.16, 0.04, 0.34)
    v_pips_l = []
    v_pips_r = []
    for side, p0, p1 in (("L", v_top_l, v_bot_l), ("R", v_top_r, v_bot_r)):
        v0, v1 = Vector(p0), Vector(p1)
        mid = (v0 + v1) * 0.5
        d = v1 - v0
        ang_y = math.atan2(d.x, -d.z)
        add_beveled_box(f"GM_VStrut_{side}", size=(0.24, 0.50, d.length + 0.16), location=mid, rotation=(0, -ang_y, 0), bevel=0.028, segments=2, mat=body_mat)
        add_textured_quad(f"GM_VArt_{side}", width=0.16, height=d.length * 0.88, location=(mid.x, mid.y - 0.256, mid.z), rotation=(0, -ang_y, 0), mat=v_art_mat)
        for pi, t_p in enumerate((0.12, 0.26, 0.40, 0.54)):
            pt = v0.lerp(v1, t_p)
            pcol = chase_palette[(pi + (1 if side == "L" else 3)) % 4]
            pmat = _gm_make_chase_bulb_mat(f"GM_VPip_{side}_{pi}", pcol)
            add_beveled_box(f"GM_VPipSock_{side}_{pi}", size=(0.086, 0.018, 0.040), location=(pt.x, -0.222, pt.z), rotation=(0, -ang_y, 0), bevel=0.004, mat=gunmetal_mat, visible_shadow=False)
            add_beveled_box(f"GM_VPipLens_{side}_{pi}", size=(0.066, 0.018, 0.024), location=(pt.x, -0.232, pt.z), rotation=(0, -ang_y, 0), bevel=0.004, mat=pmat, visible_shadow=False)
            (v_pips_l if side == "L" else v_pips_r).append(pmat)
        gx = -0.78 if side == "L" else 0.78
        add_beveled_box(f"GM_VGusset_{side}", size=(0.18, 0.56, 0.28), location=(gx, 0.04, 2.18), bevel=0.022, mat=gunmetal_mat)
    add_beveled_box("GM_VApexCap", size=(0.48, 0.50, 0.24), location=(0.0, 0.04, 0.34), bevel=0.028, segments=2, mat=lower_steel_mat)

    v_front_out = [(-0.80, -0.22, 2.30), (-0.18, -0.22, 0.28), (0.18, -0.22, 0.28), (0.80, -0.22, 2.30)]
    v_front_in = [(-0.68, -0.23, 2.28), (-0.12, -0.23, 0.42), (0.12, -0.23, 0.42), (0.68, -0.23, 2.28)]
    _gm_add_slim_neon_channel("GM_VNeonOut", v_front_out, ch_r=0.022, core_r=0.0125, ch_mat=gunmetal_mat, core_mat=g_v_out, n_off=(0, -0.014, 0))
    _gm_add_slim_neon_channel("GM_VNeonIn", v_front_in, ch_r=0.018, core_r=0.010, ch_mat=housing_mat, core_mat=g_v_in, n_off=(0, -0.012, 0))
    v_rear = [(-0.78, 0.28, 2.28), (-0.17, 0.28, 0.30), (0.17, 0.28, 0.30), (0.78, 0.28, 2.28)]
    add_tube_along_points("GM_VNeonRear", v_rear, radius=0.012, sides=10, mat=g_accent, visible_shadow=False)

    # ---- 3. Sleek Heavy Brushed-Steel Hex Command Console ----
    deck_piv = add_empty("GM_CenterDeckPiv", location=(0.0, -0.64, 0.94), rotation=(math.radians(18), 0, 0))
    _, rim_xy = _gm_build_hex_deck("GM_CenterDeckHull", w_back=1.60, w_front=1.18, depth_b=0.34, depth_f=0.34, height=0.26, bevel=0.030, mat=deck_mat, parent=deck_piv)
    plate_obj, plate_pts = _gm_build_hex_deck("GM_CenterDeckPlate", w_back=1.46, w_front=1.06, depth_b=0.28, depth_f=0.28, height=0.030, bevel=0.008, mat=inlay_mat, parent=deck_piv)
    plate_obj.location.z = 0.124
    _gm_add_hex_decal("GM_DeckDecal", plate_pts, z_top=0.1415, x_min=-0.73, x_max=0.73, y_min=-0.28, y_max=0.28, mat=deck_decal_mat, parent=deck_piv)

    rim_top = [(x * 1.005, y * 1.008, 0.102) for x, y in rim_xy]
    rim_bot = [(x * 1.005, y * 1.008, -0.088) for x, y in rim_xy]
    add_tube_along_points("GM_DeckNeonTop", rim_top, radius=0.0125, sides=10, closed=True, mat=g_deck_top, parent=deck_piv, visible_shadow=False)
    add_tube_along_points("GM_DeckNeonBot", rim_bot, radius=0.0110, sides=10, closed=True, mat=g_deck_bot, parent=deck_piv, visible_shadow=False)

    for sx_s in (-0.52, 0.52):
        add_beveled_box(f"GM_DeckSupport_{sx_s:.2f}", size=(0.14, 0.52, 0.16), location=(sx_s, 0.42, -0.06), bevel=0.018, mat=gunmetal_mat, parent=deck_piv)

    # HERO Oversized Wet Ruby-Glass Ball-Top Joystick (stationary base, pivoting shaft/ball)
    hero_joy = _gm_add_joystick("HeroJoy", (-0.43, -0.02, 0.148), (0, 0, 0), 0.106, 0.28, housing_mat, chrome_mat, ruby_ball, ring_mat=g_cab_l_in, parent=deck_piv)

    # Center Machined Steel Switch & Dial Bank
    add_beveled_box("GM_SwitchPanel", size=(0.42, 0.34, 0.028), location=(0.0, -0.01, 0.148), bevel=0.006, mat=gunmetal_mat, parent=deck_piv, visible_shadow=False)
    for ti, (tx, tilt, tmat) in enumerate((
        (-0.13, -24, n_cyan),
        (0.0, 22, n_mag),
        (0.13, -24, n_amber),
    )):
        add_cylinder(f"GM_TogBase_{ti}", radius=0.026, depth=0.024, segs=16, location=(tx, 0.075, 0.168), bevel=0.004, mat=chrome_mat, parent=deck_piv, visible_shadow=False)
        add_cylinder(f"GM_TogLever_{ti}", radius=0.0085, depth=0.098, segs=12, location=(tx, 0.075, 0.212), rotation=(math.radians(tilt), 0, 0), mat=chrome_mat, parent=deck_piv, visible_shadow=False)
        add_sphere(f"GM_TogTip_{ti}", radius=0.015, u_segs=12, v_segs=10, location=(tx, 0.075 - math.sin(math.radians(tilt)) * 0.044, 0.256), mat=tmat, parent=deck_piv, visible_shadow=False)
    add_cylinder("GM_DialBase", radius=0.054, depth=0.032, segs=24, location=(0.0, -0.030, 0.172), bevel=0.006, mat=housing_mat, parent=deck_piv, visible_shadow=False)
    add_torus("GM_DialGlow", major_r=0.058, minor_r=0.0085, major_segs=32, minor_segs=10, location=(0.0, -0.030, 0.164), mat=n_amber, parent=deck_piv, visible_shadow=False)
    add_cylinder("GM_DialCap", radius=0.036, depth=0.026, segs=22, location=(0.0, -0.030, 0.194), bevel=0.005, mat=chrome_mat, parent=deck_piv, visible_shadow=False)
    for si, (sx_b, lin_c, glow_c) in enumerate((
        (-0.115, (0.94, 0.36, 0.004), (1.0, 0.50, 0.04)),
        (0.115, (0.005, 0.56, 0.94), (0.06, 0.84, 1.0)),
    )):
        ind_cap = make_pbr_mat(f"GM_IndCap_{si}", lin_c, roughness=0.12, coat=0.92, coat_roughness=0.03, emission_color=glow_c, emission_strength=0.45)
        ind_flange, _ = _gm_get_collar_mats()
        add_beveled_box(f"GM_DeckIndCol_{si}", size=(0.092, 0.060, 0.018), location=(sx_b, -0.118, 0.165), bevel=0.006, mat=ind_flange, parent=deck_piv, visible_shadow=True)
        add_beveled_box(f"GM_DeckInd_{si}", size=(0.072, 0.040, 0.028), location=(sx_b, -0.118, 0.178), bevel=0.007, segments=2, mat=ind_cap, parent=deck_piv, visible_shadow=True)
        ind_pill_mats.append((ind_cap, 0.45))
    for li, (lx, lmat) in enumerate(((-0.15, n_amber), (-0.09, n_cyan), (0.09, n_mag), (0.15, n_amber))):
        add_sphere(f"GM_TinyLED_{li}", radius=0.010, u_segs=10, v_segs=8, location=(lx, -0.030, 0.168), mat=lmat, parent=deck_piv, visible_shadow=False)

    # RIGHT 4 Jewel-Like Translucent Candy Acrylic Buttons
    hero_btns = []
    for bi, (bx, by, bkey) in enumerate((
        (0.312, -0.010, "red"),
        (0.430, 0.096, "amber"),
        (0.430, -0.116, "blue"),
        (0.548, -0.010, "green"),
    )):
        cap, hmat = _gm_add_jewel_btn(f"GM_HBtn_{bi}", (bx, by, 0.142), (0, 0, 0), 0.058, housing_mat, chrome_mat, btn_mats[bkey], parent=deck_piv)
        hero_btns.append((cap, hmat, cap.location.copy()))

    # Front vertical lip slim strip + recessed blinking status diodes
    add_beveled_box("GM_LipStrip", size=(0.94, 0.014, 0.014), location=(0.0, -0.342, 0.0), bevel=0.003, mat=g_lip_strip, parent=deck_piv, visible_shadow=False)
    lip_led_mats = [
        _gm_make_chase_bulb_mat("GM_LipLEDMat_0", (1.0, 0.50, 0.02)),
        _gm_make_chase_bulb_mat("GM_LipLEDMat_1", (0.02, 0.90, 1.0)),
        _gm_make_chase_bulb_mat("GM_LipLEDMat_2", (1.0, 0.08, 0.62)),
    ]
    for li, lx in enumerate((-0.38, 0.0, 0.38)):
        add_beveled_box(f"GM_LipLED_{li}", size=(0.082 if li == 1 else 0.048, 0.024, 0.028), location=(lx, -0.345, 0.0), bevel=0.005, mat=lip_led_mats[li], parent=deck_piv, visible_shadow=False)

    def animate(theta):
        # 1. Swap live 16-frame CRT gameplay textures (exact 2pi-periodic wrap)
        frame_idx = int(round((theta / (2.0 * math.pi)) * 16.0)) % 16
        crt_l_tex_node.image = crt_l_imgs[frame_idx]
        crt_r_tex_node.image = crt_r_imgs[frame_idx]

        # 2. Strong alternating marquee & CRT pulse (exact 2pi-periodic integer harmonics)
        wave_a = 0.5 + 0.5 * math.sin(2.0 * theta)
        wave_b = 0.5 + 0.5 * math.sin(2.0 * theta + math.pi)
        marq_l_bsdf.inputs["Emission Strength"].default_value = 1.0 + 1.6 * wave_a
        marq_r_bsdf.inputs["Emission Strength"].default_value = 1.0 + 1.6 * wave_b
        crt_l_bsdf.inputs["Emission Strength"].default_value = 1.56 + 0.24 * wave_a
        crt_r_bsdf.inputs["Emission Strength"].default_value = 1.56 + 0.24 * wave_b

        # 3. Hue-shifting & strongly alternating exterior gradient neon rails (0.75 <-> 4.6)
        #    ColorRamp links remain 100% untouched via HueSat + Emission Strength!
        _gm_set_neon_hue_and_strength(g_cab_l_out, 0.5 + 0.14 * math.sin(theta), 0.75 + 3.85 * wave_a)
        _gm_set_neon_hue_and_strength(g_cab_l_in, 0.5 + 0.14 * math.sin(theta + 1.57), 0.75 + 3.85 * wave_b)
        _gm_set_neon_hue_and_strength(g_cab_r_out, 0.5 + 0.14 * math.sin(theta + 3.14), 0.75 + 3.85 * wave_b)
        _gm_set_neon_hue_and_strength(g_cab_r_in, 0.5 + 0.14 * math.sin(theta + 4.71), 0.75 + 3.85 * wave_a)
        _gm_set_neon_hue_and_strength(g_v_out, 0.5 + 0.14 * math.sin(theta + 0.8), 0.75 + 3.85 * wave_a)
        _gm_set_neon_hue_and_strength(g_v_in, 0.5 + 0.14 * math.sin(theta + 3.94), 0.75 + 3.85 * wave_b)
        _gm_set_neon_hue_and_strength(g_deck_top, 0.5 + 0.14 * math.sin(theta + 1.2), 0.75 + 3.85 * wave_a)
        _gm_set_neon_hue_and_strength(g_deck_bot, 0.5 + 0.14 * math.sin(theta + 4.34), 0.75 + 3.85 * wave_b)
        _gm_set_neon_hue_and_strength(g_cab_deck_l, 0.5 + 0.14 * math.sin(theta + 0.5), 0.75 + 3.85 * wave_a)
        _gm_set_neon_hue_and_strength(g_cab_deck_r, 0.5 + 0.14 * math.sin(theta + 3.64), 0.75 + 3.85 * wave_b)
        _gm_set_neon_hue_and_strength(g_lip_strip, 0.5 + 0.14 * math.sin(theta + 2.1), 0.75 + 3.85 * wave_a)
        _gm_set_neon_hue_and_strength(g_accent, 0.5 + 0.14 * math.sin(theta + 2.6), 0.75 + 3.85 * wave_b)
        _gm_set_neon_hue_and_strength(g_plinth_lr, 0.5 + 0.14 * math.sin(theta), 0.75 + 3.85 * wave_a)
        _gm_set_neon_hue_and_strength(g_plinth_rl, 0.5 + 0.14 * math.sin(theta + 3.14), 0.75 + 3.85 * wave_b)

        # 4. Physical socketed exterior LED chase bulbs (sharp 4-phase chase: 0.12 OFF <-> 5.2 ON)
        def _chase(idx, phase_off=0.0, rev=False):
            sgn = -1.0 if not rev else 1.0
            return (0.5 + 0.5 * math.sin(2.0 * theta + sgn * idx * (math.pi * 0.5) + phase_off)) ** 3

        for bi, bmat in enumerate(marq_bulbs_l):
            set_emission_strength(bmat, 0.12 + 5.08 * _chase(bi, 0.0, rev=False))
        for bi, bmat in enumerate(marq_bulbs_r):
            set_emission_strength(bmat, 0.12 + 5.08 * _chase(bi, math.pi, rev=True))
        for pi, pmat in enumerate(side_pips_l):
            set_emission_strength(pmat, 0.12 + 5.08 * _chase(pi, 0.4, rev=False))
        for pi, pmat in enumerate(side_pips_r):
            set_emission_strength(pmat, 0.12 + 5.08 * _chase(pi, 0.4 + math.pi, rev=True))
        for pi, pmat in enumerate(v_pips_l):
            set_emission_strength(pmat, 0.12 + 5.08 * _chase(pi, 1.1, rev=False))
        for pi, pmat in enumerate(v_pips_r):
            set_emission_strength(pmat, 0.12 + 5.08 * _chase(pi, 1.1 + math.pi, rev=False))

        # 5. Bouncing kickplate equalizer chase bars (0.12 <-> 5.0) & crisp blinking strips/LEDs/pills
        for bi, bmat in enumerate(low_bars_l):
            set_emission_strength(bmat, 0.12 + 4.88 * _chase(bi, 0.0, rev=False))
        for bi, bmat in enumerate(low_bars_r):
            set_emission_strength(bmat, 0.12 + 4.88 * _chase(bi, math.pi, rev=True))
        set_emission_strength(roof_trim_l_mat, 0.15 + 4.85 * (wave_a ** 2))
        set_emission_strength(roof_trim_r_mat, 0.15 + 4.85 * (wave_b ** 2))
        for li, lmat in enumerate(lip_led_mats):
            set_emission_strength(lmat, 0.15 + 4.85 * _chase(li, 0.6, rev=False))

        set_emission_strength(n_cyan, 0.85 + 3.15 * wave_a)
        set_emission_strength(n_mag, 0.85 + 3.15 * wave_b)
        set_emission_strength(n_amber, 0.85 + 3.15 * (0.5 + 0.5 * math.sin(2.0 * theta + 1.1)))
        set_emission_strength(n_pin_amber, 1.4 + 3.2 * (0.5 + 0.5 * math.sin(4.0 * theta)))
        set_emission_strength(tb_ring_mat, 1.2 + 2.8 * wave_a)
        for pi, (pm, _base_e) in enumerate(ind_pill_mats):
            p_blink = (0.5 + 0.5 * math.sin(2.0 * theta + pi * math.pi)) ** 2
            set_emission_strength(pm, 0.08 + 2.72 * p_blink)

        # 3. Sync left shooter joystick X tilt to ship horizontal velocity (cos(theta)) + FIRE button beats
        cab_joy_l.rotation_euler = Euler((math.radians(5.0) * math.sin(2.0 * theta), math.radians(16.0) * math.cos(theta), 0.0), "XYZ")
        fire_press = max(0.0, math.cos(4.0 * theta)) ** 2
        cap0, hmat0, bp0 = cab_btns_l[0]
        cap0.location = Vector((bp0.x, bp0.y, bp0.z - 0.015 * fire_press))
        if hmat0 is not None:
            set_emission_strength(hmat0, 1.55 + 1.35 * fire_press)
        for bi in (1, 2):
            cap_i, hmat_i, bp_i = cab_btns_l[bi]
            p = max(0.0, math.sin(2.0 * theta + bi * 1.7)) ** 2
            cap_i.location = Vector((bp_i.x, bp_i.y, bp_i.z - 0.013 * p))
            if hmat_i is not None:
                set_emission_strength(hmat_i, 1.55 + 1.15 * p)

        # 4. Sync right maze joystick wobble & button presses to cyber-runner movement/turns
        cab_joy_r.rotation_euler = Euler((math.radians(12.0) * math.sin(theta - 0.6), math.radians(14.0) * math.cos(theta - 0.6), 0.0), "XYZ")
        for bi, (cap_i, hmat_i, bp_i, depth_i) in enumerate(cab_btns_r):
            p = max(0.0, math.sin(2.0 * theta + 0.8 + bi * 2.1)) ** 2
            cap_i.location = Vector((bp_i.x, bp_i.y, bp_i.z - depth_i * p))
            if hmat_i is not None:
                set_emission_strength(hmat_i, 1.55 + 1.25 * p)

        # 5. Center hero ruby joystick orbital wobble + sequential presses on the 4 center jewel buttons
        hero_joy.rotation_euler = Euler((math.radians(11.0) * math.sin(theta), math.radians(13.0) * math.cos(theta), 0.0), "XYZ")
        for bi, (cap_i, hmat_i, bp_i) in enumerate(hero_btns):
            p = max(0.0, math.sin(2.0 * theta + bi * (0.5 * math.pi))) ** 2
            cap_i.location = Vector((bp_i.x, bp_i.y, bp_i.z - 0.016 * p))
            if hmat_i is not None:
                set_emission_strength(hmat_i, 1.55 + 1.35 * p)

    animate(0.0)
    return animate, bloom_ok
