import React, { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { buildingLook, inBackdropDistrict } from './mapPracticeBuildingLooks';
import { buildForm, buildFoundation } from './mapPracticeLandmarks';
import MAP_PRACTICE_BUILDINGS from './mapPracticeBuildings';
import MAP_PRACTICE_COVER from './mapPracticeCover';
import { MAP_PRACTICE_PLANTS, MAP_PRACTICE_ROADS } from './mapPracticeDressing';
import MAP_PRACTICE_TERRAIN, { courtGroundHeight, sampleGroundHeight } from './mapPracticeTerrain';
import SportsGround, {
  DIKE,
  NORTH_MOLE,
  SAND_EDGE,
  SOUTH_MOLE,
  insideParking,
  insideScienceCourt,
  insideSports,
} from './mapPracticeSports';
import { canUseWebGL, useMapStage } from './mapPracticeStage';
import './MapPracticePage.css';

function campusFocus(buildings) {
  const onPlain = buildings.filter((building) => (
    sampleGroundHeight(building.position[0], building.position[1]) < 3
  ));
  const source = onPlain.length > 0 ? onPlain : buildings;
  return [
    source.reduce((sum, building) => sum + building.position[0], 0) / source.length,
    source.reduce((sum, building) => sum + building.position[1], 0) / source.length,
  ];
}

const CAMPUS_FOCUS = campusFocus(MAP_PRACTICE_BUILDINGS);
const CAMPUS_FOCUS_HEIGHT = sampleGroundHeight(CAMPUS_FOCUS[0], CAMPUS_FOCUS[1]);
// 預設視線落在西子灣海域運動中心附近（約 22.6268N、120.2643E）。
const VIEW_WEST = -24;
const VIEW_SOUTH = -6;
const CAMPUS_COLOR = '#e7e1d6';

function isContextBuilding(building) {
  if (building.role === 'context') return true;
  const [x, z] = building.position || [];
  return building.listed === false && inBackdropDistrict(x, z);
}

function massingHeight(building) {
  return buildingLook(building).height;
}

const COVER_RANK = { forest: 1, scrub: 2, grass: 3, beach: 4, water: 5 };

function pointInRing(x, z, ring) {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const [x1, z1] = ring[index];
    const [x2, z2] = ring[previous];
    const crosses = (z1 > z) !== (z2 > z);
    if (crosses && x < ((x2 - x1) * (z - z1)) / (z2 - z1) + x1) inside = !inside;
  }
  return inside;
}

function coverKind(x, z) {
  let kind = null;
  MAP_PRACTICE_COVER.forEach((area) => {
    const inOuter = pointInRing(x, z, area.footprint);
    const inHole = (area.holes || []).some((hole) => pointInRing(x, z, hole));
    if (!inOuter || inHole) return;
    if (!kind || COVER_RANK[area.kind] > COVER_RANK[kind]) kind = area.kind;
  });
  return kind;
}

function mixColor(from, to, amount) {
  const blend = Math.max(0, Math.min(1, amount));
  return [
    from[0] + (to[0] - from[0]) * blend,
    from[1] + (to[1] - from[1]) * blend,
    from[2] + (to[2] - from[2]) * blend,
  ];
}

function terrainGrain(x, z) {
  const value = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function hamasenAmount(x, z, height) {
  if (height < 0.4 || height > 2.8 || x < 76 || z < 36) return 0;
  const east = Math.min(1, (x - 76) / 16);
  const south = Math.min(1, (z - 36) / 14);
  return east * south;
}

function farAmount(x, z) {
  const distance = Math.hypot(x - CAMPUS_FOCUS[0], z - CAMPUS_FOCUS[1]);
  if (distance <= 70) return 0;
  return Math.min(1, (distance - 70) / 42);
}

function veilFar(color, x, z, height) {
  const far = farAmount(x, z);
  if (far <= 0 || hamasenAmount(x, z, height) > 0.2) return color;
  const low = height < 3.2;
  const body = low ? [0.5, 0.58, 0.52] : [0.4, 0.48, 0.4];
  const veiled = mixColor(color, body, far * 0.78);
  return mixColor(veiled, [0.62, 0.74, 0.78], far * 0.34);
}

function slopeAt(col, row) {
  const { cols, rows, stepX, stepZ, heights } = MAP_PRACTICE_TERRAIN;
  const span = 4;
  const left = heights[row * cols + Math.max(0, col - span)];
  const right = heights[row * cols + Math.min(cols - 1, col + span)];
  const north = heights[Math.max(0, row - span) * cols + col];
  const south = heights[Math.min(rows - 1, row + span) * cols + col];
  const dx = (right - left) / (stepX * span * 2);
  const dz = (south - north) / (stepZ * span * 2);
  const length = Math.hypot(dx, 1, dz);
  const lightLength = Math.hypot(-28, 72, -16);
  const lambert = Math.max(
    0,
    ((-dx / length) * -28 + (1 / length) * 72 + ((-dz / length) * -16)) / lightLength,
  );
  return { slope: Math.hypot(dx, dz), lambert };
}

function landAlbedo(x, z, height, kind, grain) {
  const broad = terrainGrain(Math.floor(x / 8), Math.floor(z / 8));
  const patch = terrainGrain(Math.floor(x / 4), Math.floor(z / 4));
  const lawn = mixColor([0.09, 0.24, 0.05], [0.16, 0.36, 0.07], broad);
  const varied = mixColor(
    lawn,
    patch > 0.52 ? [0.22, 0.44, 0.09] : [0.06, 0.16, 0.035],
    0.62,
  );
  let color = mixColor(varied, [0.2, 0.28, 0.08], (grain - 0.5) * 0.16);
  if (kind === 'forest' || height > 5) color = mixColor(color, [0.07, 0.16, 0.05], 0.45);
  else if (kind === 'scrub' || height > 2.8) color = mixColor(color, [0.1, 0.2, 0.05], 0.22);
  const city = hamasenAmount(x, z, height);
  if (city > 0) {
    const block = terrainGrain(Math.floor(x / 3), Math.floor(z / 3));
    const swatch = block > 0.66
      ? [0.46, 0.43, 0.36]
      : block > 0.34
        ? [0.36, 0.35, 0.31]
        : [0.28, 0.29, 0.27];
    color = mixColor(color, swatch, city);
  }
  return color;
}

function beachColor(height, grain) {
  if (height < 0.08) {
    return mixColor([0.72, 0.62, 0.42], [0.93, 0.9, 0.82], 0.42 + grain * 0.18);
  }
  const wet = Math.max(0, Math.min(1, (0.46 - height) / 0.36));
  const color = mixColor([0.95, 0.78, 0.42], [0.58, 0.44, 0.26], wet);
  return mixColor(color, [0.86, 0.68, 0.34], (grain - 0.5) * 0.22);
}

function shadeLand(color, height, shade, grain) {
  const fold = Math.max(0, Math.min(0.34, (0.78 - shade.lambert) * 0.7));
  const sunned = color.map((channel) => channel * (1 - fold));
  const climb = height > 2.8 ? Math.min(1, (height - 2.8) / 9) : 0;
  const deeper = mixColor(sunned, [0.05, 0.12, 0.04], climb * 0.4);
  const ridge = height > 11 ? Math.min(1, (height - 11) / 8) : 0;
  const lifted = mixColor(deeper, [0.42, 0.44, 0.28], ridge * 0.55);
  const cliff = Math.max(0, Math.min(1, (shade.slope - 0.18) / 0.32));
  const rocky = mixColor(lifted, [0.34, 0.31, 0.24], cliff * 0.5);
  return rocky.map((channel) => Math.max(0, Math.min(1, channel + (grain - 0.5) * 0.02)));
}

function buildingBase(building) {
  const points = building.footprint?.length ? building.footprint : [building.position];
  return points.reduce(
    (highest, [x, z]) => Math.max(highest, sampleGroundHeight(x, z)),
    -Infinity,
  );
}

function foundationDrop(building, high) {
  const ring = building.footprint;
  if (!ring || ring.length < 3) return 0;
  let low = high;
  const xs = ring.map((point) => point[0]);
  const zs = ring.map((point) => point[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const z0 = Math.min(...zs);
  const z1 = Math.max(...zs);
  for (let x = x0; x <= x1 + 0.001; x += 1.1) {
    for (let z = z0; z <= z1 + 0.001; z += 1.1) {
      if (!pointInRing(x, z, ring)) continue;
      low = Math.min(low, sampleGroundHeight(x, z));
    }
  }
  ring.forEach(([x, z]) => {
    low = Math.min(low, sampleGroundHeight(x, z));
  });
  return Math.max(0, high - low);
}

function lineValue(line, at, atIndex) {
  const other = atIndex === 0 ? 1 : 0;
  for (let index = 0; index < line.length - 1; index += 1) {
    const start = line[index];
    const end = line[index + 1];
    const from = start[atIndex];
    const to = end[atIndex];
    const low = Math.min(from, to);
    const high = Math.max(from, to);
    if (at < low || at > high || from === to) continue;
    const t = (at - from) / (to - from);
    return start[other] + ((end[other] - start[other]) * t);
  }
  return null;
}

const HARBOR_MOLES = [...NORTH_MOLE, ...SOUTH_MOLE];

function seawardOfMoles(x, z) {
  const wallX = lineValue(HARBOR_MOLES, z, 1);
  if (wallX == null) return false;
  // 堤身留在原高程，只沉堤外的水面。
  return x < wallX - 1.6;
}

function shoreBarrier(x, z) {
  if (z >= 8 && z <= 68) {
    const shoreX = lineValue(SAND_EDGE, z, 1);
    if (shoreX != null && x >= shoreX - 3) return true;
  }
  const dikeZ = lineValue(DIKE, x, 0);
  if (dikeZ != null && z <= dikeZ + 4) return true;
  if (insideSports(x, z)) return true;
  return coverKind(x, z) === 'beach';
}

function seaNoiseMask() {
  const {
    cols, rows, originX, originZ, stepX, stepZ, heights,
  } = MAP_PRACTICE_TERRAIN;
  const mask = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row += 1) {
    const z = originZ + row * stepZ;
    for (let col = 0; col < cols; col += 1) {
      const x = originX + col * stepX;
      const index = row * cols + col;
      const height = heights[index];
      if (shoreBarrier(x, z) || height >= 6) break;
      // 堤防以南是蓮海路和中山大學牌樓，山丘不到 6，不能一路掃到內陸。
      if (z >= 84 && z <= 142 && height >= 0.15) break;
      if (height >= 0.02) mask[index] = 1;
    }
  }
  return mask;
}

const SEA_NOISE = seaNoiseMask();

function fillBeachPit(col, row, raw) {
  if (raw >= 0.08) return raw;
  const { cols, rows, originX, originZ, stepX, stepZ, heights } = MAP_PRACTICE_TERRAIN;
  const samples = [];
  [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dc, dr]) => {
    const nextCol = col + dc;
    const nextRow = row + dr;
    if (nextCol < 0 || nextRow < 0 || nextCol >= cols || nextRow >= rows) return;
    samples.push(heights[nextRow * cols + nextCol]);
  });
  if (samples.length < 3) return raw;
  const average = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  if (average < 0.25 || average - raw < 0.2) return raw;
  const x = originX + col * stepX;
  const z = originZ + row * stepZ;
  if (!shoreBarrier(x, z)) return raw;
  return average;
}

