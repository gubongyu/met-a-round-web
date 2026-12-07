// 방 3D 파트 생성. 순수 좌표 계산 함수는 아래(THREE 무관, 테스트 대상).
// THREE 조립 함수 buildRoomParts 는 Task 4 에서 같은 파일에 추가한다.

import * as THREE from "three";
import { footprintCoords, ROOM_HEIGHT } from "@/lib/landing/scroll";

/** 결정적 의사난수(mulberry32). seed 고정 시 재현 가능한 포인트 클라우드. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** footprint 각 edge를 따라 perEdge 개의 벽 점을 노이즈와 함께 생성. [x,y,z,...] flat. */
export function wallPointPositions(
  coords: Array<[number, number]>,
  height: number,
  perEdge: number,
  seed = 1,
): number[] {
  const rand = rng(seed);
  const out: number[] = [];
  for (let i = 0; i < coords.length; i++) {
    const p1 = coords[i];
    const p2 = coords[(i + 1) % coords.length];
    const dx = p2[0] - p1[0];
    const dz = p2[1] - p1[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    for (let k = 0; k < perEdge; k++) {
      const t = rand();
      const off = (rand() - 0.5) * 0.4;
      const x = p1[0] + dx * t + nx * off;
      const z = p1[1] + dz * t + nz * off;
      const y = rand() * height;
      out.push(x, y, z);
    }
  }
  return out;
}

/** 방 내부에 흩어진 가구(폐기 대상) 점. [x,y,z,...] flat. */
export function furniturePointPositions(count: number, maxY: number, seed = 2): number[] {
  const rand = rng(seed);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    out.push((rand() - 0.5) * 8, rand() * maxY, (rand() - 0.5) * 6);
  }
  return out;
}

const BLUE = 0x1428a0;
const CYAN = 0x00c6ff;
const RED = 0xff4949;
const WHITE = 0xffffff;

export type RoomParts = {
  inputPlanes: THREE.Group;
  pointCloud: THREE.Group;
  wallPoints: THREE.Points;
  furniture: THREE.Points;
  fragLines: THREE.LineSegments;
  solidLines: THREE.Line;
  footprintFill: THREE.Mesh;
  extrudeMesh: THREE.Mesh;
  corners: THREE.Group;
  all: THREE.Object3D[];
  /** 모든 geometry/material 를 해제한다. 언마운트/HMR 시 GPU 누수 방지. */
  dispose: () => void;
};

/** obj 하위 트리의 geometry·material 을 모두 dispose. */
function disposeObject(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else if (mat) (mat as THREE.Material).dispose();
  });
}

/** 파이프라인/쇼케이스가 공유하는 방 3D 파트 전체를 만든다. 초기 visible=false. */
export function buildRoomParts(): RoomParts {
  const coords = footprintCoords();

  // STEP 0: 입력 이미지 평면(와이어)
  const inputPlanes = new THREE.Group();
  const planeGeo = new THREE.PlaneGeometry(3, 2);
  const planeMat = new THREE.MeshBasicMaterial({ color: BLUE, wireframe: true, transparent: true, opacity: 0.8 });
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(planeGeo, planeMat);
    const a = (i / 5) * Math.PI * 2;
    m.position.set(Math.cos(a) * 5, 2 + (i % 2), Math.sin(a) * 5);
    m.lookAt(0, 3, 0);
    inputPlanes.add(m);
  }

  // STEP 1~3: 포인트 클라우드(벽 + 가구)
  const pointCloud = new THREE.Group();
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute("position", new THREE.Float32BufferAttribute(wallPointPositions(coords, ROOM_HEIGHT, 60, 7), 3));
  const wallPts = new THREE.Points(wallGeo, new THREE.PointsMaterial({ color: BLUE, size: 0.12 }));
  const furnGeo = new THREE.BufferGeometry();
  furnGeo.setAttribute("position", new THREE.Float32BufferAttribute(furniturePointPositions(900, 3, 9), 3));
  const furniture = new THREE.Points(furnGeo, new THREE.PointsMaterial({ color: RED, size: 0.14, transparent: true, opacity: 0.85 }));
  pointCloud.add(wallPts, furniture);

  // STEP 4: 파편 벽선
  const fragPts: number[] = [];
  coords.forEach((pt, i) => {
    const next = coords[(i + 1) % coords.length];
    fragPts.push(pt[0], 0.1, pt[1]);
    fragPts.push(pt[0] * 0.5 + next[0] * 0.5 + 0.4, 0.1, pt[1] * 0.5 + next[1] * 0.5);
  });
  const fragGeo = new THREE.BufferGeometry();
  fragGeo.setAttribute("position", new THREE.Float32BufferAttribute(fragPts, 3));
  const fragLines = new THREE.LineSegments(fragGeo, new THREE.LineBasicMaterial({ color: CYAN }));

  // STEP 5: 병합 실선
  const solidVerts = coords.map((p) => new THREE.Vector3(p[0], 0.1, p[1]));
  solidVerts.push(solidVerts[0]);
  const solidLines = new THREE.Line(new THREE.BufferGeometry().setFromPoints(solidVerts), new THREE.LineBasicMaterial({ color: BLUE }));

  // STEP 6: footprint 폐곡
  const shape = new THREE.Shape();
  shape.moveTo(coords[0][0], coords[0][1]);
  for (let i = 1; i < coords.length; i++) shape.lineTo(coords[i][0], coords[i][1]);
  shape.closePath();
  const footprintFill = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
  );
  footprintFill.rotation.x = Math.PI / 2;
  footprintFill.position.y = 0.1;

  // STEP 7: 3D 압출
  const extrudeGeo = new THREE.ExtrudeGeometry(shape, { depth: ROOM_HEIGHT, bevelEnabled: false });
  const extrudeMesh = new THREE.Mesh(
    extrudeGeo,
    new THREE.MeshPhysicalMaterial({ color: BLUE, metalness: 0.1, roughness: 0.2, transmission: 0.6, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
  );
  extrudeMesh.rotation.x = Math.PI / 2;
  extrudeMesh.position.y = ROOM_HEIGHT;
  extrudeMesh.scale.z = -1;
  const wire = new THREE.LineSegments(new THREE.EdgesGeometry(extrudeGeo), new THREE.LineBasicMaterial({ color: CYAN }));
  extrudeMesh.add(wire);

  // STEP 8: 코너 스피어
  const corners = new THREE.Group();
  const cGeo = new THREE.SphereGeometry(0.2, 16, 16);
  coords.forEach((pt) => {
    const bc = new THREE.Mesh(cGeo, new THREE.MeshBasicMaterial({ color: CYAN }));
    bc.position.set(pt[0], 0, pt[1]);
    const tc = new THREE.Mesh(cGeo, new THREE.MeshBasicMaterial({ color: WHITE }));
    tc.position.set(pt[0], ROOM_HEIGHT, pt[1]);
    corners.add(bc, tc);
  });

  const all = [inputPlanes, pointCloud, fragLines, solidLines, footprintFill, extrudeMesh, corners];
  all.forEach((o) => (o.visible = false));
  const dispose = () => all.forEach(disposeObject);
  return { inputPlanes, pointCloud, wallPoints: wallPts, furniture, fragLines, solidLines, footprintFill, extrudeMesh, corners, all, dispose };
}
