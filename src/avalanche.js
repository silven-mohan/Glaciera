export function createAvalanche(THREE, scene, groundAt, path, options = {}) {
  const { moonDirection, linearOutput = false } = options;
  const chunkCount = 560;
  const basalBillowCount = 320;
  const smokeBillowCount = 960;
  const sprayCount = 2400;

  // --- 1. Precompute path geometry, slopes, and physics-integrated front kinematics ---
  const pathDistances = [0];
  const pathSlopes = [];
  for (let i = 0; i < path.length; i++) {
    if (i > 0) {
      const ds = Math.hypot(
        path[i][0] - path[i - 1][0],
        path[i][2] - path[i - 1][2],
      );
      pathDistances.push(pathDistances[i - 1] + ds);
    }
    const prev = path[Math.max(0, i - 1)];
    const next = path[Math.min(path.length - 1, i + 1)];
    const horiz = Math.hypot(next[0] - prev[0], next[2] - prev[2]) || 1;
    const drop = Math.max(0, prev[1] - next[1]);
    pathSlopes.push(drop / Math.hypot(horiz, drop));
  }
  const pathLength = pathDistances[pathDistances.length - 1] || 1;

  const samplePath = (distance) => {
    const target = Math.min(pathLength, Math.max(0, distance));
    let low = 0;
    let high = pathDistances.length - 1;
    while (low + 1 < high) {
      const middle = (low + high) >> 1;
      if (pathDistances[middle] < target) low = middle;
      else high = middle;
    }
    const nextIdx = Math.min(low + 1, path.length - 1);
    const span = pathDistances[nextIdx] - pathDistances[low] || 1;
    const t = (target - pathDistances[low]) / span;
    const a = path[low];
    const b = path[nextIdx];
    const slope = pathSlopes[low] + (pathSlopes[nextIdx] - pathSlopes[low]) * t;
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const tLen = Math.hypot(dx, dz) || 1;
    return {
      x: a[0] + dx * t,
      y: a[1] + (b[1] - a[1]) * t,
      z: a[2] + dz * t,
      tx: dx / tLen,
      tz: dz / tLen,
      nx: -dz / tLen,
      nz: dx / tLen,
      slope,
    };
  };

  const endSample = samplePath(pathLength);
  const endTangentX = endSample.tx;
  const endTangentZ = endSample.tz;

  // Integrate realistic avalanche front motion: slab release -> steep acceleration -> runout drag
  const simDt = 0.02;
  const simSteps = 1600; // 32 seconds
  const frontDistTable = new Float32Array(simSteps);
  const frontVelTable = new Float32Array(simSteps);
  let simDist = 0;
  let simVel = 1.6; // Initial crown fracture slip velocity
  for (let s = 0; s < simSteps; s++) {
    const t = s * simDt;
    const sample = samplePath(Math.min(pathLength, simDist));
    const isPastEnd = simDist >= pathLength;
    const sinTheta = isPastEnd ? 0.02 : Math.max(0.05, sample.slope);
    // Gravity along slope + initial slab push, balanced by turbulent & basal friction
    const releaseBoost = Math.exp(-t * 1.6) * 6.5;
    const gravityAccel = 26.0 * sinTheta + releaseBoost;
    const friction = isPastEnd ? 2.4 + simVel * 0.22 : 1.15 + simVel * 0.036;
    const accel = gravityAccel - friction * simVel * 0.14 - (isPastEnd ? 4.8 : 0);
    simVel = Math.max(0, simVel + accel * simDt);
    if (isPastEnd && simVel < 0.05) simVel = 0;
    simDist += simVel * simDt;
    frontDistTable[s] = simDist;
    frontVelTable[s] = simVel;
  }

  const sampleKinematics = (elapsed) => {
    const idxFloat = Math.min(simSteps - 1.001, Math.max(0, elapsed / simDt));
    const idx = Math.floor(idxFloat);
    const f = idxFloat - idx;
    return {
      front:
        frontDistTable[idx] + (frontDistTable[idx + 1] - frontDistTable[idx]) * f,
      vel:
        frontVelTable[idx] + (frontVelTable[idx + 1] - frontVelTable[idx]) * f,
    };
  };

  const arrivalTimeAt = (targetDist) => {
    const clamped = Math.max(0, targetDist);
    let low = 0;
    let high = simSteps - 1;
    while (low + 1 < high) {
      const mid = (low + high) >> 1;
      if (frontDistTable[mid] < clamped) low = mid;
      else high = mid;
    }
    const span = frontDistTable[low + 1] - frontDistTable[low] || 1;
    const frac = Math.min(1, Math.max(0, (clamped - frontDistTable[low]) / span));
    return (low + frac) * simDt;
  };
  const maxRunout = 9.5;
  const maxLag = Math.max(
    0,
    frontDistTable[simSteps - 1] - pathLength - maxRunout,
  );

  let seed = 20261202;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // --- 2. Layer A: Angular Fractured Snow Clasts & Slab Blocks (InstancedMesh) ---
  const rawClast = new THREE.IcosahedronGeometry(0.55, 1);
  const clastPos = rawClast.attributes.position;
  for (let i = 0; i < clastPos.count; i++) {
    const vx = clastPos.getX(i);
    const vy = clastPos.getY(i);
    const vz = clastPos.getZ(i);
    // Angular slab fracture facets
    const fracture =
      0.76 +
      0.34 * Math.abs(Math.sin(vx * 7.3 + vy * 4.1 - vz * 5.7)) +
      0.18 * Math.cos(vy * 9.5 + vz * 6.3);
    clastPos.setXYZ(i, vx * fracture * 1.18, vy * fracture * 0.68, vz * fracture);
  }
  // Recent three.js icosahedra are already non-indexed; only convert when needed.
  const chunkGeometry = rawClast.index ? rawClast.toNonIndexed() : rawClast;
  if (chunkGeometry !== rawClast) rawClast.dispose();
  chunkGeometry.computeVertexNormals();
  chunkGeometry.computeBoundingSphere();

  const chunkMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.02,
    emissive: 0x1c2c40,
    emissiveIntensity: 0.08,
    transparent: true,
    opacity: 1,
  });

  const mass = new THREE.InstancedMesh(chunkGeometry, chunkMaterial, chunkCount);
  mass.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mass.castShadow = true;
  mass.receiveShadow = true;
  mass.frustumCulled = false;
  mass.count = 0;
  scene.add(mass);

  const chunks = Array.from({ length: chunkCount }, (_, index) => {
    const axis = new THREE.Vector3(
      random() - 0.5,
      random() - 0.5,
      random() - 0.5,
    ).normalize();
    const isSlab = random() < 0.22;
    const baseSize = isSlab ? 0.65 + random() * 0.72 : 0.22 + random() * 0.46;
    const chunk = {
      lag: Math.pow(random(), 0.78) * maxLag,
      side: (random() * 2 - 1) * (0.4 + 0.6 * random()),
      spread: 0.55 + random() * 1.05,
      runout: random() * maxRunout,
      size: baseSize,
      shapeX: isSlab ? 1.15 + random() * 0.85 : 0.75 + random() * 0.65,
      shapeY: isSlab ? 0.42 + random() * 0.35 : 0.55 + random() * 0.5,
      shapeZ: isSlab ? 0.95 + random() * 0.7 : 0.65 + random() * 0.65,
      axis,
      spin: 2.2 + random() * 5.2,
      phase: random() * Math.PI * 2,
      hopFreq: 6.5 + random() * 6.0,
      hopAmp: 0.12 + random() * 0.45,
    };
    chunk.stopTime = arrivalTimeAt(pathLength + chunk.runout + chunk.lag);
    const tint = 0.78 + random() * 0.22;
    const icy = random() * 0.25;
    mass.setColorAt(
      index,
      new THREE.Color(tint * (0.9 - icy * 0.16), tint * (0.95 - icy * 0.06), tint),
    );
    return chunk;
  });
  if (mass.instanceColor) mass.instanceColor.needsUpdate = true;

  // --- 3. Layer B & C: Volumetric-Lit Turbulent Billowing Powder Smoke (Instanced Billboards) ---
  const totalBillows = basalBillowCount + smokeBillowCount;
  const quadBase = new THREE.PlaneGeometry(1, 1);
  const billowGeometry = new THREE.InstancedBufferGeometry();
  billowGeometry.index = quadBase.index;
  billowGeometry.attributes.position = quadBase.attributes.position;
  billowGeometry.attributes.uv = quadBase.attributes.uv;

  const billowCenters = new Float32Array(totalBillows * 3);
  const billowParams = new Float32Array(totalBillows * 4); // scale, alpha, angle, seedAndAge

  const centerAttr = new THREE.InstancedBufferAttribute(billowCenters, 3).setUsage(
    THREE.DynamicDrawUsage,
  );
  const paramAttr = new THREE.InstancedBufferAttribute(billowParams, 4).setUsage(
    THREE.DynamicDrawUsage,
  );
  billowGeometry.setAttribute("iCenter", centerAttr);
  billowGeometry.setAttribute("iParam", paramAttr);
  billowGeometry.instanceCount = 0;

  const billowMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uMoonDir: {
        value: moonDirection
          ? moonDirection.clone().normalize()
          : new THREE.Vector3(-35, 28, -125).normalize(),
      },
      uFogColor: {
        value: scene.fog
          ? scene.fog.color.clone().convertLinearToSRGB()
          : new THREE.Color(0x24415a).convertLinearToSRGB(),
      },
      uFogNear: { value: scene.fog ? scene.fog.near : 82 },
      uFogFar: { value: scene.fog ? scene.fog.far : 460 },
      uTime: { value: 0 },
      uLinearOutput: { value: linearOutput ? 1 : 0 },
    },
    vertexShader: `
      attribute vec3 iCenter;
      attribute vec4 iParam;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vSeed;
      varying float vAgeNorm;
      varying float vFogDepth;
      varying vec3 vRight;
      varying vec3 vUp;

      void main() {
        vUv = uv;
        float size = iParam.x;
        vAlpha = iParam.y;
        float rot = iParam.z;
        vSeed = floor(iParam.w);
        vAgeNorm = fract(iParam.w);

        float c = cos(rot);
        float s = sin(rot);
        vec2 local = position.xy * size;
        vec2 rotated = vec2(local.x * c - local.y * s, local.x * s + local.y * c);

        // Camera-facing billboard axes in world space
        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vRight = camRight;
        vUp = camUp;

        vec3 worldPos = iCenter + camRight * rotated.x + camUp * rotated.y;
        vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uMoonDir;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      uniform float uTime;
      uniform float uLinearOutput;

      varying vec2 vUv;
      varying float vAlpha;
      varying float vSeed;
      varying float vAgeNorm;
      varying float vFogDepth;
      varying vec3 vRight;
      varying vec3 vUp;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm2(vec2 p) {
        float s = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          s += a * noise2(p);
          p = rot * p * 2.05 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return s;
      }

      float cloudDensity(vec2 p, float seed, float age) {
        vec2 q = vec2(
          fbm2(p * 1.45 + vec2(seed * 0.37, age * 0.45)),
          fbm2(p * 1.45 + vec2(5.2 + seed * 0.19, -age * 0.38))
        );
        return fbm2(p * 2.1 + q * 1.35 + vec2(seed * 0.13, -age * 0.25));
      }

      void main() {
        if (vAlpha < 0.004) discard;
        vec2 centered = vUv * 2.0 - 1.0;
        float r2 = dot(centered, centered);
        if (r2 > 1.0) discard;

        float r = sqrt(r2);
        float n = cloudDensity(centered, vSeed, vAgeNorm * 3.0);

        // Cauliflower turbulent silhouette
        float radialFalloff = 1.0 - smoothstep(0.1, 0.96, r + (0.48 - n) * 0.52);
        float wisp = smoothstep(0.28, 0.72, n + (1.0 - r) * 0.34);
        float density = radialFalloff * wisp;
        float alpha = density * vAlpha;
        if (alpha < 0.008) discard;

        // Finite-difference gradient of cloud density for pseudo-volumetric puff lighting
        float eps = 0.08;
        float nx = cloudDensity(centered + vec2(eps, 0.0), vSeed, vAgeNorm * 3.0) - n;
        float ny = cloudDensity(centered + vec2(0.0, eps), vSeed, vAgeNorm * 3.0) - n;

        vec3 camForward = normalize(cross(vRight, vUp));
        vec3 domeNormal = normalize(
          vRight * (centered.x * 0.85 - nx * 2.8) +
          vUp * (centered.y * 0.85 - ny * 2.8) +
          camForward * sqrt(max(0.05, 1.0 - r2))
        );

        float ndl = dot(domeNormal, uMoonDir);
        float wrapLight = clamp(ndl * 0.62 + 0.48, 0.0, 1.0);
        // Self-shadowing inside denser folds vs crisp moonlit upper crests
        float crestHighlight = smoothstep(0.35, 0.92, wrapLight) * (0.65 + 0.35 * (1.0 - r));

        vec3 shadowCol = vec3(0.20, 0.30, 0.45);
        vec3 midCol = vec3(0.58, 0.71, 0.86);
        vec3 litCol = vec3(0.96, 0.98, 1.0);

        vec3 snowSmoke = mix(shadowCol, midCol, smoothstep(0.15, 0.65, wrapLight));
        snowSmoke = mix(snowSmoke, litCol, crestHighlight * 0.9);

        // Subtle cooling as cloud ages & thins into valley mist
        snowSmoke = mix(snowSmoke, vec3(0.54, 0.67, 0.82), vAgeNorm * 0.25);

        float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
        snowSmoke = mix(snowSmoke, uFogColor, fogFactor);

        vec3 outputColor = mix(
          snowSmoke,
          pow(max(snowSmoke, 0.0), vec3(2.2)),
          uLinearOutput
        );
        gl_FragColor = vec4(outputColor, clamp(alpha, 0.0, 0.92));
      }
    `,
  });

  const billowMesh = new THREE.Mesh(billowGeometry, billowMaterial);
  billowMesh.frustumCulled = false;
  billowMesh.renderOrder = 3;
  billowMesh.visible = false;
  scene.add(billowMesh);

  // Basal ground-hugging surge billows
  const basalPuffs = Array.from({ length: basalBillowCount }, () => {
    const alongFrac = Math.pow(random(), 0.78);
    const dist = alongFrac * (pathLength + 7.5);
    return {
      dist,
      spawnTime: arrivalTimeAt(dist) + (random() - 0.1) * 0.55,
      life: 1.6 + random() * 1.8,
      side: random() * 2 - 1,
      spread: 0.45 + random() * 0.95,
      sizeStart: 1.6 + random() * 1.4,
      sizeGrow: 2.2 + random() * 2.2,
      rot: random() * Math.PI * 2,
      rotSpeed: (random() - 0.5) * 1.8,
      seed: Math.floor(random() * 900) + 1,
      forwardCarry: 2.4 + random() * 2.2,
    };
  });

  // Towering turbulent avalanche smoke / powder cloud billows
  const smokePuffs = Array.from({ length: smokeBillowCount }, () => {
    const alongFrac = Math.pow(random(), 0.84);
    const dist = alongFrac * (pathLength + 10.5);
    const isHeadBurst = random() < 0.28 || alongFrac > 0.72;
    return {
      dist,
      spawnTime: arrivalTimeAt(dist) + random() * 1.15,
      life: isHeadBurst ? 6.5 + random() * 4.8 : 4.2 + random() * 3.6,
      side: random() * 2 - 1,
      spread: 0.4 + random() * 1.25,
      angle: random() * Math.PI * 2,
      sizeStart: isHeadBurst ? 2.2 + random() * 1.8 : 1.5 + random() * 1.5,
      sizeGrow: isHeadBurst ? 5.2 + random() * 4.8 : 3.2 + random() * 3.2,
      liftVel: isHeadBurst ? 2.4 + random() * 3.4 : 1.2 + random() * 2.2,
      forwardCarry: 1.4 + random() * 2.4,
      rot: random() * Math.PI * 2,
      rotSpeed: (random() - 0.5) * 0.9,
      seed: Math.floor(random() * 900) + 1000,
      phase: random() * Math.PI * 2,
      maxAlpha: isHeadBurst ? 0.52 + random() * 0.22 : 0.38 + random() * 0.22,
    };
  });

  // --- 4. Layer D: Fast Spindrift & Crystalline Ice Spray (Points) ---
  const sprayPositions = new Float32Array(sprayCount * 3);
  const spraySizes = new Float32Array(sprayCount);
  const sprayAlphas = new Float32Array(sprayCount);
  const sprayGeometry = new THREE.BufferGeometry();
  sprayGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(sprayPositions, 3).setUsage(THREE.DynamicDrawUsage),
  );
  sprayGeometry.setAttribute(
    "aSize",
    new THREE.BufferAttribute(spraySizes, 1).setUsage(THREE.DynamicDrawUsage),
  );
  sprayGeometry.setAttribute(
    "aAlpha",
    new THREE.BufferAttribute(sprayAlphas, 1).setUsage(THREE.DynamicDrawUsage),
  );

  const sprayMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uLinearOutput: { value: linearOutput ? 1 : 0 },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      varying float vAlpha;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vAlpha = aAlpha;
        gl_PointSize = clamp(aSize * (150.0 / max(12.0, -mvPosition.z)), 1.0, 22.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uLinearOutput;
      varying float vAlpha;
      void main() {
        vec2 p = gl_PointCoord - vec2(0.5);
        float d = length(p) * 2.0;
        float alpha = vAlpha * (1.0 - smoothstep(0.0, 1.0, d));
        alpha *= alpha;
        if (alpha < 0.008) discard;
        vec3 col = mix(vec3(0.78, 0.88, 0.98), vec3(1.0), 1.0 - d * 0.5);
        col = mix(col, pow(max(col, 0.0), vec3(2.2)), uLinearOutput);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const spray = new THREE.Points(sprayGeometry, sprayMaterial);
  spray.frustumCulled = false;
  spray.renderOrder = 4;
  spray.visible = false;
  scene.add(spray);

  const sprayParticles = Array.from({ length: sprayCount }, () => {
    const dist = Math.pow(random(), 0.85) * (pathLength + 9.0);
    return {
      dist,
      spawnTime: arrivalTimeAt(dist) + (random() - 0.25) * 0.55,
      life: 1.4 + random() * 2.4,
      side: random() * 2 - 1,
      spread: 0.5 + random() * 1.35,
      upVel: 1.8 + random() * 4.8,
      forwardVel: 2.2 + random() * 5.2,
      lateralVel: (random() - 0.5) * 3.8,
      size: 0.45 + random() * 1.15,
      phase: random() * Math.PI * 2,
    };
  });

  // Reusable transform math objects
  const hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const tumbleAxis = new THREE.Vector3();
  let elapsed = 0;
  let active = false;

  const chuteHalfWidth = (along) => {
    const u = Math.min(1, along / pathLength);
    return 3.4 + 4.8 * u + 6.2 * Math.pow(Math.max(0, u - 0.62) / 0.38, 1.4);
  };

  // Alpha-blended puffs must be drawn back-to-front or distant smoke paints over near smoke.
  const sortOrder = new Uint16Array(totalBillows);
  const sortKey = new Float32Array(totalBillows);
  const tmpCenters = new Float32Array(totalBillows * 3);
  const tmpParams = new Float32Array(totalBillows * 4);
  function sortBillows(count, cam) {
    if (!cam || count < 2) return;
    for (let i = 0; i < count; i++) {
      const dx = billowCenters[i * 3] - cam.x;
      const dy = billowCenters[i * 3 + 1] - cam.y;
      const dz = billowCenters[i * 3 + 2] - cam.z;
      sortKey[i] = dx * dx + dy * dy + dz * dz;
      sortOrder[i] = i;
    }
    const order = sortOrder.subarray(0, count);
    order.sort((a, b) => sortKey[b] - sortKey[a]); // farthest first
    for (let k = 0; k < count; k++) {
      const src = order[k];
      tmpCenters[k * 3] = billowCenters[src * 3];
      tmpCenters[k * 3 + 1] = billowCenters[src * 3 + 1];
      tmpCenters[k * 3 + 2] = billowCenters[src * 3 + 2];
      for (let j = 0; j < 4; j++) tmpParams[k * 4 + j] = billowParams[src * 4 + j];
    }
    billowCenters.set(tmpCenters.subarray(0, count * 3));
    billowParams.set(tmpParams.subarray(0, count * 4));
  }

  function start() {
    if (active) return;
    elapsed = 0;
    active = true;
    mass.count = 0;
    chunkMaterial.opacity = 1;
    billowMesh.visible = true;
    billowGeometry.instanceCount = 0;
    spray.visible = true;
  }

  function update(delta, cameraPosition) {
    if (!active) return;
    elapsed += Math.min(delta, 0.05);
    billowMaterial.uniforms.uTime.value = elapsed;

    const { front, vel } = sampleKinematics(elapsed);

    // Fade settled chunks smoothly at the tail of the extended cycle (27s -> 32s)
    const endFade =
      elapsed > 27.0 ? Math.max(0, 1 - (elapsed - 27.0) / 5.0) : 1.0;
    chunkMaterial.opacity = endFade;

    // --- Update Layer A: Angular snow/ice chunks ---
    // Instance slot i ALWAYS belongs to chunk i (its colour is stored per slot), so chunks that
    // haven't been reached yet get a zero-scale matrix instead of being compacted away.
    for (let i = 0; i < chunkCount; i++) {
      const chunk = chunks[i];
      const distance = front - chunk.lag;
      if (distance < 0) {
        mass.setMatrixAt(i, hiddenMatrix);
        continue;
      }

      const along = Math.min(distance, pathLength);
      const settled = Math.max(0, distance - pathLength);
      const runoutDist = Math.min(settled, chunk.runout);
      const isStopped = settled >= chunk.runout;

      const pt = samplePath(along);
      const width = chuteHalfWidth(along);
      const lateral = chunk.side * width * chunk.spread;
      const x = pt.x + pt.nx * lateral + endTangentX * runoutDist;
      const z = pt.z + pt.nz * lateral + endTangentZ * runoutDist;
      const ground = groundAt(x, z);

      // Brief ballistic hop proportional to local slope; settles cleanly on flat runout
      const speedFactor = isStopped
        ? 0
        : Math.min(1, vel / 12) *
          (0.35 + 0.9 * pt.slope);
      const hop =
        Math.max(0, Math.sin(elapsed * chunk.hopFreq + chunk.phase)) *
        chunk.hopAmp *
        speedFactor;

      const settleDrop = isStopped
        ? chunk.size * 0.24
        : chunk.size * 0.38;
      position.set(x, ground + settleDrop + hop, z);

      const sinkScale = elapsed > 27.0 ? 0.65 + 0.35 * endFade : 1.0;
      scale.set(
        chunk.size * chunk.shapeX * sinkScale,
        chunk.size * chunk.shapeY * sinkScale,
        chunk.size * chunk.shapeZ * sinkScale,
      );

      // Tumble around cross-slope axis mixed with chunk's own spin axis
      const stopTime = isStopped ? chunk.stopTime : elapsed;
      const rollAngle = chunk.phase + stopTime * chunk.spin;
      tumbleAxis
        .set(pt.nx * 0.7 + chunk.axis.x * 0.3, chunk.axis.y * 0.35, pt.nz * 0.7 + chunk.axis.z * 0.3)
        .normalize();
      rotation.setFromAxisAngle(tumbleAxis, rollAngle);

      matrix.compose(position, rotation, scale);
      mass.setMatrixAt(i, matrix);
    }
    mass.count = chunkCount;
    mass.instanceMatrix.needsUpdate = true;

    // --- Update Layer B & C: Basal surge & Towering volumetric snow-smoke billows ---
    let activeBillows = 0;

    // Basal ground-hugging surge
    for (let i = 0; i < basalBillowCount; i++) {
      const p = basalPuffs[i];
      const age = elapsed - p.spawnTime;
      if (age <= 0 || age >= p.life) continue;
      const ageNorm = age / p.life;

      const along = Math.min(pathLength, p.dist + age * p.forwardCarry);
      const extraRunout = Math.max(0, p.dist + age * p.forwardCarry - pathLength);
      const pt = samplePath(along);
      const width = chuteHalfWidth(along) * 1.1;
      const lateral = p.side * width * p.spread;
      const x = pt.x + pt.nx * lateral + endTangentX * extraRunout;
      const z = pt.z + pt.nz * lateral + endTangentZ * extraRunout;
      const ground = groundAt(x, z);

      const fadeIn = Math.min(1, age / 0.16);
      const fadeOut = Math.pow(1 - ageNorm, 1.35);
      const alpha = fadeIn * fadeOut * 0.62;
      if (alpha < 0.01) continue;

      const idx3 = activeBillows * 3;
      const idx4 = activeBillows * 4;
      billowCenters[idx3] = x;
      billowCenters[idx3 + 1] = ground + 0.55 + ageNorm * 1.65;
      billowCenters[idx3 + 2] = z;

      billowParams[idx4] = p.sizeStart + age * p.sizeGrow;
      billowParams[idx4 + 1] = alpha;
      billowParams[idx4 + 2] = p.rot + age * p.rotSpeed;
      billowParams[idx4 + 3] = p.seed + Math.min(0.999, ageNorm);
      activeBillows++;
    }

    // Towering powder smoke plume
    for (let i = 0; i < smokeBillowCount; i++) {
      const p = smokePuffs[i];
      const age = elapsed - p.spawnTime;
      if (age <= 0 || age >= p.life) continue;
      const ageNorm = age / p.life;

      const carryDist = p.dist + age * p.forwardCarry * (1 - 0.45 * ageNorm);
      const along = Math.min(pathLength, carryDist);
      const extraRunout = Math.max(0, carryDist - pathLength) * 0.85;
      const pt = samplePath(along);
      const width = chuteHalfWidth(along) * (1.05 + ageNorm * 0.75);
      const lateral = p.side * width * p.spread;

      // Turbulent curl & gentle down-valley cold air drift
      const swirl = Math.sin(age * 1.15 + p.phase) * (0.6 + age * 0.25);
      const x =
        pt.x +
        pt.nx * (lateral + swirl) +
        endTangentX * (extraRunout + age * 0.35) +
        Math.cos(p.angle) * age * 0.22;
      const z =
        pt.z +
        pt.nz * (lateral + swirl) +
        endTangentZ * (extraRunout + age * 0.35) +
        Math.sin(p.angle) * age * 0.22;

      const ground = groundAt(x, z);
      // Buoyant upward mushrooming decelerating with height & settling slightly as it cools
      const rise =
        p.liftVel * (1 - Math.exp(-age * 0.55)) * 2.1 -
        0.18 * Math.max(0, age - p.life * 0.45);
      const y = ground + 1.0 + rise;

      const fadeIn = Math.min(1, age / 0.28);
      const fadeOut = Math.pow(Math.max(0, 1 - ageNorm), 1.45);
      const alpha = fadeIn * fadeOut * p.maxAlpha;
      if (alpha < 0.008) continue;

      const idx3 = activeBillows * 3;
      const idx4 = activeBillows * 4;
      billowCenters[idx3] = x;
      billowCenters[idx3 + 1] = y;
      billowCenters[idx3 + 2] = z;

      billowParams[idx4] = p.sizeStart + Math.pow(age, 0.82) * p.sizeGrow * 0.58;
      billowParams[idx4 + 1] = alpha;
      billowParams[idx4 + 2] = p.rot + age * p.rotSpeed;
      billowParams[idx4 + 3] = p.seed + Math.min(0.999, ageNorm);
      activeBillows++;
    }

    sortBillows(activeBillows, cameraPosition);
    billowGeometry.instanceCount = activeBillows;
    centerAttr.needsUpdate = true;
    paramAttr.needsUpdate = true;

    // --- Update Layer D: Fine airborne spindrift & crystalline spray ---
    for (let i = 0; i < sprayCount; i++) {
      const s = sprayParticles[i];
      const age = elapsed - s.spawnTime;
      const offset = i * 3;
      if (age <= 0 || age >= s.life) {
        sprayPositions[offset + 1] = -1000;
        sprayAlphas[i] = 0;
        continue;
      }
      const ageNorm = age / s.life;
      const along = Math.min(pathLength, s.dist + age * s.forwardVel * 0.7);
      const extraRunout = Math.max(0, s.dist + age * s.forwardVel * 0.7 - pathLength);
      const pt = samplePath(along);
      const width = chuteHalfWidth(along) * (1.1 + ageNorm * 0.65);

      const x =
        pt.x +
        pt.nx * (s.side * width * s.spread + s.lateralVel * age * 0.5) +
        endTangentX * extraRunout;
      const z =
        pt.z +
        pt.nz * (s.side * width * s.spread + s.lateralVel * age * 0.5) +
        endTangentZ * extraRunout;
      const ground = groundAt(x, z);

      // Ballistic arc with air drag
      const y =
        ground +
        0.5 +
        s.upVel * age -
        2.6 * age * age +
        Math.sin(age * 3.1 + s.phase) * 0.35;

      sprayPositions[offset] = x;
      sprayPositions[offset + 1] = Math.max(ground + 0.15, y);
      sprayPositions[offset + 2] = z;
      spraySizes[i] = s.size * (0.9 + ageNorm * 1.4);

      const fadeIn = Math.min(1, age / 0.12);
      const fadeOut = Math.pow(1 - ageNorm, 1.25);
      sprayAlphas[i] = fadeIn * fadeOut * 0.68;
    }
    sprayGeometry.attributes.position.needsUpdate = true;
    sprayGeometry.attributes.aSize.needsUpdate = true;
    sprayGeometry.attributes.aAlpha.needsUpdate = true;

    if (elapsed > 32.2) {
      active = false;
      mass.count = 0;
      mass.instanceMatrix.needsUpdate = true;
      billowMesh.visible = false;
      spray.visible = false;
    }
  }

  function dispose() {
    scene.remove(mass, billowMesh, spray);
    mass.dispose();
    chunkGeometry.dispose();
    chunkMaterial.dispose();
    quadBase.dispose();
    billowGeometry.dispose();
    billowMaterial.dispose();
    sprayGeometry.dispose();
    sprayMaterial.dispose();
  }

  return { start, update, dispose, isActive: () => active };
}
