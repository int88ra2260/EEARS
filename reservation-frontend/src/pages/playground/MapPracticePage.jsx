import React, { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { buildingLook } from './mapPracticeBuildingLooks';
import MAP_PRACTICE_BUILDINGS from './mapPracticeBuildings';
import MAP_PRACTICE_COVER from './mapPracticeCover';
import { MAP_PRACTICE_PLANTS, MAP_PRACTICE_ROADS } from './mapPracticeDressing';
import MAP_PRACTICE_TERRAIN, { sampleGroundHeight } from './mapPracticeTerrain';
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
const VIEW_WEST = -6;
const CAMPUS_COLOR = '#e7e1d6';
const ORIGIN_LAT = 22.6293195;
const ORIGIN_LON = 120.262442;
const METERS_PER_DEG_LAT = 111320;
const METERS_PER_DEG_LON = 111320 * Math.cos((ORIGIN_LAT * Math.PI) / 180);
const AERIAL_ZOOM = 16;

function isContextBuilding(building) {
  return building.role === 'context';
}

function massingHeight(building) {
  return buildingLook(building).height;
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

function sceneLonLat(x, z) {
  return [
    ORIGIN_LON + (x * 10) / METERS_PER_DEG_LON,
    ORIGIN_LAT - (z * 10) / METERS_PER_DEG_LAT,
  ];
}

function slippyTile(lon, lat, zoom) {
  const scale = 2 ** zoom;
  const x = Math.floor(((lon + 180) / 360) * scale);
  const radians = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * scale);
  return [x, y];
}

function tileWestLon(x, zoom) {
  return (x / (2 ** zoom)) * 360 - 180;
}

function tileNorthLat(y, zoom) {
  const mercator = Math.PI - (2 * Math.PI * y) / (2 ** zoom);
  return (Math.atan(Math.sinh(mercator)) * 180) / Math.PI;
}

function useAerialTexture() {
  const [texture, setTexture] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const { originX, originZ, cols, rows, stepX, stepZ } = MAP_PRACTICE_TERRAIN;
    const spanX = (cols - 1) * stepX;
    const spanZ = (rows - 1) * stepZ;
    const [west, north] = sceneLonLat(originX, originZ);
    const [east, south] = sceneLonLat(originX + spanX, originZ + spanZ);
    const [xStart, yStart] = slippyTile(west, north, AERIAL_ZOOM);
    const [xEnd, yEnd] = slippyTile(east, south, AERIAL_ZOOM);
    const tileX0 = Math.min(xStart, xEnd);
    const tileX1 = Math.max(xStart, xEnd);
    const tileY0 = Math.min(yStart, yEnd);
    const tileY1 = Math.max(yStart, yEnd);
    const canvas = document.createElement('canvas');
    const degreesWide = Math.max(east - west, 0.000001);
    const degreesTall = Math.max(north - south, 0.000001);
    const pixelsPerDegree = (256 * (2 ** AERIAL_ZOOM)) / 360;
    const rawWidth = degreesWide * pixelsPerDegree;
    const rawHeight = degreesTall * pixelsPerDegree;
    const longest = Math.max(rawWidth, rawHeight);
    const scale = longest > 2048 ? 2048 / longest : 1;
    canvas.width = Math.max(2, Math.round(rawWidth * scale));
    canvas.height = Math.max(2, Math.round(rawHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return undefined;

    const jobs = [];
    for (let tileY = tileY0; tileY <= tileY1; tileY += 1) {
      for (let tileX = tileX0; tileX <= tileX1; tileX += 1) jobs.push([tileX, tileY]);
    }
    const lonToX = (lon) => ((lon - west) / degreesWide) * canvas.width;
    const latToY = (lat) => ((north - lat) / degreesTall) * canvas.height;
    let pending = jobs.length;
    let loaded = 0;
    let cursor = 0;
    let map = null;

    const publish = () => {
      if (cancelled || loaded === 0) return;
      if (!map) {
        map = new THREE.CanvasTexture(canvas);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 8;
        setTexture(map);
      }
      map.needsUpdate = true;
    };

    const pump = () => {
      if (cancelled) return;
      while (cursor < jobs.length && cursor - (jobs.length - pending) < 4) {
        const [tileX, tileY] = jobs[cursor];
        cursor += 1;
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 8000);
        const url = `https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/GoogleMapsCompatible/${AERIAL_ZOOM}/${tileY}/${tileX}.jpg`;
        fetch(url, { signal: controller.signal })
          .then((response) => {
            if (!response.ok) throw new Error('tile');
            return response.blob();
          })
          .then((blob) => createImageBitmap(blob))
          .then((bitmap) => {
            window.clearTimeout(timer);
            if (!cancelled) {
              const left = lonToX(tileWestLon(tileX, AERIAL_ZOOM));
              const right = lonToX(tileWestLon(tileX + 1, AERIAL_ZOOM));
              const top = latToY(tileNorthLat(tileY, AERIAL_ZOOM));
              const bottom = latToY(tileNorthLat(tileY + 1, AERIAL_ZOOM));
              context.drawImage(bitmap, left, top, right - left, bottom - top);
              bitmap.close();
              loaded += 1;
              publish();
            }
          })
          .catch(() => {
            window.clearTimeout(timer);
          })
          .finally(() => {
            pending -= 1;
            pump();
          });
      }
    };
    pump();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => () => texture?.dispose(), [texture]);
  return texture;
}

function Terrain() {
  const aerial = useAerialTexture();
  const geometry = useMemo(() => {
    const { cols, rows, originX, originZ, stepX, stepZ } = MAP_PRACTICE_TERRAIN;
    const spanX = (cols - 1) * stepX;
    const spanZ = (rows - 1) * stepZ;
    const positions = [];
    const colors = [];
    const uvs = [];
    const indices = [];
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const point = terrainVertex(col, row);
        positions.push(point.x, point.y, point.z);
        colors.push(point.color[0], point.color[1], point.color[2]);
        uvs.push((point.x - originX) / spanX, 1 - (point.z - originZ) / spanZ);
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
    mesh.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    mesh.setIndex(indices);
    mesh.computeVertexNormals();
    return mesh;
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh geometry={geometry} raycast={() => null}>
      <meshStandardMaterial
        key={aerial ? 'photo' : 'color'}
        map={aerial || null}
        vertexColors={!aerial}
        roughness={1}
        metalness={0}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

function Sea() {
  const { originX, originZ, cols, rows, stepX, stepZ } = MAP_PRACTICE_TERRAIN;
  const width = (cols - 1) * stepX;
  const depth = (rows - 1) * stepZ;
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[originX + width / 2, 0.03, originZ + depth / 2]}
      raycast={() => null}
    >
      <planeGeometry args={[width, depth]} />
      <meshStandardMaterial color="#8eb8c9" roughness={0.35} metalness={0.04} />
    </mesh>
  );
}

function DaySky() {
  const material = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    const gradient = context.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, '#8eb8dc');
    gradient.addColorStop(0.42, '#c5d9ea');
    gradient.addColorStop(0.78, '#e7eef4');
    gradient.addColorStop(1, '#d7e3ea');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 4, 256);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    const next = new THREE.MeshBasicMaterial({
      map: texture,
      side: THREE.BackSide,
      depthWrite: false,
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

function makeCanvasTexture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

const surfaceTextures = {};

function paintFacade(context, look) {
  const { wall, band, frame, glass, layout } = look;
  context.fillStyle = wall;
  context.fillRect(0, 0, 96, 128);
  if (layout === 'ribbon') {
    context.fillStyle = band;
    context.fillRect(0, 108, 96, 20);
    context.fillStyle = frame;
    context.fillRect(4, 36, 88, 62);
    context.fillStyle = glass;
    context.fillRect(8, 40, 80, 54);
    context.fillStyle = frame;
    for (let x = 24; x < 90; x += 22) context.fillRect(x, 40, 2, 54);
    return;
  }
  if (layout === 'curtain') {
    context.fillStyle = glass;
    context.fillRect(0, 8, 96, 96);
    context.fillStyle = band;
    context.fillRect(0, 104, 96, 24);
    context.fillStyle = frame;
    for (let x = 16; x < 96; x += 16) context.fillRect(x, 8, 2, 96);
    return;
  }
  if (layout === 'dorm') {
    context.fillStyle = band;
    context.fillRect(0, 92, 96, 36);
    context.fillStyle = frame;
    context.fillRect(14, 18, 22, 28);
    context.fillRect(60, 18, 22, 28);
    context.fillStyle = glass;
    context.fillRect(17, 21, 16, 22);
    context.fillRect(63, 21, 16, 22);
    return;
  }
  if (layout === 'clerestory') {
    context.fillStyle = frame;
    context.fillRect(8, 16, 80, 28);
    context.fillStyle = glass;
    context.fillRect(12, 20, 72, 20);
    context.fillStyle = band;
    context.fillRect(0, 108, 96, 20);
    return;
  }
  if (layout === 'corrugated') {
    context.strokeStyle = band;
    context.lineWidth = 2;
    for (let x = 6; x < 96; x += 8) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, 128);
      context.stroke();
    }
    return;
  }
  if (layout === 'container') {
    context.fillStyle = band;
    context.fillRect(0, 0, 96, 36);
    context.fillStyle = frame;
    context.fillRect(0, 36, 96, 40);
    context.fillStyle = wall;
    context.fillRect(0, 76, 96, 52);
    context.strokeStyle = '#8d877c';
    context.lineWidth = 1;
    for (let y = 6; y < 128; y += 6) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(96, y);
      context.stroke();
    }
    return;
  }
  if (layout === 'tall') {
    context.fillStyle = band;
    context.fillRect(0, 112, 96, 16);
    context.fillStyle = frame;
    context.fillRect(22, 12, 52, 92);
    context.fillStyle = glass;
    context.fillRect(28, 18, 40, 80);
    context.fillStyle = frame;
    context.fillRect(46, 18, 3, 80);
    return;
  }
  if (layout === 'shop') {
    context.fillStyle = band;
    context.fillRect(0, 8, 96, 22);
    context.fillStyle = glass;
    context.fillRect(10, 40, 76, 58);
    return;
  }
  if (layout === 'blank') {
    context.fillStyle = band;
    context.fillRect(0, 108, 96, 20);
    context.fillStyle = frame;
    context.fillRect(38, 48, 20, 52);
    return;
  }
  const windowWidth = layout === 'narrow' ? 36 : 52;
  const windowX = (96 - windowWidth) / 2;
  context.fillStyle = band;
  context.fillRect(0, 110, 96, 18);
  context.fillStyle = frame;
  context.fillRect(windowX - 4, 22, windowWidth + 8, 78);
  context.fillStyle = glass;
  context.fillRect(windowX, 28, windowWidth, 66);
  context.fillStyle = frame;
  context.fillRect(46, 28, 3, 66);
}

