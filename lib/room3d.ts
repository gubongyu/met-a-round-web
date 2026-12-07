import type { EdgeDTO, VertexDTO } from "@/lib/types";

export type Point3 = [number, number, number];
export type Quad = [Point3, Point3, Point3, Point3];

export type Surfaces = {
  ok: boolean;
  floor: Point3[] | null; // 바닥 폴리곤(CCW 정렬)
  walls: Quad[];
};

const EPS = 1e-3;

/**
 * 서버 좌표계(z-up) → 웹 3D 표시 좌표계(y-up) 변환.
 * 서버/시뮬레이션은 v_up=[0,0,1] (z가 위), three.js/estimateSurfaces 는 y가 위를 가정한다.
 * `[x, y, z]_zup → [x, z, y]_yup` 으로 축을 교환해 바닥/벽 면 추정이 실제로 성공하게 한다.
 */
export function toDisplay(v: VertexDTO): VertexDTO {
  return { ...v, x: v.x, y: v.z, z: v.y };
}

/** VertexDTO[] 를 전부 표시 좌표계로 변환. */
export function toDisplayAll(vertices: VertexDTO[]): VertexDTO[] {
  return vertices.map(toDisplay);
}

/**
 * 바닥 정점을 각도(centroid 기준) 순으로 정렬 — 링 walk 실패 시 폴백.
 * 볼록한 방에서는 정확하지만, L자 등 비볼록 방에서는 순서가 꼬일 수 있다.
 */
function orderByAngle(floorVerts: VertexDTO[]): VertexDTO[] {
  const cx = floorVerts.reduce((s, v) => s + v.x, 0) / floorVerts.length;
  const cz = floorVerts.reduce((s, v) => s + v.z, 0) / floorVerts.length;
  return [...floorVerts].sort(
    (a, b) => Math.atan2(a.z - cz, a.x - cx) - Math.atan2(b.z - cz, b.x - cx),
  );
}

/**
 * 바닥 엣지(양 끝이 모두 바닥 밴드에 속하는 엣지)로 링을 walk 해 정점 순서를 얻는다.
 * 각 바닥 정점이 정확히 이웃 2개를 가질 때만 성립(닫힌 단일 링). 실패하면 null.
 * 비볼록(L자) 방에서도 실제 벽 연결 순서를 보존한다.
 */
function orderByRingWalk(floorVerts: VertexDTO[], edges: EdgeDTO[]): VertexDTO[] | null {
  const floorIds = new Set(floorVerts.map((v) => v.id));
  const byId = new Map(floorVerts.map((v) => [v.id, v]));

  // 바닥 정점 간 인접 리스트 (양 끝이 모두 바닥인 엣지만).
  const adj = new Map<string, string[]>();
  for (const v of floorVerts) adj.set(v.id, []);
  for (const e of edges) {
    if (!floorIds.has(e.startVertexId) || !floorIds.has(e.endVertexId)) continue;
    if (e.startVertexId === e.endVertexId) continue;
    adj.get(e.startVertexId)!.push(e.endVertexId);
    adj.get(e.endVertexId)!.push(e.startVertexId);
  }
  // 단일 링: 모든 정점의 차수가 정확히 2.
  for (const nbrs of adj.values()) {
    if (nbrs.length !== 2) return null;
  }

  // 임의의 시작점에서 이웃을 따라 순회.
  const start = floorVerts[0].id;
  const order: VertexDTO[] = [byId.get(start)!];
  let prev: string | null = null;
  let cur = start;
  for (let i = 0; i < floorVerts.length; i++) {
    const nbrs = adj.get(cur)!;
    const next = nbrs.find((n) => n !== prev);
    if (next === undefined) return null;
    if (next === start) {
      // 링이 닫혔다 — 모든 정점을 방문했는지 확인.
      return order.length === floorVerts.length ? order : null;
    }
    if (!byId.has(next)) return null;
    order.push(byId.get(next)!);
    prev = cur;
    cur = next;
  }
  return null; // 여기까지 오면 링이 안 닫힘
}

