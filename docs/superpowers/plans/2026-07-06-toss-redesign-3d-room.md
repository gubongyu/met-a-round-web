# Toss 리디자인 & 인터랙티브 3D 룸 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 기존 met-a-round 데모 웹을 Toss 라이트 테마로 리스킨하고, 마지막 3D 단계를 멀티 앵글 뷰·벽/바닥 색상·프리셋 가구 배치가 가능한 인터랙티브 뷰로 확장한다.

**Architecture:** 전역 디자인 토큰(globals.css) + 유틸 클래스로 컴포넌트를 리스킨(로직 불변). 3D는 면 추정·가구 정의를 `lib/room3d.ts` 순수 함수로 분리(단위 테스트)하고, `Room3D.tsx`가 이를 소비해 솔리드 면·색상·앵글·가구 드래그를 렌더. 신규 상태는 전부 프론트엔드 로컬(백엔드 저장 없음).

**Tech Stack:** Next.js 15 (App Router) · TypeScript · Tailwind CSS v4 · Three.js (@react-three/fiber v9 + @react-three/drei v10) · Vitest

**Design spec:** `docs/superpowers/specs/2026-07-06-toss-redesign-3d-room-design.md`

---

## File Structure

| 파일 | 역할 | 상태 |
|---|---|---|
| `app/globals.css` | Toss 디자인 토큰 + 유틸 클래스 | 개편 (Task 1) |
| `app/layout.tsx` | 라이트 배경 + Pretendard 폰트 | 수정 (Task 2) |
| `components/Stepper.tsx` | 넘버 배지 스텝퍼 리스킨 | 수정 (Task 3) |
| `components/UploadPanel.tsx` | 드래그&드롭 카드 리스킨 | 수정 (Task 4) |
| `components/CorrectionCanvas.tsx` | 카드+세그먼트 리스킨 | 수정 (Task 5) |
| `app/page.tsx` | 카드 레이아웃 리스킨 | 수정 (Task 6) |
| `lib/room3d.ts` | 면 추정 + 가구 정의 순수 함수 | 신규 (Task 7, 8) |
| `lib/room3d.test.ts` | 면 추정 단위 테스트 | 신규 (Task 7) |
| `components/Room3D.tsx` | 솔리드 면+색상+앵글+가구 | 대폭 확장 (Task 9–12) |
| `components/FurniturePalette.tsx` | 가구 팔레트/컨트롤 패널 UI | 신규 (Task 11) |

각 리스킨 태스크는 시각적이라 자동 테스트가 없고, 대신 `npm run build`(타입/컴파일)로 검증한다. 3D 순수 로직(면 추정)만 Vitest로 TDD한다.

---

## Task 1: Toss 디자인 토큰 + 유틸 클래스 (globals.css)

**Files:**
- Modify: `app/globals.css`

- [ ] **Step 1: globals.css를 Toss 토큰으로 교체**

파일 전체를 아래로 교체:

```css
@import "tailwindcss";

@import url("https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css");

@theme {
  --color-bg: #f9fafb;
  --color-surface: #ffffff;
  --color-strong: #191f28;
  --color-body: #4e5968;
  --color-weak: #8b95a1;
  --color-line: #e5e8eb;
  --color-accent: #3182f6;
  --color-accent-hover: #1b64da;
  --font-sans: "Pretendard", ui-sans-serif, system-ui, sans-serif;
}

@layer base {
  body {
    background-color: var(--color-bg);
    color: var(--color-strong);
    font-family: var(--font-sans);
  }
}

@layer components {
  .toss-card {
    @apply rounded-2xl bg-[--color-surface] p-6 shadow-[0_1px_3px_rgba(0,0,0,0.08),0_1px_2px_rgba(0,0,0,0.04)];
  }
  .toss-btn-primary {
    @apply rounded-xl bg-[--color-accent] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[--color-accent-hover] disabled:opacity-40;
  }
  .toss-btn-ghost {
    @apply rounded-xl bg-[#f2f4f6] px-5 py-3 text-sm font-semibold text-[--color-body] transition hover:bg-[#e5e8eb] disabled:opacity-40;
  }
  .toss-input {
    @apply rounded-xl border border-[--color-line] bg-[--color-surface] px-4 py-3 text-sm text-[--color-strong] outline-none transition focus:border-[--color-accent];
  }
  .toss-segment {
    @apply rounded-lg px-4 py-2 text-sm font-medium transition;
  }
}
```

- [ ] **Step 2: 빌드로 컴파일 확인**

Run: `npm run build`
Expected: 성공(경고 무방, 에러 없음).

- [ ] **Step 3: Commit**

```bash
git add app/globals.css
git commit -m "feat: Toss 디자인 토큰 및 유틸 클래스"
```

---

## Task 2: 라이트 레이아웃 + 폰트 (layout.tsx)

**Files:**
- Modify: `app/layout.tsx:12`

- [ ] **Step 1: body className을 라이트로 교체**

`app/layout.tsx`의 `<body ...>` 줄을 아래로 교체:

```tsx
      <body className="antialiased">{children}</body>
```

(배경/폰트는 globals.css `@layer base`가 담당하므로 body는 antialiased만.)

