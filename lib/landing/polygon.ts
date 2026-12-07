/**
 * 바닥 다각형(xz 평면) 위에 물건을 놓기 위한 순수 계산.
 *
 * 쇼케이스 방은 직사각형이 아니라 room6 발자국 다각형이라,
 * 바운딩 박스 기준으로 놓으면 다각형 밖(방 바깥)에 떨어진다.
 * 여기서는 다각형 엣지를 기준으로 놓고, 안쪽에 들어왔는지 직접 확인한다.
 */
export type Pt = { x: number; z: number };
export type Spot = { x: number; z: number; rotationY: number };

/** 다각형의 부호 있는 넓이 — 양수면 (x,z) 평면에서 CCW. */
export function signedArea(poly: readonly Pt[]): number {
  let a = 0;
  for (let k = 0; k < poly.length; k++) {
    const p = poly[k];
    const q = poly[(k + 1) % poly.length];
    a += p.x * q.z - q.x * p.z;
  }
  return a / 2;
}

/** 점이 다각형 안인가 — ray casting(짝/홀). 경계는 구현 정의. */
export function pointInPolygon(x: number, z: number, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let k = 0, j = poly.length - 1; k < poly.length; j = k++) {
    const a = poly[k];
    const b = poly[j];
    const straddles = a.z > z !== b.z > z;
    if (straddles && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

/** 엣지 k 의 안쪽(방 중심 쪽) 단위 법선. */
export function inwardNormal(poly: readonly Pt[], edgeIndex: number): Pt {
  const a = poly[edgeIndex % poly.length];
  const b = poly[(edgeIndex + 1) % poly.length];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  // CCW 면 진행 방향의 왼쪽이 안쪽이다.
  const s = signedArea(poly) > 0 ? 1 : -1;
  return { x: (-dz / len) * s, z: (dx / len) * s };
}

/**
 * 엣지 k 위 비율 t(0~1) 지점에서 안쪽으로 `depth/2 + margin` 들어간 자리.
 * rotationY 는 물건의 정면(로컬 +z)이 안쪽 법선을 향하도록 잡는다
 * (three.js y 회전은 (0,0,1) 을 (sinθ, 0, cosθ) 로 보낸다 — 문/창의 ang 과 같은 규약).
 */
export function placeOnEdge(
  poly: readonly Pt[],
  edgeIndex: number,
  t: number,
  depth: number,
  margin = 0,
): Spot {
  const a = poly[edgeIndex % poly.length];
  const b = poly[(edgeIndex + 1) % poly.length];
  const n = inwardNormal(poly, edgeIndex);
  const off = depth / 2 + margin;
  return {
    x: a.x + (b.x - a.x) * t + n.x * off,
    z: a.z + (b.z - a.z) * t + n.z * off,
    rotationY: Math.atan2(n.x, n.z),
  };
}

/** 회전(y)을 반영한 물건 발자국의 네 모서리. */
export function footprintCorners(spot: Spot, width: number, depth: number): Pt[] {
  const c = Math.cos(spot.rotationY);
  const s = Math.sin(spot.rotationY);
  const out: Pt[] = [];
  for (const [lx, lz] of [
    [-width / 2, -depth / 2],
    [width / 2, -depth / 2],
    [width / 2, depth / 2],
    [-width / 2, depth / 2],
  ] as const) {
    out.push({ x: spot.x + lx * c + lz * s, z: spot.z - lx * s + lz * c });
  }
  return out;
}

/** 발자국이 통째로 다각형 안에 들어오는가. */
export function fitsInside(spot: Spot, width: number, depth: number, poly: readonly Pt[]): boolean {
  return footprintCorners(spot, width, depth).every((p) => pointInPolygon(p.x, p.z, poly));
}

/**
 * 엣지 k 의 t 지점에 놓아 보고, 발자국이 다각형 밖이면 t 를 0.5(엣지 중앙) 쪽으로
 * 물려 가며 다시 시도한다. 끝내 안 되면 마지막으로 시도한 자리를 돌려준다.
 */
export function placeOnEdgeInside(
  poly: readonly Pt[],
  edgeIndex: number,
  t: number,
  width: number,
  depth: number,
  margin = 0,
  tries = 4,
): Spot {
  let cur = t;
  let spot = placeOnEdge(poly, edgeIndex, cur, depth, margin);
  for (let i = 0; i < tries && !fitsInside(spot, width, depth, poly); i++) {
    cur = (cur + 0.5) / 2;
    spot = placeOnEdge(poly, edgeIndex, cur, depth, margin);
  }
  return spot;
}

/** 길이가 긴 순서로 엣지 인덱스를 돌려준다. */
export function edgesByLength(poly: readonly Pt[]): number[] {
  return poly
    .map((_, k) => {
      const a = poly[k];
      const b = poly[(k + 1) % poly.length];
      return { k, len: Math.hypot(b.x - a.x, b.z - a.z) };
    })
    .sort((p, q) => q.len - p.len)
    .map((e) => e.k);
}
