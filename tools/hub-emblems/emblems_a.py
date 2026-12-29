"""Blender 5.3 v2 builders for Hub M-emblems: multiverse, shops, games."""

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
    gen_crt_game_screen,
    gen_coin_door_tex,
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
    add_energy_ring_ribbon("MV_Planet1_Ring", major_r=0.52, band_w=0.28, segs=64, rotation=(math.radians(24), math.radians(-20), 0), mat=p1_ring_mat, parent=p1_pivot)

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

        # 3 Planets orbit smoothly through full 2*pi paths around & behind M (hero ringed giant starts upper-left FRONT!)
        a1 = theta + math.radians(202)
        p1_pivot.location = Vector((
            1.60 * math.cos(a1),
            1.15 * math.sin(a1) - 0.34,
            2.04 + 0.34 * math.sin(a1 + 0.8),
        ))
        p1_mesh.rotation_euler = Euler((0.0, 0.0, theta), "XYZ")

        a2 = -theta + math.radians(68)
        p2_pivot.location = Vector((
            1.48 * math.cos(a2),
            1.02 * math.sin(a2) - 0.10,
            2.32 + 0.28 * math.sin(a2),
        ))
        p2_mesh.rotation_euler = Euler((0.0, 0.0, -theta), "XYZ")

        a3 = theta + math.radians(212)
        p3_pivot.location = Vector((
            1.58 * math.cos(a3),
            1.08 * math.sin(a3) - 0.12,
            0.88 + 0.32 * math.cos(a3),
        ))
        p3_mesh.rotation_euler = Euler((0.0, 0.0, 2.0 * theta), "XYZ")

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
    interior_mat, _, interior_bsdf = make_textured_pbr_mat("SH_InteriorGlowMat", albedo_img=interior_tex["albedo"], emit_img=interior_tex["emissive"], emission_strength=3.1, roughness=0.45, return_controls=True)
    glass_pane_mat = make_pbr_mat("SH_StoreGlass", (0.76, 0.88, 0.96), metallic=0.10, roughness=0.06, coat=1.0, alpha=0.18)
    sil_mat = make_pbr_mat("SH_Silhouette", (0.045, 0.025, 0.020), roughness=0.70)
    bulb_mat = make_pbr_mat("SH_LanternBulb", (1.0, 0.86, 0.50), emission_color=(1.0, 0.72, 0.26), emission_strength=4.8)
    halo_mat, _, halo_emit, halo_op = make_alpha_glow_mat("SH_LanternHaloMat", halo_img, emission_strength=2.8, opacity=0.78, return_controls=True)

    # Core architectural M massing in rich running-bond brick
    build_m_solid("SH_BaseM", depth=0.96, bevel=0.036, segments=2, mat=brick_mat, uv_scale=0.62)

    # Towers, limestone cornices, upper windows, wrought-iron balconies, awnings & recessed glowing storefronts
    window_silhouettes = []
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
        # Bright warm interior backdrop recessed cleanly behind the silhouettes
        add_textured_quad(f"SH_InteriorBack_{side}", width=0.52, height=0.62, location=(sx, -0.495, 0.49), mat=interior_mat)
        # Glossy storefront glass sitting in front of silhouettes
        add_textured_quad(f"SH_FrontGlass_{side}", width=0.54, height=0.62, location=(sx, -0.545, 0.49), mat=glass_pane_mat, visible_shadow=False)
        # Crisp thin dark center mullion bar
        add_beveled_box(f"SH_MullionV_{side}", size=(0.022, 0.03, 0.62), location=(sx, -0.552, 0.49), bevel=0.003, mat=iron_mat)

        # 2 clearly readable backlit dark shopper silhouettes moving horizontally behind the glass!
        for sil_i in range(2):
            piv = add_empty(f"SH_WinSil_{side}_{sil_i}", location=(sx, -0.520, 0.20))
            add_cylinder(f"SH_WinSilTorso_{side}_{sil_i}", radius=0.068, depth=0.25, segs=12, location=(0, 0, 0.16), mat=sil_mat, parent=piv, visible_shadow=False)
            add_sphere(f"SH_WinSilHead_{side}_{sil_i}", radius=0.056, u_segs=12, v_segs=10, location=(0, 0, 0.34), mat=sil_mat, parent=piv, visible_shadow=False)
            add_beveled_box(f"SH_WinSilBag_{side}_{sil_i}", size=(0.072, 0.04, 0.088), location=(0.082, 0.0, 0.13), bevel=0.008, mat=sil_mat, parent=piv, visible_shadow=False)
            window_silhouettes.append((piv, sx, 0.16, side_i * 1.4 + sil_i * math.pi, sil_i))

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

    # Glowing lower arched mall gallery with crisp dark architectural mullions framing animated center silhouette
    add_textured_quad("SH_CenterGalleryBack", width=1.42, height=0.72, location=(0.0, -0.22, 0.40), mat=interior_mat)
    add_textured_quad("SH_CenterGalleryGlass", width=1.42, height=0.72, location=(0.0, -0.36, 0.40), mat=glass_pane_mat, visible_shadow=False)
    add_beveled_box("SH_CenterLintel", size=(1.64, 0.26, 0.08), location=(0.0, -0.36, 0.78), bevel=0.012, mat=lime_mat)
    for mx in (-0.42, 0.0, 0.42):
        add_beveled_box(f"SH_GalleryMul_{int(mx*100)}", size=(0.038, 0.06, 0.70), location=(mx, -0.37, 0.40), bevel=0.005, mat=iron_mat)
    add_beveled_box("SH_GalleryMulH", size=(1.44, 0.05, 0.032), location=(0.0, -0.37, 0.58), bevel=0.004, mat=iron_mat)
    mid_sil = add_empty("SH_MidSil", location=(0.0, -0.30, 0.05))
    add_cylinder("SH_MidSilTorso", radius=0.085, depth=0.30, segs=12, location=(0, 0, 0.18), mat=sil_mat, parent=mid_sil, visible_shadow=False)
    add_sphere("SH_MidSilHead", radius=0.068, u_segs=12, v_segs=10, location=(0, 0, 0.40), mat=sil_mat, parent=mid_sil, visible_shadow=False)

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
        # Unmistakable horizontal silhouette motion INSIDE both lower display windows (exact 2*pi loop)
        for piv, center_x, amp, ph, idx in window_silhouettes:
            sx = center_x + amp * math.sin(theta + ph)
            bob = 0.018 * abs(math.sin(2.0 * theta + ph))
            piv.location = Vector((sx, -0.520 + 0.008 * math.cos(theta + ph), 0.20 + bob))

        # Center gallery shopper walks smoothly back & forth behind glass
        mid_sil.location = Vector((0.46 * math.sin(theta + 0.5), -0.30, 0.05 + 0.02 * abs(math.sin(2.0 * theta))))

        # Warm lantern halo shimmer & subtle inviting interior breathing (exact 2x / 1x integer harmonics)
        shimmer = 0.5 + 0.5 * math.sin(2.0 * theta)
        halo_emit.inputs["Strength"].default_value = 2.4 + 1.1 * shimmer
        halo_op.inputs[1].default_value = 0.65 + 0.24 * shimmer
        set_emission_strength(bulb_mat, 4.0 + 1.8 * shimmer)
        interior_bsdf.inputs["Emission Strength"].default_value = 2.75 + 0.65 * math.sin(theta)
        win_a_bsdf.inputs["Emission Strength"].default_value = 1.65 + 0.45 * math.sin(theta)
        win_b_bsdf.inputs["Emission Strength"].default_value = 1.55 + 0.45 * math.cos(theta)
        mall_sign_bsdf.inputs["Emission Strength"].default_value = 1.7 + 0.4 * shimmer

    animate(0.35)
    return animate, bloom_ok


