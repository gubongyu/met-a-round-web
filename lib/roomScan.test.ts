import { describe, expect, it } from "vitest";
import {
  ROOM_DIMS,
  ROOM_EDGES,
  ROOM_SOUTH,
  ROOM_VERTICES,
  ROOM_WINDOWS,
  SCAN_EDGE_PAIRS,
  SCAN_VIEWS,
} from "@/lib/roomScan";

// lib/roomScan.ts 는 scripts/gen_room_scan.py 가 굽는다. 여기서는 그 결과가
// 화면이 기대하는 모양(박스 8코너 · 12엣지 · 뷰별 재투영)인지 고정한다.
describe("roomScan — 구워진 room6 실측 스캔", () => {
  it("방 박스는 코너 8개와 엣지 12개다", () => {
    expect(ROOM_VERTICES).toHaveLength(8);
    expect(ROOM_EDGES).toHaveLength(12);
    expect(SCAN_EDGE_PAIRS).toHaveLength(12);
    expect(new Set(ROOM_VERTICES.map((v) => v.id)).size).toBe(8);
  });

  it("엣지는 실재하는 코너만 잇는다", () => {
    const ids = new Set(ROOM_VERTICES.map((v) => v.id));
    for (const e of ROOM_EDGES) {
      expect(ids.has(e.startVertexId)).toBe(true);
      expect(ids.has(e.endVertexId)).toBe(true);
    }
  });

  it("코너 좌표에서 잰 치수가 ROOM_DIMS 와 일치한다 (z-up, 바닥 z=0)", () => {
    const span = (get: (v: (typeof ROOM_VERTICES)[number]) => number) =>
      Math.max(...ROOM_VERTICES.map(get)) - Math.min(...ROOM_VERTICES.map(get));
    expect(span((v) => v.x)).toBeCloseTo(ROOM_DIMS.width, 2);
    expect(span((v) => v.y)).toBeCloseTo(ROOM_DIMS.depth, 2);
    expect(span((v) => v.z)).toBeCloseTo(ROOM_DIMS.height, 2);
    expect(Math.min(...ROOM_VERTICES.map((v) => v.z))).toBe(0);
  });

  it("사진마다 코너가 ROOM_VERTICES 와 같은 순서로 채워진다", () => {
    expect(SCAN_VIEWS).toHaveLength(4);
    for (const view of SCAN_VIEWS) {
      expect(view.points).toHaveLength(ROOM_VERTICES.length);
      view.points.forEach((p, i) => {
        if (p === null) return; // 카메라 뒤 코너
        expect(p.id).toBe(ROOM_VERTICES[i].id);
      });
    }
  });

  it("각 사진에 수직 코너 두 개(코너 4점)가 화면 안에 잡힌다", () => {
    for (const view of SCAN_VIEWS) {
      const inFrame = view.points.filter(
        (p) => p && p.u > 0 && p.u < 1 && p.v > 0 && p.v < 1,
      );
      expect(inFrame.length).toBeGreaterThanOrEqual(4);
    }
  });

  it("촬영 위치는 방 안, 사람 눈높이 근처다", () => {
    for (const [x, y, z] of SCAN_VIEWS.map((v) => v.camera)) {
      expect(Math.abs(x)).toBeLessThan(ROOM_DIMS.width / 2);
      expect(Math.abs(y)).toBeLessThan(ROOM_DIMS.depth / 2);
      expect(z).toBeGreaterThan(1.2);
      expect(z).toBeLessThan(2.0);
    }
  });

  it("창은 벽면 위에 있고, 바닥과 천장 사이에 들어간다", () => {
    expect(ROOM_WINDOWS.length).toBeGreaterThan(0);
    for (const w of ROOM_WINDOWS) {
      const half = w.axis === "x" ? ROOM_DIMS.width / 2 : ROOM_DIMS.depth / 2;
      const alongHalf = w.axis === "x" ? ROOM_DIMS.depth / 2 : ROOM_DIMS.width / 2;
      const normalCoord = w.axis === "x" ? w.center[0] : w.center[1];
      const alongCoord = w.axis === "x" ? w.center[1] : w.center[0];
      expect(normalCoord).toBeCloseTo(half * w.sign, 2); // 벽면 위
      expect(Math.abs(alongCoord) + w.width / 2).toBeLessThanOrEqual(alongHalf + 0.01);
      expect(w.center[2] - w.height / 2).toBeGreaterThan(0);
      expect(w.center[2] + w.height / 2).toBeLessThan(ROOM_DIMS.height + 0.01);
    }
  });

  it("남쪽은 창이 난 벽의 바깥 법선이다 (방위 기준 고정)", () => {
    const w = ROOM_WINDOWS[0];
    const expected = w.axis === "x" ? [w.sign, 0] : [0, w.sign];
    expect(ROOM_SOUTH).toEqual(expected);
    expect(Math.hypot(...ROOM_SOUTH)).toBe(1);
  });

  it("창이 보이는 사진에서는 네 모서리가 모두 채워진다", () => {
    const seen = SCAN_VIEWS.filter((v) => v.windows.some((q) => q !== null));
    expect(seen.length).toBeGreaterThanOrEqual(2); // 두 장 이상에서 교차 검증된다
    for (const view of SCAN_VIEWS) {
      expect(view.windows).toHaveLength(ROOM_WINDOWS.length);
      for (const quad of view.windows) {
        if (quad === null) continue;
        expect(quad).toHaveLength(4);
      }
    }
  });
});
