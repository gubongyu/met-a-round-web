"use client";

import { Canvas, type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import {
  ContactShadows,
  Environment,
  Html,
  Lightformer,
  OrbitControls,
  SoftShadows,
  useGLTF,
} from "@react-three/drei";
import { FurniturePalette, Toggle } from "@/components/FurniturePalette";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { EdgeDTO, VertexDTO } from "@/lib/types";
import type { RoomWindow } from "@/lib/roomScan";
import {
  compassLabel,
  formatHour,
  SEASONS,
  solarPosition,
  sunDirection,
  sunFacesWindow,
  sunLighting,
} from "@/lib/sun";
import {
  estimateSurfaces,
  FURNITURE,
  snapToWalls,
  toDisplay,
  type FurnitureItem,
  type FurnitureType,
  type Point3,
  type Quad,
} from "@/lib/room3d";

// ── 방 지오메트리 (표시 좌표계 y-up) ─────────────────────────────────────
export function useRoomGeom(vertices: VertexDTO[], edges: EdgeDTO[]) {
  return useMemo(() => {
    // z-up 서버 좌표 → y-up 표시 좌표로 전면 변환
    const disp = vertices.map(toDisplay);
    const map = new Map(disp.map((v) => [v.id, v]));
    const pts: number[] = [];
    for (const e of edges) {
      const a = map.get(e.startVertexId);
      const b = map.get(e.endVertexId);
      if (!a || !b) continue;
      pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    const box = new THREE.Box3();
    disp.forEach((v) => box.expandByPoint(new THREE.Vector3(v.x, v.y, v.z)));
    const center = new THREE.Vector3();
    box.getCenter(center);
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.length() / 2, 1);
    const surfaces = estimateSurfaces(disp, edges);
    // 바닥 범위(방 안쪽) — 드래그 클램프용. item.position 과 같은 표시 좌표(방 좌표) 기준.
    const floorBounds = {
      minX: box.min.x,
      maxX: box.max.x,
      minZ: box.min.z,
      maxZ: box.max.z,
    };
    // 방 전체 박스(표시 좌표) — 햇빛 그림자 셸/방위 라벨이 쓴다.
    const bounds = {
      minX: box.min.x,
      maxX: box.max.x,
      minY: box.min.y,
      maxY: box.max.y,
      minZ: box.min.z,
      maxZ: box.max.z,
    };
    return {
      linePositions: new Float32Array(pts),
      center,
      radius,
      minY: box.min.y,
      surfaces,
      floorBounds,
      bounds,
    };
  }, [vertices, edges]);
}

// ── 바닥 ──────────────────────────────────────────────────────────────────
export function FloorMesh({ floor, color }: { floor: Point3[]; color: string }) {
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const verts: number[] = [];
    for (let i = 1; i < floor.length - 1; i++) {
      verts.push(...floor[0], ...floor[i], ...floor[i + 1]);
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }, [floor]);
  return (
    <mesh geometry={geom} receiveShadow>
      <meshStandardMaterial color={color} roughness={0.9} metalness={0} side={THREE.DoubleSide} />
    </mesh>
  );
}

// 카메라와 바닥 사이를 가리는 벽에 적용할 투명도 (은은한 유리 느낌 — 내부가 비쳐 보이되 벽 존재는 남김).
const WALL_GHOST_OPACITY = 0.12;

// ── 벽 (카메라와 바닥 사이면 투명해지는 컷어웨이) ───────────────────────────
// ghostOpacity 0 이면 가리는 벽을 흐리게가 아니라 아예 지운다 (투사 씬이 그렇게 쓴다).
export function WallMesh({ quad, color, ghostOpacity }: { quad: Quad; color: string; ghostOpacity: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshStandardMaterial>(null);
  const { geom, normal, centroid } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const [a, b, c, d] = quad;
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3),
    );
    g.computeVertexNormals();
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const vc = new THREE.Vector3(...c);
    const n = new THREE.Vector3().subVectors(vb, va).cross(new THREE.Vector3().subVectors(vc, va)).normalize();
    const ctr = new THREE.Vector3(
      (a[0] + b[0] + c[0] + d[0]) / 4,
      (a[1] + b[1] + c[1] + d[1]) / 4,
      (a[2] + b[2] + c[2] + d[2]) / 4,
    );
    // group 은 방을 원점 중심으로 옮긴다 → 법선이 방 바깥(원점 반대)을 향하도록 정규화.
    // ctr 은 group-local 좌표이므로 원점(=방 중심)에서 바깥 방향이 곧 ctr 방향.
    const outward = new THREE.Vector3(ctr.x, 0, ctr.z);
    if (n.dot(outward) < 0) n.negate();
    return { geom: g, normal: n, centroid: ctr };
  }, [quad]);

  // 상용 인테리어 뷰어 방식(컷어웨이): 벽이 카메라와 방 내부(바닥) 사이를 가리면 투명하게 한다.
  // 벽 geometry 는 group-local 좌표(group 은 회전 없이 translate 만) → world normal = local normal,
  // world centroid = local centroid + group world position(= 방 중심이 원점이 되도록 이동).
  //
  // 판정: 방 중심(월드 원점)과 카메라가 벽 평면의 서로 반대쪽에 있으면, 그 벽은 카메라와 바닥
  // 사이에 끼어 내부를 가린다 → 투명. (법선 부호와 무관하도록 양쪽 부호의 곱으로 판정)
  const worldCentroid = useRef(new THREE.Vector3());
  const camVec = useRef(new THREE.Vector3());
  useFrame(({ camera }, delta) => {
    const m = ref.current;
    const mat = matRef.current;
    if (!m || !m.parent || !mat) return;
    m.parent.getWorldPosition(worldCentroid.current);
    worldCentroid.current.add(centroid);
    const camSign = camVec.current.subVectors(camera.position, worldCentroid.current).dot(normal);
    const centerSign = -worldCentroid.current.dot(normal); // (원점 - 벽중심)·법선
    const occluding = camSign * centerSign < 0;
    const goal = occluding ? ghostOpacity : 1.0;
    // 부드럽게 보간(프레임 독립 계수). 투명이면 depthWrite=false 로 너머 내부가 보이게.
    const t = 1 - Math.pow(0.001, delta);
    mat.opacity = THREE.MathUtils.lerp(mat.opacity, goal, t);
    mat.transparent = mat.opacity < 0.99;
    mat.depthWrite = !mat.transparent;
  });

  return (
    <mesh ref={ref} geometry={geom} receiveShadow>
      <meshStandardMaterial
        ref={matRef}
        color={color}
        roughness={0.95}
        metalness={0}
        side={THREE.DoubleSide}
        transparent
        opacity={1}
      />
    </mesh>
  );
}