/**
 * edge/vertex로 바닥 폴리곤과 벽 quad를 추정한다.
 * 가정: y가 위(표시 좌표계). 바닥 = 최소 y 부근 vertex. 벽 = 바닥 변 위로 올라간 수직면.
 * z-up 서버 데이터는 `toDisplay` 로 변환한 뒤 넘겨야 한다.
 * edges 가 주어지면 바닥 엣지로 링을 walk 해 순서를 얻고(비볼록 방 대응),
 * 링이 안 닫히면 centroid 각도 정렬로 폴백한다.
 * 추정이 애매하면 ok=false 로 폴백(호출부가 와이어프레임만 그림).
 */
export function estimateSurfaces(vertices: VertexDTO[], edges: EdgeDTO[] = []): Surfaces {
  const fail: Surfaces = { ok: false, floor: null, walls: [] };
  if (vertices.length < 4) return fail;

  const ys = vertices.map((v) => v.y);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  if (maxY - minY < EPS) return fail; // 평평 → 방 아님

  const band = (maxY - minY) * 0.2;
  const floorVerts = vertices.filter((v) => v.y - minY <= band);
  if (floorVerts.length < 3) return fail;

  // 바닥 폴리곤 순서: 바닥 엣지 링 walk 우선, 실패 시 centroid 각도 정렬 폴백.
  const ordered = orderByRingWalk(floorVerts, edges) ?? orderByAngle(floorVerts);
  const floor: Point3[] = ordered.map((v) => [v.x, v.y, v.z]);

  // 각 바닥 vertex 위에 있는(같은 xz, 더 큰 y) vertex를 찾는다.
  function above(fv: VertexDTO): VertexDTO | null {
    let best: VertexDTO | null = null;
    for (const v of vertices) {
      if (Math.abs(v.x - fv.x) < 0.05 && Math.abs(v.z - fv.z) < 0.05 && v.y > fv.y + EPS) {
        if (!best || v.y < best.y) best = v;
      }
    }
    return best;
  }

  const walls: Quad[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i];
    const b = ordered[(i + 1) % ordered.length];
    const at = above(a);
    const bt = above(b);
    if (!at || !bt) continue;
    walls.push([
      [a.x, a.y, a.z],
      [b.x, b.y, b.z],
      [bt.x, bt.y, bt.z],
      [at.x, at.y, at.z],
    ]);
  }

  return { ok: walls.length >= 3, floor, walls };
}

export type FurnitureType =
  | "bed"
  | "desk"
  | "chair"
  | "rug"
  | "fridge"
  | "washer"
  | "ac"
  | "tv"
  | "microwave";

export type FurnitureDef = {
  label: string;
  size: Point3; // [width(x), height(y), depth(z)]
  defaultColor: string;
  /** GLB 모델 경로 — 있으면 절차 메시 대신 이 모델을 쓰고 색상도 모델 재질을 따른다. */
  model?: string;
};

