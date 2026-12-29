// Deterministic, street-following layout and oriented collision geometry.
export const SIDEWALK = 4;

export class SpatialHash {
  constructor(size = 32) {
    this.size = size;
    this.cells = new Map();
  }
  key(x, z) {
    return (x + 512) * 2048 + (z + 512);
  }
  insertBounds(item, minX, maxX, minZ, maxZ) {
    const s = this.size;
    for (let x = Math.floor(minX / s); x <= Math.floor(maxX / s); x++) {
      for (let z = Math.floor(minZ / s); z <= Math.floor(maxZ / s); z++) {
        const k = this.key(x, z);
        let c = this.cells.get(k);
        if (!c) this.cells.set(k, (c = []));
        c.push(item);
      }
    }
    return item;
  }
  insert(item, bounds = item) {
    return this.insertBounds(item, bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ);
  }
  at(x, z) {
    return this.cells.get(this.key(Math.floor(x / this.size), Math.floor(z / this.size))) || EMPTY;
  }
  query(bounds) {
    const out = new Set();
    const s = this.size;
    for (let x = Math.floor(bounds.minX / s); x <= Math.floor(bounds.maxX / s); x++) {
      for (let z = Math.floor(bounds.minZ / s); z <= Math.floor(bounds.maxZ / s); z++) {
        const c = this.cells.get(this.key(x, z));
        if (c) for (const item of c) out.add(item);
      }
    }
    return out;
  }
}
const EMPTY = Object.freeze([]);

export function toWorld(b, lx, lz) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  return { x: b.x + lx * c + lz * s, z: b.z - lx * s + lz * c };
}
export function toLocal(b, x, z) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const dx = x - b.x, dz = z - b.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}
export function makeRect(x, z, w, d, angle) {
  const r = { x, z, w, d, angle };
  const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
  const hx = (c * w + s * d) / 2, hz = (s * w + c * d) / 2;
  r.minX = x - hx; r.maxX = x + hx;
  r.minZ = z - hz; r.maxZ = z + hz;
  return r;
}
export function corners(r) {
  return [
    toWorld(r, -r.w / 2, -r.d / 2),
    toWorld(r, r.w / 2, -r.d / 2),
    toWorld(r, r.w / 2, r.d / 2),
    toWorld(r, -r.w / 2, r.d / 2),
  ];
}
export function unionBounds(rects) {
  return {
    minX: Math.min(...rects.map(r => r.minX)),
    maxX: Math.max(...rects.map(r => r.maxX)),
    minZ: Math.min(...rects.map(r => r.minZ)),
    maxZ: Math.max(...rects.map(r => r.maxZ)),
  };
}
function expand(b, amount) {
  return { minX: b.minX - amount, maxX: b.maxX + amount, minZ: b.minZ - amount, maxZ: b.maxZ + amount };
}

export function rectsOverlap(a, b, gap = 0) {
  // Separating axis test, with a small separation margin.
  for (const r of [a, b]) {
    const axes = [
      [Math.cos(r.angle), -Math.sin(r.angle)],
      [Math.sin(r.angle), Math.cos(r.angle)],
    ];
    for (const [ax, az] of axes) {
      const dx = b.x - a.x, dz = b.z - a.z;
      const project = (o) =>
        Math.abs(Math.cos(o.angle) * ax - Math.sin(o.angle) * az) * o.w / 2 +
        Math.abs(Math.sin(o.angle) * ax + Math.cos(o.angle) * az) * o.d / 2;
      if (Math.abs(dx * ax + dz * az) >= project(a) + project(b) + gap) return false;
    }
  }
  return true;
}

export function pointSegmentDistance(px, pz, s) {
  const vx = s.bx - s.ax, vz = s.bz - s.az;
  const ll = vx * vx + vz * vz;
  const t = ll ? Math.max(0, Math.min(1, ((px - s.ax) * vx + (pz - s.az) * vz) / ll)) : 0;
  return Math.hypot(px - s.ax - vx * t, pz - s.az - vz * t);
}

