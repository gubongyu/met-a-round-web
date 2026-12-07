import { describe, expect, it } from "vitest";
import { wallPointPositions, furniturePointPositions } from "@/lib/landing/roomScene";
import { footprintCoords } from "@/lib/landing/scroll";

describe("wallPointPositions", () => {
  it("edge당 perEdge 개의 점을 3좌표(x,y,z)로 반환한다", () => {
    const coords = footprintCoords();
    const perEdge = 50;
    const pos = wallPointPositions(coords, 6, perEdge, 0);
    expect(pos).toHaveLength(coords.length * perEdge * 3);
  });
  it("모든 좌표가 유한하고 y는 [0, height] 범위", () => {
    const pos = wallPointPositions(footprintCoords(), 6, 30, 0);
    for (let i = 0; i < pos.length; i += 3) {
      expect(Number.isFinite(pos[i])).toBe(true);
      expect(pos[i + 1]).toBeGreaterThanOrEqual(0);
      expect(pos[i + 1]).toBeLessThanOrEqual(6);
      expect(Number.isFinite(pos[i + 2])).toBe(true);
    }
  });
  it("같은 seed면 결정적으로 동일한 결과", () => {
    const a = wallPointPositions(footprintCoords(), 6, 20, 42);
    const b = wallPointPositions(footprintCoords(), 6, 20, 42);
    expect(a).toEqual(b);
  });
});

describe("furniturePointPositions", () => {
  it("count 개의 점을 3좌표로 반환하고 모두 유한", () => {
    const pos = furniturePointPositions(200, 3, 0);
    expect(pos).toHaveLength(200 * 3);
    for (const v of pos) expect(Number.isFinite(v)).toBe(true);
  });
});
