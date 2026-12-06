import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { sampleGroundHeight } from './mapPracticeTerrain';

const TRACK_OUTER = [
  [20.64, 64.37], [20.56, 71.62], [20.46, 78.88], [21.89, 78.94], [22.06, 79.26],
  [22.41, 79.68], [22.92, 80.16], [23.57, 80.52], [24.14, 80.79], [24.91, 80.99],
  [25.58, 81.06], [26.27, 81.01], [27.04, 80.8], [27.6, 80.58], [28.13, 80.22],
  [28.69, 79.73], [29.31, 78.95], [30.26, 78.95], [30.39, 70.94], [30.5, 64.48],
  [29.43, 64.44], [28.82, 63.77], [28.35, 63.37], [27.75, 63.02], [27.07, 62.82],
  [26.19, 62.64], [25.65, 62.63], [25.17, 62.66], [24.62, 62.78], [24.06, 62.92],
  [23.55, 63.11], [23.11, 63.35], [22.65, 63.69], [22.27, 64.06], [22.02, 64.38],
];

const BASKETBALL = [
  [
    [18.22, 62.03], [18.3, 58.82], [19.21, 58.84], [19.22, 58.3], [24.12, 58.42],
    [24.11, 58.92], [24.99, 58.94], [24.95, 60.49], [24.9, 62.3], [24.06, 62.28],
    [24.05, 62.86], [19.18, 62.74], [19.2, 62.05],
  ],
  [
    [26.43, 62.19], [26.45, 60.52], [26.48, 58.75], [32.73, 58.85], [32.67, 62.29],
  ],
];

const VOLLEYBALL = [
  [[30.48, 79.64], [30.59, 72.63], [32.69, 72.66], [32.58, 79.67]],
  [[30.68, 63.88], [32.8, 63.9], [32.74, 70.73], [30.62, 70.71]],
];

const TENNIS = [
  [10.87, 61.4], [17.17, 61.45], [17.11, 68.82], [10.81, 68.77],
];

const MARINE_TENNIS = [
  [-14.79, -36.3], [-13.97, -34.17], [-11.45, -35.14], [-12.27, -37.27],
];

const BASEBALL = [
  [-2.35, 68.09], [7.21, 64.2], [8.02, 64.69], [8.8, 76.93],
  [0.3, 74.54], [-0.46, 74.27], [-1.08, 73.86], [-1.72, 73.08],
];

const POOLS = [
  [[11.83, 76.68], [11.84, 74.46], [16.74, 74.49], [16.72, 76.7]],
  [[14.33, 78.2], [14.33, 76.97], [16.74, 76.97], [16.74, 78.2]],
];

const DIKE = [
  [33.51, 84.39], [33.11, 84.61], [32.93, 84.56], [17.6, 80.44],
  [11.5, 78.74], [9.66, 78.23], [-2.45, 74.78], [-13.02, 71.78],
];

const BEACH_WALL = [
  [16.37, 55.52], [16.49, 47.71], [17.13, 43.02], [17.36, 41.37],
  [16.22, 35.97], [14.02, 31.16], [13.62, 25.75], [13.15, 20.96],
  [12.22, 18.88], [7.47, 15.69], [-0.33, 10.53],
];

const BREAKWATERS = [
  [[-9.74, 51.92], [-10.28, 56.49], [-9.95, 58.05]],
  [[-20.52, -23.01], [-21.65, -21.64], [-23.06, -19.41], [-24.62, -15.41], [-24.59, -12.48], [-24.01, -8.57]],
];

const GROYNE = [[-0.24, 63.74], [-5.13, 66.12]];

const SAND_EDGE = [
  [-12.5, 10], [-12, 14], [-12, 18], [-11.5, 22], [-11, 26], [-10.5, 30],
  [-10.5, 34], [-11.5, 38], [-14.5, 42], [-19, 46], [-22, 50], [-23, 54],
  [-23, 58], [-23, 62], [-21.5, 66],
];

const ROCKY_SHORE = [
  [33, 86], [36, 84], [34, 89], [38, 87], [35, 92], [39, 90], [37, 95],
];

const STANDS = [
  [
    [18.3, 64.82], [20.42, 64.84], [20.28, 78.41], [18.18, 78.39],
    [18.24, 73.19], [17.74, 73.19], [17.78, 69.24], [18.26, 69.24],
  ],
  [
    [10.67, 73.92], [17.12, 73.92], [17.12, 73.02], [15.19, 73.02],
    [15.19, 72.42], [12.65, 72.42], [12.65, 72.91], [10.67, 72.91],
  ],
  [
    [10.72, 68.95], [17.18, 68.96], [17.17, 69.78], [15.19, 69.77],
    [15.19, 70.32], [12.74, 70.32], [12.74, 69.68], [10.72, 69.68],
  ],
];

const SPORTS_RINGS = [
  TRACK_OUTER, ...BASKETBALL, ...VOLLEYBALL, TENNIS, MARINE_TENNIS, BASEBALL, ...POOLS, ...STANDS,
];

function openRing(ring) {
  if (ring.length > 1) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] === last[0] && first[1] === last[1]) return ring.slice(0, -1);
  }
  return ring;
}

function signedArea(ring) {
  const points = openRing(ring);
  let sum = 0;
  for (let index = 0; index < points.length; index += 1) {
    const [x1, z1] = points[index];
    const [x2, z2] = points[(index + 1) % points.length];
    sum += (x1 * z2) - (x2 * z1);
  }
  return sum;
}

function pointInRing(x, z, ring) {
  const points = openRing(ring);
  let inside = false;
  for (let index = 0, previous = points.length - 1; index < points.length; previous = index, index += 1) {
    const [x1, z1] = points[index];
    const [x2, z2] = points[previous];
    const crosses = (z1 > z) !== (z2 > z);
    if (crosses && x < ((x2 - x1) * (z - z1)) / (z2 - z1) + x1) inside = !inside;
  }
  return inside;
}

const PARKING_LOTS = [
  [[26.7, 29.06], [30.11, 29.07], [30.1, 32.4], [26.69, 32.38]],
  [[26.83, 34.74], [29.48, 34.75], [29.47, 36.54], [26.82, 36.53]],
  [[32.65, 16.2], [36.68, 16.23], [36.67, 17.11], [32.65, 17.08]],
  [[20.2, 17.22], [24.06, 17.53], [24.24, 16.02], [20.46, 15.5]],
  [[72.9, 56.53], [76.04, 58.18], [75.6, 60.54], [71.71, 58.97]],
  [[69.95, 63.01], [70.11, 64.74], [65.86, 64.93], [66.13, 63.67], [67.26, 63.07]],
];

function ringHas(ring, x, z) {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const [xi, zi] = ring[index];
    const [xj, zj] = ring[previous];
    const crosses = (zi > z) !== (zj > z);
    if (crosses && x < (((xj - xi) * (z - zi)) / ((zj - zi) || 1e-6)) + xi) inside = !inside;
  }
  return inside;
}

export function insideParking(x, z) {
  return PARKING_LOTS.some((ring) => ringHas(ring, x, z));
}

const SCIENCE_PADS = [
  [[39.48, 21.32], [41.95, 21.32], [41.95, 24.78], [39.48, 24.78]],
  [[39.42, 29.12], [41.95, 29.12], [41.95, 36.52], [39.42, 36.52]],
  [[45.1, 21.32], [49.02, 21.32], [49.02, 24.72], [45.1, 24.72]],
  [[45.15, 27.15], [48.95, 27.15], [48.95, 28.65], [45.15, 28.65]],
];

const PERGOLA_RUNS = [[17.7, 20.85], [25.2, 28.8], [37.05, 43.6]];

export function insideScienceCourt(x, z) {
  return SCIENCE_PADS.some((ring) => ringHas(ring, x, z));
}

const LOT_COLORS = ['#f4f1ea', '#c4564a', '#3c6ea5', '#2c3438', '#e2c56a'];

function lotSpan(ring) {
  const xs = ring.map((point) => point[0]);
  const zs = ring.map((point) => point[1]);
  return {
    x0: Math.min(...xs) + 0.12,
    x1: Math.max(...xs) - 0.12,
    z0: Math.min(...zs) + 0.12,
    z1: Math.max(...zs) - 0.12,
  };
}