- [ ] **Step 2: 빌드 확인**

Run: `npm run build`
Expected: 성공.

- [ ] **Step 3: Commit**

```bash
git add app/layout.tsx
git commit -m "feat: 라이트 레이아웃 적용"
```

---

## Task 3: Stepper 리스킨

**Files:**
- Modify: `components/Stepper.tsx`

- [ ] **Step 1: Stepper를 Toss 넘버 배지로 교체**

`Stepper` 함수의 `return` 전체를 아래로 교체(STEPS export와 props는 유지):

```tsx
  return (
    <ol className="flex items-center gap-1">
      {STEPS.map((label, i) => {
        const active = i === current;
        const done = i < maxReached;
        const reachable = i <= maxReached;
        return (
          <li key={label} className="flex items-center gap-1">
            <button
              disabled={!reachable}
              onClick={() => reachable && onSelect(i)}
              className="flex items-center gap-2 rounded-full px-3 py-2 transition disabled:cursor-default"
            >
              <span
                className={[
                  "flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition",
                  active
                    ? "bg-[--color-accent] text-white"
                    : done
                      ? "bg-[#d3e3fd] text-[--color-accent]"
                      : "bg-[#f2f4f6] text-[--color-weak]",
                ].join(" ")}
              >
                {done ? "✓" : i + 1}
              </span>
              <span
                className={[
                  "text-sm font-semibold transition",
                  active ? "text-[--color-strong]" : "text-[--color-weak]",
                ].join(" ")}
              >
                {label}
              </span>
            </button>
            {i < STEPS.length - 1 && <span className="h-px w-6 bg-[--color-line]" />}
          </li>
        );
      })}
    </ol>
  );
```

- [ ] **Step 2: 빌드 확인**

Run: `npm run build`
Expected: 성공.

- [ ] **Step 3: Commit**

```bash
git add components/Stepper.tsx
git commit -m "feat: Stepper Toss 리스킨"
```

---

## Task 4: UploadPanel 리스킨 (드래그&드롭)

**Files:**
- Modify: `components/UploadPanel.tsx`

로직(objectURL useMemo/useEffect, handleAnalyze, state)은 절대 변경하지 않는다. `return` JSX와 드래그 상태만 추가한다.

- [ ] **Step 1: 드래그오버 상태 추가**

`const [error, setError] = useState<string | null>(null);` 아래에 추가:

```tsx
  const [dragOver, setDragOver] = useState(false);

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const dropped = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
    if (dropped.length) setFiles(dropped);
  }
```

- [ ] **Step 2: return JSX를 Toss 카드로 교체**

`return (` 부터 컴포넌트 끝까지를 아래로 교체:

```tsx
  return (
    <div className="toss-card space-y-6">
      <div>
        <label className="mb-2 block text-sm font-semibold text-[--color-body]">방 이름</label>
        <input
          value={roomName}
          onChange={(e) => setRoomName(e.target.value)}
          className="toss-input w-72"
        />
      </div>

      <div>
        <label className="mb-2 block text-sm font-semibold text-[--color-body]">방 사진 (여러 장)</label>
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={[
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition",
            dragOver ? "border-[--color-accent] bg-[#eef4ff]" : "border-[--color-line] bg-[#fbfcfd]",
          ].join(" ")}
        >
          <span className="text-sm font-semibold text-[--color-body]">
            이미지를 끌어다 놓거나 클릭해서 선택하세요
          </span>
          <span className="text-xs text-[--color-weak]">JPG · PNG</span>
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            className="hidden"
          />
        </label>
      </div>

      {previews.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {previews.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={i}
              src={src}
              alt={`preview ${i}`}
              className="h-24 w-24 rounded-xl object-cover shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
            />
          ))}
        </div>
      )}

      {error && <p className="text-sm font-medium text-[#f04452]">{error}</p>}

      <button onClick={handleAnalyze} disabled={busy} className="toss-btn-primary">
        {busy ? "분석 중…" : "업로드 후 분석"}
      </button>
    </div>
  );
```

- [ ] **Step 3: 빌드 확인**

Run: `npm run build`
Expected: 성공.

- [ ] **Step 4: Commit**

```bash
git add components/UploadPanel.tsx
git commit -m "feat: UploadPanel Toss 드래그앤드롭 리스킨"
```

---

## Task 5: CorrectionCanvas 래퍼 리스킨

**Files:**
- Read first: `components/CorrectionCanvas.tsx` (드로잉 로직 파악 — 절대 변경 금지)
- Modify: `components/CorrectionCanvas.tsx` (최외곽 래퍼 className만)

- [ ] **Step 1: 파일을 읽어 최외곽 return 래퍼 확인**

Run: `sed -n '1,40p' components/CorrectionCanvas.tsx` 로 최상위 반환 요소를 파악한다. 캔버스/포인터/좌표 로직은 손대지 않는다.

- [ ] **Step 2: 최외곽 컨테이너를 카드로 감싸기**

