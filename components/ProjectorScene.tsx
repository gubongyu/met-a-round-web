"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import {
  FloorMesh,
  FurnitureShape,
  Outline,
  ShadowShell,
  SunLight,
  WallMesh,
  WindowPane,
  useRoomGeom,
  windowNormal,
} from "@/components/Room3D";
import {
  cornerBaseYaw,
  isFacingCamera,
  cubeWirePositions,
  fitZoomForPoints,
  projectorCameraPosition,
  viewWallIndex,
  wallPlane,
  type ProjectorParams,
  type WallPlane,
} from "@/lib/projector";
import { createWarpPass, worldQuadToNdc } from "@/lib/projectorWarpPass";
import { drawScanOverlay } from "@/lib/scanOverlayCanvas";
import { FURNITURE, type FurnitureItem, type Point3, type Quad } from "@/lib/room3d";
import {
  ROOM_EDGES,
  ROOM_SOUTH,
  ROOM_VERTICES,
  ROOM_WINDOWS,
  SCAN_VIEWS,
  type ScanView,
} from "@/lib/roomScan";
import { useWarpPoints } from "@/lib/useProjectorWarp";
import type { WarpQuad } from "@/lib/projectorWarp";
import {
  formatHour,
  SEASONS,
  solarPosition,
  sunDirection,
  sunFacesWindow,
  sunLighting,
} from "@/lib/sun";

/**
 * components/ProjectorScene.tsx — 투사 전용 3D 씬
 *
 * 실물은 직교하는 세 면(벽 2면 + 바닥)으로 짠 L자 가벽이고, 프로젝터는 한 대다.
 * 면마다의 워핑·보정은 아래 `WarpPass` 가 맡으므로 우리가 지켜야 할 것은 하나뿐이다 —
 * **세 면이 화면에서 항상 같은 영역을 차지할 것.** 그래서 단계와 무관하게 이 컴포넌트
 * 하나가 투사 박스를 채우고, 카메라는 흔들리지 않는 고정 직교 아이소 한 대뿐이다.
 * (Room3D 의 궤도 카메라·햇빛 시뮬레이션·치수 라벨은 여기 들어오지 않는다.)
 *
 * 단계 연출
 *   0 사진        — 방 박스 네 벽면에 그 벽을 찍은 사진이 붙은 채로 방이 돈다
 *   1 코너·엣지    — 0 과 똑같은 배치·회전에, 사진 텍스처만 오버레이를 구운 것으로 바뀐다
 *   2 3D 구조     — 바닥 + 먼 벽 2면 (가까운 벽은 아예 그리지 않는다)
 *   3 가구 배치    — 2 와 같은 뷰에 배치된 가구를 얹는다
 *
 * 3·4단계에는 일반 화면(Room3D)과 같은 시간별 햇빛이 든다 — 계절·시각을 바꾸면 창으로
 * 들어온 볕 자국이 바닥·벽 위를 옮겨 다닌다. 다만 **배경은 항상 검정**이다. 하늘색으로
 * 칠하면 가벽 밖으로 빛이 새기 때문이다.
 */

/** 원본 사진 크기(px). */
const PHOTO_W = 4000;
const PHOTO_H = 2252;
/** 구워 두는 텍스처 크기 — 원본 4000px 을 그대로 올리면 VRAM 만 먹는다. */
const BAKE_W = 2000;
const BAKE_H = Math.round((BAKE_W * PHOTO_H) / PHOTO_W); // 1126
/** 한 바퀴 도는 데 걸리는 시간(초). */
const SPIN_PERIOD = 24;
/** 방 마감 색 — Room3D 와 같은 값이라 일반 화면과 투사 화면의 방이 같아 보인다. */
const WALL_COLOR = "#dbe4ff";
const FLOOR_COLOR = "#f1f3f5";

export type ProjectorStage = 0 | 1 | 2 | 3;

// ── 고정 직교 아이소 카메라 ────────────────────────────────────────────────
/**
 * 매 프레임 카메라를 다시 쓴다. 궤도 조작이 없어도 리그나 관성이 끼어들 여지를 없애,
 * 한 번 맞춘 매핑이 절대 틀어지지 않게 한다. 직교라 거리는 near/far 용이고 화면 배율은
 * `zoom` 이 정한다 — 방이 출력 박스 안전 영역에 들어오는 자동 배율에 `proj.zoom` 을 곱한다.
 */