function stallShapes(ring) {
  const { x0, x1, z0, z1 } = lotSpan(ring);
  const shapes = [];
  const stroke = 0.03;
  if ((x1 - x0) >= (z1 - z0)) {
    for (let z = z0; z <= z1 + 0.001; z += 0.34) shapes.push(bar(x0, z, x1, z + stroke));
  } else {
    for (let x = x0; x <= x1 + 0.001; x += 0.34) shapes.push(bar(x, z0, x + stroke, z1));
  }
  return shapes;
}

function lotCars(ring, shift) {
  const { x0, x1, z0, z1 } = lotSpan(ring);
  const cars = [];
  let index = 0;
  if ((x1 - x0) >= (z1 - z0)) {
    for (let z = z0 + 0.17; z < z1 - 0.08; z += 0.34) {
      if (index % 2 === 0) {
        cars.push({ x: ((x0 + x1) / 2) - 0.2, z, ry: Math.PI / 2, tint: (index + shift) % LOT_COLORS.length });
      }
      index += 1;
    }
  } else {
    for (let x = x0 + 0.17; x < x1 - 0.08; x += 0.34) {
      if (index % 2 === 0) {
        cars.push({ x, z: (z0 + z1) / 2, ry: 0, tint: (index + shift) % LOT_COLORS.length });
      }
      index += 1;
    }
  }
  return cars;
}

const STREET_VERGE = [];
for (let z = 18.6; z <= 43; z += 1.55) {
  const blocked = [25.63, 31.9, 34.24, 44.26].some((cross) => Math.abs(z - cross) < 0.9);
  if (!blocked) STREET_VERGE.push([34.75, z]);
}

function LotCars({ cars }) {
  const bodyRef = useRef(null);
  const cabinRef = useRef(null);
  const body = useMemo(() => {
    const geometry = new THREE.BoxGeometry(0.18, 0.08, 0.4);
    geometry.translate(0, 0.08, 0);
    return geometry;
  }, []);
  const cabin = useMemo(() => {
    const geometry = new THREE.BoxGeometry(0.14, 0.07, 0.18);
    geometry.translate(0, 0.15, -0.02);
    return geometry;
  }, []);
  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    cars.forEach((car, index) => {
      dummy.position.set(car.x, sampleGroundHeight(car.x, car.z), car.z);
      dummy.rotation.set(0, car.ry, 0);
      dummy.updateMatrix();
      bodyRef.current.setMatrixAt(index, dummy.matrix);
      cabinRef.current.setMatrixAt(index, dummy.matrix);
      color.set(LOT_COLORS[car.tint]);
      bodyRef.current.setColorAt(index, color);
    });
    bodyRef.current.instanceMatrix.needsUpdate = true;
    cabinRef.current.instanceMatrix.needsUpdate = true;
    if (bodyRef.current.instanceColor) bodyRef.current.instanceColor.needsUpdate = true;
  }, [cars]);
  useEffect(() => () => {
    body.dispose();
    cabin.dispose();
  }, [body, cabin]);
  if (!cars.length) return null;
  return (
    <group raycast={() => null}>
      <instancedMesh ref={bodyRef} args={[body, undefined, cars.length]} frustumCulled={false} raycast={() => null}>
        <meshStandardMaterial roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={cabinRef} args={[cabin, undefined, cars.length]} frustumCulled={false} raycast={() => null}>
        <meshStandardMaterial color="#d9e6ee" roughness={0.7} />
      </instancedMesh>
    </group>
  );
}

function HedgeRow({ x, z0, z1, step = 0.72 }) {
  const hedges = [];
  for (let z = z0; z <= z1 + 0.001; z += step) hedges.push(z);
  return hedges.map((z, index) => (
    <mesh key={`${x}-${z}`} position={[x, sampleGroundHeight(x, z) + 0.09, z]} raycast={() => null}>
      <boxGeometry args={[0.28, 0.18, 0.46]} />
      <meshStandardMaterial color={index % 2 ? '#6e9844' : '#86b45e'} roughness={1} />
    </mesh>
  ));
}

function YardBench({ x, z, rotation = 0 }) {
  const y = sampleGroundHeight(x, z);
  return (
    <group position={[x, y, z]} rotation={[0, rotation, 0]} raycast={() => null}>
      <mesh position={[0, 0.1, 0]} raycast={() => null}>
        <boxGeometry args={[0.46, 0.05, 0.18]} />
        <meshStandardMaterial color="#c4a882" roughness={1} />
      </mesh>
      <mesh position={[0, 0.2, -0.07]} raycast={() => null}>
        <boxGeometry args={[0.46, 0.16, 0.04]} />
        <meshStandardMaterial color="#8d6848" roughness={1} />
      </mesh>
    </group>
  );
}

function YardBloom({ x, z, color }) {
  const y = sampleGroundHeight(x, z);
  return (
    <group position={[x, y, z]} raycast={() => null}>
      <mesh position={[0, 0.04, 0]} raycast={() => null}>
        <boxGeometry args={[0.34, 0.08, 0.34]} />
        <meshStandardMaterial color="#6e9844" roughness={1} />
      </mesh>
      <mesh position={[0, 0.12, 0]} raycast={() => null}>
        <sphereGeometry args={[0.07, 6, 4]} />
        <meshStandardMaterial color={color} roughness={1} />
      </mesh>
    </group>
  );
}

function WalkCover() {
  return PERGOLA_RUNS.map(([z0, z1]) => {
    const posts = [];
    for (let z = z0; z <= z1 + 0.01; z += 1.4) posts.push(z);
    const y0 = sampleGroundHeight(42.55, posts[0]);
    const y1 = sampleGroundHeight(42.55, posts[posts.length - 1]);
    const length = posts[posts.length - 1] - posts[0];
    return (
      <group key={z0} raycast={() => null}>
        {posts.map((z) => (
          <mesh key={z} position={[42.55, sampleGroundHeight(42.55, z) + 0.3, z]} raycast={() => null}>
            <boxGeometry args={[0.08, 0.6, 0.08]} />
            <meshStandardMaterial color="#f4efe6" roughness={1} />
          </mesh>
        ))}
        <mesh position={[42.55, ((y0 + y1) / 2) + 0.58, (posts[0] + posts[posts.length - 1]) / 2]} raycast={() => null}>
          <boxGeometry args={[0.18, 0.05, length + 0.1]} />
          <meshStandardMaterial color="#d9d0c2" roughness={1} />
        </mesh>
      </group>
    );
  });
}

function ScienceYard() {
  const pads = useMemo(() => SCIENCE_PADS.map((ring) => polygonShape(ring)), []);
  return (
    <group raycast={() => null}>
      {pads.map((shape, index) => (
        <Surface key={`science-${index}`} shape={shape} color={index < 2 ? '#e7dfd0' : '#f4eee2'} lift={0.05} />
      ))}
      <WalkCover />
      <HedgeRow x={39.68} z0={21.55} z1={24.5} />
      <HedgeRow x={39.62} z0={29.4} z1={36.2} step={0.85} />
      <YardBench x={40.9} z={22.15} />
      <YardBench x={40.9} z={23.9} rotation={Math.PI} />
      <YardBench x={40.85} z={30.4} />
      <YardBench x={40.85} z={33.2} rotation={Math.PI} />
      <YardBench x={40.85} z={35.5} />
      <YardBloom x={40.15} z={23.05} color="#e07a8a" />
      <YardBloom x={40.15} z={31.8} color="#f2d36b" />
      <YardBloom x={40.15} z={34.4} color="#e07a8a" />
      <YardBench x={45.45} z={23.05} rotation={Math.PI / 2} />
      <YardBench x={48.65} z={23.05} rotation={-Math.PI / 2} />
      <YardBloom x={46.4} z={22.2} color="#f2d36b" />
      <YardBloom x={47.6} z={23.85} color="#e07a8a" />
      <YardBench x={46.9} z={27.9} />
    </group>
  );
}

