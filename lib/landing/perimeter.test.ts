import { describe, expect, it } from "vitest";
import { nearestWall, placeOnWall, snapToPerimeter } from "./perimeter";

const HW = 2;
const HD = 2;
const IW = 0.9;
const ID = 0.7;
const M = 0.05;

// 로컬 +z 를 y 회전 θ 로 돌린 방향. three.js 규약과 같다.
const facing = (rot: number) => ({ x: Math.sin(rot), z: Math.cos(rot) });

describe("nearestWall", () => {
  it("각 벽 쪽 점은 그 벽을 고른다", () => {
    expect(nearestWall(0, -1.9, HW, HD)).toBe("back");
    expect(nearestWall(0, 1.9, HW, HD)).toBe("front");
    expect(nearestWall(-1.9, 0, HW, HD)).toBe("left");
    expect(nearestWall(1.9, 0, HW, HD)).toBe("right");
  });
});

describe("snapToPerimeter", () => {
  it("벽에서 깊이 절반 + 여유만큼 떨어진다", () => {
    expect(snapToPerimeter(0.5, -1.8, HW, HD, IW, ID, M).z).toBeCloseTo(-HD + ID / 2 + M);
    expect(snapToPerimeter(0.5, 1.8, HW, HD, IW, ID, M).z).toBeCloseTo(HD - ID / 2 - M);
    expect(snapToPerimeter(-1.8, 0.5, HW, HD, IW, ID, M).x).toBeCloseTo(-HW + ID / 2 + M);
    expect(snapToPerimeter(1.8, 0.5, HW, HD, IW, ID, M).x).toBeCloseTo(HW - ID / 2 - M);
  });

  it("벽을 따라가는 좌표는 폭 절반만큼 여유를 두고 방 안에 머문다", () => {
    const back = snapToPerimeter(99, -1.9, HW, HD, IW, ID, M);
    expect(back.x).toBeCloseTo(HW - IW / 2 - M);
    const left = snapToPerimeter(-1.9, -99, HW, HD, IW, ID, M);
    expect(left.z).toBeCloseTo(-(HD - IW / 2 - M));
  });

  it("네 벽 모두에서 정면(+z)이 방 중심을 본다", () => {
    for (const [x, z] of [
      [0, -1.9],
      [0, 1.9],
      [-1.9, 0],
      [1.9, 0],
    ]) {
      const s = snapToPerimeter(x, z, HW, HD, IW, ID, M);
      const f = facing(s.rotationY);
      // 자리 → 방 중심(원점) 방향과 정면 방향이 같은 쪽을 향한다.
      expect(f.x * -s.x + f.z * -s.z).toBeGreaterThan(0);
    }
  });

  it("놓인 가전의 발자국이 방 안에 완전히 들어온다", () => {
    for (const wall of ["back", "front", "left", "right"] as const) {
      const s = placeOnWall(wall, 0, 0, HW, HD, IW, ID, M);
      // 회전 후 x 방향 반폭·z 방향 반폭
      const along = wall === "back" || wall === "front";
      const hx = along ? IW / 2 : ID / 2;
      const hz = along ? ID / 2 : IW / 2;
      expect(Math.abs(s.x) + hx).toBeLessThanOrEqual(HW + 1e-9);
      expect(Math.abs(s.z) + hz).toBeLessThanOrEqual(HD + 1e-9);
    }
  });
});