컴포넌트 `return`의 최상위 래퍼 엘리먼트에 `toss-card` 클래스를 추가한다. 예: 최상위가 `<div className="space-y-3">` 이면 `<div className="toss-card space-y-3">` 로 변경. 만약 최상위가 `<canvas>` 단독이면 그 전체를 `<div className="toss-card">…</div>` 로 감싼다. 내부 캔버스 크기/좌표 계산 코드는 그대로 둔다.

- [ ] **Step 3: 빌드 확인**

Run: `npm run build`
Expected: 성공.

- [ ] **Step 4: Commit**

```bash
git add components/CorrectionCanvas.tsx
git commit -m "feat: CorrectionCanvas 카드 래퍼 리스킨"
```

---

## Task 6: page.tsx 오케스트레이터 리스킨

**Files:**
- Modify: `app/page.tsx:89-148` (return JSX만; 상단 로직·핸들러는 변경 금지)

- [ ] **Step 1: return JSX를 Toss 레이아웃으로 교체**

`return (` 부터 `);` 직전까지를 아래로 교체(핸들러/state/import는 유지):

```tsx
  return (
    <main className="mx-auto max-w-5xl space-y-8 px-6 py-12">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight text-[--color-strong]">met-a-round</h1>
        <p className="text-sm text-[--color-weak]">AI-Setup 파이프라인 데모 · {AI_BASE}</p>
      </header>

      <Stepper current={step} onSelect={goto} maxReached={maxReached} />

      {error && (
        <div className="rounded-xl border border-[#ffd7dc] bg-[#fff5f5] px-4 py-3 text-sm font-medium text-[#f04452]">
          {error}
        </div>
      )}

      {step === 0 && <UploadPanel busy={busy} onAnalyze={handleAnalyze} />}

      {step === 2 && room && (
        <div className="toss-card space-y-5">
          <div className="inline-flex gap-1 rounded-xl bg-[#f2f4f6] p-1">
            {previews.map((_, i) => (
              <button
                key={i}
                onClick={() => setViewIdx(i)}
                className={[
                  "toss-segment",
                  viewIdx === i ? "bg-white text-[--color-strong] shadow-sm" : "text-[--color-weak]",
                ].join(" ")}
              >
                이미지 {i + 1}
              </button>
            ))}
          </div>
          {previews[viewIdx] && (
            <CorrectionCanvas
              imageUrl={previews[viewIdx]}
              imageIndex={viewIdx}
              vertices={vertices}
              edges={edges}
              onChange={(v, e) => {
                setVertices(v);
                setEdges(e);
              }}
            />
          )}
          <div className="flex gap-3">
            <button onClick={handleSaveCorrection} disabled={busy} className="toss-btn-ghost">
              {busy ? "저장 중…" : "수정 저장"}
            </button>
            <button onClick={handleReconstruct} disabled={busy} className="toss-btn-primary">
              {busy ? "재구성 중…" : "저장 후 3D 재구성"}
            </button>
          </div>
        </div>
      )}

      {step === 3 && room && <Room3D vertices={room.finalVertices} edges={room.finalEdges} />}
    </main>
  );
```

주의: Task 5에서 CorrectionCanvas 최상위를 이미 `toss-card`로 감쌌다면 여기 바깥 `toss-card`와 중복되지 않도록, 위 코드처럼 page 쪽 래퍼는 유지하고 CorrectionCanvas는 카드 안에 들어가는 형태로 둔다(카드 안 카드가 어색하면 Task 5의 래퍼를 `space-y-3`만 남기고 `toss-card` 제거). 최종적으로 이미지 탭+캔버스+버튼이 한 카드에 담기게 한다.

- [ ] **Step 2: 빌드 확인**

Run: `npm run build`
Expected: 성공.

- [ ] **Step 3: Commit**

```bash
git add app/page.tsx components/CorrectionCanvas.tsx
git commit -m "feat: page 오케스트레이터 Toss 리스킨"
```

---

## Task 7: 면 추정 순수 함수 (lib/room3d.ts) — TDD

**Files:**
- Create: `lib/room3d.ts`
- Test: `lib/room3d.test.ts`

좌표계: Three.js 기준 **y가 위**(바닥은 최소 y). `VertexDTO`/`EdgeDTO`는 `@/lib/api`에서 import.

- [ ] **Step 1: 실패하는 테스트 작성**

