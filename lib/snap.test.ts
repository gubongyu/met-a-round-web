import { describe, expect, it } from "vitest";
import { effectiveHalfExtents, snapToWalls, type WallBounds } from "@/lib/room3d";

// 4×3 방(표시 좌표 x,z 기준). y(높이)는 스냅과 무관.
const bounds: WallBounds = { minX: 0, maxX: 4, minZ: 0, maxZ: 3 };

describe("effectiveHalfExtents", () => {
  it("회전 0이면 축정렬 반폭 그대로", () => {
    const e = effectiveHalfExtents(2, 1, 0);
    expect(e.halfW).toBeCloseTo(1);
    expect(e.halfD).toBeCloseTo(0.5);
  });

  it("90° 회전이면 폭/깊이가 뒤바뀐다", () => {
    const e = effectiveHalfExtents(2, 1, Math.PI / 2);
    expect(e.halfW).toBeCloseTo(0.5);
    expect(e.halfD).toBeCloseTo(1);
  });

  it("45° 회전이면 두 축 반폭이 같아진다", () => {
    const e = effectiveHalfExtents(2, 1, Math.PI / 4);
    expect(e.halfW).toBeCloseTo(e.halfD);
  });
});

describe("snapToWalls", () => {
  it("벽 근처(threshold 이내)면 면이 벽에 닿게 밀착", () => {
    // width 2, depth 1, 회전 0 → halfW=1. minX 벽에 붙이면 중심 x=1
    const [x, z] = snapToWalls(1.1, 1.5, 2, 1, 0, bounds);
    expect(x).toBeCloseTo(1); // 벽면(x=0)에 좌측 면 밀착
    expect(z).toBeCloseTo(1.5); // z는 어느 벽에도 안 붙음 → 유지
  });

  it("maxX 벽에도 밀착", () => {
    const [x] = snapToWalls(2.95, 1.5, 2, 1, 0, bounds);
    expect(x).toBeCloseTo(3); // maxX(4) - halfW(1)
  });

  it("z축 두 벽 모두 스냅", () => {
    const [, zMin] = snapToWalls(2, 0.6, 2, 1, 0, bounds);
    expect(zMin).toBeCloseTo(0.5); // minZ + halfD(0.5)
    const [, zMax] = snapToWalls(2, 2.4, 2, 1, 0, bounds);
    expect(zMax).toBeCloseTo(2.5); // maxZ(3) - halfD(0.5)
  });

  it("모든 벽에서 멀면 입력 그대로", () => {
    const [x, z] = snapToWalls(2, 1.5, 2, 1, 0, bounds);
    expect(x).toBeCloseTo(2);
    expect(z).toBeCloseTo(1.5);
  });

  it("회전을 고려한 유효 반폭으로 밀착", () => {
    // 90° 회전 → halfW=0.5. minX 벽에 붙이면 중심 x=0.5
    const [x] = snapToWalls(0.6, 1.5, 2, 1, Math.PI / 2, bounds);
    expect(x).toBeCloseTo(0.5);
  });
});