function StreetVerge() {
  return (
    <group raycast={() => null}>
      {STREET_VERGE.map(([x, z], index) => {
        const y = sampleGroundHeight(x, z);
        const flower = index % 3 === 1;
        return (
          <group key={`${x}-${z}`} position={[x, y, z]}>
            <mesh position={[0, 0.08, 0]} raycast={() => null}>
              <boxGeometry args={[0.42, 0.16, 0.28]} />
              <meshStandardMaterial color={index % 2 ? '#6e9844' : '#86b45e'} roughness={1} />
            </mesh>
            {flower ? (
              <mesh position={[0.08, 0.18, 0]} raycast={() => null}>
                <sphereGeometry args={[0.07, 6, 4]} />
                <meshStandardMaterial color={index % 2 ? '#e07a8a' : '#f2d36b'} roughness={1} />
              </mesh>
            ) : null}
          </group>
        );
      })}
    </group>
  );
}

function ParkingGround() {
  const scene = useMemo(() => ({
    pads: PARKING_LOTS.map((ring) => polygonShape(ring)),
    lines: PARKING_LOTS.flatMap((ring) => stallShapes(ring)),
    cars: PARKING_LOTS.flatMap((ring, index) => lotCars(ring, index)),
  }), []);
  return (
    <group raycast={() => null}>
      {scene.pads.map((shape, index) => (
        <Surface key={`pad-${index}`} shape={shape} color="#c2bbb2" lift={0.04} />
      ))}
      {scene.lines.map((shape, index) => (
        <Surface key={`stall-${index}`} shape={shape} color="#f7f4ee" lift={0.065} />
      ))}
      <LotCars cars={scene.cars} />
      <StreetVerge />
    </group>
  );
}

export function insideSports(x, z) {
  return SPORTS_RINGS.some((ring) => pointInRing(x, z, ring));
}

function asDirection(ring, counterClockwise) {
  const points = openRing(ring);
  if ((signedArea(points) > 0) === counterClockwise) return points;
  return [...points].reverse();
}

function polygonShape(ring, holes = []) {
  const outer = asDirection(ring, true);
  const shape = new THREE.Shape();
  shape.moveTo(outer[0][0], outer[0][1]);
  outer.slice(1).forEach(([x, z]) => shape.lineTo(x, z));
  holes.forEach((hole) => {
    const inner = asDirection(hole, false);
    const path = new THREE.Path();
    path.moveTo(inner[0][0], inner[0][1]);
    inner.slice(1).forEach(([x, z]) => path.lineTo(x, z));
    shape.holes.push(path);
  });
  return shape;
}

function frame(x0, z0, x1, z1, stroke) {
  return polygonShape(
    [[x0, z0], [x1, z0], [x1, z1], [x0, z1]],
    [[
      [x0 + stroke, z0 + stroke],
      [x1 - stroke, z0 + stroke],
      [x1 - stroke, z1 - stroke],
      [x0 + stroke, z1 - stroke],
    ]],
  );
}

function bar(x0, z0, x1, z1) {
  return polygonShape([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
}

function annulus(cx, cz, outerRadius, innerRadius, segments = 28) {
  const outer = [];
  const inner = [];
  for (let index = 0; index < segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2;
    outer.push([cx + Math.cos(angle) * outerRadius, cz + Math.sin(angle) * outerRadius]);
    inner.push([cx + Math.cos(angle) * innerRadius, cz + Math.sin(angle) * innerRadius]);
  }
  return polygonShape(outer, [inner]);
}

function centroid(ring) {
  const points = openRing(ring);
  return [
    points.reduce((sum, point) => sum + point[0], 0) / points.length,
    points.reduce((sum, point) => sum + point[1], 0) / points.length,
  ];
}

function resample(ring, steps, center) {
  const points = openRing(ring).map(([x, z]) => ({
    angle: Math.atan2(z - center[1], x - center[0]),
    x,
    z,
  })).sort((a, b) => a.angle - b.angle);
  const samples = [];
  for (let index = 0; index < steps; index += 1) {
    const angle = -Math.PI + ((index / steps) * Math.PI * 2);
    let found = [points[0].x, points[0].z];
    for (let pointIndex = 0; pointIndex < points.length; pointIndex += 1) {
      const current = points[pointIndex];
      const next = points[(pointIndex + 1) % points.length];
      let start = current.angle;
      let end = next.angle;
      if (end < start) end += Math.PI * 2;
      let target = angle;
      if (target < start) target += Math.PI * 2;
      if (target < start || target > end) continue;
      const t = (target - start) / (end - start || 1);
      found = [
        current.x + ((next.x - current.x) * t),
        current.z + ((next.z - current.z) * t),
      ];
      break;
    }
    samples.push(found);
  }
  return samples;
}

function setGeometry(positions, indices) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  const normals = new Float32Array(positions.length);
  for (let index = 1; index < normals.length; index += 3) normals[index] = 1;
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

function radialInset(samples, center, distance) {
  return samples.map(([x, z]) => {
    const dx = x - center[0];
    const dz = z - center[1];
    const length = Math.hypot(dx, dz) || 1;
    return [x - ((dx / length) * distance), z - ((dz / length) * distance)];
  });
}

function loopBand(outerPoints, innerPoints, lift) {
  const positions = [];
  const indices = [];
  outerPoints.forEach(([x, z], index) => {
    positions.push(x, sampleGroundHeight(x, z) + lift, z);
    const inner = innerPoints[index];
    positions.push(inner[0], sampleGroundHeight(inner[0], inner[1]) + lift, inner[1]);
  });
  for (let index = 0; index < outerPoints.length; index += 1) {
    const next = (index + 1) % outerPoints.length;
    const outerIndex = index * 2;
    const innerIndex = outerIndex + 1;
    const nextOuter = next * 2;
    const nextInner = nextOuter + 1;
    indices.push(outerIndex, innerIndex, nextOuter, nextOuter, innerIndex, nextInner);
  }
  return setGeometry(positions, indices);
}

function fanFromPoints(points, lift) {
  const [cx, cz] = centroid(points);
  const positions = [cx, sampleGroundHeight(cx, cz) + lift, cz];
  points.forEach(([x, z]) => {
    positions.push(x, sampleGroundHeight(x, z) + lift, z);
  });
  const indices = [];
  for (let index = 1; index <= points.length; index += 1) {
    const next = index === points.length ? 1 : index + 1;
    indices.push(0, next, index);
  }
  return setGeometry(positions, indices);
}

function addBasketCourt(shapes, hoops, x0, z0, x1, z1) {
  const stroke = 0.045;
  shapes.push(frame(x0, z0, x1, z1, stroke));
  const midX = (x0 + x1) / 2;
  const midZ = (z0 + z1) / 2;
  shapes.push(bar(midX - stroke / 2, z0, midX + stroke / 2, z1));
  shapes.push(annulus(midX, midZ, 0.22, 0.15, 16));
  const keyDepth = Math.min(0.52, (x1 - x0) * 0.24);
  const keyHalf = Math.min(0.42, (z1 - z0) * 0.34);
  shapes.push(frame(x0, midZ - keyHalf, x0 + keyDepth, midZ + keyHalf, stroke));
  shapes.push(frame(x1 - keyDepth, midZ - keyHalf, x1, midZ + keyHalf, stroke));
  hoops.push([x0 + 0.12, midZ, Math.PI / 2]);
  hoops.push([x1 - 0.12, midZ, -Math.PI / 2]);
}

function courtGrid(x0, z0, x1, z1, cols, rows) {
  const shapes = [];
  const hoops = [];
  const width = (x1 - x0) / cols;
  const depth = (z1 - z0) / rows;
  for (let col = 0; col < cols; col += 1) {
    for (let row = 0; row < rows; row += 1) {
      addBasketCourt(
        shapes,
        hoops,
        x0 + (col * width) + 0.05,
        z0 + (row * depth) + 0.05,
        x0 + ((col + 1) * width) - 0.05,
        z0 + ((row + 1) * depth) - 0.05,
      );
    }
  }
  return { shapes, hoops };
}

function volleyballBank(ring) {
  const [x0, z0, x1, z1] = boxOf(ring, 0.08);
  const cols = 2;
  const rows = 3;
  const cellW = (x1 - x0) / cols;
  const cellH = (z1 - z0) / rows;
  const courts = [];
  const lines = [];
  const nets = [];
  for (let col = 0; col < cols; col += 1) {
    for (let row = 0; row < rows; row += 1) {
      const cx = x0 + ((col + 0.5) * cellW);
      const cz = z0 + ((row + 0.5) * cellH);
      const halfW = Math.min(0.46, cellW * 0.42);
      const halfL = Math.min(0.86, cellH * 0.42);
      const court = [cx - halfW, cz - halfL, cx + halfW, cz + halfL];
      const midZ = (court[1] + court[3]) / 2;
      const stroke = 0.028;
      courts.push(bar(court[0], court[1], court[2], court[3]));
      lines.push(
        frame(court[0], court[1], court[2], court[3], stroke),
        bar(court[0], midZ - 0.3, court[2], midZ - 0.3 + stroke),
        bar(court[0], midZ + 0.3 - stroke, court[2], midZ + 0.3),
      );
      nets.push({
        x: cx,
        z0: cz,
        z1: cz,
        span: (halfW * 2) + 0.08,
        rotation: Math.PI / 2,
      });
    }
  }
  return { courts, lines, nets };
}

function soccerMarks() {
  const x0 = 22.5;
  const x1 = 28.85;
  const z0 = 66.85;
  const z1 = 76.35;
  const stroke = 0.065;
  const midX = (x0 + x1) / 2;
  const midZ = (z0 + z1) / 2;
  const boxHalf = 2.02;
  return [
    frame(x0, z0, x1, z1, stroke),
    bar(x0, midZ - stroke / 2, x1, midZ + stroke / 2),
    annulus(midX, midZ, 0.95, 0.86, 24),
    frame(midX - boxHalf, z0, midX + boxHalf, z0 + 1.65, stroke),
    frame(midX - boxHalf, z1 - 1.65, midX + boxHalf, z1, stroke),
    frame(midX - 0.92, z0, midX + 0.92, z0 + 0.55, stroke),
    frame(midX - 0.92, z1 - 0.55, midX + 0.92, z1, stroke),
  ];
}

function subdivideGeometry(geometry) {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const nextPositions = [];
  for (let vertex = 0; vertex < position.count; vertex += 1) {
    nextPositions.push(position.getX(vertex), position.getY(vertex), position.getZ(vertex));
  }
  const midpoint = new Map();
  const mid = (a, b) => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (midpoint.has(key)) return midpoint.get(key);
    const id = nextPositions.length / 3;
    nextPositions.push(
      (position.getX(a) + position.getX(b)) / 2,
      (position.getY(a) + position.getY(b)) / 2,
      (position.getZ(a) + position.getZ(b)) / 2,
    );
    midpoint.set(key, id);
    return id;
  };
  const nextIndices = [];
  for (let vertex = 0; vertex < index.count; vertex += 3) {
    const a = index.getX(vertex);
    const b = index.getX(vertex + 1);
    const c = index.getX(vertex + 2);
    const ab = mid(a, b);
    const bc = mid(b, c);
    const ca = mid(c, a);
    nextIndices.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
  }
  const next = new THREE.BufferGeometry();
  next.setAttribute('position', new THREE.Float32BufferAttribute(nextPositions, 3));
  next.setIndex(nextIndices);
  return next;
}

function drape(shape, lift) {
  let geometry = new THREE.ShapeGeometry(shape);
  for (let pass = 0; pass < 3; pass += 1) {
    const next = subdivideGeometry(geometry);
    geometry.dispose();
    geometry = next;
  }
  geometry.rotateX(Math.PI / 2);
  const position = geometry.getAttribute('position');
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index);
    const z = position.getZ(index);
    position.setY(index, sampleGroundHeight(x, z) + lift);
  }
  position.needsUpdate = true;
  const normals = new Float32Array(position.count * 3);
  for (let index = 1; index < normals.length; index += 3) normals[index] = 1;
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

