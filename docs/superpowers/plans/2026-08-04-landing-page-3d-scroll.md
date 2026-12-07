# 랜딩 페이지 (3D 스크롤 인터랙티브) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 홈(`/`)을 GSAP 스크롤 구동 + three.js 라이트 톤 랜딩 페이지로 새로 만들고, 기존 시뮬레이션 도구는 `/simulation`으로 이동한다.

**Architecture:** 순수 계산(좌표·카메라 프리셋·lerp)은 `lib/landing/*`에 두고 vitest로 TDD한다. three.js 씬 조립과 GSAP ScrollTrigger 연동은 `"use client"` 컴포넌트(`components/landing/*`)에서 `useEffect` 안에 imperative하게 구현한다(브라우저 전용, 단위 테스트 제외). 랜딩 페이지(`app/page.tsx`)가 이 컴포넌트들을 조립한다.

**Tech Stack:** Next 15 (app router), React 19, three 0.172, **gsap 3.12 + ScrollTrigger**(신규), Tailwind v4, vitest(node env).

**참고 스펙:** `docs/superpowers/specs/2026-08-04-landing-page-3d-scroll-design.md`

---

## 파일 구조

```
app/
  page.tsx                     # (교체) 랜딩 오케스트레이터
  simulation/page.tsx          # (신규) 기존 도구 이동
  globals.css                  # (수정) 랜딩 글래스/유틸 클래스 추가
components/landing/
  LandingNav.tsx               # fixed frosted nav + CTA
  HeroCanvas.tsx               # 히어로 three.js + 2D→3D 호버 모핑 + 틸트
  StepCard.tsx                 # 스텝 글래스 카드(프레젠테이션)
  Pipeline.tsx                 # sticky 캔버스 + 스텝 카드 + ScrollTrigger
  Showcase.tsx                 # orbit 3D + 레이어 토글
lib/landing/
  scroll.ts                    # lerp, CAMERA_PRESETS, footprintCoords (순수)
  scroll.test.ts
  roomScene.ts                 # wallPointPositions(순수) + buildRoomParts(THREE)
  roomScene.test.ts
  heroScene.ts                 # buildHero(THREE) + morph
  steps.ts                     # STEP 카피/메타 상수
package.json                   # (수정) gsap 추가
```

**주의:** `lib/landing/roomScene.ts`와 `heroScene.ts`는 THREE를 import하지만, vitest는 순수 함수(`wallPointPositions`, `footprintCoords` 등)만 테스트한다. THREE 조립 함수(`buildRoomParts`, `buildHero`)는 테스트하지 않으므로, 순수 함수는 THREE import 없이 계산 가능하도록 작성한다.

---

## Task 1: gsap 의존성 추가 + 시뮬레이션 페이지 이동

**Files:**
- Modify: `package.json`
- Create: `app/simulation/page.tsx`
- Delete(내용 교체 예정): `app/page.tsx` (Task 11에서 랜딩으로 교체)

- [ ] **Step 1: gsap 설치**

Run:
```bash
cd ~/AI-WEB && npm install gsap@^3.12
```
Expected: `package.json`의 dependencies에 `"gsap": "^3.12.x"` 추가, 에러 없음.

- [ ] **Step 2: 기존 홈을 시뮬레이션 경로로 복사**

Run:
```bash
cd ~/AI-WEB && mkdir -p app/simulation && git mv app/page.tsx app/simulation/page.tsx
```
Expected: `app/simulation/page.tsx` 존재, `app/page.tsx` 사라짐.

- [ ] **Step 3: 이동한 파일이 그대로 동작하는지 타입체크**

Run:
```bash
cd ~/AI-WEB && npx tsc --noEmit
```
Expected: 에러 없음(파일 이동만 했으므로 import 경로는 `@/` 절대경로라 영향 없음).

- [ ] **Step 4: 커밋**

```bash
cd ~/AI-WEB && git add package.json package-lock.json app/simulation/page.tsx && git commit -m "chore: gsap 추가 · 시뮬레이션 도구를 /simulation 으로 이동"
```

---

## Task 2: `lib/landing/scroll.ts` 순수 헬퍼 (TDD)

**Files:**
- Create: `lib/landing/scroll.ts`
- Test: `lib/landing/scroll.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

Create `lib/landing/scroll.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { lerp, CAMERA_PRESETS, footprintCoords, STEP_COUNT } from "@/lib/landing/scroll";

describe("lerp", () => {
  it("t=0 이면 a, t=1 이면 b", () => {
    expect(lerp(2, 10, 0)).toBe(2);
    expect(lerp(2, 10, 1)).toBe(10);
  });
  it("t=0.5 이면 중간값", () => {
    expect(lerp(0, 10, 0.5)).toBeCloseTo(5);
  });
});

describe("CAMERA_PRESETS", () => {
  it("스텝 수(9)만큼 존재한다", () => {
    expect(CAMERA_PRESETS).toHaveLength(STEP_COUNT);
    expect(STEP_COUNT).toBe(9);
  });
  it("각 프리셋은 유한한 pos/look 3요소를 가진다", () => {
    for (const p of CAMERA_PRESETS) {
      expect(p.pos).toHaveLength(3);
      expect(p.look).toHaveLength(3);
      for (const v of [...p.pos, ...p.look]) expect(Number.isFinite(v)).toBe(true);
    }
  });
});

describe("footprintCoords", () => {
  it("닫힌 폴리곤을 이루는 4점 이상을 반환한다", () => {
    const c = footprintCoords();
    expect(c.length).toBeGreaterThanOrEqual(4);
    for (const [x, z] of c) {
      expect(Number.isFinite(x)).toBe(true);
      expect(Number.isFinite(z)).toBe(true);
    }
  });
});
```

- [ ] **Step 2: 실패 확인**

Run: `cd ~/AI-WEB && npx vitest run lib/landing/scroll.test.ts`
Expected: FAIL — "Cannot find module '@/lib/landing/scroll'".

- [ ] **Step 3: 구현**

Create `lib/landing/scroll.ts`:
```ts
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

