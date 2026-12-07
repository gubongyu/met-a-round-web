import { describe, expect, it } from "vitest";
import {
  compassLabel,
  solarPosition,
  sunDirection,
  sunFacesWindow,
  sunLighting,
} from "@/lib/sun";

// 서울(37.57°N) 기준 — 천문 상식으로 검증 가능한 값들.
describe("solarPosition — 서울", () => {
  it("하지 정오에 고도가 가장 높고(≈76°) 거의 정남이다", () => {
    const p = solarPosition(172, 12.5);
    expect(p.altitudeDeg).toBeGreaterThan(72);
    expect(p.altitudeDeg).toBeLessThan(78);
    expect(Math.abs(p.azimuthDeg - 180)).toBeLessThan(15);
  });

  it("동지 정오 고도는 하지보다 47° 가까이 낮다", () => {
    const summer = solarPosition(172, 12.5).altitudeDeg;
    const winter = solarPosition(355, 12.5).altitudeDeg;
    expect(winter).toBeGreaterThan(26);
    expect(winter).toBeLessThan(32);
    expect(summer - winter).toBeGreaterThan(44);
  });

  it("오전에는 동쪽, 오후에는 서쪽에 있다", () => {
    expect(solarPosition(172, 8).azimuthDeg).toBeLessThan(180);
    expect(solarPosition(172, 8).azimuthDeg).toBeGreaterThan(60);
    expect(solarPosition(172, 17).azimuthDeg).toBeGreaterThan(180);
  });

  it("한밤중에는 고도가 음수다", () => {
    expect(solarPosition(172, 1).altitudeDeg).toBeLessThan(0);
    expect(solarPosition(355, 22).altitudeDeg).toBeLessThan(0);
  });
});

describe("sunDirection — 방 좌표(표시, y-up)", () => {
  const south: [number, number] = [1, 0]; // room +x 가 남쪽

  it("정남·고도 45°면 남쪽 성분과 높이가 같은 크기다", () => {
    const [x, y, z] = sunDirection({ altitudeDeg: 45, azimuthDeg: 180 }, south);
    expect(x).toBeCloseTo(Math.SQRT1_2, 3); // 남 = +x
    expect(y).toBeCloseTo(Math.SQRT1_2, 3);
    expect(Math.abs(z)).toBeLessThan(1e-6);
  });

  it("동쪽(방위 90°)은 표시 좌표 +z, 서쪽은 -z 로 간다", () => {
    const e = sunDirection({ altitudeDeg: 0, azimuthDeg: 90 }, south);
    const w = sunDirection({ altitudeDeg: 0, azimuthDeg: 270 }, south);
    expect(e[2]).toBeCloseTo(1, 3);
    expect(w[2]).toBeCloseTo(-1, 3);
  });

  it("단위벡터다", () => {
    const v = sunDirection(solarPosition(79, 15), south);
    expect(Math.hypot(...v)).toBeCloseTo(1, 6);
  });
});

describe("sunLighting", () => {
  it("해가 지면 직사광이 꺼진다", () => {
    expect(sunLighting(-3).sunIntensity).toBe(0);
  });

  it("높이 뜰수록 밝아진다", () => {
    expect(sunLighting(60).sunIntensity).toBeGreaterThan(sunLighting(10).sunIntensity);
  });
});

describe("compassLabel", () => {
  it("주요 방위를 한글로 읽는다", () => {
    expect(compassLabel(0)).toBe("북");
    expect(compassLabel(90)).toBe("동");
    expect(compassLabel(182)).toBe("남");
    expect(compassLabel(271)).toBe("서");
  });
});

describe("sunFacesWindow — 창으로 볕이 드는가", () => {
  const east: { axis: "x" | "y"; sign: 1 | -1 }[] = [{ axis: "x", sign: 1 }];

  it("창 법선 쪽에 해가 있으면 true", () => {
    expect(sunFacesWindow([1, 0.5, 0], east)).toBe(true);
  });

  it("반대쪽에 있으면 false", () => {
    expect(sunFacesWindow([-1, 0.5, 0], east)).toBe(false);
  });

  it("벽에 스치는 각이면 false", () => {
    expect(sunFacesWindow([0.01, 0.9, 0], east)).toBe(false);
  });

  it("창이 없으면 false", () => {
    expect(sunFacesWindow([1, 0.5, 0], [])).toBe(false);
  });
});
