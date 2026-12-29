"""Blender 5.3 builders for Hub M-emblems: multiverse, shops, games."""

import math
from mathutils import Vector, Euler
from common import (
    clear_scene,
    configure_scene,
    setup_camera,
    setup_three_point_rim_lights,
    make_pbr_mat,
    make_crt_wave_mat,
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
    build_m_contour_segments,
    set_emission_strength,
)


def build_multiverse(res_x, res_y, samples, use_bloom=True):
    """Glassy-metallic violet/cyan/gold M framing a swirling galaxy, orbiting ringed planets, and city spires."""
    clear_scene()
    bloom_ok = configure_scene(res_x, res_y, samples=samples, use_bloom=use_bloom)
    setup_camera(target=(-0.05, 0.0, 1.32), distance=8.6, azim_deg=-21.0, elev_deg=14.0, lens=52.0)
    setup_three_point_rim_lights(
        key_color=(1.0, 0.94, 0.88),
        rim_left_color=(0.10, 0.82, 1.0),
        rim_right_color=(0.86, 0.20, 1.0),
        fill_color=(0.40, 0.48, 1.0),
        key_energy=205.0,
        rim_energy=360.0,
    )

    m_metal = make_pbr_mat("MV_Metal", (0.20, 0.12, 0.48), metallic=0.84, roughness=0.18, coat=0.95, coat_roughness=0.05)
    m_inner = make_pbr_mat("MV_Inner", (0.04, 0.03, 0.14), metallic=0.60, roughness=0.12, coat=1.0)
    rim_cyan = make_pbr_mat("MV_RimCyan", (0.05, 0.88, 1.0), metallic=0.2, roughness=0.15, emission_color=(0.04, 0.82, 1.0), emission_strength=2.6)
    rim_violet = make_pbr_mat("MV_RimViolet", (0.72, 0.12, 1.0), metallic=0.2, roughness=0.15, emission_color=(0.70, 0.10, 1.0), emission_strength=2.5)
    gold_mat = make_pbr_mat("MV_Gold", (1.0, 0.66, 0.14), metallic=0.94, roughness=0.16, coat=0.6, emission_color=(1.0, 0.58, 0.10), emission_strength=0.9)
    gold_glow = make_pbr_mat("MV_GoldGlow", (1.0, 0.72, 0.20), roughness=0.2, emission_color=(1.0, 0.62, 0.12), emission_strength=2.9)

    # Sculpted metallic M frame + recessed dark cosmos core + neon trim rails
    build_m_solid("MV_Frame", depth=0.92, bevel=0.065, segments=3, mat=m_metal)
    build_m_solid("MV_Recess", depth=0.98, scale_x=0.93, scale_z=0.93, bevel=0.025, segments=2, mat=m_inner)
    build_m_contour_tube("MV_NeonFront", y_pos=-0.50, radius=0.036, outset=-0.015, mat=rim_cyan)
    build_m_contour_tube("MV_NeonBack", y_pos=0.49, radius=0.034, outset=0.015, mat=rim_violet)
    build_m_contour_tube("MV_GoldTrim", y_pos=-0.46, radius=0.020, outset=0.045, mat=gold_mat)

    # Swirling 3D galaxy core nestled clearly in the upper center V window
    galaxy_pivot = add_empty("MV_GalaxyPivot", location=(0.0, -0.58, 1.78), rotation=(math.radians(68), math.radians(-14), math.radians(10)))
    add_sphere("MV_GalaxyCore", radius=0.16, location=(0, 0, 0), scale=(1.1, 1.1, 0.52), mat=gold_glow, parent=galaxy_pivot)
    add_torus("MV_GalaxyHalo", major_r=0.25, minor_r=0.040, scale=(1, 1, 0.32), mat=make_pbr_mat(
        "MV_HaloMat", (1.0, 0.36, 0.80), emission_color=(1.0, 0.24, 0.72), emission_strength=2.2, alpha=0.88
    ), parent=galaxy_pivot)

    arm_mats = [
        make_pbr_mat("MV_ArmGold", (1.0, 0.68, 0.16), emission_color=(1.0, 0.58, 0.10), emission_strength=2.4),
        make_pbr_mat("MV_ArmCyan", (0.04, 0.88, 1.0), emission_color=(0.04, 0.82, 1.0), emission_strength=2.5),
        make_pbr_mat("MV_ArmMag", (0.96, 0.16, 0.90), emission_color=(0.94, 0.12, 0.86), emission_strength=2.3),
    ]
    for a_i in range(3):
        base_ang = a_i * (2.0 * math.pi / 3.0)
        pts = []
        for k in range(18):
            t = k / 17.0
            r = 0.14 + t * 0.62
            ang = base_ang + t * 2.55
            pts.append((r * math.cos(ang), r * math.sin(ang), 0.025 * math.sin(t * math.pi)))
        add_tube_along_points(f"MV_SpiralArm_{a_i}", pts, radius=0.032, sides=8, mat=arm_mats[a_i], parent=galaxy_pivot)
        for k in (4, 8, 12, 16):
            add_sphere(f"MV_ArmStar_{a_i}_{k}", radius=0.036 - 0.001 * k, u_segs=10, v_segs=8, location=pts[k], mat=arm_mats[(a_i + 1) % 3], parent=galaxy_pivot)

    # Planet 1: Golden ringed gas giant orbiting wide & clean around the upper-left/center M
    p1_mat = make_pbr_mat("MV_PlanetAmber", (0.95, 0.62, 0.24), metallic=0.15, roughness=0.28, coat=0.75, emission_color=(0.95, 0.55, 0.18), emission_strength=0.45)
    p1_ring_mat = make_pbr_mat("MV_RingGold", (1.0, 0.84, 0.52), metallic=0.35, roughness=0.25, emission_color=(1.0, 0.78, 0.40), emission_strength=1.45, alpha=0.88)
    p1_pivot = add_empty("MV_P1_Pivot", location=(0.0, 0.0, 1.38))
    add_sphere("MV_Planet1", radius=0.27, location=(0, 0, 0), mat=p1_mat, parent=p1_pivot)
    add_torus("MV_Planet1_RingA", major_r=0.45, minor_r=0.036, scale=(1, 1, 0.22), rotation=(math.radians(24), math.radians(-18), 0), mat=p1_ring_mat, parent=p1_pivot)
    add_torus("MV_Planet1_RingB", major_r=0.55, minor_r=0.018, scale=(1, 1, 0.22), rotation=(math.radians(24), math.radians(-18), 0), mat=rim_cyan, parent=p1_pivot)

    # Planet 2: Glossy cyan ice planet with thin halo ring
    p2_mat = make_pbr_mat("MV_PlanetCyan", (0.16, 0.78, 0.96), metallic=0.25, roughness=0.14, coat=1.0, emission_color=(0.12, 0.72, 1.0), emission_strength=0.6)
    p2_pivot = add_empty("MV_P2_Pivot", location=(0.0, 0.0, 1.38))
    add_sphere("MV_Planet2", radius=0.20, location=(0, 0, 0), mat=p2_mat, parent=p2_pivot)
    add_torus("MV_Planet2_Ring", major_r=0.31, minor_r=0.016, scale=(1, 1, 0.28), rotation=(math.radians(-30), math.radians(22), 0), mat=gold_glow, parent=p2_pivot)

    # Planet 3: Coral exoplanet orbiting smoothly around the left-front leg
    p3_mat = make_pbr_mat("MV_PlanetCoral", (0.95, 0.36, 0.42), metallic=0.2, roughness=0.24, coat=0.8, emission_color=(0.95, 0.30, 0.36), emission_strength=0.48)
    p3_pivot = add_empty("MV_P3_Pivot", location=(0.0, 0.0, 1.38))
    add_sphere("MV_Planet3", radius=0.15, location=(0, 0, 0), mat=p3_mat, parent=p3_pivot)

    # Mini futuristic city-spire silhouette rising at the right base
    spire_mat = make_pbr_mat("MV_Spire", (0.13, 0.15, 0.28), metallic=0.88, roughness=0.22, coat=0.7)
    spire_win_g = make_pbr_mat("MV_SpireWinGold", (1.0, 0.78, 0.32), emission_color=(1.0, 0.74, 0.28), emission_strength=3.2)
    spire_win_c = make_pbr_mat("MV_SpireWinCyan", (0.20, 0.90, 1.0), emission_color=(0.18, 0.88, 1.0), emission_strength=3.0)
    city_base = add_empty("MV_CityBase", location=(1.18, -0.58, 0.02))
    towers = [
        (-0.28, 0.00, 0.14, 0.14, 0.62),
        (-0.12, -0.05, 0.17, 0.16, 0.94),
        (0.06, 0.02, 0.15, 0.15, 0.76),
        (0.22, -0.04, 0.13, 0.13, 0.50),
        (-0.02, 0.07, 0.12, 0.12, 0.48),
    ]
    for idx, (tx, ty, tw, td, th) in enumerate(towers):
        add_beveled_box(f"MV_Tower_{idx}", size=(tw, td, th), location=(tx, ty, th * 0.5), bevel=0.014, segments=2, mat=spire_mat, parent=city_base)
        # Window strips
        for wz in (0.22, 0.42, 0.62, 0.80):
            if wz < th - 0.08:
                wm = spire_win_g if (idx + int(wz * 10)) % 2 == 0 else spire_win_c
                add_beveled_box(f"MV_Win_{idx}_{int(wz*10)}", size=(tw + 0.014, 0.04, 0.032), location=(tx, ty - td * 0.5, wz), bevel=0.004, segments=1, mat=wm, parent=city_base)
        if th >= 0.74:
            add_cone(f"MV_Needle_{idx}", r1=0.016, r2=0.003, depth=0.22, segs=10, location=(tx, ty, th + 0.11), mat=gold_glow, parent=city_base)
    add_torus("MV_CityHalo", major_r=0.40, minor_r=0.016, location=(-0.02, -0.02, 0.28), rotation=(math.radians(18), math.radians(-12), 0), mat=gold_glow, parent=city_base)

    # Subtle pulsing star motes inside safe padding
    star_specs = [
        (-1.82, -0.25, 2.38, 0.070),
        (-1.76, 0.15, 0.92, 0.052),
        (-0.55, -0.62, 2.74, 0.062),
        (0.02, -0.70, 2.28, 0.048),
        (0.62, -0.58, 2.68, 0.060),
        (1.82, -0.18, 2.42, 0.068),
        (1.88, 0.12, 1.38, 0.050),
        (-1.22, -0.66, 2.86, 0.044),
        (1.30, -0.62, 2.84, 0.048),
        (-0.98, -0.62, 0.42, 0.040),
        (0.28, -0.68, 0.36, 0.046),
        (-1.90, -0.05, 1.68, 0.046),
    ]
    stars = []
    for i, (sx, sy, sz, sr) in enumerate(star_specs):
        s_mat = make_pbr_mat(f"MV_StarMat_{i}", (1.0, 0.95, 0.85), emission_color=(0.95, 0.88, 1.0) if i % 2 else (0.55, 0.95, 1.0), emission_strength=4.2)
        so = add_octahedron(f"MV_Star_{i}", radius=sr, location=(sx, sy, sz), scale=(0.8, 0.8, 1.25), mat=s_mat)
        stars.append((so, s_mat, sr, i * 0.55))

    def animate(theta):
        # Seamless 2*pi galaxy swirl
        galaxy_pivot.rotation_euler = Euler((math.radians(70), math.radians(-16), math.radians(10) - theta), "XYZ")

        # Orbit 1: golden ringed planet wide elliptical orbit around M (starts heroically upper-left front)
        a1 = theta + math.radians(150)
        p1_pivot.location = Vector((
            1.78 * math.cos(a1),
            1.15 * math.sin(a1) - 0.18,
            1.88 + 0.56 * math.sin(a1 + 0.55),
        ))
        p1_pivot.rotation_euler = Euler((0.0, 0.0, theta * 0.0 + math.sin(theta) * 0.15), "XYZ")

        # Orbit 2: cyan planet counter-orbiting upper-right/back
        a2 = -theta + math.radians(38)
        p2_pivot.location = Vector((
            1.88 * math.cos(a2),
            1.12 * math.sin(a2) - 0.08,
            1.96 + 0.52 * math.cos(a2),
        ))

        # Orbit 3: coral planet lower-left loop clearly outside leg
        a3 = theta + math.radians(215)
        p3_pivot.location = Vector((
            1.52 * math.cos(a3) - 0.35,
            0.98 * math.sin(a3) - 0.32,
            0.82 + 0.38 * math.sin(a3 * 1.0),
        ))

        # Pulsing star motes
        for so, s_mat, sr, phase_off in stars:
            pulse = 0.72 + 0.36 * math.sin(theta + phase_off)
            so.scale = (pulse, pulse, pulse)
            set_emission_strength(s_mat, 2.8 + 2.6 * (0.5 + 0.5 * math.sin(theta + phase_off)))

    animate(0.0)
    return animate, bloom_ok


