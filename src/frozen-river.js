export function createFrozenRiver(
  THREE,
  scene,
  renderer,
  {
    riverCenterAt,
    riverHalfWidthAt,
    fog,
    bloomEnabled = true,
    waterWidth = 120,
    waterDepth = 650,
    waterCenterZ = -227.5,
  },
) {
  const FRONT_MAX = 340;
  const DEFAULT_ORIGIN_Z = -190;

  const uniforms = {
    uRiverTime: { value: 0 },
    uRiverOrigin: {
      value: new THREE.Vector2(riverCenterAt(DEFAULT_ORIGIN_Z), DEFAULT_ORIGIN_Z),
    },
    uRiverFront: { value: 0 },
    uRiverAwake: { value: 0 },
    uRiverPulse: { value: new THREE.Vector4(0, 0, -100, 0) },
    uRiverBlue: { value: new THREE.Vector3(0.05, 0.34, 1.0) },
    uRiverCyan: { value: new THREE.Vector3(0.245, 0.7365, 1.0) },
    uRefl: { value: null },
    uScreen: { value: new THREE.Vector2(1, 1) },
    uFogColor: {
      value: fog ? fog.color.clone() : new THREE.Color(0x24415a),
    },
    uFogNear: { value: fog ? fog.near : 70 },
    uFogFar: { value: fog ? fog.far : 430 },
    uLinearOutput: { value: bloomEnabled ? 1 : 0 },
    uMirrorClip: { value: 0 },
  };

  const RIVER_GLSL_COMMON = /* glsl */ `
    uniform float uRiverTime;
    uniform vec2  uRiverOrigin;
    uniform float uRiverFront;
    uniform float uRiverAwake;
    uniform vec4  uRiverPulse;
    uniform vec3  uRiverBlue;
    uniform vec3  uRiverCyan;

    float rHash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    vec2 rHash22(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.xx + p3.yz) * p3.zy);
    }
    float rVnoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(rHash12(i), rHash12(i + vec2(1.0, 0.0)), u.x),
        mix(rHash12(i + vec2(0.0, 1.0)), rHash12(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }
    float rFbm(vec2 p) {
      float a = 0.5, s = 0.0;
      for (int i = 0; i < 4; i++) {
        s += a * rVnoise(p);
        p = p * 2.03 + vec2(17.1, 9.2);
        a *= 0.5;
      }
      return s;
    }

    float riverC(float z) {
      return sin(z * 0.06) * 5.0 + sin(z * 0.13) * 2.0;
    }
    float riverHW(float z) {
      return 9.0 + 11.0 * smoothstep(-5.0, 40.0, z);
    }

    float rGlowGate() { return smoothstep(1.0, 12.0, uRiverFront); }
    float rFrontDist(vec2 p) {
      return length(p - uRiverOrigin) + (rVnoise(p * 0.07 + 4.0) - 0.5) * 18.0;
    }
    float rGlowAt(vec2 p) {
      return (1.0 - smoothstep(uRiverFront - 22.0, uRiverFront, rFrontDist(p))) * rGlowGate();
    }
    float rFrontRim(vec2 p) {
      float x = uRiverFront - rFrontDist(p);
      return smoothstep(0.0, 4.0, x) * (1.0 - smoothstep(4.0, 22.0, x)) * rGlowGate();
    }
    float rRingPulse(vec2 p) {
      float age = uRiverTime - uRiverPulse.z;
      float w = (length(p - uRiverPulse.xy) - age * 18.0) / 3.0;
      return exp(-w * w) * exp(-max(age, 0.0) * 0.25) * uRiverPulse.w;
    }
    float rTravelPulse(vec2 p, float id) {
      return 0.5 + 0.5 * sin(p.y * 0.20 - uRiverTime * 2.4 + id * 6.2831);
    }

    vec4 rVoro(vec2 x) {
      vec2 n = floor(x), f = fract(x);
      float F1 = 8.0, F2 = 8.0;
      vec2 id = vec2(0.0);
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          vec2 g = vec2(float(i), float(j));
          vec2 o = 0.12 + 0.76 * rHash22(n + g);
          vec2 r = g + o - f;
          float d = dot(r, r);
          if (d < F1) { F2 = F1; F1 = d; id = n + g; }
          else if (d < F2) { F2 = d; }
        }
      }
      return vec4(sqrt(F1), sqrt(F2), id);
    }

    struct RiverCrack {
      float line;
      float fine;
      float hair;
      float edge;
      float edge2;
      float id;
      vec2 tilt;
    };

    RiverCrack riverCrackField(vec2 p, float px) {
      RiverCrack c;
      vec2 q = p + (vec2(rVnoise(p * 0.55 + 3.1), rVnoise(p * 0.55 - 7.7)) - 0.5) * 1.6;
      vec4 v = rVoro(q * 0.16);
      float e = (v.y - v.x) / 0.16 * 0.5;
      float w0 = 0.040;
      c.line = (1.0 - smoothstep(w0, w0 + px * 1.3 + 0.025, e)) * (w0 / (w0 + px * 0.9));

      float use2 = step(0.38, rHash12(v.zw + 9.1));
      float e2 = 9.0;
      c.fine = 0.0;
      vec2 v2id = vec2(0.0);
      if (use2 > 0.5 && px < 0.25) {
        vec2 q2 = p + (vec2(rVnoise(p * 1.25 + 1.7), rVnoise(p * 1.25 - 5.1)) - 0.5) * 0.55;
        vec4 v2 = rVoro(q2 * 0.42);
        e2 = (v2.y - v2.x) / 0.42 * 0.5;
        float w1 = 0.024;
        c.fine = (1.0 - smoothstep(w1, w1 + px * 1.3 + 0.018, e2)) * (w1 / (w1 + px * 0.9));
        v2id = v2.zw;
      }

      c.hair = 0.0;
      if (use2 > 0.5 && px < 0.08) {
        float use3 = step(0.72, rHash12(v2id + 4.4));
        if (use3 > 0.5) {
          vec2 q3 = p + (vec2(rVnoise(p * 2.6 + 4.1), rVnoise(p * 2.6 - 2.2)) - 0.5) * 0.25;
          vec4 v3 = rVoro(q3 * 1.25);
          float e3 = (v3.y - v3.x) / 1.25 * 0.5;
          float w2 = 0.012;
          c.hair = (1.0 - smoothstep(w2, w2 + px * 1.3 + 0.010, e3)) * (w2 / (w2 + px * 0.9));
        }
      }

      c.edge = e;
      c.edge2 = mix(9.0, e2, use2);
      c.id = rHash12(v.zw + 2.3);
      c.tilt = (rHash22(v.zw + 5.7) - 0.5) * 0.09 + (rHash22(v2id + 1.3) - 0.5) * 0.03 * use2 * step(px, 0.25);
      return c;
    }
  `;

  // Half-resolution planar reflection render target
  const reflTarget = new THREE.WebGLRenderTarget(2, 2, {
    type: bloomEnabled ? THREE.HalfFloatType : THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });
  reflTarget.texture.generateMipmaps = false;
  uniforms.uRefl.value = reflTarget.texture;

  const iceMaterial = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    premultipliedAlpha: true,
    extensions: { derivatives: true },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vP = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vP;
      uniform sampler2D uRefl;
      uniform vec2 uScreen;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      uniform float uLinearOutput;
      ${RIVER_GLSL_COMMON}

      vec3 acesToneMap(vec3 x) {
        return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
      }

      void main() {
        vec3 P = vP;
        vec3 toC = cameraPosition - P;
        float dist = length(toC);
        vec3 V = toC / max(dist, 1e-4);
        float px = max(fwidth(P.x), fwidth(P.z));
        float cz = riverC(P.z), hw = riverHW(P.z);
        float u = abs(P.x - cz) / hw + (rFbm(P.xz * 0.9) - 0.45) * 0.10;
        float shore = 1.0 - smoothstep(0.90, 1.0, u);
        if (shore < 0.003) discard;
        float depth = 1.9 * max(1.0 - u * u, 0.0);

        RiverCrack c = riverCrackField(P.xz, px);
        float lineAll = max(c.line, max(c.fine * 0.9, c.hair * 0.75));
        float g = rGlowAt(P.xz);

        // Some plates are clear black ice, others are milky with frost
        float frosty = smoothstep(0.40, 0.88, c.id);
        float fr = rFbm(P.xz * 5.0 + c.id * 13.0);
        float grain = rVnoise(P.xz * 28.0);

        // Snow lying on the ice: heavier at the banks, drifts in the middle
        float drift = smoothstep(0.58, 0.82, rFbm(P.xz * 0.30 + 5.0));
        float snow = clamp(
          smoothstep(0.74, 0.97, u) * (0.55 + 0.45 * rFbm(P.xz * 1.6)) + drift * 0.55,
          0.0,
          1.0
        );

        // Each plate sits at a slightly different tilt; frosted plates are rougher
        vec2 rough = (vec2(rVnoise(P.xz * 9.0), rVnoise(P.xz * 9.0 + 31.7)) - 0.5) * 0.05 * (0.3 + frosty);
        vec3 N = normalize(vec3(c.tilt.x + rough.x, 1.0, c.tilt.y + rough.y));
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float F = 0.06 + 0.94 * pow(max(1.0 - ndv, 1e-4), 4.0);

        vec2 suv = vec2(1.0 - gl_FragCoord.x / uScreen.x, gl_FragCoord.y / uScreen.y)
                 + vec2(-N.x, N.z) * 0.30;
        float bl = 0.0015 + frosty * 0.012;
        vec3 refl = texture2D(uRefl, clamp(suv, 0.002, 0.998)).rgb * 0.36
                  + texture2D(uRefl, clamp(suv + vec2(bl, 0.0), 0.002, 0.998)).rgb * 0.16
                  + texture2D(uRefl, clamp(suv - vec2(bl, 0.0), 0.002, 0.998)).rgb * 0.16
                  + texture2D(uRefl, clamp(suv + vec2(0.0, bl * 1.3), 0.002, 0.998)).rgb * 0.16
                  + texture2D(uRefl, clamp(suv - vec2(0.0, bl * 1.3), 0.002, 0.998)).rgb * 0.16;

        float absorb = (1.0 - exp(-depth * 0.9)) * 0.36;
        vec3 body = vec3(0.016, 0.070, 0.095) * (0.8 + 0.4 * c.id);
        float haze = mix(0.03, 0.34, frosty) * (0.6 + 0.8 * fr);
        vec3 hazeC = vec3(0.26, 0.34, 0.48);

        float aIce = clamp(F * 0.92 + absorb + haze, 0.0, 0.97);
        vec3 cIce = refl * F * 0.92 + body * absorb * 1.3 + hazeC * haze;

        // Fractures read as white fissures with a bright lip
        float soft  = 1.0 - smoothstep(0.0, 0.12 + px * 0.6, c.edge);
        float soft2 = 1.0 - smoothstep(0.0, 0.06 + px * 0.6, c.edge2);
        vec3 crackC = vec3(0.50, 0.66, 0.88);
        cIce += crackC * lineAll * 0.45 * (1.0 - 0.85 * g)
              + vec3(0.18, 0.28, 0.42) * (soft + 0.6 * soft2) * (1.0 - lineAll) * 0.10;
        aIce = clamp(aIce + lineAll * 0.45, 0.0, 0.98);

        // Air bubbles trapped in the ice, resolved up close
        if (px < 0.03) {
          vec4 vb = rVoro(P.xz * 3.4 + 7.3);
          float bub = (1.0 - smoothstep(0.04, 0.10, vb.x))
                    * step(0.8, rHash12(vb.zw))
                    * smoothstep(0.03, 0.006, px);
          cIce += vec3(0.50, 0.62, 0.80) * bub * 0.35;
          aIce = clamp(aIce + bub * 0.30, 0.0, 0.98);
        }

        float sa = snow * 0.92;
        vec3 snowC = vec3(0.40, 0.48, 0.62) * (0.85 + 0.3 * grain);
        snowC = mix(snowC, snowC * 0.55 + uRiverBlue * 0.30, g * 0.75);
        vec3 rgb = (cIce * (1.0 - sa) + snowC * sa) * shore;
        float a = (aIce * (1.0 - sa) + sa) * shore;

        if (g > 0.002) {
          float rim = rFrontRim(P.xz);
          float pulse = rRingPulse(P.xz);
          float trav = rTravelPulse(P.xz, c.id);
          float breathe = 0.88 + 0.12 * sin(uRiverTime * 1.1 + c.id * 6.2831);
          vec3 lc = mix(uRiverBlue * 1.1, uRiverCyan, clamp(0.20 + 0.45 * trav + 0.5 * rim + pulse, 0.0, 1.0));
          float lines = max(c.line, max(c.fine * 0.85, c.hair * 0.8));
          float halo = 1.0 - smoothstep(0.0, 0.30 + px, c.edge);
          vec3 em = lc * lines * (2.2 + 1.8 * trav + 4.0 * rim + 6.0 * pulse)
                  + uRiverBlue * halo * (0.6 + 0.5 * trav + 1.5 * rim)
                  + uRiverBlue * (0.08 + 0.06 * fr) * (0.5 + depth * 0.5) * (1.0 + 1.6 * frosty) * breathe
                  + uRiverCyan * rim * 0.20;
          em *= (1.0 - 0.65 * snow);
          em /= 1.0 + 0.16 * max(max(em.r, em.g), em.b);
          rgb += em * g * shore;
        }

        float fogFactor = smoothstep(uFogNear, uFogFar, dist);
        vec3 fogCol = mix(uFogColor, uRiverBlue * 0.22 + uFogColor * 0.5, g * 0.45);
        rgb = mix(rgb, fogCol, fogFactor);
        a = mix(a, 1.0, fogFactor);

        if (uLinearOutput < 0.5) {
          rgb = pow(max(acesToneMap(rgb * 1.15), vec3(1e-4)), vec3(1.0 / 2.2));
        }

        gl_FragColor = vec4(rgb, a);
      }
    `,
  });

  const iceMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(waterWidth, waterDepth),
    iceMaterial,
  );
  iceMesh.position.set(0, 0, waterCenterZ);
  iceMesh.rotation.x = -Math.PI / 2;
  iceMesh.renderOrder = 1;
  scene.add(iceMesh);

  // Rising luminous motes drifting out of the ice when the river awakens
  const moteCount = 1600;
  const moteSeeds = new Float32Array(moteCount * 4);
  for (let i = 0; i < moteSeeds.length; i++) {
    moteSeeds[i] = Math.random();
  }
  const moteGeometry = new THREE.BufferGeometry();
  moteGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(moteCount * 3), 3),
  );
  moteGeometry.setAttribute("aSeed", new THREE.BufferAttribute(moteSeeds, 4));

  const moteMaterial = new THREE.ShaderMaterial({
    uniforms: {
      ...uniforms,
      uMoteScale: { value: 400 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uMoteScale;
      varying float vA;
      varying vec3 vC;
      ${RIVER_GLSL_COMMON}

      void main() {
        float L = 270.0, Z0 = -200.0;
        float spd = 0.7 + 0.6 * aSeed.w;
        float zb = mod(aSeed.x * L + uRiverTime * spd, L) + Z0;
        float u = (aSeed.y * 2.0 - 1.0) * 0.94;
        vec3 p;
        p.x = riverC(zb) + u * riverHW(zb);
        p.z = zb;
        float depth = 1.9 * (1.0 - u * u);
        float ph = fract(aSeed.z + uRiverTime * (0.05 + 0.07 * aSeed.w));
        p.y = -depth * 0.8 + ph * (depth * 0.8 + 3.2);
        float g = rGlowAt(p.xz);
        float vis = g * sin(3.14159265 * ph) * (0.5 + 0.5 * aSeed.w);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vec4 clip = projectionMatrix * mv;
        gl_Position = clip;
        gl_PointSize = clamp(0.18 * (0.55 + aSeed.w) * uMoteScale / max(clip.w, 0.1), 1.0, 24.0);
        vA = vis;
        vC = mix(uRiverBlue * 1.2, uRiverCyan, aSeed.w) * 1.8;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vA;
      varying vec3 vC;
      uniform float uLinearOutput;
      void main() {
        if (vA <= 0.002) discard;
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = 1.0 - smoothstep(0.0, 1.0, d);
        a *= a;
        vec3 col = vC * a * vA;
        if (uLinearOutput < 0.5) {
          col = pow(max(clamp(col, 0.0, 1.0), vec3(1e-4)), vec3(1.0 / 2.2));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const motes = new THREE.Points(moteGeometry, moteMaterial);
  motes.frustumCulled = false;
  motes.renderOrder = 3;
  motes.visible = false;
  scene.add(motes);

  // Injects riverbed pebble shading, underwater light attenuation, crack light on the bed,
  // and shoreline glow onto the terrain material without disturbing alpine snow/rock above.
  const bindTerrainRiverShader = (shader) => {
    Object.assign(shader.uniforms, {
      uRiverTime: uniforms.uRiverTime,
      uRiverOrigin: uniforms.uRiverOrigin,
      uRiverFront: uniforms.uRiverFront,
      uRiverAwake: uniforms.uRiverAwake,
      uRiverPulse: uniforms.uRiverPulse,
      uRiverBlue: uniforms.uRiverBlue,
      uRiverCyan: uniforms.uRiverCyan,
      uMirrorClip: uniforms.uMirrorClip,
    });

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uMirrorClip;
        ${RIVER_GLSL_COMMON}
        float rBedHeight(vec2 xz) {
          vec4 pv = rVoro(xz * 1.1);
          float pebbleH = pow(max(1.0 - clamp(pv.x / 0.55, 0.0, 1.0), 1e-4), 0.6);
          float gapMask = smoothstep(0.38, 0.55, pv.x);
          return pebbleH * 0.10 * (1.0 - gapMask * 0.6);
        }`,
      )
      .replace(
        "#include <alphamap_fragment>",
        `#include <alphamap_fragment>
        if (uMirrorClip > 0.5 && vTerrainWorldPos.y < -0.01) discard;
        float rDistToCam = length(cameraPosition - vTerrainWorldPos);
        float rPx = max(fwidth(vTerrainWorldPos.x), fwidth(vTerrainWorldPos.z));
        float rCz = riverC(vTerrainWorldPos.z);
        float rHw = riverHW(vTerrainWorldPos.z);
        float rChannelU = abs(vTerrainWorldPos.x - rCz) / rHw;
        float rInChannel = 1.0 - smoothstep(0.95, 1.32, rChannelU);
        float rUnder = (1.0 - smoothstep(-0.02, 0.06, vTerrainWorldPos.y)) * rInChannel;
        float rWd = max(-vTerrainWorldPos.y, 0.0);
        float rGb = (1.0 - smoothstep(0.08, 1.35, vTerrainWorldPos.y + 0.55 * (rVnoise(vTerrainWorldPos.xz * 0.6) - 0.5))) * rInChannel;

        if (rGb > 0.005) {
          vec4 rPv = rVoro(vTerrainWorldPos.xz * 1.1);
          float rGapMask = smoothstep(0.38, 0.55, rPv.x);
          float rR1 = rHash12(rPv.zw + 0.1);
          float rR2 = rHash12(rPv.zw + 3.7);
          float rR3 = rHash12(rPv.zw + 8.3);
          vec3 rPc = mix(vec3(0.34, 0.30, 0.26), vec3(0.46, 0.30, 0.20), step(0.62, rR1));
          rPc = mix(rPc, vec3(0.20, 0.24, 0.28), step(0.80, rR2));
          rPc = mix(rPc, vec3(0.50, 0.48, 0.40), step(0.90, rR3));
          rPc *= 0.65 + 0.7 * rR3;
          vec3 rSand = vec3(0.23, 0.19, 0.14) * (0.8 + 0.4 * rVnoise(vTerrainWorldPos.xz * 3.0));
          vec3 rBedCol = mix(rPc, rSand, rGapMask);
          rBedCol *= (0.85 + 0.3 * rVnoise(vTerrainWorldPos.xz * 12.0) * exp(-rDistToCam * 0.05)) * vec3(0.92, 0.98, 1.05);
          float rGbSnow = smoothstep(0.45, 0.78, rVnoise(vTerrainWorldPos.xz * 1.4 + 3.0)) * 0.7 * (1.0 - rUnder);
          vec3 rShoreCol = mix(rBedCol, diffuseColor.rgb, rGbSnow);
          diffuseColor.rgb = mix(diffuseColor.rgb, rShoreCol, rGb);
        }
        if (rUnder > 0.005) {
          float rAtt = mix(1.0, exp(-rWd * 0.30), rUnder);
          diffuseColor.rgb *= mix(1.0, rAtt, rUnder);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.82, 0.97, 1.08), rUnder);
        }`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        float rPebbleAtt = exp(-rDistToCam * 0.025) * rGb;
        float rH = rBedHeight(vTerrainWorldPos.xz) * rPebbleAtt;
        vec3 rDpdx = dFdx(vTerrainWorldPos);
        vec3 rDpdy = dFdy(vTerrainWorldPos);
        float rDhdx = dFdx(rH);
        float rDhdy = dFdy(rH);
        if (rGb > 0.01) {
          vec3 rWorldN = normalize(vTerrainWorldNormal);
          vec3 r1 = cross(rDpdy, rWorldN);
          vec3 r2 = cross(rWorldN, rDpdx);
          float rDet = dot(rDpdx, r1);
          if (abs(rDet) > 1e-5) {
            vec3 rGradW = sign(rDet) * (rDhdx * r1 + rDhdy * r2) / abs(rDet);
            vec3 rViewBump = (viewMatrix * vec4(rGradW, 0.0)).xyz;
            vec3 rBumped = normal - rViewBump;
            if (dot(rBumped, rBumped) > 1e-6) normal = normalize(rBumped);
          }
        }`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float rG = rGlowAt(vTerrainWorldPos.xz);
        if (rG > 0.002) {
          float rAway = max(rChannelU - 1.0, 0.0) * rHw;
          float rRim = rFrontRim(vTerrainWorldPos.xz);
          float rPulse = rRingPulse(vTerrainWorldPos.xz);
          if (rUnder > 0.01) {
            RiverCrack rCr = riverCrackField(vTerrainWorldPos.xz, rPx);
            float rLines = max(rCr.line, max(rCr.fine * 0.7, rCr.hair * 0.6));
            float rSoft = 1.0 - smoothstep(0.0, 0.22, rCr.edge);
            float rTrav = rTravelPulse(vTerrainWorldPos.xz, rCr.id);
            float rDep = exp(-rWd * 0.22);
            vec3 rLc = mix(uRiverBlue * 1.1, uRiverCyan, clamp(0.20 + 0.45 * rTrav + 0.5 * rRim + rPulse, 0.0, 1.0));
            vec3 rBedGlow = rLc * rLines * (1.8 + 1.6 * rTrav + 3.0 * rRim + 4.0 * rPulse) * rDep
                          + uRiverBlue * rSoft * (0.5 + 0.5 * rTrav) * rDep
                          + diffuseColor.rgb * uRiverBlue * 2.6 * rDep
                          + uRiverBlue * 0.03;
            rBedGlow /= 1.0 + 0.16 * max(max(rBedGlow.r, rBedGlow.g), rBedGlow.b);
            totalEmissiveRadiance += rBedGlow * rG * rUnder;
          }
          float rBankF = exp(-rAway * 0.20);
          vec3 rLb = normalize(vec3(sign(rCz - vTerrainWorldPos.x) * 0.85, 0.5, 0.0));
          float rNdl = max(dot(normalize(vTerrainWorldNormal), rLb), 0.0);
          totalEmissiveRadiance += (diffuseColor.rgb * uRiverBlue * rNdl * 1.1 + uRiverBlue * 0.012)
                                 * rG * rBankF * (1.0 - rUnder) * (1.0 + rRim * 1.5);
        }`,
      );
  };

  // Bank glow helper for shoreline rocks/snow caps
  const attachBankGlow = (material) => {
    const prevCompile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, rendererInstance) => {
      if (prevCompile) prevCompile(shader, rendererInstance);
      Object.assign(shader.uniforms, {
        uRiverTime: uniforms.uRiverTime,
        uRiverOrigin: uniforms.uRiverOrigin,
        uRiverFront: uniforms.uRiverFront,
        uRiverAwake: uniforms.uRiverAwake,
        uRiverPulse: uniforms.uRiverPulse,
        uRiverBlue: uniforms.uRiverBlue,
        uRiverCyan: uniforms.uRiverCyan,
        uMirrorClip: uniforms.uMirrorClip,
      });
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vRiverWorldPos;
          varying vec3 vRiverWorldNormal;`,
        )
        .replace(
          "#include <project_vertex>",
          `#include <project_vertex>
          vec4 rWPos = vec4(transformed, 1.0);
          vec3 rWNorm = objectNormal;
          #ifdef USE_INSTANCING
            rWPos = instanceMatrix * rWPos;
            rWNorm = mat3(instanceMatrix) * rWNorm;
          #endif
          vRiverWorldPos = (modelMatrix * rWPos).xyz;
          vRiverWorldNormal = normalize(mat3(modelMatrix) * rWNorm);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform float uMirrorClip;
          varying vec3 vRiverWorldPos;
          varying vec3 vRiverWorldNormal;
          ${RIVER_GLSL_COMMON}`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          if (uMirrorClip > 0.5 && vRiverWorldPos.y < -0.01) discard;
          float rG = rGlowAt(vRiverWorldPos.xz);
          if (rG > 0.002) {
            float rCz = riverC(vRiverWorldPos.z);
            float rHw = riverHW(vRiverWorldPos.z);
            float rChannelU = abs(vRiverWorldPos.x - rCz) / rHw;
            float rAway = max(rChannelU - 1.0, 0.0) * rHw;
            float rRim = rFrontRim(vRiverWorldPos.xz);
            float rBankF = exp(-rAway * 0.20);
            float rUnder = 1.0 - smoothstep(-0.02, 0.06, vRiverWorldPos.y);
            vec3 rLb = normalize(vec3(sign(rCz - vRiverWorldPos.x) * 0.85, 0.5, 0.0));
            float rNdl = max(dot(normalize(vRiverWorldNormal), rLb), 0.0);
            totalEmissiveRadiance += (diffuseColor.rgb * uRiverBlue * rNdl * 1.1 + uRiverBlue * 0.012)
                                   * rG * rBankF * (1.0 - rUnder * 0.5) * (1.0 + rRim * 1.5);
          }`,
        );
    };
  };

  // Planar reflection camera & helpers
  const mirrorCamera = new THREE.PerspectiveCamera();
  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  const camBack = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const drawingSize = new THREE.Vector2();
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();

  let awakeTarget = false;
  let front = 0;
  let awakeLevel = 0;

  const setSize = (width, height) => {
    const pixelRatio = renderer.getPixelRatio();
    const reflScale = 0.5;
    const rw = Math.max(2, Math.round(width * pixelRatio * reflScale));
    const rh = Math.max(2, Math.round(height * pixelRatio * reflScale));
    reflTarget.setSize(rw, rh);
  };

  const setAwake = (on, originX, originZ) => {
    const next = !!on;
    if (next && front < 1) {
      if (originX !== undefined && originZ !== undefined) {
        uniforms.uRiverOrigin.value.set(originX, originZ);
      } else {
        uniforms.uRiverOrigin.value.set(
          riverCenterAt(DEFAULT_ORIGIN_Z),
          DEFAULT_ORIGIN_Z,
        );
      }
    }
    awakeTarget = next;
  };

  const pulse = (x, z) => {
    if (!awakeTarget) return;
    uniforms.uRiverPulse.value.set(x, z, uniforms.uRiverTime.value, 1);
  };

  const handleClick = (clientX, clientY, camera) => {
    if (!awakeTarget) return false;
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((clientY - rect.top) / rect.height) * 2,
    );
    raycaster.setFromCamera(pointerNdc, camera);
    if (!raycaster.ray.intersectPlane(waterPlane, hitPoint)) return false;
    const u =
      Math.abs(hitPoint.x - riverCenterAt(hitPoint.z)) /
      riverHalfWidthAt(hitPoint.z);
    if (u <= 1.05 && hitPoint.z > -220 && hitPoint.z < 90) {
      pulse(hitPoint.x, hitPoint.z);
      return true;
    }
    return false;
  };

  const update = (delta, nowSeconds) => {
    uniforms.uRiverTime.value = nowSeconds;
    front = Math.min(
      FRONT_MAX,
      Math.max(0, front + (awakeTarget ? 75 : -120) * delta),
    );
    const targetLevel = Math.min(1, Math.max(0, front / (FRONT_MAX * 0.6)));
    awakeLevel += (targetLevel - awakeLevel) * (1 - Math.exp(-delta * 2.2));
    uniforms.uRiverFront.value = front;
    uniforms.uRiverAwake.value = awakeLevel;
    if (
      uniforms.uRiverPulse.value.w > 0 &&
      nowSeconds - uniforms.uRiverPulse.value.z > 9
    ) {
      uniforms.uRiverPulse.value.w = 0;
    }
    motes.visible = front > 1;
    renderer.getDrawingBufferSize(drawingSize);
    uniforms.uScreen.value.copy(drawingSize);
    moteMaterial.uniforms.uMoteScale.value =
      drawingSize.y / (2 * Math.tan(THREE.MathUtils.degToRad(56 / 2)));
  };

  const renderReflection = (camera, skyMaterial, hiddenObjects = []) => {
    camera.updateMatrixWorld();
    camera.matrixWorld.extractBasis(camRight, camUp, camBack);

    mirrorCamera.fov = camera.fov;
    mirrorCamera.aspect = camera.aspect;
    mirrorCamera.near = camera.near;
    mirrorCamera.far = camera.far;
    mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
    mirrorCamera.projectionMatrixInverse.copy(camera.projectionMatrixInverse);

    mirrorCamera.position.set(
      camera.position.x,
      -camera.position.y,
      camera.position.z,
    );
    lookTarget.set(
      mirrorCamera.position.x - camBack.x,
      mirrorCamera.position.y + camBack.y,
      mirrorCamera.position.z - camBack.z,
    );
    mirrorCamera.up.set(camUp.x, -camUp.y, camUp.z);
    mirrorCamera.lookAt(lookTarget);
    mirrorCamera.updateMatrixWorld(true);

    const prevVisibility = hiddenObjects.map((obj) => obj.visible);
    hiddenObjects.forEach((obj) => {
      obj.visible = false;
    });
    const prevIceVisible = iceMesh.visible;
    const prevMotesVisible = motes.visible;
    iceMesh.visible = false;
    motes.visible = false;

    const prevR = skyMaterial.uniforms.R.value.clone();
    const prevCamRot = skyMaterial.uniforms.uCamRot.value.clone();
    const prevFocal = skyMaterial.uniforms.uFocal.value;
    skyMaterial.uniforms.R.value.set(reflTarget.width, reflTarget.height);
    skyMaterial.uniforms.uCamRot.value.setFromMatrix4(mirrorCamera.matrixWorld);
    skyMaterial.uniforms.uFocal.value =
      0.5 / Math.tan(THREE.MathUtils.degToRad(mirrorCamera.fov / 2));

    const prevTarget = renderer.getRenderTarget();
    uniforms.uMirrorClip.value = 1;
    renderer.setRenderTarget(reflTarget);
    renderer.clear();
    renderer.render(scene, mirrorCamera);

    uniforms.uMirrorClip.value = 0;
    renderer.setRenderTarget(prevTarget);
    skyMaterial.uniforms.R.value.copy(prevR);
    skyMaterial.uniforms.uCamRot.value.copy(prevCamRot);
    skyMaterial.uniforms.uFocal.value = prevFocal;

    iceMesh.visible = prevIceVisible;
    motes.visible = prevMotesVisible;
    hiddenObjects.forEach((obj, index) => {
      obj.visible = prevVisibility[index];
    });
  };

  const dispose = () => {
    reflTarget.dispose();
    iceMesh.geometry.dispose();
    iceMaterial.dispose();
    moteGeometry.dispose();
    moteMaterial.dispose();
  };

  return {
    iceMesh,
    motes,
    uniforms,
    bindTerrainRiverShader,
    attachBankGlow,
    setSize,
    setAwake,
    pulse,
    handleClick,
    update,
    renderReflection,
    dispose,
  };
}