type Bounds = {
  minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number;
};

/** 방 좌표(z-up, m) → 표시 좌표(y-up). lib/room3d 의 toDisplay 와 같은 규약. */
export function dispOf(p: [number, number, number]): THREE.Vector3 {
  return new THREE.Vector3(p[0], p[2], p[1]);
}

/** 창이 난 벽의 바깥 법선 (표시 좌표). */
export function windowNormal(w: RoomWindow): THREE.Vector3 {
  return w.axis === "x"
    ? new THREE.Vector3(w.sign, 0, 0)
    : new THREE.Vector3(0, 0, w.sign);
}

// ── 창 — 벽면에 난 유리 ────────────────────────────────────────────────────
export function WindowPane({ win, lit }: { win: RoomWindow; lit: number }) {
  const { position, quaternion } = useMemo(() => {
    const n = windowNormal(win);
    const pos = dispOf(win.center).addScaledVector(n, -0.012); // 벽 안쪽으로 살짝
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    return { position: pos, quaternion: q };
  }, [win]);
  return (
    <group position={position} quaternion={quaternion}>
      <mesh>
        <planeGeometry args={[win.width, win.height]} />
        <meshStandardMaterial
          color="#cfe8ff"
          emissive="#9fd4ff"
          emissiveIntensity={0.25 + lit * 1.1}
          roughness={0.1}
          metalness={0}
          transparent
          opacity={0.55}
          side={THREE.DoubleSide}
        />
      </mesh>
      {/* 창틀 */}
      <lineSegments>
        <edgesGeometry args={[new THREE.PlaneGeometry(win.width, win.height)]} />
        <lineBasicMaterial color="#7f8894" />
      </lineSegments>
    </group>
  );
}

/**
 * 햇빛 그림자 셸 — 보이지 않지만 그림자는 드리우는 방 껍데기.
 *
 * 벽/천장을 창 구멍이 뚫린 판으로 만들어 castShadow 시키면, 직사광이 창으로만 들어와
 * 바닥·벽에 볕 자국이 생긴다. 보이는 벽(WallMesh)은 카메라 방향에 따라 투명해지므로
 * 그림자 캐스터로 쓸 수 없어 셸을 따로 둔다. colorWrite/depthWrite 를 꺼서 화면에는
 * 아무것도 그리지 않고 그림자 맵에만 남긴다.
 */