`lib/room3d.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { estimateSurfaces } from "@/lib/room3d";
import type { EdgeDTO, VertexDTO } from "@/lib/api";

// 단위 정육면체 방: 바닥 y=0 4점, 천장 y=1 4점
const v = (id: string, x: number, y: number, z: number): VertexDTO => ({
  id,
  x,
  y,
  z,
  imageIndex: null,
  sourceVertexId: null,
});

const cubeVerts: VertexDTO[] = [
  v("b0", 0, 0, 0),
  v("b1", 1, 0, 0),
  v("b2", 1, 0, 1),
  v("b3", 0, 0, 1),
  v("t0", 0, 1, 0),
  v("t1", 1, 1, 0),
  v("t2", 1, 1, 1),
  v("t3", 0, 1, 1),
];
// 바닥 4변 + 기둥 4개(벽 quad 추정에 필요한 수직 연결)
const e = (id: string, a: string, b: string): EdgeDTO => ({ id, startVertexId: a, endVertexId: b });
const cubeEdges: EdgeDTO[] = [
  e("f0", "b0", "b1"),
  e("f1", "b1", "b2"),
  e("f2", "b2", "b3"),
  e("f3", "b3", "b0"),
  e("p0", "b0", "t0"),
  e("p1", "b1", "t1"),
  e("p2", "b2", "t2"),
  e("p3", "b3", "t3"),
];

describe("estimateSurfaces", () => {
  it("정육면체에서 바닥 폴리곤 4점과 벽 4개를 추정한다", () => {
    const r = estimateSurfaces(cubeVerts, cubeEdges);
    expect(r.ok).toBe(true);
    expect(r.floor).toHaveLength(4);
    expect(r.walls).toHaveLength(4);
    // 각 벽 quad는 4개의 [x,y,z] 좌표
    expect(r.walls[0]).toHaveLength(4);
    expect(r.walls[0][0]).toHaveLength(3);
  });

  it("vertex가 부족하면 ok=false 폴백", () => {
    const r = estimateSurfaces([cubeVerts[0], cubeVerts[1]], []);
    expect(r.ok).toBe(false);
    expect(r.floor).toBeNull();
    expect(r.walls).toHaveLength(0);
  });
});
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `npm run test -- room3d`
Expected: FAIL — "estimateSurfaces is not defined" 또는 모듈 없음.

- [ ] **Step 3: estimateSurfaces 구현**

`lib/room3d.ts`:

```ts
import type { EdgeDTO, VertexDTO } from "@/lib/api";

export type Point3 = [number, number, number];
export type Quad = [Point3, Point3, Point3, Point3];

export type Surfaces = {
  ok: boolean;
  floor: Point3[] | null; // 바닥 폴리곤(CCW 정렬)
  walls: Quad[];
};

const EPS = 1e-3;

/**
 * edge/vertex로 바닥 폴리곤과 벽 quad를 추정한다.
 * 가정: y가 위. 바닥 = 최소 y 부근 vertex. 벽 = 바닥 변 위로 올라간 수직면.
 * 추정이 애매하면 ok=false 로 폴백(호출부가 와이어프레임만 그림).
 */
export function estimateSurfaces(vertices: VertexDTO[], edges: EdgeDTO[]): Surfaces {
  const fail: Surfaces = { ok: false, floor: null, walls: [] };
  if (vertices.length < 4) return fail;

  const ys = vertices.map((v) => v.y);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  if (maxY - minY < EPS) return fail; // 평평 → 방 아님

  const band = (maxY - minY) * 0.2;
  const floorVerts = vertices.filter((v) => v.y - minY <= band);
  if (floorVerts.length < 3) return fail;

  // 바닥 폴리곤: xz 평면 centroid 기준 각도 정렬
  const cx = floorVerts.reduce((s, v) => s + v.x, 0) / floorVerts.length;
  const cz = floorVerts.reduce((s, v) => s + v.z, 0) / floorVerts.length;
  const ordered = [...floorVerts].sort(
    (a, b) => Math.atan2(a.z - cz, a.x - cx) - Math.atan2(b.z - cz, b.x - cx),
  );
  const floor: Point3[] = ordered.map((v) => [v.x, v.y, v.z]);

  // 각 바닥 vertex 위에 있는(같은 xz, 더 큰 y) vertex를 찾는다.
  function above(fv: VertexDTO): VertexDTO | null {
    let best: VertexDTO | null = null;
    for (const v of vertices) {
      if (Math.abs(v.x - fv.x) < 0.05 && Math.abs(v.z - fv.z) < 0.05 && v.y > fv.y + EPS) {
        if (!best || v.y < best.y) best = v;
      }
    }
    return best;
  }

  const walls: Quad[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i];
    const b = ordered[(i + 1) % ordered.length];
    const at = above(a);
    const bt = above(b);
    if (!at || !bt) continue;
    walls.push([
      [a.x, a.y, a.z],
      [b.x, b.y, b.z],
      [bt.x, bt.y, bt.z],
      [at.x, at.y, at.z],
    ]);
  }

  return { ok: walls.length >= 3, floor, walls };
}
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `npm run test -- room3d`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add lib/room3d.ts lib/room3d.test.ts
git commit -m "feat: 방 면(바닥/벽) 추정 순수 함수 + 테스트"
```

---

## Task 8: 가구 정의 테이블 (lib/room3d.ts)

**Files:**
- Modify: `lib/room3d.ts` (append)

- [ ] **Step 1: 가구 타입/정의 추가**

`lib/room3d.ts` 끝에 추가:

```ts
export type FurnitureType = "bed" | "sofa" | "desk" | "chair" | "rug";

export type FurnitureDef = {
  label: string;
  size: Point3; // [width(x), height(y), depth(z)]
  defaultColor: string;
};