function ProjectorIsoCamera({
  baseYawDeg,
  params,
  cube,
}: {
  baseYawDeg: number;
  params: ProjectorParams;
  cube: RefCube;
}) {
  const { camera, size } = useThree();
  useFrame(() => {
    // 카메라는 방 중심이 아니라 **정육면체 중심**을 본다 — 정육면체가 출력 박스 한가운데
    // 오고, 그래야 먼 수직 모서리가 가이드 중앙선에 선다. fitZoomForPoints 도 카메라가
    // 점 뭉치의 중심을 본다고 전제한다.
    const cy = cube.floorY + cube.half;
    const pos = projectorCameraPosition(baseYawDeg, params);
    camera.position.set(pos[0], pos[1] + cy, pos[2]);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, cy, 0);
    // 방이 아니라 **기준 정육면체**를 안전영역에 맞춘다 — 그 먼 세 면이 실물 세 면이다.
    const want =
      fitZoomForPoints(
        cube.corners,
        { yawDeg: baseYawDeg + params.yawDeg, elevDeg: params.elevDeg },
        size.width / size.height,
        size.height,
      ) * params.zoom;
    if (camera.zoom !== want) {
      camera.zoom = want;
      camera.updateProjectionMatrix();
    }
  });
  return null;
}

/**
 * 워핑 패스 — R3F 의 자동 렌더를 대신한다.
 *
 * `useFrame` 에 priority ≥ 1 을 주면 R3F 가 스스로 렌더하지 않고 이 콜백에 맡긴다.
 * 그래서 씬을 렌더타깃에 그리고 면별로 워핑해 화면에 낼 수 있다. 보정값이 없거나
 * 먼 벽이 2면이 아니면 평소대로 그대로 그린다.
 *
 * 받는 `farWalls` 는 방의 벽이 아니라 **기준 정육면체**의 먼 두 면이다(`makeRefCube`).
 * 방 벽을 그대로 쓰면 가로:세로 1.61 인 벽이 정사각형 면에 눌려 세로로 1.6배 늘어난다.
 *
 * 그래서 소스 쿼드는 단계와 무관하게 **고정**이다 — 1·2단계에서 방 박스가 돌아도 정육면체는
 * 가만히 있다. 이게 맞는 동작이다. 매핑 소프트웨어를 쓰던 시절에도 면 세 장은 한 번 잡으면
 * 고정이었고, 도는 것은 그 매핑 안의 콘텐츠였다.
 */
function WarpPass({ farWalls, offset }: { farWalls: Quad[]; offset: [number, number, number] }) {
  const { gl, scene, camera, size } = useThree();
  const points = useWarpPoints();
  const pass = useMemo(() => createWarpPass(gl), [gl]);
  useEffect(() => () => pass.dispose(), [pass]);
  useEffect(() => {
    const dpr = gl.getPixelRatio();
    pass.setSize(size.width * dpr, size.height * dpr);
  }, [pass, gl, size.width, size.height]);

  useFrame(() => {
    const src = points ? roomSourceQuads(farWalls, offset, camera) : null;
    if (points && src) pass.render(scene, camera, src, points);
    else gl.render(scene, camera);
  }, 1);

  return null;
}

// ── 사진 텍스처 (원본 / 오버레이를 구운 것) ────────────────────────────────
type PhotoTextures = { base: THREE.Texture; overlay: THREE.Texture };

function bake(img: HTMLImageElement, view: ScanView | null): THREE.CanvasTexture | null {
  const canvas = document.createElement("canvas");
  canvas.width = BAKE_W;
  canvas.height = BAKE_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, BAKE_W, BAKE_H);
  if (view) drawScanOverlay(ctx, view, BAKE_W, BAKE_H);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 텍스처를 벽 비율에 맞춰 **cover 크롭** — 사진이 벽보다 넓으면 좌우를, 좁으면 위아래를
 * 잘라 낸다. 벽면을 가득 채우되 사진이 늘어나지 않는다.
 */
