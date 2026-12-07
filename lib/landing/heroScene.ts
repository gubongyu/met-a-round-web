import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** 가운데가 뚫린 도형(삼각형·사각형·원)을 삼성 Bespoke 느낌의 매트 파스텔로 만든다.
 *  평소엔 화면을 향한 2D처럼 보이고(정면), 호버 시 해당 도형만 3D로 기운다.
 *  각 도형은 구름처럼 느리게 떠다니며, 크기·색·위상이 조금씩 다르다. */

type ShapeType = "tri" | "square" | "circle" | "vowelA" | "vowelEo" | "vowelAe";

export type HeroShape = {
  mesh: THREE.Mesh;
  /** 0 → 정면(2D처럼), 1 → 기울어진 3D. HeroCanvas 가 호버로 tween 한다. */
  morph: { p: number };
  base: { x: number; y: number; z: number; phase: number; ax: number; ay: number; rz: number };
};

export type Hero = {
  group: THREE.Group;
  shapes: HeroShape[];
  meshes: THREE.Mesh[];
  tick: (t: number) => void;
  dispose: () => void;
};

const EXTRUDE: THREE.ExtrudeGeometryOptions = {
  depth: 0.5,
  bevelEnabled: true,
  bevelThickness: 0.08,
  bevelSize: 0.08,
  bevelSegments: 2,
  curveSegments: 56,
};

function ringGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, 1.25, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.72, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, EXTRUDE);
  g.center();
  return g;
}

function roundedRect(path: THREE.Shape | THREE.Path, half: number, r: number) {
  path.moveTo(-half + r, -half);
  path.lineTo(half - r, -half);
  path.quadraticCurveTo(half, -half, half, -half + r);
  path.lineTo(half, half - r);
  path.quadraticCurveTo(half, half, half - r, half);
  path.lineTo(-half + r, half);
  path.quadraticCurveTo(-half, half, -half, half - r);
  path.lineTo(-half, -half + r);
  path.quadraticCurveTo(-half, -half, -half + r, -half);
}

function squareGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  roundedRect(shape, 1.18, 0.26);
  const hole = new THREE.Path();
  roundedRect(hole, 0.66, 0.16);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, EXTRUDE);
  g.center();
  return g;
}

function triPoints(r: number): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 2 + i * ((Math.PI * 2) / 3);
    pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  return pts;
}

/** 다각형 꼭짓점을 모서리 반경 radius 로 둥글려 path 에 그린다. */
function roundedPolyPath(path: THREE.Shape | THREE.Path, pts: THREE.Vector2[], radius: number) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const v1 = curr.clone().sub(prev).normalize();
    const v2 = next.clone().sub(curr).normalize();
    const p1 = curr.clone().sub(v1.multiplyScalar(radius));
    const p2 = curr.clone().add(v2.multiplyScalar(radius));
    if (i === 0) path.moveTo(p1.x, p1.y);
    else path.lineTo(p1.x, p1.y);
    path.quadraticCurveTo(curr.x, curr.y, p2.x, p2.y);
  }
  path.closePath();
}

/** 각진 다각형을 path 에 그린다. */
function polyPath(path: THREE.Shape | THREE.Path, pts: THREE.Vector2[]) {
  path.moveTo(pts[0].x, pts[0].y);
  pts.slice(1).forEach((p) => path.lineTo(p.x, p.y));
  path.closePath();
}

/** inner: 안쪽 구멍 크기(작을수록 프레임이 두꺼움). rounded: 모서리 둥글게. */
function triangleGeometry(opts: { inner?: number; rounded?: boolean } = {}): THREE.ExtrudeGeometry {
  const outer = triPoints(1.5);
  const inner = triPoints(opts.inner ?? 0.86).reverse();
  const shape = new THREE.Shape();
  const hole = new THREE.Path();
  if (opts.rounded) {
    roundedPolyPath(shape, outer, 0.38);
    roundedPolyPath(hole, inner, 0.24);
  } else {
    polyPath(shape, outer);
    polyPath(hole, inner);
  }
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, EXTRUDE);
  g.center();
  return g;
}