/** STEP 0~8 각 단계의 카메라 위치/시선. Pipeline이 GSAP로 이 값으로 tween한다. */
export const CAMERA_PRESETS: CameraPreset[] = [
  { pos: [0, 5, 20], look: [0, 3, 0] }, // 0 INPUT
  { pos: [14, 12, 18], look: [0, 3, 0] }, // 1 JOINT INFERENCE
  { pos: [14, 12, 18], look: [0, 3, 0] }, // 2 SEGMENTATION
  { pos: [14, 12, 18], look: [0, 3, 0] }, // 3 GRAVITY FRAME
  { pos: [0, 26, 0.01], look: [0, 0, 0] }, // 4 WALL LINE (top-down)
  { pos: [0, 26, 0.01], look: [0, 0, 0] }, // 5 MERGE (top-down)
  { pos: [0, 20, 12], look: [0, 0, 0] }, // 6 CLOSURE
  { pos: [12, 15, 20], look: [0, 3, 0] }, // 7 EXTRUDE
  { pos: [15, 12, 15], look: [0, 3, 0] }, // 8 CORNERS
];

export const STEP_COUNT = CAMERA_PRESETS.length;
```

- [ ] **Step 4: 통과 확인**

Run: `cd ~/AI-WEB && npx vitest run lib/landing/scroll.test.ts`
Expected: PASS (3 describe, 5+ assertions).

- [ ] **Step 5: 커밋**

```bash
cd ~/AI-WEB && git add lib/landing/scroll.ts lib/landing/scroll.test.ts && git commit -m "feat(landing): 스크롤 카메라 프리셋·footprint 순수 헬퍼 + 테스트"
```

---

## Task 3: `lib/landing/roomScene.ts` — 순수 좌표 생성 (TDD)

**Files:**
- Create: `lib/landing/roomScene.ts` (이 태스크에선 순수 함수만)
- Test: `lib/landing/roomScene.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

Create `lib/landing/roomScene.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { wallPointPositions, furniturePointPositions } from "@/lib/landing/roomScene";
import { footprintCoords } from "@/lib/landing/scroll";

describe("wallPointPositions", () => {
  it("edge당 perEdge 개의 점을 3좌표(x,y,z)로 반환한다", () => {
    const coords = footprintCoords();
    const perEdge = 50;
    const pos = wallPointPositions(coords, 6, perEdge, 0);
    expect(pos).toHaveLength(coords.length * perEdge * 3);
  });
  it("모든 좌표가 유한하고 y는 [0, height] 범위", () => {
    const pos = wallPointPositions(footprintCoords(), 6, 30, 0);
    for (let i = 0; i < pos.length; i += 3) {
      expect(Number.isFinite(pos[i])).toBe(true);
      expect(pos[i + 1]).toBeGreaterThanOrEqual(0);
      expect(pos[i + 1]).toBeLessThanOrEqual(6);
      expect(Number.isFinite(pos[i + 2])).toBe(true);
    }
  });
  it("같은 seed면 결정적으로 동일한 결과", () => {
    const a = wallPointPositions(footprintCoords(), 6, 20, 42);
    const b = wallPointPositions(footprintCoords(), 6, 20, 42);
    expect(a).toEqual(b);
  });
});

describe("furniturePointPositions", () => {
  it("count 개의 점을 3좌표로 반환하고 모두 유한", () => {
    const pos = furniturePointPositions(200, 3, 0);
    expect(pos).toHaveLength(200 * 3);
    for (const v of pos) expect(Number.isFinite(v)).toBe(true);
  });
});
```

- [ ] **Step 2: 실패 확인**

Run: `cd ~/AI-WEB && npx vitest run lib/landing/roomScene.test.ts`
Expected: FAIL — module/export 없음.

- [ ] **Step 3: 순수 함수 구현**

Create `lib/landing/roomScene.ts` (THREE import 아직 없음 — 순수 파트 먼저):
```ts
// 방 3D 파트 생성. 순수 좌표 계산 함수는 아래(THREE 무관, 테스트 대상).
// THREE 조립 함수 buildRoomParts 는 Task 4 에서 같은 파일에 추가한다.

/** 결정적 의사난수(mulberry32). seed 고정 시 재현 가능한 포인트 클라우드. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** footprint 각 edge를 따라 perEdge 개의 벽 점을 노이즈와 함께 생성. [x,y,z,...] flat. */
export function wallPointPositions(
  coords: Array<[number, number]>,
  height: number,
  perEdge: number,
  seed = 1,
): number[] {
  const rand = rng(seed);
  const out: number[] = [];
  for (let i = 0; i < coords.length; i++) {
    const p1 = coords[i];
    const p2 = coords[(i + 1) % coords.length];
    const dx = p2[0] - p1[0];
    const dz = p2[1] - p1[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    for (let k = 0; k < perEdge; k++) {
      const t = rand();
      const off = (rand() - 0.5) * 0.4;
      const x = p1[0] + dx * t + nx * off;
      const z = p1[1] + dz * t + nz * off;
      const y = rand() * height;
      out.push(x, y, z);
    }
  }
  return out;
}

/** 방 내부에 흩어진 가구(폐기 대상) 점. [x,y,z,...] flat. */
export function furniturePointPositions(count: number, maxY: number, seed = 2): number[] {
  const rand = rng(seed);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    out.push((rand() - 0.5) * 8, rand() * maxY, (rand() - 0.5) * 6);
  }
  return out;
}
```

- [ ] **Step 4: 통과 확인**

Run: `cd ~/AI-WEB && npx vitest run lib/landing/roomScene.test.ts`
Expected: PASS.

- [ ] **Step 5: 커밋**

```bash
cd ~/AI-WEB && git add lib/landing/roomScene.ts lib/landing/roomScene.test.ts && git commit -m "feat(landing): 벽/가구 포인트 클라우드 좌표 생성기 + 테스트"
```

---

## Task 4: `roomScene.ts` — THREE 파트 조립 (`buildRoomParts`)

**Files:**
- Modify: `lib/landing/roomScene.ts` (하단에 추가)

테스트 없음(브라우저 전용 THREE 조립). Task 3의 순수 함수를 사용한다.

- [ ] **Step 1: `buildRoomParts` 추가**

`lib/landing/roomScene.ts` 상단에 import 추가:
```ts
import * as THREE from "three";
import { footprintCoords, ROOM_HEIGHT } from "@/lib/landing/scroll";
```