function facadeTexture(look) {
  const key = look.layout + look.wall;
  if (!surfaceTextures[key]) {
    surfaceTextures[key] = makeCanvasTexture(96, 128, (context) => paintFacade(context, look));
  }
  return surfaceTextures[key];
}

function roofTexture(look) {
  const key = `roof-${look.roof}-${look.layout}`;
  if (surfaceTextures[key]) return surfaceTextures[key];
  surfaceTextures[key] = makeCanvasTexture(128, 128, (context) => {
    context.fillStyle = look.roof;
    context.fillRect(0, 0, 128, 128);
    if (look.layout === 'villa' || look.layout === 'container' || look.layout === 'shop') return;
    context.strokeStyle = look.band;
    context.lineWidth = 2;
    const step = look.layout === 'corrugated' ? 8 : 32;
    for (let line = step; line < 128; line += step) {
      context.beginPath();
      context.moveTo(line, 0);
      context.lineTo(line, 128);
      context.stroke();
      if (look.layout !== 'corrugated') {
        context.beginPath();
        context.moveTo(0, line);
        context.lineTo(128, line);
        context.stroke();
      }
    }
  });
  return surfaceTextures[key];
}

function facadeUv(bay, floor) {
  return {
    generateTopUV(geometry, vertices, indexA, indexB, indexC) {
      const point = (index) => new THREE.Vector2(vertices[index * 3], vertices[index * 3 + 1]);
      return [point(indexA), point(indexB), point(indexC)];
    },
    generateSideWallUV(geometry, vertices, indexA, indexB, indexC, indexD) {
      const coord = (index) => ({
        x: vertices[index * 3],
        y: vertices[index * 3 + 1],
        z: vertices[index * 3 + 2],
      });
      const a = coord(indexA);
      const b = coord(indexB);
      const c = coord(indexC);
      const d = coord(indexD);
      const edge = Math.hypot(b.x - a.x, b.y - a.y);
      return [
        new THREE.Vector2(0, a.z / floor),
        new THREE.Vector2(edge / bay, b.z / floor),
        new THREE.Vector2(edge / bay, c.z / floor),
        new THREE.Vector2(0, d.z / floor),
      ];
    },
  };
}