def build_shops(res_x, res_y, samples, use_bloom=True):
    """Architectural miniature mall/storefront M in warm terracotta, cream, and brass with sliding doors & shoppers."""
    clear_scene()
    bloom_ok = configure_scene(res_x, res_y, samples=samples, use_bloom=use_bloom)
    setup_camera(target=(0.0, -0.1, 1.24), distance=8.85, azim_deg=-22.0, elev_deg=16.0, lens=52.0)
    setup_three_point_rim_lights(
        key_color=(1.0, 0.92, 0.78),
        rim_left_color=(1.0, 0.62, 0.32),
        rim_right_color=(0.35, 0.85, 0.92),
        fill_color=(0.95, 0.75, 0.60),
        key_energy=235.0,
        rim_energy=260.0,
        fill_energy=80.0,
    )

    terracotta = make_pbr_mat("SH_Terracotta", (0.76, 0.31, 0.21), metallic=0.05, roughness=0.52, coat=0.12)
    cream = make_pbr_mat("SH_Cream", (0.94, 0.87, 0.74), metallic=0.02, roughness=0.45)
    brass = make_pbr_mat("SH_Brass", (0.92, 0.68, 0.28), metallic=0.92, roughness=0.22, coat=0.55)
    awning_red = make_pbr_mat("SH_AwningRed", (0.86, 0.22, 0.18), roughness=0.48, coat=0.15)
    awning_teal = make_pbr_mat("SH_AwningTeal", (0.12, 0.56, 0.58), roughness=0.44, coat=0.20)
    slate_dark = make_pbr_mat("SH_Slate", (0.14, 0.12, 0.16), metallic=0.35, roughness=0.38)
    win_warm = make_pbr_mat("SH_WinWarm", (1.0, 0.82, 0.45), roughness=0.10, coat=1.0, emission_color=(1.0, 0.72, 0.28), emission_strength=2.9)
    win_amber = make_pbr_mat("SH_WinAmber", (1.0, 0.66, 0.32), roughness=0.10, coat=1.0, emission_color=(1.0, 0.56, 0.20), emission_strength=2.5)
    glass_door = make_pbr_mat("SH_GlassDoor", (0.28, 0.82, 0.92), metallic=0.25, roughness=0.08, coat=1.0, emission_color=(0.35, 0.76, 0.92), emission_strength=1.1, alpha=0.72)
    foliage = make_pbr_mat("SH_Foliage", (0.18, 0.64, 0.32), roughness=0.55)
    plaza_stone = make_pbr_mat("SH_Plaza", (0.34, 0.28, 0.26), metallic=0.08, roughness=0.58)

    # Core architectural M massing
    build_m_solid("SH_BaseM", depth=0.96, bevel=0.04, segments=2, mat=terracotta)

    # Crisp cream roof cornices, parapet moldings, and brass trims (zero text)
    for side, sx in (("L", -1.185), ("R", 1.185)):
        add_beveled_box(f"SH_RoofCap_{side}", size=(0.86, 1.08, 0.11), location=(sx, 0.0, 2.58), bevel=0.02, mat=cream)
        add_beveled_box(f"SH_Parapet_{side}", size=(0.80, 1.02, 0.07), location=(sx, 0.0, 2.66), bevel=0.014, mat=brass)
        add_beveled_box(f"SH_Belt_{side}", size=(0.80, 1.02, 0.08), location=(sx, 0.0, 1.30), bevel=0.016, mat=cream)
        add_beveled_box(f"SH_Plinth_{side}", size=(0.82, 1.04, 0.12), location=(sx, 0.0, 0.06), bevel=0.016, mat=cream)
        # Corner pilasters
        for px in (-0.34, 0.34):
            add_beveled_box(f"SH_Pilaster_{side}_{int(px*10)}", size=(0.09, 1.01, 2.50), location=(sx + px, 0.0, 1.28), bevel=0.01, mat=cream)

        # Upper-floor arched/framed windows
        for wx in (-0.17, 0.17):
            add_beveled_box(f"SH_UpFrame_{side}_{int(wx*10)}", size=(0.24, 0.08, 0.50), location=(sx + wx, -0.49, 1.98), bevel=0.01, mat=slate_dark)
            add_beveled_box(f"SH_UpGlass_{side}_{int(wx*10)}", size=(0.18, 0.05, 0.42), location=(sx + wx, -0.52, 1.98), bevel=0.006, mat=win_warm)
            add_beveled_box(f"SH_UpSill_{side}_{int(wx*10)}", size=(0.27, 0.12, 0.045), location=(sx + wx, -0.52, 1.72), bevel=0.008, mat=brass)
            # Decorative upper mini awning
            add_beveled_box(f"SH_UpAwning_{side}_{int(wx*10)}", size=(0.26, 0.18, 0.06), location=(sx + wx, -0.56, 2.26), rotation=(math.radians(28), 0, 0), bevel=0.01, mat=awning_teal if side == "R" else awning_red)

        # Ground-floor glowing storefront display window
        add_beveled_box(f"SH_ShopFrame_{side}", size=(0.56, 0.09, 0.62), location=(sx, -0.49, 0.56), bevel=0.012, mat=slate_dark)
        add_beveled_box(f"SH_ShopGlass_{side}", size=(0.48, 0.06, 0.54), location=(sx, -0.52, 0.56), bevel=0.006, mat=win_amber if side == "L" else win_warm)
        # Brass window mullions
        add_beveled_box(f"SH_MullionV_{side}", size=(0.025, 0.08, 0.54), location=(sx, -0.54, 0.56), bevel=0.003, mat=brass)
        add_beveled_box(f"SH_MullionH_{side}", size=(0.48, 0.08, 0.025), location=(sx, -0.54, 0.36), bevel=0.003, mat=brass)

        # Crisp 3D striped sloped storefront awnings (7 alternating ribs)
        stripe_count = 7
        total_w = 0.66
        stripe_w = total_w / stripe_count
        for s_i in range(stripe_count):
            ax = sx - total_w * 0.5 + (s_i + 0.5) * stripe_w
            s_mat = (awning_red if side == "L" else awning_teal) if s_i % 2 == 0 else cream
            add_beveled_box(
                f"SH_Awning_{side}_{s_i}",
                size=(stripe_w - 0.004, 0.36, 0.065),
                location=(ax, -0.62, 1.00),
                rotation=(math.radians(32), 0, 0),
                bevel=0.012,
                segments=1,
                mat=s_mat,
            )

    # Center V geometric brass skylight medallion + warm arch bridge accents (zero text)
    add_beveled_box("SH_ArchPlaque", size=(0.68, 0.16, 0.24), location=(0.0, -0.50, 1.18), bevel=0.02, mat=cream)
    add_beveled_box("SH_ArchPlaqueTrim", size=(0.56, 0.08, 0.15), location=(0.0, -0.56, 1.18), bevel=0.01, mat=brass)
    add_octahedron("SH_ArchGem", radius=0.075, location=(0.0, -0.61, 1.18), scale=(1.2, 0.45, 0.9), mat=win_warm)

    # Front plaza terrace strip connecting both storefronts cleanly
    add_beveled_box("SH_PlazaBase", size=(3.46, 0.72, 0.10), location=(0.0, -0.68, -0.05), bevel=0.02, mat=plaza_stone)
    add_beveled_box("SH_PlazaEdge", size=(3.50, 0.06, 0.06), location=(0.0, -1.03, -0.04), bevel=0.01, mat=brass)

    # Center glass sliding entrance doorway framed cleanly under the hollow M arch
    add_beveled_box("SH_EntryFrameTop", size=(1.62, 0.34, 0.10), location=(0.0, -0.34, 0.52), bevel=0.015, mat=brass)
    add_beveled_box("SH_EntryBackGlow", size=(1.50, 0.08, 0.48), location=(0.0, -0.18, 0.25), bevel=0.006, mat=win_warm)
    door_l = add_beveled_box("SH_DoorL", size=(0.39, 0.05, 0.48), location=(-0.195, -0.36, 0.25), bevel=0.008, mat=glass_door)
    door_r = add_beveled_box("SH_DoorR", size=(0.39, 0.05, 0.48), location=(0.195, -0.36, 0.25), bevel=0.008, mat=glass_door)
    # Fixed side glass panes joining legs smoothly to sliding doors
    add_beveled_box("SH_GlassSideL", size=(0.44, 0.05, 0.48), location=(-0.60, -0.34, 0.25), bevel=0.006, mat=glass_door)
    add_beveled_box("SH_GlassSideR", size=(0.44, 0.05, 0.48), location=(0.60, -0.34, 0.25), bevel=0.006, mat=glass_door)
    # Brass door frames on moving panels
    add_beveled_box("SH_DoorL_Bar", size=(0.035, 0.07, 0.48), location=(0.17, -0.02, 0.0), bevel=0.005, mat=brass, parent=door_l)
    add_beveled_box("SH_DoorR_Bar", size=(0.035, 0.07, 0.48), location=(-0.17, -0.02, 0.0), bevel=0.005, mat=brass, parent=door_r)

    # Planter boxes with stylized foliage spheres flanking the promenade
    for px in (-1.58, 1.58, -0.68, 0.68):
        add_beveled_box(f"SH_Planter_{int(px*100)}", size=(0.24, 0.24, 0.16), location=(px, -0.82, 0.08), bevel=0.015, mat=cream)
        add_sphere(f"SH_Bush_{int(px*100)}", radius=0.125, u_segs=14, v_segs=10, location=(px, -0.82, 0.23), scale=(1.0, 1.0, 0.85), mat=foliage)

    # 3 stylized miniature shopper capsules/pawns with shopping bags
    shopper_specs = [
        ("SH_ShopperA", (0.95, 0.36, 0.38), (0.98, 0.78, 0.24)),  # coral + gold bag
        ("SH_ShopperB", (0.14, 0.74, 0.78), (0.95, 0.42, 0.74)),  # teal + magenta bag
        ("SH_ShopperC", (0.96, 0.68, 0.22), (0.28, 0.52, 0.96)),  # amber + cobalt bag
    ]
    skin_mat = make_pbr_mat("SH_PawnHead", (0.96, 0.84, 0.72), roughness=0.32, coat=0.45)
    shoppers = []
    for s_name, body_col, bag_col in shopper_specs:
        pivot = add_empty(s_name, location=(0.0, -0.78, 0.0))
        b_mat = make_pbr_mat(f"{s_name}_Body", body_col, roughness=0.26, coat=0.75)
        bag_mat = make_pbr_mat(f"{s_name}_Bag", bag_col, roughness=0.30, coat=0.45)
        add_cylinder(f"{s_name}_Torso", radius=0.072, depth=0.22, segs=16, location=(0, 0, 0.14), bevel=0.032, mat=b_mat, parent=pivot)
        add_sphere(f"{s_name}_Head", radius=0.062, u_segs=16, v_segs=12, location=(0, 0, 0.31), mat=skin_mat, parent=pivot)
        add_beveled_box(f"{s_name}_Bag", size=(0.085, 0.045, 0.095), location=(0.095, 0.0, 0.12), bevel=0.01, mat=bag_mat, parent=pivot)
        shoppers.append(pivot)

    def animate(theta):
        # Entrance doors smoothly slide open & closed (peak open at theta=pi/2 and 3*pi/2? No: (1 - cos(theta))/2 peaks at pi!)
        open_amt = 0.5 * (1.0 - math.cos(theta))
        slide = 0.24 * open_amt
        door_l.location.x = -0.195 - slide
        door_r.location.x = 0.195 + slide

        # Shopper A glides along front plaza right->center and dips toward open doorway cleanly at theta=pi
        ax = 0.95 * math.sin(theta)
        ay = -0.82 + 0.28 * (0.5 * (1.0 - math.cos(theta)))
        shoppers[0].location = Vector((ax, ay, 0.0 + 0.016 * abs(math.sin(2 * theta))))
        shoppers[0].rotation_euler = Euler((0, 0, math.atan2(-0.28 * math.sin(theta), 0.95 * math.cos(theta)) * 0.35), "XYZ")

        # Shopper B strolls across front-left promenade smoothly
        bx = -0.92 + 0.52 * math.cos(theta + 0.4)
        by = -0.86 + 0.10 * math.sin(theta + 0.4)
        shoppers[1].location = Vector((bx, by, 0.014 * abs(math.sin(2 * theta + 0.8))))

        # Shopper C strolls across front-right promenade smoothly
        cx = 0.92 + 0.48 * math.cos(theta + math.pi - 0.3)
        cy = -0.84 - 0.09 * math.sin(theta + math.pi - 0.3)
        shoppers[2].location = Vector((cx, cy, 0.014 * abs(math.sin(2 * theta + 1.6))))

        # Subtle inviting window glow breathe
        set_emission_strength(win_warm, 2.75 + 0.45 * math.sin(theta))
        set_emission_strength(win_amber, 2.35 + 0.40 * math.cos(theta))

    animate(0.45)
    return animate, bloom_ok