파일 하단에 추가:
```ts
const BLUE = 0x1428a0;
const CYAN = 0x00c6ff;
const RED = 0xff4949;
const WHITE = 0xffffff;

export type RoomParts = {
  inputPlanes: THREE.Group;
  pointCloud: THREE.Group;
  furniture: THREE.Points;
  fragLines: THREE.LineSegments;
  solidLines: THREE.Line;
  footprintFill: THREE.Mesh;
  extrudeMesh: THREE.Mesh;
  corners: THREE.Group;
  all: THREE.Object3D[];
};

/** 파이프라인/쇼케이스가 공유하는 방 3D 파트 전체를 만든다. 초기 visible=false. */
export function buildRoomParts(): RoomParts {
  const coords = footprintCoords();

  // STEP 0: 입력 이미지 평면(와이어)
  const inputPlanes = new THREE.Group();
  const planeGeo = new THREE.PlaneGeometry(3, 2);
  const planeMat = new THREE.MeshBasicMaterial({ color: BLUE, wireframe: true, transparent: true, opacity: 0.8 });
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(planeGeo, planeMat);
    const a = (i / 5) * Math.PI * 2;
    m.position.set(Math.cos(a) * 5, 2 + (i % 2), Math.sin(a) * 5);
    m.lookAt(0, 3, 0);
    inputPlanes.add(m);
  }

  // STEP 1~3: 포인트 클라우드(벽 + 가구)
  const pointCloud = new THREE.Group();
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute("position", new THREE.Float32BufferAttribute(wallPointPositions(coords, ROOM_HEIGHT, 60, 7), 3));
  const wallPts = new THREE.Points(wallGeo, new THREE.PointsMaterial({ color: BLUE, size: 0.12 }));
  const furnGeo = new THREE.BufferGeometry();
  furnGeo.setAttribute("position", new THREE.Float32BufferAttribute(furniturePointPositions(900, 3, 9), 3));
  const furniture = new THREE.Points(furnGeo, new THREE.PointsMaterial({ color: RED, size: 0.14, transparent: true, opacity: 0.85 }));
  pointCloud.add(wallPts, furniture);

  // STEP 4: 파편 벽선
  const fragPts: number[] = [];
  coords.forEach((pt, i) => {
    const next = coords[(i + 1) % coords.length];
    fragPts.push(pt[0], 0.1, pt[1]);
    fragPts.push(pt[0] * 0.5 + next[0] * 0.5 + 0.4, 0.1, pt[1] * 0.5 + next[1] * 0.5);
  });
  const fragGeo = new THREE.BufferGeometry();
  fragGeo.setAttribute("position", new THREE.Float32BufferAttribute(fragPts, 3));
  const fragLines = new THREE.LineSegments(fragGeo, new THREE.LineBasicMaterial({ color: CYAN }));

  // STEP 5: 병합 실선
  const solidVerts = coords.map((p) => new THREE.Vector3(p[0], 0.1, p[1]));
  solidVerts.push(solidVerts[0]);
  const solidLines = new THREE.Line(new THREE.BufferGeometry().setFromPoints(solidVerts), new THREE.LineBasicMaterial({ color: BLUE }));

  // STEP 6: footprint 폐곡
  const shape = new THREE.Shape();
  shape.moveTo(coords[0][0], coords[0][1]);
  for (let i = 1; i < coords.length; i++) shape.lineTo(coords[i][0], coords[i][1]);
  shape.closePath();
  const footprintFill = new THREE.Mesh(
    new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
  );
  footprintFill.rotation.x = Math.PI / 2;
  footprintFill.position.y = 0.1;

  // STEP 7: 3D 압출
  const extrudeGeo = new THREE.ExtrudeGeometry(shape, { depth: ROOM_HEIGHT, bevelEnabled: false });
  const extrudeMesh = new THREE.Mesh(
    extrudeGeo,
    new THREE.MeshPhysicalMaterial({ color: BLUE, metalness: 0.1, roughness: 0.2, transmission: 0.6, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
  );
  extrudeMesh.rotation.x = Math.PI / 2;
  extrudeMesh.position.y = ROOM_HEIGHT;
  extrudeMesh.scale.z = -1;
  const wire = new THREE.LineSegments(new THREE.EdgesGeometry(extrudeGeo), new THREE.LineBasicMaterial({ color: CYAN }));
  extrudeMesh.add(wire);

  // STEP 8: 코너 스피어
  const corners = new THREE.Group();
  const cGeo = new THREE.SphereGeometry(0.2, 16, 16);
  coords.forEach((pt) => {
    const bc = new THREE.Mesh(cGeo, new THREE.MeshBasicMaterial({ color: CYAN }));
    bc.position.set(pt[0], 0, pt[1]);
    const tc = new THREE.Mesh(cGeo, new THREE.MeshBasicMaterial({ color: WHITE }));
    tc.position.set(pt[0], ROOM_HEIGHT, pt[1]);
    corners.add(bc, tc);
  });

  const all = [inputPlanes, pointCloud, fragLines, solidLines, footprintFill, extrudeMesh, corners];
  all.forEach((o) => (o.visible = false));
  return { inputPlanes, pointCloud, furniture, fragLines, solidLines, footprintFill, extrudeMesh, corners, all };
}
```

- [ ] **Step 2: 타입체크**

Run: `cd ~/AI-WEB && npx tsc --noEmit`
Expected: 에러 없음.

- [ ] **Step 3: 순수 함수 테스트 여전히 통과**

Run: `cd ~/AI-WEB && npx vitest run lib/landing/roomScene.test.ts`
Expected: PASS (THREE import이 추가돼도 순수 함수 테스트는 영향 없음. vitest node 환경에서 three import 시 문제 없으면 통과; 만약 three가 node에서 import 에러를 내면 순수 함수를 `lib/landing/roomGeometry.ts`로 분리하고 test import를 그쪽으로 바꾼다).

- [ ] **Step 4: 커밋**

```bash
cd ~/AI-WEB && git add lib/landing/roomScene.ts && git commit -m "feat(landing): buildRoomParts — 방 3D 파트 조립(라이트 톤)"
```

---

## Task 5: `lib/landing/steps.ts` — 스텝 카피 상수

**Files:**
- Create: `lib/landing/steps.ts`

테스트 없음(정적 데이터).

- [ ] **Step 1: 작성**

