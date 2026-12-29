// Interior plans shared by collision and lazy rendering. Local +Z is the front.
import { toLocal, pointSegmentDistance, circleRect } from "./layout.js";

export const WALL = 0.4;
export const FLOOR_HEIGHT = 4;

function plan(b, decorate) {
  const W = b.w / 2, D = b.d / 2, T = WALL;
  const L = -W + T, R = W - T, B = -D + T, F = D - T;
  const H = FLOOR_HEIGHT;
  const walls = [];
  const items = [];
  const rooms = [];
  const dw = b.doorWidth / 2;
  let seed = (b.id + 1) * 2654435761 >>> 0;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pick = a => a[Math.floor(rnd() * a.length)];

  const box = (x, y, z, w, h, d, color, glow = false) => {
    if (decorate) items.push({ x, y, z, w, h, d, color, glow });
  };
  const solid = (minX, maxX, minZ, maxZ, kind) => {
    if (maxX - minX < 0.001 || maxZ - minZ < 0.001) return;
    walls.push({ minX, maxX, minZ, maxZ, kind });
  };

  // Shell: the only opening is the centered doorway.
  solid(-W, L, -D, D, "exterior");
  solid(R, W, -D, D, "exterior");
  solid(L, R, -D, B, "exterior");
  solid(L, -dw, F, D, "exterior");
  solid(dw, R, F, D, "exterior");

  const palette = {
    hospital: { wall: "#f4f7f5", floor: "#cbd8d8", ceiling: "#e8eeee", trim: "#6fa7a5" },
    residential: { wall: "#c69b70", floor: "#8e5b36", ceiling: "#d8b995", trim: "#684227" },
    commercial: { wall: "#d9d2c4", floor: "#a7a39a", ceiling: "#c7c5bd", trim: "#365f69" },
  }[b.type];

  // A horizontal rectangle from y = 0 to full ground-floor ceiling.
  function wallRect(x1, x2, z1, z2, y1 = 0, y2 = H, collide = true) {
    if (x2 - x1 <= 0.001 || z2 - z1 <= 0.001) return;
    if (collide) solid(x1, x2, z1, z2, "interior");
    box((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2, x2 - x1, y2 - y1, z2 - z1, palette.wall);
    if (collide) {
      const alongX = x2 - x1 > z2 - z1;
      box((x1 + x2) / 2, b.type === "hospital" ? 0.95 : 0.12, (z1 + z2) / 2,
        x2 - x1 + (alongX ? 0 : 0.035), b.type === "hospital" ? 0.14 : 0.24,
        z2 - z1 + (alongX ? 0.035 : 0), palette.trim);
    }
  }

  // Partition along X at a fixed Z, or along Z at a fixed X.
  function partition(axis, fixed, from, to, gaps = [], gapWidth = 2.5) {
    const t = 0.24;
    let cursor = from;
    const segment = (a, c, low, high, collide) => {
      if (axis === "x") wallRect(a, c, fixed - t / 2, fixed + t / 2, low, high, collide);
      else wallRect(fixed - t / 2, fixed + t / 2, a, c, low, high, collide);
    };
    for (const g of [...gaps].sort((a, c) => a - c)) {
      const a = Math.max(from, g - gapWidth / 2), c = Math.min(to, g + gapWidth / 2);
      segment(cursor, a, 0, H, true);
      segment(a, c, 2.8, H, false);
      cursor = c;
    }
    segment(cursor, to, 0, H, true);
  }

  function cross(x, y, z, facing = "z", size = 1) {
    // facing describes which direction the marker faces:
    // z+, z-, x+, x-.
    const vertical = facing[0] === "z";
    if (vertical) {
      box(x, y, z, size * 1.25, size * 1.25, 0.035, "#ffffff", true);
      const sign = facing === "z-" ? -1 : 1;
      box(x, y, z + sign * 0.025, size * 0.85, size * 0.28, 0.035, "#d92323", true);
      box(x, y, z + sign * 0.025, size * 0.28, size * 0.85, 0.035, "#d92323", true);
    } else {
      box(x, y, z, 0.035, size * 1.25, size * 1.25, "#ffffff", true);
      const sign = facing === "x-" ? -1 : 1;
      box(x + sign * 0.025, y, z, 0.035, size * 0.28, size * 0.85, "#d92323", true);
      box(x + sign * 0.025, y, z, 0.035, size * 0.85, size * 0.28, "#d92323", true);
    }
  }

  function furniture(x, z, w, d) {
    solid(x - w / 2, x + w / 2, z - d / 2, z + d / 2, "furniture");
  }

  // --- shells, floors and ceilings ---
  if (decorate) {
    box(0, 0.10, 0, b.w - 0.1, 0.04, b.d - 0.1, palette.floor);
    box(0, H - 0.06, 0, R - L, 0.12, F - B, palette.ceiling);
    const inner = 0.025;
    // Inner linings cover the exterior facade from inside.
    box(L + inner / 2, H / 2, 0, inner, H, F - B, palette.wall);
    box(R - inner / 2, H / 2, 0, inner, H, F - B, palette.wall);
    box(0, H / 2, B + inner / 2, R - L, H, inner, palette.wall);
    box((L - dw) / 2, H / 2, F - inner / 2, -dw - L, H, inner, palette.wall);
    box((R + dw) / 2, H / 2, F - inner / 2, R - dw, H, inner, palette.wall);
    box(0, (H + b.doorHeight) / 2, F - inner / 2, b.doorWidth, H - b.doorHeight, inner, palette.wall);

    for (const side of [-1, 1]) {
      box(side * (W - T - 0.035), b.type === "hospital" ? 0.95 : 0.12, 0,
        0.04, b.type === "hospital" ? 0.14 : 0.24, F - B, palette.trim);
    }
    box(0, b.type === "hospital" ? 0.95 : 0.12, B + 0.035,
      R - L, b.type === "hospital" ? 0.14 : 0.24, 0.04, palette.trim);

    if (b.type === "residential") {
      let row = 0;
      for (let z = B; z < F; z += 0.8, row++) {
        const end = Math.min(F, z + 0.8);
        const shades = ["#8b5835", "#98633c", "#80502f", "#a16b41", "#915c37"];
        let x = L;
        let first = true;
        while (x < R - 0.01) {
          const len = first ? 1.5 + (row % 3) * 0.8 : 3.2;
          const e = Math.min(R, x + len);
          box((x + e) / 2, 0.126, (z + end) / 2, e - x - 0.018, 0.012, end - z - 0.018, pick(shades));
          x = e;
          first = false;
        }
      }
      // Wood wainscoting.
      box(L + 0.04, 0.55, 0, 0.05, 1.1, F - B, "#8d5b37");
      box(R - 0.04, 0.55, 0, 0.05, 1.1, F - B, "#8d5b37");
      box(0, 0.55, B + 0.04, R - L, 1.1, 0.05, "#8d5b37");
    } else if (b.type === "hospital") {
      for (let x = L + 2; x < R; x += 2) box(x, 0.124, 0, 0.025, 0.006, F - B, "#b2c3c3");
      for (let z = B + 2; z < F; z += 2) box(0, 0.124, z, R - L, 0.006, 0.025, "#b2c3c3");
    }
  }

  function light(x, z, w = 0.65, d = 1.8) {
    const color = b.type === "hospital" ? "#e5f6ff" : b.type === "residential" ? "#ffd49a" : "#fff0d5";
    box(x, H - 0.16, z, w + 0.12, 0.08, d + 0.12, "#777b79");
    box(x, H - 0.21, z, w, 0.06, d, color, true);
  }

  function table(x, z, w, d, color = "#79502f", height = 0.85, collide = true) {
    box(x, height - 0.05, z, w, 0.10, d, color);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      box(x + sx * (w / 2 - 0.10), (height - 0.1) / 2, z + sz * (d / 2 - 0.10), 0.09, height - 0.1, 0.09, "#3c3028");
    }
    if (collide) furniture(x, z, w, d);
  }

  function chair(x, z, facing = 1, color = "#42484b") {
    // facing ±1 along Z: backrest is opposite the facing direction.
    box(x, 0.49, z, 0.55, 0.10, 0.55, color);
    box(x, 0.82, z - facing * 0.24, 0.55, 0.62, 0.09, color);
    box(x, 0.24, z, 0.10, 0.46, 0.10, "#292b2d");
    box(x, 0.16, z, 0.48, 0.06, 0.48, "#292b2d");
  }

  function plant(x, z) {
    box(x, 0.38, z, 0.55, 0.50, 0.55, "#9b6240");
    box(x, 0.95, z, 0.12, 0.9, 0.12, "#405b32");
    box(x, 1.25, z, 0.85, 0.65, 0.75, "#4d7040");
    box(x + 0.12, 1.65, z - 0.05, 0.48, 0.55, 0.45, "#5d8050");
    furniture(x, z, 0.55, 0.55);
  }

  if (b.type === "hospital") {
    const C = 2.15; // half-width of central corridor
    const count = b.d >= 23 ? 3 : 2;
    const roomDepth = (F - B) / count;

    box(0, 0.132, 0, C * 2, 0.012, F - B, "#a9c7c5");
    box(-1.65, 0.142, 0, 0.08, 0.01, F - B, "#4c9699");
    box(1.65, 0.142, 0, 0.08, 0.01, F - B, "#4c9699");

    for (const side of [-1, 1]) {
      const cx = side * C;
      for (let i = 0; i < count; i++) {
        const z1 = B + i * roomDepth, z2 = z1 + roomDepth;
        const zm = (z1 + z2) / 2;
        partition("z", cx, z1, z2, [zm], 2.4);
        if (i > 0) {
          if (side < 0) partition("x", z1, L, -C);
          else partition("x", z1, C, R);
        }
        const outer = side < 0 ? L : R;
        const bedX = outer - side * 1.65;
        const bedZ = zm - Math.min(1.25, roomDepth * 0.20);
        // Bed length runs along X; head is against the side wall.
        box(bedX, 0.40, bedZ, 2.25, 0.18, 1.12, "#68767d");
        box(bedX, 0.57, bedZ, 2.20, 0.20, 1.06, "#f3f4ef");
        box(bedX - side * 0.30, 0.70, bedZ, 1.40, 0.09, 1.08, side < 0 ? "#78aabb" : "#83b3ad");
        box(bedX + side * 0.78, 0.73, bedZ, 0.43, 0.14, 0.78, "#ffffff");
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          box(bedX + sx * 0.94, 0.23, bedZ + sz * 0.43, 0.10, 0.30, 0.10, "#343c42");
        }
        box(bedX + side * 1.10, 0.83, bedZ, 0.10, 0.85, 1.15, "#53616a");
        box(bedX - side * 1.10, 0.72, bedZ, 0.10, 0.55, 1.15, "#53616a");
        furniture(bedX, bedZ, 2.25, 1.12);

        // IV stand and bag.
        const ivX = bedX + side * 0.25, ivZ = bedZ - 1.05;
        box(ivX, 0.18, ivZ, 0.65, 0.08, 0.65, "#303a40");
        box(ivX, 1.10, ivZ, 0.055, 1.85, 0.055, "#303a40");
        box(ivX, 1.99, ivZ, 0.055, 0.055, 0.55, "#303a40");
        box(ivX, 1.77, ivZ + 0.22, 0.16, 0.34, 0.10, "#c6e3e5");
        furniture(ivX, ivZ, 0.4, 0.4);

        // Monitor cart and equipment cabinet.
        const monX = bedX - side * 0.15, monZ = bedZ + 1.05;
        box(monX, 0.18, monZ, 0.60, 0.10, 0.60, "#30373c");
        box(monX, 0.73, monZ, 0.12, 1.05, 0.12, "#30373c");
        box(monX, 1.40, monZ, 0.62, 0.48, 0.22, "#293136");
        box(monX, 1.40, monZ + 0.12, 0.48, 0.32, 0.025, "#66d6b0", true);
        box(monX - 0.08, 1.40, monZ + 0.136, 0.26, 0.035, 0.012, "#173f38", true);

        const roomX = (outer + cx) / 2;
        const cabinetZ = z2 - 0.65;
        box(roomX, 0.65, cabinetZ, 1.45, 1.05, 0.65, "#526068");
        box(roomX, 1.20, cabinetZ, 1.55, 0.08, 0.72, "#e5e8e5");
        box(roomX, 0.65, cabinetZ - 0.335, 1.20, 0.035, 0.02, "#aab5b7");
        furniture(roomX, cabinetZ, 1.55, 0.72);
        box(roomX + 0.25, 1.39, cabinetZ, 0.45, 0.30, 0.35, "#30383d");

        cross(outer - side * 0.065, 2.35, zm, side < 0 ? "x+" : "x-", 0.9);
        cross(cx - side * 0.14, 2.15, (z1 + zm - 1.2) / 2, side < 0 ? "x+" : "x-", 0.48);
        light(roomX, zm, 1.8, 0.65);
        rooms.push({ name: "ward", x: (outer + cx) / 2, z: zm });
      }
    }
    for (let z = B + 1.5; z < F; z += 3.5) light(0, z, 0.75, 2.1);
    cross(0, 2.25, B + 0.06, "z+", 1.5);
    // Small wall-mounted corridor benches would narrow the corridor; keep it clear.
    box(-C + 0.48, 0.48, B + 0.7, 0.65, 0.70, 0.9, "#3b454a");
    furniture(-C + 0.48, B + 0.7, 0.65, 0.9);
    rooms.push({ name: "corridor", x: 0, z: 0 });

  } else if (b.type === "residential") {
    // Two apartments share an entrance hall. Each has a living room,
    // kitchen and bedroom; the living room and kitchen also connect directly.
    const hall = 1.65;
    const innerD = F - B;
    const kitchenFront = F - innerD * 0.43;
    const bedroomFront = B + innerD * 0.32;
    const U = W - T;

    partition("z", 0, B, bedroomFront);

    for (const side of [-1, 1]) {
      const X = u => side * u;
      const across = (u1, u2, z, gaps, width) => {
        const a = Math.min(X(u1), X(u2)), c = Math.max(X(u1), X(u2));
        partition("x", z, a, c, gaps.map(X), width);
      };
      const livingZ = (kitchenFront + F) / 2;
      const kitchenZ = (bedroomFront + kitchenFront) / 2;
      const bedZ = (B + bedroomFront) / 2;
      const mid = (hall + U) / 2;
      const bedroomDoor = hall + 1.55;

      partition("z", X(hall), bedroomFront, F, [livingZ, kitchenZ], 2.2);
      across(hall, U, kitchenFront, [mid], 3.0);
      across(0, U, bedroomFront, [bedroomDoor], 2.3);

      // Living room.
      const fabric = side < 0 ? "#87513b" : "#6f7050";
      const sofaU = U - 0.85;
      box(X(mid), 0.145, livingZ, Math.min(4.8, U - hall - 1), 0.025,
        Math.min(3.8, F - kitchenFront - 0.8), side < 0 ? "#a27350" : "#a58257");
      box(X(sofaU), 0.38, livingZ, 1.05, 0.45, 2.65, fabric);
      box(X(sofaU + 0.43), 0.83, livingZ, 0.24, 0.85, 2.65, fabric);
      for (const e of [-1, 1]) {
        box(X(sofaU), 0.65, livingZ + e * 1.22, 1.05, 0.65, 0.22, "#704633");
        box(X(sofaU - 0.06), 0.66, livingZ + e * 0.55, 0.76, 0.15, 1.04, side < 0 ? "#a36648" : "#85865f");
      }
      furniture(X(sofaU), livingZ, 1.05, 2.65);
      table(X(sofaU - 1.75), livingZ, 0.85, 1.35, "#654020", 0.50);

      const tvU = mid + 0.7;
      box(X(tvU), 0.43, F - 0.36, 1.65, 0.58, 0.45, "#684226");
      box(X(tvU), 1.22, F - 0.36, 1.45, 0.88, 0.10, "#252321");
      furniture(X(tvU), F - 0.36, 1.65, 0.45);

      // Armchair near the front of the living room.
      const armU = hall + 1.15, armZ = F - 1.05;
      box(X(armU), 0.38, armZ, 0.9, 0.45, 0.9, "#9a6a43");
      box(X(armU), 0.77, armZ + 0.36, 0.9, 0.75, 0.18, "#8b5835");
      furniture(X(armU), armZ, 0.9, 0.9);

      // Kitchen: counters, stove, sink, refrigerator and dining table.
      const counterU = U - 0.43;
      const fridgeZ = bedroomFront + 0.65;
      box(X(U - 0.52), 1.05, fridgeZ, 0.90, 1.88, 0.82, "#ddd0b8");
      box(X(U - 0.98), 1.28, fridgeZ, 0.025, 0.025, 0.80, "#6d6254");
      box(X(U - 0.99), 0.98, fridgeZ + 0.25, 0.04, 0.38, 0.04, "#4b4035");
      furniture(X(U - 0.52), fridgeZ, 0.90, 0.82);

      const c1 = bedroomFront + 1.15, c2 = kitchenFront - 0.35;
      const cd = c2 - c1, cz = (c1 + c2) / 2;
      box(X(counterU), 0.55, cz, 0.76, 0.86, cd, "#79502e");
      box(X(counterU), 1.02, cz, 0.86, 0.09, cd, "#e0cba9");
      furniture(X(counterU), cz, 0.86, cd);
      box(X(counterU), 1.075, cz + cd * 0.23, 0.48, 0.025, 0.65, "#3e4140");
      for (const e of [-1, 1]) box(X(counterU), 1.095, cz + cd * 0.23 + e * 0.16, 0.25, 0.015, 0.22, "#171919");
      box(X(counterU), 1.08, cz - cd * 0.23, 0.48, 0.03, 0.62, "#aaa9a0");
      box(X(counterU + 0.25), 1.24, cz - cd * 0.23, 0.05, 0.32, 0.05, "#4c4944");
      box(X(counterU + 0.08), 2.25, cz, 0.58, 0.75, cd, "#9b6940");
      for (let z = c1 + 0.45; z < c2; z += 0.75) {
        box(X(counterU - 0.39), 0.57, z, 0.025, 0.70, 0.025, "#4e321e");
      }

      const diningU = mid + 0.15;
      table(X(diningU), kitchenZ, 1.15, 1.45, "#a06c40", 0.80);
      chair(X(diningU), kitchenZ - 1.10, 1, "#6e472c");
      chair(X(diningU), kitchenZ + 1.10, -1, "#6e472c");

      // Bedroom.
      const bedU = U - 1.48;
      box(X(bedU), 0.32, bedZ, 2.35, 0.38, 1.85, "#704626");
      box(X(bedU), 0.57, bedZ, 2.25, 0.22, 1.75, "#ead8ba");
      box(X(bedU - 0.30), 0.71, bedZ, 1.55, 0.10, 1.80, side < 0 ? "#9b503b" : "#536c68");
      for (const e of [-1, 1]) box(X(bedU + 0.80), 0.73, bedZ + e * 0.43, 0.48, 0.14, 0.65, "#f3e6ce");
      box(X(bedU + 1.14), 0.82, bedZ, 0.12, 1.35, 1.95, "#5e3b23");
      furniture(X(bedU), bedZ, 2.35, 1.85);

      box(X(U - 0.40), 0.39, bedZ + 1.35, 0.60, 0.52, 0.50, "#805330");
      box(X(U - 0.40), 0.85, bedZ + 1.35, 0.30, 0.34, 0.30, "#ffdaa2", true);
      furniture(X(U - 0.40), bedZ + 1.35, 0.60, 0.50);

      const wardrobeU = 1.25;
      box(X(wardrobeU), 1.15, B + 0.40, 1.65, 2.05, 0.65, "#7c4e2b");
      box(X(wardrobeU), 1.15, B + 0.735, 0.025, 1.95, 0.02, "#4e301b");
      furniture(X(wardrobeU), B + 0.40, 1.65, 0.65);

      light(X(mid), livingZ, 1.0, 1.0);
      light(X(mid), kitchenZ, 1.3, 0.55);
      light(X(mid), bedZ, 1.0, 1.0);

      box(X(U - 0.075), 2.25, livingZ, 0.05, 1.15, 1.65, "#5e3b23");
      box(X(U - 0.11), 2.25, livingZ, 0.04, 0.95, 1.43, side < 0 ? "#b9784c" : "#799080");

      rooms.push(
        { name: "living room", x: X(hall + 1.1), z: livingZ },
        { name: "kitchen", x: X(hall + 1.1), z: kitchenZ },
        { name: "bedroom", x: X(bedroomDoor), z: bedroomFront - 1.3 },
      );
    }
    partition("x", bedroomFront, -hall, hall);
    for (let z = F - 2; z > bedroomFront; z -= 4.5) light(0, z, 0.8, 1.2);
    box(0, 2.3, bedroomFront + 0.14, 1.3, 1.2, 0.05, "#5e3b23");
    box(0, 2.3, bedroomFront + 0.18, 1.1, 1.0, 0.04, "#c99b60");
    box(0, 0.145, F - 1.3, 1.8, 0.025, 1.3, "#69452d");
  } else {
    // Open retail floor at the front and open office workspace at the back.
    const split = -D * 0.16;
    box(0, 0.132, (split + F) / 2, R - L, 0.012, F - split, "#b7aa94");
    box(0, 0.132, (B + split) / 2, R - L, 0.012, split - B, "#7e8586");

    const products = ["#b6513d", "#d4a348", "#4f8275", "#527b9b", "#c8bda4", "#8e5d78"];
    // Shelf rows parallel to the entrance aisle.
    const shelfStart = split + 2.0;
    const shelfEnd = F - 4.1;
    const shelfLen = shelfEnd - shelfStart;
    const shelfZ = (shelfStart + shelfEnd) / 2;
    const rows = [];
    for (const side of [-1, 1]) {
      rows.push(side * 3.5);
      if (W >= 11.5) rows.push(side * 7.0);
      rows.push(side * (W - T - 0.55));
    }
    for (const x of rows) {
      box(x, 0.22, shelfZ, 0.95, 0.18, shelfLen, "#394b4e");
      box(x, 1.05, shelfZ, 0.10, 1.85, shelfLen, "#4b5d5e");
      for (let level = 0; level < 3; level++) {
        const y = 0.42 + level * 0.65;
        box(x, y, shelfZ, 1.0, 0.08, shelfLen, "#d2c6ae");
        let k = 0;
        for (let z = shelfStart + 0.35; z < shelfEnd - 0.15; z += 0.72, k++) {
          const color = products[(k + level + Math.abs(Math.round(x))) % products.length];
          box(x - 0.26, y + 0.23, z, 0.34, 0.36, 0.43, color);
          box(x + 0.26, y + 0.23, z, 0.34, 0.36, 0.43, products[(k + level + 2) % products.length]);
        }
      }
      furniture(x, shelfZ, 1.0, shelfLen);
    }

    // Checkout counters near the storefront.
    for (const side of [-1, 1]) {
      const x = side * Math.min(W - 3.0, 5.0);
      const z = F - 1.85;
      box(x, 0.60, z, 2.2, 0.96, 0.85, "#365f69");
      box(x, 1.12, z, 2.35, 0.10, 0.98, "#e4d8bf");
      box(x + 0.4, 1.38, z, 0.48, 0.38, 0.32, "#292e30");
      furniture(x, z, 2.35, 0.98);
    }

    // A rear meeting room and short partial partitions define the office zone
    // without closing off the open floor.
    const meetX = R - Math.min(6.0, (R - L) * 0.30);
    const meetZ = B + Math.min(5.0, (split - B) * 0.65);
    partition("z", meetX, B, meetZ);
    partition("x", meetZ, meetX, R, [meetX + 1.45], 2.2);
    table((meetX + R) / 2, (B + meetZ) / 2, 1.6, 2.4, "#7d6046");
    chair((meetX + R) / 2, (B + meetZ) / 2 - 1.65, 1);
    chair((meetX + R) / 2, (B + meetZ) / 2 + 1.65, -1);

    // Partial wall on the left creates a small storage/reception divider.
    partition("x", split, L, L + 4.2);
    partition("x", split, R - 2.8, R);

    // Office desks, keeping a central aisle.
    const deskRows = [B + 2.4];
    if (split - B > 9) deskRows.push(B + 5.6);
    for (const z of deskRows) {
      for (let x = -3.1; x - 1.05 > L + 0.3; x -= 3.5) officeDesk(x, z);
      for (let x = 3.1; x + 1.05 < meetX - 1.0; x += 3.5) officeDesk(x, z);
    }
    function officeDesk(x, z) {
      table(x, z, 2.05, 0.95, "#b19572", 0.80);
      box(x, 1.17, z - 0.20, 0.70, 0.48, 0.07, "#252d31");
      box(x, 1.17, z - 0.155, 0.60, 0.37, 0.02, "#709da7", true);
      box(x, 0.87, z + 0.16, 0.55, 0.035, 0.20, "#3d4142");
      box(x, 0.91, z - 0.20, 0.08, 0.20, 0.08, "#252d31");
      chair(x, z + 1.02, -1, "#36525c");
    }

    // Right side office area in front of the meeting room.
    if (split - meetZ > 3.4) officeDesk((meetX + R) / 2, (split + meetZ) / 2 - 0.3);

    plant(L + 0.65, F - 0.7);
    plant(R - 0.65, F - 0.7);
    for (let x = L + 2.5; x < R; x += 5) {
      for (let z = B + 2.5; z < F; z += 5) light(x, z, 1.8, 0.65);
    }
    rooms.push(
      { name: "store", x: 0, z: F - 2 },
      { name: "office", x: 0, z: B + 4.0 },
      { name: "meeting room", x: meetX + 0.85, z: (B + meetZ) / 2 },
    );
  }

  return { walls, items, rooms };
}

