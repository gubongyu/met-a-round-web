import { describe, expect, it } from "vitest";
import { CONTENT_YAW_DEG, fitForT, stageCenter, STAGE_FIT } from "@/lib/landing/projectorFit";
import { STEP_COUNT, TIMELINE_MAX, stepFromT } from "@/lib/landing/scroll";

describe("STAGE_FIT", () => {
  it("단계 수만큼 있고 값이 유한하다", () => {
    expect(STAGE_FIT).toHaveLength(STEP_COUNT);
    for (const f of STAGE_FIT) {
      expect(f.scale).toBeGreaterThan(0);
      expect(Number.isFinite(f.scale)).toBe(true);
      expect(f.offset).toHaveLength(3);
      for (const v of f.offset) expect(Number.isFinite(v)).toBe(true);
    }
  });
});

describe("방향 — 공간 축을 육각형 중심선에 맞춘다", () => {
  it("투사 카메라(BASE_YAW 45°)를 정면으로 마주보는 각도다", () => {
    expect(CONTENT_YAW_DEG).toBe(45);
  });

  // 축 정렬은 90° 주기다. 첫 단계는 정면에 가장 가까운 정렬을 고르고, 다음 단계부터는
  // 직전 단계에 가장 가까운 것을 고른다 — 이웃끼리 45° 를 넘게 벌어지면 보간이 한 바퀴 돈다.
  it("이웃 단계의 방향이 45° 를 넘게 벌어지지 않는다", () => {
    for (let i = 1; i < STAGE_FIT.length; i++) {
      expect(Math.abs(STAGE_FIT[i].yawDeg - STAGE_FIT[i - 1].yawDeg)).toBeLessThanOrEqual(45);
    }
  });

  it("첫 단계는 정면에서 45° 안쪽이다", () => {
    expect(Math.abs(STAGE_FIT[0].yawDeg - CONTENT_YAW_DEG)).toBeLessThanOrEqual(45);
  });
});

describe("fitForT", () => {
  it("단계 중앙에서는 그 단계에서 잰 값 그대로", () => {
    for (let i = 0; i < STEP_COUNT; i++) {
      const f = fitForT(stageCenter(i));
      expect(f.scale).toBeCloseTo(STAGE_FIT[i].scale, 9);
      expect(f.yawDeg).toBeCloseTo(STAGE_FIT[i].yawDeg, 9);
      expect(f.offset[1]).toBeCloseTo(STAGE_FIT[i].offset[1], 9);
    }
  });

  it("첫 중앙 이전·마지막 중앙 이후는 끝 값을 유지한다", () => {
    expect(fitForT(0).scale).toBeCloseTo(STAGE_FIT[0].scale, 9);
    expect(fitForT(TIMELINE_MAX).scale).toBeCloseTo(STAGE_FIT[STEP_COUNT - 1].scale, 9);
  });

  it("단계 사이를 넘을 때 값이 튀지 않는다(연속)", () => {
    for (let t = 0; t < TIMELINE_MAX; t += 0.01) {
      const a = fitForT(t);
      const b = fitForT(t + 0.01);
      expect(Math.abs(b.scale - a.scale)).toBeLessThan(Math.max(a.scale, b.scale) * 0.2 + 0.01);
    }
  });

  it("두 중앙 사이에서는 그 두 단계 값 사이에 있다", () => {
    const i = 4;
    const mid = (stageCenter(i) + stageCenter(i + 1)) / 2;
    const f = fitForT(mid);
    const [a, b] = [STAGE_FIT[i].scale, STAGE_FIT[i + 1].scale];
    expect(f.scale).toBeGreaterThanOrEqual(Math.min(a, b) - 1e-9);
    expect(f.scale).toBeLessThanOrEqual(Math.max(a, b) + 1e-9);
  });

  it("마지막 단계는 자기 자신으로 보간해 값이 고정된다", () => {
    const last = STEP_COUNT - 1;
    expect(stepFromT(TIMELINE_MAX)).toBe(last);
    expect(fitForT(TIMELINE_MAX).scale).toBeCloseTo(STAGE_FIT[last].scale, 9);
  });
});