function coverCrop(tex: THREE.Texture, wallAspect: number) {
  const photoAspect = PHOTO_W / PHOTO_H;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (wallAspect <= photoAspect) {
    const r = wallAspect / photoAspect;
    tex.repeat.set(r, 1);
    tex.offset.set((1 - r) / 2, 0);
  } else {
    const r = photoAspect / wallAspect;
    tex.repeat.set(1, r);
    tex.offset.set(0, (1 - r) / 2);
  }
  tex.needsUpdate = true;
}

/** 뷰별로 붙을 벽 — 사진에 그 벽이 통째로 찍혀 있어야 한다. */
function viewWalls(): (WallPlane | null)[] {
  return SCAN_VIEWS.map((v) => {
    const k = viewWallIndex(v);
    return k === null ? null : wallPlane(k, ROOM_VERTICES);
  });
}

/**
 * 네 장의 사진을 한 번만 읽어 "원본"과 "오버레이를 구운 것" 두 벌을 만든다.
 * stage 0↔1 은 material.map 만 갈아 끼우므로 두 텍스처의 크기가 같아야 하고(같은 캔버스
 * 규격으로 굽는다), 단계를 오갈 때 다시 읽지 않는다.
 */
function usePhotoTextures(): PhotoTextures[] | null {
  const [texs, setTexs] = useState<PhotoTextures[] | null>(null);
  useEffect(() => {
    let alive = true;
    let made: PhotoTextures[] = [];
    Promise.all(
      SCAN_VIEWS.map(
        (v) =>
          new Promise<HTMLImageElement | null>((resolve) => {
            const img = new Image(); // same-origin — crossOrigin 불필요
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = v.image;
          }),
      ),
    ).then((imgs) => {
      if (!alive) return;
      const out: PhotoTextures[] = [];
      const walls = viewWalls();
      imgs.forEach((img, i) => {
        if (!img) return;
        const base = bake(img, null);
        const overlay = bake(img, SCAN_VIEWS[i]);
        if (!base || !overlay) return;
        // 텍스처 객체는 공유되므로 repeat/offset 은 여기서 뷰별로 한 번만 정한다.
        const wall = walls[i];
        if (wall) {
          const aspect = wall.width / wall.height;
          coverCrop(base, aspect);
          coverCrop(overlay, aspect);
        }
        out.push({ base, overlay });
      });
      made = out;
      setTexs(out.length === SCAN_VIEWS.length ? out : null);
    });
    return () => {
      alive = false;
      made.forEach((t) => {
        t.base.dispose();
        t.overlay.dispose();
      });
    };
  }, []);
  return texs;
}

// ── stage 0·1 — 방 박스 벽면에 붙인 사진들 ────────────────────────────────
/**
 * 사진 한 장 = 벽 한 면. `FrontSide` 라 앞면(=방 안쪽)만 그려지고, 박스 밖에서 보는
 * 아이소 카메라에는 먼 벽 두 면만 남는다 — 가까운 두 벽은 백페이스 컬링으로 사라져
 * 안을 들여다보는 그림이 된다. `DoubleSide` 로 바꾸면 앞 벽이 시야를 막는다.
 */
function WallPhoto({ wall, map }: { wall: WallPlane; map: THREE.Texture }) {
  return (
    <mesh position={wall.center} rotation={[0, wall.yaw, 0]}>
      <planeGeometry args={[wall.width, wall.height]} />
      <meshBasicMaterial map={map} toneMapped={false} side={THREE.FrontSide} />
    </mesh>
  );
}

function PhotoRig({
  stage,
  texs,
  linePositions,
}: {
  stage: ProjectorStage;
  texs: PhotoTextures[];
  linePositions: Float32Array;
}) {
  const walls = useMemo(() => viewWalls(), []);
  return (
    <>
      {/* 방 박스 와이어 — 벽 모서리가 읽히게. 바닥은 그리지 않는다. */}
      <Outline positions={linePositions} color="#00c6ff" />
      {SCAN_VIEWS.map((v, i) =>
        walls[i] ? (
          <WallPhoto
            key={v.image}
            wall={walls[i]!}
            map={stage === 1 ? texs[i].overlay : texs[i].base}
          />
        ) : null,
      )}
    </>
  );
}

/** 방 중심을 축으로 도는 그룹. `spinning=false` 면 그 자리에 멈춘다(각도는 유지). */
function SpinGroup({ spinning, children }: { spinning: boolean; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (!spinning || !ref.current) return;
    ref.current.rotation.y += dt * ((Math.PI * 2) / SPIN_PERIOD);
  });
  return <group ref={ref}>{children}</group>;
}