export const FURNITURE: Record<FurnitureType, FurnitureDef> = {
  bed: { label: "침대", size: [2, 0.5, 1.6], defaultColor: "#a5d8ff" },
  sofa: { label: "소파", size: [1.8, 0.7, 0.8], defaultColor: "#b2f2bb" },
  desk: { label: "책상", size: [1.2, 0.75, 0.6], defaultColor: "#ffd8a8" },
  chair: { label: "의자", size: [0.5, 0.9, 0.5], defaultColor: "#ffc9c9" },
  rug: { label: "러그", size: [1.6, 0.02, 1.2], defaultColor: "#d0bfff" },
};

export const FURNITURE_TYPES = Object.keys(FURNITURE) as FurnitureType[];

// 배치된 가구 인스턴스(프론트엔드 상태). position은 바닥 평면 [x, z].
export type FurnitureItem = {
  id: string;
  type: FurnitureType;
  position: [number, number]; // x, z
  rotationY: number; // radians
  color: string;
};
```

- [ ] **Step 2: 컴파일 확인**

Run: `npm run build`
Expected: 성공.

- [ ] **Step 3: Commit**

```bash
git add lib/room3d.ts
git commit -m "feat: 프리셋 가구 정의 테이블"
```

---

## Task 9: Room3D — 솔리드 면 + 벽/바닥 색상

**Files:**
- Modify: `components/Room3D.tsx`

이 태스크는 기존 `Wireframe`을 유지하되(윤곽선), 그 위에 솔리드 면과 색상 상태를 추가한다. 앵글/가구는 Task 10–11에서. 파일을 아래 전체로 교체:

- [ ] **Step 1: Room3D를 솔리드+색상 버전으로 교체**

```tsx
"use client";

import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useMemo, useState } from "react";
import * as THREE from "three";
import type { EdgeDTO, VertexDTO } from "@/lib/api";
import { estimateSurfaces, type Point3, type Quad } from "@/lib/room3d";

function useRoomGeom(vertices: VertexDTO[], edges: EdgeDTO[]) {
  return useMemo(() => {
    const map = new Map(vertices.map((v) => [v.id, v]));
    const pts: number[] = [];
    for (const e of edges) {
      const a = map.get(e.startVertexId);
      const b = map.get(e.endVertexId);
      if (!a || !b) continue;
      pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    const box = new THREE.Box3();
    vertices.forEach((v) => box.expandByPoint(new THREE.Vector3(v.x, v.y, v.z)));
    const center = new THREE.Vector3();
    box.getCenter(center);
    const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1);
    const minY = box.min.y;
    const surfaces = estimateSurfaces(vertices, edges);
    return { linePositions: new Float32Array(pts), center, radius, minY, surfaces };
  }, [vertices, edges]);
}

function FloorMesh({ floor, color }: { floor: Point3[]; color: string }) {
  const geom = useMemo(() => {
    // 바닥 폴리곤을 삼각형 팬으로 채운다.
    const g = new THREE.BufferGeometry();
    const verts: number[] = [];
    for (let i = 1; i < floor.length - 1; i++) {
      verts.push(...floor[0], ...floor[i], ...floor[i + 1]);
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }, [floor]);
  return (
    <mesh geometry={geom}>
      <meshStandardMaterial color={color} side={THREE.DoubleSide} />
    </mesh>
  );
}

function WallMesh({ quad, color }: { quad: Quad; color: string }) {
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const [a, b, c, d] = quad;
    g.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3),
    );
    g.computeVertexNormals();
    return g;
  }, [quad]);
  return (
    <mesh geometry={geom}>
      <meshStandardMaterial color={color} side={THREE.DoubleSide} transparent opacity={0.85} />
    </mesh>
  );
}

function Outline({ positions }: { positions: Float32Array }) {
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return g;
  }, [positions]);
  return (
    <lineSegments geometry={geom}>
      <lineBasicMaterial color="#8b95a1" />
    </lineSegments>
  );
}