export function ShadowShell({ bounds, windows }: { bounds: Bounds; windows: RoomWindow[] }) {
  const geoms = useMemo(() => {
    const { minX, maxX, minY, maxY, minZ, maxZ } = bounds;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const cz = (minZ + maxZ) / 2;
    const pad = 0.02; // 보이는 벽과 겹쳐 그림자가 깜빡이지 않도록 바깥으로 민다
    const panels: { origin: THREE.Vector3; eU: THREE.Vector3; eV: THREE.Vector3; n: THREE.Vector3; w: number; h: number }[] = [
      { origin: new THREE.Vector3(maxX + pad, cy, cz), eU: new THREE.Vector3(0, 0, 1), eV: new THREE.Vector3(0, 1, 0), n: new THREE.Vector3(1, 0, 0), w: maxZ - minZ, h: maxY - minY },
      { origin: new THREE.Vector3(minX - pad, cy, cz), eU: new THREE.Vector3(0, 0, 1), eV: new THREE.Vector3(0, 1, 0), n: new THREE.Vector3(-1, 0, 0), w: maxZ - minZ, h: maxY - minY },
      { origin: new THREE.Vector3(cx, cy, maxZ + pad), eU: new THREE.Vector3(1, 0, 0), eV: new THREE.Vector3(0, 1, 0), n: new THREE.Vector3(0, 0, 1), w: maxX - minX, h: maxY - minY },
      { origin: new THREE.Vector3(cx, cy, minZ - pad), eU: new THREE.Vector3(1, 0, 0), eV: new THREE.Vector3(0, 1, 0), n: new THREE.Vector3(0, 0, -1), w: maxX - minX, h: maxY - minY },
      { origin: new THREE.Vector3(cx, maxY + pad, cz), eU: new THREE.Vector3(1, 0, 0), eV: new THREE.Vector3(0, 0, 1), n: new THREE.Vector3(0, 1, 0), w: maxX - minX, h: maxZ - minZ },
    ];

    return panels.map((p) => {
      const shape = new THREE.Shape();
      const hw = p.w / 2 + pad;
      const hh = p.h / 2 + pad;
      shape.moveTo(-hw, -hh);
      shape.lineTo(hw, -hh);
      shape.lineTo(hw, hh);
      shape.lineTo(-hw, hh);
      shape.closePath();
      // 이 판에 속한 창을 구멍으로 뚫는다 (판 평면 위에 있는 창만).
      for (const win of windows) {
        const c = dispOf(win.center);
        if (Math.abs(c.clone().sub(p.origin).dot(p.n)) > 0.1) continue;
        const u = c.clone().sub(p.origin).dot(p.eU);
        const v = c.clone().sub(p.origin).dot(p.eV);
        const hole = new THREE.Path();
        const uw = win.width / 2;
        const vh = win.height / 2;
        hole.moveTo(u - uw, v - vh);
        hole.lineTo(u - uw, v + vh);
        hole.lineTo(u + uw, v + vh);
        hole.lineTo(u + uw, v - vh);
        hole.closePath();
        shape.holes.push(hole);
      }
      const g = new THREE.ShapeGeometry(shape);
      g.applyMatrix4(new THREE.Matrix4().makeBasis(p.eU, p.eV, p.n).setPosition(p.origin));
      return g;
    });
  }, [bounds, windows]);

  return (
    <>
      {geoms.map((g, i) => (
        <mesh key={i} geometry={g} castShadow>
          <meshBasicMaterial
            colorWrite={false}
            depthWrite={false}
            side={THREE.DoubleSide}
            shadowSide={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </>
  );
}

// ── 태양 — 고도/방위에서 만든 직사광 ───────────────────────────────────────
export function SunLight({
  direction,
  color,
  intensity,
  radius,
}: {
  direction: [number, number, number];
  color: string;
  intensity: number;
  radius: number;
}) {
  const dist = radius * 6;
  const extent = radius * 1.6;
  if (intensity <= 0) return null;
  return (
    <directionalLight
      position={[direction[0] * dist, direction[1] * dist, direction[2] * dist]}
      color={color}
      intensity={intensity}
      castShadow
      shadow-mapSize={[2048, 2048]}
      shadow-camera-near={0.5}
      shadow-camera-far={dist * 2}
      shadow-camera-left={-extent}
      shadow-camera-right={extent}
      shadow-camera-top={extent}
      shadow-camera-bottom={-extent}
      shadow-bias={-0.0006}
      shadow-normalBias={0.03}
    />
  );
}

// ── 방위 라벨 (북·동·남·서) ────────────────────────────────────────────────
function CompassLabels({ bounds, south }: { bounds: Bounds; south: [number, number] }) {
  const marks = useMemo(() => {
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cz = (bounds.minZ + bounds.maxZ) / 2;
    const rx = (bounds.maxX - bounds.minX) / 2 + 0.5;
    const rz = (bounds.maxZ - bounds.minZ) / 2 + 0.5;
    const dirs: [string, [number, number]][] = [
      ["남", south],
      ["북", [-south[0], -south[1]]],
      ["동", [-south[1], south[0]]],
      ["서", [south[1], -south[0]]],
    ];
    return dirs.map(([label, d]) => ({
      label,
      // room(x, y) → display(x, z)
      pos: [cx + d[0] * rx, bounds.minY + 0.02, cz + d[1] * rz] as Point3,
    }));
  }, [bounds, south]);

  return (
    <>
      {marks.map((m) => (
        <Html key={m.label} position={m.pos} center distanceFactor={10} zIndexRange={[8, 0]}>
          <div className="rounded-full bg-white/85 px-1.5 py-0.5 text-[10px] font-bold text-[#5f6b7a] shadow-sm">
            {m.label}
          </div>
        </Html>
      ))}
    </>
  );
}

export function Outline({
  positions,
  color = "#c4cad2",
  opacity = 1,
}: {
  positions: Float32Array;
  color?: string;
  opacity?: number;
}) {
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return g;
  }, [positions]);
  return (
    <lineSegments geometry={geom}>
      <lineBasicMaterial color={color} transparent={opacity < 1} opacity={opacity} />
    </lineSegments>
  );
}

// ── 치수 라벨 (바닥 변마다 길이 m) ─────────────────────────────────────────
function DimensionLabels({ floor }: { floor: Point3[] }) {
  const segs = useMemo(() => {
    const out: { mid: Point3; len: number }[] = [];
    for (let i = 0; i < floor.length; i++) {
      const a = floor[i];
      const b = floor[(i + 1) % floor.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      out.push({ mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.05, (a[2] + b[2]) / 2], len });
    }
    return out;
  }, [floor]);
  return (
    <>
      {segs.map((s, i) => (
        <Html key={i} position={s.mid} center distanceFactor={10} zIndexRange={[10, 0]}>
          <div className="whitespace-nowrap rounded-md bg-[#191f28] px-1.5 py-0.5 text-[10px] font-bold text-white shadow-md">
            {s.len.toFixed(2)}m
          </div>
        </Html>
      ))}
    </>
  );
}

// ── GLB 가구 ───────────────────────────────────────────────────────────────
// 정점 좌표는 mm 지만 각 노드가 0.001 스케일 행렬을 들고 있어, 로드하면 이미 m 단위다.
// 원점은 모델마다 제각각(모서리/바닥 중앙)이라 바운딩 박스로 바닥 y=0 · xz 중심을 원점에 맞춘다.
// 부모(FurnitureMesh)가 가구를 중심 높이에 두므로 여기서 -h/2 만큼 더 내려 바닥에 붙인다.
function GlbFurniture({ url, height }: { url: string; height: number }) {
  const { scene } = useGLTF(url);
  const object = useMemo(() => {
    const root = scene.clone(true);
    root.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(root);
    const center = box.getCenter(new THREE.Vector3());
    root.position.set(-center.x, -box.min.y, -center.z);
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    const wrap = new THREE.Group();
    wrap.add(root);
    return wrap;
  }, [scene]);

  return <primitive object={object} position={[0, -height / 2, 0]} />;
}

for (const def of Object.values(FURNITURE)) {
  if (def.model) useGLTF.preload(def.model);
}

// ── 타입별 복합 가구 메시 ──────────────────────────────────────────────────
export function FurnitureShape({ type, color }: { type: FurnitureType; color: string }) {
  const [w, h, d] = FURNITURE[type].size;
  const model = FURNITURE[type].model;
  if (model) {
    return (
      <Suspense fallback={null}>
        <GlbFurniture url={model} height={h} />
      </Suspense>
    );
  }
  const mat = <meshStandardMaterial color={color} roughness={0.7} metalness={0.05} />;
  const dark = new THREE.Color(color).multiplyScalar(0.7).getStyle();

  switch (type) {
    case "bed":
      return (
        <group>
          {/* 매트리스 */}
          <mesh position={[0, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.6, d]} />
            {mat}
          </mesh>
          {/* 헤드보드 */}
          <mesh position={[-w / 2 + 0.06, h * 0.5, 0]} castShadow>
            <boxGeometry args={[0.12, h * 1.6, d]} />
            <meshStandardMaterial color={dark} roughness={0.8} />
          </mesh>
        </group>
      );
    case "desk":
      return (
        <group>
          {/* 상판 */}
          <mesh position={[0, h * 0.45, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.06, d]} />
            {mat}
          </mesh>
          {/* 다리 4개 */}
          {[
            [-w / 2 + 0.05, -d / 2 + 0.05],
            [w / 2 - 0.05, -d / 2 + 0.05],
            [-w / 2 + 0.05, d / 2 - 0.05],
            [w / 2 - 0.05, d / 2 - 0.05],
          ].map(([lx, lz], i) => (
            <mesh key={i} position={[lx, 0, lz]} castShadow>
              <boxGeometry args={[0.06, h * 0.9, 0.06]} />
              <meshStandardMaterial color={dark} roughness={0.6} />
            </mesh>
          ))}
        </group>
      );
    case "chair":
      return (
        <group>
          {/* 시트 */}
          <mesh position={[0, -h * 0.05, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.08, d]} />
            {mat}
          </mesh>
          {/* 등받이 */}
          <mesh position={[0, h * 0.35, -d / 2 + 0.05]} castShadow>
            <boxGeometry args={[w, h * 0.8, 0.06]} />
            {mat}
          </mesh>
          {/* 다리 */}
          {[
            [-w / 2 + 0.04, -d / 2 + 0.04],
            [w / 2 - 0.04, -d / 2 + 0.04],
            [-w / 2 + 0.04, d / 2 - 0.04],
            [w / 2 - 0.04, d / 2 - 0.04],
          ].map(([lx, lz], i) => (
            <mesh key={i} position={[lx, -h * 0.3, lz]} castShadow>
              <boxGeometry args={[0.05, h * 0.5, 0.05]} />
              <meshStandardMaterial color={dark} roughness={0.6} />
            </mesh>
          ))}
        </group>
      );
    case "rug":
      return (
        <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[Math.max(w, d) / 2, 48]} />
          <meshStandardMaterial color={color} roughness={1} side={THREE.DoubleSide} />
        </mesh>
      );
  }
}

function FurnitureMesh({
  item,
  floorY,
  offset,
  bounds,
  magnet,
  selected,
  onSelect,
  onDrag,
  onDragState,
}: {
  item: FurnitureItem;
  floorY: number;
  offset: Point3;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  magnet: boolean;
  selected: boolean;
  onSelect: () => void;
  onDrag: (x: number, z: number) => void;
  onDragState: (dragging: boolean) => void;
}) {
  const def = FURNITURE[item.type];
  const [w, h, d] = def.size;
  const { camera, gl } = useThree();
  const plane = useMemo(
    () => new THREE.Plane(new THREE.Vector3(0, 1, 0), -(floorY - offset[1])),
    [floorY, offset],
  );

  function clampX(x: number) {
    return Math.min(bounds.maxX, Math.max(bounds.minX, x));
  }
  function clampZ(z: number) {
    return Math.min(bounds.maxZ, Math.max(bounds.minZ, z));
  }

  function onDown(e: ThreeEvent<PointerEvent>) {
    e.stopPropagation();
    onSelect();
    // 고정된 가구는 선택만 되고 드래그는 시작하지 않는다.
    if (item.locked) return;
    onDragState(true);
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }
  function onMove(e: ThreeEvent<PointerEvent>) {
    if (e.buttons !== 1 || item.locked) return;
    e.stopPropagation();
    const rect = gl.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    if (ray.ray.intersectPlane(plane, hit)) {
      // 방 바닥 범위로 클램프
      let x = clampX(hit.x + offset[0]);
      let z = clampZ(hit.z + offset[2]);
      // 자석: 벽 근처면 회전 고려 유효 반폭만큼 벽면에 밀착
      if (magnet) {
        [x, z] = snapToWalls(x, z, w, d, item.rotationY, bounds);
      }
      onDrag(x, z);
    }
  }
  function onUp(e: ThreeEvent<PointerEvent>) {
    if (item.locked) return;
    onDragState(false);
    (e.target as Element).releasePointerCapture?.(e.pointerId);
  }

  // 매트리스/상판 중심을 바닥 위로 올리는 y (러그는 바닥 밀착)
  const yLift = item.type === "rug" ? 0.011 : h * 0.5;

  return (
    <group
      position={[item.position[0], floorY + yLift, item.position[1]]}
      rotation={[0, item.rotationY, 0]}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
    >
      <FurnitureShape type={item.type} color={item.color} />
      {selected && (
        <mesh>
          <boxGeometry args={[def.size[0] * 1.08, def.size[1] * 1.15 + 0.02, def.size[2] * 1.08]} />
          <meshBasicMaterial
            color={item.locked ? "#8b95a1" : "#3182f6"}
            wireframe
            transparent
            opacity={0.9}
          />
        </mesh>
      )}
      {/* 고정 표시: 바닥에 은은한 회색 링 */}
      {item.locked && (
        <mesh position={[0, 0.012 - yLift, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[Math.max(w, d) * 0.5, Math.max(w, d) * 0.5 + 0.06, 40]} />
          <meshBasicMaterial color="#8b95a1" transparent opacity={0.55} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

// ── 오프라인 안전 커스텀 Environment (네트워크 HDR 불필요) ──────────────────
function StudioEnvironment() {
  return (
    <Environment resolution={128}>
      <group>
        <Lightformer intensity={2} position={[0, 5, 0]} scale={[8, 8, 1]} rotation={[Math.PI / 2, 0, 0]} color="#ffffff" />
        <Lightformer intensity={1.2} position={[-4, 2, 2]} scale={[3, 6, 1]} color="#eaf1ff" />
        <Lightformer intensity={1.2} position={[4, 2, 2]} scale={[3, 6, 1]} color="#fff4e8" />
        <Lightformer intensity={0.8} position={[0, 2, -5]} scale={[8, 4, 1]} color="#ffffff" />
      </group>
    </Environment>
  );
}

// ── 카메라 프리셋 ─────────────────────────────────────────────────────────
// 프리셋은 두 단계로 산다.
//   1) move — 목표 지점으로 lerp 이동. 도착하면(또는 안전 프레임 수를 넘기면) 스스로 끝난다.
//      끝나지 않고 남으면 매 프레임 카메라를 덮어써서 회전·배율이 먹통이 된다.
//   2) holdDir — 도착 후에는 카메라를 건드리지 않고 "이 방향을 아직 보고 있나"만 지켜본다.
//      사용자가 마우스로 시점을 돌려 방향이 어긋나면 프리셋을 OFF 로 되돌린다.
type Preset = { pos: Point3; target: Point3 };

const HOLD_COS = Math.cos(THREE.MathUtils.degToRad(2.5)); // 이 각도 이상 벌어지면 OFF
const MAX_MOVE_FRAMES = 150; // lerp 가 수렴하지 못해도 반드시 놓아준다

function CameraRig({
  move,
  holdDir,
  onArrive,
  onBreak,
  controlsRef,
}: {
  move: Preset | null;
  holdDir: THREE.Vector3 | null;
  onArrive: () => void;
  onBreak: () => void;
  controlsRef: React.MutableRefObject<any>;
}) {
  const goal = useRef<Preset | null>(null);
  const frames = useRef(0);
  const tmpPos = useRef(new THREE.Vector3());
  const tmpTarget = useRef(new THREE.Vector3());
  const tmpDir = useRef(new THREE.Vector3());

  useEffect(() => {
    goal.current = move;
    frames.current = 0;
  }, [move]);

  useFrame(({ camera }) => {
    const c = controlsRef.current;
    if (!c) return;

    const g = goal.current;
    if (g) {
      frames.current += 1;
      tmpPos.current.set(...g.pos);
      tmpTarget.current.set(...g.target);
      camera.position.lerp(tmpPos.current, 0.14);
      c.target.lerp(tmpTarget.current, 0.14);
      c.update();
      if (camera.position.distanceTo(tmpPos.current) < 0.02 || frames.current > MAX_MOVE_FRAMES) {
        goal.current = null;
        onArrive();
      }
      return;
    }

    // 이동이 끝난 뒤: 카메라는 사용자 것. 방향만 지켜본다.
    if (holdDir) {
      tmpDir.current.subVectors(camera.position, c.target).normalize();
      if (tmpDir.current.dot(holdDir) < HOLD_COS) onBreak();
    }
  });
  return null;
}

// ── 배율(줌) ────────────────────────────────────────────────────────────────
// 카메라가 유일한 진실. 매 프레임 실제 거리를 슬라이더로 되돌려 보고(표시 갱신),
// 슬라이더 조작은 "이 거리로 가라"는 1회성 요청(requestRef)으로만 전달한다.
// 예전처럼 슬라이더 상태를 effect 로 카메라에 되쓰면, 휠 줌이나 프리셋 lerp 가
// 직전 렌더의 값으로 되감겨 배율이 튀거나 되돌아간다.
function ZoomController({
  requestRef,
  onDistanceChange,
  controlsRef,
}: {
  requestRef: React.MutableRefObject<number | null>;
  onDistanceChange: (d: number) => void;
  controlsRef: React.MutableRefObject<any>;
}) {
  const { camera } = useThree();
  const reported = useRef(-1);

  useFrame(() => {
    const c = controlsRef.current;
    if (!c) return;

    const req = requestRef.current;
    if (req != null) {
      requestRef.current = null;
      const dir = camera.position.clone().sub(c.target);
      if (dir.lengthSq() < 1e-9) dir.set(0, 0, 1);
      dir.setLength(req);
      camera.position.copy(c.target).add(dir);
      c.update();
    }

    const d = camera.position.distanceTo(c.target);
    if (Math.abs(d - reported.current) > 0.02) {
      reported.current = d;
      onDistanceChange(d);
    }
  });

  return null;
}

export type AngleKey = "아이소" | "탑뷰";

/**
 * 카메라 각도 프리셋 방향(단위벡터, 표시 좌표).
 *
 * 아이소는 **창이 난 벽이 뒤쪽에 오도록** 잡는다 — 창을 등지고 보면 벽이 시야를 가리고
 * 볕 자국도 카메라 쪽으로 뻗어 나와 잘 안 보인다. 창 법선의 반대편에서 비스듬히 내려다본다.
 */
function angleDirections(windowNormalVec: THREE.Vector3 | null): Record<AngleKey, THREE.Vector3> {
  const n = windowNormalVec ?? new THREE.Vector3(0, 0, 1);
  const tangent = new THREE.Vector3(-n.z, 0, n.x); // 벽을 따라가는 수평 방향
  const iso = new THREE.Vector3()
    .addScaledVector(n, -1)
    .addScaledVector(tangent, 0.62)
    .setY(0.85)
    .normalize();
  return { 아이소: iso, 탑뷰: new THREE.Vector3(0, 1, 0.0002).normalize() };
}

// 방 마감 색 — 고정값. 색 고르기 UI 는 두지 않는다 (실측 구조와 햇빛에 집중).
const WALL_COLOR = "#dbe4ff";
const FLOOR_COLOR = "#f1f3f5";

export function Room3D({
  vertices,
  edges,
  showFurniture = true,
  windows = [],
  south = [0, 1],
  items,
  onItemsChange,
}: {
  vertices: VertexDTO[];
  edges: EdgeDTO[];
  showFurniture?: boolean; // false 면 구조만 보여준다 (가구 배치 단계 전)
  windows?: RoomWindow[]; // 벽에 난 창 — 햇빛이 들어오는 구멍
  south?: [number, number]; // 방 좌표에서 남쪽 (방위/햇빛 기준)
  // 배치된 가구는 페이지가 소유한다 — Room3D 가 언마운트돼도(투사 모드로 전환 등)
  // 배치가 남아야 하고, 투사 씬도 같은 목록을 그린다.
  items: FurnitureItem[];
  onItemsChange: (updater: (prev: FurnitureItem[]) => FurnitureItem[]) => void;
}) {
  const [showDims, setShowDims] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [preset, setPreset] = useState<Preset | null>(null);
  // 현재 켜져 있는 각도 프리셋. 카메라 초깃값이 아이소라 처음부터 ON 이다.
  const [activeAngle, setActiveAngle] = useState<AngleKey | null>("아이소");
  // 카메라 컨트롤
  const [lockZoom, setLockZoom] = useState(false); // 배율 고정
  const [lockView, setLockView] = useState(false); // 시점 고정(회전/팬)
  const [magnet, setMagnet] = useState(true); // 벽 자석 스냅
  // 햇빛 시뮬레이션
  const [sunOn, setSunOn] = useState(true);
  const [seasonKey, setSeasonKey] = useState(SEASONS[1].key); // 하지
  const [hour, setHour] = useState(11);
  const [fullscreen, setFullscreen] = useState(false); // 3D 전체 화면
  const [dayLoop, setDayLoop] = useState(false); // 하루 자동 재생
  const geom = useRoomGeom(vertices, edges);
  // 방 radius 기준 줌 거리(초기값 = 카메라 초깃값 [5,5,5] 거리 근처).
  const [zoomDist, setZoomDist] = useState(() => Math.hypot(5, 5, 5));
  const selected = items.find((it) => it.id === selectedId) ?? null;

  // 각도 프리셋 방향 — 창이 난 벽이 아이소 뷰의 뒤쪽에 오도록 창 법선에서 파생한다.
  const angleDirs = useMemo(
    () => angleDirections(windows[0] ? windowNormal(windows[0]) : null),
    [windows],
  );
  // 방 전체가 여유 있게 들어오는 거리 (프리셋·초기 카메라 공용 — 아이소를 누르면 처음 화면으로 돌아온다).
  const camDistance = geom.radius * 2.6;
  const initialCamera = useMemo<[number, number, number]>(() => {
    const v = angleDirs.아이소.clone().multiplyScalar(camDistance);
    return [v.x, v.y, v.z];
    // 최초 1회만 — 이후 카메라는 사용자 것이다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const season = SEASONS.find((s2) => s2.key === seasonKey) ?? SEASONS[1];
  const sun = useMemo(
    () => solarPosition(season.dayOfYear, hour),
    [season.dayOfYear, hour],
  );
  const sunDir = useMemo(() => sunDirection(sun, south), [sun, south]);
  const light = useMemo(() => sunLighting(sun.altitudeDeg), [sun.altitudeDeg]);
  const sunActive = sunOn && windows.length > 0 && light.sunIntensity > 0;
  // 해가 창이 난 벽의 바깥쪽에 있어야 직사광이 방으로 들어온다.
  const litBySun = useMemo(
    () => sunActive && sunFacesWindow(sunDir, windows),
    [sunActive, windows, sunDir],
  );

  const controlsRef = useRef<any>(null);
  // 슬라이더 → 카메라로 보내는 1회성 거리 요청.
  const zoomRequest = useRef<number | null>(null);

  // 슬라이더가 다루기 좋도록 0.1 m 격자에 맞춘다 (방 반지름에서 파생된 무리수 그대로 쓰면
  // step 이 어긋나 값 설정이 거부된다).
  const zoomMin = Math.max(0.8, Math.round(geom.radius * 5) / 10);
  const zoomMax = Math.round(geom.radius * 40) / 10;

  function requestZoom(next: number) {
    const clamped = Math.min(zoomMax, Math.max(zoomMin, next));
    setZoomDist(clamped);
    zoomRequest.current = clamped;
    // 이동 중이었다면 중단한다. 각도(activeAngle)는 그대로 — 배율은 방향을 바꾸지 않는다.
    setPreset(null);
  }

  function addFurniture(type: FurnitureType) {
    const id = crypto.randomUUID();
    onItemsChange((prev) => [
      ...prev,
      { id, type, position: [0, 0], rotationY: 0, color: FURNITURE[type].defaultColor, locked: false },
    ]);
    setSelectedId(id);
  }
  function updateItem(id: string, patch: Partial<FurnitureItem>) {
    onItemsChange((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }
  function removeSelected() {
    if (!selectedId) return;
    onItemsChange((prev) => prev.filter((it) => it.id !== selectedId));
    setSelectedId(null);
  }

  /** 각도 버튼 — 켜면 그 방향으로 이동해 고정, 다시 누르면 풀어 준다. */
  function toggleAngle(key: AngleKey) {
    if (activeAngle === key) {
      setActiveAngle(null);
      setPreset(null);
      return;
    }
    const v = angleDirs[key].clone().multiplyScalar(camDistance);
    setActiveAngle(key);
    setPreset({ pos: [v.x, v.y, v.z], target: [0, 0, 0] });
  }

  // 하루 자동 재생 — 05:00~20:00 을 약 20초에 훑는다.
  useEffect(() => {
    if (!dayLoop) return;
    const id = window.setInterval(() => {
      setHour((h) => (h >= 20 ? 5 : Math.round((h + 0.05) * 100) / 100));
    }, 60);
    return () => window.clearInterval(id);
  }, [dayLoop]);

  // ESC 로 전체 화면 종료
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  if (vertices.length === 0) {
    return (
      <div className="toss-card text-sm text-weak">
        3D 데이터가 없습니다. 재구성을 실행하세요.
      </div>
    );
  }

  const { linePositions, center, surfaces, floorBounds } = geom;

  return (
    <div
      className={
        // 전체 화면 시 rise(=transform) 제거: transform 은 fixed 자식의 containing block 을
        // 만들어 inset-0 오버레이가 뷰포트가 아닌 이 래퍼 기준이 되어버린다.
        fullscreen ? "block" : "rise grid gap-4 lg:grid-cols-[1fr_280px]"
      }
    >
      {/* 캔버스 컨테이너 — 모드에 따라 클래스만 교체(같은 Canvas 인스턴스 유지, 카메라 보존) */}
      <div
        className={
          fullscreen
            ? "fixed inset-0 z-50 overflow-hidden bg-[#f2f4f6]"
            : "relative h-[70vh] w-full overflow-hidden rounded-3xl bg-[#f2f4f6] shadow-[0_1px_3px_rgba(0,0,0,0.04),0_12px_32px_-16px_rgba(0,0,0,0.12)]"
        }
      >
        {/* 전체 화면 진입/복귀 오버레이 버튼 */}
        {fullscreen ? (
          <button
            onClick={() => setFullscreen(false)}
            className="absolute left-4 top-4 z-10 rounded-xl bg-[#191f28]/85 px-3.5 py-2 text-xs font-semibold text-white shadow-md backdrop-blur transition hover:bg-[#191f28] active:scale-[0.97]"
          >
            ← 돌아가기
          </button>
        ) : (
          <button
            onClick={() => setFullscreen(true)}
            className="absolute right-3 top-3 z-10 rounded-xl bg-[#191f28]/85 px-3 py-1.5 text-xs font-semibold text-white shadow-md backdrop-blur transition hover:bg-[#191f28] active:scale-[0.97]"
          >
            전체 화면
          </button>
        )}
        <Canvas shadows camera={{ position: initialCamera, fov: 50 }} dpr={[1, 2]}>
          <color attach="background" args={[sunOn ? light.background : "#f2f4f6"]} />
          <SoftShadows size={24} samples={12} />
          <ambientLight intensity={sunOn ? light.ambientIntensity : 0.4} />
          {sunOn ? (
            <>
              {/* 햇빛 모드에서는 스튜디오 IBL 을 끄고 하늘빛(약한 확산광)만 남긴다 —
                  환경광이 세면 창으로 들어온 볕 자국이 묻힌다. */}
              <hemisphereLight args={["#e6f0ff", "#a79d8d", 1.35]} />
              <SunLight
                direction={sunDir}
                color={light.sunColor}
                intensity={light.sunIntensity}
                radius={geom.radius}
              />
            </>
          ) : (
            <directionalLight
              position={[6, 10, 6]}
              intensity={1.1}
              castShadow
              shadow-mapSize={[2048, 2048]}
              shadow-camera-left={-12}
              shadow-camera-right={12}
              shadow-camera-top={12}
              shadow-camera-bottom={-12}
            />
          )}
          {!sunOn && <StudioEnvironment />}

          <group position={[-center.x, -center.y, -center.z]}>
            {surfaces.ok && surfaces.floor ? (
              <>
                <FloorMesh floor={surfaces.floor} color={FLOOR_COLOR} />
                {surfaces.walls.map((q, i) => (
                  <WallMesh
                    key={i}
                    quad={q}
                    color={WALL_COLOR}
                    ghostOpacity={WALL_GHOST_OPACITY}
                  />
                ))}
                {showDims && <DimensionLabels floor={surfaces.floor} />}
              </>
            ) : null}
            <Outline positions={linePositions} />
            {windows.map((w) => (
              <WindowPane key={w.id} win={w} lit={litBySun ? 1 : 0} />
            ))}
            {sunOn && windows.length > 0 && (
              <ShadowShell bounds={geom.bounds} windows={windows} />
            )}
            {sunOn && <CompassLabels bounds={geom.bounds} south={south} />}
            {items.map((it) => (
              <FurnitureMesh
                key={it.id}
                item={it}
                floorY={geom.minY}
                offset={[center.x, center.y, center.z]}
                bounds={floorBounds}
                selected={it.id === selectedId}
                magnet={magnet}
                onSelect={() => setSelectedId(it.id)}
                onDrag={(x, z) => updateItem(it.id, { position: [x, z] })}
                onDragState={setDragging}
              />
            ))}
          </group>

          <ContactShadows
            position={[0, -center.y + geom.minY + 0.001, 0]}
            opacity={0.35}
            scale={geom.radius * 4}
            blur={2.5}
            far={geom.radius * 2}
            color="#191f28"
          />
          <OrbitControls
            ref={controlsRef}
            makeDefault
            target={[0, 0, 0]}
            enabled={!dragging}
            enableZoom={!lockZoom}
            enableRotate={!lockView}
            enablePan={!lockView}
            minDistance={zoomMin}
            maxDistance={zoomMax}
          />
          <ZoomController
            requestRef={zoomRequest}
            onDistanceChange={setZoomDist}
            controlsRef={controlsRef}
          />
          <CameraRig
            move={preset}
            holdDir={activeAngle ? angleDirs[activeAngle] : null}
            onArrive={() => setPreset(null)}
            onBreak={() => setActiveAngle(null)}
            controlsRef={controlsRef}
          />
        </Canvas>
      </div>

      {/* 토스식 컨트롤 패널 — 전체 화면 중에는 숨김 */}
      <div className={["toss-card space-y-5", fullscreen ? "hidden" : ""].join(" ")}>
        <div>
          <h3 className="mb-1 text-sm font-bold text-strong">카메라 각도</h3>
          <p className="mb-2.5 text-[11px] text-weak">마우스로 돌리면 프리셋이 풀립니다.</p>
          <div className="inline-flex gap-1 rounded-2xl bg-tint p-1">
            {(["아이소", "탑뷰"] as AngleKey[]).map((key) => (
              <button
                key={key}
                onClick={() => toggleAngle(key)}
                disabled={lockView}
                className={[
                  "toss-segment disabled:pointer-events-none disabled:opacity-40",
                  activeAngle === key
                    ? "bg-white text-strong shadow-sm"
                    : "text-weak hover:text-body",
                ].join(" ")}
              >
                {key}
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-line pt-4">
          <h3 className="mb-2.5 text-sm font-bold text-strong">카메라</h3>
          <div className="space-y-3">
            <Toggle label="치수 표시" checked={showDims} onChange={setShowDims} />
            <Toggle label="배율 고정" checked={lockZoom} onChange={setLockZoom} />
            <Toggle label="시점 고정" checked={lockView} onChange={setLockView} />
            <label
              className={[
                "flex items-center gap-3 text-sm text-body",
                lockZoom ? "opacity-40" : "",
              ].join(" ")}
            >
              <span className="shrink-0">배율</span>
              <input
                type="range"
                min={zoomMin}
                max={zoomMax}
                step={0.1}
                value={Math.min(zoomMax, Math.max(zoomMin, zoomDist))}
                disabled={lockZoom}
                onChange={(e) => requestZoom(Number(e.target.value))}
                className="w-full disabled:pointer-events-none"
              />
            </label>
          </div>
        </div>

        {!surfaces.ok && (
          <p className="border-t border-line pt-4 text-xs text-weak">
            면 추정이 어려워 윤곽선으로 표시합니다.
          </p>
        )}

        <div className="border-t border-line pt-4">
          <h3 className="mb-2.5 text-sm font-bold text-strong">햇빛 · 방위</h3>
          <div className="space-y-3">
            <Toggle label="시간별 햇빛" checked={sunOn} onChange={setSunOn} />
            {sunOn && (
              <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {SEASONS.map((s2) => (
                  <button
                    key={s2.key}
                    onClick={() => setSeasonKey(s2.key)}
                    className={[
                      "rounded-xl px-2 py-2 text-xs font-semibold transition active:scale-[0.97]",
                      seasonKey === s2.key
                        ? "bg-accent text-white"
                        : "bg-tint text-body hover:bg-tint-strong",
                    ].join(" ")}
                  >
                    {s2.label}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-3 text-sm text-body">
                <span className="w-10 shrink-0 font-mono text-[13px] font-bold text-strong">
                  {formatHour(hour)}
                </span>
                <input
                  type="range"
                  min={4}
                  max={21}
                  step={0.25}
                  value={hour}
                  onChange={(e) => setHour(Number(e.target.value))}
                  className="w-full"
                />
              </label>
              <p className="text-xs leading-relaxed text-weak">
                태양 고도 {sun.altitudeDeg.toFixed(0)}° ·{" "}
                {compassLabel(sun.azimuthDeg)}쪽 ({sun.azimuthDeg.toFixed(0)}°)
                <br />
                {light.sunIntensity <= 0
                  ? "해가 져 직사광이 없습니다."
                  : litBySun
                    ? "창으로 직사광이 들어옵니다."
                    : "해가 창 반대편에 있어 직사광이 들어오지 않습니다."}
              </p>
              <details>
                <summary className="cursor-pointer text-[11px] text-weak hover:text-body">
                  계산 기준
                </summary>
                <p className="mt-1.5 text-[11px] leading-relaxed text-weak">
                  서울(37.6°N) 기준. 실제 촬영 방위는 사진에 남지 않아 창이 난 벽을 남향으로
                  두었습니다. 창 폭은 볕이 잘 보이도록 넓혔습니다(사진 실측 1.0m → 2.2m).
                </p>
              </details>
              </div>
            )}
          </div>
        </div>

        {showFurniture && (
          <div className="border-t border-line pt-4">
            <h3 className="mb-2.5 text-sm font-bold text-strong">가구 배치</h3>
            <div className="space-y-3">
              <Toggle label="자석 (벽 밀착 스냅)" checked={magnet} onChange={setMagnet} />
              <FurniturePalette
                onAdd={addFurniture}
                selected={selected}
                onUpdate={(patch) => selectedId && updateItem(selectedId, patch)}
                onRemove={removeSelected}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