function MeshPaint({ geometry, color }) {
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} frustumCulled={false} castShadow receiveShadow raycast={() => null}>
      <meshStandardMaterial color={color} roughness={1} metalness={0} side={THREE.DoubleSide} />
    </mesh>
  );
}
function Surface({ shape, color, lift }) {
  const geometry = useMemo(() => drape(shape, lift), [lift, shape]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} frustumCulled={false} receiveShadow raycast={() => null}>
      <meshStandardMaterial color={color} roughness={1} metalness={0} side={THREE.DoubleSide} />
    </mesh>
  );
}

function Hoop({ x, z, facing }) {
  const y = sampleGroundHeight(x, z) + 0.1;
  return (
    <group position={[x, y, z]} rotation={[0, facing, 0]} raycast={() => null}>
      <mesh position={[0, 0.4, 0]} raycast={() => null}>
        <cylinderGeometry args={[0.028, 0.034, 0.8, 6]} />
        <meshStandardMaterial color="#2c3438" roughness={1} />
      </mesh>
      <mesh position={[0, 0.72, 0.05]} raycast={() => null}>
        <boxGeometry args={[0.36, 0.24, 0.03]} />
        <meshStandardMaterial color="#f7f4ee" roughness={1} />
      </mesh>
      <mesh position={[0, 0.62, 0.12]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
        <torusGeometry args={[0.1, 0.014, 6, 14]} />
        <meshStandardMaterial color="#e07a2f" roughness={0.7} />
      </mesh>
    </group>
  );
}

function Goal({ x, z }) {
  const y = sampleGroundHeight(x, z) + 0.1;
  return (
    <group position={[x, y, z]} raycast={() => null}>
      <mesh position={[-0.37, 0.24, 0]} raycast={() => null}>
        <boxGeometry args={[0.04, 0.48, 0.04]} />
        <meshStandardMaterial color="#f7f4ee" roughness={1} />
      </mesh>
      <mesh position={[0.37, 0.24, 0]} raycast={() => null}>
        <boxGeometry args={[0.04, 0.48, 0.04]} />
        <meshStandardMaterial color="#f7f4ee" roughness={1} />
      </mesh>
      <mesh position={[0, 0.46, 0]} raycast={() => null}>
        <boxGeometry args={[0.78, 0.04, 0.04]} />
        <meshStandardMaterial color="#f7f4ee" roughness={1} />
      </mesh>
    </group>
  );
}

function boxOf(ring, pad = 0) {
  const points = openRing(ring);
  const xs = points.map((point) => point[0]);
  const zs = points.map((point) => point[1]);
  return [
    Math.min(...xs) + pad,
    Math.min(...zs) + pad,
    Math.max(...xs) - pad,
    Math.max(...zs) - pad,
  ];
}

function disk(cx, cz, radius, segments = 18) {
  const ring = [];
  for (let index = 0; index < segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2;
    ring.push([cx + Math.cos(angle) * radius, cz + Math.sin(angle) * radius]);
  }
  return polygonShape(ring);
}

function tennisCourt(x0, z0, x1, z1) {
  const stroke = 0.032;
  const midX = (x0 + x1) / 2;
  const midZ = (z0 + z1) / 2;
  const singles = 0.12;
  return [
    frame(x0, z0, x1, z1, stroke),
    bar(x0, z0 + singles, x1, z0 + singles + stroke),
    bar(x0, z1 - singles - stroke, x1, z1 - singles),
    bar(midX - 0.64, z0 + singles, midX - 0.64 + stroke, z1 - singles),
    bar(midX + 0.64 - stroke, z0 + singles, midX + 0.64, z1 - singles),
    bar(midX - 0.64, midZ - stroke / 2, midX + 0.64, midZ + stroke / 2),
  ];
}

function tennisBank() {
  const [x0, z0, x1, z1] = boxOf(TENNIS, 0.12);
  const cols = 2;
  const rows = 6;
  const cellW = (x1 - x0) / cols;
  const cellH = (z1 - z0) / rows;
  const shapes = [];
  const courts = [];
  const nets = [];
  for (let col = 0; col < cols; col += 1) {
    for (let row = 0; row < rows; row += 1) {
      const cx = x0 + ((col + 0.5) * cellW);
      const cz = z0 + ((row + 0.5) * cellH);
      const court = [cx - 1.19, cz - 0.46, cx + 1.19, cz + 0.46];
      courts.push(bar(court[0], court[1], court[2], court[3]));
      shapes.push(...tennisCourt(...court));
      nets.push([cx, court[1] - 0.03, court[3] + 0.03]);
    }
  }
  return { shapes, courts, nets };
}

function orientedCourt(ring) {
  const points = openRing(ring);
  const center = centroid(points);
  let long = [points[1][0] - points[0][0], points[1][1] - points[0][1]];
  let span = Math.hypot(long[0], long[1]);
  for (let index = 1; index < points.length; index += 1) {
    const next = points[(index + 1) % points.length];
    const edge = [next[0] - points[index][0], next[1] - points[index][1]];
    const length = Math.hypot(edge[0], edge[1]);
    if (length > span) {
      long = edge;
      span = length;
    }
  }
  const axis = [long[0] / span, long[1] / span];
  const cross = [-axis[1], axis[0]];
  const place = (along, side) => [
    center[0] + (axis[0] * along) + (cross[0] * side),
    center[1] + (axis[1] * along) + (cross[1] * side),
  ];
  const stroke = 0.03;
  const quad = (a0, a1, s0, s1) => polygonShape([
    place(a0, s0), place(a1, s0), place(a1, s1), place(a0, s1),
  ]);
  const halfL = 1.15;
  const halfW = 0.52;
  const singles = 0.12;
  return {
    deck: quad(-halfL, halfL, -halfW, halfW),
    lines: [
      quad(-halfL, halfL, -halfW, -halfW + stroke),
      quad(-halfL, halfL, halfW - stroke, halfW),
      quad(-halfL, -halfL + stroke, -halfW, halfW),
      quad(halfL - stroke, halfL, -halfW, halfW),
      quad(-halfL, halfL, -halfW + singles, -halfW + singles + stroke),
      quad(-halfL, halfL, halfW - singles - stroke, halfW - singles),
      quad(-0.64, -0.64 + stroke, -halfW + singles, halfW - singles),
      quad(0.64 - stroke, 0.64, -halfW + singles, halfW - singles),
      quad(-0.64, 0.64, -stroke / 2, stroke / 2),
    ],
    net: [place(0, -halfW - 0.03), place(0, halfW + 0.03)],
  };
}

function poolParts(ring, lanes) {
  const [x0, z0, x1, z1] = boxOf(ring, 0.08);
  const water = bar(x0, z0, x1, z1);
  const span = (z1 - z0) / lanes;
  const lines = [];
  const ropes = [];
  const blocks = [];
  for (let lane = 0; lane < lanes; lane += 1) {
    const laneZ = z0 + ((lane + 0.5) * span);
    lines.push(bar(x0 + 0.08, laneZ - 0.02, x1 - 0.08, laneZ + 0.02));
    blocks.push([x0 - 0.02, laneZ]);
  }
  for (let lane = 1; lane < lanes; lane += 1) {
    const rope = z0 + (lane * span);
    ropes.push(bar(x0 + 0.05, rope - 0.01, x1 - 0.05, rope + 0.01));
  }
  return { water, lines, ropes, blocks };
}

function clipRay(origin, direction, ring) {
  let end = origin;
  for (let step = 0.25; step < 14; step += 0.25) {
    const next = [origin[0] + (direction[0] * step), origin[1] + (direction[1] * step)];
    if (!pointInRing(next[0], next[1], ring)) break;
    end = next;
  }
  return end;
}

function rayRibbon(origin, end, width) {
  const dx = end[0] - origin[0];
  const dz = end[1] - origin[1];
  const length = Math.hypot(dx, dz) || 1;
  const nx = (-dz / length) * width;
  const nz = (dx / length) * width;
  return polygonShape([
    [origin[0] + nx, origin[1] + nz],
    [end[0] + nx, end[1] + nz],
    [end[0] - nx, end[1] - nz],
    [origin[0] - nx, origin[1] - nz],
  ]);
}

function baseballParts() {
  const lip = [7.55, 65.2];
  const forward = [-0.651, 0.759];
  const right = [0.759, 0.651];
  const unit = (x, z) => {
    const length = Math.hypot(x, z) || 1;
    return [x / length, z / length];
  };
  const home = [lip[0] + (forward[0] * 1.35), lip[1] + (forward[1] * 1.35)];
  const foulFirst = unit(forward[0] + right[0], forward[1] + right[1]);
  const foulThird = unit(forward[0] - right[0], forward[1] - right[1]);
  const dist = 2.45;
  const first = [home[0] + (foulFirst[0] * dist), home[1] + (foulFirst[1] * dist)];
  const third = [home[0] + (foulThird[0] * dist), home[1] + (foulThird[1] * dist)];
  const second = [
    home[0] + ((foulFirst[0] + foulThird[0]) * dist),
    home[1] + ((foulFirst[1] + foulThird[1]) * dist),
  ];
  const mound = [
    home[0] + (forward[0] * 1.7),
    home[1] + (forward[1] * 1.7),
  ];
  const posts = [-0.7, -0.35, 0, 0.35, 0.7].map((side) => [
    lip[0] - (forward[0] * 0.15) + (right[0] * side),
    lip[1] - (forward[1] * 0.15) + (right[1] * side),
  ]);
  return {
    dirt: polygonShape([
      [home[0] - (forward[0] * 0.45), home[1] - (forward[1] * 0.45)],
      [first[0] + (right[0] * 0.35), first[1] + (right[1] * 0.35)],
      [second[0] + (forward[0] * 0.45), second[1] + (forward[1] * 0.45)],
      [third[0] - (right[0] * 0.35), third[1] - (right[1] * 0.35)],
    ]),
    mound: disk(mound[0], mound[1], 0.28, 14),
    lines: [
      rayRibbon(home, clipRay(home, foulFirst, BASEBALL), 0.035),
      rayRibbon(home, clipRay(home, foulThird, BASEBALL), 0.035),
    ],
    bases: [first, second, third, home],
    posts,
  };
}

function offsetPolyline(points, distance, prefer) {
  const segments = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const dx = points[index + 1][0] - points[index][0];
    const dz = points[index + 1][1] - points[index][1];
    const length = Math.hypot(dx, dz) || 1;
    segments.push([-dz / length, dx / length]);
  }
  const score = segments.reduce((sum, normal) => sum + (normal[0] * prefer[0]) + (normal[1] * prefer[1]), 0);
  const sign = score >= 0 ? 1 : -1;
  return points.map((point, index) => {
    const first = segments[Math.max(0, index - 1)];
    const second = segments[Math.min(segments.length - 1, index)];
    let nx = first[0] + second[0];
    let nz = first[1] + second[1];
    const length = Math.hypot(nx, nz);
    if (length < 0.45) {
      nx = first[0];
      nz = first[1];
    } else {
      nx /= length;
      nz /= length;
    }
    return [point[0] + (nx * distance * sign), point[1] + (nz * distance * sign)];
  });
}

