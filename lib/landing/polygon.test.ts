import { describe, expect, it } from "vitest";
import {
  edgesByLength,
  fitsInside,
  footprintCorners,
  inwardNormal,
  placeOnEdge,
  placeOnEdgeInside,
  pointInPolygon,
  signedArea,
  type Pt,
} from "./polygon";

// CCW 정사각형(한 변 4) 과 같은 모양의 CW 버전
const CCW: Pt[] = [
  { x: -2, z: -2 },
  { x: 2, z: -2 },
  { x: 2, z: 2 },
  { x: -2, z: 2 },
];
const CW = [...CCW].reverse();

// L자 방 — 바운딩 박스에는 들어가지만 다각형 밖인 구석이 있다.
const L: Pt[] = [
  { x: -3, z: -3 },
  { x: 3, z: -3 },
  { x: 3, z: 0 },
  { x: 0, z: 0 },
  { x: 0, z: 3 },
  { x: -3, z: 3 },
];

describe("pointInPolygon", () => {
  it("안/밖을 가른다", () => {
    expect(pointInPolygon(0, 0, CCW)).toBe(true);
    expect(pointInPolygon(3, 0, CCW)).toBe(false);
  });
  it("L자 방의 잘린 구석은 밖이다", () => {
    expect(pointInPolygon(-1, -1, L)).toBe(true);
    expect(pointInPolygon(2, 2, L)).toBe(false); // bbox 안, 다각형 밖
  });
});

describe("inwardNormal", () => {
  it("감는 방향과 무관하게 방 안쪽을 가리킨다", () => {
    for (const poly of [CCW, CW]) {
      for (let k = 0; k < poly.length; k++) {
        const n = inwardNormal(poly, k);
        const a = poly[k];
        const b = poly[(k + 1) % poly.length];
        const mx = (a.x + b.x) / 2;
        const mz = (a.z + b.z) / 2;
        expect(pointInPolygon(mx + n.x * 0.2, mz + n.z * 0.2, poly)).toBe(true);
      }
    }
  });
});

describe("placeOnEdge", () => {
  it("벽에서 깊이 절반 + 여유만큼 들어온다", () => {
    const s = placeOnEdge(CCW, 0, 0.5, 0.8, 0.1); // z=-2 벽
    expect(s.x).toBeCloseTo(0);
    expect(s.z).toBeCloseTo(-2 + 0.4 + 0.1);
  });
  it("정면(+z)이 안쪽 법선과 같은 방향이다", () => {
    for (const poly of [CCW, CW]) {
      for (let k = 0; k < poly.length; k++) {
        const s = placeOnEdge(poly, k, 0.5, 0.6, 0.05);
        const n = inwardNormal(poly, k);
        expect(Math.sin(s.rotationY)).toBeCloseTo(n.x);
        expect(Math.cos(s.rotationY)).toBeCloseTo(n.z);
      }
    }
  });
  it("발자국 네 모서리가 모두 방 안에 들어온다", () => {
    for (const poly of [CCW, CW]) {
      for (let k = 0; k < poly.length; k++) {
        const s = placeOnEdge(poly, k, 0.5, 0.6, 0.05);
        expect(fitsInside(s, 1.0, 0.6, poly)).toBe(true);
      }
    }
  });
  it("회전을 반영한 발자국 모서리를 만든다", () => {
    const c = footprintCorners({ x: 0, z: 0, rotationY: Math.PI / 2 }, 2, 1);
    // 90° 돌면 폭(2)이 z 축, 깊이(1)가 x 축으로 간다
    expect(Math.max(...c.map((p) => Math.abs(p.x)))).toBeCloseTo(0.5);
    expect(Math.max(...c.map((p) => Math.abs(p.z)))).toBeCloseTo(1);
  });
});

describe("placeOnEdgeInside", () => {
  it("모서리 밖으로 나가는 t 는 엣지 중앙 쪽으로 물러난다", () => {
    const bad = placeOnEdge(L, 0, 0.98, 0.6, 0.05);
    expect(fitsInside(bad, 1.2, 0.6, L)).toBe(false);
    const good = placeOnEdgeInside(L, 0, 0.98, 1.2, 0.6, 0.05);
    expect(fitsInside(good, 1.2, 0.6, L)).toBe(true);
  });
});

describe("edgesByLength / signedArea", () => {
  it("긴 엣지부터 돌려준다", () => {
    const order = edgesByLength(L);
    expect(order[0]).toBe(0); // 길이 6
    expect(signedArea(CCW)).toBeGreaterThan(0);
    expect(signedArea(CW)).toBeLessThan(0);
  });
});
