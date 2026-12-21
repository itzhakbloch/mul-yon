// Local, provenance-registered Brooklyn PBR maps. Procedural maps remain the
// synchronous fallback until each local texture has loaded successfully.

export const BROOKLYN_LOCAL_PBR_TEXTURES = Object.freeze([
  { surface: "brick", channel: "diffuse", file: "red_brick_diff_1k.jpg" },
  { surface: "brick", channel: "normal", file: "red_brick_nor_gl_1k.jpg" },
  { surface: "brick", channel: "roughness", file: "red_brick_rough_1k.jpg" },
  { surface: "asphalt", channel: "diffuse", file: "asphalt_02_diff_1k.jpg" },
  { surface: "asphalt", channel: "normal", file: "asphalt_02_nor_gl_1k.jpg" },
  { surface: "asphalt", channel: "roughness", file: "asphalt_02_rough_1k.jpg" },
  { surface: "concrete", channel: "diffuse", file: "concrete_layers_diff_1k.jpg" },
  { surface: "concrete", channel: "normal", file: "concrete_layers_nor_gl_1k.jpg" },
  { surface: "concrete", channel: "roughness", file: "concrete_layers_rough_1k.jpg" },
  { surface: "wood", channel: "diffuse", file: "coated_pine_diff_1k.jpg" },
  { surface: "wood", channel: "normal", file: "coated_pine_nor_gl_1k.jpg" },
  { surface: "wood", channel: "roughness", file: "coated_pine_rough_1k.jpg" },
  { surface: "stone", channel: "diffuse", file: "plastered_stone_wall_diff_1k.jpg" },
  { surface: "stone", channel: "normal", file: "plastered_stone_wall_nor_gl_1k.jpg" },
  { surface: "stone", channel: "roughness", file: "plastered_stone_wall_rough_1k.jpg" }
]);

export const BROOKLYN_LOCAL_PBR_NORMAL_SCALES = Object.freeze({
  brick: 0.62,
  asphalt: 0.55,
  concrete: 0.62,
  wood: 0.58,
  stone: 0.58
});

export function isBrooklynProceduralRenderer(searchString = "") {
  if (typeof searchString !== "string") return false;
  return new URLSearchParams(searchString).get("renderer")?.toLowerCase() === "procedural";
}

export function tagBrooklynLocalPbrMaterial(material, surface) {
  if (material?.userData) material.userData.brooklynLocalPbrSurface = surface;
  return material;
}

export function loadBrooklynLocalPbrTextures(THREE, {
  disposables = [],
  anisotropy = 1,
  repeats = {},
  enabled = true,
  searchString = "",
  onTexture = () => {}
} = {}) {
  let disposed = false;
  if (!enabled || isBrooklynProceduralRenderer(searchString) || typeof THREE?.TextureLoader !== "function") {
    return { dispose() { disposed = true; } };
  }

  const loader = new THREE.TextureLoader();
  const safeAnisotropy = Math.max(1, Number.isFinite(anisotropy) ? anisotropy : 1);
  const registeredTextures = new Set();
  const trackTexture = texture => {
    if (Array.isArray(disposables) && texture && !registeredTextures.has(texture)) {
      registeredTextures.add(texture);
      disposables.push(texture);
    }
  };

  for (const entry of BROOKLYN_LOCAL_PBR_TEXTURES) {
    const url = `./assets/textures/brooklyn/${entry.file}`;
    try {
      const texture = loader.load(url, loadedTexture => {
        if (disposed) {
          loadedTexture.dispose?.();
          return;
        }

        loadedTexture.colorSpace = entry.channel === "diffuse"
          ? THREE.SRGBColorSpace
          : THREE.NoColorSpace;
        loadedTexture.wrapS = THREE.RepeatWrapping;
        loadedTexture.wrapT = THREE.RepeatWrapping;
        loadedTexture.generateMipmaps = true;
        loadedTexture.minFilter = THREE.LinearMipmapLinearFilter;
        loadedTexture.magFilter = THREE.LinearFilter;
        loadedTexture.anisotropy = safeAnisotropy;
        const repeat = repeats[entry.surface] || [1, 1];
        loadedTexture.repeat.set(repeat[0], repeat[1]);
        loadedTexture.needsUpdate = true;
        trackTexture(loadedTexture);
        onTexture(entry.surface, entry.channel, loadedTexture);
      }, undefined, error => {
        if (!disposed) {
          console.warn(`Brooklyn texture failed to load; retaining procedural fallback: ${url}`, error);
        }
      });
      trackTexture(texture);
    } catch (error) {
      console.warn(`Brooklyn texture failed to start loading; retaining procedural fallback: ${url}`, error);
    }
  }

  return {
    dispose() {
      disposed = true;
    }
  };
}
