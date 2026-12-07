/**
 * lib/sun.ts — 태양 위치와 빛 색/세기
 *
 * NOAA Solar Calculator 의 근사식(균시차 + 적위)을 그대로 옮겼다. 오차는 분 단위로,
 * "몇 시에 해가 어디쯤 떠 있나"를 보여주는 이 시뮬레이션에는 충분하다.
 *
 * 각도 규약
 *   altitudeDeg — 지평선 위 고도. 음수면 해가 져 있다.
 *   azimuthDeg  — 북 0°, 동 90°, 남 180°, 서 270° (시계방향).
 */

/** 서울 — 방위/시간 기준. */
export const SEOUL = { lat: 37.5665, lon: 126.978, tz: 9 };

export type SunPosition = { altitudeDeg: number; azimuthDeg: number };

export type Season = { key: string; label: string; dayOfYear: number };

/** 계절 대표일 — 태양 고도가 가장 크게 갈리는 네 날. */
export const SEASONS: Season[] = [
  { key: "spring", label: "춘분 3/20", dayOfYear: 79 },
  { key: "summer", label: "하지 6/21", dayOfYear: 172 },
  { key: "autumn", label: "추분 9/22", dayOfYear: 265 },
  { key: "winter", label: "동지 12/21", dayOfYear: 355 },
];

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/** 태양 고도·방위. hour 는 지방시(0~24, 소수 가능). */
export function solarPosition(
  dayOfYear: number,
  hour: number,
  lat = SEOUL.lat,
  lon = SEOUL.lon,
  tz = SEOUL.tz,
): SunPosition {
  // 궤도상의 위치(fractional year)
  const g = ((2 * Math.PI) / 365) * (dayOfYear - 1 + (hour - 12) / 24);
  // 균시차(분) — 진태양시와 평균태양시의 차이
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  // 적위(rad)
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);

  // 진태양시 → 시간각(정오 0°, 오후 +)
  const trueSolarMin = hour * 60 + eqTime + 4 * lon - 60 * tz;
  const ha = (trueSolarMin / 4 - 180) * RAD;

  const phi = lat * RAD;
  const sinAlt =
    Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha);
  const altitude = Math.asin(Math.max(-1, Math.min(1, sinAlt)));

  // 남쪽에서 서쪽으로 잰 방위각 → 북 기준 시계방향으로 변환
  const azFromSouth = Math.atan2(
    Math.sin(ha),
    Math.cos(ha) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi),
  );
  const azimuth = (azFromSouth * DEG + 180 + 360) % 360;

  return { altitudeDeg: altitude * DEG, azimuthDeg: azimuth };
}

/**
 * 방 좌표계에서 태양이 있는 쪽 단위벡터 (three.js 표시 좌표 y-up).
 *
 * south 는 방 평면(x,y)에서 남쪽을 가리키는 단위벡터다. 북 = -south,
 * 동 = 북을 위에서 봤을 때 시계방향으로 90° 돌린 방향.
 * 표시 좌표는 `toDisplay` 와 같은 규약(room x→x, room y→z, room z→y)을 따른다.
 */
export function sunDirection(
  pos: SunPosition,
  south: [number, number],
): [number, number, number] {
  const north: [number, number] = [-south[0], -south[1]];
  const east: [number, number] = [north[1], -north[0]];
  const az = pos.azimuthDeg * RAD;
  const alt = pos.altitudeDeg * RAD;
  const h = Math.cos(alt);
  const x = h * (north[0] * Math.cos(az) + east[0] * Math.sin(az));
  const y = h * (north[1] * Math.cos(az) + east[1] * Math.sin(az));
  return [x, Math.sin(alt), y]; // room(x, y) → display(x, z)
}

export type SunLighting = {
  sunColor: string;
  sunIntensity: number;
  ambientIntensity: number;
  background: string;
};

/** 고도에 따른 빛 색/세기 — 낮은 해는 붉고 약하다. */
export function sunLighting(altitudeDeg: number): SunLighting {
  if (altitudeDeg <= 0) {
    return {
      sunColor: "#5b6b8c",
      sunIntensity: 0,
      ambientIntensity: 0.45,
      background: "#e8ecf4", // 해가 진 뒤의 푸른 실내
    };
  }
  // 0° 붉은 지평선 → 35° 이상 흰 대낮
  const t = Math.min(1, altitudeDeg / 35);
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  const warm = [255, 138, 61];
  const white = [255, 247, 232];
  const sunColor = `#${[0, 1, 2]
    .map((i) => mix(warm[i], white[i]).toString(16).padStart(2, "0"))
    .join("")}`;
  return {
    sunColor,
    // 실내에 볕 자국이 또렷하게 남으려면 직사광이 환경광보다 훨씬 세야 한다.
    sunIntensity: 3.2 + 5.2 * t,
    ambientIntensity: 0.24 + 0.14 * t,
    background: t < 0.35 ? "#f6efe8" : "#f2f4f6",
  };
}

/** 09:30 같은 표기. */
export function formatHour(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** 방위각 → 한글 8방위. */
export function compassLabel(azimuthDeg: number): string {
  const names = ["북", "북동", "동", "남동", "남", "남서", "서", "북서"];
  return names[Math.round((azimuthDeg % 360) / 45) % 8];
}

/**
 * 해가 창이 난 벽의 **바깥쪽**에 있는가 — 그래야 직사광이 창으로 들어온다.
 *
 * `sunDir` 은 `sunDirection` 이 돌려준 표시 좌표(y-up) 단위벡터이고, 창의 법선은
 * 방 좌표 축(x/y)과 부호로 주어진다. 방 좌표 y 는 표시 좌표 z 에 대응한다.
 * 벽에 거의 스치는 각(2% 미만)은 볕이 들지 않는 것으로 본다.
 */
export function sunFacesWindow(
  sunDir: [number, number, number],
  windows: readonly { axis: "x" | "y"; sign: 1 | -1 }[],
): boolean {
  return windows.some((w) => {
    const n = w.axis === "x" ? [w.sign, 0] : [0, w.sign];
    return n[0] * sunDir[0] + n[1] * sunDir[2] > 0.02;
  });
}
