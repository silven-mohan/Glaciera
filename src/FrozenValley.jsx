import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { createPineTreeLibrary } from "./pine-tree.js";
import { createWinterSkyMaterial } from "./aurora.js";
import {
  createAlpineHeight,
  createAlpineSlopePath,
  riverCenterAt,
  riverHalfWidthAt,
} from "./alpine-terrain.js";
import { createAvalanche } from "./avalanche.js";
import { createFrozenRiver } from "./frozen-river.js";

function createTileableNoiseTexture(THREE, size = 256, seed = 7) {
  const data = new Uint8Array(size * size * 4);
  const lattice = (x, y, period, offset) => {
    x = ((x % period) + period) % period;
    y = ((y % period) + period) % period;
    let value =
      Math.imul(x, 374761393) ^
      Math.imul(y, 668265263) ^
      Math.imul(offset, 1274126177);
    value = Math.imul(value ^ (value >>> 13), 1274126177);
    value ^= value >>> 16;
    return (value >>> 0) / 4294967296;
  };
  const noise = (u, v, period, offset) => {
    const x = u * period;
    const y = v * period;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = lattice(ix, iy, period, offset);
    const b = lattice(ix + 1, iy, period, offset);
    const c = lattice(ix, iy + 1, period, offset);
    const d = lattice(ix + 1, iy + 1, period, offset);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let amplitude = 0.5;
      let sum = 0;
      let total = 0;
      let period = 4;
      for (let octave = 0; octave < 5; octave++) {
        sum += amplitude * noise(x / size, y / size, period, seed + octave * 17);
        total += amplitude;
        amplitude *= 0.5;
        period *= 2;
      }
      const offset = (y * size + x) * 4;
      const value = Math.round((sum / total) * 255);
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(
    data,
    size,
    size,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function createTileableNoiseNormalTexture(THREE, size = 256, seed = 19) {
  const data = new Uint8Array(size * size * 4);
  const lattice = (x, y, period, offset) => {
    x = ((x % period) + period) % period;
    y = ((y % period) + period) % period;
    let value =
      Math.imul(x, 374761393) ^
      Math.imul(y, 668265263) ^
      Math.imul(offset, 1274126177);
    value = Math.imul(value ^ (value >>> 13), 1274126177);
    value ^= value >>> 16;
    return (value >>> 0) / 4294967296;
  };
  const noiseWithGrad = (u, v, period, offset) => {
    const x = u * period;
    const y = v * period;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const dsx = 6 * fx * (1 - fx) * period;
    const dsy = 6 * fy * (1 - fy) * period;
    const a = lattice(ix, iy, period, offset);
    const b = lattice(ix + 1, iy, period, offset);
    const c = lattice(ix, iy + 1, period, offset);
    const d = lattice(ix + 1, iy + 1, period, offset);
    const k = a - b - c + d;
    return {
      v: a + (b - a) * sx + (c - a) * sy + k * sx * sy,
      du: ((b - a) + k * sy) * dsx,
      dv: ((c - a) + k * sx) * dsy,
    };
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let amp = 0.5,
        sum = 0,
        total = 0,
        du = 0,
        dv = 0,
        period = 4;
      for (let oct = 0; oct < 4; oct++) {
        const g = noiseWithGrad(x / size, y / size, period, seed + oct * 23);
        sum += amp * g.v;
        du += amp * g.du;
        dv += amp * g.dv;
        total += amp;
        amp *= 0.5;
        period *= 2;
      }
      const fine = noiseWithGrad(x / size, y / size, 32, seed + 131).v;
      const offset = (y * size + x) * 4;
      data[offset] = Math.round((sum / total) * 255);
      data[offset + 1] = Math.round(
        Math.min(1, Math.max(0, 0.5 + (du / 22) * 0.5)) * 255,
      );
      data[offset + 2] = Math.round(
        Math.min(1, Math.max(0, 0.5 + (dv / 22) * 0.5)) * 255,
      );
      data[offset + 3] = Math.round(fine * 255);
    }
  }
  const texture = new THREE.DataTexture(
    data,
    size,
    size,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// The glowing tree must be generated at the same quality as the batched prototype it replaces,
// otherwise its branch layout / needle count differs from the tree it hides.
const TREE_QUALITY = 0.42;

export default function FrozenValley({
  snow = false,
  riverGlow = false,
  showAurora = false,
  glowTreeRequest = 0,
  avalancheRequest = 0,
  firstPersonMode = false,
  onExitExplore = () => {},
  onReady = () => {},
  treeCount = 150,
  className,
  style,
}) {
  const mountRef = useRef(null);
  const api = useRef({ controls: null, flakes: null });
  const auroraTransition = useRef({
    progress: 0,
    from: 0,
    to: 0,
    startedAt: 0,
  });
  const glowTreeRequestRef = useRef(glowTreeRequest);
  glowTreeRequestRef.current = glowTreeRequest;
  const firstPersonModeRef = useRef(firstPersonMode);
  firstPersonModeRef.current = firstPersonMode;
  const avalancheRequestRef = useRef(avalancheRequest);
  avalancheRequestRef.current = avalancheRequest;
  const onExitExploreRef = useRef(onExitExplore);
  onExitExploreRef.current = onExitExplore;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    const transition = auroraTransition.current;
    transition.from = transition.progress;
    transition.to = showAurora ? 1 : 0;
    transition.startedAt = performance.now();
  }, [showAurora]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const surfaceNoiseTexture = createTileableNoiseNormalTexture(THREE, 256, 19);
    const pineLibrary = createPineTreeLibrary(THREE, surfaceNoiseTexture);
    const { SP, build } = pineLibrary;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const smooth = (a, b, x) => {
      const t = clamp((x - a) / (b - a), 0, 1);
      return t * t * (3 - 2 * t);
    };
    const hash = (x, y) => {
      const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return h - Math.floor(h);
    };
    const vn = (x, y) => {
      const xi = Math.floor(x),
        yi = Math.floor(y),
        xf = x - xi,
        yf = y - yi;
      const u = xf * xf * (3 - 2 * xf),
        v = yf * yf * (3 - 2 * yf);
      return lerp(
        lerp(hash(xi, yi), hash(xi + 1, yi), u),
        lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u),
        v,
      );
    };
    const fbm = (x, y, octaves = 5) => {
      let amplitude = 0.5,
        sum = 0,
        frequency = 1;
      for (let i = 0; i < octaves; i++) {
        sum += amplitude * vn(x * frequency, y * frequency);
        frequency *= 2;
        amplitude *= 0.5;
      }
      return sum;
    };
    const ridged = (x, y, octaves = 5) => {
      let amplitude = 0.5,
        sum = 0,
        frequency = 1;
      for (let i = 0; i < octaves; i++) {
        sum +=
          amplitude * (1 - Math.abs(2 * vn(x * frequency, y * frequency) - 1));
        frequency *= 2;
        amplitude *= 0.5;
      }
      return sum;
    };
    const meander = riverCenterAt;
    const lakeW = riverHalfWidthAt;
    const height = createAlpineHeight();

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    const bloomEnabled =
      new URLSearchParams(window.location.search).get("quality") !== "low" &&
      renderer.capabilities.isWebGL2;
    // Adaptive resolution: start sharp (scale 1), drop only if the GPU can't keep up.
    const maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    let renderScale = 1;
    renderer.setPixelRatio(maxPixelRatio * renderScale);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    if ("outputColorSpace" in renderer)
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.cssText =
      "display:block;width:100%;height:100%;touch-action:none";
    renderer.domElement.className = "valley-renderer";
    mount.appendChild(renderer.domElement);

    const lightScale = parseInt(THREE.REVISION, 10) >= 155 ? Math.PI : 1;
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x24415a, 70, 430);
    const camera = new THREE.PerspectiveCamera(56, 1, 0.5, 1200);
    camera.position.set(-3, 22, 92);
    const skyMaterial = createWinterSkyMaterial(THREE);
    skyMaterial.uniforms.uLinearOutput.value = bloomEnabled ? 1 : 0;
    const skyGeometry = new THREE.BufferGeometry();
    skyGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    );
    skyGeometry.setAttribute(
      "p",
      new THREE.Float32BufferAttribute([-1, -1, 3, -1, -1, 3], 2),
    );
    const skyMesh = new THREE.Mesh(skyGeometry, skyMaterial);
    skyMesh.frustumCulled = false;
    skyMesh.renderOrder = 1000;
    scene.add(skyMesh);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(6, 15, -14);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enableRotate = false;
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.autoRotate = false;
    controls.minPolarAngle = 0.18;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minDistance = 12;
    controls.maxDistance = 145;
    controls.autoRotateSpeed = 0.6;
    controls.update();
    camera.rotation.order = "YXZ";
    const cinematicCamera = {
      position: camera.position.clone(),
      quaternion: camera.quaternion.clone(),
      target: controls.target.clone(),
    };
    const movementKeys = new Set();
    const firstPerson = {
      active: false,
      yaw: 0,
      pitch: -0.04,
      locked: false,
      touchPoint: null,
      walkTime: 0,
      jumpHeight: 0,
      jumpVelocity: 0,
    };
    const enterPointerLock = () => {
      if (
        firstPersonModeRef.current &&
        document.pointerLockElement !== renderer.domElement
      ) {
        const request = renderer.domElement.requestPointerLock?.();
        request?.catch?.(() => {});
      }
    };
    let river = null;
    let riverClickStart = null;
    const onCanvasPointerDown = (event) => {
      if (!firstPersonModeRef.current) {
        if (event.button === 0) {
          riverClickStart = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            t: performance.now(),
          };
        }
        return;
      }
      if (
        event.pointerType !== "touch" &&
        document.pointerLockElement === renderer.domElement
      )
        return;
      firstPerson.touchPoint = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
      };
      renderer.domElement.setPointerCapture(event.pointerId);
    };
    const onCanvasPointerMove = (event) => {
      if (
        !firstPersonModeRef.current ||
        !firstPerson.touchPoint ||
        firstPerson.touchPoint.id !== event.pointerId
      )
        return;
      const dx = event.clientX - firstPerson.touchPoint.x;
      const dy = event.clientY - firstPerson.touchPoint.y;
      firstPerson.touchPoint.x = event.clientX;
      firstPerson.touchPoint.y = event.clientY;
      firstPerson.yaw -= dx * 0.004;
      firstPerson.pitch = clamp(firstPerson.pitch - dy * 0.003, -1.25, 1.25);
    };
    const onCanvasPointerUp = (event) => {
      if (firstPerson.touchPoint?.id === event.pointerId)
        firstPerson.touchPoint = null;
      if (
        river &&
        !firstPersonModeRef.current &&
        riverClickStart &&
        riverClickStart.id === event.pointerId &&
        Math.hypot(
          event.clientX - riverClickStart.x,
          event.clientY - riverClickStart.y,
        ) < 8 &&
        performance.now() - riverClickStart.t < 500
      ) {
        river.handleClick(event.clientX, event.clientY, camera);
      }
      if (riverClickStart?.id === event.pointerId) riverClickStart = null;
    };
    const onMouseMove = (event) => {
      if (
        !firstPersonModeRef.current ||
        document.pointerLockElement !== renderer.domElement
      )
        return;
      firstPerson.yaw -= event.movementX * 0.0022;
      firstPerson.pitch = clamp(
        firstPerson.pitch - event.movementY * 0.0022,
        -1.25,
        1.25,
      );
    };
    const onKeyDown = (event) => {
      if (!firstPersonModeRef.current) return;
      if (event.code === "Escape") {
        onExitExploreRef.current();
        return;
      }
      if (
        [
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "ArrowUp",
          "ArrowLeft",
          "ArrowDown",
          "ArrowRight",
          "ShiftLeft",
          "ShiftRight",
          "Space",
        ].includes(event.code)
      ) {
        event.preventDefault();
        if (
          event.code === "Space" &&
          !movementKeys.has("Space") &&
          firstPerson.jumpHeight === 0
        )
          firstPerson.jumpVelocity = 5.2;
        movementKeys.add(event.code);
      }
    };
    const onKeyUp = (event) => movementKeys.delete(event.code);
    const onBlur = () => movementKeys.clear();
    const onVirtualMove = (event) => {
      const { code, pressed } = event.detail || {};
      if (!code) return;
      if (pressed) movementKeys.add(code);
      else movementKeys.delete(code);
    };
    const onPointerLockChange = () => {
      const wasLocked = firstPerson.locked;
      firstPerson.locked = document.pointerLockElement === renderer.domElement;
      if (wasLocked && !firstPerson.locked && firstPersonModeRef.current)
        onExitExploreRef.current();
    };
    renderer.domElement.addEventListener("click", enterPointerLock);
    renderer.domElement.addEventListener("pointerdown", onCanvasPointerDown);
    renderer.domElement.addEventListener("pointermove", onCanvasPointerMove);
    renderer.domElement.addEventListener("pointerup", onCanvasPointerUp);
    renderer.domElement.addEventListener("pointercancel", onCanvasPointerUp);
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    document.addEventListener("pointerlockchange", onPointerLockChange);
    window.addEventListener("blur", onBlur);
    window.addEventListener("valley-move", onVirtualMove);
    scene.add(new THREE.HemisphereLight(0x7aa0d6, 0x0b1322, 0.33 * lightScale));
    const moonlight = new THREE.DirectionalLight(0xcbe0ff, 0.36 * lightScale);
    moonlight.position.set(-35, 28, -125);
    moonlight.castShadow = true;
    moonlight.shadow.mapSize.set(2048, 2048);
    Object.assign(moonlight.shadow.camera, {
      left: -92,
      right: 92,
      top: 92,
      bottom: -92,
      near: 1,
      far: 420,
    });
    moonlight.shadow.bias = -0.0005;
    moonlight.shadow.normalBias = 0.04;
    scene.add(moonlight);
    const alpineFill = new THREE.DirectionalLight(0x4b74aa, 0.16 * lightScale);
    alpineFill.position.set(70, 26, -35);
    scene.add(alpineFill);
    const auroraLight = new THREE.HemisphereLight(0x3dffa0, 0x1b2a6b, 0);
    scene.add(auroraLight);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environmentScene = new THREE.Scene();
    const environmentMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uMoon: { value: moonlight.position.clone().normalize() },
      },
      vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vD; uniform vec3 uMoon; void main(){ float h = clamp(vD.y, 0.0, 1.0); vec3 c = mix(vec3(.04,.09,.16), vec3(.004,.01,.04), smoothstep(0.0,.6,h)); c += vec3(.9,.95,1.) * pow(max(dot(vD,uMoon),1e-4), 400.0) * 14.0; gl_FragColor = vec4(c, 1.0); }`,
    });
    const environmentSphere = new THREE.Mesh(
      new THREE.SphereGeometry(50, 32, 16),
      environmentMaterial,
    );
    environmentScene.add(environmentSphere);
    const environmentTarget = pmrem.fromScene(environmentScene, 0.04);
    scene.environment = environmentTarget.texture;
    scene.environmentIntensity = 0.42;
    pmrem.dispose();
    environmentSphere.geometry.dispose();
    environmentMaterial.dispose();

    const waterWidth = 120,
      waterDepth = 650,
      waterCenterZ = -227.5;
    river = createFrozenRiver(THREE, scene, renderer, {
      riverCenterAt: meander,
      riverHalfWidthAt: lakeW,
      fog: scene.fog,
      bloomEnabled,
      waterWidth,
      waterDepth,
      waterCenterZ,
    });
    river.setAwake(riverGlow);

    const terrainWidth = 700,
      terrainDepth = 650,
      terrainSegmentsX = 300,
      terrainSegmentsZ = 280;
    const terrainGeometry = new THREE.PlaneGeometry(
      terrainWidth,
      terrainDepth,
      terrainSegmentsX,
      terrainSegmentsZ,
    );
    terrainGeometry.rotateX(-Math.PI / 2);
    terrainGeometry.translate(12.5, 0, -227.5);
    const positions = terrainGeometry.attributes.position;
    for (let i = 0; i < positions.count; i++)
      positions.setY(i, height(positions.getX(i), positions.getZ(i)));
    const terrainHeights = new Float32Array(positions.count);
    for (let i = 0; i < positions.count; i++)
      terrainHeights[i] = positions.getY(i);
    const terrainX0 = 12.5 - terrainWidth / 2;
    const terrainZ0 = -227.5 - terrainDepth / 2;
    const terrainStepX = terrainWidth / terrainSegmentsX;
    const terrainStepZ = terrainDepth / terrainSegmentsZ;
    const groundAt = (x, z) => {
      const gridX = clamp(
        (x - terrainX0) / terrainStepX,
        0,
        terrainSegmentsX - 0.000001,
      );
      const gridZ = clamp(
        (z - terrainZ0) / terrainStepZ,
        0,
        terrainSegmentsZ - 0.000001,
      );
      const column = Math.floor(gridX);
      const row = Math.floor(gridZ);
      const tx = gridX - column;
      const tz = gridZ - row;
      const rowWidth = terrainSegmentsX + 1;
      const a = terrainHeights[row * rowWidth + column];
      const b = terrainHeights[(row + 1) * rowWidth + column];
      const c = terrainHeights[(row + 1) * rowWidth + column + 1];
      const d = terrainHeights[row * rowWidth + column + 1];
      if (tx + tz <= 1) return a + (b - a) * tz + (d - a) * tx;
      return b * (1 - tx) + d * (1 - tz) + c * (tx + tz - 1);
    };
    const ground = (x, z) => Math.max(0, groundAt(x, z));
    terrainGeometry.computeVertexNormals();
    const terrainNormals = terrainGeometry.attributes.normal;
    const terrainColors = new Float32Array(positions.count * 3);
    const snowShadow = new THREE.Color(0x526b8c);
    const snowLight = new THREE.Color(0xd5e3f2);
    const exposedRock = new THREE.Color(0x2d3746);
    const graniteDark = new THREE.Color(0x1f2734);
    const riverIce = new THREE.Color(0x7999bc);
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i),
        z = positions.getZ(i),
        y = positions.getY(i);
      const normalY = terrainNormals.getY(i);
      const slopeExposure = 1 - smooth(0.46, 0.84, normalY);
      const altitudeExposure = smooth(4.5, 22, y);
      const grain = fbm(x * 0.18 + 31, z * 0.18 - 17);
      const strataBand =
        0.5 + 0.5 * Math.sin(y * 0.92 + x * 0.14 + z * 0.11 + grain * 2.4);
      const snowLightness = clamp(
        0.74 + (grain - 0.45) * 0.16 + normalY * 0.16,
        0.64,
        0.98,
      );
      const snowColor = snowShadow.clone().lerp(snowLight, snowLightness);
      const rockMix = clamp(
        slopeExposure * (0.58 + altitudeExposure * 0.36) +
          (1 - strataBand) * slopeExposure * 0.18 +
          Math.max(0, 0.44 - grain) * 0.14,
        0,
        0.92,
      );
      const rockTone = exposedRock.clone().lerp(graniteDark, strataBand * 0.6);
      const color = snowColor.lerp(rockTone, rockMix);
      const signedBankDistance = Math.abs(x - meander(z)) - lakeW(z);
      const icyBank =
        Math.exp(-Math.pow((signedBankDistance - 1.2) / 2.3, 2)) *
        (1 - smooth(0.2, 4.2, y));
      color.lerp(riverIce, icyBank * 0.42);
      const bankSnow =
        Math.exp(-Math.pow((signedBankDistance - 3.2) / 2.4, 2)) *
        (1 - smooth(0.3, 5, y));
      color.lerp(snowLight, bankSnow * 0.28);
      color.multiplyScalar(0.93 + grain * 0.14);
      const gridX = i % (terrainSegmentsX + 1);
      const gridZ = Math.floor(i / (terrainSegmentsX + 1));
      const aoRadius = 6;
      if (
        gridX >= aoRadius &&
        gridX <= terrainSegmentsX - aoRadius &&
        gridZ >= aoRadius &&
        gridZ <= terrainSegmentsZ - aoRadius
      ) {
        const rowWidth = terrainSegmentsX + 1;
        const averageNeighborHeight =
          (terrainHeights[i - aoRadius] +
            terrainHeights[i + aoRadius] +
            terrainHeights[i - aoRadius * rowWidth] +
            terrainHeights[i + aoRadius * rowWidth]) /
          4;
        const cavity = clamp((averageNeighborHeight - y) * 0.09, -0.35, 0.5);
        color.multiplyScalar(1 - cavity * 0.6);
      }
      color.toArray(terrainColors, i * 3);
    }
    terrainGeometry.setAttribute(
      "color",
      new THREE.BufferAttribute(terrainColors, 3),
    );
    const terrainTextureCanvas = document.createElement("canvas");
    terrainTextureCanvas.width = terrainTextureCanvas.height = 256;
    const terrainTextureContext = terrainTextureCanvas.getContext("2d");
    const terrainTextureImage = terrainTextureContext.createImageData(256, 256);
    for (let i = 0; i < terrainTextureImage.data.length; i += 4) {
      const value = 228 + Math.floor(Math.random() * 27);
      terrainTextureImage.data[i] = value;
      terrainTextureImage.data[i + 1] = value;
      terrainTextureImage.data[i + 2] = Math.min(255, value + 4);
      terrainTextureImage.data[i + 3] = 255;
    }
    terrainTextureContext.putImageData(terrainTextureImage, 0, 0);
    const terrainTexture = new THREE.CanvasTexture(terrainTextureCanvas);
    terrainTexture.wrapS = terrainTexture.wrapT = THREE.RepeatWrapping;
    terrainTexture.repeat.set(36, 36);
    terrainTexture.anisotropy = 4;
    if ("colorSpace" in terrainTexture)
      terrainTexture.colorSpace = THREE.SRGBColorSpace;
    const terrainMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: terrainTexture,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });
    terrainMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uMoonDir = {
        value: moonlight.position.clone().normalize(),
      };
      shader.uniforms.uSurfaceNoise = {
        value: surfaceNoiseTexture,
      };
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNormal;`,
        )
        .replace(
          "#include <worldpos_vertex>",
          `#include <worldpos_vertex>
          vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNormal;
          uniform vec3 uMoonDir;
          uniform sampler2D uSurfaceNoise;
          float tHash3(vec3 p) {
            p = fract(p * 0.3183099 + 0.1);
            p *= 17.0;
            return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
          }
          vec4 tTriSample(vec3 wp, vec3 wN, float scale) {
            vec3 w = abs(wN);
            w = w * w;
            w /= max(w.x + w.y + w.z, 1e-4);
            vec4 xz = texture2D(uSurfaceNoise, wp.xz * scale);
            vec4 xy = texture2D(uSurfaceNoise, wp.xy * scale);
            vec4 yz = texture2D(uSurfaceNoise, wp.yz * scale);
            return xz * w.y + xy * w.z + yz * w.x;
          }`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          vec3 tN = normalize(vTerrainWorldNormal);
          float tSlope = 1.0 - tN.y;
          vec4 tGrainTap = tTriSample(vTerrainWorldPos, tN, 0.042);
          float tRockGrain = mix(tGrainTap.r, tGrainTap.a, 0.3);
          float tStrata = sin(vTerrainWorldPos.y * 1.45 + vTerrainWorldPos.x * 0.18 + vTerrainWorldPos.z * 0.12 + tRockGrain * 3.8);
          float tCrevice = 1.0 - abs(2.0 * texture2D(uSurfaceNoise, vTerrainWorldPos.xz * 0.06 + vec2(vTerrainWorldPos.y * 0.02)).a - 1.0);
          float tAlt = smoothstep(3.0, 18.0, vTerrainWorldPos.y);
          float tRockMask = smoothstep(0.24, 0.58, tSlope + tAlt * 0.16 + (0.45 - tRockGrain) * 0.25);
          // Snow settles selectively on upward strata ledges even on steep faces
          float tLedgeSnow = smoothstep(0.15, 0.72, tStrata) * smoothstep(0.2, 0.75, tN.y) * smoothstep(0.15, 0.55, tRockGrain);
          tRockMask = clamp(tRockMask - tLedgeSnow * 0.45, 0.0, 0.96);
          vec3 tGranite = mix(vec3(0.11, 0.14, 0.20), vec3(0.25, 0.29, 0.37), tRockGrain * 0.7 + 0.3 * smoothstep(-0.6, 0.6, tStrata));
          tGranite *= 0.72 + 0.38 * smoothstep(0.15, 0.85, tCrevice);
          // Wind-sculpted sastrugi ripples on open snowfields
          float tSastrugi = texture2D(uSurfaceNoise, vec2(vTerrainWorldPos.x * 0.025 + vTerrainWorldPos.z * 0.008, vTerrainWorldPos.z * 0.045)).r;
          vec3 tSnowTint = mix(vec3(0.76, 0.84, 0.94), vec3(0.95, 0.98, 1.0), smoothstep(0.25, 0.8, tSastrugi));
          diffuseColor.rgb = mix(diffuseColor.rgb * tSnowTint, tGranite, tRockMask * 0.85);
          // Subtle moonlit crystalline snow sparkle on flat/gentle snow (pinpoint crystal glints)
          vec3 tCell = floor(vTerrainWorldPos * 24.0);
          float tSparkSeed = tHash3(tCell);
          vec3 tViewW = normalize(cameraPosition - vTerrainWorldPos);
          vec3 tFacet = normalize(vec3(
            tHash3(tCell + 1.7) - 0.5,
            tHash3(tCell + 5.1) * 0.6 + 0.4,
            tHash3(tCell + 9.3) - 0.5
          ));
          float tGlint = pow(max(dot(tFacet, normalize(uMoonDir + tViewW)), 1e-4), 500.0);
          float tSpark = step(0.9, tSparkSeed) * tGlint * (1.0 - tRockMask) * smoothstep(0.55, 0.95, tN.y);
          diffuseColor.rgb += vec3(2.2, 2.6, 3.2) * tSpark;`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          float tFres = pow(max(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 1e-4), 3.0);
          totalEmissiveRadiance += vec3(0.04, 0.09, 0.17) * tFres * (1.0 - tRockMask);`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          float tSlopeRough = smoothstep(0.22, 0.56, 1.0 - normalize(vTerrainWorldNormal).y);
          roughnessFactor = mix(0.84, 0.72, tSlopeRough);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          vec3 tNw = normalize(vTerrainWorldNormal);
          float tRockAmt = smoothstep(0.18, 0.55, 1.0 - tNw.y);
          float tScale = mix(0.032, 0.095, tRockAmt);
          vec3 tWeights = abs(tNw);
          tWeights *= tWeights;
          tWeights /= max(tWeights.x + tWeights.y + tWeights.z, 1e-4);
          vec2 gXZ = texture2D(uSurfaceNoise, vTerrainWorldPos.xz * tScale).gb * 2.0 - 1.0;
          vec2 gXY = texture2D(uSurfaceNoise, vTerrainWorldPos.xy * tScale).gb * 2.0 - 1.0;
          vec2 gYZ = texture2D(uSurfaceNoise, vTerrainWorldPos.yz * tScale).gb * 2.0 - 1.0;
          vec3 tGrad = vec3(gXZ.x, 0.0, gXZ.y) * tWeights.y
                     + vec3(gXY.x, gXY.y, 0.0) * tWeights.z
                     + vec3(0.0, gYZ.x, gYZ.y) * tWeights.x;
          float tBumpStrength = mix(0.18, 0.65, tRockAmt);
          vec3 tViewGrad = (viewMatrix * vec4(tGrad, 0.0)).xyz;
          vec3 tBumped = normal - tViewGrad * tBumpStrength;
          if (dot(tBumped, tBumped) > 1e-6) normal = normalize(tBumped);`,
        );
      river.bindTerrainRiverShader(shader);
    };
    const terrain = new THREE.Mesh(terrainGeometry, terrainMaterial);
    terrain.receiveShadow = true;
    terrain.castShadow = true;
    scene.add(terrain);

    const avalanchePath = createAlpineSlopePath(height);
    const avalanche = createAvalanche(THREE, scene, groundAt, avalanchePath, {
      moonDirection: moonlight.position,
      linearOutput: bloomEnabled,
    });

    const bankRockGeometry = new THREE.IcosahedronGeometry(1, 1);
    const rockPosAttr = bankRockGeometry.attributes.position;
    for (let i = 0; i < rockPosAttr.count; i++) {
      const rx = rockPosAttr.getX(i),
        ry = rockPosAttr.getY(i),
        rz = rockPosAttr.getZ(i);
      const jitter =
        0.78 +
        0.34 * Math.abs(Math.sin(rx * 5.3 + ry * 3.7 + rz * 7.1)) +
        0.14 * Math.cos(ry * 9.1 - rx * 4.3);
      rockPosAttr.setXYZ(i, rx * jitter, ry * jitter * 0.78, rz * jitter);
    }
    bankRockGeometry.computeVertexNormals();
    const bankSnowGeometry = new THREE.SphereGeometry(1, 8, 5);
    const bankRockMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
    });
    const bankSnowMaterial = new THREE.MeshStandardMaterial({
      color: 0xc9daec,
      roughness: 0.9,
    });
    river.attachBankGlow(bankRockMaterial);
    river.attachBankGlow(bankSnowMaterial);
    const bankRockMatrices = [],
      bankRockColors = [],
      bankSnowMatrices = [];
    const bankMatrix = new THREE.Matrix4(),
      bankPosition = new THREE.Vector3();
    const bankRotation = new THREE.Quaternion(),
      bankScale = new THREE.Vector3();
    for (let z = -68; z <= 46; z += 1.9 + Math.random() * 3.2) {
      for (const side of [-1, 1]) {
        if (Math.random() < 0.35) continue;
        const rockZ = z + (Math.random() - 0.5) * 3.2;
        const edgeX = meander(rockZ) + side * lakeW(rockZ);
        const rockX = edgeX + side * (0.4 + Math.random() * 5.4);
        const rockY = height(rockX, rockZ);
        const width = 0.28 + Math.random() * 0.72;
        const heightScale = 0.16 + Math.random() * 0.36;
        bankPosition.set(rockX, rockY + heightScale * 0.1, rockZ);
        bankRotation.setFromEuler(
          new THREE.Euler(
            (Math.random() - 0.5) * 0.55,
            Math.random() * Math.PI,
            (Math.random() - 0.5) * 0.55,
          ),
        );
        bankScale.set(width, heightScale, width * (0.65 + Math.random() * 0.75));
        bankMatrix.compose(bankPosition, bankRotation, bankScale);
        bankRockMatrices.push(bankMatrix.clone());
        const rockColor = new THREE.Color(0x46556b).lerp(
          new THREE.Color(0x889cb2),
          Math.random() * 0.65,
        );
        bankRockColors.push(rockColor);
        if (Math.random() < 0.62) {
          const capPosition = bankPosition
            .clone()
            .add(new THREE.Vector3(0, heightScale * 0.58, 0));
          bankScale.set(
            width * (0.48 + Math.random() * 0.3),
            heightScale * (0.2 + Math.random() * 0.2),
            width * (0.42 + Math.random() * 0.25),
          );
          bankMatrix.compose(capPosition, bankRotation, bankScale);
          bankSnowMatrices.push(bankMatrix.clone());
        }
      }
    }
    // Larger alpine talus boulders scattered along the base of the right mountain scree apron
    for (let i = 0; i < 42; i++) {
      const rockZ = -58 + Math.random() * 105;
      const edgeX = meander(rockZ) + lakeW(rockZ);
      const rockX = edgeX + 3.5 + Math.random() * 8.5;
      const rockY = height(rockX, rockZ);
      const rockSlope =
        Math.hypot(
          height(rockX + 0.8, rockZ) - height(rockX - 0.8, rockZ),
          height(rockX, rockZ + 0.8) - height(rockX, rockZ - 0.8),
        ) / 1.6;
      if (rockSlope > 0.58) continue;
      const width = 0.6 + Math.random() * 1.05;
      const heightScale = 0.38 + Math.random() * 0.62;
      bankPosition.set(rockX, rockY - heightScale * 0.14, rockZ);
      bankRotation.setFromEuler(
        new THREE.Euler(
          (Math.random() - 0.5) * 0.5,
          Math.random() * Math.PI * 2,
          (Math.random() - 0.5) * 0.5,
        ),
      );
      bankScale.set(width, heightScale, width * (0.7 + Math.random() * 0.6));
      bankMatrix.compose(bankPosition, bankRotation, bankScale);
      bankRockMatrices.push(bankMatrix.clone());
      bankRockColors.push(
        new THREE.Color(0x2f3b4c).lerp(
          new THREE.Color(0x5b6c82),
          Math.random() * 0.7,
        ),
      );
      if (Math.random() < 0.7) {
        const capPosition = bankPosition
          .clone()
          .add(new THREE.Vector3(0, heightScale * 0.56, 0));
        bankScale.set(width * 0.62, heightScale * 0.24, width * 0.54);
        bankMatrix.compose(capPosition, bankRotation, bankScale);
        bankSnowMatrices.push(bankMatrix.clone());
      }
    }
    const bankRocks = new THREE.InstancedMesh(
      bankRockGeometry,
      bankRockMaterial,
      bankRockMatrices.length,
    );
    bankRockMatrices.forEach((matrix, index) => {
      bankRocks.setMatrixAt(index, matrix);
      bankRocks.setColorAt(index, bankRockColors[index]);
    });
    bankRocks.castShadow = true;
    bankRocks.receiveShadow = true;
    scene.add(bankRocks);
    const bankSnow = new THREE.InstancedMesh(
      bankSnowGeometry,
      bankSnowMaterial,
      bankSnowMatrices.length,
    );
    bankSnowMatrices.forEach((matrix, index) =>
      bankSnow.setMatrixAt(index, matrix),
    );
    bankSnow.castShadow = true;
    bankSnow.receiveShadow = true;
    scene.add(bankSnow);

    const mistTexture = createTileableNoiseTexture(THREE, 256, 31);
    const mistBaseMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uNoise: { value: mistTexture },
        uTime: { value: 0 },
        uLayer: { value: 0 },
        uLinearOutput: { value: bloomEnabled ? 1 : 0 },
      },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform sampler2D uNoise; uniform float uTime, uLayer, uLinearOutput; varying vec3 vW; void main(){ float rc = sin(vW.z*.06)*5. + sin(vW.z*.13)*2.; float hw = 9. + 11.*smoothstep(-5.,40.,vW.z); float across = 1. - smoothstep(.6, 1.9, abs(vW.x-rc)/hw); vec2 uv = vW.xz*.012 + vec2(uTime*.004*(1.+uLayer), uLayer*.37); float n = texture2D(uNoise, uv).r*.65 + texture2D(uNoise, uv*2.7+.3).r*.35; float a = smoothstep(.42,.72,n)*across*.11; vec3 c = vec3(.42,.55,.70); c = mix(c, pow(max(c,0.), vec3(2.2)), uLinearOutput); gl_FragColor = vec4(c,a); }`,
    });
    const mistMaterials = [];
    const mistMeshes = [];
    [0.5, 1.3, 2.3].forEach((y, layer) => {
      const material = mistBaseMaterial.clone();
      material.uniforms.uNoise.value = mistTexture;
      material.uniforms.uLayer.value = layer;
      const mist = new THREE.Mesh(
        new THREE.PlaneGeometry(waterWidth, waterDepth),
        material,
      );
      mist.rotation.x = -Math.PI / 2;
      mist.position.set(0, y, waterCenterZ);
      mist.renderOrder = 2;
      scene.add(mist);
      mistMaterials.push(material);
      mistMeshes.push(mist);
    });

    const spots = [];
    let tries = 0;
    while (spots.length < treeCount && tries < 35000) {
      tries++;
      const x = -72 + Math.random() * 136,
        z = -84 + Math.random() * 150;
      const cx = x - meander(z),
        width = lakeW(z);
      const left = -cx > width + 2.5,
        right = cx > width + 3.2 && cx < width + 20;
      if (!left && !right) continue;
      // Keep the avalanche couloir & debris fan unobstructed on the right bank
      if (right && z > -22 && z < 18) continue;
      const treeHeight = height(x, z);
      if (treeHeight < 0.3) continue;
      if (right && (Math.random() > 0.24 || treeHeight > 8.5)) continue;
      const localSlope =
        Math.hypot(
          height(x + 1, z) - height(x - 1, z),
          height(x, z + 1) - height(x, z - 1),
        ) / 2;
      if (localSlope > 0.85) continue;
      if (fbm(x * 0.06 + 9, z * 0.06) < 0.38 && Math.random() < 0.7) continue;
      spots.push({
        x,
        z,
        h: treeHeight,
        slope: localSlope,
        s: 0.5 + Math.random() * 0.5,
        r: Math.random() * 6.28,
      });
    }
    let distantTrees = 0;
    let distantTries = 0;
    while (distantTrees < 12 && distantTries < 500) {
      distantTries++;
      const z = -112 - Math.random() * 88;
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = meander(z) + side * (lakeW(z) + 13 + Math.random() * 36);
      const treeHeight = height(x, z);
      if (treeHeight < 0.3) continue;
      const localSlope =
        Math.hypot(
          height(x + 1, z) - height(x - 1, z),
          height(x, z + 1) - height(x, z - 1),
        ) / 2;
      if (localSlope > 0.85) continue;
      spots.push({
        x,
        z,
        h: treeHeight,
        slope: localSlope,
        s: 0.28 + Math.random() * 0.18,
        r: Math.random() * 6.28,
      });
      distantTrees++;
    }
    const species = Object.keys(SP),
      snowLevels = [0.28, 0.62, 0.94],
      variants = new Map();
    const treeBatchRanges = new Map();
    spots.forEach((tree, index) => {
      const speciesKey = species[index % species.length];
      const bankDistance = Math.abs(
        Math.abs(tree.x - meander(tree.z)) - lakeW(tree.z),
      );
      const frostIndex = bankDistance < 12 ? (Math.random() < 0.5 ? 1 : 2) : 0;
      const snowIndex = Math.floor(Math.random() * snowLevels.length);
      const zone = tree.z < -40 ? 0 : tree.z < 15 ? 1 : 2;
      const variantKey = `${speciesKey}:${frostIndex}:${snowIndex}:${zone}`;
      if (!variants.has(variantKey)) variants.set(variantKey, []);
      variants.get(variantKey).push({
        ...tree,
        index,
        speciesKey,
        frostLevel: [0, 0.45, 0.85][frostIndex],
        snowLevel: snowLevels[snowIndex],
        height: SP[speciesKey].maxH * (0.28 + Math.random() * 0.72),
        baseHeight: SP[speciesKey].maxH * 0.65,
      });
    });
    variants.forEach((trees, variantKey) => {
      const [speciesKey, frostValue, snowValue] = variantKey.split(":");
      const preset = SP[speciesKey],
        baseHeight = preset.maxH * 0.65;
      const frostLevel = [0, 0.45, 0.85][Number(frostValue)];
      const prototypeSeed = trees[0].index * 37 + 11;
      trees.forEach((tree) => {
        tree.prototypeSeed = prototypeSeed;
      });
      const prototype = build(
        preset,
        baseHeight,
        prototypeSeed,
        frostLevel,
        snowLevels[Number(snowValue)],
        TREE_QUALITY,
      );
      prototype.updateMatrixWorld(true);
      prototype.children.forEach((part) => {
        if (!part.isMesh) return;
        const sourceCount = part.isInstancedMesh ? part.count : 1;
        const batch = new THREE.InstancedMesh(
          part.geometry,
          part.material,
          trees.length * sourceCount,
        );
        batch.castShadow = true;
        batch.receiveShadow = true;
        const treeMatrix = new THREE.Matrix4(),
          localMatrix = new THREE.Matrix4(),
          instanceMatrix = new THREE.Matrix4();
        const color = new THREE.Color();
        let batchIndex = 0;
        trees.forEach((tree) => {
          const firstInstance = batchIndex;
          const rootAnchor = Math.min(0.14, (tree.slope || 0) * 0.16);
          const position = new THREE.Vector3(tree.x, tree.h - rootAnchor, tree.z);
          const rotation = new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(0, 1, 0),
            tree.r,
          );
          const scale = new THREE.Vector3(
            tree.s,
            (tree.s * tree.height) / baseHeight,
            tree.s,
          );
          treeMatrix.compose(position, rotation, scale);
          localMatrix.multiplyMatrices(treeMatrix, part.matrixWorld);
          if (part.isInstancedMesh) {
            for (
              let sourceIndex = 0;
              sourceIndex < sourceCount;
              sourceIndex++
            ) {
              instanceMatrix.fromArray(
                part.instanceMatrix.array,
                sourceIndex * 16,
              );
              batch.setMatrixAt(
                batchIndex,
                instanceMatrix.clone().premultiply(localMatrix),
              );
              if (part.instanceColor)
                batch.setColorAt(
                  batchIndex,
                  color.fromArray(part.instanceColor.array, sourceIndex * 3),
                );
              else batch.setColorAt(batchIndex, color.setRGB(1, 1, 1));
              batchIndex++;
            }
          } else {
            batch.setMatrixAt(batchIndex, localMatrix);
            batch.setColorAt(batchIndex++, color.setRGB(1, 1, 1));
          }
          if (!treeBatchRanges.has(tree.index))
            treeBatchRanges.set(tree.index, []);
          treeBatchRanges.get(tree.index).push({
            batch,
            start: firstInstance,
            count: batchIndex - firstInstance,
            role: part.userData.pinePart,
          });
        });
        batch.count = batchIndex;
        batch.instanceMatrix.needsUpdate = true;
        if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
        batch.computeBoundingSphere();
        // One pristine copy per batch (was: one copy per tree, plus an unused colour copy).
        batch.userData.baseMatrices = batch.instanceMatrix.array.slice();
        scene.add(batch);
      });
    });
    const treeRecords = [...variants.values()].flat();
    const glowLight = new THREE.PointLight(0xffc45b, 0, 22, 2);
    scene.add(glowLight);
    const goldenTreeMaterial = new THREE.MeshStandardMaterial({
      color: 0xffc13b,
      emissive: 0xff9f12,
      emissiveIntensity: 0,
      roughness: 0.72,
      metalness: 0.03,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    const snowCount = 800,
      snowPositions = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPositions[i * 3] = (Math.random() - 0.5) * 140;
      snowPositions[i * 3 + 1] = Math.random() * 50;
      snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    const snowTextureCanvas = document.createElement("canvas");
    snowTextureCanvas.width = snowTextureCanvas.height = 32;
    const snowTextureContext = snowTextureCanvas.getContext("2d");
    const snowGradient = snowTextureContext.createRadialGradient(16, 16, 0, 16, 16, 16);
    snowGradient.addColorStop(0, "rgba(255,255,255,0.95)");
    snowGradient.addColorStop(0.35, "rgba(255,255,255,0.68)");
    snowGradient.addColorStop(1, "rgba(255,255,255,0)");
    snowTextureContext.fillStyle = snowGradient;
    snowTextureContext.fillRect(0, 0, 32, 32);
    const snowTexture = new THREE.CanvasTexture(snowTextureCanvas);
    if ("colorSpace" in snowTexture)
      snowTexture.colorSpace = THREE.SRGBColorSpace;
    const snowGeometry = new THREE.BufferGeometry();
    snowGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(snowPositions, 3),
    );
    const flakes = new THREE.Points(
      snowGeometry,
      new THREE.PointsMaterial({
        color: 0xffffff,
        map: snowTexture,
        size: 0.34,
        transparent: true,
        opacity: 0.8,
        alphaTest: 0.01,
        depthWrite: false,
      }),
    );
    flakes.visible = snow;
    flakes.frustumCulled = false;
    scene.add(flakes);
    api.current = { controls, flakes, river, skyMaterial, avalanche };

    const composer = bloomEnabled
      ? new EffectComposer(
          renderer,
          new THREE.WebGLRenderTarget(1, 1, {
            type: THREE.HalfFloatType,
            samples: 2,
          }),
        )
      : null;
    const bloomPass = composer
      ? new UnrealBloomPass(new THREE.Vector2(1, 1), 0.35, 0.6, 0.85)
      : null;
    const outputPass = composer ? new OutputPass() : null;
    if (composer) {
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(bloomPass);
      composer.addPass(outputPass);
    }

    const resize = () => {
      const width = mount.clientWidth || 1,
        heightValue = mount.clientHeight || 1;
      renderer.setSize(width, heightValue, false);
      if (composer) {
        composer.setPixelRatio(renderer.getPixelRatio());
        composer.setSize(width, heightValue);
      }
      camera.aspect = width / heightValue;
      camera.updateProjectionMatrix();
      skyMaterial.uniforms.R.value.set(
        renderer.domElement.width,
        renderer.domElement.height,
      );
      river.setSize(width, heightValue);
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(mount);
    resize();
    let frame,
      last = performance.now(),
      lastGlowTreeRequest = glowTreeRequestRef.current,
      lastAvalancheRequest = avalancheRequestRef.current;
    let lastFirstPersonMode = firstPersonModeRef.current;
    let avalancheShadowTick = 0,
      frameMsAvg = 16.7,
      frameCount = 0,
      scaleCooldownUntil = 0,
      goodSince = 0,
      readyFired = false;
    let glowingTree = null,
      glowingTreeModel = null,
      glowingSnowMeshes = [],
      glowStartedAt = 0,
      lastGlowUpdate = 0,
      lastGlowShadowUpdate = 0;
    const frustum = new THREE.Frustum(),
      projectionView = new THREE.Matrix4(),
      treeCenter = new THREE.Vector3();
    let originalHidden = false,
      glowStrengthNow = 0;
    const restoreTreeInstances = (index) => {
      treeBatchRanges.get(index).forEach((range) => {
        const from = range.start * 16,
          to = (range.start + range.count) * 16;
        range.batch.instanceMatrix.array.set(
          range.batch.userData.baseMatrices.subarray(from, to),
          from,
        );
        range.batch.instanceMatrix.needsUpdate = true;
      });
    };
    const hideTreeInstances = (index) => {
      treeBatchRanges.get(index).forEach((range) => {
        const matrices = range.batch.instanceMatrix.array;
        for (let i = 0; i < range.count; i++) {
          const offset = (range.start + i) * 16;
          // Zeroing only the diagonal leaves off-diagonal Y-rotation entries intact,
          // flattening the tree into an XZ plane with a zero normal-basis column (NaN
          // normals that UnrealBloomPass smears across the entire screen).
          matrices[offset] = 1e-3;
          matrices[offset + 1] = 0;
          matrices[offset + 2] = 0;
          matrices[offset + 4] = 0;
          matrices[offset + 5] = 1e-3;
          matrices[offset + 6] = 0;
          matrices[offset + 8] = 0;
          matrices[offset + 9] = 0;
          matrices[offset + 10] = 1e-3;
          matrices[offset + 13] = -10000;
        }
        range.batch.instanceMatrix.needsUpdate = true;
      });
    };
    const resetTreeGlow = () => {
      if (!glowingTree) return;
      restoreTreeInstances(glowingTree.index);
      originalHidden = false;
      glowStrengthNow = 0;
      if (glowingTreeModel) {
        scene.remove(glowingTreeModel);
        // Free what this glow allocated: the trunk geometry is unique per build, and the
        // instanced parts own GPU instance buffers (their geometries are shared - keep those).
        glowingTreeModel.traverse((part) => {
          if (part.isInstancedMesh) part.dispose();
          else if (part.geometry) part.geometry.dispose();
        });
      }
      glowingTreeModel = null;
      glowingSnowMeshes = [];
      glowingTree = null;
      glowLight.intensity = 0;
      goldenTreeMaterial.opacity = 0;
      goldenTreeMaterial.emissiveIntensity = 0;
      goldenTreeMaterial.transparent = true;
      goldenTreeMaterial.depthWrite = false;
      goldenTreeMaterial.needsUpdate = true;
      renderer.shadowMap.needsUpdate = true;
    };
    const lastReflPos = new THREE.Vector3(Infinity, 0, 0);
    const lastReflQuat = new THREE.Quaternion();
    let lastReflAt = -1;
    let lastReflGlow = -1;
    const loop = (now) => {
      frame = requestAnimationFrame(loop);
      const frameMs = Math.min(now - last, 100);
      const delta = Math.min((now - last) / 1000, 0.05);
      last = now;
      frameMsAvg += (frameMs - frameMsAvg) * 0.05;
      if (++frameCount > 30 && now > scaleCooldownUntil) {
        let next = renderScale;
        if (frameMsAvg > 24) {
          next = Math.max(0.6, renderScale - 0.1); // struggling: shed pixels
          goodSince = 0;
        } else if (frameMsAvg < 17.5 && renderScale < 1) {
          goodSince = goodSince || now;
          if (now - goodSince > 4000) {
            next = Math.min(1, renderScale + 0.05); // comfortable for 4 s: win some back
            goodSince = now;
          }
        } else goodSince = 0;
        if (next !== renderScale) {
          renderScale = next;
          renderer.setPixelRatio(maxPixelRatio * renderScale);
          resize();
          scaleCooldownUntil = now + 900;
        }
      }
      if (flakes.visible) {
        // Flakes live in world space and wrap around the camera, so walking through
        // snow makes it stream past instead of travelling with you.
        flakes.position.set(0, 0, 0);
        const positionsAttribute = snowGeometry.attributes.position;
        const values = positionsAttribute.array;
        const box = 140,
          cx = camera.position.x,
          cz = camera.position.z;
        const wrap = (v, c) => c + ((((v - c + box / 2) % box) + box) % box) - box / 2;
        for (let i = 0; i < snowCount; i++) {
          const offset = i * 3;
          let y = values[offset + 1] - delta * (2 + (i % 5) * 0.5);
          if (y < 0) y = 50;
          values[offset + 1] = y;
          // 0.6 u/s == the old 0.01 u/frame at 60 fps, but now frame-rate independent
          values[offset] = wrap(values[offset] + Math.sin(now * 0.0006 + i) * 0.6 * delta, cx);
          values[offset + 2] = wrap(values[offset + 2], cz);
        }
        positionsAttribute.needsUpdate = true;
      }
      skyMaterial.uniforms.T.value = 20 + now * 0.001;
      mistMaterials.forEach((material) => {
        material.uniforms.uTime.value = now * 0.001;
      });
      const auroraTransitionValue = clamp(
        (now - auroraTransition.current.startedAt) / 2500,
        0,
        1,
      );
      const easedAuroraTransition =
        auroraTransitionValue *
        auroraTransitionValue *
        (3 - 2 * auroraTransitionValue);
      const transition = auroraTransition.current;
      transition.progress =
        transition.from +
        (transition.to - transition.from) * easedAuroraTransition;
      skyMaterial.uniforms.uAurora.value = transition.progress;
      auroraLight.intensity = 0.45 * lightScale * transition.progress;
      river.update(delta, now * 0.001);
      const wantsFirstPerson = firstPersonModeRef.current;
      if (wantsFirstPerson !== lastFirstPersonMode) {
        lastFirstPersonMode = wantsFirstPerson;
        movementKeys.clear();
        if (wantsFirstPerson) {
          cinematicCamera.position.copy(camera.position);
          cinematicCamera.quaternion.copy(camera.quaternion);
          cinematicCamera.target.copy(controls.target);
          firstPerson.yaw = -0.24;
          firstPerson.pitch = -0.035;
          firstPerson.jumpHeight = 0;
          firstPerson.jumpVelocity = 0;
          camera.position.set(-27, ground(-27, 38) + 1.68, 38);
          camera.near = 0.12; // 0.5 clips nearby branches/rocks at head height
          camera.updateProjectionMatrix();
          controls.enabled = false;
          firstPerson.active = true;
        } else {
          firstPerson.active = false;
          camera.near = 0.5;
          camera.updateProjectionMatrix();
          controls.enabled = true;
          camera.position.copy(cinematicCamera.position);
          camera.quaternion.copy(cinematicCamera.quaternion);
          controls.target.copy(cinematicCamera.target);
          controls.update();
          skyMaterial.uniforms.L.value.set(0, 0.2);
          firstPerson.touchPoint = null;
          if (document.pointerLockElement === renderer.domElement)
            document.exitPointerLock?.();
        }
      }
      if (firstPerson.active) {
        const forwardInput =
          Number(movementKeys.has("KeyW") || movementKeys.has("ArrowUp")) -
          Number(movementKeys.has("KeyS") || movementKeys.has("ArrowDown"));
        const sideInput =
          Number(movementKeys.has("KeyD") || movementKeys.has("ArrowRight")) -
          Number(movementKeys.has("KeyA") || movementKeys.has("ArrowLeft"));
        const inputLength = Math.hypot(forwardInput, sideInput);
        if (inputLength > 0) {
          const speed =
            movementKeys.has("ShiftLeft") || movementKeys.has("ShiftRight")
              ? 8.5
              : 4.8;
          const forwardX = -Math.sin(firstPerson.yaw),
            forwardZ = -Math.cos(firstPerson.yaw);
          const rightX = Math.cos(firstPerson.yaw),
            rightZ = -Math.sin(firstPerson.yaw);
          const moveX =
            ((forwardX * forwardInput + rightX * sideInput) / inputLength) *
            speed *
            delta;
          const moveZ =
            ((forwardZ * forwardInput + rightZ * sideInput) / inputLength) *
            speed *
            delta;
          const tryMove = (dx, dz) => {
            const nextX = clamp(camera.position.x + dx, -68, 68);
            const nextZ = clamp(camera.position.z + dz, -68, 68);
            const distance = Math.hypot(
              nextX - camera.position.x,
              nextZ - camera.position.z,
            );
            if (distance < 1e-6) return false;
            const nextGround = ground(nextX, nextZ);
            if (
              (nextGround - ground(camera.position.x, camera.position.z)) /
                distance >
              0.9
            )
              return false;
            const blockedByTree = treeRecords.some((tree) => {
              const dx = nextX - tree.x,
                dz = nextZ - tree.z;
              return (
                dx * dx + dz * dz < Math.pow(0.52 + tree.s * 0.35, 2) &&
                Math.abs(nextGround - tree.h) < tree.height * tree.s
              );
            });
            if (blockedByTree) return false;
            camera.position.x = nextX;
            camera.position.z = nextZ;
            return true;
          };
          const moved =
            tryMove(moveX, moveZ) ||
            tryMove(moveX, 0) ||
            tryMove(0, moveZ);
          if (moved) firstPerson.walkTime += delta * speed * 1.8;
        }
        firstPerson.jumpHeight += firstPerson.jumpVelocity * delta;
        firstPerson.jumpVelocity -= 12 * delta;
        if (firstPerson.jumpHeight <= 0) {
          firstPerson.jumpHeight = 0;
          firstPerson.jumpVelocity = 0;
        }
        const bob =
          inputLength > 0 ? Math.sin(firstPerson.walkTime) * 0.045 : 0;
        const sway =
          inputLength > 0 ? Math.sin(firstPerson.walkTime * 0.5) * 0.018 : 0;
        camera.position.y =
          ground(camera.position.x, camera.position.z) +
          1.68 +
          bob +
          firstPerson.jumpHeight;
        camera.rotation.order = "YXZ";
        camera.rotation.set(firstPerson.pitch, firstPerson.yaw, sway);
        skyMaterial.uniforms.L.value.set(firstPerson.yaw, firstPerson.pitch);
      } else {
        controls.update();
      }
      if (glowTreeRequestRef.current !== lastGlowTreeRequest) {
        lastGlowTreeRequest = glowTreeRequestRef.current;
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(
          projectionView.multiplyMatrices(
            camera.projectionMatrix,
            camera.matrixWorldInverse,
          ),
        );
        const visibleTrees = treeRecords.filter((tree) => {
          treeCenter.set(tree.x, tree.h + tree.height * tree.s * 0.5, tree.z);
          return frustum.containsPoint(treeCenter);
        });
        if (visibleTrees.length) {
          resetTreeGlow();
          const foregroundTrees = visibleTrees.filter((tree) => {
            treeCenter.set(tree.x, tree.h + tree.height * tree.s * 0.5, tree.z);
            return treeCenter.distanceToSquared(camera.position) < 80 * 80;
          });
          const candidates = foregroundTrees.length
            ? foregroundTrees
            : visibleTrees;
          glowingTree =
            candidates[Math.floor(Math.random() * candidates.length)];
          const goldenTree = build(
            SP[glowingTree.speciesKey],
            glowingTree.baseHeight,
            glowingTree.prototypeSeed,
            glowingTree.frostLevel,
            glowingTree.snowLevel,
            TREE_QUALITY,
          );
          const glowAnchor = Math.min(0.14, (glowingTree.slope || 0) * 0.16);
          goldenTree.position.set(
            glowingTree.x,
            glowingTree.h - glowAnchor,
            glowingTree.z,
          );
          goldenTree.rotation.y = glowingTree.r;
          goldenTree.scale.set(
            glowingTree.s * 1.012,
            ((glowingTree.s * glowingTree.height) / glowingTree.baseHeight) *
              1.012,
            glowingTree.s * 1.012,
          );
          goldenTree.traverse((part) => {
            if (!part.isMesh) return;
            part.material = goldenTreeMaterial;
            if (part.isInstancedMesh) {
              part.instanceColor = null;
              if (part.userData.pinePart === "snow") {
                glowingSnowMeshes.push({
                  part,
                  baseMatrices: part.instanceMatrix.array.slice(),
                });
              }
            }
          });
          glowingTreeModel = goldenTree;
          scene.add(glowingTreeModel);
          originalHidden = false; // hidden later, once the golden copy is fully opaque
          glowStartedAt = now;
          lastGlowUpdate = 0;
          lastGlowShadowUpdate = 0;
          glowLight.position.set(
            glowingTree.x,
            glowingTree.h + glowingTree.height * glowingTree.s * 0.68,
            glowingTree.z,
          );
          glowLight.intensity = 0;
        }
      }
      if (glowingTree) {
        const glowInMs = 3500,
          dissolveMs = 12000,
          holdMs = 180000,
          restoreMs = 10000;
        const restoreAt = glowInMs + dissolveMs + holdMs;
        const elapsed = now - glowStartedAt;
        const ease = (value) => {
          const t = clamp(value, 0, 1);
          return t * t * (3 - 2 * t);
        };
        if (elapsed >= restoreAt + restoreMs) {
          resetTreeGlow();
        } else if (
          now - lastGlowUpdate >= 50 &&
          (elapsed < glowInMs + dissolveMs || elapsed >= restoreAt)
        ) {
          const melt =
            elapsed < glowInMs
              ? 0
              : elapsed < glowInMs + dissolveMs
                ? ease((elapsed - glowInMs) / dissolveMs)
                : 1 - ease((elapsed - restoreAt) / restoreMs);
          const glowStrength =
            elapsed < glowInMs
              ? ease(elapsed / glowInMs)
              : elapsed < restoreAt
                ? 1
                : 1 - ease((elapsed - restoreAt) / restoreMs);
          goldenTreeMaterial.opacity = glowStrength;
          goldenTreeMaterial.emissiveIntensity = glowStrength * 1.25;
          glowStrengthNow = glowStrength;
          // Only blend while fading; fully opaque + depthWrite otherwise, so branches
          // don't draw over each other in arbitrary order.
          const solid = glowStrength >= 0.999;
          if (goldenTreeMaterial.transparent === solid) {
            goldenTreeMaterial.transparent = !solid;
            goldenTreeMaterial.depthWrite = solid;
            goldenTreeMaterial.needsUpdate = true;
          }
          // Cross-fade: swap the real tree out only when the golden one has fully faded in,
          // and back in as soon as the restore fade begins.
          let shadowChanged = false;
          if (elapsed >= restoreAt) {
            if (originalHidden) {
              restoreTreeInstances(glowingTree.index);
              originalHidden = false;
              shadowChanged = true;
            }
          } else if (!originalHidden && elapsed >= glowInMs) {
            hideTreeInstances(glowingTree.index);
            originalHidden = true;
            shadowChanged = true;
          }
          glowingSnowMeshes.forEach(({ part, baseMatrices }) => {
            const matrices = part.instanceMatrix.array;
            for (let i = 0; i < part.count; i++) {
              const stagger = clamp(melt * 1.35 - (i % 9) * 0.035, 0, 1);
              const fall = ease(stagger);
              const matrixOffset = i * 16;
              for (let element = 0; element < 16; element++)
                matrices[matrixOffset + element] =
                  baseMatrices[matrixOffset + element];
              const scale = 1 - fall * 0.96;
              for (const element of [0, 1, 2, 4, 5, 6, 8, 9, 10])
                matrices[matrixOffset + element] *= scale;
              matrices[matrixOffset + 13] -= fall * 1.6;
            }
            part.instanceMatrix.needsUpdate = true;
          });
          glowLight.intensity = 18 * glowStrength;
          if (
            shadowChanged ||
            (elapsed >= glowInMs &&
              elapsed < glowInMs + dissolveMs &&
              now - lastGlowShadowUpdate >= 500)
          ) {
            renderer.shadowMap.needsUpdate = true;
            lastGlowShadowUpdate = now;
          }
          lastGlowUpdate = now;
        }
      }
      if (avalancheRequestRef.current > lastAvalancheRequest) {
        lastAvalancheRequest = avalancheRequestRef.current;
        avalanche.start();
      }
      const avalancheWasActive = avalanche.isActive();
      avalanche.update(delta, camera.position);
      // Refresh on the frame the avalanche ENDS too, otherwise the last frame's chunk
      // shadows stay baked into the (non-auto-updating) shadow map forever.
      if (avalancheWasActive || avalanche.isActive()) {
        if (!avalanche.isActive() || (avalancheShadowTick++ & 1) === 0)
          renderer.shadowMap.needsUpdate = true; // every 2nd frame while running
      }
      camera.updateMatrixWorld();
      skyMaterial.uniforms.uCamRot.value.setFromMatrix4(camera.matrixWorld);
      skyMaterial.uniforms.uFocal.value =
        0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      skyMaterial.uniforms.uMoonDir.value.copy(moonlight.position).normalize();
      const cameraMovedForRefl =
        lastReflPos.distanceToSquared(camera.position) > 1e-4 ||
        Math.abs(lastReflQuat.dot(camera.quaternion)) < 0.99999;
      const reflIntervalMs = transition.progress > 0.001 ? 80 : 250;
      if (
        lastReflAt < 0 ||
        cameraMovedForRefl ||
        avalanche.isActive() ||
        Math.abs(glowStrengthNow - lastReflGlow) > 0.005 ||
        now - lastReflAt >= reflIntervalMs
      ) {
        river.renderReflection(camera, skyMaterial, [flakes, ...mistMeshes]);
        lastReflPos.copy(camera.position);
        lastReflQuat.copy(camera.quaternion);
        lastReflGlow = glowStrengthNow;
        lastReflAt = now;
      }
      if (composer) {
        if (bloomPass) bloomPass.strength = lerp(0.35, 0.16, glowStrengthNow);
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
      if (!readyFired) {
        readyFired = true;
        onReadyRef.current?.();
      }
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      const element = renderer.domElement;
      element.removeEventListener("click", enterPointerLock);
      element.removeEventListener("pointerdown", onCanvasPointerDown);
      element.removeEventListener("pointermove", onCanvasPointerMove);
      element.removeEventListener("pointerup", onCanvasPointerUp);
      element.removeEventListener("pointercancel", onCanvasPointerUp);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("pointerlockchange", onPointerLockChange);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("valley-move", onVirtualMove);
      if (document.pointerLockElement === element) document.exitPointerLock?.();
      resizeObserver.disconnect();
      composer?.dispose();
      bloomPass?.dispose();
      outputPass?.dispose();
      controls.dispose();
      river.dispose();
      avalanche.dispose();
      scene.traverse((object3d) => {
        if (object3d.geometry) object3d.geometry.dispose();
        if (object3d.material)
          (Array.isArray(object3d.material)
            ? object3d.material
            : [object3d.material]
          ).forEach((material) => material.dispose());
      });
      pineLibrary.dispose();
      mistBaseMaterial.dispose();
      mistTexture.dispose();
      snowTexture.dispose();
      surfaceNoiseTexture.dispose();
      scene.environment = null;
      environmentTarget.dispose();
      terrainTexture.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (element.parentNode === mount) mount.removeChild(element);
    };
  }, [treeCount]);

  useEffect(() => {
    if (api.current.flakes) api.current.flakes.visible = snow;
  }, [snow, treeCount]);
  useEffect(() => {
    if (api.current.river) api.current.river.setAwake(riverGlow);
  }, [riverGlow, treeCount]);

  return (
    <div
      ref={mountRef}
      className={className}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        minHeight: 320,
        background: "#050c18",
        ...style,
      }}
    />
  );
}