/** 중심 원점의 둥근 사각(가로 w × 세로 h) 경로. */
function roundRectWH(path: THREE.Shape, w: number, h: number, r: number) {
  const hw = w / 2;
  const hh = h / 2;
  path.moveTo(-hw + r, -hh);
  path.lineTo(hw - r, -hh);
  path.quadraticCurveTo(hw, -hh, hw, -hh + r);
  path.lineTo(hw, hh - r);
  path.quadraticCurveTo(hw, hh, hw - r, hh);
  path.lineTo(-hw + r, hh);
  path.quadraticCurveTo(-hw, hh, -hw, hh - r);
  path.lineTo(-hw, -hh + r);
  path.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
}

/** (x,y) 위치의 둥근 막대 하나를 압출 지오메트리로. */
function barGeo(w: number, h: number, x: number, y: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  roundRectWH(s, w, h, 0.11);
  const g = new THREE.ExtrudeGeometry(s, EXTRUDE);
  g.translate(x, y, 0);
  return g;
}

/** 한글 모음 글리프(ㅏ/ㅓ/ㅐ)를 막대들의 병합으로 만든다. */
function vowelGeometry(kind: "a" | "eo" | "ae"): THREE.BufferGeometry {
  const vw = 0.34;
  const vh = 2.4;
  const hh = 0.34;
  let parts: THREE.ExtrudeGeometry[];
  if (kind === "a") parts = [barGeo(vw, vh, -0.42, 0), barGeo(0.9, hh, 0.05, 0)]; // ㅏ
  else if (kind === "eo") parts = [barGeo(vw, vh, 0.42, 0), barGeo(0.9, hh, -0.05, 0)]; // ㅓ
  else parts = [barGeo(vw, vh, -0.5, 0), barGeo(1.0, hh, 0, 0), barGeo(vw, vh, 0.5, 0)]; // ㅐ
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.center();
  return merged;
}

/** 위: 세모·세모·세모·네모 / 중간: ㅏ·ㅓ·ㅐ·ㅐ / 아래: 네모·동그라미·동그라미·동그라미 */
type Item = { type: ShapeType; x: number; y: number; z: number; color: number; scale: number; phase: number; rz: number; inner?: number; round?: boolean };
const LAYOUT: Item[] = [
  // 윗줄 — 푸른 계열, 큼. y 를 서로 다르게 흩뜨림 (y ≈ +1.7~+2.8)
  { type: "tri", x: -5.3, y: 2.5, z: 0.2, color: 0x8fb2ea, scale: 0.88, phase: 0.0, rz: 0.12, inner: 0.5 }, // periwinkle · 두꺼운 프레임
  { type: "tri", x: -2.1, y: 1.7, z: -0.3, color: 0x6e97d6, scale: 0.76, phase: 1.1, rz: -0.16, round: true }, // steel blue · 라운드
  { type: "tri", x: 1.9, y: 2.8, z: 0.0, color: 0x9cc2f2, scale: 0.82, phase: 2.0, rz: 0.1 }, // sky blue
  { type: "square", x: 5.4, y: 1.85, z: -0.2, color: 0x5e86cc, scale: 0.88, phase: 2.7, rz: 0.08 }, // cobalt
  // 중간 — 한글 모음. 윗줄과 안 겹치게 아래로, 흩어지게 + 우측 치우침 + 옆으로 30~60° 기울임 + 작게
  { type: "vowelA", x: -3.4, y: 0.5, z: 0.4, color: 0x86c7e0, scale: 0.4, phase: 6.4, rz: 0.6 }, // ㅏ ≈34°
  { type: "vowelEo", x: 0.9, y: -0.1, z: -0.2, color: 0x7fb0e8, scale: 0.35, phase: 7.0, rz: -0.88 }, // ㅓ ≈-50°
  { type: "vowelAe", x: 3.4, y: 0.7, z: 0.2, color: 0x9ad0c4, scale: 0.36, phase: 7.6, rz: 0.72 }, // ㅐ ≈41°
  { type: "vowelAe", x: 6.1, y: -0.2, z: -0.3, color: 0x8fb2ea, scale: 0.39, phase: 8.2, rz: -1.02 }, // ㅐ ≈-58°
  // 아랫줄 — 다채로운 파스텔, 작음. y 를 서로 다르게 흩뜨림 (y ≈ -1.6~-2.5)
  { type: "square", x: -5.2, y: -1.7, z: -0.2, color: 0xb49ce0, scale: 0.56, phase: 3.6, rz: -0.1 }, // lavender
  { type: "circle", x: -2.0, y: -2.5, z: 0.3, color: 0xefc766, scale: 0.5, phase: 4.3, rz: 0.0 }, // butter
  { type: "circle", x: 1.7, y: -1.6, z: -0.3, color: 0xf0a07e, scale: 0.6, phase: 5.0, rz: 0.0 }, // coral
  { type: "circle", x: 5.2, y: -2.4, z: 0.1, color: 0xa7cd83, scale: 0.62, phase: 5.8, rz: 0.0 }, // sage
];