export function rectSegmentDistance(r, s) {
  const a = toLocal(r, s.ax, s.az), b = toLocal(r, s.bx, s.bz);
  const hx = r.w / 2, hz = r.d / 2;
  let lo = 0, hi = 1, intersects = true;
  for (const [p, q, h] of [[a.x, b.x - a.x, hx], [a.z, b.z - a.z, hz]]) {
    if (Math.abs(q) < 1e-10) {
      if (Math.abs(p) > h) { intersects = false; break; }
    } else {
      let t1 = (-h - p) / q, t2 = (h - p) / q;
      if (t1 > t2) [t1, t2] = [t2, t1];
      lo = Math.max(lo, t1);
      hi = Math.min(hi, t2);
      if (lo > hi) { intersects = false; break; }
    }
  }
  if (intersects) return 0;
  const pointRect = (p) => Math.hypot(Math.max(Math.abs(p.x) - hx, 0), Math.max(Math.abs(p.z) - hz, 0));
  let best = Math.min(pointRect(a), pointRect(b));
  for (const c of corners(r)) best = Math.min(best, pointSegmentDistance(c.x, c.z, s));
  return best;
}

export function circleRect(x, z, minX, maxX, minZ, maxZ, radius) {
  const dx = x - Math.max(minX, Math.min(maxX, x));
  const dz = z - Math.max(minZ, Math.min(maxZ, z));
  return dx * dx + dz * dz < radius * radius ||
    (x >= minX && x <= maxX && z >= minZ && z <= maxZ);
}