def build_games(res_x, res_y, samples, use_bloom=True):
    """Retro-futuristic neon arcade-cabinet M with animated CRT screens, chasing LED rails, joysticks & buttons."""
    clear_scene()
    bloom_ok = configure_scene(res_x, res_y, samples=samples, use_bloom=use_bloom)
    setup_camera(target=(0.0, -0.05, 1.28), distance=8.35, azim_deg=-20.0, elev_deg=15.0, lens=52.0)
    setup_three_point_rim_lights(
        key_color=(0.95, 0.92, 1.0),
        rim_left_color=(0.04, 0.88, 1.0),
        rim_right_color=(1.0, 0.08, 0.62),
        fill_color=(0.60, 0.24, 1.0),
        key_energy=180.0,
        rim_energy=360.0,
    )

    slate = make_pbr_mat("GM_Slate", (0.08, 0.09, 0.16), metallic=0.76, roughness=0.22, coat=0.85)
    bezel = make_pbr_mat("GM_Bezel", (0.03, 0.03, 0.06), metallic=0.50, roughness=0.12, coat=1.0)
    chrome = make_pbr_mat("GM_Chrome", (0.90, 0.92, 0.98), metallic=1.0, roughness=0.10)
    amber_slot = make_pbr_mat("GM_AmberSlot", (1.0, 0.52, 0.06), emission_color=(1.0, 0.48, 0.04), emission_strength=2.6)
    marq_mat = make_pbr_mat("GM_Marquee", (1.0, 0.10, 0.64), emission_color=(1.0, 0.08, 0.60), emission_strength=2.6)
    marq_mat_r = make_pbr_mat("GM_MarqueeR", (0.04, 0.86, 1.0), emission_color=(0.02, 0.82, 1.0), emission_strength=2.6)

    # Sculpted arcade-cabinet M body
    build_m_solid("GM_CabinetM", depth=0.98, bevel=0.055, segments=3, mat=slate)

    # Back neon contour halo + 16-segment chasing front LED rail
    back_neon = make_pbr_mat("GM_BackNeon", (0.95, 0.10, 0.68), emission_color=(0.95, 0.08, 0.62), emission_strength=2.5)
    build_m_contour_tube("GM_BackRail", y_pos=0.50, radius=0.036, outset=0.02, mat=back_neon)

    led_mats = []
    def _make_led(seg_i):
        m = make_pbr_mat(f"GM_LED_{seg_i:02d}", (0.04, 0.88, 1.0), emission_color=(0.04, 0.85, 1.0), emission_strength=1.8)
        led_mats.append(m)
        return m
    build_m_contour_segments("GM_LED", y_pos=-0.51, radius=0.038, outset=0.015, num_segs=16, mat_factory=_make_led)

    # Twin recessed CRT mini-screens with animated synthwave shader
    crt_mat_l, crt_phase_l = make_crt_wave_mat("GM_CRT_L", (0.02, 0.88, 1.0), (1.0, 0.06, 0.66), (1.0, 0.56, 0.06))
    crt_mat_r, crt_phase_r = make_crt_wave_mat("GM_CRT_R", (1.0, 0.08, 0.62), (0.04, 0.86, 1.0), (0.52, 0.12, 1.0))
    for _cm in (crt_mat_l, crt_mat_r):
        _bsdf = _cm.node_tree.nodes.get("Principled BSDF")
        if _bsdf and "Emission Strength" in _bsdf.inputs:
            _bsdf.inputs["Emission Strength"].default_value = 1.85

    for side, sx, m_mat, crt_mat in (("L", -1.185, marq_mat, crt_mat_l), ("R", 1.185, marq_mat_r, crt_mat_r)):
        # Glowing top marquee bar
        add_beveled_box(f"GM_MarqueeBox_{side}", size=(0.64, 0.24, 0.22), location=(sx, -0.45, 2.38), bevel=0.016, mat=bezel)
        add_beveled_box(f"GM_MarqueeLight_{side}", size=(0.56, 0.06, 0.14), location=(sx, -0.56, 2.38), bevel=0.008, mat=m_mat)

        # Recessed CRT bezel & curved glowing screen
        add_beveled_box(f"GM_CRTFrame_{side}", size=(0.62, 0.14, 0.56), location=(sx, -0.49, 1.82), bevel=0.02, mat=bezel)
        add_beveled_box(f"GM_CRTScreen_{side}", size=(0.50, 0.08, 0.44), location=(sx, -0.53, 1.82), bevel=0.025, segments=3, mat=crt_mat)

        # Slanted control deck lip
        add_beveled_box(f"GM_Deck_{side}", size=(0.68, 0.44, 0.12), location=(sx, -0.62, 1.38), rotation=(math.radians(18), 0, 0), bevel=0.02, mat=slate)

        # Coin-door accents at lower leg bases
        add_beveled_box(f"GM_CoinDoor_{side}", size=(0.44, 0.08, 0.56), location=(sx, -0.49, 0.48), bevel=0.016, mat=bezel)
        for slot_x in (-0.10, 0.10):
            add_beveled_box(f"GM_CoinSlot_{side}_{int(slot_x*100)}", size=(0.08, 0.05, 0.13), location=(sx + slot_x, -0.53, 0.52), bevel=0.006, mat=amber_slot)

    # Twin joysticks on the left and right slanted decks
    joy_pivots = []
    for side, jx, ball_col in (("L", -1.32, (1.0, 0.18, 0.68)), ("R", 1.05, (0.12, 0.94, 1.0))):
        jp = add_empty(f"GM_JoyPivot_{side}", location=(jx, -0.68, 1.44))
        add_cylinder(f"GM_JoyCollar_{side}", radius=0.068, depth=0.03, segs=18, location=(0, 0, 0.0), mat=bezel, parent=jp)
        add_cylinder(f"GM_JoyShaft_{side}", radius=0.020, depth=0.22, segs=14, location=(0, 0, 0.11), mat=chrome, parent=jp)
        b_mat = make_pbr_mat(f"GM_JoyBall_{side}", ball_col, roughness=0.08, coat=1.0, emission_color=ball_col, emission_strength=1.8)
        add_sphere(f"GM_JoyBall_{side}", radius=0.078, u_segs=18, v_segs=14, location=(0, 0, 0.24), mat=b_mat, parent=jp)
        joy_pivots.append(jp)

    # 6 chunky glowing arcade buttons arranged visibly across the decks & center V panel
    btn_specs = [
        ((-1.08, -0.71, 1.46), (0.14, 0.96, 1.0)),
        ((-0.96, -0.65, 1.48), (1.0, 0.80, 0.18)),
        ((1.28, -0.71, 1.46), (1.0, 0.20, 0.72)),
        ((1.40, -0.65, 1.48), (0.35, 1.0, 0.45)),
        ((-0.24, -0.52, 0.94), (1.0, 0.42, 0.22)),
        ((0.24, -0.52, 0.94), (0.68, 0.30, 1.0)),
    ]
    buttons = []
    for i, (pos, col) in enumerate(btn_specs):
        bm = make_pbr_mat(f"GM_BtnMat_{i}", col, roughness=0.14, coat=0.95, emission_color=col, emission_strength=2.2)
        rot = (math.radians(-72), 0, 0) if i < 4 else (math.radians(90), 0, 0)
        add_cylinder(f"GM_BtnRing_{i}", radius=0.068, depth=0.03, segs=16, location=pos, rotation=rot, mat=bezel)
        cap = add_cylinder(f"GM_BtnCap_{i}", radius=0.052, depth=0.065, segs=16, location=pos, rotation=rot, bevel=0.015, mat=bm)
        buttons.append((cap, bm, Vector(pos), i))

    def animate(theta):
        # Seamless chasing neon pulse around all 16 M perimeter segments
        head = (theta / (2.0 * math.pi)) * 16.0
        for i, m in enumerate(led_mats):
            # Shortest circular distance
            d = min((i - head) % 16.0, (head - i) % 16.0)
            pulse = math.exp(-(d * d) / 4.2)
            # Blend vibrant cyan -> magenta -> amber across the perimeter
            t_col = i / 16.0
            if t_col < 0.33:
                col = (0.02, 0.88, 1.0)
            elif t_col < 0.66:
                col = (1.0, 0.08, 0.66)
            else:
                col = (1.0, 0.56, 0.08)
            set_emission_strength(m, 0.85 + 3.2 * pulse, color=col)

        # Seamless CRT neon band scrolling
        crt_phase_l.outputs[0].default_value = theta
        crt_phase_r.outputs[0].default_value = -theta + math.pi

        # Joysticks tilt cleanly in playful periodic arcs
        joy_pivots[0].rotation_euler = Euler((math.radians(16) * math.sin(theta), math.radians(18) * math.cos(theta), 0), "XYZ")
        joy_pivots[1].rotation_euler = Euler((math.radians(16) * math.cos(2 * theta), math.radians(-16) * math.sin(theta), 0), "XYZ")

        # Staggered chunky button press wave
        for cap, bm, base_pos, idx in buttons:
            press = max(0.0, math.sin(theta + idx * (2.0 * math.pi / len(buttons)))) ** 2
            offset_y = 0.042 * press
            offset_z = -0.025 * press if idx < 4 else 0.0
            cap.location = Vector((base_pos.x, base_pos.y + offset_y, base_pos.z + offset_z))
            set_emission_strength(bm, 1.8 + 3.4 * press)

    animate(0.0)
    return animate, bloom_ok