export function initInteriors(city) {
  for (const b of city.buildings) {
    if (b.enterable) b.walls = plan(b, false).walls;
  }
}

export function buildInteriorPlan(b) {
  return plan(b, true);
}

export function insideBuilding(b, x, z, margin = 0) {
  if (x < b.minX - margin || x > b.maxX + margin || z < b.minZ - margin || z > b.maxZ + margin) return false;
  const p = toLocal(b, x, z);
  return Math.abs(p.x) <= b.w / 2 + margin && Math.abs(p.z) <= b.d / 2 + margin;
}

export function onStreet(city, x, z, sidewalks = false) {
  for (const s of city.streetHash.at(x, z)) {
    if (pointSegmentDistance(x, z, s) < (sidewalks ? s.walk : s.half)) return true;
  }
  return false;
}

export function cityHits(city, x, z, player) {
  let walkable = onStreet(city, x, z, true);
  if (!walkable) {
    for (const e of city.entranceHash.at(x, z)) {
      if (pointSegmentDistance(x, z, e) < e.walk) { walkable = true; break; }
    }
  }
  let blocked = false;
  for (const b of city.buildingHash.at(x, z)) {
    if (x < b.minX - player || x > b.maxX + player || z < b.minZ - player || z > b.maxZ + player) continue;
    const p = toLocal(b, x, z);
    if (b.enterable) {
      if (Math.abs(p.x) <= b.w / 2 && Math.abs(p.z) <= b.d / 2) walkable = true;
      for (const wall of b.walls) {
        if (circleRect(p.x, p.z, wall.minX, wall.maxX, wall.minZ, wall.maxZ, player)) {
          blocked = true;
          break;
        }
      }
      for (let i = 1; i < b.parts.length; i++) {
        const part = b.parts[i], q = toLocal(part, x, z);
        if (circleRect(q.x, q.z, -part.w / 2, part.w / 2, -part.d / 2, part.d / 2, player)) blocked = true;
      }
    } else {
      for (const part of b.parts) {
        const q = toLocal(part, x, z);
        if (circleRect(q.x, q.z, -part.w / 2, part.w / 2, -part.d / 2, part.d / 2, player)) {
          blocked = true;
          break;
        }
      }
    }
  }
  return blocked || !walkable;
}