function terrainVertex(col, row) {
  const { cols, originX, originZ, stepX, stepZ, heights } = MAP_PRACTICE_TERRAIN;
  const x = originX + col * stepX;
  const z = originZ + row * stepZ;
  const raw = fillBeachPit(col, row, heights[row * cols + col]);
  const kind = coverKind(x, z);
  if (SEA_NOISE[row * cols + col] || (raw < 0.15 && seawardOfMoles(x, z))) {
    return {
      x,
      y: -0.45,
      z,
      color: [0.2, 0.45, 0.58],
    };
  }
  const height = courtGroundHeight(x, z, raw);
  const filled = height > raw + 0.04;
  const grain = terrainGrain(x, z);
  let color;
  if (!filled && (kind === 'beach' || (!kind && height >= 0.02 && height < 0.5))) {
    color = beachColor(height, grain);
  } else if (!filled && (kind === 'water' || height < 0.02)) {
    color = [0.34, 0.64, 0.76];
  } else {
    color = shadeLand(landAlbedo(x, z, height, kind, grain), height, slopeAt(col, row), grain);
  }
  color = veilFar(color, x, z, height);
  return {
    x,
    y: height,
    z,
    color,
  };
}

function Terrain() {
  const geometry = useMemo(() => {
    const { cols, rows } = MAP_PRACTICE_TERRAIN;
    const positions = [];
    const colors = [];
    const indices = [];
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const point = terrainVertex(col, row);
        positions.push(point.x, point.y, point.z);
        colors.push(point.color[0], point.color[1], point.color[2]);
      }
    }
    for (let row = 0; row < rows - 1; row += 1) {
      for (let col = 0; col < cols - 1; col += 1) {
        const a = row * cols + col;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    mesh.setIndex(indices);
    mesh.computeVertexNormals();
    return mesh;
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh geometry={geometry} receiveShadow raycast={() => null}>
      <meshStandardMaterial vertexColors roughness={1} metalness={0} side={THREE.DoubleSide} />
    </mesh>
  );
}

function seaDistance(x, z) {
  if (sampleGroundHeight(x, z) > 0.16) return 0;
  const steps = 8;
  for (let step = 1; step <= steps; step += 1) {
    const span = step * 2.6;
    const ashore = [
      [span, 0], [-span, 0], [0, span], [0, -span],
      [span, span], [-span, -span], [span, -span], [-span, span],
    ].some(([dx, dz]) => sampleGroundHeight(x + dx, z + dz) > 0.22);
    if (ashore) return (step - 1) / steps;
  }
  return 1;
}

function seaPaint(x, z) {
  const distance = seaDistance(x, z);
  const grain = terrainGrain(x * 0.37, z * 0.37);
  const patch = terrainGrain(x * 0.07, z * 0.07);
  const swell = 0.5 + 0.5 * Math.sin(x * 0.16 + z * 0.09);
  const ripple = 0.5 + 0.5 * Math.sin(x * 0.22 - z * 0.15);
  const pond = coverKind(x, z) === 'water';
  const deep = mixColor([0.04, 0.2, 0.38], [0.07, 0.3, 0.48], patch);
  const shelf = [0.1, 0.42, 0.58];
  const shallow = [0.22, 0.62, 0.7];
  let color = pond
    ? [0.16, 0.48, 0.58]
    : distance < 0.5
      ? mixColor(shallow, shelf, distance / 0.5)
      : mixColor(shelf, deep, (distance - 0.5) / 0.5);
  color = mixColor(color, [0.32, 0.74, 0.78], Math.max(0, swell - 0.62) * 0.1);
  color = mixColor(color, [0.05, 0.22, 0.4], Math.max(0, 0.62 - ripple) * 0.08);
  if (!pond && distance < 0.14 && grain > 0.82) {
    color = mixColor(color, [0.74, 0.9, 0.9], (1 - distance / 0.14) * 0.42);
  }
  // 遠處只沿連續距離淡成霧藍。階梯式離岸距離會把海面切成灰塊。
  const recede = pond ? 0 : farAmount(x, z) * 0.18;
  if (recede > 0) color = mixColor(color, [0.55, 0.72, 0.8], recede);
  if (!pond && sampleGroundHeight(x, z) < 0.16) {
    const sunX = MAP_PRACTICE_TERRAIN.originX + 42;
    const sunZ = CAMPUS_FOCUS[1] + 4;
    const along = x - sunX;
    if (along > 8) {
      const travel = Math.min(1, (along - 8) / 160);
      const halfWidth = 4 + (travel * travel * 12);
      const across = (z - sunZ) / halfWidth;
      const edge = Math.exp(-across * across * 1.6);
      const bead = 0.5 + 0.5 * Math.sin(along * 0.105);
      const glint = 0.62 + (0.38 * bead * bead);
      const shoreFade = distance < 0.04 ? 0 : Math.min(1, Math.max(0, (2 - x) / 28));
      const strength = edge * glint * shoreFade;
      if (strength > 0.04) {
        color = mixColor(color, [1, 0.62, 0.16], Math.min(0.66, strength * 0.8));
        color = mixColor(color, [1, 0.96, 0.72], Math.min(0.86, strength * strength * 1.05));
      }
    }
  }
  const shore = distance < 0.18 ? 0.35 : 1;
  const wave = (swell - 0.5) * 0.012 * shore + (ripple - 0.5) * 0.005 * shore;
  const height = Math.min(0.04, Math.max(0.016, 0.024 + wave));
  return { color, height };
}

function Sea() {
  const geometry = useMemo(() => {
    const { originX, originZ, cols, rows, stepX, stepZ } = MAP_PRACTICE_TERRAIN;
    const width = (cols - 1) * stepX;
    const depth = (rows - 1) * stepZ;
    const seaCols = 210;
    const seaRows = 210;
    const positions = [];
    const colors = [];
    const indices = [];
    for (let row = 0; row < seaRows; row += 1) {
      for (let col = 0; col < seaCols; col += 1) {
        const x = originX + (col / (seaCols - 1)) * width;
        const z = originZ + (row / (seaRows - 1)) * depth;
        const painted = seaPaint(x, z);
        positions.push(x, painted.height, z);
        colors.push(painted.color[0], painted.color[1], painted.color[2]);
      }
    }
    for (let row = 0; row < seaRows - 1; row += 1) {
      for (let col = 0; col < seaCols - 1; col += 1) {
        const a = row * seaCols + col;
        indices.push(a, a + seaCols, a + 1, a + 1, a + seaCols, a + seaCols + 1);
      }
    }
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    mesh.setIndex(indices);
    mesh.computeVertexNormals();
    return mesh;
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh geometry={geometry} raycast={() => null}>
      <meshBasicMaterial
        vertexColors
        toneMapped={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

function DaySky() {
  const material = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    const sky = context.createLinearGradient(0, 0, 0, 256);
    sky.addColorStop(0, '#7eb6dc');
    sky.addColorStop(0.16, '#f2b48c');
    sky.addColorStop(0.26, '#ff7428');
    sky.addColorStop(0.34, '#ff5418');
    sky.addColorStop(0.42, '#ff6a22');
    sky.addColorStop(0.48, '#ff9a34');
    sky.addColorStop(0.52, '#ffe08a');
    sky.addColorStop(0.58, '#ff7a28');
    sky.addColorStop(0.66, '#e85a20');
    sky.addColorStop(1, '#c94416');
    context.fillStyle = sky;
    context.fillRect(0, 0, 512, 256);
    const paintWesternGlow = (centerX) => {
      const glow = context.createRadialGradient(centerX, 102, 4, centerX, 102, 72);
      glow.addColorStop(0, 'rgba(255, 236, 186, 0.88)');
      glow.addColorStop(0.32, 'rgba(255, 168, 52, 0.46)');
      glow.addColorStop(1, 'rgba(255, 110, 28, 0)');
      context.fillStyle = glow;
      context.fillRect(0, 0, 512, 256);
    };
    paintWesternGlow(0);
    paintWesternGlow(512);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    const next = new THREE.MeshBasicMaterial({
      map: texture,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
    });
    next.userData.texture = texture;
    return next;
  }, []);

  useEffect(() => () => {
    material.userData.texture.dispose();
    material.dispose();
  }, [material]);

  return (
    <mesh frustumCulled={false} material={material}>
      <sphereGeometry args={[900, 48, 32]} />
    </mesh>
  );
}

function SettingSun() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255, 252, 236, 1)');
    gradient.addColorStop(0.16, 'rgba(255, 230, 150, 1)');
    gradient.addColorStop(0.34, 'rgba(255, 186, 70, 0.28)');
    gradient.addColorStop(0.52, 'rgba(255, 160, 48, 0)');
    gradient.addColorStop(1, 'rgba(255, 160, 48, 0)');
    context.clearRect(0, 0, 128, 128);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }, []);

  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <sprite
      position={[MAP_PRACTICE_TERRAIN.originX + 42, 6.8, CAMPUS_FOCUS[1] + 4]}
      scale={[14, 14, 1]}
      raycast={() => null}
    >
      <spriteMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

function usePointerTarget(onSelect, id, onLight) {
  const [hovered, setHovered] = useState(false);

  useEffect(() => () => {
    document.body.style.cursor = '';
  }, []);

  const pointerProps = {
    onPointerDown: (event) => {
      event.stopPropagation();
      onSelect(id);
    },
    onPointerOver: (event) => {
      event.stopPropagation();
      setHovered(true);
      document.body.style.cursor = 'pointer';
      onLight?.(id);
    },
    onPointerOut: () => {
      setHovered(false);
      document.body.style.cursor = '';
      onLight?.(null);
    },
  };

  return [hovered, pointerProps];
}

const BUBBLE_NUDGE = {
  courses: -36,
  learning: 36,
};

function FunctionBubble({ id, name, selected, lit, onSelect, onLight }) {
  const hot = selected || lit;
  const nudge = BUBBLE_NUDGE[id] || 0;
  return (
    <Html
      center
      zIndexRange={hot ? [40, 0] : [24, 0]}
      style={{ pointerEvents: 'none' }}
    >
      <button
        type="button"
        className={hot ? 'map-practice__bubble map-practice__bubble--lit' : 'map-practice__bubble'}
        style={{ '--nudge': `${nudge}px` }}
        aria-pressed={selected}
        onClick={() => onSelect(id)}
        onPointerEnter={() => onLight?.(id)}
        onPointerLeave={() => onLight?.(null)}
      >
        {name}
      </button>
    </Html>
  );
}