Create `lib/landing/steps.ts`:
```ts
export type StepMeta = { no: string; tag: string; title: string; body: string };

/** STEP 0~8 카드 카피. landing.zip 레퍼런스 기반 요약. */
export const STEPS: StepMeta[] = [
  { no: "00", tag: "INPUT", title: "다중 뷰 RGB 촬영", body: "같은 방을 여러 각도에서 촬영한 RGB 이미지 N장을 입력으로 사용합니다. 각 코너가 최소 2개 뷰에서 겹치도록 촬영해야 하며, 이 covisibility가 복원 recall의 상한을 결정합니다." },
  { no: "01", tag: "JOINT INFERENCE", title: "다중 뷰 DA3 Joint Inference", body: "모든 이미지를 1회 호출로 DepthAnything3에 통과시켜 depth·카메라 파라미터를 동시에 추정하고, world point를 하나의 좌표계에 모읍니다." },
  { no: "02", tag: "SEGMENTATION", title: "Seg 분류 + 구조점 선별", body: "Mask2Former(ADE20K)로 각 점을 Wall/Floor/Ceiling/그 외로 분류합니다. 벽·천장·바닥 점만 남기고 가구(붉은색) 점은 폐기합니다." },
  { no: "03", tag: "GRAVITY FRAME", title: "중력 프레임 정렬 + Top-down 투영", body: "GeoCalib 중력 벡터로 world up을 구해 수직/수평을 맞추고, up에 수직인 두 축으로 벽 점을 top-down 투영합니다." },
  { no: "04", tag: "WALL LINE", title: "벽선 추출 — Manhattan-RANSAC vs NHH", body: "뷰마다 벽 점에서 직선을 추출합니다. 직교 방은 Manhattan-RANSAC, 비직교 방은 법선-투표 NHH가 상보적으로 동작합니다." },
  { no: "05", tag: "MERGE", title: "뷰 간 병합 (Span-aware Merge)", body: "방향·수직 오프셋·gap 세 조건을 모두 만족하는 벽선만 하나로 병합합니다. collinear하지만 떨어진 벽이 잘못 이어지는 것을 gap 조건이 차단합니다." },
  { no: "06", tag: "CLOSURE", title: "폐곡 조립 — Footprint", body: "병합된 벽선을 격자에 투영하고 occupancy 외곽 컨투어로 닫힌 직각 폴리곤(footprint)을 조립합니다." },
  { no: "07", tag: "EXTRUDE", title: "높이 추정 + 3D Extrude", body: "바닥·천장 점으로 층고를 구하고 실제 스케일을 복원해, footprint 폴리곤을 천장고까지 압출하여 metric 3D 방을 만듭니다." },
  { no: "08", tag: "CORNERS", title: "코너 부산물 (TC / BC)", body: "footprint 정점을 천장 코너(TC)·바닥 코너(BC)로 승격합니다. 가려진 코너까지 예측해 recall을 확보합니다." },
];
```

- [ ] **Step 2: 타입체크 + 커밋**

Run: `cd ~/AI-WEB && npx tsc --noEmit`
Expected: 에러 없음.
```bash
cd ~/AI-WEB && git add lib/landing/steps.ts && git commit -m "feat(landing): 파이프라인 스텝 카피 상수"
```

---

## Task 6: `lib/landing/heroScene.ts` — 히어로 씬 + 2D→3D 모핑

**Files:**
- Create: `lib/landing/heroScene.ts`

테스트 없음(THREE 조립).

- [ ] **Step 1: 작성**

Create `lib/landing/heroScene.ts`:
```ts
import * as THREE from "three";

const BLUE = 0x1428a0;
const CYAN = 0x00c6ff;

export type Hero = {
  group: THREE.Group;
  /** p=0 → 납작(2D처럼), p=1 → 완전한 3D 입체. */
  morph: (p: number) => void;
  /** rAF에서 호출: 부유 애니메이션. */
  tick: (t: number) => void;
};

/** 히어로 배경: 절차적 가구/도형. 기본 납작 → 호버 시 3D. 라이트 톤. */
export function buildHero(): Hero {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: BLUE, metalness: 0.1, roughness: 0.35, transparent: true, opacity: 0.9 });
  const edgeMat = new THREE.LineBasicMaterial({ color: CYAN, transparent: true, opacity: 0.6 });

  const specs: Array<{ geo: THREE.BufferGeometry; pos: [number, number, number] }> = [
    { geo: new THREE.BoxGeometry(2.4, 1.2, 1.4), pos: [-4, 0.5, 0] }, // 소파
    { geo: new THREE.BoxGeometry(1.6, 0.2, 1.0), pos: [0, -0.6, 1] }, // 테이블 상판
    { geo: new THREE.TorusGeometry(0.8, 0.28, 16, 40), pos: [3.4, 0.8, -1] }, // 도형
    { geo: new THREE.SphereGeometry(0.7, 24, 24), pos: [4.2, -0.8, 1.5] }, // 램프갓
    { geo: new THREE.BoxGeometry(1.0, 2.0, 0.4), pos: [-1.5, 1.2, -2] }, // 선반
  ];

  const items: THREE.Object3D[] = [];
  specs.forEach((s, i) => {
    const mesh = new THREE.Mesh(s.geo, mat);
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(s.geo), edgeMat));
    mesh.position.set(...s.pos);
    mesh.userData.baseY = s.pos[1];
    mesh.userData.phase = i;
    group.add(mesh);
    items.push(mesh);
  });

  function morph(p: number) {
    const clamped = Math.max(0, Math.min(1, p));
    items.forEach((m, i) => {
      // 납작(z,y 축소 + 정면) → 완전 입체 + 살짝 회전
      m.scale.set(1, THREE.MathUtils.lerp(0.06, 1, clamped), THREE.MathUtils.lerp(0.06, 1, clamped));
      m.rotation.y = THREE.MathUtils.lerp(0, 0.5 + i * 0.2, clamped);
      m.rotation.x = THREE.MathUtils.lerp(0, 0.15, clamped);
    });
  }

  function tick(t: number) {
    items.forEach((m) => {
      m.position.y = (m.userData.baseY as number) + Math.sin(t + (m.userData.phase as number)) * 0.15;
    });
  }

  morph(0);
  return { group, morph, tick };
}
```

- [ ] **Step 2: 타입체크 + 커밋**

Run: `cd ~/AI-WEB && npx tsc --noEmit`
Expected: 에러 없음.
```bash
cd ~/AI-WEB && git add lib/landing/heroScene.ts && git commit -m "feat(landing): 히어로 절차적 가구 씬 + 2D→3D morph"
```

