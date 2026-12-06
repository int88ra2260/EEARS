/**
 * 每一棟的獨立形體。輪廓和樓層高度沿用建物資料。
 * 有照片的地標用自己的形，其餘依樣式分成屋頂、腰線、陽台或基座。
 */
import * as THREE from 'three';

const SPECIAL = {
  圖資大樓: 'library',
  行政大樓: 'admin',
  逸仙館: 'yixian-hall',
  電資大樓: 'ee',
  '海工館 & 通識中心': 'haigong',
  學生活動中心: 'activity',
  藝術大樓: 'arts',
  材料大樓: 'materials',
  國際研究大樓: 'ir',
  社會科學與管理學院: 'social',
  理工學院: 'eng-college',
  海洋資源館: 'marine-res',
  海洋科學學院: 'marine-col',
  理工大樓: 'eng-block',
  化學館: 'chem',
  物理館: 'phys',
  生科館: 'bio',
  中山大學體育館: 'barrel',
  '蔣介石行館（蔣公行館）西灣藝廊': 'hip',
};

function storyOf(look) {
  if (look.levels) return look.height / look.levels;
  return Math.min(look.height, 0.4);
}

function variant(id) {
  return [...String(id)].reduce((sum, char) => (sum + char.charCodeAt(0)) % 5, 0);
}

