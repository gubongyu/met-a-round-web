/**
 * lib/landing/projectorFit.ts — 파이프라인 투사의 단계별 맞춤값
 *
 * 랜딩은 단계마다 **카메라를 옮겨** 콘텐츠 크기 차이를 흡수한다(사진 박스 8.6 m,
 * top-down 평면도 17 m…). 투사는 카메라가 고정이라 그럴 수 없으므로, 반대로
 * **콘텐츠 그룹을 단계마다 줄이고 옮겨** 기준 정육면체(한 변 2 m, 바닥 y=0) 안에 넣는다.
 *
 * `yawDeg` 는 그 단계의 **공간 축을 육각형 중심선에 맞추는** 각도다. 육각형의 세 중심선은
 * 정육면체의 먼 세 모서리 — 실물 L자의 세 모서리(두 벽이 만나는 수직선, 벽과 바닥이 만나는
 * 두 선)다. 바닥 면적이 가장 작아지는 각도를 1° 간격으로 찾으면 그 정렬이 나온다.
 *
 * 직사각형은 90° 주기라 같은 정렬이 네 가지다. 그중 **정면(`CONTENT_YAW_DEG`)에 가장 가까운**
 * 것으로 시작하고, 다음 단계부터는 직전 단계에 가장 가까운 것을 고른다 — 단계 사이 보간이
 * 한 바퀴 돌지 않게. 그래서 축은 늘 중심선에 얹히고 앞뒤도 뒤집히지 않는다.
 *
 * 값은 눈대중이 아니라 측정한 것이다 — `/projector/pipeline?debug=fit` 이 각 단계 중앙
 * t 에서 story 의 **보이는** 콘텐츠를 재서 콘솔(과 `window.__pipelineFit`)에 찍는다.
 *   scale  = 1.8 / max(size)      (정육면체 2 m 안에 10% 여유, 양 끝 2% 는 이상치로 버림)
 *   offset = x·z 는 가운데 정렬, y 는 콘텐츠 바닥을 정육면체 바닥(y=0)에 세운다
 */
import { STAGE_BOUNDS, STEP_COUNT } from "@/lib/landing/scroll";

/**
 * 정면 방향 — 90° 모호성을 풀 때의 기준점이다.
 *
 * 랜딩의 "정면"은 +z 에서 보는 시점(`CAMERA_PRESETS` 의 `pos [0,3,15]`)이므로 콘텐츠의
 * 앞면 법선은 +z 다. 투사 카메라는 `BASE_YAW = 45°` 로 (+x, +z) 쪽에 서므로 45° 가
 * 앞면이 카메라를 마주보는 각도다. 축 정렬은 90° 주기이므로 이 값에 가장 가까운 정렬을
 * 고르면 축은 중심선에 얹히면서 앞면도 정면을 향한다.
 */
export const CONTENT_YAW_DEG = 45;

export type StageFit = { scale: number; yawDeg: number; offset: [number, number, number] };

/** STEP 00~09 의 맞춤값. `?debug=fit` 측정 결과를 그대로 옮겨 적는다. */
export const STAGE_FIT: StageFit[] = [
  { scale: 0.1661, yawDeg: 4, offset: [0.0176, -0.1063, -0.0916] }, // 00 INPUT — 사진 4장이 붙은 방 박스
  { scale: 0.4469, yawDeg: 45, offset: [-0.0038, -0.5486, -0.0038] }, // 01 SEGMENTATION — 사진 평면 한 장
  { scale: 0.4546, yawDeg: 45, offset: [0.0, -0.5582, 0.0] }, // 02 DEPTH — 같은 평면(깊이 0)
  { scale: 0.4153, yawDeg: 87, offset: [0.0471, -0.798, 0.0005] }, // 03 MULTIVIEW — 뷰별 점맵이 박스로
  { scale: 0.2858, yawDeg: 49, offset: [0.0562, -0.5271, 0.0526] }, // 04 GRAVITY — 정사영으로 눕는 중
  { scale: 0.2074, yawDeg: 49, offset: [0.0562, -0.6121, 0.0526] }, // 05 WALL LINE — 바닥에 깔린 평면도
  { scale: 0.2074, yawDeg: 49, offset: [0.0562, -0.6121, 0.0526] }, // 06 MERGE — 05 와 같은 판
  { scale: 0.2160, yawDeg: 48, offset: [0.0769, -0.6813, 0.0449] }, // 07 CLOSURE — 닫힌 footprint
  { scale: 0.1877, yawDeg: 48, offset: [0.0668, -0.553, 0.0393] }, // 08 EXTRUDE — 1.7 배로 커지며 높이가 선다
  { scale: 0.2130, yawDeg: 48, offset: [0.0759, -0.6137, 0.0443] }, // 09 CORNERS — 압출 방 + 코너
];

/** 단계 i 의 중앙 t — 맞춤값을 잰 지점이다(`lib/pipelineProjector` 의 stageCenterT 와 같은 규칙). */
export function stageCenter(i: number): number {
  const k = Math.min(STEP_COUNT - 1, Math.max(0, Math.round(i)));
  const lo = k === 0 ? 0 : STAGE_BOUNDS[k - 1];
  const hi = STAGE_BOUNDS[k];
  return hi === Infinity ? lo + 0.5 : (lo + hi) / 2;
}

/**
 * t 에서의 맞춤값.
 *
 * STAGE_FIT[i] 는 **단계 i 의 중앙**에서 잰 값이므로 보간도 중앙끼리 잇는다. 단계 경계를
 * 기준으로 이으면 잰 지점과 쓰는 지점이 어긋나 콘텐츠가 정육면체를 넘친다.
 * 첫 중앙 이전과 마지막 중앙 이후는 그 값을 그대로 쓴다.
 */
export function fitForT(t: number): StageFit {
  let i = 0;
  while (i < STEP_COUNT - 1 && t >= stageCenter(i + 1)) i++;
  const c0 = stageCenter(i);
  const c1 = stageCenter(Math.min(STEP_COUNT - 1, i + 1));
  const span = c1 - c0;
  const f = span > 1e-9 ? Math.min(1, Math.max(0, (t - c0) / span)) : 0;
  const e = f * f * (3 - 2 * f); // smoothstep — 랜딩 카메라 스크럽과 같은 규칙
  const a = STAGE_FIT[i];
  const b = STAGE_FIT[Math.min(STEP_COUNT - 1, i + 1)];
  const mix = (x: number, y: number) => x + (y - x) * e;
  return {
    scale: mix(a.scale, b.scale),
    yawDeg: mix(a.yawDeg, b.yawDeg),
    offset: [
      mix(a.offset[0], b.offset[0]),
      mix(a.offset[1], b.offset[1]),
      mix(a.offset[2], b.offset[2]),
    ],
  };
}
