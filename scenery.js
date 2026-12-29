import * as THREE from "three";
import { toWorld } from "./layout.js";
import { buildInteriorPlan, WALL, FLOOR_HEIGHT } from "./interiors.js";

// Merge static surfaces into a few draw calls. Shading is baked into vertex colors.
export class MeshBuilder {
  constructor() {
    this.positions = [];
    this.colors = [];
    this.uvs = [];
    this.indices = [];
  }

  vertex(p, color, u = 0, v = 0) {
    this.positions.push(p[0], p[1], p[2]);
    this.colors.push(color.r, color.g, color.b);
    this.uvs.push(u, v);
    return this.positions.length / 3 - 1;
  }

  quad(a, b, c, d, color, uv = null) {
    const i = this.vertex(a, color, uv?.[0]?.[0], uv?.[0]?.[1]);
    this.vertex(b, color, uv?.[1]?.[0], uv?.[1]?.[1]);
    this.vertex(c, color, uv?.[2]?.[0], uv?.[2]?.[1]);
    this.vertex(d, color, uv?.[3]?.[0], uv?.[3]?.[1]);
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  flat(points, color, y) {
    // Convex polygon, rendered facing upward.
    const ids = points.map(p => this.vertex([p[0], y, p[1]], color));
    for (let i = 1; i < points.length - 1; i++) {
      let a = ids[0], b = ids[i], c = ids[i + 1];
      const p = this.positions;
      const ny = (p[b * 3 + 2] - p[a * 3 + 2]) * (p[c * 3] - p[a * 3]) -
                 (p[b * 3] - p[a * 3]) * (p[c * 3 + 2] - p[a * 3 + 2]);
      if (ny < 0) [b, c] = [c, b];
      this.indices.push(a, b, c);
    }
  }

  box(x, y, z, w, h, d, hex, angle = 0, shade = true) {
    const base = colorCache(hex);
    const c = Math.cos(angle), s = Math.sin(angle);
    const P = (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
    const X = w / 2, Y = h / 2, Z = d / 2;
    const faces = [
      [[X,-Y,Z], [X,-Y,-Z], [X,Y,-Z], [X,Y,Z], 0.88],
      [[-X,-Y,-Z], [-X,-Y,Z], [-X,Y,Z], [-X,Y,-Z], 0.88],
      [[-X,Y,Z], [X,Y,Z], [X,Y,-Z], [-X,Y,-Z], 1.0],
      [[-X,-Y,-Z], [X,-Y,-Z], [X,-Y,Z], [-X,-Y,Z], 0.76],
      [[-X,-Y,Z], [X,-Y,Z], [X,Y,Z], [-X,Y,Z], 0.94],
      [[X,-Y,-Z], [-X,-Y,-Z], [-X,Y,-Z], [X,Y,-Z], 0.82],
    ];
    for (const f of faces) {
      const k = shade ? f[4] : 1;
      const col = k === 1 ? base : shaded(base, k);
      this.quad(P(...f[0]), P(...f[1]), P(...f[2]), P(...f[3]), col);
    }
  }

  build(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    if (material.map) g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setIndex(this.indices);
    if (!material.isMeshBasicMaterial) g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }

  mesh(material) {
    if (!this.indices.length) return null;
    const m = new THREE.Mesh(this.build(material), material);
    m.matrixAutoUpdate = true;
    return m;
  }
}

const colors = new Map();
function colorCache(hex) {
  let c = colors.get(hex);
  if (!c) colors.set(hex, c = new THREE.Color(hex));
  return c;
}
function shaded(c, k) {
  return new THREE.Color(c.r * k, c.g * k, c.b * k);
}

const bakedMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });

function disc(builder, x, z, radius, y, hex, count = 16) {
  const pts = [];
  for (let i = 0; i < count; i++) {
    const a = i / count * Math.PI * 2;
    pts.push([x + Math.cos(a) * radius, z + Math.sin(a) * radius]);
  }
  builder.flat(pts, colorCache(hex), y);
}

function segmentSurface(builder, a, b, half, y, hex) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return;
  const nx = -dz / len * half, nz = dx / len * half;
  builder.flat([
    [a.x + nx, a.z + nz],
    [b.x + nx, b.z + nz],
    [b.x - nx, b.z - nz],
    [a.x - nx, a.z - nz],
  ], colorCache(hex), y);
}

