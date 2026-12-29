import * as THREE from "three";

const MILE = 1609;
const EYE = 1.62;
const BLOCK = 48;
const ROAD = 14;
const PLAYER = 0.45;

const host = document.getElementById("view");
const distEl = document.getElementById("dist");
const hintEl = document.getElementById("hint");
const vrBtn = document.getElementById("vr");

const scene = new THREE.Scene();
scene.background = new THREE.Color("#1c1418");
scene.fog = new THREE.Fog("#1c1418", 70, 1500);

const camera = new THREE.PerspectiveCamera(72, 1, 0.08, 2800);
camera.rotation.order = "YXZ";
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: false,
  powerPreference: "high-performance",
  logarithmicDepthBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
renderer.setClearColor(0x1c1418, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType("local-floor");
renderer.xr.setFramebufferScaleFactor(1);
host.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight("#f0d7c4", "#2a211c", 16));
const sun = new THREE.DirectionalLight("#ffd2a8", 22);
sun.position.set(-80, 120, 40);
scene.add(sun);

const yard = new THREE.Mesh(
  new THREE.PlaneGeometry(1400, MILE + 200),
  new THREE.MeshStandardMaterial({ color: "#1a1714", roughness: 0.94, metalness: 0.02 }),
);
yard.rotation.x = -Math.PI / 2;
yard.position.set(0, 0, -MILE / 2);
scene.add(yard);

const boxes = [];
const blockMat = new THREE.MeshStandardMaterial({
  map: facadeTexture(),
  color: "#ffffff",
  roughness: 0.8,
  metalness: 0.06,
  emissive: "#a87840",
  emissiveMap: null,
  emissiveIntensity: 0.18,
});
blockMat.emissiveMap = blockMat.map;
const city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), blockMat, 900);
const dummy = new THREE.Object3D();
const tint = new THREE.Color();
const rand = mulberry(1609);
let n = 0;
for (let ix = -12; ix <= 12; ix++) {
  for (let iz = -34; iz <= 1; iz++) {
    const x = (ix + 0.5) * BLOCK;
    const z = (iz + 0.5) * BLOCK;
    if (onRoad(x, z) || n >= 900) continue;
    const w = 16 + rand() * 10;
    const d = 16 + rand() * 10;
    const grow = THREE.MathUtils.clamp(-z / MILE, 0, 1);
    const h = (8 + rand() * 18) + grow * (20 + rand() * 70);
    dummy.position.set(x, h / 2, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    city.setMatrixAt(n, dummy.matrix);
    const shade = 0.45 + rand() * 0.4;
    city.setColorAt(n, tint.setRGB(shade, shade * 0.92, shade * 0.82));
    boxes.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    n++;
  }
}
city.count = n;
city.instanceMatrix.needsUpdate = true;
if (city.instanceColor) city.instanceColor.needsUpdate = true;
scene.add(city);

const sky = new THREE.Mesh(
  new THREE.CylinderGeometry(1900, 1900, 900, 48, 1, true),
  new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false }),
);
sky.position.y = 80;
scene.add(sky);

let yaw = 0;
let pitch = -0.04;
const pos = new THREE.Vector3(0, 0, 18);
const keys = new Set();
let presenting = false;
let pointerId = null;
let lastX = 0;
let lastY = 0;
const ahead = new THREE.Vector3();
const right = new THREE.Vector3();
const next = new THREE.Vector3();

function resize() {
  const w = host.clientWidth || window.innerWidth;
  const h = host.clientHeight || window.innerHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}
window.addEventListener("resize", resize);
resize();

vrBtn.addEventListener("click", async () => {
  const xr = navigator.xr;
  if (!xr) {
    hintEl.textContent = "Enter Quest only works in the headset browser.";
    return;
  }
  try {
    const session = await xr.requestSession("immersive-vr", {
      requiredFeatures: ["local-floor"],
      optionalFeatures: ["hand-tracking", "bounded-floor"],
    });
    await renderer.xr.setSession(session);
  } catch {
    hintEl.textContent = "The headset did not start. Allow VR in the Quest browser.";
  }
});

renderer.xr.addEventListener("sessionstart", () => {
  presenting = true;
  vrBtn.disabled = true;
  hintEl.textContent = "Thumbstick walks. The avenue runs one mile.";
});
renderer.xr.addEventListener("sessionend", () => {
  presenting = false;
  vrBtn.disabled = false;
  hintEl.textContent = "Drag to look. WASD to walk the avenue. The far end is one mile out.";
});

