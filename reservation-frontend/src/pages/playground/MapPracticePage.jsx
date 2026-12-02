import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Canvas } from '@react-three/fiber';
import { Html, OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import MAP_PRACTICE_BUILDINGS from './mapPracticeBuildings';
import MAP_PRACTICE_COVER from './mapPracticeCover';
import MAP_PRACTICE_TERRAIN, { sampleGroundHeight } from './mapPracticeTerrain';
import './MapPracticePage.css';

function frameOf(buildings) {
  const points = buildings.flatMap((building) => building.footprint || [building.position]);
  const xs = points.map((point) => point[0]);
  const zs = points.map((point) => point[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const width = maxX - minX;
  const depth = maxZ - minZ;
  return {
    center: [(minX + maxX) / 2, (minZ + maxZ) / 2],
    span: Math.max(width, depth),
  };
}

const SCENE_FRAME = frameOf(MAP_PRACTICE_BUILDINGS);
const CAMPUS_COLOR = '#e7e1d6';
const CONTEXT_COLOR = '#b7b1a4';
const GROUND_REACH = 240;

function isContextBuilding(building) {
  return building.role === 'context';
}

function massingHeight(building) {
  if (!isContextBuilding(building)) return building.size[1];
  return Math.min(building.size[1] * 0.35, 0.48);
}

const COVER_RANK = { forest: 1, scrub: 2, grass: 3, beach: 4, water: 5 };
const COVER_COLOR = {
  forest: [0.431, 0.561, 0.322],
  scrub: [0.541, 0.647, 0.416],
  grass: [0.722, 0.808, 0.541],
  beach: [0.902, 0.827, 0.659],
  water: [0.557, 0.749, 0.816],
};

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

function coverColor(x, z) {
  let kind = null;
  MAP_PRACTICE_COVER.forEach((area) => {
    const inOuter = pointInRing(x, z, area.footprint);
    const inHole = (area.holes || []).some((hole) => pointInRing(x, z, hole));
    if (!inOuter || inHole) return;
    if (!kind || COVER_RANK[area.kind] > COVER_RANK[kind]) kind = area.kind;
  });
  return kind ? COVER_COLOR[kind] : null;
}

function elevationColor(height) {
  if (height < 0.05) return [0.62, 0.769, 0.831];
  if (height < 0.5) return [0.894, 0.824, 0.643];
  if (height < 3.2) return [0.902, 0.89, 0.839];
  const blend = Math.min(1, (height - 3.2) / 14);
  return [
    0.608 + (0.306 - 0.608) * blend,
    0.71 + (0.42 - 0.71) * blend,
    0.478 + (0.235 - 0.478) * blend,
  ];
}

function buildingBase(building) {
  const points = building.footprint?.length ? building.footprint : [building.position];
  return points.reduce(
    (highest, [x, z]) => Math.max(highest, sampleGroundHeight(x, z)),
    -Infinity,
  );
}

function terrainVertex(col, row) {
  const { cols, originX, originZ, stepX, stepZ, heights } = MAP_PRACTICE_TERRAIN;
  const x = originX + col * stepX;
  const z = originZ + row * stepZ;
  const height = heights[row * cols + col];
  return {
    x,
    y: height,
    z,
    color: coverColor(x, z) || elevationColor(height),
  };
}

function skirtColor(direction, point) {
  if (direction === 'west' && point.y < 0.5) return COVER_COLOR.water;
  if (direction === 'north') return point.color;
  return point.color;
}

function Terrain() {
  const geometry = useMemo(() => {
    const { cols, rows } = MAP_PRACTICE_TERRAIN;
    const positions = [];
    const colors = [];
    const indices = [];
    const add = (x, y, z, color) => {
      const index = positions.length / 3;
      positions.push(x, y, z);
      colors.push(color[0], color[1], color[2]);
      return index;
    };
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const point = terrainVertex(col, row);
        add(point.x, point.y, point.z, point.color);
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

    const addQuad = (innerA, innerB, outerA, outerB) => {
      const ia = add(innerA.x, innerA.y, innerA.z, innerA.color);
      const ib = add(innerB.x, innerB.y, innerB.z, innerB.color);
      const oa = add(outerA.x, outerA.y, outerA.z, outerA.color);
      const ob = add(outerB.x, outerB.y, outerB.z, outerB.color);
      indices.push(ia, ib, oa, oa, ib, ob);
    };
    const extend = (point, direction) => {
      const next = { ...point, color: skirtColor(direction, point) };
      if (direction === 'west') next.x -= GROUND_REACH;
      if (direction === 'east') next.x += GROUND_REACH;
      if (direction === 'north') next.z -= GROUND_REACH;
      if (direction === 'south') next.z += GROUND_REACH;
      return next;
    };

    for (let row = 0; row < rows - 1; row += 1) {
      const north = terrainVertex(0, row);
      const south = terrainVertex(0, row + 1);
      addQuad(north, south, extend(north, 'west'), extend(south, 'west'));
      const eastNorth = terrainVertex(cols - 1, row);
      const eastSouth = terrainVertex(cols - 1, row + 1);
      addQuad(eastNorth, eastSouth, extend(eastNorth, 'east'), extend(eastSouth, 'east'));
    }
    for (let col = 0; col < cols - 1; col += 1) {
      const west = terrainVertex(col, 0);
      const east = terrainVertex(col + 1, 0);
      addQuad(west, east, extend(west, 'north'), extend(east, 'north'));
      const southWest = terrainVertex(col, rows - 1);
      const southEast = terrainVertex(col + 1, rows - 1);
      addQuad(southWest, southEast, extend(southWest, 'south'), extend(southEast, 'south'));
    }

    const corners = [
      [0, 0, 'west', 'north'],
      [cols - 1, 0, 'east', 'north'],
      [0, rows - 1, 'west', 'south'],
      [cols - 1, rows - 1, 'east', 'south'],
    ];
    corners.forEach(([col, row, across, along]) => {
      const corner = terrainVertex(col, row);
      const acrossPoint = extend(corner, across);
      const alongPoint = extend(corner, along);
      const far = extend(acrossPoint, along);
      addQuad(corner, acrossPoint, alongPoint, far);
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
    <mesh geometry={geometry} raycast={() => null}>
      <meshStandardMaterial vertexColors roughness={1} metalness={0} side={THREE.DoubleSide} />
    </mesh>
  );
}

function usePointerTarget(onSelect, id) {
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
    },
    onPointerOut: () => {
      setHovered(false);
      document.body.style.cursor = '';
    },
  };

  return [hovered, pointerProps];
}

function ModelBuilding({ building, base, selected, onSelect }) {
  const { scene } = useGLTF(building.model);
  const fitted = useMemo(() => {
    const clone = scene.clone(true);
    clone.traverse((node) => {
      if (!node.isMesh) return;
      node.material = new THREE.MeshStandardMaterial({
        color: CAMPUS_COLOR,
        roughness: 0.92,
        metalness: 0,
      });
    });
    const bounds = new THREE.Box3().setFromObject(clone);
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    return {
      clone,
      size,
      offset: [-center.x, -bounds.min.y, -center.z],
    };
  }, [scene]);
  const [hovered, pointerProps] = usePointerTarget(onSelect, building.id);
  const active = selected || hovered;
  const scale = building.modelScale || 1;
  const [x, z] = building.position;

  useEffect(() => {
    fitted.clone.traverse((node) => {
      if (!node.isMesh || !node.material?.emissive) return;
      node.material.emissive.set(active ? '#ffffff' : '#000000');
      node.material.emissiveIntensity = selected ? 0.22 : hovered ? 0.1 : 0;
    });
  }, [active, fitted.clone, hovered, selected]);

  return (
    <group position={[x, base, z]}>
      <group scale={scale}>
        <primitive object={fitted.clone} position={fitted.offset} {...pointerProps} />
      </group>
      {(selected || hovered) && (
        <Html
          position={[0, fitted.size.y * scale + 0.45, 0]}
          center
          distanceFactor={36}
          zIndexRange={[20, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <span className="map-practice__pin">{building.place || building.name}</span>
        </Html>
      )}
    </group>
  );
}

function FootprintBuilding({ building, base, selected, onSelect }) {
  const [hovered, pointerProps] = usePointerTarget(onSelect, building.id);
  const quiet = isContextBuilding(building);
  const height = massingHeight(building);
  const geometry = useMemo(() => {
    const shape = new THREE.Shape();
    building.footprint.forEach(([x, z], index) => {
      const shapeY = -z;
      if (index === 0) shape.moveTo(x, shapeY);
      else shape.lineTo(x, shapeY);
    });
    const extruded = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
    extruded.rotateX(-Math.PI / 2);
    return extruded;
  }, [building.footprint, height]);
  const active = selected || hovered;
  const [x, z] = building.position;

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <group>
      <mesh
        geometry={geometry}
        position={[0, base + 0.04, 0]}
        {...(quiet ? { raycast: () => null } : pointerProps)}
      >
        <meshStandardMaterial
          color={quiet ? CONTEXT_COLOR : CAMPUS_COLOR}
          emissive={active && !quiet ? '#ffffff' : '#000000'}
          emissiveIntensity={!quiet && selected ? 0.28 : !quiet && hovered ? 0.14 : 0}
        />
      </mesh>
      {!quiet && (selected || hovered) && (
        <Html
          position={[x, base + height + 0.45, z]}
          center
          distanceFactor={36}
          zIndexRange={[20, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <span className="map-practice__pin">{building.place}</span>
        </Html>
      )}
    </group>
  );
}

function Building({ building, base, selected, onSelect }) {
  const [hovered, pointerProps] = usePointerTarget(onSelect, building.id);
  const [width, height, depth] = building.size;
  const [x, z] = building.position;
  const active = selected || hovered;

  if (building.model) {
    return <ModelBuilding building={building} base={base} selected={selected} onSelect={onSelect} />;
  }

  if (building.footprint) {
    return <FootprintBuilding building={building} base={base} selected={selected} onSelect={onSelect} />;
  }

  return (
    <group position={[x, height / 2, z]} {...pointerProps}>
      <mesh>
        <boxGeometry args={[width, height, depth]} />
        <meshStandardMaterial
          color={CAMPUS_COLOR}
          emissive={active ? '#ffffff' : '#000000'}
          emissiveIntensity={selected ? 0.28 : hovered ? 0.14 : 0}
        />
      </mesh>
      <Html
        position={[0, height / 2 + 0.28, 0]}
        center
        distanceFactor={36}
        zIndexRange={[20, 0]}
        style={{ pointerEvents: 'none' }}
      >
        <span className="map-practice__pin">{building.name}</span>
      </Html>
    </group>
  );
}

function PracticeScene({ selectedId, onSelect }) {
  return (
    <>
      <color attach="background" args={['#d5e4ef']} />
      <hemisphereLight args={['#f7fbff', '#c5bfb2', 0.72]} />
      <directionalLight position={[-40, 55, -24]} intensity={1.45} />
      <Terrain />
      {MAP_PRACTICE_BUILDINGS.map((building) => (
        <Building
          key={building.id}
          building={building}
          base={buildingBase(building)}
          selected={building.id === selectedId}
          onSelect={onSelect}
        />
      ))}
      <OrbitControls
        makeDefault
        maxPolarAngle={Math.PI / 2.05}
        minDistance={4}
        maxDistance={SCENE_FRAME.span * 1.05}
        target={[
          SCENE_FRAME.center[0],
          sampleGroundHeight(SCENE_FRAME.center[0], SCENE_FRAME.center[1]) + 0.8,
          SCENE_FRAME.center[1],
        ]}
      />
    </>
  );
}

const LISTED_BUILDINGS = MAP_PRACTICE_BUILDINGS.filter((building) => building.listed !== false);

export default function MapPracticePage() {
  const [selectedId, setSelectedId] = useState(MAP_PRACTICE_BUILDINGS[0].id);
  const selected = MAP_PRACTICE_BUILDINGS.find((item) => item.id === selectedId)
    || MAP_PRACTICE_BUILDINGS[0];

  return (
    <div className="map-practice">
      <div className="map-practice__stage" aria-hidden="true">
        <Canvas
          camera={{
            position: [
              SCENE_FRAME.center[0] + SCENE_FRAME.span * 0.12,
              SCENE_FRAME.span * 0.34,
              SCENE_FRAME.center[1] + SCENE_FRAME.span * 0.14,
            ],
            fov: 46,
          }}
          dpr={[1, 1.5]}
        >
          <Suspense fallback={null}>
            <PracticeScene selectedId={selected.id} onSelect={setSelectedId} />
          </Suspense>
        </Canvas>
      </div>

      <aside className="map-practice__panel">
        <div>
          <p className="map-practice__kicker">練習場</p>
          <h1 className="map-practice__title">3D 地圖</h1>
        </div>
        <p className="map-practice__note">
          拖曳可以旋轉，滾輪可以拉近，右鍵拖曳可以平移。畫面是西子灣 60 棟 OpenStreetMap 建物輪廓，海工館是 Blender 匯出的模型。
          地面有坡度，西邊的海和北邊的山延伸到畫面外。未命名的輪廓留作校園量體，7-Eleven、沙灘會館和港務公司壓成校區外的矮背景。校園量體用同一種淺色。1 單位是 10 公尺。右側是有名字的校內建物。資料寫在 <code>mapPracticeBuildings.js</code>。© OpenStreetMap 貢獻者。高程來自 AWS Terrain Tiles。
        </p>
        <div>
          <p className="map-practice__summary">{selected.place || selected.name}</p>
          <p className="map-practice__body">{selected.summary}</p>
          {selected.href ? (
            <Link className="map-practice__link" to={selected.href}>
              前往{selected.name}
            </Link>
          ) : null}
        </div>
        <ul className="map-practice__list">
          {LISTED_BUILDINGS.map((building) => (
            <li key={building.id}>
              <button
                type="button"
                className="map-practice__choice"
                aria-pressed={building.id === selected.id}
                onClick={() => setSelectedId(building.id)}
              >
                <span className="map-practice__swatch" style={{ background: CAMPUS_COLOR }} />
                {building.place || building.name}
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