---

## Task 7: `app/globals.css` — 랜딩 유틸/글래스 클래스 추가

**Files:**
- Modify: `app/globals.css` (파일 끝에 추가)

- [ ] **Step 1: 추가**

`app/globals.css` 맨 아래에 append:
```css
@layer components {
  /* 라이트 글래스 카드(랜딩 스텝) */
  .glass-lite {
    background: rgba(255, 255, 255, 0.72);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border: 1px solid rgba(20, 40, 160, 0.12);
    border-radius: 24px;
    transition:
      border-color 0.4s ease,
      box-shadow 0.4s ease,
      background 0.4s ease;
  }
  .glass-lite.active {
    border-color: rgba(0, 198, 255, 0.5);
    box-shadow: 0 0 30px rgba(0, 198, 255, 0.15);
    background: rgba(255, 255, 255, 0.9);
  }
  .tech-tag {
    font-family: var(--font-mono);
    font-size: 10.5px;
    font-weight: 600;
    color: #ffffff;
    background: #1428a0;
    padding: 4px 10px;
    border-radius: 999px;
  }
}
```

- [ ] **Step 2: 확인 + 커밋**

Run: `cd ~/AI-WEB && npx tsc --noEmit` (CSS는 영향 없음, 스모크)
```bash
cd ~/AI-WEB && git add app/globals.css && git commit -m "feat(landing): 라이트 글래스/테크태그 유틸 클래스"
```

---

## Task 8: `components/landing/LandingNav.tsx`

**Files:**
- Create: `components/landing/LandingNav.tsx`

- [ ] **Step 1: 작성**

Create `components/landing/LandingNav.tsx`:
```tsx
import Link from "next/link";

const TAGS = ["DA3-BASE", "Mask2Former", "GeoCalib"];

export function LandingNav() {
  return (
    <nav className="fixed inset-x-0 top-0 z-50 flex items-center justify-between border-b border-[rgba(20,40,160,0.08)] bg-[rgba(243,246,252,0.75)] px-6 py-4 backdrop-blur-xl sm:px-10">
      <div className="flex items-center gap-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#1428A0] text-sm font-black text-white">
          m
        </span>
        <span className="text-[15px] font-bold tracking-tight text-[#0B1220]">met·a·round</span>
      </div>
      <div className="flex items-center gap-2">
        <div className="hidden items-center gap-2 md:flex">
          {TAGS.map((t) => (
            <span key={t} className="tech-tag">
              {t}
            </span>
          ))}
        </div>
        <Link
          href="/simulation"
          className="ml-2 rounded-full bg-[#1428A0] px-4 py-2 text-[13px] font-semibold text-white transition-transform active:scale-95"
        >
          시뮬레이션 시작
        </Link>
      </div>
    </nav>
  );
}
```

- [ ] **Step 2: 타입체크 + 커밋**

Run: `cd ~/AI-WEB && npx tsc --noEmit`
Expected: 에러 없음.
```bash
cd ~/AI-WEB && git add components/landing/LandingNav.tsx && git commit -m "feat(landing): 라이트 frosted nav + CTA"
```

---

## Task 9: `components/landing/HeroCanvas.tsx`

**Files:**
- Create: `components/landing/HeroCanvas.tsx`

- [ ] **Step 1: 작성**

Create `components/landing/HeroCanvas.tsx`:
```tsx
"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import gsap from "gsap";
import { buildHero } from "@/lib/landing/heroScene";

/** 히어로 배경 three.js. 마우스 호버 시 2D→3D 모핑 + 틸트 패럴랙스. */
export function HeroCanvas() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, mount.clientWidth / mount.clientHeight, 0.1, 100);
    camera.position.set(0, 0, 11);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const key = new THREE.PointLight(0x00c6ff, 60, 60);
    key.position.set(6, 8, 8);
    scene.add(key);

    const hero = buildHero();
    scene.add(hero.group);

    const morphState = { p: 0 };
    const tilt = { x: 0, y: 0 };

    const onEnter = () => gsap.to(morphState, { p: 1, duration: 0.9, ease: "power3.out" });
    const onLeave = () => {
      gsap.to(morphState, { p: 0, duration: 0.9, ease: "power3.out" });
      gsap.to(tilt, { x: 0, y: 0, duration: 0.8 });
    };
    const onMove = (e: MouseEvent) => {
      const r = mount.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      gsap.to(tilt, { x: -py * 0.5, y: px * 0.7, duration: 0.6 });
    };
    mount.addEventListener("mouseenter", onEnter);
    mount.addEventListener("mouseleave", onLeave);
    mount.addEventListener("mousemove", onMove);

    let raf = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      hero.morph(morphState.p);
      hero.tick(t);
      hero.group.rotation.x = tilt.x;
      hero.group.rotation.y = tilt.y + Math.sin(t * 0.1) * 0.05;
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      mount.removeEventListener("mouseenter", onEnter);
      mount.removeEventListener("mouseleave", onLeave);
      mount.removeEventListener("mousemove", onMove);
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  return <div ref={mountRef} className="absolute inset-0" />;
}
```

- [ ] **Step 2: 타입체크 + 커밋**

Run: `cd ~/AI-WEB && npx tsc --noEmit`
Expected: 에러 없음.
```bash
cd ~/AI-WEB && git add components/landing/HeroCanvas.tsx && git commit -m "feat(landing): 히어로 캔버스 — 2D→3D 호버 모핑·틸트"
```

---

## Task 10: `components/landing/StepCard.tsx` + `Pipeline.tsx`

**Files:**
- Create: `components/landing/StepCard.tsx`
- Create: `components/landing/Pipeline.tsx`

- [ ] **Step 1: StepCard 작성**

Create `components/landing/StepCard.tsx`:
```tsx
import type { StepMeta } from "@/lib/landing/steps";

export function StepCard({
  step,
  active,
  photo,
}: {
  step: StepMeta;
  active: boolean;
  photo?: string;
}) {
  return (
    <div className={`glass-lite w-full p-8 ${active ? "active" : ""}`}>
      <span className="tech-tag mb-3 inline-block">
        STEP {step.no} · {step.tag}
      </span>
      <h3 className="mb-2 text-xl font-bold text-[#0B1220]">{step.title}</h3>
      <p className="text-sm leading-relaxed text-[#4A5568]">{step.body}</p>
      {photo && (
        <img
          src={photo}
          alt={step.title}
          className="mt-4 h-40 w-full rounded-xl object-cover"
        />
      )}
    </div>
  );
}
```

