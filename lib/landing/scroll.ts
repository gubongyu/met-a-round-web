// 랜딩 파이프라인의 순수 계산 헬퍼. THREE/DOM 의존 없음 → vitest(node)에서 테스트.

/** 선형 보간. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** L 자형 방 바닥면(footprint) 좌표 (x, z). 벽/포인트/압출이 공유한다. */
export function footprintCoords(): Array<[number, number]> {
  return [
    [-5, -4],
    [5, -4],
    [5, 2],
    [1, 2],
    [1, 4],
    [-5, 4],
  ];
}

/** 방 천장고. */
export const ROOM_HEIGHT = 6;

export type CameraPreset = { pos: [number, number, number]; look: [number, number, number] };

/** STEP 0~9 각 단계의 카메라 위치/시선. Pipeline이 GSAP로 이 값으로 tween한다. */
export const CAMERA_PRESETS: CameraPreset[] = [
  // 각 프리셋 = 해당 스테이지 진입 시 카메라. 스테이지 구간 동안 다음 프리셋으로 보간된다.
  { pos: [13, 11, 20], look: [0, 3, 0] }, // 0 INPUT (큰 박스 방 3/4)
  { pos: [0, 3, 15], look: [0, 3, 0] }, // 1 SEGMENTATION (정면 — 색칠/가구마스킹 고정)
  { pos: [0, 3, 15], look: [0, 3, 0] }, // 2 DEPTH (정면 고정 — 3D 는 포인트 자체 회전으로)
  { pos: [0, 3, 15], look: [0, 3, 0] }, // 3 MULTIVIEW (정면 유지 → 4 GRAVITY 로 가며 top-down)
  { pos: [0, 26, 0.01], look: [0, 3, 0] }, // 4 GRAVITY (top-down 정사영, footprint 평면)
  { pos: [0, 26, 0.01], look: [0, 3, 0] }, // 5 WALL LINE (top-down 평면 유지)
  { pos: [0, 26, 0.01], look: [0, 3, 0] }, // 6 MERGE (top-down 평면 유지)
  { pos: [0, 24, 0.01], look: [0, 3, 0] }, // 7 CLOSURE (footprint 평면 — 폐곡까지 top-down)
  { pos: [0, 24, 0.01], look: [0, 3, 0] }, // 8 EXTRUDE (top-down 진입 → 9 로 가며 3/4 로 3D 압출 노출)
  { pos: [14, 11, 17], look: [0, 3, 0] }, // 9 CORNERS (3/4)
];

export const STEP_COUNT = CAMERA_PRESETS.length;

/** 스크럽 타임라인의 최대 t. 정사영·폐곡 이후 단계에 여유를 주려고 크게 잡는다. */
export const TIMELINE_MAX = 12.5;

/** 스테이지별 상단 t 경계(비균등). 초반(0~3) 그대로, 정사영 이후 넓힘, 폐곡~코너(7~9)는 더 넓혀 천천히. */
export const STAGE_BOUNDS = [0.9, 2.0, 4.2, 5.7, 6.6, 7.5, 8.4, 9.6, 11.2, Infinity];

/** 스테이지 [lo,hi) 와 진행 비율 f. */
export function stageRange(t: number): { i: number; lo: number; hi: number; f: number } {
  const i = stepFromT(t);
  const lo = i === 0 ? 0 : STAGE_BOUNDS[i - 1];
  const hi = STAGE_BOUNDS[i] === Infinity ? lo + 1 : STAGE_BOUNDS[i];
  const f = Math.min(1, Math.max(0, (t - lo) / (hi - lo)));
  return { i, lo, hi, f };
}

/** 연속 t 를 카드 스텝 인덱스(0~9)로. */
export function stepFromT(t: number): number {
  for (let i = 0; i < STAGE_BOUNDS.length; i++) if (t < STAGE_BOUNDS[i]) return i;
  return STAGE_BOUNDS.length - 1;
}

/** 스테이지 내 중앙에서 1, 경계에서 0 (헤드라인 페이드용). */
export function stageFocus(t: number): number {
  const i = stepFromT(t);
  const lo = i === 0 ? 0 : STAGE_BOUNDS[i - 1];
  const hi = STAGE_BOUNDS[i] === Infinity ? lo + 1 : STAGE_BOUNDS[i];
  const frac = Math.min(1, Math.max(0, (t - lo) / (hi - lo)));
  return Math.sin(frac * Math.PI);
}