function prepare(street) {
  street.cumulative = [0];
  for (let i = 1; i < street.points.length; i++) {
    const a = street.points[i - 1], b = street.points[i];
    street.cumulative.push(street.cumulative[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
  }
  street.length = street.cumulative[street.cumulative.length - 1];
  return street;
}

export function sampleStreet(street, distance) {
  const p = street.points, c = street.cumulative;
  const s = Math.max(0, Math.min(street.length, distance));
  let i = 1;
  while (i < c.length - 1 && c[i] < s) i++;
  const a = p[i - 1], b = p[i];
  const len = c[i] - c[i - 1] || 1;
  const t = (s - c[i - 1]) / len;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: (b.x - a.x) / len, tz: (b.z - a.z) / len };
}

export function generateCity(rand, mile = 1609, road = 14) {
  const range = (a, b) => a + (b - a) * rand();
  const streets = [], segments = [], intersections = [];
  const streetHash = new SpatialHash(40);

  function addStreet(kind, points, width, options = {}) {
    const street = prepare({
      id: streets.length, kind, points, width,
      sidewalk: kind === "avenue" ? 5 : SIDEWALK,
      deadEnd: !!options.deadEnd,
      side: options.side || 0,
      bulb: 0,
    });
    streets.push(street);
    const emit = (a, b, radius, bulb = false) => {
      const walk = radius + street.sidewalk;
      const seg = {
        ax: a.x, az: a.z, bx: b.x, bz: b.z,
        half: radius, walk, street: street.id, kind, bulb,
        minX: Math.min(a.x, b.x) - walk, maxX: Math.max(a.x, b.x) + walk,
        minZ: Math.min(a.z, b.z) - walk, maxZ: Math.max(a.z, b.z) + walk,
      };
      segments.push(seg);
      streetHash.insert(seg);
    };
    for (let i = 1; i < points.length; i++) emit(points[i - 1], points[i], width / 2);
    if (street.deadEnd) {
      street.bulb = kind === "major" ? 11 : 8.5;
      const end = points[points.length - 1];
      emit(end, end, street.bulb, true);
    }
    return street;
  }

  const avenuePoints = [];
  for (let z = 48; z > -mile; z -= 24) avenuePoints.push({ x: 0, z });
  avenuePoints.push({ x: 0, z: -mile });
  const avenue = addStreet("avenue", avenuePoints, road);

  function clearance(points, ignoreIds = new Set()) {
    let best = Infinity;
    for (const p of points) {
      const bounds = { minX: p.x - 45, maxX: p.x + 45, minZ: p.z - 45, maxZ: p.z + 45 };
      for (const seg of streetHash.query(bounds)) {
        if (ignoreIds.has(seg.street)) continue;
        best = Math.min(best, pointSegmentDistance(p.x, p.z, seg) - seg.half);
      }
    }
    return best;
  }

  // Staggered, individually curved streets form T-junctions with the avenue.
  for (const side of [1, -1]) {
    let z = side === 1 ? -32 : -88;
    const majors = [];
    while (z > -mile + 65) {
      const choice = rand();
      const length = choice < 0.2 ? range(155, 245) : choice < 0.5 ? range(280, 365) : range(405, 470);
      const base = z;
      let points, major;
      let angleOffset = range(-30, 30);
      let bend = (rand() < 0.5 ? -1 : 1) * range(18, 40);
      let bend2 = range(-13, 13);
      const width = range(10, 12);

      const curve = (scale) => {
        const fn = (u) => {
          const t = u / length;
          return {
            x: side * u,
            z: base + scale * (angleOffset * t + bend * Math.sin(Math.PI * t) + bend2 * Math.sin(2 * Math.PI * t)),
          };
        };
        return fn;
      };
      let fn;
      for (const scale of [1, 0.65, 0.35, 0]) {
        fn = curve(scale);
        points = [];
        const count = Math.ceil(length / 10);
        for (let i = 0; i <= count; i++) points.push(fn(length * i / count));
        const ok = points.every(p => {
          if (Math.abs(p.x) < 25) return true;
          for (const seg of streetHash.query({ minX: p.x - 55, maxX: p.x + 55, minZ: p.z - 55, maxZ: p.z + 55 })) {
            if (seg.kind === "avenue") continue;
            if (pointSegmentDistance(p.x, p.z, seg) < 55) return false;
          }
          return true;
        });
        if (ok) break;
      }
      major = addStreet("major", points, width, { deadEnd: true, side });
      major.fn = fn;
      major.extent = length;
      majors.push(major);
      intersections.push({ x: 0, z: base, side, street: major.id });
      z -= range(132, 205);
    }

    // Curving connectors link neighboring streets with T-junctions.
    for (let i = 0; i < majors.length - 1; i++) {
      const a = majors[i], b = majors[i + 1];
      const limit = Math.min(a.extent, b.extent);
      const count = limit > 330 ? (rand() < 0.8 ? 2 : 1) : (rand() < 0.85 ? 1 : 0);
      for (let j = 0; j < count; j++) {
        let ua, ub;
        if (count === 2) {
          ua = j === 0 ? range(90, 165) : range(limit * 0.62, limit - 35);
          ub = ua + range(-35, 35);
        } else {
          ua = range(95, Math.max(100, limit - 35));
          ub = ua + range(-30, 30);
        }
        ub = Math.max(75, Math.min(limit - 30, ub));
        const pa = a.fn(ua), pb = b.fn(ub);
        const bend = (rand() < 0.5 ? -1 : 1) * range(15, 36);
        const pts = [];
        for (let k = 0; k <= 20; k++) {
          const t = k / 20;
          pts.push({
            x: pa.x + (pb.x - pa.x) * t + side * bend * Math.sin(Math.PI * t),
            z: pa.z + (pb.z - pa.z) * t,
          });
        }
        if (clearance(pts, new Set([a.id, b.id])) > 38) {
          addStreet("connector", pts, range(7.5, 9));
        }
      }
    }
  }

  // Short winding lanes terminate in turning circles.
  const parents = streets.filter(s => s.kind === "major" || s.kind === "connector");
  for (const parent of parents) {
    const attempts = parent.kind === "major" ? (parent.length > 300 ? 2 : 1) : (rand() < 0.35 ? 1 : 0);
    for (let attempt = 0; attempt < attempts; attempt++) {
      for (let trial = 0; trial < 7; trial++) {
        const at = range(45, Math.max(46, parent.length - 40));
        const p = sampleStreet(parent, at);
        const direction = rand() < 0.5 ? -1 : 1;
        // Heading convention: dx = cos(heading), dz = sin(heading).
        let heading = Math.atan2(p.tx * direction, -p.tz * direction);
        const desired = range(65, 115);
        const curvature = (rand() < 0.5 ? -1 : 1) * range(0.002, 0.006);
        const pts = [{ x: p.x, z: p.z }];
        let x = p.x, z = p.z;
        for (let step = 8; step <= desired; step += 8) {
          heading += curvature * 8;
          x += Math.cos(heading) * 8;
          z += Math.sin(heading) * 8;
          if (Math.abs(x) > 480 || z < -mile + 55 || z > 15) break;
          let blocked = false;
          for (const seg of streetHash.query({ minX: x - 40, maxX: x + 40, minZ: z - 40, maxZ: z + 40 })) {
            if (seg.street === parent.id && step < 40) continue;
            if (pointSegmentDistance(x, z, seg) < seg.half + 30) { blocked = true; break; }
          }
          if (blocked) break;
          pts.push({ x, z });
        }
        if ((pts.length - 1) * 8 >= 48) {
          addStreet("lane", pts, range(6, 7.5), { deadEnd: true });
          break;
        }
      }
    }
  }

  const buildings = [];
  const buildingHash = new SpatialHash(40);

  function footprint(b) {
    const parts = [{ lx: 0, lz: 0, w: b.w, d: b.d, main: true, heightScale: 1 }];
    if (b.lshape) parts.push(b.lshape);
    return parts.map(p => {
      const c = toWorld(b, p.lx, p.lz);
      return { ...makeRect(c.x, c.z, p.w, p.d, b.angle), lx: p.lx, lz: p.lz, main: !!p.main, heightScale: p.heightScale };
    });
  }

  function canPlace(b, gap = 1.5) {
    const bounds = unionBounds(b.parts);
    if (bounds.minX < -500 || bounds.maxX > 500 || bounds.minZ < -mile + 38 || bounds.maxZ > 36) return false;
    for (const part of b.parts) {
      for (const seg of streetHash.query(part)) {
        if (rectSegmentDistance(part, seg) < seg.walk + 0.15) return false;
      }
      for (const other of buildingHash.query(expand(part, gap))) {
        for (const op of other.parts) if (rectsOverlap(part, op, gap)) return false;
      }
    }
    return true;
  }

  function placeAlong(street, side) {
    let s = street.kind === "avenue" ? 15 + range(0, 5) : range(8, 17);
    while (s < street.length - 5) {
      const lshape = rand() < 0.2;
      const w = range(13, 29);
      const d = range(13, 27);
      const wingW = lshape ? range(6, 10) : 0;
      const totalW = w + wingW;
      const centerS = s + totalW / 2;
      if (centerS > street.length) break;
      const p = sampleStreet(street, centerS);
      const nx = -p.tz * side, nz = p.tx * side;

      // Local +Z faces the street.
      let angle = Math.atan2(-nx, -nz);
      const variation = rand();
      if (variation < 0.12 && !lshape) angle += range(-0.1, 0.1);

      const wingSide = rand() < 0.5 ? -1 : 1;
      const wingDepth = d * range(0.5, 0.75);
      const wing = lshape ? {
        lx: wingSide * (w + wingW) / 2,
        lz: (d - wingDepth) / 2,
        w: wingW, d: wingDepth,
        heightScale: range(0.5, 0.85),
      } : null;

      // Center the whole footprint (including a wing) on the sampled point.
      const rightX = Math.cos(angle), rightZ = -Math.sin(angle);
      const shift = wing ? -wingSide * wingW / 2 : 0;
      const setback = range(0.3, 2.2);

      const grow = Math.max(0, Math.min(1, -p.z / mile));
      let h = (8 + rand() * 18) + grow * (20 + rand() * 70);
      if (street.kind !== "avenue") h *= range(0.65, 0.95);
      h = Math.max(8, h);

      let placed = false;
      const tries = [0, 1, 2];
      for (const attempt of tries) {
        const scale = attempt === 2 ? 0.75 : 1;
        const push = attempt === 1 ? 2.5 : 0;
        const bw = w * scale, bd = d * scale;
        const offset = street.width / 2 + street.sidewalk + setback + bd / 2 + push;
        // Extra clearance if the building is slightly rotated away from the street tangent.
        const skew = variation < 0.12 && !lshape ? 1.6 : 0;
        const b = {
          id: buildings.length,
          x: p.x + nx * (offset + skew) + rightX * shift * scale,
          z: p.z + nz * (offset + skew) + rightZ * shift * scale,
          w: bw, d: bd, h, angle,
          street: street.id, streetKind: street.kind,
          shade: 0.45 + rand() * 0.4,
          lshape: wing ? { ...wing, lx: wing.lx * scale, lz: wing.lz * scale, w: wing.w * scale, d: wing.d * scale } : null,
          backRow: false,
          enterable: false,
        };
        b.parts = footprint(b);
        Object.assign(b, unionBounds(b.parts));
        if (canPlace(b)) {
          buildings.push(b);
          buildingHash.insert(b, expand(b, 1));
          placed = true;
          break;
        }
      }
      // Smaller steps recover space around corners when a candidate is rejected.
      const gap = rand() < 0.1 ? range(10, 19) : range(2, 6.5);
      s += placed ? totalW + gap : Math.max(8, totalW * 0.55);
    }
  }

  for (const side of [-1, 1]) placeAlong(avenue, side);
  for (const kind of ["major", "connector", "lane"]) {
    for (const street of streets) {
      if (street.kind !== kind) continue;
      for (const side of [-1, 1]) placeAlong(street, side);
    }
  }

  // Fill some of the larger irregular blocks with rear buildings.
  // Keep existing street-facing buildings; overlap tests reject occupied lots.
  const backFill = [];
  for (const street of streets) {
    if (street.kind === "lane") continue;
    for (const side of [-1, 1]) {
      let s = range(20, 45);
      while (s < street.length - 20) {
        const w = range(12, 26), d = range(12, 25);
        const p = sampleStreet(street, s);
        const nx = -p.tz * side, nz = p.tx * side;
        const offset = street.width / 2 + street.sidewalk + range(33, 43) + d / 2;
        const angle = Math.atan2(-nx, -nz) + range(-0.16, 0.16);
        const grow = Math.max(0, Math.min(1, -p.z / mile));
        const b = {
          id: 0, x: p.x + nx * offset, z: p.z + nz * offset,
          w, d, angle,
          h: Math.max(8, ((8 + rand() * 18) + grow * (20 + rand() * 70)) * 0.8),
          street: street.id, streetKind: street.kind,
          shade: 0.45 + rand() * 0.4,
          lshape: null, backRow: true, enterable: false,
        };
        if (rand() < 0.2) {
          const ww = range(5, 8), wd = d * range(0.5, 0.7);
          b.lshape = { lx: (w + ww) / 2, lz: (d - wd) / 2, w: ww, d: wd, heightScale: 0.65 };
        }
        b.parts = footprint(b);
        Object.assign(b, unionBounds(b.parts));
        backFill.push(b);
        s += w + range(8, 20);
      }
    }
  }

  // Limit rear infill so the Quest still has a city-sized, bounded scene.
  const maxBuildings = 900;
  for (let i = backFill.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [backFill[i], backFill[j]] = [backFill[j], backFill[i]];
  }
  for (const b of backFill) {
    if (buildings.length >= maxBuildings) break;
    if (rand() < 0.35) continue;
    if (canPlace(b, 3)) {
      b.id = buildings.length;
      buildings.push(b);
      buildingHash.insert(b, expand(b, 1));
    }
  }

  for (const b of buildings) {
    let nearest = Infinity, junction = null;
    for (const j of intersections) {
      // Cluster hospitals on the same side of the avenue as their junction.
      if (Math.sign(b.x) !== j.side) continue;
      const dist = Math.hypot((b.x - j.x) * 0.85, b.z - j.z);
      if (dist < nearest) { nearest = dist; junction = j; }
    }
    b.junctionDistance = nearest;
    b.junction = junction ? junction.street : -1;
    const roll = rand();
    if (nearest < 72 && roll < 0.82) b.type = "hospital";
    else if (b.streetKind === "avenue") b.type = roll < 0.82 ? "commercial" : "residential";
    else if (b.streetKind === "major" && Math.abs(b.x) < 150) b.type = roll < 0.48 ? "commercial" : "residential";
    else b.type = roll < (b.backRow ? 0.12 : 0.23) ? "commercial" : "residential";
  }

  // Entrance paths join each open doorway to its street and sidewalk.
  function makeEntrance(b) {
    const start = toWorld(b, 0, b.d / 2 - 0.8);
    const street = streets[b.street];
    const front = toWorld(b, 0, b.d / 2);
    let best = Infinity, target = null;
    // Project onto the street centerline.
    for (let i = 1; i < street.points.length; i++) {
      const a = street.points[i - 1], c = street.points[i];
      const vx = c.x - a.x, vz = c.z - a.z;
      const ll = vx * vx + vz * vz;
      const t = Math.max(0, Math.min(1, ((front.x - a.x) * vx + (front.z - a.z) * vz) / ll));
      const q = { x: a.x + vx * t, z: a.z + vz * t };
      const dist = Math.hypot(q.x - front.x, q.z - front.z);
      if (dist < best) { best = dist; target = q; }
    }
    const walk = 1.9;
    return {
      ax: start.x, az: start.z, bx: target.x, bz: target.z,
      half: walk, walk, building: b.id,
      minX: Math.min(start.x, target.x) - walk, maxX: Math.max(start.x, target.x) + walk,
      minZ: Math.min(start.z, target.z) - walk, maxZ: Math.max(start.z, target.z) + walk,
    };
  }

  const candidates = [];
  for (const b of buildings) {
    if (b.backRow || b.w < 18 || b.d < 17) continue;
    const entrance = makeEntrance(b);
    let blocked = false;
    for (const other of buildingHash.query(entrance)) {
      if (other === b) continue;
      for (const p of other.parts) {
        if (rectSegmentDistance(p, entrance) < entrance.walk) { blocked = true; break; }
      }
      if (blocked) break;
    }
    if (!blocked) {
      b.entranceCandidate = entrance;
      candidates.push(b);
    }
  }

  // Ensure a commercial storefront is also available near the start of the avenue.
  const startDistance = b => Math.hypot(b.x, b.z - 18) + (b.z > 5 ? 150 : 0);
  if (!candidates.some(b => b.type === "commercial" && b.streetKind === "avenue" && startDistance(b) < 80)) {
    const starter = candidates
      .filter(b => b.streetKind === "avenue" && b.type === "residential")
      .sort((a, b) => startDistance(a) - startDistance(b))[0];
    if (starter) starter.type = "commercial";
  }

  const targetCount = Math.round(buildings.length * 0.125);
  const selected = [];
  const choose = (b) => {
    if (!b || selected.includes(b)) return;
    selected.push(b);
  };
  // Put all three interior types close to the starting point.
  for (const type of ["commercial", "hospital", "residential"]) {
    const list = candidates.filter(b => b.type === type);
    // Prefer forward-facing views from the starting point, and put the first shop on the avenue.
    const score = b => Math.hypot(b.x, b.z - 18) +
      (b.z > 5 ? 150 : 0) +
      (type === "commercial" && b.streetKind !== "avenue" ? 100 : 0) +
      (type === "residential" && b.streetKind === "avenue" ? 100 : 0);
    list.sort((a, b) => score(a) - score(b));
    choose(list[0]);
  }

  // Allocate quotas by type, then spread selections along the mile.
  const quotas = {};
  for (const type of ["hospital", "residential", "commercial"]) {
    const total = buildings.filter(b => b.type === type).length;
    quotas[type] = Math.max(3, Math.round(targetCount * total / buildings.length));
  }
  while (selected.length < targetCount) {
    let best = null, bestScore = -Infinity;
    for (const b of candidates) {
      if (selected.includes(b)) continue;
      const same = selected.filter(s => s.type === b.type);
      let minDist = Infinity;
      for (const s of same) minDist = Math.min(minDist, Math.hypot(s.x - b.x, s.z - b.z));
      let anyDist = Infinity;
      for (const s of selected) anyDist = Math.min(anyDist, Math.hypot(s.x - b.x, s.z - b.z));
      const deficit = same.length < quotas[b.type] ? 1 : 0;
      const score = deficit * 10000 + Math.min(minDist, 300) + Math.min(anyDist, 100) * 0.6 + rand() * 20;
      // Avoid preferring repeated types when quotas differ.
      const ratioPenalty = same.length / Math.max(1, quotas[b.type]);
      const adjusted = score - ratioPenalty * 180;
      if (adjusted > bestScore) { bestScore = adjusted; best = b; }
    }
    if (!best) break;
    choose(best);
  }

  const entrances = [];
  const entranceHash = new SpatialHash(40);
  for (const b of selected) {
    b.enterable = true;
    b.entrance = b.entranceCandidate;
    b.doorWidth = b.type === "residential" ? 2.6 : b.type === "hospital" ? 3.2 : 3.6;
    b.doorHeight = 3;
    b.floorHeight = 4;
    b.walls = [];
    entrances.push(b.entrance);
    entranceHash.insert(b.entrance);
  }
  for (const b of buildings) delete b.entranceCandidate;

  return { streets, segments, intersections, buildings, streetHash, buildingHash, entrances, entranceHash };
}
