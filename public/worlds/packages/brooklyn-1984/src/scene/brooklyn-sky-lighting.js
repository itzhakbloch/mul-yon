// Brooklyn sky dome, PMREM environment, sun/hemisphere lights, night starfield,
// pooled street-lamp point lights, and the dirty-checked atmosphere ramp.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { getBrooklynAtmosphere } from "./brooklyn-look.js";
import { rgbToHex } from "./brooklyn-common.js";

const LAMP_LIGHT_COUNT = 4;
const ATMOSPHERE_NIGHT_EPSILON = 0.002;
const ATMOSPHERE_PHASE_EPSILON = 0.001;
const LAMP_MOVE_EPSILON_SQ = 0.0625;
const LAMP_GLOW_EPSILON = 0.01;

const INTERIOR_LIGHTING_PROFILES = Object.freeze({
  "corner-pharmacy": Object.freeze({ sunScale: 0.6, hemiScale: 0.65, envScale: 0.45 })
});
const DEFAULT_INTERIOR_LIGHTING_PROFILE = Object.freeze({ sunScale: 1, hemiScale: 1, envScale: 1 });
const INTERIOR_LIGHTING_FADE_SPEED = 4.5;
const INTERIOR_LIGHTING_FADE_EPSILON = 0.002;

function getInteriorLightingProfile(interiorBuildingId) {
  if (typeof interiorBuildingId !== "string" || !interiorBuildingId) return DEFAULT_INTERIOR_LIGHTING_PROFILE;
  return INTERIOR_LIGHTING_PROFILES[interiorBuildingId] || DEFAULT_INTERIOR_LIGHTING_PROFILE;
}

