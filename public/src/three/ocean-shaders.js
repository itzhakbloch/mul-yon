// Material shader patches: caustics, kelp sway, and fish tail wag.
// Split out of ocean-scene-adapter.js. Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export function attachCausticsShader(material, causticsUniforms) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uCausticsTex = causticsUniforms.uCausticsTex;
    shader.uniforms.uCausticsTime = causticsUniforms.uTime;
    shader.uniforms.uCausticsIntensity = causticsUniforms.uCausticsIntensity;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vCausticWorldPos;
        varying vec3 vCausticWorldNormal;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
        vec4 cwp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          cwp = instanceMatrix * cwp;
        #endif
        cwp = modelMatrix * cwp;
        vCausticWorldPos = cwp.xyz;
        vec3 cwn = objectNormal;
        #ifdef USE_INSTANCING
          cwn = mat3( instanceMatrix ) * cwn;
        #endif
        vCausticWorldNormal = normalize( mat3( modelMatrix ) * cwn );`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D uCausticsTex;
        uniform float uCausticsTime;
        uniform float uCausticsIntensity;
        varying vec3 vCausticWorldPos;
        varying vec3 vCausticWorldNormal;`
      )
      .replace(
        "#include <dithering_fragment>",
        `
        vec2 cUv1 = vCausticWorldPos.xz * 0.055 + vec2(uCausticsTime * 0.028, uCausticsTime * 0.017);
        vec2 cUv2 = vCausticWorldPos.xz * 0.072 - vec2(uCausticsTime * 0.021, -uCausticsTime * 0.024);
        float c1 = texture2D(uCausticsTex, cUv1).r;
        float c2 = texture2D(uCausticsTex, cUv2).g;
        float caustic = min(c1, c2) * 1.45 + (c1 + c2) * 0.14;
        float upFacing = smoothstep(0.05, 0.72, vCausticWorldNormal.y);
        float depthFade = exp(-max(0.0, -vCausticWorldPos.y) * 0.032);
        vec3 causticGlow = vec3(0.42, 0.92, 0.96) * caustic * upFacing * depthFade * uCausticsIntensity * 0.82;
        gl_FragColor.rgb += causticGlow;
        #include <dithering_fragment>`
      );
  };
  material.customProgramCacheKey = () => "mulyon-underwater-caustics-v1";
}

export function attachSwayShader(material, swayUniforms) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uSwayTime = swayUniforms.uTime;
    shader.uniforms.uSwayScale = swayUniforms.uSwayScale;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float aSwayWeight;
        uniform float uSwayTime;
        uniform float uSwayScale;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float phase = 0.0;
        #ifdef USE_INSTANCING
          phase = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][2] * 0.29;
        #endif
        float wave = sin(uSwayTime * 1.35 + phase + position.y * 0.7);
        float drift = cos(uSwayTime * 0.92 + phase * 1.3 + position.y * 0.5);
        transformed.x += wave * aSwayWeight * 0.22 * uSwayScale;
        transformed.z += drift * aSwayWeight * 0.14 * uSwayScale;`
      );
  };
  material.customProgramCacheKey = () => "mulyon-underwater-sway-v1";
}

export function attachFishTailShader(material, fishUniforms) {
  material.onBeforeCompile = shader => {
    shader.uniforms.uFishTime = fishUniforms.uTime;
    shader.uniforms.uFishScale = fishUniforms.uScale;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute float aBoneWeight;
        uniform float uFishTime;
        uniform float uFishScale;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float fPhase = 0.0;
        #ifdef USE_INSTANCING
          fPhase = instanceMatrix[3][0] * 1.1 + instanceMatrix[3][2] * 0.85;
        #endif
        float wag = sin(uFishTime * 9.5 + fPhase) * 0.11 * aBoneWeight * uFishScale;
        transformed.x += wag;`
      );
  };
  material.customProgramCacheKey = () => "mulyon-fish-wag-v1";
}

