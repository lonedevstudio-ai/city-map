import * as THREE from "three";
import { generateCity, toWorld } from "./layout.js";
import { initInteriors, cityHits, insideBuilding, FLOOR_HEIGHT } from "./interiors.js";
import { addScenery } from "./scenery.js";

const MILE = 1609;
const EYE = 1.62;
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
const dummy = new THREE.Object3D();
const tint = new THREE.Color();
const rand = mulberry(1609);
const layout = generateCity(rand, MILE, ROAD);
initInteriors(layout);
let n = 0;

function buildingColor(b) {
  const shade = b.shade;
  if (b.type === "hospital") return new THREE.Color(shade * 1.12, shade * 1.10, shade * 1.04);
  if (b.type === "residential") return new THREE.Color(shade, shade * 0.88, shade * 0.74);
  return new THREE.Color(shade, shade * 0.92, shade * 0.82);
}

let capacity = 0;
for (const b of layout.buildings) capacity += b.parts.length;
const city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), blockMat, capacity);

for (const b of layout.buildings) {
  const color = buildingColor(b);
  for (const part of b.parts) {
    const bottom = b.enterable && part.main ? FLOOR_HEIGHT : 0;
    const h = (b.enterable && part.main ? b.h : b.h * part.heightScale) - bottom;
    dummy.position.set(part.x, bottom + h / 2, part.z);
    dummy.scale.set(part.w, h, part.d);
    dummy.rotation.set(0, b.angle, 0);
    dummy.updateMatrix();
    city.setMatrixAt(n, dummy.matrix);
    city.setColorAt(n, tint.copy(color));
    n++;
  }
}
city.count = n;
city.instanceMatrix.needsUpdate = true;
if (city.instanceColor) city.instanceColor.needsUpdate = true;
scene.add(city);
const scenery = addScenery(scene, layout, blockMat, buildingColor);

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
  scenery.update(pos.x, pos.z);
  updateEntranceHint(time);
  renderer.render(scene, camera);
});

const entranceEl = document.getElementById("entrance");
let lastHint = -Infinity;
function updateEntranceHint(time) {
  if (!entranceEl || time - lastHint < 250) return;
  lastHint = time;
  let nearest = null, best = Infinity;
  for (const b of layout.buildings) {
    if (!b.enterable) continue;
    if (insideBuilding(b, pos.x, pos.z)) {
      entranceEl.textContent = "Inside " + b.type + " building";
      return;
    }
    const door = toWorld(b, 0, b.d / 2);
    const d = Math.hypot(door.x - pos.x, door.z - pos.z);
    if (d < best) { best = d; nearest = { b, door }; }
  }
  if (nearest) {
    const dx = nearest.door.x - pos.x, dz = nearest.door.z - pos.z;
    const directions = Math.abs(dx) > Math.abs(dz) * 1.5
      ? (dx > 0 ? "east" : "west")
      : Math.abs(dz) > Math.abs(dx) * 1.5
        ? (dz < 0 ? "forward along avenue" : "back along avenue")
        : (dz < 0 ? "ahead" : "behind") + (dx > 0 ? " and east" : " and west");
    entranceEl.textContent = "Nearest open entrance: " + nearest.b.type + ", " + Math.round(best) + " m " + directions;
  }
}

function tryMove(dx, dz) {
  // Small steps prevent fast movement from skipping through thin walls.
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.2));
  for (let i = 0; i < steps; i++) moveStep(dx / steps, dz / steps);
}

function moveStep(dx, dz) {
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
  return cityHits(layout, x, z, PLAYER);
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