// ── stage 2·3 — 방 구조를 아이소로 ────────────────────────────────────────
/** 벽 쿼드의 바깥 법선과 중심 (표시 좌표, 방 중심이 원점이 되도록 옮긴 뒤). */
function wallPose(quad: Quad, center: THREE.Vector3) {
  const [a, b, c, d] = quad;
  const va = new THREE.Vector3(...a);
  const n = new THREE.Vector3()
    .subVectors(new THREE.Vector3(...b), va)
    .cross(new THREE.Vector3().subVectors(new THREE.Vector3(...c), va))
    .normalize();
  const ctr = new THREE.Vector3(
    (a[0] + b[0] + c[0] + d[0]) / 4 - center.x,
    (a[1] + b[1] + c[1] + d[1]) / 4 - center.y,
    (a[2] + b[2] + c[2] + d[2]) / 4 - center.z,
  );
  // 방 중심(원점)에서 바깥으로 향하도록 법선 부호를 맞춘다.
  if (n.dot(new THREE.Vector3(ctr.x, 0, ctr.z)) < 0) n.negate();
  return { normal: n, center: ctr };
}

/**
 * 기준 정육면체 — 실물 L자 가벽의 세 면(각 2×2 m 정사각형)에 대응하는 측정용 상자.
 *
 * 방(4.24 × 3.86 × 2.64 m)의 먼 벽을 정사각형 면에 곧장 꽉 채우면 가로:세로 1.61 인 벽이
 * 1.0 으로 눌려 **세로로 1.6배 늘어난다**. 그래서 방을 감싸는 정육면체를 한 겹 두고 그
 * 먼 세 면을 실물 세 면에 대응시킨다 — 방은 제 비율 그대로 그 안에 들어간다. 파이프라인
 * 투사가 쓰는 방식과 같다.
 *
 * 한 변은 방의 가장 긴 변이고, 바닥면은 방 바닥에 맞춘다(평면도가 실물 바닥에 깔리도록).
 * 방이 낮으면 벽 위쪽에 검정이 남는다 — 비율을 지키는 대가다.
 */
type RefCube = { half: number; floorY: number; corners: Array<[number, number, number]> };

function makeRefCube(bounds: {
  minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number;
}, center: THREE.Vector3): RefCube {
  const side = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, bounds.maxZ - bounds.minZ);
  const half = side / 2;
  // 씬은 방 중심을 원점으로 옮겨 그린다(roomOffset) — 정육면체도 같은 좌표계에 둔다.
  const floorY = bounds.minY - center.y;
  const corners: Array<[number, number, number]> = [];
  for (const x of [-half, half])
    for (const y of [floorY, floorY + side])
      for (const z of [-half, half]) corners.push([x, y, z]);
  return { half, floorY, corners };
}

/**
 * 정렬용 정육면체 와이어 — 가이드를 켜면 나오는 육각형이다.
 *
 * 먼 세 모서리가 곧 실물 L자의 세 모서리이고, 화면에서는 육각형의 세 중심선으로 찍힌다.
 * 보정할 때 방의 코너가 거기 얹혔는지 눈으로 확인하는 기준선이다(파이프라인 투사와 같다).
 */
function RefCubeWire({ cube, cameraPos }: { cube: RefCube; cameraPos: [number, number, number] }) {
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const cy = cube.floorY + cube.half;
    g.setAttribute(
      "position",
      new THREE.BufferAttribute(
        // 시점 쪽 꼭짓점에 붙은 3모서리는 뺀다 — 육각형 안쪽을 가로질러 콘텐츠 위에 겹친다.
        cubeWirePositions(cube.corners, [cameraPos[0], cameraPos[1] + cy, cameraPos[2]]),
        3,
      ),
    );
    return g;
  }, [cube, cameraPos]);
  useEffect(() => () => geom.dispose(), [geom]);
  return (
    <lineSegments geometry={geom}>
      <lineBasicMaterial color="#ffffff" transparent opacity={0.2} />
    </lineSegments>
  );
}