function footprintBounds(footprint) {
  const xs = footprint.map((point) => point[0]);
  const zs = footprint.map((point) => point[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    cx: (minX + maxX) / 2,
    cz: (minZ + maxZ) / 2,
    width: maxX - minX,
    depth: maxZ - minZ,
  };
}

function insetFootprint(footprint, distance) {
  const cx = footprint.reduce((sum, point) => sum + point[0], 0) / footprint.length;
  const cz = footprint.reduce((sum, point) => sum + point[1], 0) / footprint.length;
  return footprint.map(([x, z]) => {
    const dx = x - cx;
    const dz = z - cz;
    const length = Math.hypot(dx, dz) || 1;
    const next = Math.max(length * 0.4, length - distance);
    return [cx + (dx / length) * next, cz + (dz / length) * next];
  });
}

function extrude(footprint, depth) {
  const shape = new THREE.Shape();
  footprint.forEach(([x, z], index) => {
    const shapeY = -z;
    if (index === 0) shape.moveTo(x, shapeY);
    else shape.lineTo(x, shapeY);
  });
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function lift(geometry, y) {
  geometry.translate(0, y, 0);
  return geometry;
}

function boxGeometry(x, y, z, width, height, depth) {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  geometry.translate(x, y + height / 2, z);
  return geometry;
}

function part(geometry, color, roughness = 0.9, shell = false) {
  return { geometry, color, roughness, shell };
}

function addShelves(parts, footprint, y, thickness, reach, color, options = {}) {
  const { minLength = 0.9, longOnly = false } = options;
  const bounds = footprintBounds(footprint);
  const lengths = footprint.map((point, index) => {
    const next = footprint[(index + 1) % footprint.length];
    return Math.hypot(next[0] - point[0], next[1] - point[1]);
  });
  const longest = Math.max(...lengths);
  footprint.forEach(([x0, z0], index) => {
    const [x1, z1] = footprint[(index + 1) % footprint.length];
    const length = lengths[index];
    if (length < minLength) return;
    if (longOnly && length < longest * 0.72) return;
    let nx = -(z1 - z0) / length;
    let nz = (x1 - x0) / length;
    const midX = (x0 + x1) / 2;
    const midZ = (z0 + z1) / 2;
    if (((bounds.cx - midX) * nx) + ((bounds.cz - midZ) * nz) > 0) {
      nx = -nx;
      nz = -nz;
    }
    const geometry = new THREE.BoxGeometry(length * 0.84, thickness, reach);
    geometry.rotateY(-Math.atan2(z1 - z0, x1 - x0));
    geometry.translate(
      midX + (nx * reach * 0.45),
      y + (thickness / 2),
      midZ + (nz * reach * 0.45),
    );
    parts.push(part(geometry, color, 0.8));
  });
}

function addEdgeRing(parts, footprint, y, height, thickness, color, roughness = 0.84) {
  const boxes = [];
  footprint.forEach(([x0, z0], index) => {
    const [x1, z1] = footprint[(index + 1) % footprint.length];
    const length = Math.hypot(x1 - x0, z1 - z0);
    if (length < 0.12) return;
    const geometry = new THREE.BoxGeometry(length + (thickness * 0.6), height, thickness);
    geometry.rotateY(-Math.atan2(z1 - z0, x1 - x0));
    geometry.translate((x0 + x1) / 2, y + (height / 2), (z0 + z1) / 2);
    boxes.push(geometry);
  });
  if (!boxes.length) return y;
  parts.push(part(mergeGeometries(boxes), color, roughness));
  return y + height;
}

function deckColor(hex) {
  const color = new THREE.Color(hex);
  color.lerp(new THREE.Color('#5c564e'), 0.62);
  color.multiplyScalar(0.9);
  return `#${color.getHexString()}`;
}

function addFlatRoof(parts, building, footprint, y, look, options = {}) {
  const bounds = footprintBounds(footprint);
  const span = Math.max(bounds.width, bounds.depth);
  const overhang = options.overhang ?? (span > 2.4 ? 0.12 : 0.06);
  const parapetH = options.parapet ?? (span < 1.5 ? 0.07 : 0.14);
  const deck = footprint.length <= 24 ? insetFootprint(footprint, -overhang) : footprint;
  parts.push(part(lift(extrude(deck, 0.05), y), deckColor(look.roof), 0.74));
  let top = addEdgeRing(parts, footprint, y + 0.03, parapetH, span < 1.5 ? 0.08 : 0.16, '#f3eee4', 0.8);
  const wantPlant = options.plant !== false && span > 2.2 && footprint.length <= 28;
  if (wantPlant) {
    const side = variant(building.id) % 2 === 0 ? -1 : 1;
    const alongX = bounds.width >= bounds.depth;
    const px = bounds.cx + (alongX ? bounds.width * 0.18 * side : 0);
    const pz = bounds.cz + (alongX ? 0 : bounds.depth * 0.18 * side);
    const pw = Math.min(Math.max(Math.min(bounds.width, bounds.depth) * 0.46, 0.9), 1.9);
    const pd = Math.min(Math.max(pw * 0.58, 0.62), 1.15);
    parts.push(part(boxGeometry(px, y + 0.05, pz, pw, 0.38, pd), '#f7f4ee', 0.82));
    parts.push(part(boxGeometry(px, y + 0.43, pz, pw + 0.1, 0.07, pd + 0.1), deckColor(look.roof), 0.7));
    parts.push(part(boxGeometry(
      px - (pw * 0.22 * side),
      y + 0.05,
      pz + (pd * 0.15),
      0.28,
      0.22,
      0.28,
    ), look.frame, 0.8));
    top = Math.max(top, y + 0.5);
  }
  return top;
}

function addHipTrim(parts, bounds, y, rise, overhang, look, chimney) {
  const x0 = bounds.minX - overhang;
  const x1 = bounds.maxX + overhang;
  const z0 = bounds.minZ - overhang;
  const z1 = bounds.maxZ + overhang;
  const alongZ = bounds.depth + 0.0001 >= bounds.width;
  const ridgeLen = Math.max(0.18, Math.abs((z1 - z0) - (x1 - x0)));
  parts.push(part(boxGeometry(
    bounds.cx,
    y + rise - 0.015,
    bounds.cz,
    alongZ ? 0.1 : ridgeLen,
    0.055,
    alongZ ? ridgeLen : 0.1,
  ), look.frame, 0.72));
  parts.push(part(mergeGeometries([
    boxGeometry(bounds.cx, y - 0.02, z1, (x1 - x0) + 0.06, 0.05, 0.06),
    boxGeometry(bounds.cx, y - 0.02, z0, (x1 - x0) + 0.06, 0.05, 0.06),
    boxGeometry(x0, y - 0.02, bounds.cz, 0.06, 0.05, (z1 - z0) + 0.06),
    boxGeometry(x1, y - 0.02, bounds.cz, 0.06, 0.05, (z1 - z0) + 0.06),
  ]), look.band, 0.8));
  if (chimney) {
    parts.push(part(boxGeometry(
      bounds.cx + (bounds.width * 0.16),
      y + (rise * 0.15),
      bounds.cz - (bounds.depth * 0.1),
      0.14,
      rise * 0.95,
      0.14,
    ), look.wall, 0.84));
    return y + (rise * 1.1);
  }
  return y + rise + 0.04;
}

function shedRoofGeometry(bounds, y, rise) {
  const x0 = bounds.minX - 0.05;
  const x1 = bounds.maxX + 0.05;
  const z0 = bounds.minZ - 0.05;
  const z1 = bounds.maxZ + 0.05;
  const high = y + rise;
  const positions = [
    x0, y, z0, x1, y, z0, x1, high, z1,
    x0, y, z0, x1, high, z1, x0, high, z1,
    x0, y, z0, x0, high, z1, x0, y, z1,
    x1, y, z0, x1, y, z1, x1, high, z1,
  ];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function hipRoofGeometry(bounds, y, rise, overhang) {
  const x0 = bounds.minX - overhang;
  const x1 = bounds.maxX + overhang;
  const z0 = bounds.minZ - overhang;
  const z1 = bounds.maxZ + overhang;
  const spanX = x1 - x0;
  const spanZ = z1 - z0;
  const alongZ = spanZ >= spanX;
  const ridge = Math.max(0, Math.abs(spanZ - spanX) / 2);
  const top = y + rise;
  const ridgeA = alongZ
    ? [bounds.cx, top, bounds.cz - ridge]
    : [bounds.cx - ridge, top, bounds.cz];
  const ridgeB = alongZ
    ? [bounds.cx, top, bounds.cz + ridge]
    : [bounds.cx + ridge, top, bounds.cz];
  const sw = [x0, y, z0];
  const se = [x1, y, z0];
  const ne = [x1, y, z1];
  const nw = [x0, y, z1];
  const positions = [];
  const push = (...points) => points.forEach((point) => positions.push(...point));
  push(sw, se, ridgeA);
  push(ne, nw, ridgeB);
  push(se, ne, ridgeB, se, ridgeB, ridgeA);
  push(nw, sw, ridgeA, nw, ridgeA, ridgeB);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function barrelRoofGeometry(bounds, y, rise) {
  const x0 = bounds.minX - 0.06;
  const x1 = bounds.maxX + 0.06;
  const span = bounds.depth;
  const radius = ((span * span) / (8 * rise)) + (rise / 2);
  const centerY = y + rise - radius;
  const segments = 12;
  const positions = [];
  const push = (...values) => positions.push(...values);
  const point = (t) => {
    const z = bounds.minZ + span * t;
    const dz = z - bounds.cz;
    return [z, centerY + Math.sqrt(Math.max(0, (radius * radius) - (dz * dz)))];
  };
  for (let index = 0; index < segments; index += 1) {
    const [z0, y0] = point(index / segments);
    const [z1, y1] = point((index + 1) / segments);
    push(x0, y0, z0, x1, y0, z0, x1, y1, z1);
    push(x0, y0, z0, x1, y1, z1, x0, y1, z1);
    push(x0, y, bounds.cz, x0, y0, z0, x0, y1, z1);
    push(x1, y, bounds.cz, x1, y1, z1, x1, y0, z0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function buildLibrary(building, look) {
  const height = look.height;
  const bounds = footprintBounds(building.footprint);
  const parts = [
    part(extrude(building.footprint, height), look.wall),
    part(
      boxGeometry(
      bounds.cx + (bounds.width * ((variant(building.id) - 2) * 0.08)),
      height,
      bounds.cz,
      bounds.width * 0.42,
      0.4,
      bounds.depth * 0.32,
    ),
      look.band,
      0.84,
    ),
  ];
  const pier = 0.26;
  [
    [bounds.minX, bounds.minZ],
    [bounds.maxX, bounds.minZ],
    [bounds.maxX, bounds.maxZ],
    [bounds.minX, bounds.maxZ],
  ].forEach(([x, z]) => {
    parts.push(part(
      boxGeometry(
        x + (x < bounds.cx ? -0.05 : 0.05),
        0,
        z + (z < bounds.cz ? -0.05 : 0.05),
        pier,
        height + 0.1,
        pier,
      ),
      look.frame,
      0.8,
    ));
  });
  const levels = Math.max(1, Math.round(height / look.floor));
  for (let level = 1; level < levels; level += 1) {
    const y = (level * look.floor) - 0.025;
    parts.push(
      part(boxGeometry(bounds.cx, y, bounds.minZ - 0.03, bounds.width * 0.78, 0.04, 0.06), look.band, 0.78),
      part(boxGeometry(bounds.cx, y, bounds.maxZ + 0.03, bounds.width * 0.78, 0.04, 0.06), look.band, 0.78),
      part(boxGeometry(bounds.minX - 0.03, y, bounds.cz, 0.06, 0.04, bounds.depth * 0.72), look.band, 0.78),
      part(boxGeometry(bounds.maxX + 0.03, y, bounds.cz, 0.06, 0.04, bounds.depth * 0.72), look.band, 0.78),
    );
  }
  addFlatRoof(parts, building, building.footprint, height - 0.02, look, { plant: false });
  return { parts, crown: height + 0.4 };
}

function buildCourt(building, look) {
  const height = look.height;
  const story = storyOf(look);
  const podium = Math.min(story * 1.25, height * 0.38);
  if (building.footprint.length > 6 || height - podium < story * 0.8) return buildBanded(building, look);
  const upper = insetFootprint(building.footprint, 0.18);
  const parts = [
    part(extrude(building.footprint, podium), look.band, 0.82),
    part(lift(extrude(upper, height - podium), podium), look.wall),
  ];
  const levels = Math.round(height / story);
  for (let level = 2; level < levels; level += 1) {
    parts.push(part(
      lift(extrude(insetFootprint(building.footprint, 0.06), 0.05), level * story),
      look.band,
      0.78,
    ));
  }
  const top = addFlatRoof(parts, building, upper, height - 0.03, look);
  return { parts, crown: Math.max(height, top) };
}

function buildBanded(building, look, options = {}) {
  const height = look.height;
  const story = storyOf(look);
  const parts = [part(extrude(building.footprint, height), look.wall)];
  const top = addFlatRoof(parts, building, building.footprint, height - 0.02, look, options);
  const levels = Math.max(1, Math.round(height / story));
  for (let level = 1; level < levels; level += 1) {
    addShelves(parts, building.footprint, (level * story) - 0.03, 0.045, 0.08, look.band, { minLength: 1.1 });
  }
  return { parts, crown: Math.max(height, top) };
}

function buildSpine(building, look) {
  const model = buildBanded(building, look, { plant: false });
  const bounds = footprintBounds(building.footprint);
  if (building.footprint.length <= 6) {
    const alongX = bounds.width >= bounds.depth;
    model.parts.push(part(boxGeometry(
      bounds.cx,
      look.height,
      bounds.cz,
      alongX ? bounds.width * 0.7 : Math.min(bounds.width * 0.34, 0.8),
      0.16,
      alongX ? Math.min(bounds.depth * 0.34, 0.8) : bounds.depth * 0.7,
    ), look.frame, 0.84));
    model.crown = Math.max(model.crown, look.height + 0.16);
  }
  return model;
}

function buildBalcony(building, look) {
  const height = look.height;
  const story = storyOf(look);
  const parts = [part(extrude(building.footprint, height), look.wall)];
  const top = addFlatRoof(parts, building, building.footprint, height - 0.02, look);
  const levels = Math.max(1, Math.round(height / story));
  for (let level = 1; level < levels; level += 1) {
    addShelves(parts, building.footprint, (level * story) - 0.02, 0.045, 0.16, look.band, {
      longOnly: true,
      minLength: 1.2,
    });
  }
  return { parts, crown: Math.max(height, top) };
}

function buildStep(building, look) {
  const height = look.height;
  const story = storyOf(look);
  if (building.footprint.length > 8) {
    const banded = buildBanded(building, look, { plant: false });
    const bounds = footprintBounds(building.footprint);
    banded.parts.push(part(boxGeometry(
      bounds.cx,
      height,
      bounds.cz,
      Math.min(bounds.width * 0.34, 1.2),
      0.22,
      Math.min(bounds.depth * 0.34, 1.2),
    ), look.frame, 0.82));
    banded.crown = Math.max(banded.crown, height + 0.22);
    return banded;
  }
  const cap = Math.min(story, height * 0.3);
  const upper = insetFootprint(building.footprint, 0.16);
  const parts = [
    part(extrude(building.footprint, height - cap), look.wall),
    part(lift(extrude(upper, cap), height - cap), look.wall),
  ];
  const roofTop = addFlatRoof(parts, building, upper, height - 0.02, look, { plant: false, overhang: 0.04 });
  const bounds = footprintBounds(building.footprint);
  const side = variant(building.id) % 2 === 0 ? -1 : 1;
  const alongX = bounds.width >= bounds.depth;
  parts.push(part(boxGeometry(
    bounds.cx + (alongX ? bounds.width * 0.22 * side : 0),
    height,
    bounds.cz + (alongX ? 0 : bounds.depth * 0.22 * side),
    Math.min(bounds.width * 0.32, 1.1),
    0.22,
    Math.min(bounds.depth * 0.32, 1.1),
  ), look.frame, 0.82));
  return { parts, crown: Math.max(height + 0.22, roofTop) };
}

function buildShed(building, look) {
  const height = look.height;
  const wall = Math.max(0.12, height * 0.62);
  const bounds = footprintBounds(building.footprint);
  const rise = height - wall;
  const parts = [
    part(extrude(building.footprint, wall), look.wall, 0.9),
    part(shedRoofGeometry(bounds, wall, rise), look.roof, 0.8, true),
    part(boxGeometry(bounds.cx, wall + rise - 0.02, bounds.maxZ + 0.06, bounds.width + 0.16, 0.06, 0.07), look.frame, 0.78),
    part(boxGeometry(bounds.cx, wall - 0.01, bounds.minZ - 0.05, bounds.width + 0.16, 0.045, 0.06), look.band, 0.8),
  ];
  return { parts, crown: height + 0.04 };
}

function buildCrate(building, look) {
  const height = look.height;
  const parts = [part(extrude(building.footprint, height), look.wall, 0.8)];
  addShelves(parts, building.footprint, height * 0.55, 0.05, 0.07, look.band, { minLength: 0.4 });
  const top = addFlatRoof(parts, building, building.footprint, height - 0.02, look, {
    plant: false,
    parapet: 0.04,
    overhang: 0.03,
  });
  return { parts, crown: Math.max(height, top) };
}

function buildCanopy(building, look) {
  const height = look.height;
  const wall = Math.max(0.16, height * 0.7);
  const brim = insetFootprint(building.footprint, -0.08);
  const thickness = Math.max(0.08, height - wall);
  const parts = [
    part(extrude(building.footprint, wall), look.wall, 0.84),
    part(lift(extrude(insetFootprint(building.footprint, -0.12), 0.05), wall), look.band, 0.75),
    part(lift(extrude(brim, thickness), wall), look.roof),
  ];
  const top = addEdgeRing(parts, brim, wall + thickness - 0.01, 0.045, 0.05, look.frame, 0.78);
  return { parts, crown: Math.max(height, top) };
}

function buildYixian(building, look) {
  const height = look.height;
  const story = look.height / (look.levels || 4);
  const bounds = footprintBounds(building.footprint);
  const parts = [
    part(lift(extrude(building.footprint, height - story), story), look.wall),
    part(lift(extrude(insetFootprint(building.footprint, -0.1), 0.07), story - 0.02), look.band, 0.8),
  ];
  const roofTop = addFlatRoof(parts, building, building.footprint, height - 0.02, look, { plant: false });
  building.footprint.forEach(([x0, z0], index) => {
    const [x1, z1] = building.footprint[(index + 1) % building.footprint.length];
    const length = Math.hypot(x1 - x0, z1 - z0);
    if (length < 1.6) return;
    const count = Math.max(4, Math.round(length / 0.7));
    for (let step = 0; step < count; step += 1) {
      const t = (step + 0.5) / count;
      let x = x0 + ((x1 - x0) * t);
      let z = z0 + ((z1 - z0) * t);
      const dx = bounds.cx - x;
      const dz = bounds.cz - z;
      const dist = Math.hypot(dx, dz) || 1;
      x += (dx / dist) * 0.16;
      z += (dz / dist) * 0.16;
      parts.push(part(boxGeometry(x, 0, z, 0.16, story, 0.16), look.frame, 0.8));
    }
  });
  return { parts, crown: Math.max(height, roofTop) };
}

function buildGym(building, look) {
  const wall = look.height * 0.62;
  const rise = look.height - wall;
  const bounds = footprintBounds(building.footprint);
  return {
    parts: [
      part(extrude(building.footprint, wall), look.wall),
      part(barrelRoofGeometry(bounds, wall, rise), look.roof, 0.72, true),
      part(boxGeometry(bounds.cx, wall + rise - 0.03, bounds.cz, bounds.width + 0.16, 0.05, 0.1), look.frame, 0.7),
      part(boxGeometry(bounds.cx, wall - 0.015, bounds.minZ - 0.07, bounds.width + 0.14, 0.05, 0.06), look.band, 0.8),
      part(boxGeometry(bounds.cx, wall - 0.015, bounds.maxZ + 0.07, bounds.width + 0.14, 0.05, 0.06), look.band, 0.8),
    ],
    crown: look.height + 0.02,
  };
}

function buildVilla(building, look) {
  const wall = look.height;
  const bounds = footprintBounds(building.footprint);
  const rise = Math.min(0.46, Math.max(0.3, Math.min(bounds.width, bounds.depth) * 0.22));
  const parts = [
    part(extrude(building.footprint, wall), look.wall, 0.86),
    part(hipRoofGeometry(bounds, wall, rise, 0.12), look.roof, 0.74, true),
  ];
  const chimney = look.kind === 'villa' || look.kind === 'school';
  const top = addHipTrim(parts, bounds, wall, rise, 0.12, look, chimney);
  return { parts, crown: top };
}

function outwardOf(x0, z0, x1, z1, cx, cz) {
  const length = Math.hypot(x1 - x0, z1 - z0) || 1;
  let nx = -(z1 - z0) / length;
  let nz = (x1 - x0) / length;
  const midX = (x0 + x1) / 2;
  const midZ = (z0 + z1) / 2;
  if (((cx - midX) * nx) + ((cz - midZ) * nz) > 0) {
    nx = -nx;
    nz = -nz;
  }
  return { length, nx, nz };
}

function facadeBox(width, height, depth, x, y, z, nx, nz) {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  geometry.rotateY(Math.atan2(nx, nz));
  geometry.translate(x + (nx * depth * 0.5), y + (height * 0.5), z + (nz * depth * 0.5));
  return geometry;
}

function mergeGeometries(geometries) {
  if (geometries.length === 1) return geometries[0];
  const positions = [];
  const indices = [];
  let offset = 0;
  geometries.forEach((geometry) => {
    const position = geometry.getAttribute('position');
    for (let index = 0; index < position.count; index += 1) {
      positions.push(position.getX(index), position.getY(index), position.getZ(index));
    }
    const indexAttr = geometry.getIndex();
    for (let index = 0; index < indexAttr.count; index += 1) {
      indices.push(indexAttr.getX(index) + offset);
    }
    offset += position.count;
    geometry.dispose();
  });
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setIndex(indices);
  merged.computeVertexNormals();
  return merged;
}

function buildLibraryModel(building, look) {
  const height = look.height;
  const story = height / (look.levels || 11);
  const body = height - (story * 0.82);
  const bounds = footprintBounds(building.footprint);
  const parts = [
    part(extrude(building.footprint, body), look.wall),
    part(lift(extrude(insetFootprint(building.footprint, 0.16), story * 0.55), body), look.wall),
  ];
  const piers = [];
  const windows = [];
  const entrances = [];
  building.footprint.forEach(([x0, z0], index) => {
    const [x1, z1] = building.footprint[(index + 1) % building.footprint.length];
    const { length, nx, nz } = outwardOf(x0, z0, x1, z1, bounds.cx, bounds.cz);
    if (length < 2.4) return;
    const bays = Math.max(2, Math.round(length / (length > 5 ? 1.32 : 1.22)));
    const pointAt = (t) => [x0 + ((x1 - x0) * t), z0 + ((z1 - z0) * t)];
    const seenPiers = [];
    const placePier = (x, z) => {
      if (seenPiers.some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.22)) return;
      seenPiers.push([x, z]);
      piers.push(facadeBox(0.22, height + 0.04, 0.16, x, 0, z, nx, nz));
    };
    for (let bay = 0; bay <= bays; bay += 1) {
      const [x, z] = pointAt(bay / bays);
      placePier(x, z);
    }
    for (let bay = 0; bay < bays; bay += 1) {
      const [startX, startZ] = pointAt((bay + 0.16) / bays);
      const [endX, endZ] = pointAt((bay + 0.84) / bays);
      const span = Math.hypot(endX - startX, endZ - startZ);
      const openings = span > 0.7 ? 2 : 1;
      const centerBay = length < 5 && bay === Math.floor(bays / 2);
      if (centerBay) {
        const [doorX, doorZ] = pointAt((bay + 0.5) / bays);
        entrances.push(facadeBox(0.68, 0.3, 0.045, doorX, 0.02, doorZ, nx, nz));
      }
      for (let opening = 0; opening < openings; opening += 1) {
        const t = (opening + 0.5) / openings;
        const x = startX + ((endX - startX) * t);
        const z = startZ + ((endZ - startZ) * t);
        for (let level = centerBay ? 1 : 0; level < 10; level += 1) {
          windows.push(facadeBox(0.12, 0.13, 0.04, x, (level * story) + 0.12, z, nx, nz));
        }
      }
    }
  });
  if (piers.length) parts.push(part(mergeGeometries(piers), look.frame, 0.76));
  if (windows.length) parts.push(part(mergeGeometries(windows), look.glass, 0.42));
  if (entrances.length) parts.push(part(mergeGeometries(entrances), '#1b2428', 0.4));
  addEdgeRing(parts, building.footprint, body - 0.02, 0.08, 0.1, look.frame, 0.74);
  const brim = insetFootprint(building.footprint, -0.06);
  const roofTop = addFlatRoof(parts, building, brim, height - 0.04, look, { overhang: 0.04 });
  return { parts, crown: Math.max(height + 0.04, roofTop) };
}

function buildAdminModel(building, look) {
  const height = look.height;
  const story = height / (look.levels || 7);
  const bounds = footprintBounds(building.footprint);
  const shaftTop = height - story;
  const centerWidth = bounds.width * 0.4;
  const projection = 0.36;
  const frontZ = bounds.maxZ;
  const parts = [
    part(extrude(building.footprint, story), look.wall),
    part(lift(extrude(building.footprint, shaftTop - story), story), look.wall),
    part(lift(extrude(insetFootprint(building.footprint, 0.1), story * 0.7), shaftTop), look.wall),
    part(facadeBox(centerWidth, shaftTop - story, projection, bounds.cx, story, frontZ, 0, 1), look.wall),
    part(facadeBox(0.86, story * 0.7, 0.06, bounds.cx, 0.04, frontZ - 0.2, 0, 1), '#1b2428', 0.4),
  ];
  const columns = [];
  const bands = [];
  const windows = [];
  const placeColumns = (z, x0, x1) => {
    const span = Math.max(x1 - x0, 0.3);
    const count = Math.max(2, Math.round(span / 0.58));
    for (let index = 0; index < count; index += 1) {
      const x = x0 + (((index + 0.5) * span) / count);
      columns.push(facadeBox(0.15, story * 0.96, 0.15, x, 0, z, 0, 1));
    }
  };
  const half = centerWidth / 2;
  placeColumns(frontZ, bounds.minX + 0.2, bounds.cx - half - 0.05);
  placeColumns(frontZ, bounds.cx + half + 0.05, bounds.maxX - 0.2);
  placeColumns(frontZ + projection - 0.04, bounds.cx - half + 0.12, bounds.cx + half - 0.12);
  const sideCount = Math.max(3, Math.round(bounds.depth / 0.85));
  for (let index = 0; index < sideCount; index += 1) {
    const z = bounds.minZ + (((index + 0.5) * bounds.depth) / sideCount);
    columns.push(facadeBox(0.14, story * 0.96, 0.14, bounds.minX, 0, z, -1, 0));
    columns.push(facadeBox(0.14, story * 0.96, 0.14, bounds.maxX, 0, z, 1, 0));
  }
  for (let level = 1; level <= 6; level += 1) {
    const y = (level * story) - 0.02;
    bands.push(facadeBox(bounds.width * 0.28, 0.05, 0.06, bounds.minX + (bounds.width * 0.16), y, frontZ, 0, 1));
    bands.push(facadeBox(bounds.width * 0.28, 0.05, 0.06, bounds.maxX - (bounds.width * 0.16), y, frontZ, 0, 1));
    if (level <= 5) {
      bands.push(facadeBox(centerWidth + 0.08, 0.055, 0.06, bounds.cx, y, frontZ + projection, 0, 1));
    }
    bands.push(facadeBox(bounds.depth * 0.84, 0.045, 0.055, bounds.minX, y, bounds.cz, -1, 0));
    bands.push(facadeBox(bounds.depth * 0.84, 0.045, 0.055, bounds.maxX, y, bounds.cz, 1, 0));
  }
  const windowCols = 4;
  for (let column = 0; column < windowCols; column += 1) {
    const x = bounds.cx + ((column - ((windowCols - 1) / 2)) * ((centerWidth * 0.7) / windowCols));
    for (let level = 1; level <= 5; level += 1) {
      windows.push(facadeBox(0.15, 0.15, 0.04, x, (level * story) + 0.08, frontZ + projection, 0, 1));
    }
  }
  for (let fin = 0; fin < windowCols - 1; fin += 1) {
    const x = bounds.cx + ((fin + 0.5 - ((windowCols - 1) / 2)) * ((centerWidth * 0.7) / windowCols));
    columns.push(facadeBox(0.04, (shaftTop - story) * 0.9, 0.05, x, story + 0.04, frontZ + projection, 0, 1));
  }
  [-1, 1].forEach((side) => {
    const x = bounds.cx + (side * bounds.width * 0.32);
    for (let level = 2; level <= 5; level += 1) {
      windows.push(facadeBox(0.13, 0.12, 0.035, x, (level * story) + 0.1, frontZ, 0, 1));
    }
  });
  parts.push(part(mergeGeometries(columns), look.frame, 0.78));
  parts.push(part(mergeGeometries(bands), look.band, 0.74));
  parts.push(part(mergeGeometries(windows), look.glass, 0.42));
  parts.push(part(facadeBox(2.1, 0.05, 0.55, bounds.cx, 0, frontZ, 0, 1), '#e7e0d4', 0.9));
  parts.push(part(facadeBox(1.55, 0.05, 0.3, bounds.cx, 0.05, frontZ, 0, 1), '#f7f4ee', 0.86));
  const brim = insetFootprint(building.footprint, -0.05);
  const roofTop = addFlatRoof(parts, building, brim, height - 0.03, look, { overhang: 0.04 });
  return { parts, crown: Math.max(height + 0.04, roofTop) };
}

function eachEdge(footprint, minLength, visitor) {
  const bounds = footprintBounds(footprint);
  footprint.forEach(([x0, z0], index) => {
    const [x1, z1] = footprint[(index + 1) % footprint.length];
    const face = outwardOf(x0, z0, x1, z1, bounds.cx, bounds.cz);
    if (face.length < minLength) return;
    visitor({
      x0, z0, x1, z1, ...face,
    });
  });
}

function edgePoint(edge, t) {
  return [
    edge.x0 + ((edge.x1 - edge.x0) * t),
    edge.z0 + ((edge.z1 - edge.z0) * t),
  ];
}

function pushAlong(target, edge, t, y, width, height, depth) {
  const [x, z] = edgePoint(edge, t);
  target.push(facadeBox(width, height, depth, x, y, z, edge.nx, edge.nz));
}

function longestEdge(footprint) {
  let best = null;
  eachEdge(footprint, 0, (edge) => {
    if (!best || edge.length > best.length) best = edge;
  });
  return best;
}

function addPunched(target, edge, floors, story, y0, width, windowHeight, spacing) {
  const count = Math.min(18, Math.max(2, Math.round(edge.length / spacing)));
  for (let index = 0; index < count; index += 1) {
    const t = (index + 0.5) / count;
    for (let level = 0; level < floors; level += 1) {
      pushAlong(target, edge, t, y0 + (level * story), width, windowHeight, 0.04);
    }
  }
}

function addRibbon(target, edge, floors, story, y0) {
  for (let level = 0; level < floors; level += 1) {
    pushAlong(target, edge, 0.5, y0 + (level * story), edge.length * 0.78, 0.1, 0.045);
  }
}

function roundPost(radius, height, x, y, z) {
  const geometry = new THREE.CylinderGeometry(radius, radius * 1.05, height, 8);
  geometry.translate(x, y + (height / 2), z);
  return geometry;
}

function wallFan(radius, x, y, z, nx, nz, offset) {
  const geometry = new THREE.CircleGeometry(radius, 18, 0, Math.PI);
  geometry.rotateY(Math.atan2(nx, nz));
  geometry.translate(x + (nx * offset), y, z + (nz * offset));
  return geometry;
}

function wallArch(inner, outer, x, y, z, nx, nz, offset) {
  const geometry = new THREE.RingGeometry(inner, outer, 20, 1, 0, Math.PI);
  geometry.rotateY(Math.atan2(nx, nz));
  geometry.translate(x + (nx * offset), y, z + (nz * offset));
  return geometry;
}

function buildYixianHall(building, look) {
  const height = look.height;
  const story = height / (look.levels || 4);
  const porch = story * 1.15;
  const inner = insetFootprint(building.footprint, 0.34);
  const parts = [
    part(extrude(inner, porch), look.wall),
    part(lift(extrude(building.footprint, height - porch), porch), look.wall),
    part(lift(extrude(insetFootprint(building.footprint, -0.1), 0.08), porch - 0.08), look.frame, 0.7),
  ];
  addEdgeRing(parts, building.footprint, height - 0.12, 0.045, 0.07, look.band, 0.8);
  const roofTop = addFlatRoof(parts, building, building.footprint, height - 0.03, look, {
    plant: false,
    overhang: 0.06,
  });
  const columns = [];
  const windows = [];
  const shade = [];
  let front = null;
  let back = null;
  eachEdge(building.footprint, 2, (edge) => {
    const midZ = (edge.z0 + edge.z1) / 2;
    if (!front || midZ < front.midZ) front = { ...edge, midZ };
    if (!back || midZ > back.midZ) back = { ...edge, midZ };
  });
  eachEdge(building.footprint, 2, (edge) => {
    const isFront = front && edge.x0 === front.x0 && edge.z0 === front.z0;
    const count = Math.max(5, Math.round(edge.length / (isFront ? 0.78 : 0.95)));
    for (let index = 0; index < count; index += 1) {
      const t = (index + 0.5) / count;
      if (isFront && t > 0.36 && t < 0.64) continue;
      const [x, z] = edgePoint(edge, t);
      const px = x + (edge.nx * 0.05);
      const pz = z + (edge.nz * 0.05);
      columns.push(roundPost(0.09, porch - 0.06, px, 0, pz));
      columns.push(roundPost(0.13, 0.04, px, porch - 0.1, pz));
      columns.push(roundPost(0.12, 0.035, px, 0, pz));
      if (!(isFront && t > 0.3 && t < 0.7)) {
        pushAlong(shade, edge, t, 0.05, 0.32, porch * 0.62, 0.04);
      }
    }
    if (!isFront) {
      pushAlong(windows, edge, 0.5, height - 0.34, edge.length * 0.62, 0.045, 0.03);
    }
  });
  if (front) {
    const [doorX, doorZ] = edgePoint(front, 0.5);
    pushAlong(shade, front, 0.5, 0.04, 0.72, porch * 0.55, 0.05);
    [
      [3.3, 0.62],
      [2.7, 0.42],
      [2.15, 0.24],
    ].forEach(([width, depth], index) => {
      parts.push(part(
        facadeBox(width, 0.045, depth, doorX, index * 0.045, doorZ, front.nx, front.nz),
        index === 2 ? '#f7f4ee' : '#e7e0d4',
        0.88,
      ));
    });
    const archY = porch + 0.1;
    parts.push(part(wallFan(0.52, doorX, archY, doorZ, front.nx, front.nz, 0.03), '#8a4036', 0.86));
    parts.push(part(wallArch(0.52, 0.64, doorX, archY, doorZ, front.nx, front.nz, 0.05), look.frame, 0.74));
    pushAlong(columns, front, 0.5, porch + 0.02, front.length * 0.42, 0.06, 0.12);
    [-0.16, 0, 0.16].forEach((shift) => {
      const t = 0.5 + (shift / front.length);
      const [x, z] = edgePoint(front, t);
      columns.push(roundPost(0.035, 0.1, x + (front.nx * 0.1), porch + 0.02, z + (front.nz * 0.1)));
    });
  }
  if (back) {
    const [doorX, doorZ] = edgePoint(back, 0.5);
    [
      [1.7, 0.4],
      [1.25, 0.2],
    ].forEach(([width, depth], index) => {
      parts.push(part(
        facadeBox(width, 0.04, depth, doorX, index * 0.04, doorZ, back.nx, back.nz),
        '#e7e0d4',
        0.88,
      ));
    });
  }
  if (columns.length) parts.push(part(mergeGeometries(columns), look.frame, 0.72));
  if (shade.length) parts.push(part(mergeGeometries(shade), '#1b2428', 0.55));
  if (windows.length) parts.push(part(mergeGeometries(windows), look.glass, 0.42));
  return { parts, crown: Math.max(height, roofTop) };
}

function buildMass(building, look, spec) {
  const height = look.height;
  const levels = look.levels || 4;
  const story = height / levels;
  const floors = Math.max(1, levels - (spec.podium ? 1 : 0) - (spec.recess ? 1 : 0));
  const simple = building.footprint.length <= 10;
  const parts = [];
  if (spec.podium) {
    parts.push(part(extrude(building.footprint, story), look.band, 0.82));
    const upper = simple ? insetFootprint(building.footprint, 0.1) : building.footprint;
    parts.push(part(lift(extrude(upper, story * floors), story), look.wall));
  } else {
    const body = spec.recess ? height - (story * 0.7) : height;
    parts.push(part(extrude(building.footprint, body), look.wall));
    if (spec.recess && simple) {
      parts.push(part(lift(extrude(insetFootprint(building.footprint, 0.12), height - body), body), look.wall));
    }
  }
  const roofPrint = spec.recess && simple
    ? insetFootprint(building.footprint, 0.12)
    : building.footprint;
  const roofTop = addFlatRoof(parts, building, roofPrint, height - 0.02, look, {
    overhang: spec.eave ? Math.abs(spec.eave) : 0.06,
    plant: !spec.lantern,
  });
  const windows = [];
  const bands = [];
  const columns = [];
  const y0 = (spec.podium ? story : 0) + (story * 0.2);
  eachEdge(building.footprint, spec.minEdge || 2.2, (edge) => {
    if (spec.ribbon) addRibbon(bands, edge, floors, story, y0);
    if (spec.punched) {
      addPunched(
        windows,
        edge,
        floors,
        story,
        y0,
        spec.windowWidth || 0.14,
        spec.windowHeight || 0.12,
        spec.spacing || 0.7,
      );
    }
  });
  const edge = longestEdge(building.footprint);
  if (spec.core && edge) pushAlong(columns, edge, spec.coreAt || 0.14, 0, 0.7, height + 0.16, 0.28);
  if (spec.canopy && edge) {
    pushAlong(bands, edge, 0.5, story * 0.82, Math.min(edge.length * 0.24, 1.5), 0.05, 0.28);
  }
  if (spec.slot && edge) pushAlong(windows, edge, 0.32, story * 0.35, 0.2, height * 0.58, 0.04);
  if (spec.gallery && edge) {
    pushAlong(windows, edge, 0.5, story, Math.min(edge.length * 0.2, 1.5), height * 0.4, 0.04);
    pushAlong(columns, edge, 0.4, story * 0.8, 0.06, height * 0.46, 0.06);
    pushAlong(columns, edge, 0.6, story * 0.8, 0.06, height * 0.46, 0.06);
  }
  if (spec.lantern) {
    const bounds = footprintBounds(building.footprint);
    parts.push(part(boxGeometry(bounds.cx, height, bounds.cz, 0.72, 0.22, 0.48), look.frame, 0.8));
  }
  if (columns.length) parts.push(part(mergeGeometries(columns), look.frame, 0.78));
  if (bands.length) parts.push(part(mergeGeometries(bands), look.band, 0.76));
  if (windows.length) parts.push(part(mergeGeometries(windows), look.glass, 0.42));
  return { parts, crown: Math.max(height + (spec.core || spec.lantern ? 0.2 : 0.04), roofTop) };
}

function buildEe(building, look) {
  return buildMass(building, look, {
    punched: true, recess: true, core: true, spacing: 0.62, windowWidth: 0.12, windowHeight: 0.15, minEdge: 3,
  });
}

function buildHaigong(building, look) {
  const height = look.height;
  const story = height / (look.levels || 6);
  const parts = [
    part(extrude(building.footprint, story), '#8d4638', 0.88),
    part(lift(extrude(insetFootprint(building.footprint, 0.08), height - story), story), look.wall),
  ];
  const windows = [];
  eachEdge(building.footprint, 1.6, (edge) => {
    addPunched(windows, edge, 5, story, story + (story * 0.22), 0.11, 0.16, 0.55);
  });
  const core = [];
  const edge = longestEdge(building.footprint);
  if (edge) pushAlong(core, edge, 0.12, 0, 0.55, height + 0.18, 0.42);
  if (windows.length) parts.push(part(mergeGeometries(windows), look.glass, 0.42));
  if (core.length) parts.push(part(mergeGeometries(core), look.frame, 0.8));
  const roofTop = addFlatRoof(parts, building, building.footprint, height - 0.02, look, { overhang: 0.04, plant: false });
  return { parts, crown: Math.max(height + 0.2, roofTop) };
}

function buildActivityCenter(building, look) {
  const height = look.height;
  const story = height / (look.levels || 6);
  const podium = story * 1.05;
  const upper = insetFootprint(building.footprint, 0.16);
  const parts = [
    part(extrude(building.footprint, podium), look.band, 0.82),
    part(lift(extrude(upper, height - podium), podium), look.wall),
  ];
  for (let level = 1; level < 6; level += 1) {
    addEdgeRing(parts, upper, podium + (level * story) - 0.05, 0.055, 0.07, look.frame, 0.78);
  }
  const front = longestEdge(building.footprint);
  if (front) {
    const canopy = [];
    const door = [];
    pushAlong(canopy, front, 0.5, podium * 0.92, Math.min(front.length * 0.22, 2.2), 0.06, 0.42);
    pushAlong(door, front, 0.5, 0.02, 0.7, podium * 0.72, 0.05);
    parts.push(part(mergeGeometries(canopy), '#f3eee4', 0.8));
    parts.push(part(mergeGeometries(door), '#1b2428', 0.45));
  }
  const windows = [];
  eachEdge(upper, 2.2, (edge) => {
    addPunched(windows, edge, 4, story, podium + (story * 0.25), 0.22, 0.14, 0.95);
  });
  if (windows.length) parts.push(part(mergeGeometries(windows), look.glass, 0.42));
  const roofTop = addFlatRoof(parts, building, upper, height - 0.03, look, { overhang: 0.1, plant: false });
  return { parts, crown: Math.max(height + 0.04, roofTop) };
}

function buildArts(building, look) {
  return buildMass(building, look, {
    punched: true, gallery: true, spacing: 0.9, windowWidth: 0.16, windowHeight: 0.14, minEdge: 2.4,
  });
}

function buildMaterials(building, look) {
  return buildMass(building, look, {
    punched: true, recess: true, lantern: true, spacing: 0.48, windowWidth: 0.1, windowHeight: 0.16,
  });
}

function buildIr(building, look) {
  return buildMass(building, look, {
    punched: true, slot: true, spacing: 0.82, windowWidth: 0.13, windowHeight: 0.12, minEdge: 2.2,
  });
}

function buildSocial(building, look) {
  const model = buildMass(building, look, { ribbon: true, minEdge: 4 });
  const story = look.height / (look.levels || 4);
  const columns = [];
  const front = longestEdge(building.footprint);
  eachEdge(building.footprint, 6, (edge) => {
    const count = Math.max(4, Math.round(edge.length / 1.15));
    for (let index = 0; index < count; index += 1) {
      pushAlong(columns, edge, (index + 0.5) / count, 0, 0.1, story * 0.9, 0.14);
    }
  });
  if (columns.length) model.parts.push(part(mergeGeometries(columns), look.frame, 0.78));
  if (front) {
    const door = [];
    const canopy = [];
    pushAlong(door, front, 0.5, 0.02, 0.46, story * 0.7, 0.05);
    pushAlong(canopy, front, 0.5, story * 0.92, 1.15, 0.05, 0.32);
    model.parts.push(part(mergeGeometries(door), '#3c3834', 0.9));
    model.parts.push(part(mergeGeometries(canopy), look.band, 0.8));
  }
  return model;
}

function buildEngCollege(building, look) {
  return buildMass(building, look, { ribbon: true, canopy: true, minEdge: 4 });
}

function buildMarineRes(building, look) {
  return buildMass(building, look, { ribbon: true, canopy: true, minEdge: 3 });
}

function buildMarineCol(building, look) {
  const height = look.height;
  const story = height / (look.levels || 3);
  const parts = [part(extrude(building.footprint, height), look.wall)];
  const bands = [];
  const windows = [];
  const posts = [];
  eachEdge(building.footprint, 3, (edge) => {
    addRibbon(windows, edge, 3, story, story * 0.28);
    for (let level = 1; level <= 3; level += 1) {
      pushAlong(bands, edge, 0.5, (level * story) - 0.04, edge.length * 0.9, 0.045, 0.18);
    }
  });
  const front = longestEdge(building.footprint);
  if (front) {
    const count = Math.max(4, Math.round(front.length / 1.35));
    for (let index = 0; index < count; index += 1) {
      pushAlong(posts, front, (index + 0.5) / count, 0, 0.1, story * 0.92, 0.1);
    }
  }
  if (bands.length) parts.push(part(mergeGeometries(bands), '#f4efe6', 0.78));
  if (windows.length) parts.push(part(mergeGeometries(windows), look.glass, 0.42));
  if (posts.length) parts.push(part(mergeGeometries(posts), look.frame, 0.8));
  const roofTop = addFlatRoof(parts, building, building.footprint, height - 0.02, look, { overhang: 0.18, plant: false });
  return { parts, crown: Math.max(height + 0.05, roofTop) };
}

function buildEngBlock(building, look) {
  return buildMass(building, look, {
    punched: true, canopy: true, spacing: 0.55, windowWidth: 0.1, windowHeight: 0.15,
  });
}

function buildChem(building, look) {
  return buildMass(building, look, {
    punched: true, lantern: true, spacing: 0.5, windowWidth: 0.1, windowHeight: 0.14,
  });
}

function buildPhys(building, look) {
  return buildMass(building, look, {
    punched: true, core: true, coreAt: 0.1, spacing: 0.5, windowWidth: 0.1, windowHeight: 0.16,
  });
}

function buildBio(building, look) {
  return buildMass(building, look, {
    punched: true, canopy: true, spacing: 0.64, windowWidth: 0.16, windowHeight: 0.11,
  });
}

const BUILDERS = {
  library: buildLibraryModel,
  admin: buildAdminModel,
  'yixian-hall': buildYixianHall,
  ee: buildEe,
  haigong: buildHaigong,
  activity: buildActivityCenter,
  arts: buildArts,
  materials: buildMaterials,
  ir: buildIr,
  social: buildSocial,
  'eng-college': buildEngCollege,
  'marine-res': buildMarineRes,
  'marine-col': buildMarineCol,
  'eng-block': buildEngBlock,
  chem: buildChem,
  phys: buildPhys,
  bio: buildBio,
  tower: buildLibrary,
  court: buildCourt,
  colonnade: buildYixian,
  barrel: buildGym,
  hip: buildVilla,
  banded: buildBanded,
  spine: buildSpine,
  balcony: buildBalcony,
  step: buildStep,
  shed: buildShed,
  crate: buildCrate,
  canopy: buildCanopy,
};

function recipeFor(building, look) {
  if (SPECIAL[building.place]) return SPECIAL[building.place];
  const stories = look.levels || Math.max(1, Math.round(look.height / storyOf(look)));
  switch (look.kind) {
    case 'glass':
      return stories >= 8 ? 'tower' : 'banded';
    case 'academic':
      return 'court';
    case 'staff':
    case 'dorm':
      return 'balcony';
    case 'lab':
      return 'step';
    case 'ribbon':
      return 'spine';
    case 'hall':
      return 'barrel';
    case 'shed':
      return 'shed';
    case 'container':
      return 'crate';
    case 'shop':
      return 'canopy';
    case 'villa':
    case 'school':
    case 'quiet':
    case 'pavilion':
      return 'hip';
    default:
      return 'banded';
  }
}

export function buildFoundation(footprint, drop) {
  const pad = insetFootprint(footprint, -0.05);
  return lift(extrude(pad, drop), -drop);
}

export function buildForm(building, look) {
  return BUILDERS[recipeFor(building, look)](building, look);
}
