/*! <pine-tree> web component. Procedural, botanically based pines with frost and snow.
 *  <pine-tree species="scots|white|pond|nigra" height="18" frost="0" snow="0.5" seed="7"
 *             compare quality="1" auto-rotate sky="#dfe8e0" style="height:480px"></pine-tree>
 *  Needs WebGL. Three.js r128 loads itself from jsDelivr if the page hasn't loaded it. */
function pineTreeSetup(THREE) {
  const V = THREE.Vector3,
    Y = new V(0, 1, 0);
  const sstep = (a, b, x) => {
    x = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return x * x * (3 - 2 * x);
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const mb = (a) => () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  /* Species presets, taken from the research report (needles per fascicle, needle length, bark, crown habit) */
  const SP = {
    scots: {
      nm: "Scots pine",
      lat: "Pinus sylvestris",
      maxH: 9.2,
      c: 0.0115,
      n: 2,
      len: 0.065,
      col: "#4f7d62",
      spread: 0.2,
      twist: 1,
      whorl: 4,
      sp: 1,
      e0: [-0.12, 0.55],
      tip: 0.12,
      droop: 0.32,
      eY: 0.95,
      eO: 0.4,
      clear: 0.5,
      cr: 1.05,
      lower: "#76604f",
      upper: "#cc7a43",
      cone: 0.045,
      dens: 6,
      crown: "ovoid, flat-topped when old",
    },
    white: {
      nm: "Eastern white pine",
      lat: "Pinus strobus",
      maxH: 16.7,
      c: 0.0105,
      n: 5,
      len: 0.09,
      col: "#3f7a50",
      spread: 0.3,
      twist: 0.6,
      whorl: 5,
      sp: 1.25,
      e0: [0.05, 0.5],
      tip: 0.05,
      droop: 0.22,
      eY: 0.9,
      eO: 0.7,
      clear: 0.35,
      cr: 0.95,
      lower: "#4d443d",
      upper: "#6b5f55",
      cone: 0.14,
      dens: 7,
      crown: "tiered, conical to irregular",
    },
    pond: {
      nm: "Ponderosa pine",
      lat: "Pinus ponderosa",
      maxH: 16.7,
      c: 0.0125,
      n: 3,
      len: 0.17,
      col: "#587f3f",
      spread: 0.25,
      twist: 0.5,
      whorl: 4,
      sp: 1,
      e0: [-0.05, 0.5],
      tip: 0.5,
      droop: 0.2,
      eY: 0.9,
      eO: 0.55,
      clear: 0.55,
      cr: 0.8,
      lower: "#3b2f28",
      upper: "#b8683a",
      cone: 0.1,
      dens: 5,
      crown: "open, upswept tips",
    },
    nigra: {
      nm: "Austrian pine",
      lat: "Pinus nigra",
      maxH: 16.7,
      c: 0.0115,
      n: 2,
      len: 0.12,
      col: "#2e5a3c",
      spread: 0.12,
      twist: 0.15,
      whorl: 5,
      sp: 1,
      e0: [0.05, 0.65],
      tip: 0.1,
      droop: 0.28,
      eY: 0.95,
      eO: 0.3,
      clear: 0.45,
      cr: 1.2,
      lower: "#3d3732",
      upper: "#4a423b",
      cone: 0.08,
      dens: 6,
      crown: "broad dome, flattening",
    },
  };
  const barkTex = (() => {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 512;
    const x = c.getContext("2d");
    x.fillStyle = "#b0b0b0";
    x.fillRect(0, 0, 128, 512);
    for (let i = 0; i < 260; i++) {
      const v = (60 + Math.random() * 130) | 0;
      x.fillStyle = `rgba(${v},${v},${v},.7)`;
      x.fillRect(
        Math.random() * 128,
        Math.random() * 512,
        1 + Math.random() * 3,
        20 + Math.random() * 120,
      );
    }
    for (let i = 0; i < 90; i++) {
      x.fillStyle = "rgba(30,30,30,.45)";
      x.fillRect(
        Math.random() * 128,
        Math.random() * 512,
        10 + Math.random() * 30,
        1.5,
      );
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  })();
  const barkMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: barkTex,
    bumpMap: barkTex,
    bumpScale: 1.5,
    roughness: 0.95,
  });
  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.01,
  });
  snowMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vPineSnowWorldPos;
        varying vec3 vPineSnowWorldNormal;`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 pSnowPos = vec4(transformed, 1.0);
        vec3 pSnowNorm = objectNormal;
        #ifdef USE_INSTANCING
          pSnowPos = instanceMatrix * pSnowPos;
          pSnowNorm = mat3(instanceMatrix) * pSnowNorm;
        #endif
        vPineSnowWorldPos = (modelMatrix * pSnowPos).xyz;
        vPineSnowWorldNormal = normalize(mat3(modelMatrix) * pSnowNorm);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vPineSnowWorldPos;
        varying vec3 vPineSnowWorldNormal;
        float pSnowHash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float pSnowNoise(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(pSnowHash(i + vec3(0,0,0)), pSnowHash(i + vec3(1,0,0)), f.x),
                mix(pSnowHash(i + vec3(0,1,0)), pSnowHash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(pSnowHash(i + vec3(0,0,1)), pSnowHash(i + vec3(1,0,1)), f.x),
                mix(pSnowHash(i + vec3(0,1,1)), pSnowHash(i + vec3(1,1,1)), f.x), f.y),
            f.z
          );
        }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec3 pSnN = normalize(vPineSnowWorldNormal);
        float pPowder = pSnowNoise(vPineSnowWorldPos * 7.5) * 0.65 + pSnowNoise(vPineSnowWorldPos * 19.0) * 0.35;
        vec3 pUnderSnow = vec3(0.54, 0.68, 0.84);
        vec3 pTopSnow = vec3(0.92, 0.96, 1.0);
        diffuseColor.rgb *= mix(pUnderSnow, pTopSnow, smoothstep(-0.25, 0.65, pSnN.y)) * (0.90 + 0.16 * pPowder);
        vec3 pCell = floor(vPineSnowWorldPos * 32.0);
        float pGlint = step(0.92, pSnowHash(pCell)) * smoothstep(0.35, 0.9, pSnN.y) * pPowder;
        diffuseColor.rgb += vec3(0.55, 0.65, 0.80) * pGlint;`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        float pEps = 0.04;
        float pH0 = pSnowNoise(vPineSnowWorldPos * 14.0);
        float pHx = pSnowNoise((vPineSnowWorldPos + vec3(pEps, 0.0, 0.0)) * 14.0);
        float pHy = pSnowNoise((vPineSnowWorldPos + vec3(0.0, pEps, 0.0)) * 14.0);
        float pHz = pSnowNoise((vPineSnowWorldPos + vec3(0.0, 0.0, pEps)) * 14.0);
        vec3 pGrad = vec3(pHx - pH0, pHy - pH0, pHz - pH0) / pEps;
        vec3 pViewGrad = (viewMatrix * vec4(pGrad, 0.0)).xyz;
        vec3 pBumped = normal - pViewGrad * 0.22;
        if (dot(pBumped, pBumped) > 1e-6) normal = normalize(pBumped);`,
      );
  };
  const coneMat = new THREE.MeshStandardMaterial({
    color: 0x6a4a30,
    roughness: 0.85,
  });
  const ICE = new THREE.Color("#e4eff7");
  function needleGeo(n, spread, twist, fasc) {
    const r = mb(5),
      P = [],
      N = [],
      C = [],
      I = [],
      w = 0.09;
    let o = 0;
    for (let f = 0; f < fasc; f++) {
      const fph = (f / fasc) * 6.283,
        ft = 0.25 + 0.25 * f;
      const bx = Math.sin(fph) * 0.02,
        bz = Math.cos(fph) * 0.02;
      for (let i = 0; i < n; i++) {
        const ph = fph + (i / n) * 6.283 + r() * 0.5,
          tl = ft + spread * (0.4 + 0.6 * r());
        const a = new V(
          Math.sin(tl) * Math.cos(ph),
          Math.cos(tl),
          Math.sin(tl) * Math.sin(ph),
        );
        const s = new V(-Math.sin(ph), 0, Math.cos(ph)),
          c = s
            .clone()
            .multiplyScalar(twist * 0.07)
            .addScaledVector(Y, -0.05);
        const B = new V(bx, 0, bz);
        const v = [
          B.clone().addScaledVector(s, -w / 2),
          B.clone().addScaledVector(s, w / 2),
          B.clone()
            .addScaledVector(a, 0.5)
            .add(c)
            .addScaledVector(s, -w * 0.4),
          B.clone()
            .addScaledVector(a, 0.5)
            .add(c)
            .addScaledVector(s, w * 0.4),
          B.clone().add(a).add(c.clone().multiplyScalar(2.2)),
        ];
        const sh = [0.5, 0.5, 0.85, 0.85, 1.1];
        v.forEach((p, k) => {
          P.push(p.x, p.y, p.z);
          const nn = p
            .clone()
            .add(new V(0, 0.4, 0))
            .normalize();
          N.push(nn.x, nn.y, nn.z);
          C.push(sh[k], sh[k], sh[k]);
        });
        I.push(
          o,
          o + 1,
          o + 2,
          o + 1,
          o + 3,
          o + 2,
          o + 2,
          o + 3,
          o + 4,
          o,
          o + 2,
          o + 1,
          o + 1,
          o + 2,
          o + 3,
          o + 2,
          o + 4,
          o + 3,
        );
        o += 5;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(I);
    return g;
  }
  function tube(G, P, Rr, sides, colFn, rep) {
    const n = P.length,
      base = G.p.length / 3;
    let nrm = null,
      len = 0;
    for (let i = 0; i < n; i++) {
      const t = (
        i < n - 1 ? P[i + 1].clone().sub(P[i]) : P[i].clone().sub(P[i - 1])
      ).normalize();
      if (!nrm) {
        nrm = (Math.abs(t.y) < 0.9 ? new V(0, 1, 0) : new V(1, 0, 0))
          .cross(t)
          .normalize();
      } else {
        nrm.sub(t.clone().multiplyScalar(nrm.dot(t))).normalize();
      }
      const b = new V().crossVectors(t, nrm);
      if (i) len += P[i].distanceTo(P[i - 1]);
      const c = colFn(P[i].y);
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * 6.2832,
          d = nrm
            .clone()
            .multiplyScalar(Math.cos(a))
            .addScaledVector(b, Math.sin(a));
        G.p.push(
          P[i].x + d.x * Rr[i],
          P[i].y + d.y * Rr[i],
          P[i].z + d.z * Rr[i],
        );
        G.n.push(d.x, d.y, d.z);
        G.uv.push((j / sides) * rep, len * 0.9);
        G.c.push(c[0], c[1], c[2]);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let j = 0; j < sides; j++) {
        const a = base + i * (sides + 1) + j,
          b = a + sides + 1;
        G.i.push(a, a + 1, b, b, a + 1, b + 1);
      }
  }

  /* Draped, asymmetric powder-snow mantle that hugs curved pine boughs instead of reading as spheres. */
  function snowGeo() {
    const g = new THREE.SphereGeometry(1, 14, 8),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const r2 = Math.min(1, x * x + z * z);
      const taper = 1 - 0.24 * z;
      const ruffle =
        1 +
        0.22 * Math.sin(x * 5.7 + z * 3.9) * Math.cos(z * 4.7 - x * 3.1) +
        0.1 * Math.sin(x * 11.3 - z * 9.1);
      const lump =
        1 +
        0.24 * Math.sin(x * 4.3 + z * 3.1) * Math.cos(y * 3.7 - z * 2.4) +
        0.13 * Math.sin(z * 8.3 - x * 6.7);
      const drape = -0.28 * x * x - 0.1 * z * z;
      const nx = x * taper * ruffle * (1 - 0.08 * r2);
      const nz = z * (1 + 0.12 * Math.sin(x * 6.1 + z * 4.3));
      const ny =
        y < 0
          ? y * 0.1 + drape * 0.95
          : Math.pow(y, 0.76) * (0.42 + 0.17 * lump) + drape * 0.6;
      p.setXYZ(i, nx, ny, nz);
    }
    g.computeVertexNormals();
    return g;
  }
  const sharedSnowGeometry = snowGeo(),
    sharedConeGeometry = new THREE.SphereGeometry(0.5, 8, 6);
  const needleMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.75,
    }),
    needleGeometries = new Map();
  function cachedNeedleGeo(sp, q) {
    const key = [sp.n, sp.spread, sp.twist, q < 0.7 ? 1 : 2].join(":");
    let geometry = needleGeometries.get(key);
    if (!geometry) {
      geometry = needleGeo(sp.n, sp.spread, sp.twist, q < 0.7 ? 1 : 2);
      needleGeometries.set(key, geometry);
    }
    return geometry;
  }
  /* ---------- procedural pine ---------- */
  function build(sp, H, seed, frost, snow, q) {
    const R = mb(seed * 977 + 13),
      grp = new THREE.Group(),
      m = sstep(2, 26, H);
    const dbh = sp.c * Math.pow(H, 1.35),
      R0 = (dbh / 2) * 1.08;
    const G = { p: [], n: [], uv: [], c: [], i: [] },
      tufts = [],
      blobs = [],
      cones = [];
    const Ln = Math.min(sp.len, 0.02 + H * 0.07),
      up = H * 0.985,
      LUSH = 1.9,
      CAP = 22000;
    const lo = new THREE.Color(sp.lower).multiplyScalar(1),
      hi = new THREE.Color(sp.upper);
    const tr = (y) => {
      const a = 0.015 * H * (y / H);
      return new V(
        Math.sin(y * 0.21 + seed) * a,
        y,
        Math.cos(y * 0.17 + seed * 1.3) * a,
      );
    };
    const trR = (y) =>
      Math.max(
        0.005 + 0.0015 * H * 0.1,
        R0 *
          Math.pow(Math.max(0, 1 - y / H), 0.8) *
          (1 + 0.6 * Math.exp(-y / (R0 * 3 + 0.05))),
      );
    const fw = frost * 0.4 + snow * 0.15;
    const trCol = (y) => {
      const c = lo
        .clone()
        .lerp(hi, sstep(0.45, 0.8, y / H))
        .lerp(ICE, fw);
      return [c.r, c.g, c.b];
    };
    const brCol = () => {
      const c = hi.clone().lerp(ICE, frost * 0.55 + snow * 0.2);
      return [c.r, c.g, c.b];
    };
    /* trunk + fluted root collar */
    const nt = Math.min(70, Math.round(H * 3) + 8),
      tp = [],
      trr = [],
      rootSink = Math.max(0.08, R0 * 1.6);
    tp.push(tr(0).setY(-rootSink));
    trr.push(trR(0) * 1.26);
    for (let i = 0; i <= nt; i++) {
      const y = (H * i) / nt;
      tp.push(tr(y));
      trr.push(trR(y));
    }
    tube(G, tp, trr, 12, trCol, Math.max(1, Math.round(R0 * 6)));

    /* buttress roots anchoring into the ground */
    const rootCount = 5 + (R() < 0.55 ? 1 : 0) + (H > 11 ? 1 : 0);
    const rootBaseAngle = R() * 6.283;
    const rootCol = () => {
      const c = lo.clone().lerp(ICE, frost * 0.25 + snow * 0.32);
      return [c.r, c.g, c.b];
    };
    for (let ri = 0; ri < rootCount; ri++) {
      const rAz = rootBaseAngle + (ri * 6.283) / rootCount + (R() - 0.5) * 0.42;
      const startY = R0 * (1.6 + R() * 1.4);
      const collar = tr(startY);
      const r0 = R0 * (0.56 + R() * 0.24);
      const reach = Math.max(0.22, R0 * (4.2 + R() * 2.6));
      const plunge = Math.max(0.16, R0 * (1.7 + R() * 1.2));
      const dirX = Math.cos(rAz);
      const dirZ = Math.sin(rAz);
      const perpX = -dirZ;
      const perpZ = dirX;
      const bend = (R() - 0.5) * 0.35;
      const rPts = [
        collar.clone().add(new V(dirX * R0 * 0.38, 0, dirZ * R0 * 0.38)),
        collar
          .clone()
          .add(
            new V(
              dirX * reach * 0.28 + perpX * bend * 0.2,
              -startY * 0.42,
              dirZ * reach * 0.28 + perpZ * bend * 0.2,
            ),
          ),
        new V(
          collar.x + dirX * reach * 0.62 + perpX * bend * 0.45,
          0.02 - plunge * 0.15,
          collar.z + dirZ * reach * 0.62 + perpZ * bend * 0.45,
        ),
        new V(
          collar.x + dirX * reach * 0.88 + perpX * bend * 0.6,
          -plunge * 0.58,
          collar.z + dirZ * reach * 0.88 + perpZ * bend * 0.6,
        ),
        new V(
          collar.x + dirX * reach + perpX * bend * 0.65,
          -plunge,
          collar.z + dirZ * reach + perpZ * bend * 0.65,
        ),
      ];
      const rRad = [r0, r0 * 0.72, r0 * 0.45, r0 * 0.24, Math.max(0.004, r0 * 0.09)];
      tube(G, rPts, rRad, 6, rootCol, 1);

      if (R() < 0.75) {
        const forkSide = R() < 0.5 ? -1 : 1;
        const forkAz = rAz + forkSide * (0.45 + R() * 0.35);
        const fDirX = Math.cos(forkAz);
        const fDirZ = Math.sin(forkAz);
        const forkStart = rPts[2];
        const forkLen = reach * (0.42 + R() * 0.22);
        const fPts = [
          forkStart.clone(),
          forkStart
            .clone()
            .add(new V(fDirX * forkLen * 0.5, -plunge * 0.32, fDirZ * forkLen * 0.5)),
          forkStart
            .clone()
            .add(new V(fDirX * forkLen, -plunge * 0.88, fDirZ * forkLen)),
        ];
        tube(
          G,
          fPts,
          [rRad[2] * 0.78, rRad[2] * 0.42, Math.max(0.003, rRad[2] * 0.12)],
          5,
          rootCol,
          1,
        );
      }
    }
    const rv = () => new V(R() - 0.5, R() - 0.5, R() - 0.5).normalize();
    function brush(p, d, size, cnt) {
      cnt = Math.max(3, Math.round(cnt * q * LUSH));
      for (let k = 0; k < cnt && tufts.length < CAP; k++) {
        const pos = p
          .clone()
          .addScaledVector(d, -R() * size)
          .addScaledVector(rv(), size * 0.16);
        const dir = d.clone().addScaledVector(rv(), 0.9).normalize();
        tufts.push({ p: pos, d: dir, s: Ln * (1.3 + 0.6 * R()) });
      }
    }
    const patch = (p) =>
      0.5 +
      0.32 * Math.sin(p.x * 2.1 + p.z * 1.7 + p.y * 0.9 + seed) +
      0.18 * Math.cos(p.x * 4.7 - p.z * 3.9 + seed * 1.7);
    const snowBasis = new THREE.Matrix4(),
      snowRight = new THREE.Vector3(),
      snowUp = new THREE.Vector3(),
      snowFwd = new THREE.Vector3(),
      snowQuat = new THREE.Quaternion(),
      snowRoll = new THREE.Quaternion();
    function addSnow(p, dir, sx, sy, sz, pr) {
      if (snow <= 0 || blobs.length > 7500) return;
      const slopeHold = sstep(-0.78, 0.25, dir.y);
      const cov = Math.min(1, snow * (0.5 + 0.72 * patch(p)) * pr * slopeHold * 1.45);
      if (R() > cov) return;
      snowFwd.set(dir.x, dir.y * 0.82, dir.z);
      if (snowFwd.lengthSq() < 1e-5) snowFwd.set(0, 0, 1);
      snowFwd.normalize();
      snowRight.crossVectors(Y, snowFwd);
      if (snowRight.lengthSq() < 1e-5) snowRight.set(1, 0, 0);
      snowRight.normalize();
      snowUp.crossVectors(snowFwd, snowRight).normalize();
      snowBasis.makeBasis(snowRight, snowUp, snowFwd);
      snowQuat.setFromRotationMatrix(snowBasis);
      snowRoll.setFromAxisAngle(snowFwd, (R() - 0.5) * 0.26);
      snowQuat.premultiply(snowRoll);

      const k = (0.62 + 0.52 * snow) * (0.85 + 0.3 * R()),
        dep = Math.max(0.08, (snow - 0.1) / 0.9);
      blobs.push({
        p,
        q: [snowQuat.x, snowQuat.y, snowQuat.z, snowQuat.w],
        s: [sx * k, sy * (0.48 + 0.95 * dep), sz * k],
      });
    }
    const y0 = Math.max(0.18 * H, H * sp.clear * lerp(0.58, 1.0, sstep(3, 28, H))),
      span = up - y0;
    const spc = Math.min(1.15, Math.max(0.14, H * 0.05 * sp.sp)),
      nW = Math.max(2, Math.min(30, Math.floor(span / spc) + 1));
    const Rc = H * lerp(0.26, 0.12, m) * sp.cr,
      e = lerp(sp.eY, sp.eO, m);
    function branch(base, az, e0, L, r0, u, prB) {
      const K = 6,
        pts = [base.clone()],
        rad = [r0],
        es = [];
      let p = base.clone(),
        d = null;
      const lowerClear = sstep(0, 0.22, u);
      const snowDroop = snow * 0.75 * (1 - 0.35 * u) * (0.45 + 0.55 * lowerClear);
      const branchDroop = sp.droop * (0.5 + 0.5 * lowerClear);
      for (let k = 1; k <= K; k++) {
        const f = k / K,
          ee = e0 + sp.tip * f - branchDroop * f * f - snowDroop * f * f;
        es.push(ee);
        d = new V(
          Math.cos(ee) * Math.cos(az),
          Math.sin(ee),
          Math.cos(ee) * Math.sin(az),
        );
        p = p.clone().addScaledVector(d, L / K);
        pts.push(p);
        rad.push(Math.max(0.002, r0 * (1 - f * 0.85)));
      }
      tube(G, pts, rad, 5, brCol, 1);
      for (let k = 2; k <= K; k++) {
        const f = k / K;
        if (k < K)
          for (const sg of [-1, 1]) {
            const ta = az + sg * (0.75 + 0.4 * R()),
              te = es[k - 1] + 0.1 * R(),
              Lt = Math.max(0.05, L * 0.38 * (1 - f) + L * 0.08);
            const dd = new V(
              Math.cos(te) * Math.cos(ta),
              Math.sin(te),
              Math.cos(te) * Math.sin(ta),
            );
            const a = pts[k],
              b = a.clone().addScaledVector(dd, Lt * 0.5),
              c = a.clone().addScaledVector(dd, Lt);
            tube(
              G,
              [a, b, c],
              [rad[k] * 0.5, rad[k] * 0.35, 0.0025],
              4,
              brCol,
              1,
            );
            const sz = Math.min(Ln * 4, Lt * 1.1);
            brush(c, dd, sz, sp.dens);
            brush(b, dd, Ln * 2, sp.dens * 0.6);
            const twigReach = Math.max(0.06, Lt * 0.46);
            const twigSnowW = Math.max(sz * 0.34, Ln * 1.18);
            addSnow(
              b.clone().add(new V(0, rad[k] * 0.28 + Ln * 0.12, 0)),
              dd,
              twigSnowW * 0.86,
              twigSnowW * 0.28,
              twigReach * 0.98,
              0.78 * sstep(0.1, 0.9, 1 - u * 0.25),
            );
            addSnow(
              b.clone().lerp(c, 0.55).add(new V(0, Ln * 0.1, 0)),
              dd,
              twigSnowW * 0.72,
              twigSnowW * 0.24,
              twigReach * 1.05,
              0.88,
            );
          }
        if (k >= 2 && k < K)
          brush(
            pts[k],
            new V(d.x, 0.25, d.z).normalize(),
            Ln * 2.6,
            sp.dens * 0.9,
          );
        const segDir = pts[k].clone().sub(pts[k - 1]).normalize();
        const segLen = L / K;
        const tipTaper = 1 - 0.34 * f;
        const boughW = (Math.max(L * 0.068, Ln * 1.4) + 0.018) * tipTaper;
        const mantleMid = pts[k - 1].clone().lerp(pts[k], 0.56);
        addSnow(
          mantleMid.add(new V(0, rad[k] * 0.45 + Ln * 0.14, 0)),
          segDir,
          boughW,
          0.016 + boughW * 0.23,
          segLen * 0.95,
          0.95 * (0.65 + 0.35 * f),
        );
        if (k >= 3) {
          addSnow(
            pts[k].clone().add(new V(0, rad[k] * 0.4 + Ln * 0.12, 0)),
            segDir,
            boughW * 0.86,
            0.015 + boughW * 0.2,
            segLen * 0.78,
            0.82,
          );
        }
      }
      const sz = Math.min(Ln * 3.4, L * 0.5);
      brush(p, d, sz, sp.dens * 1.6);
      addSnow(
        p.clone().addScaledVector(d, -sz * 0.36).add(new V(0, Ln * 0.12, 0)),
        d,
        sz * 0.54,
        sz * 0.18,
        sz * 0.82,
        0.92,
      );
      if (u > 0.45 && R() < m * 0.55 * prB) {
        const cl = sp.cone * (0.8 + 0.4 * R());
        cones.push({
          p: p
            .clone()
            .addScaledVector(d, -L * 0.12)
            .add(new V(0, -cl * 0.5, 0)),
          s: cl,
          t: rv().multiplyScalar(0.25),
        });
      }
    }
    for (let w = 0; w < nW; w++) {
      const y = y0 + (span * w) / Math.max(1, nW - 1),
        u = (y - y0) / span,
        nb = sp.whorl + (R() < 0.4 ? 1 : 0) - (H < 1 ? 1 : 0),
        az0 = R() * 6.283;
      const prof = Math.max(0.1, Math.pow(Math.max(0, 1 - u), e));
      for (let b = 0; b < nb; b++) {
        const az = az0 + (b * 6.283) / nb + (R() - 0.5) * 0.5,
          L = Math.max(Ln * 3, Rc * prof * (0.8 + 0.4 * R())),
          c = tr(y);
        if (u > 0.97 && w > 0) continue;
        branch(
          c,
          az,
          lerp(sp.e0[0], sp.e0[1], u) + (R() - 0.5) * 0.12,
          L,
          Math.max(0.004, Math.min(trR(y) * 0.45, 0.02 * L + 0.004)),
          u,
          1,
        );
      }
    }
    const top = tr(up);
    brush(top, Y, Ln * 3, sp.dens * 2.5);
    addSnow(
      top.clone().add(new V(0, Ln * 0.35, 0)),
      new V(0.25, 0.35, 0.9).normalize(),
      Ln * 1.4,
      Ln * 0.65,
      Ln * 1.4,
      1,
    );
    /* assemble meshes */
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.Float32BufferAttribute(G.p, 3));
    bg.setAttribute("normal", new THREE.Float32BufferAttribute(G.n, 3));
    bg.setAttribute("uv", new THREE.Float32BufferAttribute(G.uv, 2));
    bg.setAttribute("color", new THREE.Float32BufferAttribute(G.c, 3));
    bg.setIndex(G.i);
    const wood = new THREE.Mesh(bg, barkMat);
    wood.userData.pinePart = "wood";
    wood.castShadow = wood.receiveShadow = true;
    grp.add(wood);
    const ng = cachedNeedleGeo(sp, q);
    const im = new THREE.InstancedMesh(ng, needleMaterial, tufts.length),
      M = new THREE.Matrix4(),
      Q = new THREE.Quaternion(),
      Qr = new THREE.Quaternion(),
      S = new V(),
      c0 = new THREE.Color(sp.col),
      col = new THREE.Color();
    tufts.forEach((t, i) => {
      Q.setFromUnitVectors(Y, t.d);
      Qr.setFromAxisAngle(Y, R() * 6.283);
      Q.multiply(Qr);
      S.setScalar(t.s);
      M.compose(t.p, Q, S);
      im.setMatrixAt(i, M);
      col
        .copy(c0)
        .offsetHSL((R() - 0.5) * 0.03, (R() - 0.5) * 0.08, (R() - 0.5) * 0.07);
      const dustWeight =
        frost * (0.55 + 0.32 * R()) +
        snow * (0.08 + 0.78 * Math.max(0, t.d.y)) * (0.4 + 0.6 * patch(t.p));
      col.lerp(ICE, Math.min(0.92, dustWeight));
      im.setColorAt(i, col);
    });
    im.userData.pinePart = "foliage";
    im.castShadow = im.receiveShadow = true;
    grp.add(im);
    if (blobs.length) {
      const sm = new THREE.InstancedMesh(
        sharedSnowGeometry,
        snowMat,
        blobs.length,
      );
      blobs.forEach((b, i) => {
        Q.set(b.q[0], b.q[1], b.q[2], b.q[3]);
        S.set(b.s[0], b.s[1], b.s[2]);
        M.compose(b.p, Q, S);
        sm.setMatrixAt(i, M);
      });
      sm.userData.pinePart = "snow";
      sm.castShadow = sm.receiveShadow = true;
      grp.add(sm);
    }
    if (cones.length) {
      const cm = new THREE.InstancedMesh(
        sharedConeGeometry,
        coneMat,
        cones.length,
      );
      cones.forEach((k, i) => {
        Q.setFromUnitVectors(Y, k.t.clone().add(Y).normalize());
        S.set(k.s * 0.45, k.s, k.s * 0.45);
        M.compose(k.p, Q, S);
        cm.setMatrixAt(i, M);
        col.set("#6a4a30").offsetHSL(0, 0, (R() - 0.5) * 0.08);
        cm.setColorAt(i, col);
      });
      cm.userData.pinePart = "cones";
      cm.castShadow = true;
      grp.add(cm);
    }
    grp.userData = { dbh, nW, Ln, Rc, tufts: tufts.length };
    return grp;
  }

  return {
    SP,
    build,
    dispose() {
      barkTex.dispose();
      barkMat.dispose();
      snowMat.dispose();
      coneMat.dispose();
      needleMaterial.dispose();
      sharedSnowGeometry.dispose();
      sharedConeGeometry.dispose();
      needleGeometries.forEach((geometry) => geometry.dispose());
    },
  };
}

export function createPineTreeLibrary(THREE) {
  return pineTreeSetup(THREE);
}
