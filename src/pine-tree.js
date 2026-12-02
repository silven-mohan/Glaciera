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
    color: 0xf6fbff,
    roughness: 0.88,
  });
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

  /* Low, irregular caps keep snow in contact with branches instead of reading as spheres. */
  function snowGeo() {
    const g = new THREE.SphereGeometry(1, 10, 5),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        edge = Math.max(0.08, 1 - y),
        lump =
          1 + 0.12 * Math.sin(x * 6.7 + z * 4.9) * Math.cos(y * 5.4 + x * 2.7);
      p.setXYZ(
        i,
        x * lump * (1 - 0.12 * edge),
        y < 0 ? -0.055 + y * 0.035 : y * (0.58 + 0.12 * lump),
        z * lump * (1 - 0.12 * edge),
      );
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
      const c = lo.clone().lerp(ICE, frost * 0.22);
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
      0.5 + 0.5 * Math.sin(p.x * 2.1 + p.z * 1.7 + p.y * 0.9 + seed);
    function addSnow(p, sx, sy, sz, yaw, pr) {
      if (snow <= 0 || blobs.length > 9000 || R() > q * 0.6) return;
      const cov = Math.min(1, snow * (0.55 + 0.7 * patch(p)) * pr * 1.5);
      if (R() > cov) return;
      const k = 0.55 + 0.55 * snow,
        dep = Math.max(0, (snow - 0.15) / 0.85);
      blobs.push({ p, s: [sx * k, sy * (0.5 + 1.3 * dep), sz * k * 1.1], yaw });
      if (dep > 0.35)
        blobs.push({
          p: p.clone().add(new V(0, sy * dep * 0.6, 0)),
          s: [sx * k * 0.7, sy * dep * 0.9, sz * k * 0.7],
          yaw: yaw + (R() - 0.5) * 0.6,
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
            addSnow(
              c
                .clone()
                .addScaledVector(dd, -sz * 0.4)
                .add(new V(0, sz * 0.3, 0)),
              sz * 0.9,
              sz * 0.3,
              sz * 0.7,
              -ta,
              Math.max(0, 1 - Math.abs(te) * 1.2),
            );
          }
        if (k >= 2 && k < K)
          brush(
            pts[k],
            new V(d.x, 0.25, d.z).normalize(),
            Ln * 2.6,
            sp.dens * 0.9,
          );
        addSnow(
          pts[k].clone().add(new V(0, rad[k] + 0.02, 0)),
          (L / K) * 0.8,
          0.025 + L * 0.02,
          Math.max(L * 0.07, Ln * 1.6) + 0.03,
          -az,
          Math.max(0, 1 - Math.abs(es[k - 1]) * 1.2),
        );
      }
      const sz = Math.min(Ln * 3.4, L * 0.5);
      brush(p, d, sz, sp.dens * 1.6);
      addSnow(
        p
          .clone()
          .addScaledVector(d, -sz * 0.4)
          .add(new V(0, sz * 0.3, 0)),
        sz,
        sz * 0.32,
        sz * 0.8,
        -az,
        1,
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
      col.lerp(
        ICE,
        Math.min(
          0.9,
          frost * (0.6 + 0.3 * R()) +
            snow * 0.45 * Math.max(0, t.d.y) * (0.4 + 0.6 * R()),
        ),
      );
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
        Q.setFromAxisAngle(Y, b.yaw);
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

let lib;
const load = (u) =>
  new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = u;
    s.onload = ok;
    s.onerror = no;
    document.head.append(s);
  });
const three = () =>
  lib ||
  (lib =
    window.THREE && THREE.OrbitControls
      ? Promise.resolve(THREE)
      : (window.THREE
          ? Promise.resolve()
          : load(
              "https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js",
            )
        )
          .then(() =>
            load(
              "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js",
            ),
          )
          .then(() => THREE));
class PineTree extends HTMLElement {
  static get observedAttributes() {
    return [
      "species",
      "height",
      "frost",
      "snow",
      "seed",
      "compare",
      "quality",
      "auto-rotate",
      "sky",
    ];
  }
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML =
      "<style>:host{display:block;position:relative;width:100%;height:420px}canvas{display:block;width:100%;height:100%;touch-action:none}</style>";
  }
  num(n, d) {
    const v = parseFloat(this.getAttribute(n));
    return isNaN(v) ? d : v;
  }
  connectedCallback() {
    three().then((T) => {
      if (this.isConnected && !this.T) this.init(T);
    });
  }
  disconnectedCallback() {
    cancelAnimationFrame(this.raf);
    this.ro && this.ro.disconnect();
    this.ren && this.ren.dispose();
    this.T = null;
  }
  attributeChangedCallback(n) {
    if (!this.T) return;
    this.fit = this.fit || !["frost", "snow", "seed", "sky"].includes(n);
    if (this.pend) return;
    this.pend = requestAnimationFrame(() => {
      this.pend = 0;
      this.rebuild(this.fit);
      this.fit = false;
    });
  }
  init(T) {
    this.T = T;
    const { SP, build } = pineTreeSetup(T);
    this.G = { SP, build };
    const ren = (this.ren = new T.WebGLRenderer({ antialias: true }));
    ren.setPixelRatio(Math.min(devicePixelRatio, 2));
    ren.shadowMap.enabled = true;
    ren.shadowMap.type = T.PCFSoftShadowMap;
    ren.toneMapping = T.ACESFilmicToneMapping;
    ren.toneMappingExposure = 1.05;
    this.shadowRoot.append(ren.domElement);
    const sc = (this.sc = new T.Scene()),
      cam = (this.cam = new T.PerspectiveCamera(40, 1, 0.05, 600)),
      ctl = (this.ctl = new T.OrbitControls(cam, ren.domElement));
    ctl.enableDamping = true;
    ctl.maxPolarAngle = Math.PI * 0.495;
    ctl.minDistance = 0.4;
    this.hemi = new T.HemisphereLight(0xcfe3f5, 0x6b5a45, 0.85);
    const sun = (this.sun = new T.DirectionalLight(0xfff0d8, 2.1));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    sc.add(this.hemi, sun, sun.target);
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const x = c.getContext("2d");
    x.fillStyle = "#bbb";
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5000; i++) {
      const v = (140 + Math.random() * 100) | 0;
      x.fillStyle = `rgb(${v},${v},${v})`;
      x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    const gt = new T.CanvasTexture(c);
    gt.wrapS = gt.wrapT = T.RepeatWrapping;
    gt.repeat.set(60, 60);
    this.ground = new T.Mesh(
      new T.CircleGeometry(160, 48),
      new T.MeshStandardMaterial({ map: gt, roughness: 1 }),
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    sc.add(this.ground);
    this.root = new T.Group();
    sc.add(this.root);
    this.ro = new ResizeObserver(() => {
      const w = this.clientWidth || 300,
        h = this.clientHeight || 300;
      ren.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    });
    this.ro.observe(this);
    this.rebuild(true);
    const loop = () => {
      ctl.autoRotate = this.hasAttribute("auto-rotate");
      ctl.autoRotateSpeed = 0.8;
      ctl.update();
      ren.render(sc, cam);
      this.raf = requestAnimationFrame(loop);
    };
    loop();
  }
  rebuild(fit) {
    const T = this.T,
      { SP, build } = this.G,
      sc = this.sc;
    sc.remove(this.root);
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    this.root = new T.Group();
    sc.add(this.root);
    const cmp = this.hasAttribute("compare"),
      key = this.getAttribute("species") || "scots",
      keys = cmp ? Object.keys(SP) : [SP[key] ? key : "scots"];
    const H = this.num("height", 18),
      fr = this.num("frost", 0),
      sn = this.num("snow", 0),
      seed = this.num("seed", 7),
      q = this.num("quality", 1) * (cmp ? 0.4 : 1);
    const hs = keys.map((k) => Math.min(H, SP[k].maxH)),
      Hm = Math.max(...hs),
      sep = Math.max(3, Hm * 0.45 + 2.5);
    keys.forEach((k, i) => {
      const g = build(SP[k], hs[i], seed + i * 31, fr, sn, q);
      g.position.x = (i - (keys.length - 1) / 2) * sep;
      this.root.add(g);
    });
    const w = Math.max(fr * 0.7, sn),
      sky = new T.Color(this.getAttribute("sky") || "#dfe8e0").lerp(
        new T.Color("#e9eff3"),
        w * 0.6,
      );
    this.ren.setClearColor(sky, 1);
    sc.fog = new T.Fog(sky, 35, 150);
    this.ground.material.color
      .set("#5e4c37")
      .lerp(new T.Color("#f1f6fa"), Math.min(1, sn * 0.95 + fr * 0.2));
    this.hemi.intensity = 0.85 + w * 0.15;
    if (fit) {
      const tg = new T.Vector3(0, Hm * 0.48, 0),
        asp = this.cam.aspect,
        dist =
          Math.max(
            (Hm * 0.55 + 0.4) / 0.364,
            ((keys.length * sep) / 2 / asp / 0.364) *
              (keys.length > 1 ? 1 : 0.5),
          ) + 3;
      this.ctl.target.copy(tg);
      this.cam.position
        .copy(tg)
        .add(new T.Vector3(0.25, 0.1, 1).normalize().multiplyScalar(dist));
      this.ctl.update();
      const s = Math.max(Hm, sep * keys.length * 0.6) * 0.9,
        sun = this.sun;
      sun.position.set(-0.8 * s, 1.7 * s, 0.96 * s);
      sun.target.position.set(0, Hm * 0.3, 0);
      const c = sun.shadow.camera;
      c.left = c.bottom = -s * 1.2;
      c.right = c.top = s * 1.2;
      c.near = 1;
      c.far = s * 6;
      c.updateProjectionMatrix();
    }
  }
}
if (!customElements.get("pine-tree"))
  customElements.define("pine-tree", PineTree);