function ribbonStrip(left, right, lift) {
  const positions = [];
  const indices = [];
  left.forEach(([x, z], index) => {
    positions.push(x, sampleGroundHeight(x, z) + lift, z);
    const other = right[index];
    positions.push(other[0], sampleGroundHeight(other[0], other[1]) + lift, other[1]);
  });
  for (let index = 0; index < left.length - 1; index += 1) {
    const start = index * 2;
    indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
  }
  return setGeometry(positions, indices);
}

function densify(points, step) {
  const result = [points[0]];
  for (let index = 0; index < points.length - 1; index += 1) {
    const [x1, z1] = points[index];
    const [x2, z2] = points[index + 1];
    const count = Math.max(1, Math.ceil(Math.hypot(x2 - x1, z2 - z1) / step));
    for (let sample = 1; sample <= count; sample += 1) {
      const t = sample / count;
      result.push([x1 + ((x2 - x1) * t), z1 + ((z2 - z1) * t)]);
    }
  }
  return result;
}

function ribbonLifts(left, right, leftLift, rightLift) {
  const positions = [];
  const indices = [];
  left.forEach(([x, z], index) => {
    positions.push(x, sampleGroundHeight(x, z) + leftLift, z);
    const other = right[index];
    positions.push(other[0], sampleGroundHeight(other[0], other[1]) + rightLift, other[1]);
  });
  for (let index = 0; index < left.length - 1; index += 1) {
    const start = index * 2;
    indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
  }
  return setGeometry(positions, indices);
}

