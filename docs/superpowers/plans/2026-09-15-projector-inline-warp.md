# 투사 페이지 내장 코너핀 워핑 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** MadMapper 같은 외부 매핑 소프트웨어 없이, 브라우저 안에서 면별 쿼드 워핑을 걸어 실물 L자 가벽(벽 2면 + 바닥) 세 면에 밀착 투사한다.

**Architecture:** 씬을 `WebGLRenderTarget` 에 한 번 그린 뒤, 면마다 호모그래피(`mat3`)를 먹인 쿼드 3장으로 화면에 다시 그린다. 소스 쿼드(렌더 결과에서 세 면이 찍힌 자리)는 각 씬이 자기 카메라로 매 프레임 계산하고, 목적 쿼드(실물 세 면의 화면상 위치)는 7개 보정점으로 두 투사 페이지가 localStorage 한 벌을 공유한다. 보정 UI는 `ProjectorShell` 안의 SVG 오버레이라 두 페이지가 자동으로 얻는다.

**Tech Stack:** TypeScript · three.js (raw + @react-three/fiber) · React context · Vitest (`environment: node`, `lib/**/*.test.ts` 만 수집)

**설계 문서:** `docs/superpowers/specs/2026-09-15-projector-inline-warp-design.md`

---

## 사전 지식 (이 코드베이스를 모른다고 가정)

**좌표계 세 가지가 섞인다. 헷갈리면 전부 틀어진다.**

| 이름 | 범위 | 원점 | 쓰는 곳 |
|---|---|---|---|
| 정규화 박스 좌표 (`Pt`) | `[0,1] × [0,1]`, y 아래로 | 좌상단 | 보정점 7개, localStorage, SVG 오버레이 |
| NDC | `[-1,1] × [-1,1]`, y 위로 | 중앙 | `THREE.Vector3.project()` 결과, 워핑 쿼드의 정점 |
| 텍스처 uv | `[0,1] × [0,1]`, y 위로 | 좌하단 | 렌더타깃 샘플링 |

변환: `ndc.x = u*2-1`, `ndc.y = 1-v*2` / `uv.x = (ndc.x+1)/2`, `uv.y = (ndc.y+1)/2`

**출력 박스는 정사각형이 아니다.** `ProjectorShell` 이 비율 고정 박스(`fitBox`)를 만들고, 정규화 좌표는 그 박스의 0~1 이다. 그래서 "정육각형인가" 같은 판정은 u 에 `ratio` 를 곱해 물리 단위로 되돌린 뒤에 해야 한다.

**기준 정육면체와 카메라.** `/projector/pipeline` 은 `[-1,1] × [0,2] × [-1,1]` 정육면체를 `BASE_YAW = 45°`, 고도 `ISO_ELEV_DEG = 35.264°` 직교 카메라로 본다. 카메라는 `(+x, +y, +z)` 쪽에 서므로 **먼 수직 모서리는 `x=-1, z=-1`** 이고, 화면 오른쪽 방향은 대략 `(+x, -z)` 다. 따라서:

- **왼쪽 벽 = 평면 `x = -1`** (바깥 모서리가 `z = +1` 쪽)
- **오른쪽 벽 = 평면 `z = -1`** (바깥 모서리가 `x = +1` 쪽)

**테스트 환경.** `vitest.config.ts` 는 `environment: "node"` 이고 `include: ["lib/**/*.test.ts"]` 다. **`localStorage` 도 `window` 도 없고, `components/` 는 아예 수집되지 않는다.** 그래서 순수 계산만 `lib/` 에 두고 테스트하며, 스토리지 접근은 훅이 맡고 단위 테스트하지 않는다.

**명령.**
- 테스트: `npx vitest run lib/projectorWarp.test.ts`
- 타입 검사: `npm run lint` (= `tsc --noEmit`)
- 전체 테스트: `npm test`

---

## File Structure

| 파일 | 책임 |
|---|---|
| `lib/projectorWarp.ts` (신규) | 순수 계산 — mat3, 호모그래피, 7점 ↔ 쿼드 3장, 기본값, 직렬화. DOM·three.js 의존 없음 |
| `lib/projectorWarp.test.ts` (신규) | 위의 단위 테스트 |
| `lib/projectorWarpPass.ts` (신규) | three.js 렌더 부품 — 렌더타깃 + 쿼드 3장 + 셰이더. R3F 비의존 |
| `lib/useProjectorWarp.ts` (신규) | 보정 상태 훅 + React context. localStorage 와 키 리스너가 여기 산다 |
| `components/ProjectorWarpEditor.tsx` (신규) | 보정 모드 SVG 오버레이 — 7점 핸들·면 외곽선·HUD |
| `components/ProjectorShell.tsx` (수정) | context provider + 에디터 렌더 |
| `components/PipelineProjectorScene.tsx` (수정) | 워핑 패스 연결 (raw three.js) |
| `components/ProjectorScene.tsx` (수정) | 워핑 패스 연결 (R3F) + 방의 먼 세 면 → 소스 쿼드 |
| `lib/pipelineProjector.ts` · `lib/projectorRemote.ts` (수정) | `zoom` 명령 제거 |
| `components/PipelineRemotePanel.tsx` · `components/RemotePanel.tsx` (수정) | 배율 버튼 제거 |
| `README.md` 외 머리말 (수정) | 매핑 소프트웨어 전제 문구 정리 |

---

## Task 1: 호모그래피 수학

**Files:**
- Create: `lib/projectorWarp.ts`
- Test: `lib/projectorWarp.test.ts`

- [ ] **Step 1: 실패하는 테스트를 쓴다**

`lib/projectorWarp.test.ts` 를 새로 만든다:

```ts
import { describe, expect, it } from "vitest";
import { applyMat3, homography, type WarpQuad } from "@/lib/projectorWarp";

/** 두 점이 같은지 — 부동소수 오차를 허용한다. */
function expectPt(got: [number, number], want: [number, number], eps = 1e-9) {
  expect(got[0]).toBeCloseTo(want[0], 9);
  expect(got[1]).toBeCloseTo(want[1], 9);
  void eps;
}

const UNIT: WarpQuad = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

describe("homography — dst 쿼드를 src 쿼드로 보내는 사영변환", () => {
  it("네 꼭짓점이 정확히 대응점으로 간다", () => {
    const dst: WarpQuad = [
      [0.1, 0.2],
      [0.9, 0.1],
      [0.8, 0.95],
      [0.15, 0.9],
    ];
    const src: WarpQuad = [
      [0.2, 0.25],
      [0.7, 0.2],
      [0.75, 0.8],
      [0.3, 0.85],
    ];
    const H = homography(dst, src);
    for (let i = 0; i < 4; i++) expectPt(applyMat3(H, dst[i]), src[i]);
  });

  it("dst 와 src 가 같으면 항등이다", () => {
    const H = homography(UNIT, UNIT);
    expectPt(applyMat3(H, [0.37, 0.62]), [0.37, 0.62]);
  });

  it("사다리꼴은 원근 보간이다 — 중점이 선형 보간과 다른 자리로 간다", () => {
    // 아래로 갈수록 좁아지는 사다리꼴 위에 정사각형(단위 좌표)을 투사하면, 정사각형의
    // 세로 중점은 사다리꼴에서 0.5 보다 아래(값이 큰 쪽) — 좁아지는 쪽으로 쏠린다.
    const trap: WarpQuad = [
      [0, 0],
      [1, 0],
      [0.75, 1],
      [0.25, 1],
    ];
    const H = homography(UNIT, trap);
    const mid = applyMat3(H, [0.5, 0.5]);
    expect(mid[0]).toBeCloseTo(0.5, 9);
    expect(mid[1]).toBeGreaterThan(0.55);
  });
});
```

- [ ] **Step 2: 실패를 확인한다**

Run: `npx vitest run lib/projectorWarp.test.ts`
Expected: FAIL — `Failed to resolve import "@/lib/projectorWarp"`

- [ ] **Step 3: 최소 구현을 쓴다**

`lib/projectorWarp.ts` 를 새로 만든다:

```ts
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
  const out = new Array(9) as Mat3;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
    }
  }
  return out;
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
 */
export function homography(dst: WarpQuad, src: WarpQuad): Mat3 {
  return mulMat3(squareToQuad(src), invMat3(squareToQuad(dst)));
}
```

- [ ] **Step 4: 통과를 확인한다**

Run: `npx vitest run lib/projectorWarp.test.ts`
Expected: PASS — 3 tests

- [ ] **Step 5: 커밋**

```bash
git add lib/projectorWarp.ts lib/projectorWarp.test.ts
git commit -m "feat(projector): 면별 워핑에 쓸 호모그래피를 푼다"
```

---

## Task 2: 보정점 7개 — 쿼드 3장·기본값·이동·직렬화

**Files:**
- Modify: `lib/projectorWarp.ts` (Task 1 에서 만든 파일 끝에 덧붙인다)
- Test: `lib/projectorWarp.test.ts` (덧붙인다)

- [ ] **Step 1: 실패하는 테스트를 쓴다**

`lib/projectorWarp.test.ts` 의 import 문을 아래로 **교체**하고, 파일 끝에 describe 블록들을 덧붙인다:

```ts
import { describe, expect, it } from "vitest";
import {
  applyMat3,
  defaultWarpPoints,
  homography,
  nudge,
  parseWarp,
  serializeWarp,
  WARP_KEYS,
  warpQuads,
  type WarpPoints,
  type WarpQuad,
} from "@/lib/projectorWarp";
```

```ts
describe("warpQuads — 7점에서 면 3장", () => {
  const p = defaultWarpPoints(16 / 10);

  it("면 3장이 나온다", () => {
    expect(warpQuads(p)).toHaveLength(3);
  });

  it("왼쪽 벽과 바닥이 공유하는 모서리는 좌표까지 같다", () => {
    const [left, , floor] = warpQuads(p);
    // 왼쪽 벽 = [cornerTop, leftTop, leftBottom, cornerInner]
    // 바닥    = [cornerInner, leftBottom, floorFront, rightBottom]
    expect(left[2]).toEqual(floor[1]); // leftBottom
    expect(left[3]).toEqual(floor[0]); // cornerInner
  });

  it("오른쪽 벽과 바닥이 공유하는 모서리도 좌표까지 같다", () => {
    const [, right, floor] = warpQuads(p);
    // 오른쪽 벽 = [cornerTop, cornerInner, rightBottom, rightTop]
    expect(right[1]).toEqual(floor[0]); // cornerInner
    expect(right[2]).toEqual(floor[3]); // rightBottom
  });

  it("두 벽이 공유하는 수직 모서리도 좌표까지 같다", () => {
    const [left, right] = warpQuads(p);
    expect(left[0]).toEqual(right[0]); // cornerTop
    expect(left[3]).toEqual(right[1]); // cornerInner
  });
});

describe("defaultWarpPoints — 안전영역에 꽉 찬 정육각형", () => {
  const ratio = 16 / 10;
  const p = defaultWarpPoints(ratio);
  /** 정규화 u 를 물리 폭으로 되돌린다 — 박스가 정사각형이 아니다. */
  const px = (q: [number, number]): [number, number] => [q[0] * ratio, q[1]];

  it("세로로 안전영역 90% 를 채운다", () => {
    expect(p.floorFront[1] - p.cornerTop[1]).toBeCloseTo(0.9, 9);
  });

  it("가로:세로 = √3:2 인 정육각형이다", () => {
    const w = px(p.rightTop)[0] - px(p.leftTop)[0];
    const h = p.floorFront[1] - p.cornerTop[1];
    expect(w / h).toBeCloseTo(Math.sqrt(3) / 2, 9);
  });

  it("안쪽 모서리가 박스 중앙이다", () => {
    expect(p.cornerInner[0]).toBeCloseTo(0.5, 9);
    expect(p.cornerInner[1]).toBeCloseTo(0.5, 9);
  });

  it("모든 점이 박스 안에 있다", () => {
    for (const k of WARP_KEYS) {
      expect(p[k][0]).toBeGreaterThanOrEqual(0);
      expect(p[k][0]).toBeLessThanOrEqual(1);
      expect(p[k][1]).toBeGreaterThanOrEqual(0);
      expect(p[k][1]).toBeLessThanOrEqual(1);
    }
  });

  // 구속이 바뀌는 지점은 ratio = √3/2 ≈ 0.866 이다. 프리셋(16:10 · 16:9 · 4:3)은
  // 전부 가로가 길어 세로가 구속하므로, 이 가지는 세로로 세운 출력에서만 나온다.
  it("세로로 긴 비율에서는 가로가 구속한다", () => {
    const tall = 3 / 4;
    const q = defaultWarpPoints(tall);
    expect((q.rightTop[0] - q.leftTop[0]) * tall).toBeCloseTo(0.9 * tall, 9);
    expect(q.floorFront[1] - q.cornerTop[1]).toBeLessThan(0.9);
  });
});

describe("nudge — 점 하나를 민다", () => {
  const p = defaultWarpPoints(16 / 10);

  it("선택한 점만 움직인다", () => {
    const moved = nudge(p, "leftBottom", 0.01, -0.02);
    expect(moved.leftBottom[0]).toBeCloseTo(p.leftBottom[0] + 0.01, 9);
    expect(moved.leftBottom[1]).toBeCloseTo(p.leftBottom[1] - 0.02, 9);
    expect(moved.cornerTop).toEqual(p.cornerTop);
  });

  it("박스 밖으로는 안 나간다", () => {
    const moved = nudge(p, "floorFront", 0, 99);
    expect(moved.floorFront[1]).toBe(1);
  });

  it("원본을 건드리지 않는다", () => {
    const before = p.leftBottom[0];
    nudge(p, "leftBottom", 0.01, 0);
    expect(p.leftBottom[0]).toBe(before);
  });
});

describe("parseWarp / serializeWarp — 저장값 왕복", () => {
  const ratio = 16 / 10;
  const p = nudge(defaultWarpPoints(ratio), "rightBottom", 0.03, 0.02);

  it("왕복하면 같은 값이다", () => {
    expect(parseWarp(serializeWarp(p), ratio)).toEqual(p);
  });

  it("null 이면 기본값이다", () => {
    expect(parseWarp(null, ratio)).toEqual(defaultWarpPoints(ratio));
  });

  it("깨진 JSON 이면 기본값이다", () => {
    expect(parseWarp("{{{", ratio)).toEqual(defaultWarpPoints(ratio));
  });

  it("버전이 다르면 기본값이다", () => {
    const bad = JSON.stringify({ version: 99, points: p });
    expect(parseWarp(bad, ratio)).toEqual(defaultWarpPoints(ratio));
  });

  it("점이 하나라도 빠지면 기본값이다", () => {
    const partial = JSON.parse(serializeWarp(p)) as { points: Partial<WarpPoints> };
    delete partial.points.floorFront;
    expect(parseWarp(JSON.stringify(partial), ratio)).toEqual(defaultWarpPoints(ratio));
  });
});
```

- [ ] **Step 2: 실패를 확인한다**

Run: `npx vitest run lib/projectorWarp.test.ts`
Expected: FAIL — `defaultWarpPoints is not a function` 외 다수

- [ ] **Step 3: 구현을 덧붙인다**

`lib/projectorWarp.ts` 끝에 덧붙인다:

```ts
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

/** 보정 모드에서 `1`~`7` 키가 고르는 순서. 화면 위에서 시계방향, 마지막이 중심 아래. */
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

/** 한 점이라도 모양이 안 맞으면 전체를 기본값으로 떨어뜨린다 — 반쯤 맞은 보정은 더 나쁘다. */
export function parseWarp(raw: string | null, ratio: number): WarpPoints {
  const fallback = defaultWarpPoints(ratio);
  if (!raw) return fallback;
  try {
    const data = JSON.parse(raw) as { version?: number; points?: Record<string, unknown> };
    if (data.version !== WARP_VERSION || !data.points) return fallback;
    const out = {} as WarpPoints;
    for (const k of WARP_KEYS) {
      const v = data.points[k];
      if (!Array.isArray(v) || v.length !== 2) return fallback;
      const [x, y] = v as [unknown, unknown];
      if (typeof x !== "number" || typeof y !== "number") return fallback;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return fallback;
      // 범위를 벗어난 좌표는 clamp 하지 않고 거부한다 — 저장은 항상 nudge 를 거치고
      // nudge 가 이미 clamp 하므로, 박스 밖 좌표는 데이터가 깨졌다는 뜻이다.
      if (x < 0 || x > 1 || y < 0 || y > 1) return fallback;
      out[k] = [x, y];
    }
    return out;
  } catch {
    return fallback;
  }
}
```