/** 정육면체의 먼 벽 두 면 — 카메라가 선 사분면의 반대쪽 두 면이다. */
function cubeFarWalls(cube: RefCube, cameraPos: [number, number, number]): Quad[] {
  const { half, floorY } = cube;
  const top = floorY + half * 2;
  const fx = cameraPos[0] >= 0 ? -half : half; // 카메라 반대쪽
  const fz = cameraPos[2] >= 0 ? -half : half;
  return [
    // x = fx 면
    [
      [fx, floorY, fz],
      [fx, top, fz],
      [fx, top, -fz],
      [fx, floorY, -fz],
    ],
    // z = fz 면
    [
      [fx, floorY, fz],
      [fx, top, fz],
      [-fx, top, fz],
      [-fx, floorY, fz],
    ],
  ];
}

/** 두 점이 같은 자리인가 — 벽 쿼드가 공유하는 모서리를 찾는 데 쓴다. */
function samePoint(a: Point3, b: Point3): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6;
}

/**
 * 먼 벽 2면으로 실물 세 면의 소스 쿼드 3장을 만든다. 순서·점 순서는 `warpQuads` 와 같다.
 *
 * 두 벽이 공유하는 수직 모서리가 실물 L자의 안쪽 모서리(cornerInner ~ cornerTop)다.
 * 바닥 앞 꼭짓점은 두 벽의 바깥 아래 점으로 평행사변형을 닫아 얻는다 — 직사각형 방이면
 * 실제 바닥 꼭짓점과 같다.
 *
 * 먼 벽이 정확히 2면이 아니거나 모서리를 공유하지 않으면 null(워핑 없음).
 */
function roomSourceQuads(
  farWalls: Quad[],
  offset: [number, number, number],
  camera: THREE.Camera,
): [WarpQuad, WarpQuad, WarpQuad] | null {
  if (farWalls.length !== 2) return null;
  const [wa, wb] = farWalls;
  const shared = wa.filter((p) => wb.some((q) => samePoint(p, q)));
  if (shared.length !== 2) return null;

  const world = (p: Point3): Point3 => [p[0] + offset[0], p[1] + offset[1], p[2] + offset[2]];
  const byY = [...shared].sort((p, q) => p[1] - q[1]);
  const cornerInner = world(byY[0]);
  const cornerTop = world(byY[1]);

  const outerOf = (w: Quad) => {
    const rest = w.filter((p) => !shared.some((s) => samePoint(p, s)));
    if (rest.length !== 2) return null;
    const sorted = [...rest].sort((p, q) => p[1] - q[1]);
    return { bottom: world(sorted[0]), top: world(sorted[1]) };
  };
  const oa = outerOf(wa);
  const ob = outerOf(wb);
  if (!oa || !ob) return null;

  // 화면에서 왼쪽에 오는 벽을 가린다 — 바깥 아래 점의 NDC x 로 판정한다.
  const v = new THREE.Vector3();
  const ndcX = (p: Point3) => v.set(p[0], p[1], p[2]).project(camera).x;
  const [L, R] = ndcX(oa.bottom) < ndcX(ob.bottom) ? [oa, ob] : [ob, oa];

  const floorFront: Point3 = [
    L.bottom[0] + R.bottom[0] - cornerInner[0],
    L.bottom[1] + R.bottom[1] - cornerInner[1],
    L.bottom[2] + R.bottom[2] - cornerInner[2],
  ];

  const faces: [Point3, Point3, Point3, Point3][] = [
    [cornerTop, L.top, L.bottom, cornerInner],
    [cornerTop, cornerInner, R.bottom, R.top],
    [cornerInner, L.bottom, floorFront, R.bottom],
  ];
  return faces.map((f) => worldQuadToNdc(f, camera)) as [WarpQuad, WarpQuad, WarpQuad];
}

/**
 * 카메라가 고정이라 어느 벽이 앞을 가리는지도 고정이다 — 매 프레임 페이드시키지 말고
 * **가까운 두 벽은 아예 그리지 않는다**. 화면에 바닥 + 먼 벽 2면만 남아야 실물 L자
 * 가벽의 세 면과 하나씩 대응하고, 그 모서리 꺾임선이 가이드의 중앙 세로선에 온다.
 */
function RoomStructure({ farWalls, floor }: { farWalls: Quad[]; floor: Point3[] }) {
  return (
    <>
      <FloorMesh floor={floor} color={FLOOR_COLOR} />
      {farWalls.map((q, i) => (
        <WallMesh key={i} quad={q} color={WALL_COLOR} ghostOpacity={0} />
      ))}
    </>
  );
}