function wallBand(points, near, far, lift, prefer) {
  const dense = densify(points, 1.1);
  return ribbonStrip(offsetPolyline(dense, near, prefer), offsetPolyline(dense, far, prefer), lift);
}

function slopedBand(points, near, far, nearLift, farLift, prefer) {
  const dense = densify(points, 1.1);
  return ribbonLifts(
    offsetPolyline(dense, near, prefer),
    offsetPolyline(dense, far, prefer),
    nearLift,
    farLift,
  );
}

function walkLine(points, step) {
  const samples = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const [x1, z1] = points[index];
    const [x2, z2] = points[index + 1];
    const length = Math.hypot(x2 - x1, z2 - z1);
    const count = Math.max(1, Math.round(length / step));
    const angle = Math.atan2(x2 - x1, z2 - z1);
    for (let sample = 0; sample < count; sample += 1) {
      const t = sample / count;
      samples.push({
        x: x1 + ((x2 - x1) * t),
        z: z1 + ((z2 - z1) * t),
        ry: angle,
      });
    }
  }
  return samples;
}

function rockScatter(points, step) {
  return walkLine(points, step).map((point, index) => ({
    ...point,
    x: point.x + (((index % 5) - 2) * 0.04),
    z: point.z + (((index % 3) - 1) * 0.05),
    ry: point.ry + ((index % 4) * 0.35),
    sx: 0.8 + ((index % 3) * 0.25),
    sy: 0.75 + ((index % 4) * 0.28),
    sz: 0.85 + ((index % 5) * 0.16),
  }));
}

function TennisNet({ x, z0, z1, span, rotation = 0 }) {
  const mid = (z0 + z1) / 2;
  const y = sampleGroundHeight(x, mid) + 0.1;
  const length = span || (z1 - z0);
  return (
    <group position={[x, y, mid]} rotation={[0, rotation, 0]} raycast={() => null}>
      <mesh position={[0, 0.16, -length / 2]} raycast={() => null}>
        <boxGeometry args={[0.035, 0.32, 0.035]} />
        <meshStandardMaterial color="#2c3438" roughness={1} />
      </mesh>
      <mesh position={[0, 0.16, length / 2]} raycast={() => null}>
        <boxGeometry args={[0.035, 0.32, 0.035]} />
        <meshStandardMaterial color="#2c3438" roughness={1} />
      </mesh>
      <mesh position={[0, 0.15, 0]} raycast={() => null}>
        <boxGeometry args={[0.018, 0.16, length]} />
        <meshStandardMaterial color="#f7f4ee" roughness={1} />
      </mesh>
    </group>
  );
}

function Block({ x, z }) {
  const y = sampleGroundHeight(x, z) + 0.1;
  return (
    <mesh position={[x, y + 0.05, z]} raycast={() => null}>
      <boxGeometry args={[0.1, 0.1, 0.1]} />
      <meshStandardMaterial color="#f4f0e6" roughness={1} />
    </mesh>
  );
}

function BaseMark({ x, z }) {
  const y = sampleGroundHeight(x, z) + 0.11;
  return (
    <mesh position={[x, y, z]} raycast={() => null}>
      <boxGeometry args={[0.16, 0.035, 0.16]} />
      <meshStandardMaterial color="#f7f4ee" roughness={1} />
    </mesh>
  );
}

function Post({ x, z }) {
  const y = sampleGroundHeight(x, z) + 0.1;
  return (
    <mesh position={[x, y + 0.18, z]} raycast={() => null}>
      <boxGeometry args={[0.04, 0.36, 0.04]} />
      <meshStandardMaterial color="#3a4248" roughness={1} />
    </mesh>
  );
}

function Scatter({ points, color, size }) {
  const ref = useRef(null);
  const geometry = useMemo(() => new THREE.BoxGeometry(size[0], size[1], size[2]), [size]);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    points.forEach((point, index) => {
      dummy.position.set(point.x, sampleGroundHeight(point.x, point.z) + (point.sy * size[1] * 0.45), point.z);
      dummy.rotation.set(0, point.ry, 0);
      dummy.scale.set(point.sx, point.sy, point.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [points, size]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  if (!points.length) return null;
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, points.length]} frustumCulled={false} raycast={() => null}>
      <meshStandardMaterial color={color} roughness={1} />
    </instancedMesh>
  );
}

const ROCK_SIZE = [0.22, 0.16, 0.2];
const BOULDER_SIZE = [0.36, 0.24, 0.32];
const CREST_SIZE = [0.18, 0.24, 0.52];