def build_games(res_x, res_y, samples, use_bloom=True):
    """Twin retro-futuristic arcade cabinets + neon controller/D-pad V bridge with chasing ON/OFF lights & button actuation."""
    clear_scene()
    bloom_ok = configure_scene(
        res_x, res_y, samples=samples, use_bloom=use_bloom,
        world_color=(0.032, 0.028, 0.072), world_strength=0.22,
        exposure=-0.04, bloom_strength=0.48, bloom_threshold=0.72,
    )
    setup_camera(target=(0.0, -0.05, 1.30), distance=8.65, azim_deg=21.0, elev_deg=17.0, lens=54.0)
    setup_three_point_rim_lights(
        key_color=(0.95, 0.92, 1.0),
        rim_left_color=(0.06, 0.90, 1.0),
        rim_right_color=(1.0, 0.14, 0.66),
        fill_color=(0.64, 0.28, 1.0),
        key_energy=185.0,
        rim_energy=365.0,
        fill_energy=80.0,
        top_energy=150.0,
    )
    add_point_light("GM_NeonL", (-1.35, -0.95, 1.65), (0.06, 0.90, 1.0), 90.0, radius=0.45, use_shadow=False)
    add_point_light("GM_NeonR", (1.35, -0.95, 1.65), (1.0, 0.12, 0.68), 90.0, radius=0.45, use_shadow=False)

    cab_tex = gen_arcade_cabinet_tex("GM_CabTex", size=256, seed=83)
    crt_l_tex = gen_crt_game_screen("GM_CRT_Shooter", variant="shooter", size=256)
    crt_r_tex = gen_crt_game_screen("GM_CRT_Maze", variant="maze", size=256)
    marq_l_tex = render_sign_texture("GM_MarqL", "ARCADE", w=512, h=144, bg_rgb=(0.14, 0.04, 0.22), fg_rgb=(1.0, 0.92, 0.30), border_rgb=(1.0, 0.18, 0.72), glow_rgb=(1.0, 0.24, 0.70), pad_x=0.06, pad_y=0.22)
    marq_r_tex = render_sign_texture("GM_MarqR", "PLAY", w=512, h=144, bg_rgb=(0.04, 0.10, 0.24), fg_rgb=(0.24, 0.98, 1.0), border_rgb=(0.12, 0.88, 1.0), glow_rgb=(0.12, 0.88, 1.0), pad_x=0.14, pad_y=0.22)
    coin_tex = gen_coin_door_tex("GM_CoinDoor", w=128, h=192)

    cab_mat = make_textured_pbr_mat(
        "GM_CabMat", albedo_img=cab_tex["albedo"], rough_img=cab_tex["rough"],
        bump_img=cab_tex["bump"], bump_strength=0.40, emit_img=cab_tex["emissive"],
        emission_strength=1.15, metallic=0.68, coat=0.88, uv_scale=(0.8, 0.8),
    )
    bezel_mat = make_pbr_mat("GM_Bezel", (0.04, 0.04, 0.08), metallic=0.55, roughness=0.14, coat=1.0)
    chrome_mat = make_pbr_mat("GM_Chrome", (0.92, 0.94, 1.0), metallic=1.0, roughness=0.08)
    coin_mat, _, coin_bsdf = make_textured_pbr_mat(
        "GM_CoinMat", albedo_img=coin_tex["albedo"], rough_img=coin_tex["rough"],
        bump_img=coin_tex["bump"], bump_strength=0.55, emit_img=coin_tex["emissive"],
        emission_strength=2.4, metallic=0.72, return_controls=True,
    )
    crt_l_mat, crt_l_map, crt_l_bsdf = make_textured_pbr_mat(
        "GM_CRT_LMat", albedo_img=crt_l_tex["albedo"], emit_img=crt_l_tex["emissive"],
        emission_strength=3.2, roughness=0.06, coat=1.0, extension="REPEAT", return_controls=True,
    )
    crt_r_mat, crt_r_map, crt_r_bsdf = make_textured_pbr_mat(
        "GM_CRT_RMat", albedo_img=crt_r_tex["albedo"], emit_img=crt_r_tex["emissive"],
        emission_strength=3.2, roughness=0.06, coat=1.0, extension="REPEAT", return_controls=True,
    )
    marq_l_mat, _, marq_l_bsdf = make_textured_pbr_mat("GM_MarqLMat", albedo_img=marq_l_tex["albedo"], emit_img=marq_l_tex["emissive"], emission_strength=2.8, roughness=0.16, coat=0.9, return_controls=True)
    marq_r_mat, _, marq_r_bsdf = make_textured_pbr_mat("GM_MarqRMat", albedo_img=marq_r_tex["albedo"], emit_img=marq_r_tex["emissive"], emission_strength=2.8, roughness=0.16, coat=0.9, return_controls=True)

    # Sculpted textured arcade cabinet M chassis
    build_m_solid("GM_CabinetM", depth=0.98, bevel=0.052, segments=3, mat=cab_mat, uv_scale=0.52)

    # Back neon contour + 24-segment vivid ON/OFF chasing front LED trim
    back_neon = make_pbr_mat("GM_BackNeon", (0.98, 0.14, 0.68), emission_color=(0.98, 0.10, 0.64), emission_strength=2.6)
    build_m_contour_tube("GM_BackRail", y_pos=0.50, radius=0.036, outset=0.02, mat=back_neon)

    led_mats = []
    def _make_led(seg_i):
        m = make_pbr_mat(f"GM_LED_{seg_i:02d}", (0.04, 0.88, 1.0), emission_color=(0.04, 0.88, 1.0), emission_strength=2.0)
        led_mats.append(m)
        return m
    build_m_contour_segments("GM_LED", y_pos=-0.51, radius=0.032, outset=0.009, num_segs=24, mat_factory=_make_led)

    # Twin recessed arcade CRT screens, painted marquees, slanted decks & stamped coin doors
    for side, sx, marq_m, crt_m in (("L", -1.185, marq_l_mat, crt_l_mat), ("R", 1.185, marq_r_mat, crt_r_mat)):
        add_beveled_box(f"GM_MarqueeBox_{side}", size=(0.66, 0.24, 0.22), location=(sx, -0.46, 2.36), bevel=0.016, mat=bezel_mat)
        add_textured_quad(f"GM_MarqueeFace_{side}", width=0.59, height=0.16, location=(sx, -0.585, 2.36), mat=marq_m)

        add_beveled_box(f"GM_CRTFrame_{side}", size=(0.64, 0.14, 0.56), location=(sx, -0.49, 1.84), bevel=0.02, mat=bezel_mat)
        add_textured_quad(f"GM_CRTScreen_{side}", width=0.53, height=0.45, location=(sx, -0.565, 1.84), mat=crt_m)

        add_beveled_box(f"GM_Deck_{side}", size=(0.68, 0.44, 0.12), location=(sx, -0.62, 1.40), rotation=(math.radians(18), 0, 0), bevel=0.02, mat=cab_mat)

        add_beveled_box(f"GM_CoinBox_{side}", size=(0.48, 0.08, 0.62), location=(sx, -0.49, 0.52), bevel=0.014, mat=bezel_mat)
        add_textured_quad(f"GM_CoinFace_{side}", width=0.40, height=0.54, location=(sx, -0.536, 0.52), mat=coin_mat)

    # Twin joysticks with glossy glowing ball tops
    joy_pivots = []
    for side, jx, ball_col in (("L", -1.34, (1.0, 0.18, 0.68)), ("R", 1.03, (0.12, 0.94, 1.0))):
        jp = add_empty(f"GM_JoyPivot_{side}", location=(jx, -0.68, 1.46))
        add_cylinder(f"GM_JoyCollar_{side}", radius=0.068, depth=0.03, segs=18, mat=bezel_mat, parent=jp)
        add_cylinder(f"GM_JoyShaft_{side}", radius=0.020, depth=0.22, segs=14, location=(0, 0, 0.11), mat=chrome_mat, parent=jp)
        bm = make_pbr_mat(f"GM_JoyBall_{side}", ball_col, roughness=0.08, coat=1.0, emission_color=ball_col, emission_strength=2.2)
        add_sphere(f"GM_JoyBall_{side}", radius=0.080, u_segs=18, v_segs=14, location=(0, 0, 0.24), mat=bm, parent=jp)
        joy_pivots.append(jp)

    # Glowing yellow + D-Pad prominently mounted on the center-left V slope
    dpad_mat = make_pbr_mat("GM_DPadMat", (1.0, 0.84, 0.14), roughness=0.14, coat=0.9, emission_color=(1.0, 0.78, 0.12), emission_strength=2.4)
    dpad_pivot = add_empty("GM_DPadPivot", location=(-0.38, -0.53, 1.18))
    add_beveled_box("GM_DPadBase", size=(0.40, 0.05, 0.40), location=(0, 0.03, 0), rotation=(0, math.radians(45), 0), bevel=0.02, mat=bezel_mat, parent=dpad_pivot)
    add_beveled_box("GM_DPadH", size=(0.34, 0.075, 0.115), location=(0, -0.02, 0), bevel=0.014, mat=dpad_mat, parent=dpad_pivot)
    add_beveled_box("GM_DPadV", size=(0.115, 0.075, 0.34), location=(0, -0.02, 0), bevel=0.014, mat=dpad_mat, parent=dpad_pivot)

    # Glowing neon ring badge at bottom center V
    v_ring_mat = make_pbr_mat("GM_VRingMat", (0.14, 0.94, 1.0), emission_color=(0.12, 0.92, 1.0), emission_strength=2.8)
    add_torus("GM_VRing", major_r=0.18, minor_r=0.028, location=(0.0, -0.53, 0.88), rotation=(math.radians(90), 0, 0), mat=v_ring_mat, visible_shadow=False)

    # 8 Chunky colorful dome action buttons across both control decks + right center V bridge
    btn_specs = [
        ((-1.10, -0.71, 1.48), (0.10, 0.96, 1.0), True),
        ((-0.97, -0.65, 1.50), (1.0, 0.82, 0.16), True),
        ((1.28, -0.71, 1.48), (1.0, 0.18, 0.72), True),
        ((1.41, -0.65, 1.50), (0.28, 1.0, 0.44), True),
        ((0.26, -0.53, 1.18), (1.0, 0.22, 0.66), False),
        ((0.46, -0.53, 1.28), (0.12, 0.94, 1.0), False),
        ((0.46, -0.53, 1.08), (1.0, 0.62, 0.14), False),
        ((0.00, -0.53, 0.88), (0.76, 0.28, 1.0), False),
    ]
    buttons = []
    for i, (pos, col, on_deck) in enumerate(btn_specs):
        bm = make_pbr_mat(f"GM_BtnMat_{i}", col, roughness=0.12, coat=1.0, emission_color=col, emission_strength=2.0)
        rot = (math.radians(-72), 0, 0) if on_deck else (math.radians(90), 0, 0)
        r_ring = 0.072 if on_deck else 0.082
        r_cap = 0.056 if on_deck else 0.066
        add_cylinder(f"GM_BtnRing_{i}", radius=r_ring, depth=0.032, segs=16, location=pos, rotation=rot, mat=bezel_mat)
        cap = add_cylinder(f"GM_BtnCap_{i}", radius=r_cap, depth=0.080, segs=16, location=pos, rotation=rot, bevel=0.018, mat=bm)
        buttons.append((cap, bm, Vector(pos), col, on_deck, i))

    def animate(theta):
        # Vivid ON/OFF chasing neon lights around all 24 M contour segments (2x harmonic wave)
        head1 = ((2.0 * theta) / (2.0 * math.pi)) * 24.0
        head2 = (head1 + 12.0) % 24.0
        for i, m in enumerate(led_mats):
            d1 = min((i - head1) % 24.0, (head1 - i) % 24.0)
            d2 = min((i - head2) % 24.0, (head2 - i) % 24.0)
            p = max(math.exp(-(d1 * d1) / 3.2), math.exp(-(d2 * d2) / 3.2))
            # Sharp ON/OFF step bias for unmistakable arcade chase
            on_val = 1.0 if p > 0.36 else 0.08
            t_col = (i / 24.0)
            if t_col < 0.33:
                col = (0.04, 0.90, 1.0)
            elif t_col < 0.66:
                col = (1.0, 0.12, 0.68)
            else:
                col = (1.0, 0.62, 0.10)
            set_emission_strength(m, 0.12 + 4.8 * on_val, color=col)

        # Alternating ON/OFF marquee & coin-slot blink (exact 2x / 3x integer harmonics)
        blink_a = 0.5 + 0.5 * math.sin(2.0 * theta)
        blink_b = 0.5 + 0.5 * math.sin(2.0 * theta + math.pi)
        marq_l_bsdf.inputs["Emission Strength"].default_value = 0.65 + 3.2 * (1.0 if blink_a > 0.45 else 0.0)
        marq_r_bsdf.inputs["Emission Strength"].default_value = 0.65 + 3.2 * (1.0 if blink_b > 0.45 else 0.0)
        coin_bsdf.inputs["Emission Strength"].default_value = 0.45 + 3.6 * (0.5 + 0.5 * math.sin(3.0 * theta))
        set_emission_strength(v_ring_mat, 0.35 + 4.6 * blink_a)

        # CRT subtle animated scan/scroll + brightness pulse (exact integer 0/1 tile)
        u = theta / (2.0 * math.pi)
        crt_l_map.inputs["Location"].default_value = (0.0, u * 0.08 * math.sin(2.0 * theta), 0.0)
        crt_r_map.inputs["Location"].default_value = (0.0, -u * 0.08 * math.sin(2.0 * theta), 0.0)
        crt_l_bsdf.inputs["Emission Strength"].default_value = 2.0 + 1.2 * blink_a
        crt_r_bsdf.inputs["Emission Strength"].default_value = 2.0 + 1.2 * blink_b

        # Joysticks wobble playfully
        joy_pivots[0].rotation_euler = Euler((math.radians(18) * math.sin(theta), math.radians(20) * math.cos(theta), 0), "XYZ")
        joy_pivots[1].rotation_euler = Euler((math.radians(18) * math.cos(2.0 * theta), math.radians(-18) * math.sin(theta), 0), "XYZ")

        # + D-pad rocks cleanly through all 4 cardinal directions + emissive pulse
        dpad_pivot.rotation_euler = Euler((math.radians(16) * math.sin(theta), 0.0, math.radians(16) * math.cos(theta)), "XYZ")
        dpad_pivot.location = Vector((-0.38, -0.53 + 0.025 * (0.5 + 0.5 * math.sin(2.0 * theta)), 1.18))
        set_emission_strength(dpad_mat, 1.4 + 3.6 * (0.5 + 0.5 * math.sin(2.0 * theta)))

        # ALL 8 chunky buttons visibly depress & spring back up with bright press flash (2x wave)
        for cap, bm, base_pos, base_col, on_deck, idx in buttons:
            press = max(0.0, math.sin(2.0 * theta + idx * (2.0 * math.pi / len(buttons)))) ** 2
            dy = 0.058 * press
            dz = -0.028 * press if on_deck else 0.0
            cap.location = Vector((base_pos.x, base_pos.y + dy, base_pos.z + dz))
            flash_col = tuple(base_col[c] + (1.0 - base_col[c]) * 0.55 * press for c in range(3))
            set_emission_strength(bm, 1.6 + 5.0 * press, color=flash_col)

    animate(0.0)
    return animate, bloom_ok