window.addEventListener("keydown", (e) => keys.add(e.code));
window.addEventListener("keyup", (e) => keys.delete(e.code));
renderer.domElement.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  pointerId = e.pointerId;
  lastX = e.clientX;
  lastY = e.clientY;
  renderer.domElement.setPointerCapture(e.pointerId);
});
renderer.domElement.addEventListener("pointermove", (e) => {
  if (pointerId !== e.pointerId || presenting) return;
  yaw -= (e.clientX - lastX) * 0.0032;
  pitch -= (e.clientY - lastY) * 0.003;
  pitch = THREE.MathUtils.clamp(pitch, -1.1, 0.8);
  lastX = e.clientX;
  lastY = e.clientY;
});
window.addEventListener("pointerup", (e) => {
  if (pointerId === e.pointerId) pointerId = null;
});
renderer.domElement.addEventListener("contextmenu", (e) => e.preventDefault());

renderer.setAnimationLoop((time, frame) => {
  const dt = Math.min(0.05, clockDelta(time));
  let strafe = 0;
  let forward = 0;
  if (!presenting) {
    if (keys.has("KeyW") || keys.has("ArrowUp")) forward += 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) forward -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) strafe += 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) strafe -= 1;
    ahead.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    camera.position.set(0, EYE, 0);
    camera.rotation.set(pitch, yaw, 0);
  } else {
    const stick = readStick(frame);
    strafe = stick.x;
    forward = -stick.y;
    camera.getWorldDirection(ahead);
    ahead.y = 0;
    if (ahead.lengthSq() < 1e-6) ahead.set(0, 0, -1);
    else ahead.normalize();
    right.crossVectors(ahead, THREE.Object3D.DEFAULT_UP).normalize();
  }
  const speed = (keys.has("ShiftLeft") || keys.has("ShiftRight") ? 16 : 7) * dt;
  const len = Math.hypot(strafe, forward) || 1;
  tryMove((right.x * strafe + ahead.x * forward) * speed / len, (right.z * strafe + ahead.z * forward) * speed / len);
  rig.position.set(pos.x, 0, pos.z);
  const miles = Math.min(1, Math.max(0, -pos.z / MILE));
  distEl.textContent = miles.toFixed(2) + " mi";
  renderer.render(scene, camera);
});

function tryMove(dx, dz) {
  if (!hits(pos.x + dx, pos.z + dz)) {
    pos.x += dx;
    pos.z += dz;
  } else if (!hits(pos.x + dx, pos.z)) {
    pos.x += dx;
  } else if (!hits(pos.x, pos.z + dz)) {
    pos.z += dz;
  }
  pos.x = THREE.MathUtils.clamp(pos.x, -520, 520);
  pos.z = THREE.MathUtils.clamp(pos.z, -MILE + 30, 40);
}

function hits(x, z) {
  if (!onRoad(x, z)) return true;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (x > b.minX - PLAYER && x < b.maxX + PLAYER && z > b.minZ - PLAYER && z < b.maxZ + PLAYER) return true;
  }
  return false;
}

function onRoad(x, z) {
  return distToGrid(x) < ROAD / 2 || distToGrid(z) < ROAD / 2;
}

function distToGrid(v) {
  const m = ((v % BLOCK) + BLOCK) % BLOCK;
  return Math.min(m, BLOCK - m);
}

function readStick(frame) {
  const session = frame?.session || renderer.xr.getSession();
  let x = 0;
  let y = 0;
  let best = 0.18 * 0.18;
  if (!session) return { x: 0, y: 0 };
  for (const source of session.inputSources) {
    const axes = source.gamepad?.axes;
    if (!axes) continue;
    for (let i = 0; i + 1 < axes.length; i += 2) {
      const ax = axes[i];
      const ay = axes[i + 1];
      const mag = ax * ax + ay * ay;
      if (mag > best) {
        best = mag;
        x = ax;
        y = ay;
      }
    }
  }
  return { x, y };
}

let last = performance.now();
function clockDelta(now) {
  const dt = (now - last) / 1000;
  last = now;
  return dt;
}

function mulberry(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function facadeTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const g = c.getContext("2d");
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (!g) return tex;
  g.fillStyle = "#3a332c";
  g.fillRect(0, 0, 128, 256);
  for (let y = 10; y < 248; y += 22) {
    for (let x = 8; x < 120; x += 16) {
      g.fillStyle = (x * 3 + y * 5) % 17 > 7 ? "#e2b56a" : "#14110f";
      g.fillRect(x, y, 8, 12);
    }
  }
  tex.needsUpdate = true;
  return tex;
}

function skyTexture() {
  const c = document.createElement("canvas");
  c.width = 8;
  c.height = 256;
  const g = c.getContext("2d");
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (!g) return tex;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#3a2a38");
  grad.addColorStop(0.45, "#c4846a");
  grad.addColorStop(1, "#2a211c");
  g.fillStyle = grad;
  g.fillRect(0, 0, 8, 256);
  tex.needsUpdate = true;
  return tex;
}
