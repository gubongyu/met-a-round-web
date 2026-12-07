/**
 * lib/projectorWarp.ts — 투사 코너핀 워핑의 순수 계산부
 *
 * 실물 L자 가벽(벽 2면 + 바닥)에 면별 쿼드 워핑을 거는 데 필요한 값만 둔다. DOM 도
 * three.js 도 모른다 — 렌더는 `lib/projectorWarpPass.ts`, 상태·저장은
 * `lib/useProjectorWarp.ts` 가 맡는다.
 *
 * 좌표계
 *   Pt        정규화 박스 좌표 [0,1]², y 아래로, 원점 좌상단. 보정점·저장값이 이걸 쓴다.
 *   Mat3      행 우선(row-major) 9원소. `applyMat3` 이 w 로 나눠 준다.
 *
 * 쿼드의 네 점은 항상 단위정사각형의 (0,0) (1,0) (1,1) (0,1) 순서에 대응한다 —
 * 소스와 목적이 같은 순서여야 내용이 뒤집히거나 돌아가지 않는다.
 */

export type Pt = [number, number];
export type WarpQuad = [Pt, Pt, Pt, Pt];
/** 행 우선 3×3 — [m00, m01, m02, m10, m11, m12, m20, m21, m22] */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

/** 사영변환 적용 — 동차좌표 w 로 나눈 결과. */
export function applyMat3(m: Mat3, p: Pt): Pt {
  const w = m[6] * p[0] + m[7] * p[1] + m[8];
  return [
    (m[0] * p[0] + m[1] * p[1] + m[2]) / w,
    (m[3] * p[0] + m[4] * p[1] + m[5]) / w,
  ];
}

function mulMat3(a: Mat3, b: Mat3): Mat3 {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
    a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
    a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
    a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
    a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
    a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
    a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
}

function invMat3(m: Mat3): Mat3 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = f * g - d * i;
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  const k = 1 / det;
  return [
    A * k, (c * h - b * i) * k, (b * f - c * e) * k,
    B * k, (a * i - c * g) * k, (c * d - a * f) * k,
    C * k, (b * g - a * h) * k, (a * e - b * d) * k,
  ];
}

/**
 * 단위정사각형 (0,0)(1,0)(1,1)(0,1) → 쿼드. 4점 사영변환의 표준 해법(Heckbert)이다.
 * 쿼드가 평행사변형이면 사영 성분(g, h)이 0 이 되어 아핀 변환으로 떨어진다.
 */
function squareToQuad(q: WarpQuad): Mat3 {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx3 = x0 - x1 + x2 - x3;
  const dy3 = y0 - y1 + y2 - y3;
  if (Math.abs(dx3) < 1e-12 && Math.abs(dy3) < 1e-12) {
    return [x1 - x0, x2 - x1, x0, y1 - y0, y2 - y1, y0, 0, 0, 1];
  }
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den;
  const h = (dx1 * dy3 - dx3 * dy1) / den;
  return [
    x1 - x0 + g * x1, x3 - x0 + h * x3, x0,
    y1 - y0 + g * y1, y3 - y0 + h * y3, y0,
    g, h, 1,
  ];
}

/**
 * dst 위의 점을 src 위의 점으로 보내는 호모그래피.
 *
 * 프래그먼트 셰이더는 "이 출력 픽셀이 소스의 어디인가"를 물으므로 방향이 목적→소스다.
 * 단위정사각형을 경유한다: dst → 단위정사각형 → src.
 *
 * 전제조건: dst, src 모두 넓이가 0 이 아닌 비퇴화 쿼드여야 한다 — 점이 겹치거나 세
 * 점 이상이 한 직선 위에 있으면 안 된다. 퇴화 쿼드를 넣으면 원소가 무한대이거나
 * NaN 인 행렬이 나온다 — 이 함수는 검증하지 않으니 호출자가 판별해서 처리한다.
 */
export function homography(dst: WarpQuad, src: WarpQuad): Mat3 {
  return mulMat3(squareToQuad(src), invMat3(squareToQuad(dst)));
}

// ── 보정점 7개 ─────────────────────────────────────────────────────────────

/**
 * 실물 L자 가벽에서 **보이는 코너 7개**. 아이소 실루엣 육각형의 바깥 6점 + 중심 1점이
 * 여기에 일대일로 대응한다.
 *
 *            cornerTop
 *       leftTop ╱│╲ rightTop
 *              │ │ │
 *   leftBottom ─┼─ rightBottom      ← 중심이 cornerInner
 *              ╲ │ ╱
 *             floorFront
 *
 * cornerInner 는 두 벽과 바닥이 만나는 안쪽 모서리다(정육면체에서 가장 먼 꼭짓점).
 */
export type WarpPoints = {
  cornerTop: Pt;
  leftTop: Pt;
  leftBottom: Pt;
  cornerInner: Pt;
  rightBottom: Pt;
  rightTop: Pt;
  floorFront: Pt;
};

/**
 * 보정 모드에서 `1`~`7` 키가 고르는 순서. 시계방향이 아니라 면별로 묶여 있다 —
 * 왼쪽 벽 점들(cornerTop, leftTop, leftBottom) → 중심(cornerInner) →
 * 오른쪽 벽 점들(rightBottom, rightTop) → 바닥(floorFront).
 */