- [ ] **Step 4: 통과를 확인한다**

Run: `npx vitest run lib/projectorWarp.test.ts`
Expected: PASS — 20 tests

- [ ] **Step 5: 타입 검사**

Run: `npm run lint`
Expected: 출력 없음(성공)

- [ ] **Step 6: 커밋**

```bash
git add lib/projectorWarp.ts lib/projectorWarp.test.ts
git commit -m "feat(projector): 보정점 7개로 면 3장을 만들고 저장한다"
```

---

## Task 3: 워핑 렌더 패스

**Files:**
- Create: `lib/projectorWarpPass.ts`

단위 테스트하지 않는다 — WebGL 컨텍스트가 필요하고, vitest 는 `environment: node` 다. Task 7 에서 실제 브라우저로 확인한다.

- [ ] **Step 1: 파일을 만든다**

`lib/projectorWarpPass.ts`:

```ts
import * as THREE from "three";
import { homography, warpQuads, type Mat3, type WarpPoints, type WarpQuad } from "@/lib/projectorWarp";

/**
 * lib/projectorWarpPass.ts — 면별 코너핀 워핑 렌더 패스
 *
 * 씬을 렌더타깃에 한 번 그린 뒤, 면마다 호모그래피를 먹인 쿼드 3장으로 화면에 다시
 * 그린다. 이걸로 매핑 소프트웨어(MadMapper) 없이 실물 L자 가벽 세 면에 밀착시킨다.
 *
 * 쿼드 밖은 프래그먼트가 `discard` 되므로 **마스킹이 공짜로 따라온다** — 가벽 밖으로
 * 새는 빛이 검정으로 잘린다.
 *
 * 부르는 쪽이 줄 것은 소스 쿼드 3장뿐이다. 소스 쿼드는 "이 씬에서 실물 세 면 노릇을
 * 하는 3개 면이 렌더 결과의 어디에 찍혔나"이고, 씬마다 다르므로 씬이 계산한다
 * (`worldQuadToNdc` 를 쓰면 된다). 순서는 `WARP_FACES` 와 같은 [왼쪽 벽, 오른쪽 벽, 바닥].
 */

const VERT = /* glsl */ `
  varying vec2 vNdc;
  void main() {
    vNdc = position.xy;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uTex;
  uniform mat3 uH;
  varying vec2 vNdc;
  void main() {
    vec3 p = uH * vec3(vNdc, 1.0);
    vec2 uv = p.xy / p.z;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
    gl_FragColor = texture2D(uTex, uv);
  }
`;

/** 월드 좌표 네 점을 카메라로 투영해 NDC 쿼드로. 씬이 소스 쿼드를 만들 때 쓴다. */
export function worldQuadToNdc(
  quad: readonly (readonly number[])[],
  camera: THREE.Camera,
): WarpQuad {
  const v = new THREE.Vector3();
  return quad.map((p) => {
    v.set(p[0], p[1], p[2]).project(camera);
    return [v.x, v.y];
  }) as WarpQuad;
}

/** NDC 쿼드 → 텍스처 uv 쿼드. NDC 는 [-1,1] y 위, uv 는 [0,1] y 위라 스케일만 다르다. */
function ndcToUv(q: WarpQuad): WarpQuad {
  return q.map(([x, y]) => [(x + 1) / 2, (y + 1) / 2]) as WarpQuad;
}

/** 정규화 박스 좌표(y 아래) → NDC(y 위). */
function boxToNdc(q: WarpQuad): WarpQuad {
  return q.map(([u, v]) => [u * 2 - 1, 1 - v * 2]) as WarpQuad;
}

function toMatrix3(m: Mat3): THREE.Matrix3 {
  // Matrix3.set 은 행 우선 인자를 받는다 — Mat3 와 순서가 같다.
  return new THREE.Matrix3().set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]);
}

export type WarpPass = {
  /** 씬을 렌더타깃에 그린 뒤 워핑해서 화면에 낸다. */
  render(scene: THREE.Scene, camera: THREE.Camera, src: [WarpQuad, WarpQuad, WarpQuad], dst: WarpPoints): void;
  setSize(w: number, h: number): void;
  dispose(): void;
};

export function createWarpPass(renderer: THREE.WebGLRenderer): WarpPass {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });

  const quadScene = new THREE.Scene();
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const faces = [0, 1, 2].map(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: target.texture }, uH: { value: new THREE.Matrix3() } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; // 정점을 NDC 로 직접 쓰므로 컬링 계산이 무의미하다
    quadScene.add(mesh);
    return { geo, mat, mesh };
  });

  return {
    setSize(w, h) {
      target.setSize(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
    },

    render(scene, camera, src, dst) {
      // autoClear 는 소비자의 렌더러 것이라 값을 믿으면 안 된다 — 꺼져 있으면 discard 된
      // 마스킹 영역에 이전 프레임이 남아 실물 벽에 번진다. 그래서 직접 지운다.
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.clear();

      const dstQuads = warpQuads(dst);
      for (let i = 0; i < 3; i++) {
        const d = boxToNdc(dstQuads[i]);
        const s = ndcToUv(src[i]);
        const pos = faces[i].geo.getAttribute("position") as THREE.BufferAttribute;
        for (let k = 0; k < 4; k++) pos.setXYZ(k, d[k][0], d[k][1], 0);
        pos.needsUpdate = true;
        (faces[i].mat.uniforms.uH.value as THREE.Matrix3).copy(toMatrix3(homography(d, s)));
      }

      renderer.render(quadScene, quadCamera);
    },

    dispose() {
      for (const f of faces) {
        f.geo.dispose();
        f.mat.dispose();
      }
      target.dispose();
    },
  };
}
```

- [ ] **Step 2: 타입 검사**

Run: `npm run lint`
Expected: 출력 없음(성공)

- [ ] **Step 3: 커밋**

```bash
git add lib/projectorWarpPass.ts
git commit -m "feat(projector): 면 3장을 호모그래피로 워핑하는 렌더 패스를 만든다"
```

---

## Task 4: 보정 상태 훅과 context

**Files:**
- Create: `lib/useProjectorWarp.ts`

- [ ] **Step 1: 파일을 만든다**

```ts
"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  defaultWarpPoints,
  nudge,
  parseWarp,
  serializeWarp,
  WARP_KEYS,
  WARP_STORAGE_KEY,
  type WarpKey,
  type WarpPoints,
} from "@/lib/projectorWarp";

/**
 * lib/useProjectorWarp.ts — 투사 코너핀 보정의 상태·키·저장
 *
 * 보정값은 콘텐츠가 아니라 **실물 세팅(프로젝터 위치 + 가벽)**의 속성이라, 두 투사
 * 페이지가 localStorage 한 벌을 공유한다.
 *
 * 로드는 절대 되쓰지 않는다. 저장은 `commit` 을 지나는 변경에만 일어난다.
 *
 * 투사 중이 아닐 때 이 리스너는 아무것도 하지 않는다 — 안 보이는 보정 모드가 페이지 키를
 * 삼키면 원인을 찾을 수 없다.
 *
 * 키 리스너는 **캡처 단계**에 붙고, 보정 모드에서는 `stopImmediatePropagation()` 으로
 * 페이지의 기존 window 리스너(버블 단계)를 전부 막는다. 그래서 `←→`(t 이동)·`0`(처음
 * 으로)·`[ ]`(카메라)와 섞이지 않고, 페이지 쪽 키 핸들러는 손댈 필요가 없다.
 */

export type ProjectorWarp = {
  points: WarpPoints;
  editing: boolean;
  selected: WarpKey;
  setPoints: (p: WarpPoints) => void;
  select: (k: WarpKey) => void;
};

/** 보정값을 씬에게 내려 주는 통로 — `ProjectorShell` 이 provider 다. */
export const ProjectorWarpContext = createContext<WarpPoints | null>(null);

/** 씬에서 쓴다. provider 밖이면 null 이고, 그때는 워핑 없이 그대로 그린다. */
export function useWarpPoints(): WarpPoints | null {
  return useContext(ProjectorWarpContext);
}

/** 미세조정 한 번에 움직이는 픽셀 (Shift 는 10배). */
const NUDGE_PX = 1;
const NUDGE_COARSE = 10;

export function useProjectorWarp<T extends HTMLElement>(
  ratio: number,
  boxRef: React.RefObject<T | null>,
  active: boolean, // 투사 중일 때만 보정이 산다 — 꺼져 있으면 리스너가 완전히 무력하다
): ProjectorWarp {
  const [points, setPoints] = useState<WarpPoints>(() => defaultWarpPoints(ratio));
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<WarpKey>("cornerInner");

  // 저장값은 클라이언트에서만 읽는다 (서버 렌더에는 localStorage 가 없다).
  const didLoad = useRef(false);
  useEffect(() => {
    if (didLoad.current) return;
    didLoad.current = true;
    setPoints(parseWarp(window.localStorage.getItem(WARP_STORAGE_KEY), ratio));
  }, [ratio]);

  /**
   * 상태를 바꾸면서 저장까지 한다 — 저장은 "상태가 있다"가 아니라 "사람이 움직였다"의
   * 결과다. `[points]` 에 매단 effect 로 저장하면, 마운트 때 로드 effect 가 같은 커밋에서
   * didLoad 를 먼저 열어 버려 아직 안 바뀐 기본값이 저장값을 덮어쓴다.
   */
  const commit = useCallback((p: WarpPoints) => {
    setPoints(p);
    try {
      window.localStorage.setItem(WARP_STORAGE_KEY, serializeWarp(p));
    } catch {
      // 사파리 시크릿 모드 등 저장이 막힌 환경 — 이번 세션에서만 쓰고 넘어간다.
    }
  }, []);

  const stateRef = useRef({ editing, selected, points, ratio });
  stateRef.current = { editing, selected, points, ratio };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const cur = stateRef.current;

      if (e.key === "k" || e.key === "K") {
        e.stopImmediatePropagation();
        e.preventDefault();
        setEditing((v) => !v);
        return;
      }
      if (!cur.editing) return;

      // 보정 모드에서는 이 리스너가 키를 전부 삼킨다.
      e.stopImmediatePropagation();
      e.preventDefault();

      if (e.key === "Escape") {
        setEditing(false);
        return;
      }
      const num = Number(e.key);
      if (Number.isInteger(num) && num >= 1 && num <= 7) {
        setSelected(WARP_KEYS[num - 1]);
        return;
      }
      if (e.key === "0") {
        commit(
          e.shiftKey
            ? defaultWarpPoints(cur.ratio)
            : { ...cur.points, [cur.selected]: defaultWarpPoints(cur.ratio)[cur.selected] },
        );
        return;
      }
      if (e.key === "c" || e.key === "C") {
        void navigator.clipboard?.writeText(serializeWarp(cur.points));
        return;
      }
      const box = boxRef.current;
      const w = box?.clientWidth || 1;
      const h = box?.clientHeight || 1;
      const px = e.shiftKey ? NUDGE_COARSE : NUDGE_PX;
      const move = (dx: number, dy: number) =>
        commit(nudge(cur.points, cur.selected, (dx * px) / w, (dy * px) / h));
      if (e.key === "ArrowLeft") move(-1, 0);
      else if (e.key === "ArrowRight") move(1, 0);
      else if (e.key === "ArrowUp") move(0, -1);
      else if (e.key === "ArrowDown") move(0, 1);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [boxRef]);

  const select = useCallback((k: WarpKey) => setSelected(k), []);
  return { points, editing, selected, setPoints: commit, select };
}
```

- [ ] **Step 2: 타입 검사**

Run: `npm run lint`
Expected: 출력 없음(성공)

- [ ] **Step 3: 커밋**

```bash
git add lib/useProjectorWarp.ts
git commit -m "feat(projector): 코너핀 보정 상태와 키를 훅 하나에 모은다"
```

---

## Task 5: 보정 오버레이

**Files:**
- Create: `components/ProjectorWarpEditor.tsx`

- [ ] **Step 1: 파일을 만든다**

```tsx
"use client";

import { useCallback, useEffect, useRef } from "react";
import { nudge, WARP_KEYS, warpQuads, type WarpKey, type WarpPoints } from "@/lib/projectorWarp";

/**
 * components/ProjectorWarpEditor.tsx — 코너핀 보정 오버레이
 *
 * `K` 로 켜면 7개 보정점 핸들과 면 3장 외곽선이 뜬다. 드래그로 대충 맞추고 `1`~`7` +
 * 화살표로 미세조정한다(키는 `lib/useProjectorWarp.ts` 가 캡처 단계에서 받는다).
 *
 * 좌표계는 `ProjectorGuides` 와 같은 규약을 쓴다 — `viewBox="0 0 1000 H"`(H = 1000/비율)에
 * 기본 `preserveAspectRatio`. 비율을 보존해야 핸들 원이 타원으로 찌그러지지 않는다.
 * 정규화 보정점 (u, v) 는 (u·W, v·H) 로 찍는다.
 */

/** 면 3장 외곽선 색 — 왼쪽 벽 · 오른쪽 벽 · 바닥. */
const FACE_COLOR = ["#00e5ff", "#ffd166", "#7bff8a"];
/** 가이드와 같은 가상 폭. 핸들 반지름도 이 단위라 화면에서 크기가 일정하다. */
const W = 1000;

export function ProjectorWarpEditor({
  ratio,
  points,
  selected,
  onChange,
  onSelect,
}: {
  ratio: number;
  points: WarpPoints;
  selected: WarpKey;
  onChange: (p: WarpPoints) => void;
  onSelect: (k: WarpKey) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef<WarpKey | null>(null);
  // 최신 값을 리스너에 넣어 준다 — 리스너는 마운트당 한 벌만 건다.
  const liveRef = useRef(points);
  liveRef.current = points;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const H = W / ratio;

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const k = dragging.current;
      const svg = svgRef.current;
      if (!k || !svg) return;
      const r = svg.getBoundingClientRect();
      // 드래그는 화면 픽셀 → 정규화. viewBox 와 무관하게 실제 박스 크기로 나눈다.
      const u = (e.clientX - r.left) / r.width;
      const v = (e.clientY - r.top) / r.height;
      const cur = liveRef.current;
      onChangeRef.current(nudge(cur, k, u - cur[k][0], v - cur[k][1]));
    };
    const onUp = () => {
      dragging.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, []);

  const quads = warpQuads(points);
  const sel = points[selected];

  return (
    <>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="pointer-events-none absolute inset-0 z-20 h-full w-full"
      >
        {quads.map((q, i) => (
          <polygon
            key={i}
            points={q.map(([u, v]) => `${u * W},${v * H}`).join(" ")}
            fill="none"
            stroke={FACE_COLOR[i]}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {WARP_KEYS.map((k, i) => {
          const [u, v] = points[k];
          const on = k === selected;
          return (
            <g key={k} className="pointer-events-auto" style={{ cursor: "grab" }}>
              <circle
                cx={u * W}
                cy={v * H}
                r={on ? 14 : 10}
                fill={on ? "#ff4949" : "rgba(255,255,255,0.85)"}
                stroke="#000000"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onSelect(k);
                  dragging.current = k;
                }}
              />
              <text
                x={u * W}
                y={v * H}
                fill="#000000"
                fontSize={13}
                fontWeight="bold"
                textAnchor="middle"
                dominantBaseline="central"
                className="pointer-events-none select-none"
              >
                {i + 1}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-lg bg-black/85 px-3 py-2 font-mono text-[11px] leading-relaxed text-white/80">
        <div className="font-bold text-[#ff4949]">
          보정 모드 · {WARP_KEYS.indexOf(selected) + 1} {selected}
        </div>
        <div>
          u {sel[0].toFixed(4)} · v {sel[1].toFixed(4)}
        </div>
        <div className="text-white/50">
          드래그 · 1~7 선택 · ←↑↓→ 1px(Shift 10px) · 0 점 리셋 · Shift+0 전체 · C 복사 · K 종료
        </div>
      </div>
    </>
  );
}
```

**주의:** `viewBox` 는 `ProjectorGuides` 와 같은 `0 0 1000 H` 규약이고 `preserveAspectRatio` 는 기본값(`meet`)이다. `0 0 1 1` + `none` 으로 두면 좌표계가 비균등으로 늘어나 핸들 원이 타원이 되고, 반지름을 되돌리려는 어떤 `transform` 트릭도 점 위치를 망가뜨린다.

- [ ] **Step 2: 타입 검사**

Run: `npm run lint`
Expected: 출력 없음(성공)

- [ ] **Step 3: 커밋**

```bash
git add components/ProjectorWarpEditor.tsx
git commit -m "feat(projector): 보정점 7개를 드래그로 맞추는 오버레이를 만든다"
```

---

## Task 6: 셸에 붙인다

**Files:**
- Modify: `components/ProjectorShell.tsx`

- [ ] **Step 1: 머리말과 import 를 고친다**

`components/ProjectorShell.tsx` 의 맨 위 import 블록과 머리말 주석을 아래로 교체한다:

```tsx
"use client";

import { useRef } from "react";
import { ProjectorGuides } from "@/components/ProjectorView";
import { ProjectorWarpEditor } from "@/components/ProjectorWarpEditor";
import { ProjectorWarpContext, useProjectorWarp } from "@/lib/useProjectorWarp";
import { fitBox, PROJECTOR_ASPECTS, type ProjectorParams } from "@/lib/projector";

/**
 * components/ProjectorShell.tsx — 투사 화면 셸
 *
 * 시뮬레이션 네 단계(사진 → 코너·엣지 추정 → 3D 구조 → 가구 배치)를 모두 같은 투사 화면
 * 안에 넣는다. 검정 백드롭 + 비율 고정 박스 + 정렬 가이드는 단계와 무관하게 여기서만
 * 그리므로, 단계를 넘겨도 한 번 잡아 둔 네 모서리가 그대로다.
 *
 * 코너핀 보정(`K`)도 여기 산다 — 두 투사 페이지가 이 셸을 쓰므로 보정 UI 와 보정값
 * context 를 한 곳에서 준다. 씬은 `useWarpPoints()` 로 받아 워핑 패스에 넘긴다.
 *
 * 켜고 끌 때도 children 의 트리 위치가 바뀌면 안 된다 (Room3D 가 리마운트되면 가구 배치와
 * 카메라가 날아간다). 그래서 꺼져 있을 때도 같은 래퍼를 두고 `display: contents` 로
 * 레이아웃에서만 사라지게 한다.
 */
```

- [ ] **Step 2: 훅을 부르고 provider 로 감싼다**

`ProjectorShell` 함수 본문에서 `const aspect = ...` 줄 **아래**에 두 줄을 넣는다:

```tsx
  const boxRef = useRef<HTMLDivElement>(null);
  const warp = useProjectorWarp(aspect.ratio, boxRef, active);
```

박스 `<div>` 에 `ref={boxRef}` 를 붙이고, `{children}` 을 provider 로 감싸고, 가이드 블록 뒤에 에디터를 붙인다. `return` 전체를 아래로 교체한다:

```tsx
  return (
    <>
      {/* 박스 밖(레터박스)은 순수 검정 — 가벽 밖으로 새는 빛을 없앤다 */}
      <div className={active ? "fixed inset-0 z-40 bg-black" : "hidden"} />

      <div
        ref={boxRef}
        className={
          active
            ? "fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 overflow-hidden bg-black"
            : "contents"
        }
        style={active ? fitBox(aspect.ratio) : undefined}
      >
        <ProjectorWarpContext.Provider value={warp.points}>{children}</ProjectorWarpContext.Provider>

        {guides && (
          <>
            <ProjectorGuides ratio={aspect.ratio} info={info} />
            <button
              onClick={onExit}
              className="absolute left-3 top-3 z-10 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/70 transition hover:bg-white/20"
            >
              ESC 종료
            </button>
            <div className="pointer-events-none absolute right-3 top-3 rounded-lg bg-black/80 px-2.5 py-2 text-right text-[11px] leading-relaxed text-white/70">
              {hint.map((line, i) => (
                <div key={i}>{line}</div>
              ))}
            </div>
          </>
        )}

        {active && warp.editing && (
          <ProjectorWarpEditor
            ratio={aspect.ratio}
            points={warp.points}
            selected={warp.selected}
            onChange={warp.setPoints}
            onSelect={warp.select}
          />
        )}
      </div>
    </>
  );
```

- [ ] **Step 3: 타입 검사**

Run: `npm run lint`
Expected: 출력 없음(성공)

- [ ] **Step 4: 커밋**

```bash
git add components/ProjectorShell.tsx
git commit -m "feat(projector): 투사 셸이 보정값과 보정 UI 를 쥔다"
```

---

## Task 7: 파이프라인 투사에 워핑을 건다

**Files:**
- Modify: `components/PipelineProjectorScene.tsx`

- [ ] **Step 1: import 와 상수를 더한다**

`components/PipelineProjectorScene.tsx` 의 import 블록에 더한다:

```tsx
import { createWarpPass, worldQuadToNdc } from "@/lib/projectorWarpPass";
import { useWarpPoints } from "@/lib/useProjectorWarp";
import type { WarpQuad } from "@/lib/projectorWarp";
```

`const FLOOR_MARGIN = 0.01;` 아래에 더한다:

```tsx
/**
 * 기준 정육면체에서 실물 세 면이 되는 **먼 세 면**의 꼭짓점 — 순서는 `WARP_FACES` 와 같고,
 * 각 면의 네 점은 목적 쿼드(`warpQuads`)와 같은 순서다.
 *
 * 카메라가 BASE_YAW = 45° 로 (+x, +z) 쪽에 서므로 먼 수직 모서리는 x=-1, z=-1 이고
 * 화면 오른쪽은 (+x, -z) 방향이다 → 왼쪽 벽은 평면 x=-1, 오른쪽 벽은 평면 z=-1.
 * (yaw 를 ±45° 넘게 틀면 좌우가 뒤집힌다. 그 각도는 세 면이 안 보이므로 쓰지 않는다.)
 */
const FAR_FACES: [number, number, number][][] = [
  // 왼쪽 벽 x=-1 — [cornerTop, leftTop, leftBottom, cornerInner]
  [
    [-1, CUBE, -1],
    [-1, CUBE, 1],
    [-1, 0, 1],
    [-1, 0, -1],
  ],
  // 오른쪽 벽 z=-1 — [cornerTop, cornerInner, rightBottom, rightTop]
  [
    [-1, CUBE, -1],
    [-1, 0, -1],
    [1, 0, -1],
    [1, CUBE, -1],
  ],
  // 바닥 y=0 — [cornerInner, leftBottom, floorFront, rightBottom]
  [
    [-1, 0, -1],
    [-1, 0, 1],
    [1, 0, 1],
    [1, 0, -1],
  ],
];
```

- [ ] **Step 2: 보정값을 ref 로 들여보낸다**

컴포넌트 본문의 ref 묶음(`const debugRef = useRef(debugFit);` 아래)에 더한다:

```tsx
  // 보정값은 셸이 쥔다. 프레임 루프는 한 번만 세우므로 ref 로 넣는다.
  const warpPoints = useWarpPoints();
  const warpRef = useRef(warpPoints);
  warpRef.current = warpPoints;
```

- [ ] **Step 3: 패스를 만들고 렌더를 바꾼다**

`useEffect` 안, `mount.appendChild(renderer.domElement);` 바로 아래에 더한다:

```tsx
    const warpPass = createWarpPass(renderer);
```

리사이즈 블록(`renderer.setSize(w, h);` 가 있는 곳)에서 `renderer.setSize(w, h);` **바로 아래**에 더한다:

```tsx
        // 렌더타깃은 드로잉 버퍼 크기 — setPixelRatio 가 곱해 둔 값을 따라간다.
        warpPass.setSize(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
```

`animate()` 끝의 `renderer.render(scene, camera);` 를 아래로 교체한다:

```tsx
      const dst = warpRef.current;
      if (dst) {
        const src = FAR_FACES.map((f) => worldQuadToNdc(f, camera)) as [
          WarpQuad,
          WarpQuad,
          WarpQuad,
        ];
        warpPass.render(scene, camera, src, dst);
      } else {
        renderer.render(scene, camera);
      }
```

정리부(`return () => {`)의 `renderer.dispose();` **위**에 더한다:

```tsx
      warpPass.dispose();
```

- [ ] **Step 4: 타입 검사**

Run: `npm run lint`
Expected: 출력 없음(성공)

- [ ] **Step 5: 브라우저로 확인한다**

```bash
npm run dev
```

`http://localhost:3000/projector/pipeline` 을 연다. 확인할 것:

1. 기본 보정값(정육각형)에서 **투사 전과 그림이 거의 같다** — 워핑이 항등에 가깝다. 안전영역 90% 정육각형이 기준이라 미세하게 커지거나 작아질 수는 있다.
2. `K` 를 누르면 7개 번호 핸들과 면 3장 외곽선(청록·노랑·연두)이 뜬다.
3. `7` 을 누르고 `↓` 를 10번 누르면 **바닥 앞 꼭짓점만** 내려가고 바닥 두 삼각형이 따라 늘어난다. 벽 두 면은 안 움직인다.
4. 핸들을 드래그하면 그 점만 따라온다.
5. `Shift+0` 으로 전부 리셋된다.
6. `K` 로 끄고 `←→` 를 누르면 t 가 움직인다(보정 모드에서 키가 안 샜다는 뜻).
7. 새로고침해도 보정값이 남아 있다.
8. 쿼드 밖은 순수 검정이다.

- [ ] **Step 6: 스크린샷으로 남긴다**

```bash
node .screenshots/pipeline-projector.mjs
```

Expected: 스크립트가 찍는 PNG 들이 갱신되고, 쿼드 3장 안에만 그림이 있다.

- [ ] **Step 7: 커밋**

```bash
git add components/PipelineProjectorScene.tsx
git commit -m "feat(projector): 파이프라인 투사를 면별 워핑으로 낸다"
```

---

## Task 8: 시뮬레이션 투사에 워핑을 건다

**Files:**
- Modify: `components/ProjectorScene.tsx`

방은 정육면체가 아니므로 소스 쿼드를 **방의 먼 벽 2면 + 바닥**에서 뽑는다. 방이 직사각형이 아니어서 먼 벽이 2면이 아니면 워핑을 걸지 않고 그대로 그린다(그림이 사라지는 것보다 낫다).

- [ ] **Step 1: import 를 더한다**

```tsx
import { createWarpPass, worldQuadToNdc } from "@/lib/projectorWarpPass";
import { useWarpPoints } from "@/lib/useProjectorWarp";
import type { WarpQuad } from "@/lib/projectorWarp";
```

- [ ] **Step 2: 방의 먼 세 면 → 소스 쿼드 헬퍼를 더한다**

`wallPose` 함수 **아래**에 더한다:

```tsx
/** 두 점이 같은 자리인가 — 벽 쿼드가 공유하는 모서리를 찾는 데 쓴다. */
function samePoint(a: Point3, b: Point3): boolean {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6;
}

/**
 * 먼 벽 2면으로 실물 세 면의 소스 쿼드 3장을 만든다. 순서·점 순서는 `warpQuads` 와 같다.
 *
 * 두 벽이 공유하는 수직 모서리가 실물 L자의 안쪽 모서리(cornerInner ~ cornerTop)다.
 * 바닥 앞 꼭짓점은 두 벽의 바깥 아래 점으로 평행사변형을 닫아 얻는다 — 직사각형 방이면
 * 실제 바닥 꼭짓점과 같다.
 *
 * 먼 벽이 정확히 2면이 아니거나 모서리를 공유하지 않으면 null(워핑 없음).
 */
function roomSourceQuads(
  farWalls: Quad[],
  offset: [number, number, number],
  camera: THREE.Camera,
): [WarpQuad, WarpQuad, WarpQuad] | null {
  if (farWalls.length !== 2) return null;
  const [wa, wb] = farWalls;
  const shared = wa.filter((p) => wb.some((q) => samePoint(p, q)));
  if (shared.length !== 2) return null;

  const world = (p: Point3): Point3 => [p[0] + offset[0], p[1] + offset[1], p[2] + offset[2]];
  const byY = [...shared].sort((p, q) => p[1] - q[1]);
  const cornerInner = world(byY[0]);
  const cornerTop = world(byY[1]);

  const outerOf = (w: Quad) => {
    const rest = w.filter((p) => !shared.some((s) => samePoint(p, s)));
    if (rest.length !== 2) return null;
    const sorted = [...rest].sort((p, q) => p[1] - q[1]);
    return { bottom: world(sorted[0]), top: world(sorted[1]) };
  };
  const oa = outerOf(wa);
  const ob = outerOf(wb);
  if (!oa || !ob) return null;

  // 화면에서 왼쪽에 오는 벽을 가린다 — 바깥 아래 점의 NDC x 로 판정한다.
  const v = new THREE.Vector3();
  const ndcX = (p: Point3) => v.set(p[0], p[1], p[2]).project(camera).x;
  const [L, R] = ndcX(oa.bottom) < ndcX(ob.bottom) ? [oa, ob] : [ob, oa];

  const floorFront: Point3 = [
    L.bottom[0] + R.bottom[0] - cornerInner[0],
    L.bottom[1] + R.bottom[1] - cornerInner[1],
    L.bottom[2] + R.bottom[2] - cornerInner[2],
  ];

  const faces: [Point3, Point3, Point3, Point3][] = [
    [cornerTop, L.top, L.bottom, cornerInner],
    [cornerTop, cornerInner, R.bottom, R.top],
    [cornerInner, L.bottom, floorFront, R.bottom],
  ];
  return faces.map((f) => worldQuadToNdc(f, camera)) as [WarpQuad, WarpQuad, WarpQuad];
}
```

`Point3` 를 import 에 더한다 — `import { FURNITURE, type FurnitureItem, type Point3, type Quad } from "@/lib/room3d";`

- [ ] **Step 3: 워핑 패스 컴포넌트를 더한다**

`ProjectorIsoCamera` 함수 **아래**에 더한다:

```tsx
/**
 * 워핑 패스 — R3F 의 자동 렌더를 대신한다.
 *
 * `useFrame` 에 priority ≥ 1 을 주면 R3F 가 스스로 렌더하지 않고 이 콜백에 맡긴다.
 * 그래서 씬을 렌더타깃에 그리고 면별로 워핑해 화면에 낼 수 있다. 보정값이 없거나
 * 먼 벽이 2면이 아니면 평소대로 그대로 그린다.
 */
function WarpPass({ farWalls, offset }: { farWalls: Quad[]; offset: [number, number, number] }) {
  const { gl, scene, camera, size } = useThree();
  const points = useWarpPoints();
  const pass = useMemo(() => createWarpPass(gl), [gl]);
  useEffect(() => () => pass.dispose(), [pass]);
  useEffect(() => {
    const dpr = gl.getPixelRatio();
    pass.setSize(size.width * dpr, size.height * dpr);
  }, [pass, gl, size.width, size.height]);

  useFrame(() => {
    const src = points ? roomSourceQuads(farWalls, offset, camera) : null;
    if (points && src) pass.render(scene, camera, src, points);
    else gl.render(scene, camera);
  }, 1);

  return null;
}
```

- [ ] **Step 4: 씬에 붙인다**

`ProjectorScene` 본문에서 `cameraPos` 를 만드는 `useMemo` **아래**에 먼 벽 계산을 끌어올린다 (지금은 `RoomStructure` 안에만 있어 워핑이 쓸 수 없다):

```tsx
  // 먼 벽 2면 — RoomStructure 가 그리고, 워핑 패스가 소스 쿼드를 뽑는 데 쓴다.
  const farWalls = useMemo(
    () =>
      surfaces.walls.filter((q) => {
        const { normal, center: c } = wallPose(q, center);
        return !isFacingCamera([normal.x, normal.y, normal.z], [c.x, c.y, c.z], cameraPos);
      }),
    [surfaces.walls, center, cameraPos],
  );
```

`RoomStructure` 의 시그니처를 `walls: Quad[]` 대신 이미 걸러진 목록을 받게 바꾼다 — `components/ProjectorScene.tsx:282-309` 를 아래로 교체한다:

```tsx
function RoomStructure({ farWalls, floor }: { farWalls: Quad[]; floor: Point3[] }) {
  return (
    <>
      <FloorMesh floor={floor} color={FLOOR_COLOR} />
      {farWalls.map((q, i) => (
        <WallMesh key={i} quad={q} color={WALL_COLOR} ghostOpacity={0} />
      ))}
    </>
  );
}
```

호출부를 바꾼다:

```tsx
            {surfaces.ok && surfaces.floor && (
              <RoomStructure farWalls={farWalls} floor={surfaces.floor} />
            )}
```

`<Canvas>` 안, `<ProjectorIsoCamera ... />` **아래**에 더한다:

```tsx
        <WarpPass farWalls={farWalls} offset={roomOffset} />
```

`RoomStructure` 가 쓰던 `useMemo`·`wallPose`·`isFacingCamera` import 는 이제 `ProjectorScene` 본문에서 쓰므로 지우지 않는다.

- [ ] **Step 5: 타입 검사**

Run: `npm run lint`
Expected: 출력 없음(성공)

- [ ] **Step 6: 브라우저로 확인한다**

`http://localhost:3000/simulation?projector=1` 을 연다. 확인할 것:

1. `PgDn` 으로 3D 구조 단계(3번째)까지 간다. 방의 먼 벽 2면 + 바닥이 보인다.
2. `K` 로 보정 모드를 켜고 `7` `↓` 로 바닥 앞 꼭짓점을 내린다 — 바닥만 늘어난다.
3. **파이프라인에서 맞춘 보정값이 그대로 들어와 있다** (같은 localStorage 키).
4. 1·2 단계(사진·코너 추정)에서는 방 박스가 돌면서 먼 벽이 바뀌므로 워핑 대상 면도 따라 바뀐다 — 그림이 사라지지 않는지만 본다.
5. `K` 로 끄고 `PgUp`/`PgDn`·`←→` 가 평소대로 동작한다.

- [ ] **Step 7: 커밋**

```bash
git add components/ProjectorScene.tsx
git commit -m "feat(projector): 시뮬레이션 투사도 같은 보정값으로 워핑한다"
```

---

## Task 9: zoom 키를 뗀다

**Files:**
- Modify: `lib/pipelineProjector.ts:29,97-101,151-152`
- Modify: `lib/projectorRemote.ts:28,93-97,143-144`
- Modify: `components/PipelineRemotePanel.tsx:297`
- Modify: `components/RemotePanel.tsx:301`
- Modify: `app/projector/pipeline/page.tsx` (키 안내 문자열)
- Test: `lib/pipelineProjector.test.ts` · `lib/projectorRemote.test.ts`

소스 쿼드가 카메라를 따라가므로 `+ −` 는 화면상 아무 일도 하지 않고 렌더타깃 해상도만 깎는다. `ProjectorParams.zoom` 필드 자체는 `fitZoomForPoints`/`isoFitZoom` 호출부가 곱하므로 **남기고 항상 1** 이다.

- [ ] **Step 1: 테스트를 먼저 고친다**

`lib/pipelineProjector.test.ts:55-63` 의 `it("카메라 키 — [ ] ↑↓ +− 0", ...)` 블록을 아래로 교체한다:

```ts
  it("카메라 키 — [ ] ↑↓ 0", () => {
    expect(k("[")).toEqual({ type: "yaw", delta: -1 });
    expect(k("]", true)).toEqual({ type: "yaw", delta: 5 });
    expect(k("ArrowUp")).toEqual({ type: "elev", delta: 1 });
    expect(k("ArrowDown")).toEqual({ type: "elev", delta: -1 });
    expect(k("0")).toEqual({ type: "seek", t: 0 });
  });

  it("+ − 는 아무 명령도 아니다 — 워핑이 배율을 대신한다", () => {
    expect(k("+")).toBeNull();
    expect(k("=")).toBeNull();
    expect(k("-")).toBeNull();
    expect(k("_")).toBeNull();
  });
```

같은 파일 `it("카메라 명령과 리셋", ...)` 안에서 아래 두 줄을 지운다:

```ts
    s = applyCommand(s, { type: "zoom", factor: 2 });
```
```ts
    expect(s.proj.zoom).toBe(2);
```

`expect(r.proj).toMatchObject({ yawDeg: 0, elevDeg: ISO_ELEV_DEG, zoom: 1 })` 는 그대로 둔다 — `resetCamera` 는 여전히 `zoom: 1` 을 쓴다.

같은 파일 `it("상태를 제자리에서 고치지 않는다", ...)` 의 아래 줄을 교체한다:

```ts
    applyCommand(base, { type: "zoom", factor: 3 });
```
→
```ts
    applyCommand(base, { type: "yaw", delta: 3 });
```

`lib/projectorRemote.test.ts:40-44` 의 `it("배율과 리셋", ...)` 블록을 아래로 교체한다:

```ts
  it("+ − 는 아무 명령도 아니다 — 워핑이 배율을 대신한다", () => {
    expect(commandForKey(key("+"), 0)).toBeNull();
    expect(commandForKey(key("="), 0)).toBeNull();
    expect(commandForKey(key("-"), 0)).toBeNull();
    expect(commandForKey(key("_"), 0)).toBeNull();
  });

  it("0 은 카메라 리셋", () => {
    expect(commandForKey(key("0"), 0)).toEqual({ type: "resetCamera" });
  });
```

같은 파일 `it("카메라 리셋은 아이소 기본값으로 되돌린다", ...)` 의 `moved` 를 교체한다:

```ts
    const moved = applyCommand(
      applyCommand(base, { type: "yaw", delta: 12 }),
      { type: "zoom", factor: 2 },
    );
```
→
```ts
    const moved = applyCommand(
      applyCommand(base, { type: "yaw", delta: 12 }),
      { type: "elev", delta: 7 },
    );
```

- [ ] **Step 2: 실패를 확인한다**

Run: `npx vitest run lib/pipelineProjector.test.ts lib/projectorRemote.test.ts`
Expected: FAIL — `+` 가 `null` 이 아니라 `{ type: "zoom", factor: 1.05 }` 를 돌려주고, `{ type: "zoom" }` 리터럴이 타입 에러

- [ ] **Step 3: 리듀서에서 zoom 을 뗀다**

`lib/pipelineProjector.ts` 에서 지운다:

```ts
  | { type: "zoom"; factor: number }
```
```ts
    case "+":
    case "=":
      return { type: "zoom", factor: 1.05 };
    case "-":
    case "_":
      return { type: "zoom", factor: 1 / 1.05 };
```
```ts
    case "zoom":
      return { ...state, proj: { ...state.proj, zoom: state.proj.zoom * cmd.factor } };
```

`case "resetCamera"` 의 `zoom: 1` 은 그대로 둔다.

`lib/projectorRemote.ts` 에서 같은 세 덩어리를 지운다 (`:28`, `:93-97`, `:143-144`).

- [ ] **Step 4: 리모컨의 배율 컨트롤을 뗀다**

`components/PipelineRemotePanel.tsx` 와 `components/RemotePanel.tsx` 양쪽에서, "고저" `Nudge` 와 "배율" `Nudge` 두 덩어리를 아래 한 덩어리로 교체한다. **`onReset` 이 배율 쪽에 달려 있으므로 고저로 옮겨야 `0`(카메라 리셋) 버튼이 살아남는다.**

```tsx
          <Nudge
            label="고저"
            value={`${(state?.proj.elevDeg ?? ISO_ELEV_DEG).toFixed(1)}°`}
            steps={[5, 1]}
            onNudge={(delta) => send({ type: "elev", delta })}
            onReset={() => send({ type: "resetCamera" })}
          />
```

- [ ] **Step 5: 키 안내 문구를 고친다**

`app/projector/pipeline/page.tsx` 의 `keyHelp` 배열을 아래로 교체한다:

```tsx
  const keyHelp = [
    "ESC 종료 · G 가이드 · T 라벨 · K 보정 · R 리모컨",
    "PgDn/PgUp 단계 · ←→ t ∓0.1 · 0 처음으로",
    "Space 재생/정지 · , . 속도 · [ ] 좌우 · ↑↓ 고저",
  ];
```

`components/ProjectorShell.tsx` 의 `SIMULATION_HINT` 를 아래로 교체한다:

```tsx
const SIMULATION_HINT = [
  "ESC 종료 · G 가이드 · K 보정 · PgUp/PgDn 단계",
  "Space 회전/하루 재생 · [ ] 좌우 · ↑↓ 고저 · 0 리셋",
  "3D 단계 ←→ 시각 · 1~4 계절 · S 햇빛 · R 리모컨",
];
```

- [ ] **Step 6: 통과를 확인한다**

Run: `npm test`
Expected: PASS — 전부 통과

Run: `npm run lint`
Expected: 출력 없음(성공)

- [ ] **Step 7: 커밋**

```bash
git add lib/pipelineProjector.ts lib/pipelineProjector.test.ts lib/projectorRemote.ts lib/projectorRemote.test.ts components/PipelineRemotePanel.tsx components/RemotePanel.tsx components/ProjectorShell.tsx app/projector/pipeline/page.tsx
git commit -m "refactor(projector): 워핑이 대신하는 배율 키를 뗀다"
```

---

## Task 10: 문서에서 매핑 소프트웨어를 지운다

**Files:**
- Modify: `README.md:87-231`
- Modify: `lib/projector.ts:1-7` (머리말)
- Modify: `components/ProjectorView.tsx:3-13` (머리말)
- Modify: `components/ProjectorScene.tsx:44-50` (머리말)
- Modify: `app/projector/pipeline/page.tsx` (카드 설명)

- [ ] **Step 1: README 의 보장 표를 고친다**

`README.md` 의 "이 모드가 보장하는 것" 표에서 아래 행을 교체한다:

| 찾을 것 | 바꿀 것 |
|---|---|
| `\| 정렬 가이드 (테두리 4점 · 중앙 세로선 · 안전 영역 5%) \| 매핑 소프트웨어에서 쿼드 워핑으로 집을 기준선. 중앙 세로선이 실제 가벽 꺾임선 \|` | `\| 정렬 가이드 (테두리 4점 · 중앙 세로선 · 안전 영역 5%) \| 보정 전 원본 실루엣 확인용. 중앙 세로선이 실제 가벽 꺾임선 \|` |

같은 표의 "고정 직교 아이소 카메라" 행 설명에서 "한 번 맞춘 매핑이 시점 이동으로 틀어지면 안 된다"를 "직교라 원근 왜곡 없이 세 면이 같은 넓이로 온다. 워핑의 소스 쿼드는 카메라를 따라가므로 시점을 틀어도 매핑은 안 틀어진다"로 바꾼다.

- [ ] **Step 2: README 의 "현장 순서" 4번을 교체한다**

```markdown
4. **코너핀 보정** — `K` 로 보정 모드를 켜면 7개 보정점(육각형 바깥 6점 + 중심)이 뜬다.
   드래그로 대략 맞춘 뒤 `1`~`7` 로 점을 고르고 화살표로 1 px(`Shift` 10 px) 미세조정해
   실물 세 면의 모서리에 밀착시킨다. 쿼드 밖은 자동으로 검정 마스킹된다. 다 맞으면 `K`
   로 나오고 `G` 로 가이드를 끈다. **매핑 소프트웨어는 필요 없다.**

   보정값은 `metaround-projector-warp` 키로 브라우저에 남고 두 투사 모드가 같이 쓴다.
   브라우저 데이터를 지우면 날아가므로, 현장 값이 확정되면 `C` 로 JSON 을 복사해 둔다.
```

- [ ] **Step 3: README 의 단축키 표 두 개를 고친다**

시뮬레이션 투사 표와 파이프라인 투사 표 양쪽에서:
- `| `+` `−` | 화면 배율 ×1.05 / ÷1.05 |` 행을 지운다 (파이프라인 표는 `` `[` `]` `↑` `↓` `+` `−` `` 행에서 `` `+` `−` `` 만 뺀다).
- 아래 행을 더한다:

```markdown
| `K` | 코너핀 보정 모드 (7점 드래그 · `1`~`7` 선택 · 화살표 미세조정 · `0` 점 리셋 · `Shift+0` 전체 · `C` JSON 복사) |
```

- [ ] **Step 4: 남은 "매핑 소프트웨어" 문구를 찾아 고친다**

Run: `grep -rn "MadMapper\|매핑 소프트웨어\|워핑·마스킹" README.md lib components app`

나오는 곳마다 고친다:

- `README.md` 파이프라인 투사 절의 "가이드를 켜면 그 정육면체의 12모서리가…" 문단 뒤에 한 줄 더한다: `면별 워핑은 브라우저 안에서 한다 — 보정점 7개(`K`)가 그 정육면체의 보이는 코너 7개에 대응한다.`
- `lib/projector.ts:5-6` — "워핑·마스킹은 MadMapper 같은 매핑 소프트웨어가 맡고, 여기서는" → "면별 워핑은 `lib/projectorWarp.ts` 가 맡고, 여기서는"
- `components/ProjectorView.tsx:7-8` — "워핑·마스킹은 MadMapper 같은 매핑 소프트웨어가 맡는다" → "면별 워핑·마스킹은 `lib/projectorWarpPass.ts` 가 맡는다"
- `components/ProjectorView.tsx:12-13` — `ProjectorGuides` 주석의 "매핑 소프트웨어에서 잡을 기준선" → "보정 전 원본 실루엣을 확인하는 기준선. 실제 보정은 `K` 의 7점 핸들로 한다"
- `components/ProjectorScene.tsx:47-48` — "면마다의 워핑·보정은 MadMapper 가 맡으므로" → "면마다의 워핑·보정은 `WarpPass` 가 맡으므로"
- `components/PipelineProjectorScene.tsx` 머리말 — "매핑을 한 번 잡으면 끝까지 고정이어야 하므로" 문장은 그대로 두되, 그 문단 끝에 한 줄 더한다: "면별 워핑은 `lib/projectorWarpPass.ts` 가 건다."
- `app/projector/pipeline/page.tsx` 의 카드 설명 — "정육면체의 먼 세 면이 실물 세 면이고, 면별 보정은 MadMapper 가 맡습니다." → "정육면체의 먼 세 면이 실물 세 면이고, 면별 보정은 `K` 로 이 화면 안에서 합니다."

- [ ] **Step 5: 남은 게 없는지 확인한다**

Run: `grep -rn "MadMapper" README.md lib components app`
Expected: 출력 없음

- [ ] **Step 6: 커밋**

```bash
git add README.md lib/projector.ts components/ProjectorView.tsx components/ProjectorScene.tsx components/PipelineProjectorScene.tsx app/projector/pipeline/page.tsx
git commit -m "docs: 면별 워핑이 페이지 안으로 들어온 것을 적는다"
```

---

## 마무리 확인

- [ ] `npm test` — 전부 통과
- [ ] `npm run lint` — 출력 없음
- [ ] `npm run build` — 성공
- [ ] `/projector/pipeline` 과 `/simulation?projector=1` 에서 `K` 보정이 같은 값을 쓰고, `K` 를 끈 뒤 기존 키가 평소대로 동작한다