function tetrapodGeometry() {
  const legs = [
    [0.9, 0.15, 0.35],
    [-0.75, 2.2, -0.45],
    [0.35, 4.1, 0.85],
    [-0.25, 5.5, -0.15],
  ].map(([rx, ry, rz]) => {
    const leg = new THREE.BoxGeometry(0.14, 0.5, 0.14);
    leg.translate(0, 0.1, 0);
    leg.rotateX(rx);
    leg.rotateY(ry);
    leg.rotateZ(rz);
    return leg;
  });
  const positions = [];
  const indices = [];
  let offset = 0;
  legs.forEach((leg) => {
    const position = leg.getAttribute('position');
    for (let index = 0; index < position.count; index += 1) {
      positions.push(position.getX(index), position.getY(index), position.getZ(index));
    }
    const indexAttr = leg.getIndex();
    for (let index = 0; index < indexAttr.count; index += 1) {
      indices.push(indexAttr.getX(index) + offset);
    }
    offset += position.count;
    leg.dispose();
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function Tetrapods({ points }) {
  const ref = useRef(null);
  const geometry = useMemo(() => tetrapodGeometry(), []);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    points.forEach((point, index) => {
      dummy.position.set(point.x, sampleGroundHeight(point.x, point.z) + 0.08, point.z);
      dummy.rotation.set((index % 3) * 0.18, point.ry, ((index % 5) - 2) * 0.12);
      dummy.scale.set(point.sx, point.sy, point.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [points]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  if (!points.length) return null;
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, points.length]} frustumCulled={false} raycast={() => null}>
      <meshStandardMaterial color="#c2bbb0" roughness={0.92} />
    </instancedMesh>
  );
}

function Bleachers({ x0, x1, z0, z1, tall }) {
  const y = sampleGroundHeight((x0 + x1) / 2, (z0 + z1) / 2);
  const boxes = [];
  const steps = 3;
  if (tall === 'west' || tall === 'east') {
    const span = (x1 - x0) / steps;
    for (let index = 0; index < steps; index += 1) {
      const height = 0.2 + ((tall === 'west' ? (steps - 1 - index) : index) * 0.16);
      boxes.push({
        x: x0 + (span * index) + (span / 2),
        z: (z0 + z1) / 2,
        w: span * 0.94,
        d: (z1 - z0) * 0.96,
        h: height,
      });
    }
  } else {
    const span = (z1 - z0) / steps;
    for (let index = 0; index < steps; index += 1) {
      const height = 0.16 + ((tall === 'south' ? index : (steps - 1 - index)) * 0.12);
      boxes.push({
        x: (x0 + x1) / 2,
        z: z0 + (span * index) + (span / 2),
        w: (x1 - x0) * 0.98,
        d: span * 0.92,
        h: height,
      });
    }
  }
  return (
    <group position={[0, y, 0]} raycast={() => null}>
      {boxes.map((box) => (
        <mesh key={`${box.x}-${box.z}`} position={[box.x, box.h / 2, box.z]} raycast={() => null}>
          <boxGeometry args={[box.w, box.h, box.d]} />
          <meshStandardMaterial color="#c45348" roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

function StandHouse() {
  const x = 18.95;
  const z = 71.22;
  const y = sampleGroundHeight(x, z);
  return (
    <group position={[x, y, z]} raycast={() => null}>
      <mesh position={[0, 0.32, 0]} raycast={() => null}>
        <boxGeometry args={[1.65, 0.64, 3.35]} />
        <meshStandardMaterial color="#7f97a8" roughness={1} />
      </mesh>
      <mesh position={[-0.84, 0.2, 0.55]} raycast={() => null}>
        <boxGeometry args={[0.04, 0.36, 0.28]} />
        <meshStandardMaterial color="#3c4650" roughness={1} />
      </mesh>
      {[-1.05, 0.15, 1.15].map((offset) => (
        <mesh key={offset} position={[-0.84, 0.4, offset]} raycast={() => null}>
          <boxGeometry args={[0.04, 0.16, 0.38]} />
          <meshStandardMaterial color="#4d6270" roughness={1} />
        </mesh>
      ))}
      <mesh position={[0.22, 0.9, 0]} raycast={() => null}>
        <boxGeometry args={[1.05, 0.5, 1.7]} />
        <meshStandardMaterial color="#f3efe6" roughness={1} />
      </mesh>
      <mesh position={[0.76, 0.94, 0]} raycast={() => null}>
        <boxGeometry args={[0.04, 0.18, 1.28]} />
        <meshStandardMaterial color="#6a90a8" roughness={0.45} />
      </mesh>
      <mesh position={[0.22, 1.2, 0]} raycast={() => null}>
        <boxGeometry args={[1.28, 0.08, 1.95]} />
        <meshStandardMaterial color="#8d6848" roughness={1} />
      </mesh>
    </group>
  );
}

const TUNNEL_ENDS = [
  { x: 43.69, z: 46.34, yaw: Math.atan2(-0.961, -0.275) },
  { x: 69.9, z: 53.85, yaw: Math.atan2(0.961, 0.275) },
];

function TunnelMouth({ x, z, yaw }) {
  const y = Math.min(
    sampleGroundHeight(x, z),
    sampleGroundHeight(x + Math.sin(yaw) * 0.9, z + Math.cos(yaw) * 0.9),
  );
  const arch = [
    [-0.36, 0.62, 0.7],
    [-0.24, 0.8, 0.42],
    [-0.1, 0.92, 0.18],
    [0.1, 0.92, -0.18],
    [0.24, 0.8, -0.42],
    [0.36, 0.62, -0.7],
  ];
  return (
    <group position={[x, y, z]} rotation={[0, yaw, 0]} raycast={() => null}>
      <mesh position={[0, 0.55, -0.16]} raycast={() => null}>
        <boxGeometry args={[2.15, 1.12, 0.32]} />
        <meshStandardMaterial color="#d9ccb8" roughness={1} />
      </mesh>
      <mesh position={[0, 0.38, 0.02]} raycast={() => null}>
        <boxGeometry args={[0.7, 0.72, 0.22]} />
        <meshStandardMaterial color="#241e1a" roughness={1} />
      </mesh>
      <mesh position={[0, 0.04, -0.22]} raycast={() => null}>
        <boxGeometry args={[0.66, 0.04, 0.4]} />
        <meshStandardMaterial color="#3a342e" roughness={1} />
      </mesh>
      {[-0.48, 0.48].map((side) => (
        <mesh key={`jamb-${side}`} position={[side, 0.4, 0.08]} raycast={() => null}>
          <boxGeometry args={[0.22, 0.8, 0.28]} />
          <meshStandardMaterial color="#e7dcc8" roughness={1} />
        </mesh>
      ))}
      {arch.map(([ax, ay, rot]) => (
        <mesh key={`arch-${ax}`} position={[ax, ay, 0.08]} rotation={[0, 0, rot]} raycast={() => null}>
          <boxGeometry args={[0.26, 0.16, 0.28]} />
          <meshStandardMaterial color="#e7dcc8" roughness={1} />
        </mesh>
      ))}
      <mesh position={[0, 1.02, 0.06]} raycast={() => null}>
        <boxGeometry args={[0.18, 0.2, 0.3]} />
        <meshStandardMaterial color="#f4efe6" roughness={1} />
      </mesh>
      <mesh position={[0, 1.16, -0.12]} raycast={() => null}>
        <boxGeometry args={[2.25, 0.08, 0.4]} />
        <meshStandardMaterial color="#cfc3b0" roughness={1} />
      </mesh>
      <mesh position={[0, 0.86, 0.24]} raycast={() => null}>
        <boxGeometry args={[0.42, 0.12, 0.04]} />
        <meshStandardMaterial color="#f7f4ee" roughness={1} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={`wing-${side}`} position={[side * 0.95, 0.32, -0.05]} rotation={[0, side * 0.55, 0]} raycast={() => null}>
          <boxGeometry args={[0.7, 0.64, 0.16]} />
          <meshStandardMaterial color="#d2c4ae" roughness={1} />
        </mesh>
      ))}
      {[-0.78, 0.78].map((side) => (
        <group key={`lamp-${side}`} position={[side, 0, 0.48]}>
          <mesh position={[0, 0.32, 0]} raycast={() => null}>
            <boxGeometry args={[0.04, 0.64, 0.04]} />
            <meshStandardMaterial color="#5c564e" roughness={1} />
          </mesh>
          <mesh position={[0, 0.66, 0]} raycast={() => null}>
            <boxGeometry args={[0.12, 0.06, 0.12]} />
            <meshStandardMaterial color="#cbbfa8" roughness={1} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function SizihwanTunnel() {
  return (
    <group raycast={() => null}>
      {TUNNEL_ENDS.map((end) => (
        <TunnelMouth key={`${end.x}-${end.z}`} x={end.x} z={end.z} yaw={end.yaw} />
      ))}
    </group>
  );
}

function CampusGate() {
  const x = 38.9;
  const z = 104.48;
  const y = sampleGroundHeight(x, z);
  const rotation = Math.atan2(-0.329, -0.944);
  return (
    <group position={[x, y, z]} rotation={[0, rotation, 0]} raycast={() => null}>
      {[-1.35, 1.35].map((side) => (
        <group key={side} position={[side, 0, 0]}>
          <mesh position={[0, 0.42, 0]} raycast={() => null}>
            <boxGeometry args={[0.46, 0.84, 0.46]} />
            <meshStandardMaterial color="#f4f0e6" roughness={1} />
          </mesh>
          <mesh position={[0, 0.88, 0]} raycast={() => null}>
            <boxGeometry args={[0.56, 0.1, 0.56]} />
            <meshStandardMaterial color="#8d6848" roughness={1} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.78, 0]} raycast={() => null}>
        <boxGeometry args={[2.85, 0.14, 0.32]} />
        <meshStandardMaterial color="#8d6848" roughness={1} />
      </mesh>
      <mesh position={[0, 0.64, 0.1]} raycast={() => null}>
        <boxGeometry args={[1.35, 0.22, 0.05]} />
        <meshStandardMaterial color="#f7f4ee" roughness={1} />
      </mesh>
    </group>
  );
}

function SportsGround() {
  const scene = useMemo(() => {
    const center = centroid(TRACK_OUTER);
    const outside = resample(TRACK_OUTER, 96, center);
    const edge = radialInset(outside, center, 1.28);
    const west = courtGrid(19.4, 59, 24.7, 62.2, 2, 2);
    const east = courtGrid(26.6, 58.95, 32.55, 62.05, 2, 2);
    const tennis = tennisBank();
    const marine = orientedCourt(MARINE_TENNIS);
    const ball = baseballParts();
    const pools = [
      { ring: POOLS[0], lanes: 8 },
      { ring: POOLS[1], lanes: 5 },
    ].map((pool) => poolParts(pool.ring, pool.lanes));
    const dikeRocks = offsetPolyline(DIKE, 1.28, [0, 1]);
    const beachRocks = offsetPolyline(BEACH_WALL, 0.85, [-1, 0]);
    const breakRockLines = BREAKWATERS.map((line) => offsetPolyline(line, 0.28, [0, 1]));
    const armor = [
      ...walkLine(offsetPolyline(DIKE, 1.62, [0, 1]), 0.72),
      ...walkLine(offsetPolyline(GROYNE, 0.34, [0, 1]), 0.48),
      ...BREAKWATERS.flatMap((line) => walkLine(offsetPolyline(line, 0.46, [0, 1]), 0.55)),
    ].map((point, index) => ({
      ...point,
      sx: 0.85 + ((index % 3) * 0.18),
      sy: 0.8 + ((index % 4) * 0.12),
      sz: 0.9 + ((index % 2) * 0.15),
    }));
    const volley = VOLLEYBALL.map((ring) => volleyballBank(ring));
    return {
      meshes: [
        { geometry: loopBand(outside, edge, 0.07), color: '#c4473a' },
        { geometry: loopBand(radialInset(outside, center, 0.4), radialInset(outside, center, 0.48), 0.1), color: '#f7f4ee' },
        { geometry: loopBand(radialInset(outside, center, 0.84), radialInset(outside, center, 0.92), 0.1), color: '#f7f4ee' },
        { geometry: fanFromPoints(edge, 0.085), color: '#63b84e' },
        { geometry: slopedBand(DIKE, 0.28, 1.18, 0.22, 0.05, [0, 1]), color: '#d7d0c4' },
        { geometry: wallBand(DIKE, 1.18, 1.48, 0.06, [0, 1]), color: '#8f877c' },
        { geometry: wallBand(BEACH_WALL, 0.15, 0.62, 0.14, [-1, 0]), color: '#d7d0c4' },
        { geometry: wallBand(BEACH_WALL, 0.62, 0.98, 0.1, [-1, 0]), color: '#8f877c' },
        { geometry: wallBand(SAND_EDGE, -3.1, 0.2, 0.05, [-1, 0]), color: '#c4a56a' },
        { geometry: wallBand(GROYNE, -0.16, 0.16, 0.12, [0, 1]), color: '#cfc6b8' },
        ...BREAKWATERS.map((line) => ({ geometry: wallBand(line, -0.22, 0.22, 0.12, [0, 1]), color: '#8a8176' })),
      ],
      decks: [
        ...BASKETBALL.map((ring) => ({ shape: polygonShape(ring), color: '#2f74c2', lift: 0.08 })),
        ...VOLLEYBALL.map((ring) => ({ shape: polygonShape(ring), color: '#e4c56b', lift: 0.08 })),
        ...volley.flatMap((bank) => bank.courts.map((shape) => ({ shape, color: '#f3d98a', lift: 0.09 }))),
        { shape: polygonShape(TENNIS), color: '#3d8f4a', lift: 0.075 },
        { shape: polygonShape(MARINE_TENNIS), color: '#3d8f4a', lift: 0.075 },
        { shape: polygonShape(BASEBALL), color: '#62b84e', lift: 0.08 },
        ...POOLS.map((ring) => ({ shape: polygonShape(ring), color: '#f4f0e6', lift: 0.055 })),
        ...tennis.courts.map((shape) => ({ shape, color: '#8ed56f', lift: 0.09 })),
        { shape: marine.deck, color: '#8ed56f', lift: 0.09 },
        { shape: ball.dirt, color: '#d29a52', lift: 0.095 },
        { shape: ball.mound, color: '#c4843c', lift: 0.105 },
        ...pools.map((pool) => ({ shape: pool.water, color: '#45c8e6', lift: 0.08 })),
        ...pools.flatMap((pool) => pool.lines.map((shape) => ({ shape, color: '#1f7ea3', lift: 0.09 }))),
      ],
      lines: [
        ...soccerMarks(),
        ...west.shapes,
        ...east.shapes,
        ...volley.flatMap((bank) => bank.lines),
        ...tennis.shapes,
        ...marine.lines,
        ...ball.lines,
        ...pools.flatMap((pool) => pool.ropes),
      ].map((shape) => ({ shape, lift: 0.115 })),
      hoops: [...west.hoops, ...east.hoops],
      goals: [[25.67, 66.85], [25.67, 76.35]],
      nets: [
        ...tennis.nets.map(([x, z0, z1]) => ({ x, z0, z1 })),
        {
          x: (marine.net[0][0] + marine.net[1][0]) / 2,
          z0: marine.net[0][1],
          z1: marine.net[1][1],
          span: Math.hypot(marine.net[1][0] - marine.net[0][0], marine.net[1][1] - marine.net[0][1]),
          rotation: Math.atan2(marine.net[1][0] - marine.net[0][0], marine.net[1][1] - marine.net[0][1]),
        },
        ...volley.flatMap((bank) => bank.nets),
      ],
      blocks: pools.flatMap((pool) => pool.blocks),
      bases: ball.bases,
      posts: ball.posts,
      crests: [
        ...walkLine(offsetPolyline(DIKE, 0.48, [0, 1]), 0.46),
        ...walkLine(offsetPolyline(BEACH_WALL, 0.2, [-1, 0]), 0.46),
      ].map((point) => ({ ...point, sx: 1, sy: 1, sz: 1 })),
      rocks: [
        ...rockScatter(dikeRocks, 0.48),
        ...rockScatter(beachRocks, 0.62),
        ...breakRockLines.flatMap((line) => rockScatter(line, 0.4)),
      ],
      boulders: rockScatter(ROCKY_SHORE, 0.85).map((point, index) => ({
        ...point,
        sx: 1.1 + ((index % 3) * 0.35),
        sy: 0.9 + ((index % 2) * 0.4),
        sz: 1.05 + ((index % 4) * 0.2),
      })),
      tetrapods: armor,
    };
  }, []);

  return (
    <group raycast={() => null}>
      {scene.meshes.map((mesh, index) => (
        <MeshPaint key={`mesh-${index}`} geometry={mesh.geometry} color={mesh.color} />
      ))}
      {scene.decks.map((deck, index) => (
        <Surface key={`deck-${index}`} shape={deck.shape} color={deck.color} lift={deck.lift} />
      ))}
      {scene.lines.map((line, index) => (
        <Surface key={`line-${index}`} shape={line.shape} color="#f7f4ee" lift={line.lift} />
      ))}
      {scene.hoops.map(([x, z, facing]) => (
        <Hoop key={`hoop-${x}-${z}`} x={x} z={z} facing={facing} />
      ))}
      {scene.goals.map(([x, z]) => (
        <Goal key={`goal-${z}`} x={x} z={z} />
      ))}
      {scene.nets.map((net) => (
        <TennisNet key={`net-${net.x}-${net.z0}`} x={net.x} z0={net.z0} z1={net.z1} span={net.span} rotation={net.rotation || 0} />
      ))}
      {scene.blocks.map(([x, z]) => (
        <Block key={`block-${x}-${z}`} x={x} z={z} />
      ))}
      {scene.bases.map(([x, z]) => (
        <BaseMark key={`base-${x}-${z}`} x={x} z={z} />
      ))}
      {scene.posts.map(([x, z]) => (
        <Post key={`post-${x}-${z}`} x={x} z={z} />
      ))}
      <Scatter points={scene.crests} color="#e4ddd2" size={CREST_SIZE} />
      <Scatter points={scene.rocks} color="#7a7268" size={ROCK_SIZE} />
      <Scatter points={scene.boulders} color="#655e56" size={BOULDER_SIZE} />
      <Tetrapods points={scene.tetrapods} />
      <Bleachers x0={18.32} x1={20.32} z0={64.95} z1={67.1} tall="west" />
      <Bleachers x0={18.32} x1={20.32} z0={67.1} z1={69.35} tall="west" />
      <Bleachers x0={18.32} x1={20.32} z0={73.15} z1={75.7} tall="west" />
      <Bleachers x0={18.32} x1={20.32} z0={75.7} z1={78.25} tall="west" />
      <Bleachers x0={10.85} x1={17.05} z0={69.02} z1={70.22} tall="south" />
      <Bleachers x0={10.85} x1={17} z0={72.5} z1={73.85} tall="south" />
      <StandHouse />
      <CampusGate />
      <SizihwanTunnel />
      <ParkingGround />
      <ScienceYard />
    </group>
  );
}

export default SportsGround;