export function createSkyLighting({
  THREE,
  scene,
  renderer = null,
  assetLoader = null,
  Sky = null,
  data,
  initialNightAmount = 0,
  initialClockHour = null,
  isCoarsePointer = false,
  qualityProfile = null
} = {}) {
  const initialAtmosphere = getBrooklynAtmosphere(initialNightAmount, initialClockHour);
  const fogColor = new THREE.Color(rgbToHex(initialAtmosphere.fogColor, 0x7a8a96));
  const exteriorFog = new THREE.FogExp2(fogColor.getHex(), 0.0032 + initialNightAmount * 0.0018);
  scene.fog = exteriorFog;
  scene.background = fogColor.clone();

  // Calm PMREM environment bake. The un-tonemapped Sky shader can easily flood
  // MeshStandardMaterial with white bounce, so the bake itself is subdued and
  // scene.environmentIntensity is throttled on every atmosphere change.
  const sunDirection = new THREE.Vector3(0.42, 0.55, -0.72).normalize();
  let envRenderTarget = null;
  let envRenderTargetDisposed = false;
  function makeIdempotentDispose(target) {
    if (!target || typeof target.dispose !== "function" || !Object.isExtensible(target)) return target;
    const originalDispose = target.dispose.bind(target);
    let targetDisposed = false;
    target.dispose = () => {
      if (targetDisposed) return;
      targetDisposed = true;
      originalDispose();
    };
    return target;
  }
  const proceduralEnv = assetLoader?.buildProceduralSkyEnvironment?.({
    Sky,
    sunDirection,
    turbidity: 3.2,
    rayleigh: 1.3,
    mieCoefficient: 0.0035,
    mieDirectionalG: 0.76
  });
  if (proceduralEnv) {
    scene.environment = proceduralEnv.envMap;
    envRenderTarget = makeIdempotentDispose(proceduralEnv.renderTarget);
  }
  // The procedural sky probe is the neutral daylight bounce. The local HDRI is
  // a warm dusk bake, so it is only adopted once the clock reaches evening;
  // swapping it in during bright morning daylight is what made the street open
  // bright and then suddenly sink into a dim sunset look.
  const proceduralEnvMap = proceduralEnv?.envMap || null;
  let hdrEnvironmentMap = null;
  function disposeProceduralEnvironment() {
    if (!envRenderTarget || envRenderTargetDisposed) return false;
    if (scene.environment === envRenderTarget.texture) return false;
    envRenderTargetDisposed = true;
    const target = envRenderTarget;
    envRenderTarget = null;
    target.dispose?.();
    return true;
  }
  scene.environmentIntensity = initialAtmosphere.environmentIntensity;

  // Full sky dome
  let skyMesh = null;
  if (Sky) {
    skyMesh = new Sky();
    skyMesh.scale.setScalar(420);
    const u = skyMesh.material.uniforms;
    u.turbidity.value = initialAtmosphere.skyUniforms.turbidity;
    u.rayleigh.value = initialAtmosphere.skyUniforms.rayleigh;
    u.mieCoefficient.value = initialAtmosphere.skyUniforms.mieCoefficient;
    u.mieDirectionalG.value = initialAtmosphere.skyUniforms.mieDirectionalG;
    if (u.cloudCoverage) u.cloudCoverage.value = initialAtmosphere.skyUniforms.cloudCoverage;
    if (u.showSunDisc) u.showSunDisc.value = initialAtmosphere.skyUniforms.sunDisc;
    u.sunPosition.value.copy(sunDirection).multiplyScalar(400);
    scene.add(skyMesh);
  }

  // Lighting: warm directional sun with soft shadows + subtle hemisphere fill.
  const sunLight = new THREE.DirectionalLight(
    rgbToHex(initialAtmosphere.sunColor, 0xfff0d6),
    initialAtmosphere.sunIntensity
  );
  sunLight.position.set(28, 42, -46);
  sunLight.castShadow = true;
  // Desktop keeps the sharp 2048 map; the mobile preset drops to 512 (1.00 MB).
  const shadowSize = Number.isFinite(qualityProfile?.sunShadowMapSize)
    ? qualityProfile.sunShadowMapSize
    : (isCoarsePointer ? 1024 : 2048);
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 140;
  sunLight.shadow.camera.left = -28;
  sunLight.shadow.camera.right = 28;
  sunLight.shadow.camera.top = 56;
  sunLight.shadow.camera.bottom = -56;
  // The 2048 map spans ~112m, so one shadow texel is ~5.5cm: a normal bias at
  // least that large is what stops acne from crawling across brick facades.
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.05;
  scene.add(sunLight);

  const hemiLight = new THREE.HemisphereLight(
    rgbToHex(initialAtmosphere.hemiSkyColor, 0xbcd6ee),
    rgbToHex(initialAtmosphere.hemiGroundColor, 0x6b5a46),
    initialAtmosphere.hemiIntensity
  );
  scene.add(hemiLight);

  // Night starfield (strictly gated by the atmosphere curve; never visible by day)
  const starConfig = data?.starField || { count: 600, seed: 1984, radius: 140, baseHeight: 3, minElevation: 0.18, maxElevation: 1.42 };
  const starCount = Math.min(900, starConfig.count || 600);
  const starPositions = new Float32Array(starCount * 3);
  let starSeed = (starConfig.seed || 1984) >>> 0;
  const nextRand = () => {
    starSeed = (1664525 * starSeed + 1013904223) >>> 0;
    return starSeed / 4294967296;
  };
  for (let i = 0; i < starCount; i += 1) {
    const az = nextRand() * Math.PI * 2;
    const el = (starConfig.minElevation ?? 0.18) + nextRand() * ((starConfig.maxElevation ?? 1.42) - (starConfig.minElevation ?? 0.18));
    const rad = (starConfig.radius ?? 140) + nextRand() * 20;
    const horiz = Math.cos(el) * rad;
    starPositions[i * 3] = Math.sin(az) * horiz;
    starPositions[i * 3 + 1] = Math.sin(el) * rad + (starConfig.baseHeight ?? 3);
    starPositions[i * 3 + 2] = -Math.cos(az) * horiz;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    color: rgbToHex(starConfig.color, 0xffeacc),
    size: Math.max(1, starConfig.minSize ? starConfig.minSize * 0.45 : 1.2),
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false
  });
  const starField = new THREE.Points(starGeo, starMat);
  starField.visible = false;
  scene.add(starField);

  // Unified pooled exterior point lights (street lamps, alley sconces, and rear
  // connector fixtures). At most LAMP_LIGHT_COUNT = 4 lights exist in the scene,
  // and all selection buffers are preallocated (zero per-frame allocations).
  const lampPointLights = [];
  let lampList = [];
  const nearestLamps = new Array(LAMP_LIGHT_COUNT).fill(null);
  const nearestDistSq = new Array(LAMP_LIGHT_COUNT).fill(Infinity);
  const lampCache = { x: Infinity, z: Infinity, mode: "", nightAmount: -1, glow: -1, lampCount: -1 };

  function normalizeFixture(item) {
    if (!item) return null;
    if (Number.isFinite(item.x) && Number.isFinite(item.z)) {
      return {
        x: item.x,
        y: Number.isFinite(item.y) ? item.y : 4.2,
        z: item.z,
        color: Number.isFinite(item.color) ? item.color : 0xffb85f,
        distance: Number.isFinite(item.distance) ? item.distance : 20,
        decay: Number.isFinite(item.decay) ? item.decay : 1.6,
        dayEnabled: Boolean(item.dayEnabled),
        baseIntensity: Number.isFinite(item.baseIntensity) ? item.baseIntensity : 0,
        nightIntensity: Number.isFinite(item.nightIntensity) ? item.nightIntensity : 0,
        glowScale: Number.isFinite(item.glowScale) ? item.glowScale : 0,
        fadeStartSq: Number.isFinite(item.fadeStartSq) ? item.fadeStartSq : 20 * 20,
        fadeEndSq: Number.isFinite(item.fadeEndSq) ? item.fadeEndSq : 38 * 38
      };
    }
    if (!Array.isArray(item.position)) return null;
    const lx = item.position[0];
    const inward = lx < 0 ? 1 : -1;
    return {
      x: lx + inward * 1.05,
      y: 4.85,
      z: item.position[2],
      color: 0xffb85f,
      distance: 24,
      decay: 1.5,
      dayEnabled: false,
      baseIntensity: 0,
      nightIntensity: 0,
      glowScale: 10.5,
      fadeStartSq: 20 * 20,
      fadeEndSq: 38 * 38
    };
  }

  function selectNearestLamps(px, pz, nightOn) {
    for (let i = 0; i < LAMP_LIGHT_COUNT; i += 1) {
      nearestLamps[i] = null;
      nearestDistSq[i] = Infinity;
    }
    for (let l = 0; l < lampList.length; l += 1) {
      const fixture = lampList[l];
      if (!fixture.dayEnabled && !nightOn) continue;
      const dx = fixture.x - px;
      const dz = fixture.z - pz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= nearestDistSq[LAMP_LIGHT_COUNT - 1]) continue;
      let slot = LAMP_LIGHT_COUNT - 1;
      while (slot > 0 && d2 < nearestDistSq[slot - 1]) {
        nearestDistSq[slot] = nearestDistSq[slot - 1];
        nearestLamps[slot] = nearestLamps[slot - 1];
        slot -= 1;
      }
      nearestDistSq[slot] = d2;
      nearestLamps[slot] = fixture;
    }
  }

  function setLampPositions(list) {
    const normalized = [];
    if (Array.isArray(list)) {
      for (let i = 0; i < list.length; i += 1) {
        const fixture = normalizeFixture(list[i]);
        if (fixture) normalized.push(fixture);
      }
    }
    lampList = normalized;
    const count = Math.min(LAMP_LIGHT_COUNT, lampList.length);
    for (const light of lampPointLights) scene.remove(light);
    lampPointLights.length = 0;
    for (let i = 0; i < count; i += 1) {
      const pl = new THREE.PointLight(0xffb85f, 0, 20, 1.6);
      scene.add(pl);
      lampPointLights.push(pl);
    }
    lampCache.lampCount = -1;
  }

  function updateLampLights(playerPosition, mode, nightAmount) {
    const isExterior = mode === "exterior";
    const nightOn = isExterior && nightAmount >= 0.18;
    const px = playerPosition?.[0] ?? 0;
    const pz = playerPosition?.[2] ?? 0;
    const glow = currentAtmosphere?.lampGlow ?? 0;
    const movedSq = (px - lampCache.x) * (px - lampCache.x) + (pz - lampCache.z) * (pz - lampCache.z);
    if (
      movedSq <= LAMP_MOVE_EPSILON_SQ &&
      mode === lampCache.mode &&
      Math.abs(nightAmount - lampCache.nightAmount) <= ATMOSPHERE_NIGHT_EPSILON &&
      Math.abs(glow - lampCache.glow) <= LAMP_GLOW_EPSILON &&
      lampList.length === lampCache.lampCount
    ) {
      return;
    }
    lampCache.x = px;
    lampCache.z = pz;
    lampCache.mode = mode;
    lampCache.nightAmount = nightAmount;
    lampCache.glow = glow;
    lampCache.lampCount = lampList.length;
    if (!isExterior) {
      for (let i = 0; i < lampPointLights.length; i += 1) lampPointLights[i].intensity = 0;
      return;
    }
    selectNearestLamps(px, pz, nightOn);
    for (let i = 0; i < lampPointLights.length; i += 1) {
      const light = lampPointLights[i];
      const fixture = nearestLamps[i];
      if (!fixture) {
        light.intensity = 0;
        continue;
      }
      const d2 = nearestDistSq[i];
      let fade = 1;
      if (d2 > fixture.fadeStartSq) {
        const span = Math.max(1, fixture.fadeEndSq - fixture.fadeStartSq);
        fade = Math.max(0, 1 - (d2 - fixture.fadeStartSq) / span);
      }
      const base = fixture.glowScale > 0
        ? (nightOn ? glow * fixture.glowScale : 0)
        : (fixture.baseIntensity + nightAmount * fixture.nightIntensity);
      light.position.set(fixture.x, fixture.y, fixture.z);
      light.color.setHex(fixture.color);
      light.distance = fixture.distance;
      light.decay = fixture.decay;
      light.intensity = base * fade;
    }
  }

  let currentAtmosphere = initialAtmosphere;
  const applied = { night: NaN, phase: NaN, mode: "", reducedMotion: false, skyVisible: null, interiorBuildingId: null };
  const smoothedScales = { sunScale: 1, hemiScale: 1, envScale: 1 };

  function resolveEnvironment() {
    // Keep one continuous IBL probe so dusk/evening transitions and async HDRI
    // loads never hard-swap scene.environment in a single frame.
    return proceduralEnvMap || hdrEnvironmentMap || null;
  }

  /**
   * Register a fallback HDR environment map. The continuous procedural sky probe
   * stays active whenever it exists (no hard-swap pop); the HDR map is used only
   * when no procedural probe is available.
   */
  function setHdrEnvironment(envMap) {
    hdrEnvironmentMap = envMap || null;
    const next = resolveEnvironment(currentAtmosphere);
    if (next && scene.environment !== next) scene.environment = next;
  }

  function applyLightScales(atmo) {
    sunLight.intensity = atmo.sunIntensity * smoothedScales.sunScale;
    hemiLight.intensity = atmo.hemiIntensity * smoothedScales.hemiScale;
    scene.environmentIntensity = atmo.environmentIntensity * smoothedScales.envScale;
  }

  function syncInteriorLightingScales(interiorBuildingId, dt = null, reducedMotion = false) {
    const target = getInteriorLightingProfile(interiorBuildingId);
    const canLerp = Number.isFinite(dt) && dt > 0 && !reducedMotion;
    let changed = false;
    for (const key of ["sunScale", "hemiScale", "envScale"]) {
      const next = canLerp
        ? smoothedScales[key] + (target[key] - smoothedScales[key]) * (1 - Math.exp(-dt * INTERIOR_LIGHTING_FADE_SPEED))
        : target[key];
      if (Math.abs(next - smoothedScales[key]) > 1e-6) changed = true;
      smoothedScales[key] = next;
    }
    let converging = false;
    for (const key of ["sunScale", "hemiScale", "envScale"]) {
      if (Math.abs(smoothedScales[key] - target[key]) > INTERIOR_LIGHTING_FADE_EPSILON) {
        converging = true;
        break;
      }
    }
    return { changed, converging, target };
  }

  function applyAtmosphere(atmo, { clockPhase, mode, reducedMotion, simTime, skyVisible = null }) {
    // Solar arc: elevation from the atmosphere curve, azimuth drifting with the
    // clock. The signed sine term keeps the morning sun east of noon and the
    // evening sun west, so 08:00 and 18:00 never share one shadow direction.
    const solarAngle = clockPhase * Math.PI * 2;
    const azimuth = Math.cos(solarAngle) * 0.9 - 0.2 - Math.sin(solarAngle) * 0.55;
    const elevation = atmo.sunElevation;
    const cosEl = Math.cos(elevation);
    sunDirection.set(Math.sin(azimuth) * cosEl, Math.sin(elevation), -Math.cos(azimuth) * cosEl).normalize();
    const skyOn = skyVisible === null ? mode === "exterior" : Boolean(skyVisible);

    // Directional light stays shadow-stable above the horizon; at night it
    // becomes a cool moon fill from the opposite azimuth.
    const nightAmount = atmo.nightAmount;
    if (skyMesh) {
      // Hide Preetham sky dome at deep night so the rich navy twilight
      // scene.background shows behind the stars instead of pure black.
      skyMesh.visible = skyOn && nightAmount < 0.78;
      // Keep Preetham sun elevation slightly above the horizon while visible
      // so late-evening dusk (elevation < 0, nightAmount < 0.78) renders a
      // warm dusk gradient instead of a pure #000000 sky void.
      const skyElevation = Math.max(0.012, elevation);
      const cosSkyEl = Math.cos(skyElevation);
      const u = skyMesh.material.uniforms;
      u.sunPosition.value.set(Math.sin(azimuth) * cosSkyEl, Math.sin(skyElevation), -Math.cos(azimuth) * cosSkyEl).normalize().multiplyScalar(400);
      u.turbidity.value = atmo.skyUniforms.turbidity;
      u.rayleigh.value = atmo.skyUniforms.rayleigh;
      u.mieCoefficient.value = atmo.skyUniforms.mieCoefficient;
      u.mieDirectionalG.value = atmo.skyUniforms.mieDirectionalG;
      if (u.cloudCoverage) u.cloudCoverage.value = atmo.skyUniforms.cloudCoverage;
      if (u.showSunDisc) u.showSunDisc.value = atmo.skyUniforms.sunDisc;
      if (u.time) u.time.value = reducedMotion ? 0 : simTime;
    }
    const lightElevation = Math.max(0.16, Math.abs(elevation));
    const lightAzimuth = nightAmount > 0.78 ? azimuth + Math.PI : azimuth;
    const cosL = Math.cos(lightElevation);
    sunLight.position
      .set(Math.sin(lightAzimuth) * cosL, Math.sin(lightElevation), -Math.cos(lightAzimuth) * cosL)
      .multiplyScalar(68);
    sunLight.color.setHex(rgbToHex(atmo.sunColor, 0xfff0d6));

    hemiLight.color.setHex(rgbToHex(atmo.hemiSkyColor, 0xbcd6ee));
    hemiLight.groundColor.setHex(rgbToHex(atmo.hemiGroundColor, 0x6b5a46));
    applyLightScales(atmo);

    fogColor.setHex(rgbToHex(atmo.fogColor, 0x7a8a96));
    exteriorFog.color.copy(fogColor);
    exteriorFog.density = 0.0032 + nightAmount * 0.0018;
    scene.fog = mode === "exterior" ? exteriorFog : null;
    scene.background.copy(fogColor);
    const envMap = resolveEnvironment(atmo);
    if (envMap) scene.environment = envMap;
    if (renderer) renderer.toneMappingExposure = atmo.exposure;

    // Stars are strictly night-only so a bright sky can never show specks.
    starMat.opacity = atmo.starOpacity;
    starField.visible = atmo.starOpacity > 0.02 && skyOn;
  }

  /**
   * Advance the atmosphere visuals. Returns the freshly computed atmosphere only
   * when the dirty check crossed an epsilon (or on the first frame), else null.
   */
  function update({ clockPhase, clockHour = null, nightAmount, mode = "exterior", reducedMotion = false, simTime = 0, playerPosition = null, skyVisible = null, interiorBuildingId = null, dt = null } = {}) {
    const skyVisibleNow = skyVisible === null ? mode === "exterior" : Boolean(skyVisible);
    const interiorBuildingNow = typeof interiorBuildingId === "string" && interiorBuildingId ? interiorBuildingId : null;
    const atmosphereChanged =
      !Number.isFinite(applied.night) ||
      Math.abs(nightAmount - applied.night) > ATMOSPHERE_NIGHT_EPSILON ||
      Math.abs(clockPhase - applied.phase) > ATMOSPHERE_PHASE_EPSILON ||
      mode !== applied.mode ||
      skyVisibleNow !== applied.skyVisible ||
      reducedMotion !== applied.reducedMotion;
    const firstUpdate = !Number.isFinite(applied.night);
    const scaleState = syncInteriorLightingScales(interiorBuildingNow, firstUpdate ? null : dt, reducedMotion);
    const interiorChanged = interiorBuildingNow !== applied.interiorBuildingId;
    let changedAtmosphere = null;
    if (atmosphereChanged || interiorChanged) {
      applied.night = nightAmount;
      applied.phase = clockPhase;
      applied.mode = mode;
      applied.skyVisible = skyVisibleNow;
      applied.interiorBuildingId = interiorBuildingNow;
      applied.reducedMotion = reducedMotion;
      currentAtmosphere = getBrooklynAtmosphere(nightAmount, clockHour);
      applyAtmosphere(currentAtmosphere, { clockPhase, mode, reducedMotion, simTime, skyVisible: skyVisibleNow });
      changedAtmosphere = currentAtmosphere;
    } else if (scaleState.changed || scaleState.converging) {
      // Smooth doorway fade: update only light multipliers while converging.
      // Keep atmosphere/fog/background/exposure untouched and do not spam
      // getBrooklynAtmosphere() or downstream "changed atmosphere" work.
      applyLightScales(currentAtmosphere);
    }
    updateLampLights(playerPosition, mode, nightAmount);
    return changedAtmosphere;
  }

  return {
    shadowSize,
    get envRenderTarget() { return envRenderTarget; },
    get hasProceduralEnvironment() { return Boolean(proceduralEnvMap); },
    disposeProceduralEnvironment,
    setHdrEnvironment,
    setLampPositions,
    update
  };
}