/** 배치된 가구 — 투사 화면에서는 드래그도 선택 하이라이트도 없다. */
function StaticFurniture({ items, floorY }: { items: FurnitureItem[]; floorY: number }) {
  return (
    <>
      {items.map((it) => {
        const yLift = it.type === "rug" ? 0.011 : FURNITURE[it.type].size[1] * 0.5;
        return (
          <group
            key={it.id}
            position={[it.position[0], floorY + yLift, it.position[1]]}
            rotation={[0, it.rotationY, 0]}
          >
            <FurnitureShape type={it.type} color={it.color} />
          </group>
        );
      })}
    </>
  );
}

// ── 씬 ─────────────────────────────────────────────────────────────────────
/** 투사 씬의 햇빛 상태 — 페이지가 소유하고 리모컨도 같은 값을 바꾼다. */
export type ProjectorSun = {
  on: boolean;
  seasonKey: string;
  hour: number;
  dayLoop: boolean;
};

export function ProjectorScene({
  stage,
  proj,
  items,
  spinning,
  sun,
}: {
  stage: ProjectorStage;
  proj: ProjectorParams;
  items: FurnitureItem[];
  spinning: boolean;
  sun: ProjectorSun;
}) {
  const geom = useRoomGeom(ROOM_VERTICES, ROOM_EDGES);
  const texs = usePhotoTextures();
  const { center, radius, linePositions, surfaces, minY } = geom;

  // 창이 난 벽과 옆 벽이 만나는 모서리를 정면에 둔다 — 그 꺾임선이 화면 중앙이다.
  const baseYaw = useMemo(() => {
    const n = ROOM_WINDOWS[0] ? windowNormal(ROOM_WINDOWS[0]) : null;
    return n ? cornerBaseYaw(n.x, n.z) : cornerBaseYaw();
  }, []);

  // 햇빛 — 일반 화면(Room3D)과 같은 계산. stage 0·1 의 사진은 MeshBasicMaterial 이라
  // 빛을 받지 않으므로 stage 2 부터만 켠다.
  const season = SEASONS.find((s) => s.key === sun.seasonKey) ?? SEASONS[1];
  const sunPos = useMemo(
    () => solarPosition(season.dayOfYear, sun.hour),
    [season.dayOfYear, sun.hour],
  );
  const sunDir = useMemo(() => sunDirection(sunPos, ROOM_SOUTH), [sunPos]);
  const light = useMemo(() => sunLighting(sunPos.altitudeDeg), [sunPos.altitudeDeg]);
  const sunMode = stage >= 2 && sun.on && light.sunIntensity > 0 && ROOM_WINDOWS.length > 0;
  const litBySun = sunMode && sunFacesWindow(sunDir, ROOM_WINDOWS);

  // 벽 가리기 판정용 카메라 위치 — 직교라 거리는 상관없지만 방향은 같은 식으로 구한다.
  const cameraPos = useMemo(
    () => projectorCameraPosition(baseYaw, proj),
    [baseYaw, proj],
  );

  // 기준 정육면체 — 워핑이 실물 세 면에 대응시킬 상자. 방은 이 안에 제 비율로 들어간다.
  const cube = useMemo(() => makeRefCube(geom.bounds, center), [geom.bounds, center]);
  // 워핑 소스는 **정육면체의** 먼 두 면이다. 방 벽을 쓰면 벽이 정사각형 면에 눌려 늘어난다.
  const warpWalls = useMemo(() => cubeFarWalls(cube, cameraPos), [cube, cameraPos]);

  /**
   * 방을 정육면체의 **먼 모서리에 붙인다**(가운데가 아니라).
   *
   * 그래야 방의 두 먼 벽이 정육면체의 먼 두 면 위에 정확히 얹히고, 그 교선인 방의 코너가
   * 실물 L자의 모서리 — 화면에서는 육각형의 수직 중심선 — 에 온다. 바닥 쪽 두 모서리도
   * 나머지 두 중심선에 얹힌다. 가운데 두면 방이 모서리에서 떠 축이 어긋난다.
   *
   * 남는 여유(정육면체가 방보다 큰 만큼)는 반대쪽과 위쪽으로 밀린다.
   */
  const roomOffset = useMemo<[number, number, number]>(() => {
    const half = { x: (geom.bounds.maxX - geom.bounds.minX) / 2, z: (geom.bounds.maxZ - geom.bounds.minZ) / 2 };
    const sx = cameraPos[0] >= 0 ? -1 : 1; // 먼 쪽 부호 — cubeFarWalls 와 같은 규칙
    const sz = cameraPos[2] >= 0 ? -1 : 1;
    return [
      -center.x + sx * (cube.half - half.x),
      -center.y,
      -center.z + sz * (cube.half - half.z),
    ];
  }, [center, cube.half, geom.bounds, cameraPos]);

  // 먼 벽 2면 — RoomStructure 가 그린다(가까운 벽은 시야를 막으므로 안 그린다).
  const farWalls = useMemo(
    () =>
      surfaces.walls.filter((q) => {
        const { normal, center: c } = wallPose(q, center);
        return !isFacingCamera([normal.x, normal.y, normal.z], [c.x, c.y, c.z], cameraPos);
      }),
    [surfaces.walls, center, cameraPos],
  );

  return (
    <div className="absolute inset-0 bg-black">
      <Canvas
        shadows
        orthographic
        dpr={[1, 2]}
        camera={{ position: [0, 0, 10], zoom: 100, near: 0.01, far: 200 }}
      >
        {/* 박스 밖으로 새는 빛이 없도록 배경은 어떤 경우에도 검정이다. */}
        <color attach="background" args={["#000000"]} />
        {sunMode ? (
          <>
            <ambientLight intensity={light.ambientIntensity} />
            <hemisphereLight args={["#e6f0ff", "#a79d8d", 0.35]} />
            <SunLight
              direction={sunDir}
              color={light.sunColor}
              intensity={light.sunIntensity}
              radius={radius}
            />
          </>
        ) : (
          <>
            {/* 햇빛을 끄면 면마다 밝기가 고른 고정 조명 — 매핑을 잡기에 좋다. */}
            <ambientLight intensity={0.55} />
            <hemisphereLight args={["#e6f0ff", "#a79d8d", 0.9]} />
            <directionalLight position={[4, 8, 6]} intensity={0.5} />
          </>
        )}

        <ProjectorIsoCamera baseYawDeg={baseYaw} params={proj} cube={cube} />
        <WarpPass farWalls={warpWalls} offset={[0, 0, 0]} />
        {proj.guides && <RefCubeWire cube={cube} cameraPos={cameraPos} />}

        {stage <= 1 && texs && (
          <SpinGroup spinning={spinning}>
            <group position={roomOffset}>
              <PhotoRig stage={stage} texs={texs} linePositions={linePositions} />
            </group>
          </SpinGroup>
        )}

        {stage >= 2 && (
          <group position={roomOffset}>
            {surfaces.ok && surfaces.floor && (
              <RoomStructure farWalls={farWalls} floor={surfaces.floor} />
            )}
            <Outline positions={linePositions} color="#ffffff" opacity={0.3} />
            {ROOM_WINDOWS.map((w) => (
              <WindowPane key={w.id} win={w} lit={sunMode ? (litBySun ? 1 : 0) : 0.6} />
            ))}
            {/* 창 구멍만 뚫린 그림자 껍데기 — 직사광이 창으로만 들어온다. */}
            {sunMode && <ShadowShell bounds={geom.bounds} windows={ROOM_WINDOWS} />}
            {stage === 3 && <StaticFurniture items={items} floorY={minY} />}
          </group>
        )}
      </Canvas>

      {proj.guides && (
        <div className="pointer-events-none absolute bottom-3 right-3 z-10 rounded-lg bg-black/80 px-2.5 py-1 text-right font-sans text-[15px] leading-relaxed text-[#00e5ff]">
          yaw {proj.yawDeg > 0 ? "+" : ""}
          {proj.yawDeg}° · elev {proj.elevDeg.toFixed(1)}° · zoom ×{proj.zoom.toFixed(2)}
          {stage >= 2 && (
            <>
              <br />
              {sun.on
                ? `${season.label} ${formatHour(sun.hour)} 고도 ${sunPos.altitudeDeg.toFixed(0)}°${sun.dayLoop ? " ▶" : ""}`
                : "햇빛 꺼짐"}
            </>
          )}
        </div>
      )}
    </div>
  );
}
