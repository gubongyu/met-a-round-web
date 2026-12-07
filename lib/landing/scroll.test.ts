import { describe, expect, it } from "vitest";
import { lerp, CAMERA_PRESETS, footprintCoords, STEP_COUNT } from "@/lib/landing/scroll";

describe("lerp", () => {
  it("t=0 이면 a, t=1 이면 b", () => {
    expect(lerp(2, 10, 0)).toBe(2);
    expect(lerp(2, 10, 1)).toBe(10);
  });
  it("t=0.5 이면 중간값", () => {
    expect(lerp(0, 10, 0.5)).toBeCloseTo(5);
  });
});

describe("CAMERA_PRESETS", () => {
  it("스텝 수(10)만큼 존재한다", () => {
    expect(CAMERA_PRESETS).toHaveLength(STEP_COUNT);
    expect(STEP_COUNT).toBe(10);
  });
  it("각 프리셋은 유한한 pos/look 3요소를 가진다", () => {
    for (const p of CAMERA_PRESETS) {
      expect(p.pos).toHaveLength(3);
      expect(p.look).toHaveLength(3);
      for (const v of [...p.pos, ...p.look]) expect(Number.isFinite(v)).toBe(true);
    }
  });
});

describe("footprintCoords", () => {
  it("닫힌 폴리곤을 이루는 4점 이상을 반환한다", () => {
    const c = footprintCoords();
    expect(c.length).toBeGreaterThanOrEqual(4);
    for (const [x, z] of c) {
      expect(Number.isFinite(x)).toBe(true);
      expect(Number.isFinite(z)).toBe(true);
    }
  });
});