const CAMPUS_FUNCTIONS = [
  {
    id: 'survey-board',
    kind: 'sign',
    name: '本學期問卷',
    place: '草坪看板',
    summary: '查看本學期要填的問卷。',
    href: '/survey/choice',
    position: [22.6, 16.6],
  },
  {
    id: 'my-reservations-board',
    kind: 'sign',
    name: '我的預約',
    place: '草坪看板',
    summary: '查看和取消即將參加的活動。',
    href: '/my-reservations',
    position: [16.8, 18.4],
  },
  {
    id: 'record-cloud',
    kind: 'cloud',
    name: '我的紀錄',
    place: '天上的雲',
    summary: '看出席與學習紀錄。',
    href: '/student/progress',
    position: [18, 8],
    altitude: 12,
  },
];

const SKY_CLOUDS = [
  { position: [8, -44], altitude: 18.5, scale: 1.7, yaw: 0.5 },
  { position: [56, 16], altitude: 7.5, scale: 0.9, yaw: -0.7 },
];

const CLOUD_PUFFS = [
  { position: [0, 0.02, 0], radius: 0.48, squash: 0.58, color: '#fffaf6' },
  { position: [0.4, 0.1, 0.04], radius: 0.32, squash: 0.7, color: '#ffffff' },
  { position: [-0.42, 0.08, 0.02], radius: 0.3, squash: 0.66, color: '#f7fbff' },
  { position: [0.08, 0.24, -0.02], radius: 0.28, squash: 0.72, color: '#fffdfb' },
  { position: [-0.16, 0.16, 0.1], radius: 0.22, squash: 0.7, color: '#fff7f1' },
  { position: [0.16, -0.02, 0.12], radius: 0.24, squash: 0.48, color: '#f6e2d0' },
  { position: [-0.22, -0.01, -0.08], radius: 0.2, squash: 0.46, color: '#f3d8c4' },
];