- [ ] **Step 2: Pipeline 작성**

Create `components/landing/Pipeline.tsx`:
```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { buildRoomParts, type RoomParts } from "@/lib/landing/roomScene";
import { CAMERA_PRESETS } from "@/lib/landing/scroll";
import { STEPS } from "@/lib/landing/steps";

const PHOTOS = [
  "/real_rooms/20260603_220600.jpg",
  "/real_rooms/20260603_220607.jpg",
  "/real_rooms/20260603_220613.jpg",
];

/** 스텝 index에 따라 어떤 파트를 보일지 결정하고 카메라를 이동. */
function applyStep(index: number, parts: RoomParts, camera: THREE.PerspectiveCamera, look: THREE.Vector3) {
  parts.all.forEach((o) => (o.visible = false));
  switch (index) {
    case 0:
      parts.inputPlanes.visible = true;
      break;
    case 1:
      parts.pointCloud.visible = true;
      parts.furniture.visible = true;
      gsap.to((parts.furniture.material as THREE.PointsMaterial), { opacity: 0.85, duration: 0.6 });
      break;
    case 2:
      parts.pointCloud.visible = true;
      parts.furniture.visible = true;
      gsap.to((parts.furniture.material as THREE.PointsMaterial), { opacity: 0.2, duration: 1 });
      break;
    case 3:
      parts.pointCloud.visible = true;
      parts.furniture.visible = false;
      gsap.fromTo(parts.pointCloud.rotation, { z: 0.3, x: 0.2 }, { z: 0, x: 0, duration: 1.4, ease: "back.out(1.7)" });
      break;
    case 4:
      parts.fragLines.visible = true;
      break;
    case 5:
      parts.solidLines.visible = true;
      break;
    case 6:
      parts.footprintFill.visible = true;
      parts.solidLines.visible = true;
      break;
    case 7:
      parts.extrudeMesh.visible = true;
      gsap.fromTo(parts.extrudeMesh.scale, { z: -0.01 }, { z: -1, duration: 1.4, ease: "power2.out" });
      break;
    case 8:
      parts.extrudeMesh.visible = true;
      parts.corners.visible = true;
      parts.corners.children.forEach((c) => {
        c.scale.set(0.01, 0.01, 0.01);
        gsap.to(c.scale, { x: 1, y: 1, z: 1, duration: 1, ease: "elastic.out(1, 0.4)" });
      });
      break;
  }
  const preset = CAMERA_PRESETS[index];
  gsap.to(camera.position, {
    x: preset.pos[0],
    y: preset.pos[1],
    z: preset.pos[2],
    duration: 1.4,
    ease: "power2.inOut",
    onUpdate: () => camera.lookAt(look),
  });
  gsap.to(look, { x: preset.look[0], y: preset.look[1], z: preset.look[2], duration: 1.4, ease: "power2.inOut" });
}

export function Pipeline() {
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const mount = canvasWrapRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, mount.clientWidth / mount.clientHeight, 0.1, 1000);
    camera.position.set(0, 5, 20);
    const look = new THREE.Vector3(0, 3, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const key = new THREE.PointLight(0x00c6ff, 80, 100);
    key.position.set(8, 14, 10);
    scene.add(key);

    const parts = buildRoomParts();
    parts.all.forEach((o) => scene.add(o));

    applyStep(0, parts, camera, look);

    const triggers = sectionRefs.current.map((el, i) =>
      el
        ? ScrollTrigger.create({
            trigger: el,
            start: "top 55%",
            end: "bottom 55%",
            onEnter: () => {
              setActiveStep(i);
              applyStep(i, parts, camera, look);
            },
            onEnterBack: () => {
              setActiveStep(i);
              applyStep(i, parts, camera, look);
            },
          })
        : null,
    );

    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      camera.lookAt(look);
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      triggers.forEach((t) => t?.kill());
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <section id="pipeline" className="relative mx-auto max-w-7xl px-6 py-24 sm:px-10">
      <div className="mb-12 text-center">
        <div className="mb-3 font-mono text-xs font-semibold tracking-[0.08em] text-[#1428A0]">PIPELINE</div>
        <h2 className="text-3xl font-extrabold text-[#0B1220]">8-Step Reconstruction Pipeline</h2>
      </div>
      <div className="flex flex-col gap-8 md:flex-row md:items-start">
        {/* 스텝 카드 (좌) */}
        <div className="order-2 w-full space-y-[40vh] md:order-1 md:w-[42%]">
          {STEPS.map((step, i) => (
            <div
              key={step.no}
              ref={(el) => {
                sectionRefs.current[i] = el;
              }}
              className="flex min-h-[50vh] items-center"
            >
              <StepCardClient step={step} active={activeStep === i} photo={i === 0 ? PHOTOS[0] : undefined} />
            </div>
          ))}
        </div>
        {/* sticky 캔버스 (우) */}
        <div className="order-1 md:order-2 md:w-[58%]">
          <div className="sticky top-24 h-[70vh] overflow-hidden rounded-3xl border border-[rgba(20,40,160,0.12)] bg-[radial-gradient(ellipse_at_50%_40%,#ffffff,#EAF0FB_70%)]">
            <div ref={canvasWrapRef} className="h-full w-full" />
          </div>
        </div>
      </div>
    </section>
  );
}

// StepCard 를 클라이언트 트리에서 쓰기 위한 재노출 (StepCard 는 서버/클라 모두 안전한 순수 프레젠테이션).
import { StepCard as StepCardClient } from "@/components/landing/StepCard";
```

> 주: `import`는 파일 상단으로 옮겨도 되지만, 명확성을 위해 위처럼 마지막에 두면 안 된다 — **Step 3에서 상단으로 이동**한다.

- [ ] **Step 3: import 정리**

`Pipeline.tsx` 최하단의 `import { StepCard as StepCardClient } ...` 줄을 잘라 파일 상단 import 블록(다른 import들 아래)으로 이동한다. 최종 상단 import 예:
```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { buildRoomParts, type RoomParts } from "@/lib/landing/roomScene";
import { CAMERA_PRESETS } from "@/lib/landing/scroll";
import { STEPS } from "@/lib/landing/steps";
import { StepCard as StepCardClient } from "@/components/landing/StepCard";
```

