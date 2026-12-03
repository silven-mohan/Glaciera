const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const smooth = (a, b, value) => {
  const t = clamp((value - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const mix = (a, b, t) => a + (b - a) * t;

function hash(x, y, seed) {
  let value =
    Math.imul(x, 374761393) ^
    Math.imul(y, 668265263) ^
    Math.imul(seed | 0, 1274126177);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  value ^= value >>> 16;
  return (value >>> 0) / 4294967296;
}

function valueNoise(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hash(ix, iy, seed);
  const b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed);
  const d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, octaves, seed) {
  let amplitude = 0.5;
  let sum = 0;
  let frequency = 1;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amplitude * valueNoise(x * frequency, y * frequency, seed + i * 17);
    total += amplitude;
    frequency *= 2.03;
    amplitude *= 0.5;
  }
  return sum / total;
}

// Sharp-crested ridged multifractal with smooth cusp for alpine aretes.
function sharpRidged(x, y, octaves, seed, sharpness = 1.38) {
  let amplitude = 0.5;
  let sum = 0;
  let frequency = 1;
  let weight = 1;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 2 * valueNoise(x * frequency, y * frequency, seed + i * 31) - 1;
    const cusp = 1 - Math.sqrt(n * n + 0.0022);
    const signal = Math.pow(clamp(cusp, 0, 1), sharpness) * weight;
    weight = clamp(signal * 1.85, 0.22, 1.0);
    sum += signal * amplitude;
    total += amplitude;
    frequency *= 2.11;
    amplitude *= 0.48;
  }
  return sum / total;
}

function smoothMax(a, b, width) {
  const h = Math.max(width - Math.abs(a - b), 0) / width;
  return Math.max(a, b) + h * h * width * 0.25;
}

// Primary alpine massif concentrated on the right side of the river,
// open center horizon, and only very low distant hills on the far left.
const RIGHT_MASSIF_SPINES = [
  // Main towering right-side alpine crest running front to deep background
  {
    power: 1.45,
    nodes: [
      [52, 74, 24, 34],
      [56, 44, 36, 38],
      [62, 15, 44, 42],
      [54, -22, 49, 40],
      [66, -48, 56, 46],
      [56, -78, 52, 44],
      [64, -112, 54, 46],
      [58, -140, 44, 42],
    ],
  },
  // Secondary outer high-elevation range behind the hero crest (adds layered depth on the right)
  {
    power: 1.4,
    nodes: [
      [96, 54, 42, 46],
      [102, 10, 54, 50],
      [98, -32, 60, 52],
      [105, -76, 58, 52],
      [94, -122, 52, 48],
    ],
  },
  // Radiating buttress spurs descending toward the right riverbank
  {
    power: 1.55,
    nodes: [
      [62, 15, 43, 24],
      [44, 25, 25, 19],
      [31, 32, 10, 14],
    ],
  },
  {
    power: 1.55,
    nodes: [
      [54, -22, 47, 22],
      [40, -33, 28, 19],
      [27, -40, 11, 14],
    ],
  },
  {
    power: 1.5,
    nodes: [
      [66, -48, 54, 26],
      [44, -58, 33, 22],
      [27, -64, 15, 16],
    ],
  },
  {
    power: 1.5,
    nodes: [
      [56, -78, 50, 26],
      [36, -88, 29, 22],
      [22, -94, 12, 15],
    ],
  },
];

// Very low, subtle snowy hills on the far left ("too little" compared to the right range)
const LEFT_FOOTHILLS_SPINES = [
  {
    power: 1.7,
    nodes: [
      [-94, 46, 6.5, 28],
      [-86, 4, 8.5, 30],
      [-90, -40, 9.5, 32],
      [-82, -84, 9.0, 30],
    ],
  },
];

function evaluateSpine(spine, x, z) {
  let best = 0;
  const nodes = spine.nodes;
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const lenSq = dx * dx + dz * dz || 1;
    const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / lenSq, 0, 1);
    const px = a[0] + dx * t;
    const pz = a[1] + dz * t;
    const dist = Math.hypot(x - px, z - pz);
    const radius = a[3] + (b[3] - a[3]) * t;
    const u = 1 - dist / radius;
    if (u > 0) {
      const profile = Math.pow(u, spine.power) * (0.18 + 0.82 * smooth(0, 0.45, u));
      const crestH = a[2] + (b[2] - a[2]) * t;
      best = Math.max(best, crestH * profile);
    }
  }
  return best;
}