export const WARP_KEYS = [
  "cornerTop",
  "leftTop",
  "leftBottom",
  "cornerInner",
  "rightBottom",
  "rightTop",
  "floorFront",
] as const satisfies readonly (keyof WarpPoints)[];

export type WarpKey = (typeof WARP_KEYS)[number];

/** 면 3장의 순서 — 소스 쿼드도 반드시 이 순서로 준다. */
export const WARP_FACES = ["left", "right", "floor"] as const;

/**
 * 7점 → 면 3장. 각 면의 네 점은 단위정사각형 (0,0)(1,0)(1,1)(0,1) 순서다.
 * 인접 면이 같은 점 객체를 공유하므로 면 사이에 틈·겹침이 생길 수 없다.
 */
export function warpQuads(p: WarpPoints): [WarpQuad, WarpQuad, WarpQuad] {
  return [
    [p.cornerTop, p.leftTop, p.leftBottom, p.cornerInner], // 왼쪽 벽
    [p.cornerTop, p.cornerInner, p.rightBottom, p.rightTop], // 오른쪽 벽
    [p.cornerInner, p.leftBottom, p.floorFront, p.rightBottom], // 바닥
  ];
}

/** 안전 영역 — `lib/projector.ts` 의 SAFE 와 같은 값이다. */
const SAFE = 0.9;

/**
 * 리셋 기준 — 출력 비율의 안전영역 90% 에 꽉 찬 이상적 정육각형.
 *
 * 박스가 정사각형이 아니므로 물리 단위(높이 1, 너비 `ratio`)에서 외접원 반지름 R 을 잡고
 * 마지막에 u 만 `ratio` 로 나눠 정규화한다. 육각형은 세로 2R, 가로 √3R 이다.
 */
export function defaultWarpPoints(ratio: number): WarpPoints {
  const R = Math.min((SAFE * 1) / 2, (SAFE * ratio) / Math.sqrt(3));
  const hx = (Math.sqrt(3) / 2) * R;
  const cx = ratio / 2;
  const cy = 0.5;
  const pt = (x: number, y: number): Pt => [x / ratio, y];
  return {
    cornerTop: pt(cx, cy - R),
    leftTop: pt(cx - hx, cy - R / 2),
    leftBottom: pt(cx - hx, cy + R / 2),
    cornerInner: pt(cx, cy),
    rightBottom: pt(cx + hx, cy + R / 2),
    rightTop: pt(cx + hx, cy - R / 2),
    floorFront: pt(cx, cy + R),
  };
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * 점 하나를 민다. 델타는 **정규화 단위**다 — 픽셀로 밀고 싶으면 부르는 쪽에서
 * `dx / boxWidthPx`, `dy / boxHeightPx` 로 바꿔서 준다. 원본은 건드리지 않는다.
 *
 * 클램프는 축마다 따로 걸린다 — 대각선으로 밀다가 모서리를 지나면 점이 박스
 * 가장자리를 타고 미끄러지지, 그 자리에서 멈추지 않는다. 드래그 UI에서 원하는
 * 동작이라 의도적이다.
 */
export function nudge(p: WarpPoints, key: WarpKey, du: number, dv: number): WarpPoints {
  return { ...p, [key]: [clamp01(p[key][0] + du), clamp01(p[key][1] + dv)] as Pt };
}

// ── 저장값 ────────────────────────────────────────────────────────────────

/** localStorage 키 — 두 투사 페이지가 한 벌을 공유한다. */
export const WARP_STORAGE_KEY = "metaround-projector-warp";
const WARP_VERSION = 1;

export function serializeWarp(p: WarpPoints): string {
  return JSON.stringify({ version: WARP_VERSION, points: p });
}

/**
 * 저장값을 읽는다 — 모양이 안 맞으면 `null` 이고, 기본값을 쓸지는 부르는 쪽이 정한다.
 *
 * 한 점이라도 어긋나면 통째로 버린다. 반쯤 맞은 보정은 안 맞은 것보다 나쁘다.
 *
 * 범위를 벗어난 좌표는 clamp 하지 않고 거부한다. 저장은 항상 `nudge` 를 거치고
 * `nudge` 가 이미 clamp 하므로, 박스 밖 좌표가 저장돼 있다는 건 데이터가 깨졌거나
 * 손으로 잘못 편집했다는 뜻이다.
 */
export function parseWarpOrNull(raw: string | null): WarpPoints | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as { version?: number; points?: Record<string, unknown> };
    if (data.version !== WARP_VERSION || !data.points) return null;
    const out = {} as WarpPoints;
    for (const k of WARP_KEYS) {
      const v = data.points[k];
      if (!Array.isArray(v) || v.length !== 2) return null;
      const [x, y] = v as [unknown, unknown];
      if (typeof x !== "number" || typeof y !== "number") return null;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      if (x < 0 || x > 1 || y < 0 || y > 1) return null;
      out[k] = [x, y];
    }
    return out;
  } catch {
    return null;
  }
}

/** 저장값이 쓸 만하면 그것, 아니면 그 비율의 기본 정육각형. */
export function parseWarp(raw: string | null, ratio: number): WarpPoints {
  return parseWarpOrNull(raw) ?? defaultWarpPoints(ratio);
}
