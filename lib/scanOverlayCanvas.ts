/**
 * lib/scanOverlayCanvas.ts — 코너·엣지 오버레이를 캔버스에 굽는다
 *
 * `components/ScanOverlay.tsx` 가 SVG 로 그리는 것과 똑같은 그림을 2D 캔버스에 그린다.
 * 투사 모드의 stage 1 은 사진 평면의 텍스처를 이 캔버스로 바꿔 끼우는 식으로 오버레이를
 * 보여주므로(평면 위에 DOM 을 겹칠 수 없다), 두 곳의 규칙이 어긋나면 같은 추정 결과가
 * 화면마다 달라 보인다. 색·두께·순서를 여기서 한 번 더 정의하되 수치는 전부
 * "폭 1000 기준"으로 두고 `strokeScale` 로 환산한다.
 */
import { SCAN_EDGE_PAIRS, type ScanView } from "@/lib/roomScan";

/** ScanOverlay 의 viewBox 폭 — 모든 선 두께·반지름이 이 폭을 기준으로 적힌 값이다. */
export const OVERLAY_REF_W = 1000;

/** 정규화 좌표(0~1) → 캔버스 픽셀. */
export function toPx(u: number, v: number, w: number, h: number): [number, number] {
  return [u * w, v * h];
}

/** 폭 1000 기준 치수를 실제 캔버스 폭으로 환산하는 배율. */
export function strokeScale(w: number): number {
  return w / OVERLAY_REF_W;
}

/** ScanOverlay 와 공유하는 색·두께 (폭 1000 기준). */
export const OVERLAY_STYLE = {
  haloColor: "rgba(0,0,0,0.55)",
  edgeColor: "#00c6ff",
  edgeHaloWidth: 6,
  edgeWidth: 3,
  windowColor: "#ffd400",
  windowFill: "rgba(255,212,0,0.16)",
  windowHaloWidth: 7,
  windowWidth: 3,
  dotHaloColor: "rgba(0,0,0,0.45)",
  dotHaloRadius: 9,
  dotHaloWidth: 3,
  dotRadius: 7,
  dotFill: "#fff",
  dotStroke: "#1428a0",
  dotStrokeWidth: 3.5,
} as const;

/**
 * 사진 위에 벽선·창·코너 점을 그린다. 사진은 호출부가 먼저 `drawImage` 로 깔아 둔다.
 * 애니메이션(scan-line/scan-dot 지연 등장)은 굽는 텍스처에 의미가 없어 뺀다.
 */
export function drawScanOverlay(
  ctx: CanvasRenderingContext2D,
  view: ScanView,
  w: number,
  h: number,
): void {
  const s = strokeScale(w);
  const S = OVERLAY_STYLE;
  const pts = view.points;

  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // 1. 벽 경계선 — 검정 halo 를 깔고 시안 선을 얹는다.
  for (const [a, b] of SCAN_EDGE_PAIRS) {
    const p = pts[a];
    const q = pts[b];
    if (!p || !q) continue; // 카메라 뒤 코너를 잇는 벽선은 이 사진에 없다
    const [x1, y1] = toPx(p.u, p.v, w, h);
    const [x2, y2] = toPx(q.u, q.v, w, h);
    for (const [color, width] of [
      [S.haloColor, S.edgeHaloWidth],
      [S.edgeColor, S.edgeWidth],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = color;
      ctx.lineWidth = width * s;
      ctx.stroke();
    }
  }

  // 2. 창 — 노란 사각형 + 옅은 채움.
  for (const quad of view.windows) {
    if (!quad) continue;
    const path = () => {
      ctx.beginPath();
      quad.forEach((q, i) => {
        const [x, y] = toPx(q.u, q.v, w, h);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
    };
    path();
    ctx.strokeStyle = S.haloColor;
    ctx.lineWidth = S.windowHaloWidth * s;
    ctx.stroke();
    path();
    ctx.fillStyle = S.windowFill;
    ctx.fill();
    ctx.strokeStyle = S.windowColor;
    ctx.lineWidth = S.windowWidth * s;
    ctx.stroke();
  }

  // 3. 코너 점 — 바깥 검정 링 + 흰 원(남색 테두리).
  for (const p of pts) {
    if (!p) continue;
    const [cx, cy] = toPx(p.u, p.v, w, h);
    ctx.beginPath();
    ctx.arc(cx, cy, S.dotHaloRadius * s, 0, Math.PI * 2);
    ctx.strokeStyle = S.dotHaloColor;
    ctx.lineWidth = S.dotHaloWidth * s;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, S.dotRadius * s, 0, Math.PI * 2);
    ctx.fillStyle = S.dotFill;
    ctx.fill();
    ctx.strokeStyle = S.dotStroke;
    ctx.lineWidth = S.dotStrokeWidth * s;
    ctx.stroke();
  }
}