- [ ] **Step 4: 타입체크**

Run: `cd ~/AI-WEB && npx tsc --noEmit`
Expected: 에러 없음.

- [ ] **Step 5: 커밋**

```bash
cd ~/AI-WEB && git add components/landing/StepCard.tsx components/landing/Pipeline.tsx && git commit -m "feat(landing): 스텝 카드 + sticky 캔버스 파이프라인(ScrollTrigger)"
```

---

## Task 11: `components/landing/Showcase.tsx`

**Files:**
- Create: `components/landing/Showcase.tsx`

- [ ] **Step 1: 작성**

Create `components/landing/Showcase.tsx`:
```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { buildRoomParts, type RoomParts } from "@/lib/landing/roomScene";

type Layers = { points: boolean; footprint: boolean; mesh: boolean };

function applyLayers(parts: RoomParts, l: Layers) {
  parts.all.forEach((o) => (o.visible = false));
  parts.furniture.visible = false;
  if (l.points) parts.pointCloud.visible = true;
  if (l.footprint) {
    parts.footprintFill.visible = true;
    parts.solidLines.visible = true;
  }
  if (l.mesh) {
    parts.extrudeMesh.visible = true;
    parts.corners.visible = true;
  }
}

export function Showcase() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [layers, setLayers] = useState<Layers>({ points: true, footprint: true, mesh: true });
  const partsRef = useRef<RoomParts | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, mount.clientWidth / mount.clientHeight, 0.1, 1000);
    const target = new THREE.Vector3(0, 3, 0);
    let theta = 0.6;
    let phi = 1.1;
    let radius = 22;
    const apply = () => {
      camera.position.set(
        target.x + radius * Math.sin(phi) * Math.sin(theta),
        target.y + radius * Math.cos(phi),
        target.z + radius * Math.sin(phi) * Math.cos(theta),
      );
      camera.lookAt(target);
    };

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const key = new THREE.PointLight(0x00c6ff, 80, 100);
    key.position.set(8, 14, 10);
    scene.add(key);

    const parts = buildRoomParts();
    parts.pointCloud.rotation.set(0, 0, 0);
    parts.all.forEach((o) => scene.add(o));
    partsRef.current = parts;
    applyLayers(parts, { points: true, footprint: true, mesh: true });
    apply();

    let dragging = false;
    let lx = 0;
    let ly = 0;
    const dom = renderer.domElement;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
      dom.setPointerCapture(e.pointerId);
    };
    const onUp = () => (dragging = false);
    const onMoveP = (e: PointerEvent) => {
      if (!dragging) return;
      theta -= (e.clientX - lx) * 0.006;
      phi = Math.min(2.6, Math.max(0.3, phi - (e.clientY - ly) * 0.006));
      lx = e.clientX;
      ly = e.clientY;
      apply();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      radius = Math.min(40, Math.max(8, radius + e.deltaY * 0.02));
      apply();
    };
    dom.addEventListener("pointerdown", onDown);
    dom.addEventListener("pointerup", onUp);
    dom.addEventListener("pointermove", onMoveP);
    dom.addEventListener("wheel", onWheel, { passive: false });

    let raf = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      dom.removeEventListener("pointerdown", onDown);
      dom.removeEventListener("pointerup", onUp);
      dom.removeEventListener("pointermove", onMoveP);
      dom.removeEventListener("wheel", onWheel);
      renderer.dispose();
      if (dom.parentNode === mount) mount.removeChild(dom);
    };
  }, []);

  useEffect(() => {
    if (partsRef.current) applyLayers(partsRef.current, layers);
  }, [layers]);

  return (
    <section className="mx-auto max-w-6xl px-6 py-24 text-center sm:px-10">
      <div className="mb-3 font-mono text-xs font-semibold tracking-[0.08em] text-[#1428A0]">SHOWCASE</div>
      <h2 className="mb-3 text-3xl font-extrabold text-[#0B1220]">Interactive 3D Showcase</h2>
      <p className="mb-10 text-[15px] text-[#5F6B7A]">드래그로 회전하고 레이어를 켜고 끄며 재구성 결과를 살펴보세요.</p>
      <div className="relative mx-auto h-[70vh] max-w-5xl overflow-hidden rounded-3xl border border-[rgba(20,40,160,0.12)] bg-[radial-gradient(ellipse_at_50%_40%,#ffffff,#EAF0FB_70%)]">
        <div ref={mountRef} className="h-full w-full" />
        <div className="absolute right-6 top-6 min-w-[170px] rounded-2xl border border-[rgba(20,40,160,0.12)] bg-white/80 p-4 text-left backdrop-blur-md">
          <div className="mb-3 font-mono text-[11px] font-bold tracking-[0.06em] text-[#8A94A6]">LAYERS</div>
          {(["points", "footprint", "mesh"] as const).map((k) => (
            <label key={k} className="mb-2.5 flex cursor-pointer items-center gap-2.5 text-[13.5px] text-[#0B1220]">
              <input
                type="checkbox"
                checked={layers[k]}
                onChange={() => setLayers((s) => ({ ...s, [k]: !s[k] }))}
                className="h-4 w-4 accent-[#00C6FF]"
              />
              {k === "points" ? "Point Cloud" : k === "footprint" ? "Footprint" : "3D Mesh"}
            </label>
          ))}
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 2: 타입체크 + 커밋**

Run: `cd ~/AI-WEB && npx tsc --noEmit`
Expected: 에러 없음.
```bash
cd ~/AI-WEB && git add components/landing/Showcase.tsx && git commit -m "feat(landing): orbit 3D 쇼케이스 + 레이어 토글"
```

---

## Task 12: `app/page.tsx` — 랜딩 오케스트레이터

**Files:**
- Create: `app/page.tsx`

- [ ] **Step 1: 작성**

Create `app/page.tsx`:
```tsx
import Link from "next/link";
import { LandingNav } from "@/components/landing/LandingNav";
import { HeroCanvas } from "@/components/landing/HeroCanvas";
import { Pipeline } from "@/components/landing/Pipeline";
import { Showcase } from "@/components/landing/Showcase";

const FOOTER_TAGS = ["DA3-BASE", "Mask2Former ADE20K", "GeoCalib", "Depth Pro"];