export function riverCenterAt(z) {
  return Math.sin(z * 0.06) * 5 + Math.sin(z * 0.13) * 2;
}

export function riverHalfWidthAt(z) {
  return 9 + 11 * smooth(-5, 40, z);
}

/**
 * Evaluates distance from a sculpted alpine avalanche couloir running down
 * the hero massif from (51, -21) to the valley runout near (22, 8).
 */
function couloirDepression(x, z) {
  const ax = 51;
  const az = -21;
  const bx = 22;
  const bz = 8;
  const dx = bx - ax;
  const dz = bz - az;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
  const cx = ax + dx * t + Math.sin(t * Math.PI) * 2.2;
  const cz = az + dz * t - Math.sin(t * Math.PI * 1.4) * 1.4;
  const cross = Math.hypot(x - cx, z - cz);
  const chuteHalfWidth = mix(4.8, 9.2, smooth(0.15, 0.95, t));
  const profile = Math.exp(-Math.pow(cross / chuteHalfWidth, 2));
  const depth = 4.2 * Math.sin(t * Math.PI) * smooth(0.02, 0.25, t);
  return profile * depth;
}

export function createAlpineHeight() {
  return (x, z) => {
    const channelCenter = riverCenterAt(z);
    const channelWidth = riverHalfWidthAt(z);
    const rightBankDist = x - (channelCenter + channelWidth);
    const leftBankDist = (channelCenter - channelWidth) - x;

    // Domain warp for organic geological faulting & sinuous arêtes
    const warpX = x + 6.5 * (fbm(x * 0.028 + 3.1, z * 0.028 + 7.7, 3, 5) - 0.5);
    const warpZ = z + 6.5 * (fbm(x * 0.028 - 9.3, z * 0.028 + 1.7, 3, 6) - 0.5);

    // Right massif spines (kept strictly right of the river corridor)
    let rightMountain = 0;
    for (let i = 0; i < RIGHT_MASSIF_SPINES.length; i++) {
      rightMountain = smoothMax(
        rightMountain,
        evaluateSpine(RIGHT_MASSIF_SPINES[i], warpX, warpZ),
        3.6,
      );
    }
    const rightMask = smooth(1.5, 22.0, rightBankDist);

    const alpineFactor = smooth(3.5, 24.0, rightMountain);
    const highPeakFactor = smooth(14.0, 40.0, rightMountain);

    const primaryRidges = sharpRidged(warpX * 0.036, warpZ * 0.036, 4, 23, 1.38);
    const secondaryCrags = sharpRidged(warpX * 0.082 + 4.3, warpZ * 0.082 - 2.9, 3, 57, 1.32);
    const microCrags = sharpRidged(warpX * 0.19 - 1.7, warpZ * 0.19 + 6.4, 2, 83, 1.25);
    const gullyNoise = sharpRidged(
      warpX * 0.055 + warpZ * 0.045,
      warpZ * 0.17 - warpX * 0.07,
      3,
      109,
      1.75,
    );

    let rightPeakHeight = rightMountain * (0.82 + 0.42 * primaryRidges);
    rightPeakHeight += alpineFactor * 6.0 * (secondaryCrags - 0.44);
    rightPeakHeight += highPeakFactor * 2.8 * (microCrags - 0.46);
    rightPeakHeight -=
      alpineFactor * 2.5 * (1 - gullyNoise) * smooth(0.15, 0.85, primaryRidges);

    if (x > 16 && z > -36 && z < 20) {
      rightPeakHeight -= couloirDepression(x, z);
    }

    const strataWave = Math.sin(rightPeakHeight * 0.78 + warpX * 0.14 + warpZ * 0.11);
    rightPeakHeight += highPeakFactor * 0.65 * strataWave;

    // Subtle low hills on the far left only (keeps middle completely clear and left minimal)
    let leftFoothill = 0;
    for (let i = 0; i < LEFT_FOOTHILLS_SPINES.length; i++) {
      leftFoothill = smoothMax(
        leftFoothill,
        evaluateSpine(LEFT_FOOTHILLS_SPINES[i], warpX, warpZ),
        2.5,
      );
    }
    const leftMask = smooth(32.0, 62.0, leftBankDist);
    const leftHeight =
      leftFoothill * (0.8 + 0.35 * sharpRidged(warpX * 0.04, warpZ * 0.04, 3, 37, 1.25));

    // Gentle glacial valley floor & wind-carved snowdrifts
    const moraine =
      0.55 +
      1.55 * fbm(x * 0.032 + 1.4, z * 0.032 - 2.2, 4, 11) +
      0.38 * fbm(x * 0.14 - 4.1, z * 0.14 + 3.8, 3, 41);
    const snowDrifts =
      0.16 * Math.sin(x * 0.24 + z * 0.12 + 2.4 * fbm(x * 0.08, z * 0.08, 2, 91));
    const valleyFloor = moraine + snowDrifts;

    let terrain = valleyFloor;
    terrain = mix(terrain, valleyFloor * 0.65 + rightPeakHeight, rightMask);
    terrain += leftHeight * leftMask;

    // River channel carving & subtle raised snowbank shoreline
    const bankDistance = Math.abs(x - channelCenter);
    const channelBlend = smooth(channelWidth - 0.8, channelWidth + 1.8, bankDistance);
    const shoreline =
      0.42 *
      Math.exp(-Math.pow((bankDistance - (channelWidth + 2.5)) / 1.9, 2)) *
      (0.8 + 0.4 * fbm(x * 0.12, z * 0.12, 2, 73));
    const channelU = Math.min(1, bankDistance / channelWidth);
    const bedProfile = 1 - channelU * channelU;
    const riverBed =
      -1.95 * bedProfile +
      (fbm(x * 0.9, z * 0.9, 3, 19) - 0.4) * 0.32 * bedProfile +
      (fbm(x * 0.15, z * 0.15, 2, 29) - 0.4) * 0.42 * bedProfile;
    const signedBank = bankDistance - channelWidth;
    const edgeGuard = smooth(0, 12, signedBank + 4);
    return mix(riverBed, terrain, channelBlend) + shoreline * (1 - 0.5 * edgeGuard);
  };
}

