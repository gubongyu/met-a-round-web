import { describe, expect, it } from "vitest";
import { OVERLAY_REF_W, strokeScale, toPx } from "@/lib/scanOverlayCanvas";

describe("toPx — 정규화 좌표 → 캔버스 픽셀", () => {
  it("0~1 이 캔버스 전체에 매핑된다", () => {
    expect(toPx(0, 0, 2000, 1126)).toEqual([0, 0]);
    expect(toPx(1, 1, 2000, 1126)).toEqual([2000, 1126]);
    expect(toPx(0.5, 0.25, 2000, 1126)).toEqual([1000, 281.5]);
  });

  it("SVG viewBox(1000×563) 와 굽는 캔버스(2000×1126)의 상대 위치가 같다", () => {
    const [ax, ay] = toPx(0.7587, 0.838, 1000, 563);
    const [bx, by] = toPx(0.7587, 0.838, 2000, 1126);
    expect(bx / ax).toBeCloseTo(2, 9);
    expect(by / ay).toBeCloseTo(2, 9);
  });
});

describe("strokeScale — 폭 1000 기준 두께 환산", () => {
  it("기준 폭에서는 1배", () => {
    expect(strokeScale(OVERLAY_REF_W)).toBe(1);
  });

  it("2000px 캔버스에서는 두께도 두 배 (화면에서 같은 굵기로 보인다)", () => {
    expect(strokeScale(2000)).toBe(2);
    expect(3 * strokeScale(2000)).toBe(6);
  });
});