export function buildHero(): Hero {
  const group = new THREE.Group();

  // 도형마다 지오메트리(모양 변형 반영)와 매트 파스텔 재질을 만든다.
  const geoms: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const shapes: HeroShape[] = [];

  const makeGeometry = (it: Item): THREE.BufferGeometry => {
    if (it.type === "tri") return triangleGeometry({ inner: it.inner, rounded: it.round });
    if (it.type === "square") return squareGeometry();
    if (it.type === "circle") return ringGeometry();
    if (it.type === "vowelA") return vowelGeometry("a");
    if (it.type === "vowelEo") return vowelGeometry("eo");
    return vowelGeometry("ae");
  };

  LAYOUT.forEach((it, i) => {
    // Bespoke 매트: 무광에 가깝되 색이 또렷하게 보이도록 roughness 를 낮추고 새틴 clearcoat.
    const material = new THREE.MeshPhysicalMaterial({
      color: it.color,
      metalness: 0,
      roughness: 0.72,
      clearcoat: 0.25,
      clearcoatRoughness: 0.5,
      sheen: 0.25,
      sheenColor: new THREE.Color(0xffffff),
      envMapIntensity: 0.45,
    });
    materials.push(material);

    const geo = makeGeometry(it);
    geoms.push(geo);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(it.x, it.y, it.z);
    mesh.scale.setScalar(it.scale);
    mesh.userData.index = i;
    group.add(mesh);

    shapes.push({
      mesh,
      morph: { p: 0 },
      base: { x: it.x, y: it.y, z: it.z, phase: it.phase, ax: 0.34 + (i % 3) * 0.09, ay: 0.28 + (i % 2) * 0.1, rz: it.rz },
    });
  });

  function tick(t: number) {
    shapes.forEach((s) => {
      const b = s.base;
      // 구름처럼 느린 드리프트
      s.mesh.position.set(
        b.x + Math.sin(t * 0.4 + b.phase) * b.ax,
        b.y + Math.cos(t * 0.33 + b.phase) * b.ay,
        b.z + Math.sin(t * 0.24 + b.phase) * 0.25,
      );
      // 정면(2D) → 기울어진 3D. 평소엔 각자 다른 미세 흔들림 + 고유 기울기(rz).
      const p = s.morph.p;
      s.mesh.rotation.set(
        0.06 * Math.sin(t * 0.5 + b.phase) + 0.62 * p,
        0.06 * Math.cos(t * 0.42 + b.phase) + 0.72 * p,
        b.rz * (1 - p),
      );
    });
  }

  function dispose() {
    geoms.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  }

  return { group, shapes, meshes: shapes.map((s) => s.mesh), tick, dispose };
}