// size 는 실측 치수(m). GLB 가 있는 가구는 모델 바운딩 박스에서 잰 값이다.
export const FURNITURE: Record<FurnitureType, FurnitureDef> = {
  bed: {
    label: "침대",
    size: [1.175, 1.0, 2.18],
    defaultColor: "#a5d8ff",
    model: "/furniture/storage_bed.glb",
  },
  desk: {
    label: "책상",
    size: [1.2, 0.7, 0.6],
    defaultColor: "#ffd8a8",
    model: "/furniture/desk.glb",
  },
  chair: {
    label: "의자",
    size: [0.673, 1.209, 0.731],
    defaultColor: "#ffc9c9",
    model: "/furniture/chair.glb",
  },
  rug: { label: "러그", size: [1.6, 0.02, 1.2], defaultColor: "#d0bfff" },
  // 가전 — 파일명의 공칭 치수(W×H×D, mm)와 달리 size 는 **GLB 바운딩 박스 실측값**이다.
  // 손잡이·돌출부까지 들어가므로 깊이가 공칭보다 조금 크다. 와이어프레임과 벽 자석 스냅이
  // 모델에 밀착해야 하므로 실측값을 쓴다.
  fridge: {
    label: "냉장고",
    size: [0.913, 1.853, 0.714],
    defaultColor: "#dee2e6",
    model: "/furniture/samsung_fridge_912x1853x683.glb",
  },
  washer: {
    label: "세탁기",
    size: [0.687, 0.984, 0.915],
    defaultColor: "#e7f5ff",
    model: "/furniture/samsung_washer_686x984x875_hires_v2.glb",
  },
  ac: {
    label: "에어컨",
    size: [0.385, 1.883, 0.347],
    defaultColor: "#f1f3f5",
    model: "/furniture/samsung_ac_363x1883x294.glb",
  },
  tv: {
    label: "스탠바이미",
    size: [0.716, 1.106, 0.55],
    defaultColor: "#adb5bd",
    model: "/furniture/samsung_standbyme_716x1106x550base.glb",
  },
  microwave: {
    label: "전자레인지",
    size: [0.49, 0.275, 0.399],
    defaultColor: "#ced4da",
    model: "/furniture/samsung_microwave_489x275x381_v2.glb",
  },
};

export const FURNITURE_TYPES = Object.keys(FURNITURE) as FurnitureType[];

// 배치된 가구 인스턴스(프론트엔드 상태). position은 바닥 평면 [x, z].
export type FurnitureItem = {
  id: string;
  type: FurnitureType;
  position: [number, number]; // x, z
  rotationY: number; // radians
  color: string;
  locked: boolean; // 고정 시 드래그 무시 (선택은 가능)
};

// ── 자석 스냅 (벽 밀착) ─────────────────────────────────────────────────────
export type WallBounds = { minX: number; maxX: number; minZ: number; maxZ: number };

/**
 * rotationY 를 고려한 축정렬 유효 반폭(halfW=x축, halfD=z축).
 * width(x)·depth(z) 를 요 회전한 뒤의 AABB 반폭 — |cos|·w/2 + |sin|·d/2 식.
 */
export function effectiveHalfExtents(
  width: number,
  depth: number,
  rotationY: number,
): { halfW: number; halfD: number } {
  const c = Math.abs(Math.cos(rotationY));
  const s = Math.abs(Math.sin(rotationY));
  const hw = width / 2;
  const hd = depth / 2;
  return {
    halfW: c * hw + s * hd,
    halfD: s * hw + c * hd,
  };
}

/**
 * 드래그 중인 가구 위치 [x, z] 를 네 벽(x=min/max, z=min/max) 중
 * threshold(m) 이내로 근접한 벽에 밀착시킨다.
 * 가구의 회전을 고려한 유효 반폭만큼 벽에서 안쪽으로 들여 가구 **면이 벽에 닿게** 보정한다.
 * 순수 함수 — 스냅된 새 [x, z] 를 반환(스냅 없으면 입력 그대로).
 */
export function snapToWalls(
  x: number,
  z: number,
  width: number,
  depth: number,
  rotationY: number,
  bounds: WallBounds,
  threshold = 0.25,
): [number, number] {
  const { halfW, halfD } = effectiveHalfExtents(width, depth, rotationY);
  let outX = x;
  let outZ = z;

  // x축 벽: 가구 중심이 (벽 ± 반폭) 근처면 밀착
  const targetMinX = bounds.minX + halfW;
  const targetMaxX = bounds.maxX - halfW;
  if (Math.abs(x - targetMinX) <= threshold) outX = targetMinX;
  else if (Math.abs(x - targetMaxX) <= threshold) outX = targetMaxX;

  // z축 벽
  const targetMinZ = bounds.minZ + halfD;
  const targetMaxZ = bounds.maxZ - halfD;
  if (Math.abs(z - targetMinZ) <= threshold) outZ = targetMinZ;
  else if (Math.abs(z - targetMaxZ) <= threshold) outZ = targetMaxZ;

  return [outX, outZ];
}