function CloudShape({ scale = 1, interactive = false }) {
  return (
    <group scale={scale}>
      {CLOUD_PUFFS.map((puff) => (
        <mesh
          key={puff.position.join(',')}
          position={puff.position}
          scale={[1, puff.squash, 0.92]}
          castShadow
          raycast={interactive ? undefined : () => null}
        >
          <sphereGeometry args={[puff.radius, 10, 8]} />
          <meshStandardMaterial color={puff.color} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

function SignShape() {
  return (
    <group>
      <mesh position={[0, 0.42, 0]} castShadow>
        <boxGeometry args={[0.08, 0.84, 0.08]} />
        <meshStandardMaterial color="#8d7356" roughness={1} />
      </mesh>
      <mesh position={[0, 0.96, 0]} castShadow>
        <boxGeometry args={[1.2, 0.64, 0.06]} />
        <meshStandardMaterial color="#f6f1e6" roughness={0.92} />
      </mesh>
      <mesh position={[0, 0.96, 0.04]} castShadow>
        <boxGeometry args={[1.02, 0.44, 0.02]} />
        <meshStandardMaterial color="#2a5d9f" roughness={0.84} />
      </mesh>
    </group>
  );
}

const SIGN_SCALE = 1.75;
const RECORD_CLOUD_SCALE = 2.7;

function FunctionSpot({ spot, selected, lit, onSelect, onLight }) {
  const [, pointerProps] = usePointerTarget(onSelect, spot.id, onLight);
  const [x, z] = spot.position;
  const y = spot.kind === 'cloud' ? spot.altitude : sampleGroundHeight(x, z);
  const top = spot.kind === 'cloud' ? 0.5 * RECORD_CLOUD_SCALE : 1.28 * SIGN_SCALE;
  return (
    <group position={[x, y, z]} {...pointerProps}>
      {spot.kind === 'cloud' ? <CloudShape scale={RECORD_CLOUD_SCALE} interactive /> : (
        <group scale={SIGN_SCALE}>
          <SignShape />
        </group>
      )}
      <group position={[0, top, 0]}>
        <FunctionBubble
          id={spot.id}
          name={spot.name}
          selected={selected}
          lit={lit}
          onSelect={onSelect}
          onLight={onLight}
        />
      </group>
    </group>
  );
}

function ToyFill() {
  return (
    <>
      {SKY_CLOUDS.map((cloud) => (
        <group key={`${cloud.position[0]}-${cloud.position[1]}`} position={[cloud.position[0], cloud.altitude, cloud.position[1]]} rotation={[0, cloud.yaw, 0]} raycast={() => null}>
          <CloudShape scale={cloud.scale} />
        </group>
      ))}
    </>
  );
}

function LandmarkBuilding({ building, base, selected, lit, onSelect, onLight }) {
  const [hovered, pointerProps] = usePointerTarget(onSelect, building.id, onLight);
  const quiet = isContextBuilding(building);
  const interactive = !quiet && Boolean(building.href);
  const look = buildingLook(building);
  const model = useMemo(
    () => buildForm(building, look),
    [building, look.band, look.floor, look.frame, look.glass, look.height, look.kind, look.levels, look.roof, look.wall],
  );
  const materials = useMemo(() => model.parts.map((item) => new THREE.MeshStandardMaterial({
    color: item.color,
    roughness: item.roughness,
    metalness: 0,
    side: item.shell ? THREE.DoubleSide : THREE.FrontSide,
  })), [model]);
  const foundation = useMemo(() => {
    const drop = foundationDrop(building, base);
    if (!building.footprint || drop < 0.02) return null;
    return buildFoundation(building.footprint, drop + 0.12);
  }, [base, building]);
  const active = selected || hovered;
  const [x, z] = building.position;

  useEffect(() => () => {
    model.parts.forEach((item) => item.geometry.dispose());
    materials.forEach((material) => material.dispose());
    foundation?.dispose();
  }, [foundation, materials, model]);

  useEffect(() => {
    const intensity = selected ? 0.16 : hovered ? 0.08 : 0;
    materials.forEach((material) => {
      material.emissive.set(active ? '#ffffff' : '#000000');
      material.emissiveIntensity = intensity;
    });
  }, [active, hovered, materials, selected]);

  return (
    <group>
      {foundation ? (
        <mesh
          geometry={foundation}
          position={[0, base + 0.04, 0]}
          castShadow
          receiveShadow
          {...(interactive ? pointerProps : { raycast: () => null })}
        >
          <meshStandardMaterial color="#b7aea2" roughness={1} side={THREE.DoubleSide} />
        </mesh>
      ) : null}
      {model.parts.map((item, index) => (
        <mesh
          key={item.geometry.uuid}
          geometry={item.geometry}
          material={materials[index]}
          position={[0, base + 0.04, 0]}
          castShadow
          receiveShadow
          {...(interactive ? pointerProps : { raycast: () => null })}
        />
      ))}
      {interactive ? (
        <group position={[x, base + model.crown + 0.08, z]}>
          <FunctionBubble
            id={building.id}
            name={building.name}
            selected={selected}
            lit={lit}
            onSelect={onSelect}
            onLight={onLight}
          />
        </group>
      ) : null}
    </group>
  );
}

function Building({ building, base, selected, lit = false, onSelect, onLight, compact = false }) {
  const [hovered, pointerProps] = usePointerTarget(onSelect, building.id, onLight);
  const [width, height, depth] = building.size;
  const [x, z] = building.position;
  const active = selected || hovered;
  const interactive = Boolean(building.href);

  if (building.footprint) {
    return (
      <LandmarkBuilding
        building={building}
        base={base}
        selected={selected}
        lit={lit}
        onSelect={onSelect}
        onLight={onLight}
        compact={compact}
      />
    );
  }

  return (
    <group position={[x, height / 2, z]} {...(interactive ? pointerProps : { raycast: () => null })}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[width, height, depth]} />
        <meshStandardMaterial
          color={CAMPUS_COLOR}
          emissive={active ? '#ffffff' : '#000000'}
          emissiveIntensity={selected ? 0.28 : hovered ? 0.14 : 0}
        />
      </mesh>
    </group>
  );
}

const ROAD_STYLE = {
  drive: { fill: '#f2e2c4', edge: '#8f6844', edgeScale: 1.18, lift: 0.09 },
  service: { fill: '#f6ead4', edge: '#a67c52', edgeScale: 1.16, lift: 0.07 },
  foot: { fill: '#fbf6ee', edge: '#c4ad8e', edgeScale: 1.28, lift: 0.055 },
};
const TREE_GREENS = ['#5c8a3e', '#7eac5c', '#4a7634', '#96be6c'];
const SHRUB_GREENS = ['#86b45e', '#6e9844', '#9ac46e'];

function foliageGeometry(lobes) {
  const positions = [];
  const colors = [];
  const indices = [];
  let offset = 0;
  lobes.forEach((lobe) => {
    const geometry = new THREE.SphereGeometry(lobe.radius, lobe.segments, lobe.rows);
    geometry.scale(lobe.sx, lobe.sy, lobe.sz);
    geometry.translate(lobe.x, lobe.y, lobe.z);
    const position = geometry.getAttribute('position');
    const shade = new THREE.Color(lobe.shade);
    for (let index = 0; index < position.count; index += 1) {
      positions.push(position.getX(index), position.getY(index), position.getZ(index));
      colors.push(shade.r, shade.g, shade.b);
    }
    const indexAttr = geometry.getIndex();
    for (let index = 0; index < indexAttr.count; index += 1) {
      indices.push(indexAttr.getX(index) + offset);
    }
    offset += position.count;
    geometry.dispose();
  });
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

const TREE_TRUNK = new THREE.CylinderGeometry(0.028, 0.05, 0.42, 6);
TREE_TRUNK.translate(0, 0.21, 0);
const TREE_CANOPY = foliageGeometry([
  { radius: 0.22, segments: 8, rows: 6, sx: 1.25, sy: 0.72, sz: 1.08, x: 0, y: 0.5, z: 0, shade: '#8f8f8f' },
  { radius: 0.15, segments: 7, rows: 5, sx: 1, sy: 0.9, sz: 0.92, x: 0.07, y: 0.72, z: 0.03, shade: '#d8d8d8' },
  { radius: 0.11, segments: 6, rows: 5, sx: 1, sy: 0.85, sz: 1, x: -0.1, y: 0.64, z: -0.02, shade: '#f4f4f4' },
]);
const SHRUB_CANOPY = foliageGeometry([
  { radius: 0.2, segments: 7, rows: 5, sx: 1.25, sy: 0.55, sz: 1.1, x: 0, y: 0.12, z: 0, shade: '#9a9a9a' },
  { radius: 0.12, segments: 6, rows: 4, sx: 1, sy: 0.6, sz: 1, x: 0.08, y: 0.2, z: 0.04, shade: '#f2f2f2' },
]);
const LAMP_POLE = new THREE.CylinderGeometry(0.04, 0.055, 0.92, 6);
LAMP_POLE.translate(0, 0.46, 0);
const LAMP_HEAD = new THREE.BoxGeometry(0.26, 0.08, 0.26);
LAMP_HEAD.translate(0, 0.96, 0);
const BENCH_SEAT = new THREE.BoxGeometry(0.78, 0.08, 0.3);
BENCH_SEAT.translate(0, 0.24, 0);
const BENCH_BACK = new THREE.BoxGeometry(0.78, 0.28, 0.06);
BENCH_BACK.translate(0, 0.42, -0.12);
const BIN_BODY = new THREE.CylinderGeometry(0.11, 0.13, 0.36, 6);
BIN_BODY.translate(0, 0.2, 0);
const BIKE_FRAME = new THREE.BoxGeometry(0.05, 0.07, 0.5);
BIKE_FRAME.translate(0, 0.3, 0);
const BIKE_WHEEL = new THREE.TorusGeometry(0.14, 0.028, 5, 8);
BIKE_WHEEL.rotateY(Math.PI / 2);
const BIKE_WHEEL_REAR = BIKE_WHEEL.clone();
BIKE_WHEEL_REAR.translate(0, 0.14, 0.17);
const BIKE_WHEEL_FRONT = BIKE_WHEEL.clone();
BIKE_WHEEL_FRONT.translate(0, 0.14, -0.17);
const FLOWER_BED = new THREE.BoxGeometry(0.7, 0.06, 0.42);
FLOWER_BED.translate(0, 0.05, 0);
const FLOWER_BLOOM = new THREE.SphereGeometry(0.07, 6, 4);
FLOWER_BLOOM.translate(0.16, 0.12, 0.04);
const FLOWER_BLOOM_B = FLOWER_BLOOM.clone();
FLOWER_BLOOM_B.translate(-0.3, 0.01, -0.07);
const BUSH_GREENS = ['#3f6b34', '#4e7a3c', '#2f5a30', '#6a944c'];
const FLOWER_COLORS = ['#e07a8a', '#f2d36b', '#de6b8a', '#e2a04a'];
const BIKE_COLORS = ['#3c6ea5', '#c4564a', '#2c3438', '#e2c56a', '#f4f1ea'];
const LAMP_PARTS = [
  { geometry: LAMP_POLE, color: '#5c6560' },
  { geometry: LAMP_HEAD, color: '#f4e7c2', roughness: 0.78 },
];
const BENCH_PARTS = [
  { geometry: BENCH_SEAT, color: '#c4a574' },
  { geometry: BENCH_BACK, color: '#b89564' },
];
const BIN_PARTS = [{ geometry: BIN_BODY, color: '#3e5348' }];
const BIKE_PARTS = [
  { geometry: BIKE_FRAME, colors: BIKE_COLORS, roughness: 0.72 },
  { geometry: BIKE_WHEEL_REAR, color: '#2c3438' },
  { geometry: BIKE_WHEEL_FRONT, color: '#2c3438' },
];
const BUSH_PARTS = [{ geometry: SHRUB_CANOPY, vertexColors: true, colors: BUSH_GREENS }];
const FLOWER_PARTS = [
  { geometry: FLOWER_BED, color: '#c4b48a' },
  { geometry: FLOWER_BLOOM, colors: FLOWER_COLORS, roughness: 0.84 },
  { geometry: FLOWER_BLOOM_B, colors: FLOWER_COLORS, roughness: 0.84 },
];

function roadOffset(points, index, half) {
  const current = points[index];
  const before = points[Math.max(0, index - 1)];
  const after = points[Math.min(points.length - 1, index + 1)];
  const addDirection = (x, z, target) => {
    const length = Math.hypot(x, z);
    if (length < 0.001) return;
    target.dx += x / length;
    target.dz += z / length;
    target.nx += -z / length;
    target.nz += x / length;
  };
  const direction = { dx: 0, dz: 0, nx: 0, nz: 0 };
  addDirection(current[0] - before[0], current[1] - before[1], direction);
  addDirection(after[0] - current[0], after[1] - current[1], direction);
  const normalLength = Math.hypot(direction.nx, direction.nz) || 1;
  const nx = direction.nx / normalLength;
  const nz = direction.nz / normalLength;
  const incomingLength = Math.hypot(current[0] - before[0], current[1] - before[1]);
  const incomingX = incomingLength > 0.001 ? -(current[1] - before[1]) / incomingLength : nx;
  const incomingZ = incomingLength > 0.001 ? (current[0] - before[0]) / incomingLength : nz;
  const support = Math.max(0.42, (nx * incomingX) + (nz * incomingZ));
  const miter = Math.min(1.55, 1 / support);
  return [
    current[0] + (nx * half * miter),
    current[1] + (nz * half * miter),
    current[0] - (nx * half * miter),
    current[1] - (nz * half * miter),
  ];
}

const CITY_ROAD = new THREE.Color('#8d877c');
const FAR_PATH = new THREE.Color('#8ea4a6');

function appendRoad(positions, colors, indices, road, width, color, lift) {
  const tint = new THREE.Color(color);
  const base = positions.length / 3;
  road.points.forEach((point, index) => {
    const [leftX, leftZ, rightX, rightZ] = roadOffset(road.points, index, width / 2);
    const ground = sampleGroundHeight(point[0], point[1]);
    const y = Math.max(ground, 0.06) + lift;
    const fade = hamasenAmount(point[0], point[1], ground);
    const far = farAmount(point[0], point[1]);
    let tone = tint;
    if (fade > 0) tone = tint.clone().lerp(CITY_ROAD, fade * 0.82);
    else if (far > 0) tone = tint.clone().lerp(FAR_PATH, far * 0.75);
    positions.push(leftX, y, leftZ, rightX, y, rightZ);
    colors.push(tone.r, tone.g, tone.b, tone.r, tone.g, tone.b);
  });
  for (let index = 0; index < road.points.length - 1; index += 1) {
    const a = base + (index * 2);
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
}

function Roads() {
  const geometry = useMemo(() => {
    const positions = [];
    const colors = [];
    const indices = [];
    MAP_PRACTICE_ROADS.forEach((road) => {
      if (road.points.length < 2) return;
      if (road.kind === 'foot' && road.width < 0.18) return;
      const style = ROAD_STYLE[road.kind] || ROAD_STYLE.drive;
      appendRoad(positions, colors, indices, road, road.width * style.edgeScale, style.edge, style.lift);
      appendRoad(positions, colors, indices, road, road.width, style.fill, style.lift + 0.016);
      if (road.kind === 'drive' && road.width >= 0.7) {
        appendRoad(positions, colors, indices, road, 0.045, '#c9b48a', style.lift + 0.03);
      }
    });
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    mesh.setIndex(indices);
    mesh.computeVertexNormals();
    return mesh;
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh geometry={geometry} receiveShadow raycast={() => null}>
      <meshStandardMaterial
        vertexColors
        roughness={0.92}
        metalness={0}
        side={THREE.DoubleSide}
        polygonOffset
        polygonOffsetFactor={-1}
        polygonOffsetUnits={-1}
      />
    </mesh>
  );
}

function PlantLayer({ plants, shrub = false }) {
  const trunkRef = useRef(null);
  const canopyRef = useRef(null);

  useLayoutEffect(() => {
    const canopy = canopyRef.current;
    const trunk = trunkRef.current;
    if (!canopy || (!shrub && !trunk)) return undefined;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const palette = shrub ? SHRUB_GREENS : TREE_GREENS;
    plants.forEach((plant, index) => {
      const [x, z, scale] = plant;
      const tint = Math.abs(Math.round((x * 13) + (z * 7))) % palette.length;
      const height = 0.82 + ((tint % 3) * 0.12);
      dummy.position.set(x, sampleGroundHeight(x, z), z);
      dummy.rotation.set(0, (x * 1.7) + z, 0);
      dummy.scale.set(scale, scale * height, scale * (0.88 + ((tint % 3) * 0.08)));
      dummy.updateMatrix();
      canopy.setMatrixAt(index, dummy.matrix);
      color.set(palette[tint]);
      canopy.setColorAt(index, color);
      if (trunk) trunk.setMatrixAt(index, dummy.matrix);
    });
    canopy.instanceMatrix.needsUpdate = true;
    if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true;
    if (trunk) trunk.instanceMatrix.needsUpdate = true;
    return undefined;
  }, [plants, shrub]);

  if (!plants.length) return null;

  return (
    <>
      {shrub ? null : (
        <instancedMesh ref={trunkRef} args={[TREE_TRUNK, null, plants.length]} frustumCulled={false} castShadow raycast={() => null}>
          <meshStandardMaterial color="#6e5640" roughness={1} />
        </instancedMesh>
      )}
      <instancedMesh
        ref={canopyRef}
        args={[shrub ? SHRUB_CANOPY : TREE_CANOPY, null, plants.length]}
        frustumCulled={false}
        castShadow
        raycast={() => null}
      >
        <meshStandardMaterial vertexColors color="#ffffff" roughness={1} />
      </instancedMesh>
    </>
  );
}

const PERSON_BODY = new THREE.CapsuleGeometry(0.05, 0.16, 3, 6);
PERSON_BODY.translate(0, 0.17, 0);
const PERSON_HEAD = new THREE.SphereGeometry(0.055, 7, 5);
PERSON_HEAD.translate(0, 0.32, 0);
const CAR_BODY = new THREE.BoxGeometry(0.2, 0.09, 0.46);
const CITY_BLOCK = new THREE.BoxGeometry(1, 1, 1);
CITY_BLOCK.translate(0, 0.5, 0);
const CITY_BLOCK_COLORS = ['#c4b8a6', '#b3aea4', '#a8b0b2', '#d2c8b8', '#9a948c'];
CAR_BODY.translate(0, 0.09, 0);
const CAR_CABIN = new THREE.BoxGeometry(0.16, 0.08, 0.2);
CAR_CABIN.translate(0, 0.16, -0.02);
const SHIRT_COLORS = ['#c4564a', '#3c6ea5', '#e4d2a2', '#2e3836', '#d07a45'];
const CAR_COLORS = ['#f4f1ea', '#c4564a', '#3c6ea5', '#2c3438', '#e2c56a'];

function segmentDistance(x, z, a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const lengthSq = (dx * dx) + (dz * dz) || 1;
  const t = Math.max(0, Math.min(1, (((x - a[0]) * dx) + ((z - a[1]) * dz)) / lengthSq));
  return Math.hypot(x - (a[0] + (dx * t)), z - (a[1] + (dz * t)));
}

function indexRoadCells(accept) {
  const cells = new Map();
  MAP_PRACTICE_ROADS.forEach((road) => {
    if (!accept(road)) return;
    for (let index = 0; index < road.points.length - 1; index += 1) {
      const segment = [road.points[index], road.points[index + 1], road.width];
      segment.slice(0, 2).forEach((point) => {
        const key = `${Math.floor(point[0] / 6)}:${Math.floor(point[1] / 6)}`;
        const list = cells.get(key);
        if (list) list.push(segment);
        else cells.set(key, [segment]);
      });
    }
  });
  return cells;
}

function hitsRoad(cells, x, z, padding) {
  const cx = Math.floor(x / 6);
  const cz = Math.floor(z / 6);
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dz = -1; dz <= 1; dz += 1) {
      const list = cells.get(`${cx + dx}:${cz + dz}`);
      if (!list) continue;
      if (list.some(([a, b, width]) => segmentDistance(x, z, a, b) < (width / 2) + padding)) return true;
    }
  }
  return false;
}

function insideBuilding(x, z) {
  return MAP_PRACTICE_BUILDINGS.some((building) => (
    building.footprint?.length > 2 && pointInRing(x, z, building.footprint)
  ));
}

function onCampusGround(x, z, maxHeight) {
  if (Math.hypot(x - CAMPUS_FOCUS[0], z - CAMPUS_FOCUS[1]) > 36) return false;
  const height = sampleGroundHeight(x, z);
  if (height < 0.4 || height > maxHeight) return false;
  const kind = coverKind(x, z);
  if (kind === 'water' || kind === 'beach') return false;
  return !insideBuilding(x, z);
}

function walkRoad(road, spacing, visit) {
  let carried = spacing;
  for (let index = 1; index < road.points.length; index += 1) {
    const previous = road.points[index - 1];
    const point = road.points[index];
    const dx = point[0] - previous[0];
    const dz = point[1] - previous[1];
    const length = Math.hypot(dx, dz);
    if (length < 0.05) continue;
    let traveled = carried;
    while (traveled <= length) {
      const t = traveled / length;
      visit(
        previous[0] + (dx * t),
        previous[1] + (dz * t),
        dx / length,
        dz / length,
      );
      traveled += spacing;
    }
    carried = traveled - length;
  }
}

function scenePlants() {
  const driveCells = indexRoadCells((road) => road.kind !== 'foot');
  const trees = [];
  const shrubs = [];
  MAP_PRACTICE_PLANTS.forEach((plant) => {
    const [x, z] = plant;
    const height = sampleGroundHeight(x, z);
    if (height < 0.7 || insideSports(x, z) || insideScienceCourt(x, z) || insideHillSign(x, z) || hamasenAmount(x, z, height) > 0.5) return;
    const far = farAmount(x, z);
    if (far > 0.78) return;
    const grove = terrainGrain(Math.floor(x / 7), Math.floor(z / 7));
    const speck = terrainGrain(x, z);
    if (far > 0.22 && speck < 0.42 + (far * 0.5)) return;
    if (height >= 2.6) {
      if (grove < 0.36 || speck < 0.14) return;
      if (plant[3] === 1) shrubs.push(plant);
      else trees.push(plant);
      return;
    }
    if (grove < 0.62 || speck < 0.4 || insideBuilding(x, z)) return;
    shrubs.push([x, z, 0.75 + (speck * 0.4), 1]);
  });
  let side = 1;
  MAP_PRACTICE_ROADS.forEach((road) => {
    if (road.kind !== 'foot' || road.width < 0.18) return;
    walkRoad(road, 3.6, (x, z, dx, dz) => {
      side = -side;
      const offset = (road.width / 2) + 0.62;
      const px = x + (-dz * offset * side);
      const pz = z + (dx * offset * side);
      if (!onCampusGround(px, pz, 3.3) || hitsRoad(driveCells, px, pz, 0.25) || insideSports(px, pz)) return;
      trees.push([px, pz, 0.9 + (terrainGrain(px, pz) * 0.5), 0]);
    });
  });
  return { trees, shrubs };
}

function sceneFigures() {
  const people = [];
  const cars = [];
  MAP_PRACTICE_ROADS.forEach((road) => {
    if (road.kind === 'foot' && road.width >= 0.18) {
      walkRoad(road, 6.4, (x, z, dx, dz) => {
        const px = x + (-dz * 0.12);
        const pz = z + (dx * 0.12);
        if (!onCampusGround(px, pz, 3.1)) return;
        people.push([px, pz, Math.atan2(dx, dz), terrainGrain(px, pz)]);
      });
    }
    if (road.kind === 'drive' && road.width >= 0.46) {
      walkRoad(road, 8.2, (x, z, dx, dz) => {
        const lane = Math.max(0.12, road.width * 0.22);
        const px = x + (-dz * lane);
        const pz = z + (dx * lane);
        if (!onCampusGround(px, pz, 4.2)) return;
        cars.push([px, pz, Math.atan2(dx, dz), terrainGrain(px + 3, pz)]);
      });
    }
  });
  return { people, cars };
}

function nearFunction(x, z) {
  return CAMPUS_FUNCTIONS.some((spot) => Math.hypot(x - spot.position[0], z - spot.position[1]) < 2.8);
}

function besideRoad(x, z, dx, dz, offset, driveCells, maxHeight) {
  const sides = terrainGrain(x + 2, z) > 0.5 ? [1, -1] : [-1, 1];
  for (let index = 0; index < sides.length; index += 1) {
    const side = sides[index];
    const px = x + (-dz * offset * side);
    const pz = z + (dx * offset * side);
    if (!onCampusGround(px, pz, maxHeight) || hitsRoad(driveCells, px, pz, 0.12) || nearFunction(px, pz) || insideSports(px, pz)) continue;
    return [px, pz];
  }
  return null;
}

function sceneDressing() {
  const driveCells = indexRoadCells((road) => road.kind !== 'foot');
  const roadCells = indexRoadCells(() => true);
  const lamps = [];
  const benches = [];
  const bins = [];
  const bikes = [];
  const bushes = [];
  const flowers = [];
  const parked = [];

  MAP_PRACTICE_ROADS.forEach((road) => {
    if (road.width < 0.18) return;
    if (road.kind === 'foot' || road.kind === 'service') {
      walkRoad(road, road.kind === 'service' ? 11 : 7.6, (x, z, dx, dz) => {
        const spot = besideRoad(x, z, dx, dz, (road.width / 2) + 0.58, driveCells, 2.8);
        if (!spot) return;
        lamps.push([spot[0], spot[1], Math.atan2(dx, dz), 0, 1.15]);
      });
      walkRoad(road, 13.5, (x, z, dx, dz) => {
        const spot = besideRoad(x, z, dx, dz, (road.width / 2) + 0.95, driveCells, 2.6);
        if (!spot) return;
        const tint = terrainGrain(spot[0], spot[1]);
        if (tint > 0.62) bikes.push([spot[0], spot[1], Math.atan2(dx, dz) + 1.15, tint, 1.45]);
        else benches.push([spot[0], spot[1], Math.atan2(dx, dz), tint, 1.3]);
      });
      walkRoad(road, 18, (x, z, dx, dz) => {
        const spot = besideRoad(x, z, dx, dz, (road.width / 2) + 0.72, driveCells, 2.6);
        if (!spot) return;
        bins.push([spot[0], spot[1], 0, 0, 1.15]);
      });
    }
    if (road.kind === 'drive' && road.width >= 0.46) {
      walkRoad(road, 5.6, (x, z, dx, dz) => {
        const spot = besideRoad(x, z, dx, dz, (road.width / 2) + 0.62, driveCells, 6.5);
        if (!spot) return;
        lamps.push([spot[0], spot[1], Math.atan2(dx, dz), 0, 1.15]);
      });
      walkRoad(road, 12, (x, z, dx, dz) => {
        const spot = besideRoad(x, z, dx, dz, (road.width / 2) + 0.78, driveCells, 4.6);
        if (!spot) return;
        parked.push([spot[0], spot[1], Math.atan2(dx, dz), terrainGrain(spot[0] + 2, spot[1])]);
      });
    }
  });

  for (let gx = -24; gx <= 36; gx += 3.1) {
    for (let gz = -6; gz <= 30; gz += 3.1) {
      const x = CAMPUS_FOCUS[0] + gx;
      const z = CAMPUS_FOCUS[1] + gz;
      const cell = terrainGrain(gx * 0.37, gz * 0.41);
      if (cell < 0.3) continue;
      const jx = x + ((terrainGrain(x, z) - 0.5) * 1.2);
      const jz = z + ((terrainGrain(z + 1.7, x) - 0.5) * 1.2);
      if (!onCampusGround(jx, jz, 6.8) || hitsRoad(roadCells, jx, jz, 0.05) || nearFunction(jx, jz) || insideSports(jx, jz) || insideParking(jx, jz) || insideScienceCourt(jx, jz)) continue;
      const tint = terrainGrain(jx + 4, jz);
      if (cell > 0.58) {
        bushes.push([jx, jz, tint * Math.PI, tint, 2.05]);
        bushes.push([jx + 0.85, jz + 0.45, tint, terrainGrain(jx, jz + 2), 1.35]);
      } else if (cell > 0.4) {
        flowers.push([jx, jz, tint * 6.2, tint, 1]);
      } else {
        benches.push([jx, jz, tint * 6.2, tint, 1.2]);
      }
    }
  }

  const inLawnPocket = (x, z) => x > 6 && x < 42 && z > 9 && z < 28;
  const clearOfSign = (x, z) => !CAMPUS_FUNCTIONS.some((spot) => (
    Math.hypot(x - spot.position[0], z - spot.position[1]) < 1.35
  ));
  MAP_PRACTICE_ROADS.forEach((road) => {
    if (road.kind !== 'foot' || road.width < 0.18) return;
    walkRoad(road, 3.2, (x, z, dx, dz) => {
      if (!inLawnPocket(x, z)) return;
      const side = terrainGrain(x + 1, z) > 0.5 ? 1 : -1;
      const offset = (road.width / 2) + 0.85;
      const px = x + (-dz * offset * side);
      const pz = z + (dx * offset * side);
      if (!inLawnPocket(px, pz) || !onCampusGround(px, pz, 3.2) || hitsRoad(driveCells, px, pz, 0.1) || !clearOfSign(px, pz) || insideSports(px, pz)) return;
      const tint = terrainGrain(px, pz);
      bushes.push([px, pz, Math.atan2(dx, dz), tint, tint > 0.5 ? 1.4 : 1.1]);
    });
  });
  for (let x = 7; x <= 41; x += 1.7) {
    for (let z = 10; z <= 27; z += 1.7) {
      const jx = x + ((terrainGrain(x, z) - 0.5) * 0.35);
      const jz = z + ((terrainGrain(z, x + 2) - 0.5) * 0.35);
      if (!onCampusGround(jx, jz, 3.2) || hitsRoad(roadCells, jx, jz, 0.2) || !clearOfSign(jx, jz) || insideSports(jx, jz) || insideParking(jx, jz) || insideScienceCourt(jx, jz)) continue;
      const pocket = hitsRoad(roadCells, jx, jz, 1.9);
      const cell = terrainGrain(x * 0.31, z * 0.27);
      if (!pocket && cell < 0.62) continue;
      const tint = terrainGrain(jx + 3, jz);
      bushes.push([jx, jz, tint * Math.PI, tint, pocket ? 1.35 : 1.05]);
    }
  }

  return { lamps, benches, bins, bikes, bushes, flowers, parked };
}

function Plants() {
  const { trees, shrubs } = useMemo(() => scenePlants(), []);
  return (
    <>
      <PlantLayer plants={trees} />
      <PlantLayer plants={shrubs} shrub />
    </>
  );
}

function FigureLayer({ figures, body, head, colors, lift, scale = 1, headColor = '#d9e6ee' }) {
  const bodyRef = useRef(null);
  const headRef = useRef(null);

  useLayoutEffect(() => {
    const bodyMesh = bodyRef.current;
    const headMesh = headRef.current;
    if (!bodyMesh || !headMesh) return undefined;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    figures.forEach((figure, index) => {
      const [x, z, heading, tint] = figure;
      dummy.position.set(x, sampleGroundHeight(x, z) + lift, z);
      dummy.rotation.set(0, heading, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      bodyMesh.setMatrixAt(index, dummy.matrix);
      headMesh.setMatrixAt(index, dummy.matrix);
      color.set(colors[Math.floor(tint * colors.length) % colors.length]);
      bodyMesh.setColorAt(index, color);
    });
    bodyMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
    return undefined;
  }, [colors, figures, lift, scale]);

  if (!figures.length) return null;

  return (
    <>
      <instancedMesh ref={bodyRef} args={[body, null, figures.length]} frustumCulled={false} castShadow receiveShadow raycast={() => null}>
        <meshStandardMaterial color="#ffffff" roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={headRef} args={[head, null, figures.length]} frustumCulled={false} castShadow raycast={() => null}>
        <meshStandardMaterial color={headColor} roughness={0.72} />
      </instancedMesh>
    </>
  );
}

function StreetLife() {
  const { people, cars } = useMemo(() => sceneFigures(), []);
  return (
    <>
      <FigureLayer figures={people} body={PERSON_BODY} head={PERSON_HEAD} colors={SHIRT_COLORS} lift={0.06} scale={1.35} headColor="#e6c7a4" />
      <FigureLayer figures={cars} body={CAR_BODY} head={CAR_CABIN} colors={CAR_COLORS} lift={0.1} scale={1.25} />
    </>
  );
}

function StaticLayer({ items, parts, lift = 0 }) {
  const meshRef = useRef([]);

  useLayoutEffect(() => {
    if (!items.length) return undefined;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    parts.forEach((part, partIndex) => {
      const mesh = meshRef.current[partIndex];
      if (!mesh) return;
      items.forEach((item, index) => {
        const [x, z, heading, tint, itemScale = 1] = item;
        dummy.position.set(x, sampleGroundHeight(x, z) + lift, z);
        dummy.rotation.set(0, heading || 0, 0);
        dummy.scale.setScalar(itemScale);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
        if (part.colors) {
          color.set(part.colors[Math.floor((tint || 0) * part.colors.length) % part.colors.length]);
          mesh.setColorAt(index, color);
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
    return undefined;
  }, [items, lift, parts]);

  if (!items.length) return null;

  return parts.map((part, index) => (
    <instancedMesh
      key={part.geometry.uuid}
      ref={(node) => { meshRef.current[index] = node; }}
      args={[part.geometry, null, items.length]}
      frustumCulled={false}
      castShadow
      receiveShadow
      raycast={() => null}
    >
      <meshStandardMaterial
        color={part.colors ? '#ffffff' : (part.color || '#ffffff')}
        vertexColors={Boolean(part.vertexColors)}
        roughness={part.roughness ?? 1}
      />
    </instancedMesh>
  ));
}

function westHillTrail() {
  return MAP_PRACTICE_ROADS.find((road) => {
    if (road.kind !== 'foot' || road.points.length < 40) return false;
    const [x, z] = road.points[0];
    const end = road.points[road.points.length - 1];
    return x < 5 && z < -12 && end[0] > 10 && end[1] > 8;
  });
}

function hillShoreDressing() {
  const road = westHillTrail();
  const trees = [];
  const shrubs = [];
  const rocks = [];
  const grass = [];
  if (!road) return { trees, shrubs, rocks, grass, trail: null };
  const positions = [];
  const indices = [];
  road.points.forEach((point, index) => {
    const [leftX, leftZ, rightX, rightZ] = roadOffset(road.points, index, 0.28);
    positions.push(
      leftX, sampleGroundHeight(leftX, leftZ) + 0.09, leftZ,
      rightX, sampleGroundHeight(rightX, rightZ) + 0.09, rightZ,
    );
  });
  for (let index = 0; index < road.points.length - 1; index += 1) {
    const start = index * 2;
    indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
  }
  const trail = new THREE.BufferGeometry();
  trail.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  trail.setIndex(indices);
  trail.computeVertexNormals();
  walkRoad(road, 5.2, (x, z, dx, dz) => {
    [1, -1].some((side) => {
      const px = x + (-dz * 1.25 * side);
      const pz = z + (dx * 1.25 * side);
      const height = sampleGroundHeight(px, pz);
      const kind = coverKind(px, pz);
      if (height < 0.8 || height > 4.4 || kind === 'beach' || kind === 'water' || insideBuilding(px, pz)) return false;
      trees.push([px, pz, 0.82 + (terrainGrain(px, pz) * 0.4)]);
      return true;
    });
  });
  walkRoad(road, 3.4, (x, z, dx, dz) => {
    const px = x + (-dz * 0.72);
    const pz = z + (dx * 0.72);
    const height = sampleGroundHeight(px, pz);
    const kind = coverKind(px, pz);
    if (height < 0.55 || kind === 'water' || insideBuilding(px, pz)) return;
    shrubs.push([px, pz, 0.7 + (terrainGrain(px + 1, pz) * 0.35), 1]);
  });
  walkRoad(road, 7.5, (x, z, dx, dz) => {
    const spots = [1, -1].map((side) => {
      const px = x + (-dz * 2.6 * side);
      const pz = z + (dx * 2.6 * side);
      return { px, pz, height: sampleGroundHeight(px, pz) };
    }).sort((a, b) => a.height - b.height);
    const spot = spots[0];
    const kind = coverKind(spot.px, spot.pz);
    if (spot.height < 0.4 || spot.height > 3.4 || kind === 'water' || insideBuilding(spot.px, spot.pz)) return;
    rocks.push(spot);
  });
  [
    [-5.2, -9.4], [-12.4, -22.6], [-16.8, -33.5], [-22.2, -40.8], [-27.4, -48.6],
  ].forEach(([x, z], index) => {
    const height = sampleGroundHeight(x, z);
    if (height < 0.2 || coverKind(x, z) === 'water') return;
    grass.push({ x, z, y: height, s: 0.7 + ((index % 3) * 0.15) });
  });
  return { trees, shrubs, rocks, grass, trail };
}

function HillShore() {
  const rockRef = useRef(null);
  const grassRef = useRef(null);
  const dressing = useMemo(() => hillShoreDressing(), []);
  const rockGeometry = useMemo(() => new THREE.BoxGeometry(0.55, 0.28, 0.42), []);
  const grassGeometry = useMemo(() => new THREE.ConeGeometry(0.22, 0.36, 5), []);
  useLayoutEffect(() => {
    const rockMesh = rockRef.current;
    const grassMesh = grassRef.current;
    const dummy = new THREE.Object3D();
    if (rockMesh) {
      dressing.rocks.forEach((rock, index) => {
        dummy.position.set(rock.px, rock.height + 0.08, rock.pz);
        dummy.rotation.set(0, index * 0.7, 0);
        dummy.scale.set(0.8 + ((index % 3) * 0.25), 0.7 + ((index % 2) * 0.3), 1);
        dummy.updateMatrix();
        rockMesh.setMatrixAt(index, dummy.matrix);
      });
      rockMesh.instanceMatrix.needsUpdate = true;
    }
    if (grassMesh) {
      dressing.grass.forEach((tuft, index) => {
        dummy.position.set(tuft.x, tuft.y + 0.16, tuft.z);
        dummy.rotation.set(0, index, 0);
        dummy.scale.setScalar(tuft.s);
        dummy.updateMatrix();
        grassMesh.setMatrixAt(index, dummy.matrix);
      });
      grassMesh.instanceMatrix.needsUpdate = true;
    }
  }, [dressing]);
  useEffect(() => () => {
    dressing.trail?.dispose();
    rockGeometry.dispose();
    grassGeometry.dispose();
  }, [dressing, grassGeometry, rockGeometry]);
  if (!dressing.trail) return null;
  return (
    <group raycast={() => null}>
      <mesh geometry={dressing.trail} receiveShadow raycast={() => null}>
        <meshStandardMaterial color="#cbb892" roughness={1} metalness={0} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
      <PlantLayer plants={dressing.trees} />
      <PlantLayer plants={dressing.shrubs} shrub />
      {dressing.rocks.length ? (
        <instancedMesh ref={rockRef} args={[rockGeometry, undefined, dressing.rocks.length]} frustumCulled={false} raycast={() => null}>
          <meshStandardMaterial color="#a89884" roughness={1} />
        </instancedMesh>
      ) : null}
      {dressing.grass.length ? (
        <instancedMesh ref={grassRef} args={[grassGeometry, undefined, dressing.grass.length]} frustumCulled={false} raycast={() => null}>
          <meshStandardMaterial color="#6e8f46" roughness={1} />
        </instancedMesh>
      ) : null}
    </group>
  );
}

function CampusDressing() {
  const dressing = useMemo(() => sceneDressing(), []);
  return (
    <>
      <StaticLayer items={dressing.lamps} parts={LAMP_PARTS} />
      <StaticLayer items={dressing.benches} parts={BENCH_PARTS} />
      <StaticLayer items={dressing.bins} parts={BIN_PARTS} />
      <StaticLayer items={dressing.bikes} parts={BIKE_PARTS} />
      <StaticLayer items={dressing.bushes} parts={BUSH_PARTS} />
      <StaticLayer items={dressing.flowers} parts={FLOWER_PARTS} />
      <FigureLayer figures={dressing.parked} body={CAR_BODY} head={CAR_CABIN} colors={CAR_COLORS} lift={0.1} scale={1.25} />
    </>
  );
}

function groundClearance(x, z) {
  return Math.max(sampleGroundHeight(x, z), 0.08);
}

const FLIGHT_DIRECTION = new THREE.Vector3(0.14, 0.46, 0.88).normalize();
const FLIGHT_SECONDS = 0.72;
const PULL_SECONDS = 2;
const PULL_FRAME_RATE = 144;
const PULL_EASE_FRAME = 144;
const MAX_DISTANCE = 48;
const PANEL_SHIFT = 1.5;

function easeOutCubic(amount) {
  return 1 - ((1 - amount) ** 3);
}

function pullAmount(elapsed) {
  // 144fps 的第 144 幀是第 1 秒：這之前等速，之後才減速。
  const easeStart = PULL_EASE_FRAME / PULL_FRAME_RATE;
  const span = Math.max(PULL_SECONDS - easeStart, 0.001);
  const cruise = 3 / (3 + span / easeStart);
  const t = Math.min(PULL_SECONDS, Math.max(0, elapsed));
  if (t <= easeStart) return (cruise / easeStart) * t;
  const s = (t - easeStart) / span;
  return cruise + ((1 - cruise) * easeOutCubic(s));
}

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function defaultPose(compact = false) {
  return {
    camera: new THREE.Vector3(
      CAMPUS_FOCUS[0] + 8 + VIEW_WEST,
      CAMPUS_FOCUS_HEIGHT + (compact ? 16.5 : 14.5),
      CAMPUS_FOCUS[1] + (compact ? 39 : 35) + VIEW_SOUTH,
    ),
    target: new THREE.Vector3(
      CAMPUS_FOCUS[0] + VIEW_WEST,
      CAMPUS_FOCUS_HEIGHT + 0.8,
      CAMPUS_FOCUS[1] + VIEW_SOUTH,
    ),
  };
}

function overviewCamera(fromPos, fromTarget, elapsed) {
  const offset = fromPos.clone().sub(fromTarget);
  const startLength = Math.max(offset.length(), 0.001);
  const pull = pullAmount(elapsed);
  const heading = Math.atan2(offset.x, offset.z);
  const delta = Math.atan2(Math.sin(-heading), Math.cos(-heading));
  const turned = heading + (delta * pull);
  const horizontal = Math.hypot(offset.x, offset.z);
  offset.x = Math.sin(turned) * horizontal;
  offset.z = Math.cos(turned) * horizontal;
  offset.setLength(THREE.MathUtils.lerp(startLength, MAX_DISTANCE, pull));
  return fromTarget.clone().add(offset);
}

function flightPose(id, compact = false) {
  const building = MAP_PRACTICE_BUILDINGS.find((item) => item.id === id && item.href);
  let focus = null;
  let span = 4;
  if (building) {
    const [x, z] = building.position;
    const look = buildingLook(building);
    const ground = sampleGroundHeight(x, z);
    const [width, , depth] = building.size;
    span = Math.max(width, depth, look.height);
    focus = new THREE.Vector3(x, ground + (look.height * 0.58), z);
  } else {
    const spot = CAMPUS_FUNCTIONS.find((item) => item.id === id);
    if (!spot) return null;
    const [x, z] = spot.position;
    if (spot.kind === 'cloud') {
      focus = new THREE.Vector3(x, spot.altitude + 0.35, z);
      span = 3.2;
    } else {
      focus = new THREE.Vector3(x, sampleGroundHeight(x, z) + 1.15, z);
      span = 2.4;
    }
  }
  const distance = Math.min(26, Math.max(15, 13 + (span * 0.72)));
  const offset = FLIGHT_DIRECTION.clone().multiplyScalar(compact ? distance * 1.12 : distance);
  const right = new THREE.Vector3()
    .crossVectors(offset.clone().negate().normalize(), new THREE.Vector3(0, 1, 0))
    .normalize();
  const towardCamera = offset.clone();
  towardCamera.y = 0;
  if (towardCamera.lengthSq() > 0) towardCamera.normalize();
  const target = focus.clone()
    .addScaledVector(right, compact ? 0 : PANEL_SHIFT)
    .addScaledVector(towardCamera, compact ? Math.min(3.2, span * 0.35) : 0);
  const camera = focus.clone().add(offset);
  const floor = groundClearance(camera.x, camera.z) + 0.4;
  if (camera.y < floor) camera.y = floor;
  return { target, camera };
}

function GroundedOrbit({
  selectedId,
  flightNonce,
  resetNonce,
  compact,
  onArrive,
}) {
  const controls = useRef(null);
  const flight = useRef(null);
  const introduced = useRef(false);
  const arrive = useRef(onArrive);
  const fromPos = useRef(new THREE.Vector3());
  const toPos = useRef(new THREE.Vector3());
  const fromTarget = useRef(new THREE.Vector3());
  const toTarget = useRef(new THREE.Vector3());
  arrive.current = onArrive;

  useEffect(() => {
    if (introduced.current) return undefined;
    const orbit = controls.current;
    if (!orbit?.object) return undefined;
    introduced.current = true;
    fromPos.current.copy(orbit.object.position);
    fromTarget.current.copy(orbit.target);
    flight.current = {
      elapsed: 0,
      duration: reducedMotion() ? 0 : PULL_SECONDS,
      id: null,
      overview: true,
    };
    orbit.enabled = false;
    return undefined;
  }, [compact]);

  useEffect(() => {
    if (!resetNonce) return undefined;
    const orbit = controls.current;
    if (!orbit?.object) return undefined;
    fromPos.current.copy(orbit.object.position);
    fromTarget.current.copy(orbit.target);
    flight.current = {
      elapsed: 0,
      duration: reducedMotion() ? 0 : PULL_SECONDS,
      id: null,
      overview: true,
    };
    orbit.enabled = false;
    return undefined;
  }, [resetNonce]);

  useEffect(() => {
    if (!flightNonce) return undefined;
    const orbit = controls.current;
    const pose = flightPose(selectedId, compact);
    if (!orbit?.object || !pose) return undefined;
    fromPos.current.copy(orbit.object.position);
    fromTarget.current.copy(orbit.target);
    toTarget.current.copy(pose.target);
    toPos.current.copy(pose.camera);
    flight.current = {
      elapsed: 0,
      duration: reducedMotion() ? 0 : FLIGHT_SECONDS,
      id: selectedId,
    };
    orbit.enabled = false;
    return undefined;
  }, [compact, flightNonce, selectedId]);

  useFrame((_, delta) => {
    const orbit = controls.current;
    if (!orbit?.target || !orbit.object) return;
    const camera = orbit.object;
    const move = flight.current;
    if (move) {
      move.elapsed += delta;
      const amount = move.duration <= 0 ? 1 : Math.min(1, move.elapsed / move.duration);
      const eased = move.duration <= 0 ? 1 : easeOutCubic(amount);
      if (move.overview) {
        const elapsed = move.duration <= 0 ? PULL_SECONDS : move.elapsed;
        camera.position.copy(overviewCamera(fromPos.current, fromTarget.current, elapsed));
        orbit.target.copy(fromTarget.current);
      } else {
        camera.position.lerpVectors(fromPos.current, toPos.current, eased);
        orbit.target.lerpVectors(fromTarget.current, toTarget.current, eased);
      }
      const cameraFloor = groundClearance(camera.position.x, camera.position.z) + 0.4;
      if (camera.position.y < cameraFloor) camera.position.y = cameraFloor;
      const targetFloor = groundClearance(orbit.target.x, orbit.target.z) + 0.15;
      if (orbit.target.y < targetFloor) orbit.target.y = targetFloor;
      camera.lookAt(orbit.target);
      if (amount >= 1) {
        const arrivedId = move.id;
        flight.current = null;
        orbit.enabled = true;
        orbit.update();
        arrive.current?.(arrivedId);
      }
      return;
    }
    const cameraFloor = groundClearance(camera.position.x, camera.position.z) + 0.4;
    if (camera.position.y < cameraFloor) camera.position.y = cameraFloor;
    const targetFloor = groundClearance(orbit.target.x, orbit.target.z) + 0.15;
    if (orbit.target.y < targetFloor) orbit.target.y = targetFloor;
  }, -2);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      minPolarAngle={1.05}
      maxPolarAngle={Math.PI / 2.15}
      minDistance={8}
      maxDistance={MAX_DISTANCE}
      target={[
        CAMPUS_FOCUS[0] + VIEW_WEST,
        CAMPUS_FOCUS_HEIGHT + 0.8,
        CAMPUS_FOCUS[1] + VIEW_SOUTH,
      ]}
    />
  );
}

function cityBlocks() {
  const placed = [];
  for (let x = 86; x <= 168; x += 4.7) {
    for (let z = 48; z <= 120; z += 5) {
      const px = x + ((terrainGrain(x, z) - 0.5) * 1.7);
      const pz = z + ((terrainGrain(z + 3, x) - 0.5) * 1.7);
      const ground = sampleGroundHeight(px, pz);
      if (hamasenAmount(px, pz, ground) < 0.45) continue;
      if (terrainGrain(px * 0.65, pz * 0.65) < 0.4) continue;
      if (insideBuilding(px, pz)) continue;
      placed.push([
        px,
        pz,
        ground,
        0.85 + (terrainGrain(px + 1.3, pz) * 1.45),
        0.36 + (terrainGrain(px + 8, pz + 2) * 0.9),
        0.75 + (terrainGrain(pz, px + 4) * 1.15),
        terrainGrain(px + 2, pz + 6),
      ]);
    }
  }
  return placed;
}

function DistantCity() {
  const blocks = useMemo(() => cityBlocks(), []);
  const meshRef = useRef(null);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return undefined;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    blocks.forEach((block, index) => {
      const [x, z, ground, wide, tall, deep, tint] = block;
      dummy.position.set(x, ground, z);
      dummy.scale.set(wide, tall, deep);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      color.set(CITY_BLOCK_COLORS[Math.floor(tint * CITY_BLOCK_COLORS.length) % CITY_BLOCK_COLORS.length]);
      mesh.setColorAt(index, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return undefined;
  }, [blocks]);

  if (!blocks.length) return null;

  return (
    <instancedMesh ref={meshRef} args={[CITY_BLOCK, null, blocks.length]} frustumCulled={false} raycast={() => null}>
      <meshStandardMaterial color="#ffffff" roughness={0.92} />
    </instancedMesh>
  );
}

const HILL_SIGN = '國立中山大學';
const HILL_SIGN_CENTER = [38.5, -9];
const HILL_LETTER_PITCH = 4.4;
const HILL_LETTER_WIDTH = 4.1;
const HILL_LETTER_HEIGHT = 5.4;

function hillSignLetters() {
  const [centerX, centerZ] = HILL_SIGN_CENTER;
  const cameraX = CAMPUS_FOCUS[0] + 8 + VIEW_WEST;
  const cameraZ = CAMPUS_FOCUS[1] + 22 + VIEW_SOUTH;
  const dx = cameraX - centerX;
  const dz = cameraZ - centerZ;
  const yaw = Math.atan2(dx, dz);
  const mid = (HILL_SIGN.length - 1) / 2;
  return [...HILL_SIGN].map((char, index) => ({
    char,
    x: centerX + ((index - mid) * HILL_LETTER_PITCH),
    z: centerZ,
    yaw,
  }));
}

const HILL_SIGN_LETTERS = hillSignLetters();

function insideHillSign(x, z) {
  return HILL_SIGN_LETTERS.some((letter) => Math.hypot(x - letter.x, z - letter.z) < 3.4);
}

function letterTexture(char) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, 256, 256);
  context.fillStyle = '#ffffff';
  context.font = '700 188px "Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineWidth = 8;
  context.lineJoin = 'round';
  context.strokeStyle = '#3a322c';
  context.strokeText(char, 128, 136);
  context.fillStyle = '#ffffff';
  context.fillText(char, 128, 136);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function HillLetter({ char, x, z, yaw }) {
  const texture = useMemo(() => letterTexture(char), [char]);
  const ground = sampleGroundHeight(x, z);
  const height = HILL_LETTER_HEIGHT;
  const width = HILL_LETTER_WIDTH;
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group position={[x, ground + (height * 0.46), z]} rotation={[0, yaw, 0]} raycast={() => null}>
      {[-0.18, 0.18].map((side) => (
        <mesh key={side} position={[side * width, -height * 0.42, 0.04]} raycast={() => null}>
          <boxGeometry args={[0.14, height * 0.24, 0.14]} />
          <meshStandardMaterial color="#d5cec2" roughness={0.9} />
        </mesh>
      ))}
      {[0, 1, 2, 3].map((layer) => (
        <mesh key={layer} position={[0, 0, 0.1 + (layer * 0.056)]} raycast={() => null}>
          <planeGeometry args={[width, height]} />
          <meshStandardMaterial
            map={texture}
            color="#ffffff"
            transparent
            alphaTest={0.4}
            roughness={0.78}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </group>
  );
}

function HillSign() {
  return (
    <group raycast={() => null}>
      {HILL_SIGN_LETTERS.map((letter) => (
        <HillLetter
          key={letter.char}
          char={letter.char}
          x={letter.x}
          z={letter.z}
          yaw={letter.yaw}
        />
      ))}
    </group>
  );
}

function Daylight({ lean = false }) {
  const light = useRef(null);
  const target = useRef(null);
  const gl = useThree((state) => state.gl);

  useLayoutEffect(() => {
    gl.shadowMap.enabled = !lean;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    const sun = light.current;
    const aim = target.current;
    if (!sun || !aim) return undefined;
    sun.target = aim;
    sun.castShadow = !lean;
    if (!lean) {
      sun.shadow.mapSize.set(2048, 2048);
      sun.shadow.bias = -0.00035;
      sun.shadow.normalBias = 0.012;
      const camera = sun.shadow.camera;
      camera.near = 8;
      camera.far = 190;
      camera.left = -72;
      camera.right = 72;
      camera.top = 72;
      camera.bottom = -72;
      camera.updateProjectionMatrix();
    }
    return undefined;
  }, [gl, lean]);

  return (
    <>
      <directionalLight
        ref={light}
        color="#fff1d4"
        position={[CAMPUS_FOCUS[0] - 78, 16, CAMPUS_FOCUS[1] + 4]}
        intensity={1.32}
        castShadow={!lean}
      />
      <object3D ref={target} position={[CAMPUS_FOCUS[0], 1, CAMPUS_FOCUS[1]]} />
    </>
  );
}

function WebGLGuard({ onLost }) {
  const gl = useThree((state) => state.gl);

  useEffect(() => {
    const canvas = gl.domElement;
    const lose = (event) => {
      event.preventDefault();
      onLost();
    };
    canvas.addEventListener('webglcontextlost', lose);
    return () => canvas.removeEventListener('webglcontextlost', lose);
  }, [gl, onLost]);

  return null;
}

function PracticeScene({
  selectedId,
  armedId,
  litId,
  flightNonce,
  resetNonce,
  compact,
  lean,
  onSelect,
  onLight,
  onArrive,
  onLost,
}) {
  return (
    <>
      <color attach="background" args={['#f4a15a']} />
      <hemisphereLight args={['#ffe0c2', '#e4c09a', 0.88]} />
      <Daylight lean={lean} />
      <DaySky />
      <SettingSun />
      <Sea />
      <Terrain />
      <Roads />
      <DistantCity />
      <SportsGround />
      <Plants />
      <HillShore />
      <HillSign />
      <StreetLife />
      <CampusDressing />
      <ToyFill />
      {CAMPUS_FUNCTIONS.map((spot) => (
        <FunctionSpot
          key={spot.id}
          spot={spot}
          selected={spot.id === armedId}
          lit={spot.id === litId}
          onSelect={onSelect}
          onLight={onLight}
        />
      ))}
      {MAP_PRACTICE_BUILDINGS.map((building) => (
        <Building
          key={building.id}
          building={building}
          base={buildingBase(building)}
          selected={building.id === armedId}
          lit={building.id === litId}
          onSelect={onSelect}
          onLight={onLight}
          compact={compact}
        />
      ))}
      <GroundedOrbit
        selectedId={selectedId}
        flightNonce={flightNonce}
        resetNonce={resetNonce}
        compact={compact}
        onArrive={onArrive}
      />
      <WebGLGuard onLost={onLost} />
    </>
  );
}

const FUNCTION_ENTRIES = [
  ...MAP_PRACTICE_BUILDINGS.filter((building) => building.href),
  ...CAMPUS_FUNCTIONS,
];
const LIBRARY_ID = 'osm-204056231';

export default function MapPracticePage() {
  const navigate = useNavigate();
  const stage = useMapStage();
  const [selectedId, setSelectedId] = useState(LIBRARY_ID);
  const [armedId, setArmedId] = useState(null);
  const [litId, setLitId] = useState(null);
  const [flightNonce, setFlightNonce] = useState(0);
  const [resetNonce, setResetNonce] = useState(0);
  const [flying, setFlying] = useState(true);
  const [sheet, setSheet] = useState('peek');
  const [webglOk, setWebglOk] = useState(canUseWebGL);
  const [pageHidden, setPageHidden] = useState(false);
  const selected = FUNCTION_ENTRIES.find((item) => item.id === selectedId)
    || MAP_PRACTICE_BUILDINGS.find((item) => item.id === selectedId)
    || MAP_PRACTICE_BUILDINGS[0];
  const choose = (id) => {
    setSelectedId(id);
    setArmedId(id);
    setFlightNonce((value) => value + 1);
    setFlying(true);
    if (stage.compact) setSheet('peek');
  };
  const resetView = () => {
    setResetNonce((value) => value + 1);
    setFlying(true);
  };
  const finishFlight = (id) => {
    setFlying(false);
    if (!id) return;
    const entry = FUNCTION_ENTRIES.find((item) => item.id === id);
    if (entry?.href) navigate(entry.href);
  };
  const cycleSheet = () => {
    setSheet((value) => {
      if (value === 'collapsed') return 'peek';
      if (value === 'peek') return 'open';
      return 'collapsed';
    });
  };

  useEffect(() => {
    const onVisibility = () => setPageHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (!flying) return undefined;
    const timer = window.setTimeout(() => setFlying(false), 2800);
    return () => window.clearTimeout(timer);
  }, [flying, flightNonce, resetNonce]);

  const pose = defaultPose(stage.compact);
  const frameloop = pageHidden
    ? 'never'
    : (flying || (!stage.compact && !stage.lean) ? 'always' : 'demand');
  const showMap = webglOk;

  return (
    <div className={[
      'map-practice',
      stage.compact ? 'map-practice--compact' : '',
      showMap ? '' : 'map-practice--fallback',
    ].filter(Boolean).join(' ')}>
      {showMap ? (
        <div className="map-practice__stage" aria-hidden="true">
          <Canvas
            camera={{
              position: pose.camera.toArray(),
              fov: 42,
            }}
            shadows={stage.lean ? false : 'soft'}
            dpr={stage.lean ? [1, 1] : [1, 1.5]}
            frameloop={frameloop}
          >
            <Suspense fallback={null}>
              <PracticeScene
                selectedId={selected.id}
                armedId={armedId}
                litId={litId}
                flightNonce={flightNonce}
                resetNonce={resetNonce}
                compact={stage.compact}
                lean={stage.lean}
                onSelect={choose}
                onLight={setLitId}
                onArrive={finishFlight}
                onLost={() => setWebglOk(false)}
              />
            </Suspense>
          </Canvas>
        </div>
      ) : null}

      {showMap ? (
        <button type="button" className="map-practice__reset" onClick={resetView}>
          回到全景
        </button>
      ) : null}

      <aside
        className={[
          'map-practice__panel',
          showMap ? 'map-practice__panel--hidden' : '',
          stage.compact && showMap ? 'map-practice__panel--sheet' : '',
          stage.compact && showMap ? `map-practice__panel--${sheet}` : '',
        ].filter(Boolean).join(' ')}
      >
        {stage.compact && showMap ? (
          <button
            type="button"
            className="map-practice__sheet-handle"
            aria-expanded={sheet !== 'collapsed'}
            tabIndex={-1}
            onClick={cycleSheet}
          >
            <span className="map-practice__sheet-grip" />
            <span className="map-practice__sheet-label">
              {sheet === 'open' ? '收合功能' : selected.name}
            </span>
          </button>
        ) : null}
        <div className="map-practice__sheet-body">
          <div className="map-practice__intro">
            <p className="map-practice__kicker">練習場</p>
            <h1 className="map-practice__title">3D 地圖</h1>
          </div>
          <p className="map-practice__note">
            {showMap
              ? (stage.compact
                ? '點功能名稱，鏡頭會飛到該處，再進入頁面。單指可以旋轉，雙指可以縮放。'
                : '點功能名稱，鏡頭會飛到該處，再進入頁面。拖曳可以旋轉，滾輪可以拉近。')
              : '這台裝置目前無法顯示立體地圖，仍可從下面的功能進入頁面。'}
          </p>
          <ul className="map-practice__functions">
            {FUNCTION_ENTRIES.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="map-practice__function"
                  aria-pressed={item.id === selected.id}
                  tabIndex={showMap ? -1 : undefined}
                  onClick={() => choose(item.id)}
                >
                  {item.name}
                </button>
              </li>
            ))}
          </ul>
          <div className="map-practice__detail">
            <p className="map-practice__summary">{selected.href ? selected.name : (selected.place || selected.name)}</p>
            {selected.href && selected.place ? (
              <p className="map-practice__where">在{selected.place}</p>
            ) : null}
            <p className="map-practice__body">{selected.summary}</p>
            {selected.href ? (
              <Link className="map-practice__link" to={selected.href} tabIndex={showMap ? -1 : undefined}>
                前往{selected.name}
              </Link>
            ) : null}
          </div>
        </div>
      </aside>
    </div>
  );
}