/**
 * Traces a realistic steepest-descent avalanche path down the sculpted couloir
 * on the hero massif, from the release crown to the valley runout fan.
 */
export function createAlpineSlopePath(height, startX = 50, startZ = -20) {
  let x = startX;
  let z = startZ;
  let best = height(x, z);
  for (let dz = -4; dz <= 4; dz += 0.5) {
    for (let dx = -4; dx <= 4; dx += 0.5) {
      const sample = height(startX + dx, startZ + dz);
      if (sample > best && startX + dx <= 54) {
        best = sample;
        x = startX + dx;
        z = startZ + dz;
      }
    }
  }

  const endZ = 10;
  const endCenter = riverCenterAt(endZ);
  const endWidth = riverHalfWidthAt(endZ);
  const endX = endCenter + endWidth + 2.8;

  const path = [[x, height(x, z), z]];
  let vx = -0.7;
  let vz = 0.65;
  const stepSize = 0.45;
  const maxSteps = 220;

  for (let i = 0; i < maxSteps; i++) {
    const eps = 0.7;
    const gx = (height(x + eps, z) - height(x - eps, z)) / (2 * eps);
    const gz = (height(x, z + eps) - height(x, z - eps)) / (2 * eps);
    const gradLen = Math.hypot(gx, gz) || 1;

    const downX = -gx / gradLen;
    const downZ = -gz / gradLen;

    const toEndX = endX - x;
    const toEndZ = endZ - z;
    const distToEnd = Math.hypot(toEndX, toEndZ);
    if (distToEnd < 1.5) break;

    const guideWeight = smooth(42, 6, distToEnd) * 0.45;
    const dirX = downX * (1 - guideWeight) + (toEndX / distToEnd) * guideWeight;
    const dirZ = downZ * (1 - guideWeight) + (toEndZ / distToEnd) * guideWeight;

    vx = vx * 0.55 + dirX * 0.45;
    vz = vz * 0.55 + dirZ * 0.45;
    const vLen = Math.hypot(vx, vz) || 1;
    vx /= vLen;
    vz /= vLen;

    x += vx * stepSize;
    z += vz * stepSize;
    const y = height(x, z);
    path.push([x, y, z]);

    if (x <= endX && z >= endZ - 2) break;
  }

  const last = path[path.length - 1];
  const prev = path[Math.max(0, path.length - 3)];
  const tailDx = last[0] - prev[0];
  const tailDz = last[2] - prev[2];
  const tailLen = Math.hypot(tailDx, tailDz) || 1;
  const tx = tailDx / tailLen;
  const tz = tailDz / tailLen;
  for (let k = 1; k <= 12; k++) {
    const rx = last[0] + tx * k * 0.5;
    const rz = last[2] + tz * k * 0.5;
    const ry = height(rx, rz);
    if (ry < 0.05) break;
    path.push([rx, ry, rz]);
  }

  return path;
}