export function Room3D({ vertices, edges }: { vertices: VertexDTO[]; edges: EdgeDTO[] }) {
  const [wallColor, setWallColor] = useState("#dbe4ff");
  const [floorColor, setFloorColor] = useState("#f1f3f5");
  const geom = useRoomGeom(vertices, edges);

  if (vertices.length === 0) {
    return (
      <div className="toss-card text-sm text-[--color-weak]">
        3D 데이터가 없습니다. 재구성을 실행하세요.
      </div>
    );
  }

  const { linePositions, center, surfaces } = geom;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
      <div className="h-[70vh] w-full overflow-hidden rounded-2xl bg-[#f8f9fa] shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
        <Canvas camera={{ position: [4, 4, 4], fov: 50 }}>
          <ambientLight intensity={0.7} />
          <directionalLight position={[5, 8, 5]} intensity={0.8} />
          <group position={[-center.x, -center.y, -center.z]}>
            {surfaces.ok && surfaces.floor && (
              <>
                <FloorMesh floor={surfaces.floor} color={floorColor} />
                {surfaces.walls.map((q, i) => (
                  <WallMesh key={i} quad={q} color={wallColor} />
                ))}
              </>
            )}
            <Outline positions={linePositions} />
          </group>
          <OrbitControls makeDefault />
          <gridHelper args={[20, 20, "#e5e8eb", "#eef0f2"]} position={[0, -0.001, 0]} />
        </Canvas>
      </div>

      <div className="toss-card space-y-5">
        <div>
          <h3 className="mb-3 text-sm font-bold text-[--color-strong]">색상</h3>
          <label className="mb-2 flex items-center justify-between text-sm text-[--color-body]">
            벽
            <input type="color" value={wallColor} onChange={(e) => setWallColor(e.target.value)} />
          </label>
          <label className="flex items-center justify-between text-sm text-[--color-body]">
            바닥
            <input type="color" value={floorColor} onChange={(e) => setFloorColor(e.target.value)} />
          </label>
          {!surfaces.ok && (
            <p className="mt-2 text-xs text-[--color-weak]">
              면 추정이 어려워 윤곽선으로 표시합니다.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: 빌드 + 테스트 확인**

Run: `npm run build && npm run test`
Expected: 빌드 성공, 테스트 PASS.

- [ ] **Step 3: Commit**

```bash
git add components/Room3D.tsx
git commit -m "feat: Room3D 솔리드 면 + 벽/바닥 색상"
```

---

## Task 10: Room3D — 멀티 앵글 프리셋

**Files:**
- Modify: `components/Room3D.tsx`

OrbitControls target을 방 중심(원점, group이 중심을 원점으로 이동함)으로 두고, 프리셋 버튼이 카메라 위치를 바꾼다. `OrbitControls`에 ref를 걸어 `object`(카메라)를 이동 후 `update()`.

- [ ] **Step 1: import와 ref/헬퍼 추가**

상단 import 수정:

```tsx
import { useMemo, useRef, useState } from "react";
```

그리고 `Room3D` 컴포넌트 본문 `const geom = useRoomGeom(...)` 아래에 추가:

```tsx
  const controlsRef = useRef<any>(null);

  const ANGLES: Record<string, Point3> = {
    정면: [0, 2, 6],
    좌측: [-6, 2, 0],
    우측: [6, 2, 0],
    탑뷰: [0, 8, 0.001],
    아이소: [5, 5, 5],
  };

  function setAngle(pos: Point3) {
    const c = controlsRef.current;
    if (!c) return;
    const d = geom.radius * 1.8;
    const len = Math.hypot(pos[0], pos[1], pos[2]) || 1;
    c.object.position.set((pos[0] / len) * d, (pos[1] / len) * d, (pos[2] / len) * d);
    c.target.set(0, 0, 0);
    c.update();
  }
```

(`Point3`는 이미 import됨. `any` ref는 drei 타입 회피용으로 허용.)

- [ ] **Step 2: OrbitControls에 ref 연결**

`<OrbitControls makeDefault />` 를 아래로 교체:

```tsx
          <OrbitControls ref={controlsRef} makeDefault target={[0, 0, 0]} />
```

- [ ] **Step 3: 컨트롤 패널에 앵글 버튼 추가**

컨트롤 패널 `<div className="toss-card space-y-5">` 안, 색상 `<div>` **위에** 추가:

```tsx
        <div>
          <h3 className="mb-3 text-sm font-bold text-[--color-strong]">각도</h3>
          <div className="flex flex-wrap gap-2">
            {Object.entries(ANGLES).map(([label, pos]) => (
              <button
                key={label}
                onClick={() => setAngle(pos)}
                className="rounded-lg bg-[#f2f4f6] px-3 py-2 text-xs font-semibold text-[--color-body] transition hover:bg-[#e5e8eb]"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
```

- [ ] **Step 4: 빌드 확인**

Run: `npm run build`
Expected: 성공.

- [ ] **Step 5: Commit**

```bash
git add components/Room3D.tsx
git commit -m "feat: Room3D 멀티 앵글 프리셋 버튼"
```

---

## Task 11: Room3D — 가구 배치(추가/드래그/편집) + FurniturePalette

**Files:**
- Create: `components/FurniturePalette.tsx`
- Modify: `components/Room3D.tsx`

- [ ] **Step 1: FurniturePalette 컴포넌트 생성**

`components/FurniturePalette.tsx`:

```tsx
"use client";

import { FURNITURE, FURNITURE_TYPES, type FurnitureItem, type FurnitureType } from "@/lib/room3d";

export function FurniturePalette({
  onAdd,
  selected,
  onUpdate,
  onRemove,
}: {
  onAdd: (type: FurnitureType) => void;
  selected: FurnitureItem | null;
  onUpdate: (patch: Partial<FurnitureItem>) => void;
  onRemove: () => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h3 className="mb-3 text-sm font-bold text-[--color-strong]">가구 추가</h3>
        <div className="flex flex-wrap gap-2">
          {FURNITURE_TYPES.map((t) => (
            <button
              key={t}
              onClick={() => onAdd(t)}
              className="rounded-lg bg-[#f2f4f6] px-3 py-2 text-xs font-semibold text-[--color-body] transition hover:bg-[#e5e8eb]"
            >
              {FURNITURE[t].label}
            </button>
          ))}
        </div>
      </div>

      {selected && (
        <div className="space-y-3 border-t border-[--color-line] pt-4">
          <h3 className="text-sm font-bold text-[--color-strong]">
            선택: {FURNITURE[selected.type].label}
          </h3>
          <label className="flex items-center justify-between text-sm text-[--color-body]">
            회전
            <input
              type="range"
              min={0}
              max={Math.PI * 2}
              step={0.05}
              value={selected.rotationY}
              onChange={(e) => onUpdate({ rotationY: Number(e.target.value) })}
            />
          </label>
          <label className="flex items-center justify-between text-sm text-[--color-body]">
            색상
            <input
              type="color"
              value={selected.color}
              onChange={(e) => onUpdate({ color: e.target.value })}
            />
          </label>
          <button
            onClick={onRemove}
            className="w-full rounded-lg bg-[#fff5f5] px-3 py-2 text-xs font-semibold text-[#f04452] transition hover:bg-[#ffe3e3]"
          >
            삭제
          </button>
        </div>
      )}
      <p className="text-xs text-[--color-weak]">가구를 클릭해 선택하고, 드래그로 이동하세요.</p>
    </div>
  );
}
```

- [ ] **Step 2: Room3D에 가구 상태 + 3D 렌더 + 드래그 추가**

`components/Room3D.tsx` 수정:

(a) import 추가:

```tsx
import { ThreeEvent, useThree } from "@react-three/fiber";
import {
  estimateSurfaces,
  FURNITURE,
  type FurnitureItem,
  type FurnitureType,
  type Point3,
  type Quad,
} from "@/lib/room3d";
import { FurniturePalette } from "@/components/FurniturePalette";
```

(기존 `import { estimateSurfaces, type Point3, type Quad } from "@/lib/room3d";` 는 위 통합 import로 대체. `import { Canvas } ...` 줄에 `Canvas`만 남기고 `ThreeEvent, useThree`는 fiber에서 함께 import.)

(b) 가구 메쉬 + 드래그 씬 컴포넌트를 파일 상단(`export function Room3D` 위)에 추가:

```tsx
function FurnitureMesh({
  item,
  floorY,
  selected,
  onSelect,
  onDrag,
  onDragState,
}: {
  item: FurnitureItem;
  floorY: number;
  selected: boolean;
  onSelect: () => void;
  onDrag: (x: number, z: number) => void;
  onDragState: (dragging: boolean) => void;
}) {
  const def = FURNITURE[item.type];
  const [w, h, d] = def.size;
  const { camera, gl } = useThree();
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorY), [floorY]);

  function onDown(e: ThreeEvent<PointerEvent>) {
    e.stopPropagation();
    onSelect();
    onDragState(true);
    (e.target as Element).setPointerCapture?.(e.pointerId);
  }
  function onMove(e: ThreeEvent<PointerEvent>) {
    if (e.buttons !== 1) return;
    e.stopPropagation();
    const rect = gl.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    if (ray.ray.intersectPlane(plane, hit)) onDrag(hit.x, hit.z);
  }
  function onUp(e: ThreeEvent<PointerEvent>) {
    onDragState(false);
    (e.target as Element).releasePointerCapture?.(e.pointerId);
  }

  return (
    <mesh
      position={[item.position[0], floorY + h / 2, item.position[1]]}
      rotation={[0, item.rotationY, 0]}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
    >
      <boxGeometry args={[w, h, d]} />
      <meshStandardMaterial
        color={item.color}
        emissive={selected ? "#3182f6" : "#000000"}
        emissiveIntensity={selected ? 0.25 : 0}
      />
    </mesh>
  );
}
```

(c) `Room3D` 본문에 상태 추가(`const [floorColor...]` 아래):

```tsx
  const [items, setItems] = useState<FurnitureItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const selected = items.find((it) => it.id === selectedId) ?? null;

  function addFurniture(type: FurnitureType) {
    const id = crypto.randomUUID();
    setItems((prev) => [
      ...prev,
      { id, type, position: [0, 0], rotationY: 0, color: FURNITURE[type].defaultColor },
    ]);
    setSelectedId(id);
  }
  function updateItem(id: string, patch: Partial<FurnitureItem>) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }
  function removeSelected() {
    if (!selectedId) return;
    setItems((prev) => prev.filter((it) => it.id !== selectedId));
    setSelectedId(null);
  }
```

(d) 씬 `<group ...>` 안, `<Outline .../>` 아래에 가구 렌더 추가. 가구는 방 중심 이동 group 안에 있어야 좌표가 맞으므로 같은 group 내부에 둔다:

```tsx
            {items.map((it) => (
              <FurnitureMesh
                key={it.id}
                item={it}
                floorY={geom.minY}
                selected={it.id === selectedId}
                onSelect={() => setSelectedId(it.id)}
                onDrag={(x, z) => updateItem(it.id, { position: [x, z] })}
                onDragState={setDragging}
              />
            ))}
```

(e) 드래그 중 OrbitControls 비활성화. `<OrbitControls ... />` 를:

```tsx
          <OrbitControls ref={controlsRef} makeDefault target={[0, 0, 0]} enabled={!dragging} />
```

(f) 컨트롤 패널에 팔레트 추가. 색상 `<div>` 아래(같은 `toss-card` 안)에:

```tsx
        <div className="border-t border-[--color-line] pt-4">
          <FurniturePalette
            onAdd={addFurniture}
            selected={selected}
            onUpdate={(patch) => selectedId && updateItem(selectedId, patch)}
            onRemove={removeSelected}
          />
        </div>
```

주의: `FurnitureMesh`는 방 중심 이동 group 내부에 있으나 드래그는 world 좌표 평면(floorY, group 이동 전 좌표)과 교차한다. group이 `position={[-center.x,-center.y,-center.z]}`로 이동하므로, 드래그 평면도 같은 이동을 반영해야 한다. 이를 단순화하기 위해 **가구 group을 방 이동 group 밖(월드)에 두지 말고**, 위 코드처럼 같은 group 안에 두되 드래그 평면 y는 `geom.minY - center.y`가 아니라 원본 `geom.minY`를 쓰고, 교차한 world 좌표에서 다시 `+center`를 더해 로컬로 변환한다. 아래 Step 3에서 이 보정을 반영한다.

- [ ] **Step 3: 드래그 좌표를 group 로컬로 보정**

`FurnitureMesh`에 `offset: Point3` prop을 추가해(그룹 이동량 = `[center.x, center.y, center.z]`), 평면 교차 world 좌표에서 offset을 빼 로컬 좌표로 변환한다.

`FurnitureMesh` 시그니처에 `offset` 추가:

```tsx
  offset,
}: {
  ...
  offset: Point3;
}) {
```

평면을 world floorY 기준으로:

```tsx
  const plane = useMemo(
    () => new THREE.Plane(new THREE.Vector3(0, 1, 0), -(floorY - offset[1])),
    [floorY, offset],
  );
```

`onDrag` 호출을 로컬 변환:

```tsx
    if (ray.ray.intersectPlane(plane, hit)) onDrag(hit.x + offset[0], hit.z + offset[2]);
```

그리고 렌더에서 offset 전달:

```tsx
              <FurnitureMesh
                key={it.id}
                item={it}
                floorY={geom.minY}
                offset={[geom.center.x, geom.center.y, geom.center.z]}
                selected={it.id === selectedId}
                onSelect={() => setSelectedId(it.id)}
                onDrag={(x, z) => updateItem(it.id, { position: [x, z] })}
                onDragState={setDragging}
              />
```

- [ ] **Step 4: 빌드 + 테스트 확인**

Run: `npm run build && npm run test`
Expected: 빌드 성공, 테스트 PASS.

- [ ] **Step 5: Commit**

```bash
git add components/Room3D.tsx components/FurniturePalette.tsx
git commit -m "feat: Room3D 프리셋 가구 배치·드래그·편집"
```

---

## Task 12: 수동 통합 검증 + README 갱신

**Files:**
- Modify: `README.md`

- [ ] **Step 1: 개발 서버로 전체 흐름 확인**

Run: `npm run dev` 후 브라우저에서:
- 라이트 Toss 테마 적용 확인(배경/카드/버튼/폰트)
- 업로드 → 분석 → 점수정 → 재구성 4단계 정상 동작
- 3D 단계: 앵글 프리셋 5종, 벽/바닥 컬러 변경, 가구 추가/드래그 이동/회전/색상/삭제
- 면 추정 실패 데이터에서 윤곽선 폴백 + 안내 문구

Expected: 위 항목 모두 동작. (드래그 시 OrbitControls가 비활성인지, 색상이 즉시 반영되는지 확인.)

- [ ] **Step 2: README 구조 섹션 갱신**

`README.md` 의 `## 구조` 리스트에 아래 두 줄 추가:

```markdown
- `lib/room3d.ts` — 방 면(바닥/벽) 추정 + 프리셋 가구 정의 순수 함수
- `components/FurniturePalette.tsx` — 3D 가구 팔레트/편집 패널
```

그리고 `components/` 설명 줄의 `Room3D(와이어프레임)` 을 `Room3D(솔리드 면·색상·멀티앵글·가구 배치)` 로 수정.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: 3D 인터랙티브 기능 README 갱신"
```

---

## Self-Review 결과

- **Spec 커버리지:** Toss 토큰(T1-2) · 컴포넌트 리스킨(T3-6) · 면 추정+폴백(T7) · 가구 정의(T8) · 솔리드+색상(T9) · 멀티앵글(T10) · 가구 배치/드래그(T11) · 검증/문서(T12). 모든 스펙 섹션 커버.
- **비목표 준수:** 백엔드 저장/API 확장 없음, 모든 신규 상태 프론트 로컬. 파이프라인 로직·좌표·objectURL 로직 불변(리스킨 태스크에 명시).
- **타입 일관성:** `estimateSurfaces`/`Surfaces`/`Point3`/`Quad`/`FURNITURE`/`FurnitureItem`/`FurnitureType` 명칭이 Task 7·8·9·11에서 일치. `FurnitureMesh` offset 보정은 Task 11 Step 3에서 완결.
- **알려진 리스크:** 면 추정은 박스형 방 가정 → 비정형 방은 폴백. 드래그 좌표 보정(group offset)은 Step 3에서 처리. r3f OrbitControls ref 타입은 `any`로 회피.