// Each strip segment shares mitered edges with its neighbors.
function strip(builder, points, i, half, y, hex) {
  function edge(j) {
    const p = points[j];
    const prev = points[Math.max(0, j - 1)], next = points[Math.min(points.length - 1, j + 1)];
    let tx = next.x - prev.x, tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len; tz /= len;
    const nx = -tz, nz = tx;
    const a = points[i], b = points[i + 1];
    const sl = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const dot = nx * (-(b.z - a.z) / sl) + nz * ((b.x - a.x) / sl);
    const scale = dot > 0.5 ? half / dot : half;
    return [[p.x + nx * scale, p.z + nz * scale], [p.x - nx * scale, p.z - nz * scale]];
  }
  const a = edge(i), b = edge(i + 1);
  builder.flat([a[0], b[0], b[1], a[1]], colorCache(hex), y);
}

function signsTexture() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 384;
  const g = c.getContext("2d");
  const labels = [
    ["HOSPITAL", "#f5f5f0", "#b82020"],
    ["APARTMENTS", "#704727", "#ffe4b8"],
    ["MARKET  /  OFFICES", "#244f59", "#fff0cc"],
  ];
  labels.forEach(([text, bg, fg], i) => {
    g.fillStyle = bg;
    g.fillRect(0, i * 128, 1024, 128);
    g.fillStyle = fg;
    g.font = "bold 72px Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, i === 0 ? 575 : 512, i * 128 + 66);
  });
  g.fillStyle = "#d92323";
  g.fillRect(105, 22, 38, 86);
  g.fillRect(81, 46, 86, 38);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function facadeShell(builder, b, color) {
  const W = b.w / 2, D = b.d / 2, T = WALL, H = FLOOR_HEIGHT;
  const dw = b.doorWidth / 2;

  // Each face retains the UVs of the original full-height facade texture.
  function piece(x1, x2, y1, y2, z1, z2) {
    const faces = [
      { p: [[x2,y1,z2],[x2,y1,z1],[x2,y2,z1],[x2,y2,z2]], uv: q => [(D-q[2])/b.d, q[1]/b.h] },
      { p: [[x1,y1,z1],[x1,y1,z2],[x1,y2,z2],[x1,y2,z1]], uv: q => [(q[2]+D)/b.d, q[1]/b.h] },
      { p: [[x1,y1,z2],[x2,y1,z2],[x2,y2,z2],[x1,y2,z2]], uv: q => [(q[0]+W)/b.w, q[1]/b.h] },
      { p: [[x2,y1,z1],[x1,y1,z1],[x1,y2,z1],[x2,y2,z1]], uv: q => [(W-q[0])/b.w, q[1]/b.h] },
    ];
    for (const f of faces) {
      const pts = f.p.map(q => {
        const p = toWorld(b, q[0], q[2]);
        return [p.x, q[1], p.z];
      });
      builder.quad(...pts, color, f.p.map(f.uv));
    }
  }
  piece(-W, -W + T, 0, H, -D, D);
  piece(W - T, W, 0, H, -D, D);
  piece(-W + T, W - T, 0, H, -D, -D + T);
  piece(-W + T, -dw, 0, H, D - T, D);
  piece(dw, W - T, 0, H, D - T, D);
  piece(-dw, dw, b.doorHeight, H, D - T, D);
}