function extrudeFootprint(footprint, depth, bay, floor) {
  const shape = new THREE.Shape();
  footprint.forEach(([x, z], index) => {
    const shapeY = -z;
    if (index === 0) shape.moveTo(x, shapeY);
    else shape.lineTo(x, shapeY);
  });
  const extruded = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    UVGenerator: facadeUv(bay, floor),
  });
  extruded.rotateX(-Math.PI / 2);
  return extruded;
}

function ModelBuilding({ building, base, selected, onSelect }) {
  const { scene } = useGLTF(building.model);
  const fitted = useMemo(() => {
    const clone = scene.clone(true);
    const bounds = new THREE.Box3().setFromObject(clone);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const look = buildingLook(building);
    const map = facadeTexture(look).clone();
    map.repeat.set(
      Math.max(1, size.x / (look.bay * 10)),
      Math.max(1, size.y / (look.floor * 10)),
    );
    clone.traverse((node) => {
      if (!node.isMesh) return;
      node.material = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map,
        roughness: 0.88,
        metalness: 0,
      });
    });
    return {
      clone,
      size,
      offset: [-center.x, -bounds.min.y, -center.z],
    };
  }, [building, scene]);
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
  const look = buildingLook(building);
  const height = look.height;
  const showCornice = !['shed', 'container', 'shop', 'pavilion'].includes(look.layout) && height >= 0.7;
  const corniceDepth = look.layout === 'villa' || look.layout === 'hall' ? 0.1 : 0.05;
  const geometry = useMemo(
    () => extrudeFootprint(building.footprint, height, look.bay, look.floor),
    [building.footprint, height, look.bay, look.floor],
  );
  const cornice = useMemo(
    () => (showCornice ? extrudeFootprint(building.footprint, corniceDepth, look.bay, corniceDepth) : null),
    [building.footprint, corniceDepth, look.bay, showCornice],
  );
  const materials = useMemo(() => [
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: roofTexture(look),
      roughness: look.layout === 'villa' ? 0.8 : 0.96,
    }),
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: facadeTexture(look),
      roughness: look.layout === 'glass' || look.layout === 'curtain' ? 0.72 : 0.88,
    }),
  ], [look.band, look.frame, look.glass, look.layout, look.roof, look.wall]);
  const active = selected || hovered;
  const [x, z] = building.position;

  useEffect(() => () => {
    geometry.dispose();
    cornice?.dispose();
    materials.forEach((material) => material.dispose());
  }, [cornice, geometry, materials]);

  useEffect(() => {
    const intensity = !quiet && selected ? 0.16 : !quiet && hovered ? 0.08 : 0;
    materials.forEach((material) => {
      material.emissive.set(active && !quiet ? '#ffffff' : '#000000');
      material.emissiveIntensity = intensity;
    });
  }, [active, hovered, materials, quiet, selected]);

  return (
    <group>
      <mesh
        geometry={geometry}
        material={materials}
        position={[0, base + 0.04, 0]}
        {...(quiet ? { raycast: () => null } : pointerProps)}
      />
      {cornice ? (
        <mesh
          geometry={cornice}
          position={[0, base + height + 0.02, 0]}
          raycast={() => null}
        >
          <meshStandardMaterial color={look.roof} roughness={0.9} />
        </mesh>
      ) : null}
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

const ROAD_COLOR = {
  drive: '#b5a48c',
  service: '#cfc4b2',
  foot: '#ddd2c0',
};
const ROAD_LIFT = { drive: 0.09, service: 0.07, foot: 0.055 };
const TREE_TRUNK = new THREE.CylinderGeometry(0.05, 0.075, 0.46, 5);
TREE_TRUNK.translate(0, 0.23, 0);
const TREE_CANOPY = new THREE.SphereGeometry(0.28, 7, 5);
TREE_CANOPY.translate(0, 0.64, 0);
const SHRUB_CANOPY = new THREE.SphereGeometry(0.32, 6, 5);
SHRUB_CANOPY.translate(0, 0.2, 0);

function Roads() {
  const geometry = useMemo(() => {
    const positions = [];
    const colors = [];
    const indices = [];
    MAP_PRACTICE_ROADS.forEach((road) => {
      if (road.kind === 'foot' && road.width < 0.18) return;
      const color = new THREE.Color(ROAD_COLOR[road.kind] || ROAD_COLOR.drive);
      const half = road.width / 2;
      const lift = ROAD_LIFT[road.kind] || 0.07;
      const base = positions.length / 3;
      road.points.forEach((point, index) => {
        const previous = road.points[Math.max(0, index - 1)];
        const next = road.points[Math.min(road.points.length - 1, index + 1)];
        let dx = next[0] - previous[0];
        let dz = next[1] - previous[1];
        const length = Math.hypot(dx, dz) || 1;
        dx /= length;
        dz /= length;
        const y = Math.max(sampleGroundHeight(point[0], point[1]), 0.06) + lift;
        positions.push(
          point[0] - dz * half, y, point[1] + dx * half,
          point[0] + dz * half, y, point[1] - dx * half,
        );
        colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
      });
      for (let index = 0; index < road.points.length - 1; index += 1) {
        const a = base + index * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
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
    <mesh geometry={geometry} raycast={() => null}>
      <meshStandardMaterial
        vertexColors
        roughness={0.94}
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
    plants.forEach((plant, index) => {
      const [x, z, scale] = plant;
      dummy.position.set(x, sampleGroundHeight(x, z), z);
      dummy.rotation.set(0, x * 1.7 + z, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      canopy.setMatrixAt(index, dummy.matrix);
      color.set(index % 4 === 0 ? '#5f7d40' : '#739154');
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
        <instancedMesh ref={trunkRef} args={[TREE_TRUNK, null, plants.length]} frustumCulled={false} raycast={() => null}>
          <meshStandardMaterial color="#8d7356" roughness={1} />
        </instancedMesh>
      )}
      <instancedMesh
        ref={canopyRef}
        args={[shrub ? SHRUB_CANOPY : TREE_CANOPY, null, plants.length]}
        frustumCulled={false}
        raycast={() => null}
      >
        <meshStandardMaterial color="#739154" roughness={1} />
      </instancedMesh>
    </>
  );
}

function Plants() {
  const trees = useMemo(() => MAP_PRACTICE_PLANTS.filter((plant) => plant[3] === 0), []);
  const shrubs = useMemo(() => MAP_PRACTICE_PLANTS.filter((plant) => plant[3] === 1), []);
  return (
    <>
      <PlantLayer plants={trees} />
      <PlantLayer plants={shrubs} shrub />
    </>
  );
}

function groundClearance(x, z) {
  return Math.max(sampleGroundHeight(x, z), 0.08);
}

function GroundedOrbit() {
  const controls = useRef(null);
  useFrame(() => {
    const orbit = controls.current;
    if (!orbit?.target || !orbit.object) return;
    const camera = orbit.object;
    const cameraFloor = groundClearance(camera.position.x, camera.position.z) + 0.4;
    if (camera.position.y < cameraFloor) camera.position.y = cameraFloor;
    const targetFloor = groundClearance(orbit.target.x, orbit.target.z) + 0.15;
    if (orbit.target.y < targetFloor) orbit.target.y = targetFloor;
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      minPolarAngle={1.05}
      maxPolarAngle={Math.PI / 2.15}
      minDistance={8}
      maxDistance={36}
      target={[
        CAMPUS_FOCUS[0] + VIEW_WEST,
        CAMPUS_FOCUS_HEIGHT + 0.8,
        CAMPUS_FOCUS[1],
      ]}
    />
  );
}

function PracticeScene({ selectedId, onSelect }) {
  return (
    <>
      <color attach="background" args={['#c5d9ea']} />
      <hemisphereLight args={['#f7fbff', '#c5bfb2', 0.72]} />
      <directionalLight position={[-40, 55, -24]} intensity={1.45} />
      <DaySky />
      <Sea />
      <Terrain />
      <Roads />
      <Plants />
      {MAP_PRACTICE_BUILDINGS.map((building) => (
        <Building
          key={building.id}
          building={building}
          base={buildingBase(building)}
          selected={building.id === selectedId}
          onSelect={onSelect}
        />
      ))}
      <GroundedOrbit />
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
              CAMPUS_FOCUS[0] + 8 + VIEW_WEST,
              CAMPUS_FOCUS_HEIGHT + 7,
              CAMPUS_FOCUS[1] + 22,
            ],
            fov: 42,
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
          地面有坡度，高程接到西邊的海面和北邊的柴山，海平面是一塊平的水面，上面鋪國土測繪中心正射影像。主要道路依 OpenStreetMap 鋪在坡上，校區和近處山坡有疏落的樹。有名字的建物依校安平面圖、OpenStreetMap、校方說明和校園照片分開樓層、紅磚或綠牆立面，未命名輪廓才用輪廓大小估計。1 單位是 10 公尺。右側是有名字的校內建物。資料寫在 <code>mapPracticeBuildings.js</code>。© OpenStreetMap 貢獻者。高程來自 AWS Terrain Tiles。地面空拍來自國土測繪中心正射影像。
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
                <span className="map-practice__swatch" style={{ background: buildingLook(building).wall }} />
                {building.place || building.name}
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