export default function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F3F6FC] text-[#0B1220]">
      <LandingNav />

      {/* Hero */}
      <section className="relative flex min-h-screen items-center justify-center overflow-hidden">
        <HeroCanvas />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(243,246,252,0.1)_0%,rgba(243,246,252,0.5)_60%,#F3F6FC_96%)]" />
        <div className="relative px-6 pb-16 pt-32 text-center">
          <div className="mb-5 font-mono text-xs font-semibold tracking-[0.08em] text-[#1428A0]">
            GRADUATION PROJECT · COMPUTER VISION
          </div>
          <h1 className="mx-auto mb-6 max-w-4xl text-[clamp(36px,6vw,68px)] font-extrabold leading-[1.1] tracking-tight text-[#0B1220] [text-shadow:0_2px_30px_rgba(255,255,255,0.6)]">
            Multi-View 3D
            <br />
            Room Reconstruction
          </h1>
          <p className="mx-auto mb-9 max-w-xl text-[17px] leading-relaxed text-[#3D4A5C]">
            RGB 여러 장으로 벽선을 추출하고 닫힌 footprint를 조립해, 실형상 metric 3D 방을 복원합니다.
          </p>
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3">
            <a
              href="#pipeline"
              className="rounded-full bg-[#1428A0] px-7 py-3.5 text-[15px] font-semibold text-white shadow-[0_12px_30px_rgba(20,40,160,0.25)]"
            >
              파이프라인 보기 ↓
            </a>
            <Link
              href="/simulation"
              className="rounded-full border border-[rgba(20,40,160,0.2)] px-7 py-3.5 text-[15px] font-semibold text-[#1428A0] transition-colors hover:bg-white"
            >
              시뮬레이션 시작 →
            </Link>
          </div>
        </div>
      </section>

      <Pipeline />
      <Showcase />

      {/* CTA */}
      <section className="mx-auto max-w-4xl px-6 py-24 text-center">
        <h2 className="mb-4 text-3xl font-extrabold text-[#0B1220]">직접 사진을 올려 3D로 복원해보세요</h2>
        <p className="mb-8 text-[15px] text-[#5F6B7A]">업로드 → 점 수정 → 3D 재구성까지, 백엔드 없이 시뮬레이션 모드로 바로 체험할 수 있습니다.</p>
        <Link
          href="/simulation"
          className="inline-block rounded-full bg-[#1428A0] px-8 py-4 text-[15px] font-semibold text-white shadow-[0_12px_30px_rgba(20,40,160,0.25)]"
        >
          시뮬레이션 시작 →
        </Link>
      </section>

      {/* Footer */}
      <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 border-t border-[rgba(20,40,160,0.1)] px-6 py-14 sm:px-10">
        <div>
          <div className="mb-1.5 text-[15px] font-bold text-[#0B1220]">Room Reconstruction</div>
          <div className="text-[13px] text-[#5F6B7A]">Graduation Project · Computer Vision · 2026</div>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {FOOTER_TAGS.map((t) => (
            <span key={t} className="tech-tag">
              {t}
            </span>
          ))}
        </div>
      </footer>
    </div>
  );
}
```

- [ ] **Step 2: 타입체크**

Run: `cd ~/AI-WEB && npx tsc --noEmit`
Expected: 에러 없음.

- [ ] **Step 3: 커밋**

```bash
cd ~/AI-WEB && git add app/page.tsx && git commit -m "feat(landing): 랜딩 오케스트레이터(hero·pipeline·showcase·CTA·footer)"
```

---

## Task 13: 전체 빌드 검증 + 최종 커밋

**Files:** 없음(검증만)

- [ ] **Step 1: 전체 테스트**

Run: `cd ~/AI-WEB && npx vitest run`
Expected: 기존 + 신규(`lib/landing/*`) 테스트 모두 PASS.

- [ ] **Step 2: 프로덕션 빌드**

Run: `cd ~/AI-WEB && npm run build`
Expected: 성공. `/`(랜딩)과 `/simulation` 두 라우트가 빌드됨. 에러 없음.

빌드 실패 시 흔한 원인과 대응:
- `three`/`gsap`가 SSR에서 평가되어 오류 → 해당 컴포넌트에 `"use client"`가 있는지 확인(HeroCanvas/Pipeline/Showcase 모두 있음). 필요 시 `app/page.tsx`에서 `next/dynamic`의 `ssr:false`로 3D 컴포넌트를 로드하도록 변경.
- `ScrollTrigger` import 경로 오류 → `import { ScrollTrigger } from "gsap/ScrollTrigger"` 확인.

- [ ] **Step 3: 개발 서버 스모크(수동)**

Run: `cd ~/AI-WEB && npm run dev` 후 브라우저에서 `http://localhost:3000` 확인:
- 히어로에 도형이 보이고 마우스 올리면 입체로 변함.
- 스크롤 시 스텝 카드가 활성화되고 우측 3D가 스텝별로 변함.
- Showcase 드래그 회전 + 레이어 토글 동작.
- `/simulation`에서 기존 도구 정상 동작.

- [ ] **Step 4: 최종 커밋(변경 남았다면)**

```bash
cd ~/AI-WEB && git add -A && git commit -m "chore(landing): 빌드 검증 반영" || echo "변경 없음"
```

---

## Self-Review 체크리스트 결과

- **Spec coverage:** 라우팅(T1) · scroll 헬퍼(T2) · roomScene 순수+THREE(T3,T4) · steps(T5) · heroScene 2D→3D(T6) · 글래스 스타일(T7) · nav(T8) · hero 호버 모핑(T9) · sticky 파이프라인 ScrollTrigger(T10) · orbit showcase+레이어(T11) · 랜딩 조립/CTA/footer(T12) · 라이트 톤 전반 · 빌드검증(T13). 스펙의 모든 섹션 커버.
- **Placeholder scan:** 모든 코드 스텝에 실제 코드 포함. TODO/TBD 없음.
- **Type consistency:** `RoomParts`(roomScene) → Pipeline/Showcase에서 동일 사용. `applyStep`/`applyLayers` 시그니처 일관. `CAMERA_PRESETS`/`STEP_COUNT`/`footprintCoords`/`ROOM_HEIGHT` 이름 T2 정의와 소비처 일치. `StepMeta`(steps) → StepCard/Pipeline 일치.
```