export function addScenery(scene, city, blockMat, buildingColor) {
  const chunks = new Map();
  function chunk(x, z) {
    const key = Math.floor((x + 600) / 300) + "," + Math.floor((z + 1700) / 300);
    if (!chunks.has(key)) {
      const groundAndDetails = new MeshBuilder();
      chunks.set(key, {
        sidewalk: groundAndDetails,
        road: groundAndDetails,
        detail: groundAndDetails,
        facade: new MeshBuilder(),
        signs: new MeshBuilder(),
      });
    }
    return chunks.get(key);
  }

  const sidewalkColor = "#806b56";
  const roadColor = "#34302e";

  for (const street of city.streets) {
    // Render short runs into spatial chunks for frustum culling.
    for (let i = 0; i < street.points.length - 1; i++) {
      const a = street.points[i], b = street.points[i + 1];
      const ch = chunk((a.x + b.x) / 2, (a.z + b.z) / 2);
      strip(ch.sidewalk, street.points, i, street.width / 2 + street.sidewalk, 0.035, sidewalkColor);
      strip(ch.road, street.points, i, street.width / 2, 0.065, roadColor);

      if (i === street.points.length - 2) {
        const jp = chunk(b.x, b.z);
        disc(jp.sidewalk, b.x, b.z, street.width / 2 + street.sidewalk, 0.035, sidewalkColor, 12);
        disc(jp.road, b.x, b.z, street.width / 2, 0.065, roadColor, 12);
      }

      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const start = street.cumulative[i];
      // Dashed center lines.
      const spacing = street.kind === "avenue" ? 10 : 9;
      for (let s = Math.ceil(start / spacing) * spacing; s < start + len; s += spacing) {
        const e = Math.min(s + 3.2, start + len);
        const p1 = { x: a.x + (b.x - a.x) * (s - start) / len, z: a.z + (b.z - a.z) * (s - start) / len };
        const p2 = { x: a.x + (b.x - a.x) * (e - start) / len, z: a.z + (b.z - a.z) * (e - start) / len };
        if (street.kind !== "avenue" && s < 12) continue;
        segmentSurface(ch.detail, p1, p2, 0.08, 0.09, street.kind === "avenue" ? "#b99a65" : "#a18b70");
      }
    }
    const first = street.points[0];
    const fc = chunk(first.x, first.z);
    disc(fc.sidewalk, first.x, first.z, street.width / 2 + street.sidewalk, 0.035, sidewalkColor, 12);
    disc(fc.road, first.x, first.z, street.width / 2, 0.065, roadColor, 12);
    if (street.deadEnd) {
      const end = street.points[street.points.length - 1];
      const ch = chunk(end.x, end.z);
      disc(ch.sidewalk, end.x, end.z, street.bulb + street.sidewalk, 0.035, sidewalkColor, 28);
      disc(ch.road, end.x, end.z, street.bulb, 0.068, roadColor, 28);
    }
  }

  const white = new THREE.Color(1, 1, 1);
  const signRows = { hospital: 0, residential: 1, commercial: 2 };

  for (const b of city.buildings) {
    const ch = chunk(b.x, b.z);
    const detail = (x, y, z, w, h, d, color) => {
      const p = toWorld(b, x, z);
      ch.detail.box(p.x, y, p.z, w, h, d, color, b.angle);
    };
    const F = b.d / 2;

    if (!b.enterable) {
      // Closed doors are visual only; scenery buildings remain solid.
      detail(0, 1.35, F + 0.035, 1.9, 2.7, 0.07, "#6d5945");
      detail(0, 1.28, F + 0.08, 1.5, 2.56, 0.06, "#211b18");
      detail(0.48, 1.25, F + 0.13, 0.09, 0.09, 0.06, "#a68b63");
      if (b.type === "hospital" && !b.backRow) {
        detail(0, 5.4, F + 0.06, 2.1, 2.1, 0.10, "#eeeade");
        detail(0, 5.4, F + 0.13, 1.4, 0.43, 0.06, "#c92c27");
        detail(0, 5.4, F + 0.13, 0.43, 1.4, 0.06, "#c92c27");
      } else if (b.type === "commercial" && !b.backRow) {
        detail(0, 2.95, F + 0.30, 4.4, 0.16, 0.65, "#79513c");
      }
      continue;
    }

    facadeShell(ch.facade, b, buildingColor(b));
    const dw = b.doorWidth / 2;
    const frame = b.type === "hospital" ? "#f2f5f2" : b.type === "residential" ? "#a46b3d" : "#d2ad70";

    // Bright doorway frame marks buildings that can be entered.
    detail(-dw - 0.13, b.doorHeight / 2, F + 0.10, 0.26, b.doorHeight, 0.28, frame);
    detail(dw + 0.13, b.doorHeight / 2, F + 0.10, 0.26, b.doorHeight, 0.28, frame);
    detail(0, b.doorHeight + 0.12, F + 0.10, b.doorWidth + 0.52, 0.24, 0.28, frame);

    // Open door leaves sit beside the interior sides of the entrance.
    for (const side of [-1, 1]) {
      detail(side * (dw + 0.06), 1.45, F - WALL - 0.55, 0.07, 2.9, 1.05,
        b.type === "residential" ? "#744a2b" : b.type === "hospital" ? "#9bb8b8" : "#365f69");
    }

    const canopy = b.type === "hospital" ? "#d9e3e1" : b.type === "residential" ? "#704727" : "#315e65";
    detail(0, 3.40, F + 0.65, b.type === "commercial" ? Math.min(b.w - 0.6, 12) : b.doorWidth + 1.5,
      0.18, 1.35, canopy);

    // The sign is above the ground floor, facing the street.
    const sw = Math.min(b.w - 1, 7.2), sh = sw / 8;
    const sy = 4.65;
    const left = toWorld(b, -sw / 2, F + 0.12), right = toWorld(b, sw / 2, F + 0.12);
    const row = signRows[b.type];
    const top = 1 - row / 3, bottom = 1 - (row + 1) / 3;
    ch.signs.quad(
      [left.x, sy - sh / 2, left.z],
      [right.x, sy - sh / 2, right.z],
      [right.x, sy + sh / 2, right.z],
      [left.x, sy + sh / 2, left.z],
      white,
      [[0,bottom],[1,bottom],[1,top],[0,top]],
    );
    detail(0, sy, F + 0.04, sw + 0.18, sh + 0.18, 0.10, frame);

    if (b.type === "commercial") {
      for (const side of [-1, 1]) {
        const inner = dw + 0.75, outer = b.w / 2 - 0.7;
        const width = outer - inner, mid = side * (inner + outer) / 2;
        detail(mid, 1.65, F + 0.055, width, 2.65, 0.10, "#40352b");
        detail(mid, 1.65, F + 0.115, width - 0.20, 2.40, 0.06, "#6e6250");
        detail(mid, 0.75, F + 0.16, width - 0.3, 0.65, 0.06, "#9c8057");
        const panes = Math.max(1, Math.round(width / 2.4));
        for (let k = 0; k <= panes; k++) {
          const x = side * (inner + width * k / panes);
          detail(x, 1.65, F + 0.18, 0.10, 2.65, 0.10, "#d0b48b");
        }
      }
    } else if (b.type === "hospital") {
      detail(0, 7.1, F + 0.08, 2.6, 2.6, 0.12, "#ffffff");
      detail(0, 7.1, F + 0.16, 1.8, 0.55, 0.08, "#d92323");
      detail(0, 7.1, F + 0.16, 0.55, 1.8, 0.08, "#d92323");
    } else {
      for (const side of [-1, 1]) {
        detail(side * (dw + 0.65), 2.15, F + 0.16, 0.25, 0.48, 0.25, "#ffdaa0");
      }
    }

    // A simple colored landing outlines the accessible entrance path.
    const e = b.entrance;
    const a = { x: e.ax, z: e.az }, end = { x: e.bx, z: e.bz };
    segmentSurface(ch.sidewalk, a, end, e.walk, 0.045, "#967b5e");
  }

  const facadeMaterial = blockMat.clone();
  // Instanced colors are per-instance; this material reads the same tints from vertices.
  facadeMaterial.vertexColors = true;

  const signMaterial = new THREE.MeshBasicMaterial({ map: signsTexture() });

  for (const ch of chunks.values()) {
    for (const [builder, material] of [
      [ch.detail, bakedMaterial],
      [ch.facade, facadeMaterial],
      [ch.signs, signMaterial],
    ]) {
      const mesh = builder.mesh(material);
      if (mesh) {
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        scene.add(mesh);
      }
    }
  }

  const loaded = new Map();
  const enterable = city.buildings.filter(b => b.enterable);
  let lastUpdate = -Infinity;

  function load(b) {
    const group = new THREE.Group();
    group.name = "interior-" + b.id + "-" + b.type;
    group.position.set(b.x, 0, b.z);
    group.rotation.y = b.angle;
    const solid = new MeshBuilder(), glow = new MeshBuilder();
    for (const item of buildInteriorPlan(b).items) {
      (item.glow ? glow : solid).box(item.x, item.y, item.z, item.w, item.h, item.d, item.color, 0, !item.glow);
    }
    for (const builder of [solid, glow]) {
      const mesh = builder.mesh(bakedMaterial);
      if (mesh) group.add(mesh);
    }
    scene.add(group);
    loaded.set(b.id, group);
  }

  function unload(id) {
    const group = loaded.get(id);
    if (!group) return;
    scene.remove(group);
    group.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    loaded.delete(id);
  }

  function update(x, z, force = false) {
    const now = performance.now();
    if (!force && now - lastUpdate < 200) return;
    lastUpdate = now;
    for (const b of enterable) {
      const dist = Math.hypot(b.x - x, b.z - z);
      if (dist > 165 && loaded.has(b.id)) unload(b.id);
    }
    const pending = enterable
      .filter(b => !loaded.has(b.id) && Math.hypot(b.x - x, b.z - z) < 125)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    for (let i = 0; i < pending.length; i++) {
      const b = pending[i];
      if (force || i === 0 || Math.hypot(b.x - x, b.z - z) < 40) load(b);
    }
  }
  return { update, loaded };
}
