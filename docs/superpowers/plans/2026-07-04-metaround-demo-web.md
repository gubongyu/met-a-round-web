# met-a-round 데모 웹 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Spring 없이 브라우저에서 AI-Setup(FastAPI, `localhost:8000`)의 파이프라인(이미지 업로드 → analyze → 2D 점 수정 → reconstruct → 3D 뷰)을 한 흐름으로 검증하는 Next.js 데모 웹을 만든다.

**Architecture:** Next.js App Router 클라이언트 SPA. 대부분의 API는 브라우저 → AI-Setup 직결(CORS `*`). 예외로 파일 업로드만 Next Route Handler(`/api/upload`)가 중계해 AI 서버가 읽을 수 있는 절대경로에 저장하고 그 경로를 반환한다. 순수 로직(API 클라이언트, 좌표 변환, 수정 상태)은 TDD로, UI/3D는 빌드 후 수동 검증한다.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Tailwind CSS, Three.js (@react-three/fiber + @react-three/drei), Vitest.

---

## File Structure

```
AI-WEB/
├── package.json, tsconfig.json, next.config.mjs, postcss.config.mjs
├── tailwind 설정 (v4: app/globals.css 내 @import)
├── vitest.config.ts
├── .env.local.example
├── app/
│   ├── globals.css          # Tailwind import
│   ├── layout.tsx           # 전역 레이아웃
│   ├── page.tsx             # 4단계 상태 오케스트레이터
│   └── api/upload/route.ts  # 업로드 중계 (유일한 서버 코드)
├── lib/
│   ├── api.ts               # AI-Setup 타입 + 클라이언트 함수
│   ├── api.test.ts
│   ├── coords.ts            # 원본픽셀 ↔ 화면픽셀 좌표 변환
│   ├── coords.test.ts
│   ├── correction.ts        # vertex 이동/추가/삭제 순수 헬퍼
│   └── correction.test.ts
└── components/
    ├── Stepper.tsx
    ├── UploadPanel.tsx
    ├── CorrectionCanvas.tsx
    └── Room3D.tsx
```

---

### Task 1: 프로젝트 스캐폴딩

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.mjs`, `postcss.config.mjs`, `vitest.config.ts`, `app/globals.css`, `app/layout.tsx`, `app/page.tsx`, `.env.local.example`, `.gitignore`

- [ ] **Step 1: package.json 생성**

`~/AI-WEB/package.json`:
```json
{
  "name": "ai-web",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint",
    "test": "vitest run"
  },
  "dependencies": {
    "next": "15.1.6",
    "react": "19.0.0",
    "react-dom": "19.0.0",
    "three": "0.172.0",
    "@react-three/fiber": "9.0.0",
    "@react-three/drei": "9.121.4"
  },
  "devDependencies": {
    "@types/node": "22.10.7",
    "@types/react": "19.0.7",
    "@types/react-dom": "19.0.3",
    "@types/three": "0.172.0",
    "typescript": "5.7.3",
    "tailwindcss": "4.0.0",
    "@tailwindcss/postcss": "4.0.0",
    "postcss": "8.5.1",
    "vitest": "3.0.4"
  }
}
```

- [ ] **Step 2: 설정 파일 생성**

`tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

`next.config.mjs`:
```js
/** @type {import('next').NextConfig} */
const nextConfig = {};
export default nextConfig;
```

`postcss.config.mjs`:
```js
const config = { plugins: { "@tailwindcss/postcss": {} } };
export default config;
```

`vitest.config.ts`:
```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { environment: "node", include: ["lib/**/*.test.ts"] },
});
```

`.gitignore`:
```
node_modules
.next
next-env.d.ts
.env.local
*.tsbuildinfo
```

`.env.local.example`:
```
# 브라우저에서 호출할 AI-Setup 주소
NEXT_PUBLIC_AI_BASE=http://localhost:8000
# Next 서버가 업로드 파일을 저장할 절대경로 (AI-Setup 이 읽을 수 있어야 함)
AI_UPLOAD_DIR=~/AI-Setup/data/uploads
```

- [ ] **Step 3: 앱 셸 생성**

`app/globals.css`:
```css
@import "tailwindcss";
```

`app/layout.tsx`:
```tsx
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "met-a-round 데모",
  description: "AI-Setup 파이프라인 데모/테스트 툴",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="bg-neutral-950 text-neutral-100 antialiased">{children}</body>
    </html>
  );
}
```

`app/page.tsx` (임시 플레이스홀더 — Task 10에서 교체):
```tsx
export default function Page() {
  return <main className="p-8">met-a-round 데모 (구현 중)</main>;
}
```

- [ ] **Step 4: 의존성 설치 및 빌드 확인**

Run: `cd ~/AI-WEB && npm install && npm run build`
Expected: 설치 성공, `next build`가 에러 없이 완료(경고는 허용).

- [ ] **Step 5: Commit**

```bash
cd ~/AI-WEB
git add -A
git commit -m "chore: Next+Tailwind+Three 스캐폴딩"
```

---

### Task 2: API 클라이언트 (`lib/api.ts`)

**Files:**
- Create: `lib/api.ts`
- Test: `lib/api.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`lib/api.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyzeRoom, saveCorrection, reconstructRoom, getRoom, type RoomResponse } from "./api";

const BASE = "http://localhost:8000";
const fakeRoom: RoomResponse = {
  id: "r1", roomName: "거실", userId: "u1", status: "pending_correction",
  aiVertices: [], aiEdges: [], correctedVertices: [], correctedEdges: [],
  isCorrected: false, finalVertices: [], finalEdges: [],
};

function mockFetch(body: unknown, ok = true, status = 200) {
  return vi.fn().mockResolvedValue({
    ok, status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  });
}

afterEach(() => vi.restoreAllMocks());

describe("api client", () => {
  it("analyzeRoom posts to /api/v1/rooms/analyze with body", async () => {
    const f = mockFetch(fakeRoom, true, 201);
    vi.stubGlobal("fetch", f);
    const res = await analyzeRoom(BASE, {
      roomId: "r1", roomName: "거실", userId: "u1", imagePaths: ["/a.jpg"],
    });
    expect(f).toHaveBeenCalledWith(
      `${BASE}/api/v1/rooms/analyze`,
      expect.objectContaining({ method: "POST" }),
    );
    const [, init] = f.mock.calls[0];
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      roomId: "r1", roomName: "거실", userId: "u1", imagePaths: ["/a.jpg"],
    });
    expect(res).toEqual(fakeRoom);
  });

  it("getRoom GETs /api/v1/rooms/{id}", async () => {
    const f = mockFetch(fakeRoom);
    vi.stubGlobal("fetch", f);
    await getRoom(BASE, "r1");
    expect(f).toHaveBeenCalledWith(`${BASE}/api/v1/rooms/r1`, expect.objectContaining({ method: "GET" }));
  });

  it("saveCorrection PATCHes correction with vertices/edges", async () => {
    const f = mockFetch(fakeRoom);
    vi.stubGlobal("fetch", f);
    await saveCorrection(BASE, "r1", { vertices: [], edges: [] });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(`${BASE}/api/v1/rooms/r1/correction`);
    expect((init as RequestInit).method).toBe("PATCH");
  });

  it("reconstructRoom POSTs reconstruct", async () => {
    const f = mockFetch(fakeRoom);
    vi.stubGlobal("fetch", f);
    await reconstructRoom(BASE, "r1");
    expect(f).toHaveBeenCalledWith(`${BASE}/api/v1/rooms/r1/reconstruct`, expect.objectContaining({ method: "POST" }));
  });

  it("throws with server message on non-ok", async () => {
    const f = mockFetch({ detail: "모델 실패" }, false, 502);
    vi.stubGlobal("fetch", f);
    await expect(reconstructRoom(BASE, "r1")).rejects.toThrow(/모델 실패|502/);
  });
});
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `cd ~/AI-WEB && npx vitest run lib/api.test.ts`
Expected: FAIL — `./api`에서 export를 찾을 수 없음.

- [ ] **Step 3: 최소 구현**

`lib/api.ts`:
```ts
export type VertexDTO = {
  id: string;
  x: number;
  y: number;
  z: number;
  imageIndex: number | null;
  sourceVertexId: string | null;
};

export type EdgeDTO = {
  id: string;
  startVertexId: string;
  endVertexId: string;
};

export type RoomResponse = {
  id: string;
  roomName: string;
  userId: string;
  status: string;
  aiVertices: VertexDTO[];
  aiEdges: EdgeDTO[];
  correctedVertices: VertexDTO[];
  correctedEdges: EdgeDTO[];
  isCorrected: boolean;
  finalVertices: VertexDTO[];
  finalEdges: EdgeDTO[];
};

export type AnalyzeRequest = {
  roomId: string;
  roomName: string;
  userId: string;
  imagePaths: string[];
};

export type CorrectionRequest = {
  vertices: VertexDTO[];
  edges: EdgeDTO[];
};

async function parse(res: Response): Promise<RoomResponse> {
  if (!res.ok) {
    let msg = `요청 실패 (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) msg = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return (await res.json()) as RoomResponse;
}

const JSON_HEADERS = { "Content-Type": "application/json" };

export async function analyzeRoom(base: string, req: AnalyzeRequest): Promise<RoomResponse> {
  const res = await fetch(`${base}/api/v1/rooms/analyze`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(req),
  });
  return parse(res);
}

export async function getRoom(base: string, roomId: string): Promise<RoomResponse> {
  const res = await fetch(`${base}/api/v1/rooms/${roomId}`, { method: "GET" });
  return parse(res);
}

export async function saveCorrection(base: string, roomId: string, req: CorrectionRequest): Promise<RoomResponse> {
  const res = await fetch(`${base}/api/v1/rooms/${roomId}/correction`, {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify(req),
  });
  return parse(res);
}

export async function reconstructRoom(base: string, roomId: string): Promise<RoomResponse> {
  const res = await fetch(`${base}/api/v1/rooms/${roomId}/reconstruct`, { method: "POST" });
  return parse(res);
}
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `cd ~/AI-WEB && npx vitest run lib/api.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
cd ~/AI-WEB && git add lib/api.ts lib/api.test.ts && git commit -m "feat: AI-Setup API 클라이언트 + 타입"
```

---

### Task 3: 좌표 변환 헬퍼 (`lib/coords.ts`)

원본 이미지 픽셀 좌표(aiVertices)와 화면에 렌더된 `<img>` 픽셀 좌표를 상호 변환한다. `naturalWidth`가 다른 이미지에도 반응형으로 동작.

**Files:**
- Create: `lib/coords.ts`
- Test: `lib/coords.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`lib/coords.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { toScreen, toOriginal, type ImageBox } from "./coords";

const box: ImageBox = { naturalWidth: 1000, naturalHeight: 500, renderWidth: 500, renderHeight: 250 };

describe("coords", () => {
  it("toScreen scales original px down to render px", () => {
    expect(toScreen({ x: 200, y: 100 }, box)).toEqual({ x: 100, y: 50 });
  });
  it("toOriginal scales render px up to original px", () => {
    expect(toOriginal({ x: 100, y: 50 }, box)).toEqual({ x: 200, y: 100 });
  });
  it("round-trips", () => {
    const p = { x: 333, y: 111 };
    const r = toOriginal(toScreen(p, box), box);
    expect(r.x).toBeCloseTo(p.x, 5);
    expect(r.y).toBeCloseTo(p.y, 5);
  });
  it("handles zero natural size safely (returns input)", () => {
    const bad: ImageBox = { naturalWidth: 0, naturalHeight: 0, renderWidth: 500, renderHeight: 250 };
    expect(toScreen({ x: 10, y: 10 }, bad)).toEqual({ x: 10, y: 10 });
  });
});
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `cd ~/AI-WEB && npx vitest run lib/coords.test.ts`
Expected: FAIL — `./coords` 없음.

- [ ] **Step 3: 최소 구현**

`lib/coords.ts`:
```ts
export type Point = { x: number; y: number };

export type ImageBox = {
  naturalWidth: number;
  naturalHeight: number;
  renderWidth: number;
  renderHeight: number;
};

export function toScreen(p: Point, box: ImageBox): Point {
  if (!box.naturalWidth || !box.naturalHeight) return { x: p.x, y: p.y };
  return {
    x: (p.x / box.naturalWidth) * box.renderWidth,
    y: (p.y / box.naturalHeight) * box.renderHeight,
  };
}

export function toOriginal(p: Point, box: ImageBox): Point {
  if (!box.renderWidth || !box.renderHeight) return { x: p.x, y: p.y };
  return {
    x: (p.x / box.renderWidth) * box.naturalWidth,
    y: (p.y / box.renderHeight) * box.naturalHeight,
  };
}
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `cd ~/AI-WEB && npx vitest run lib/coords.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
cd ~/AI-WEB && git add lib/coords.ts lib/coords.test.ts && git commit -m "feat: 원본↔화면 좌표 변환 헬퍼"
```

---

### Task 4: 수정 상태 헬퍼 (`lib/correction.ts`)

vertex 이동/추가/삭제 순수 함수. 서버 라운드트립 규약(id/imageIndex/sourceVertexId/z 보존, 신규는 sourceVertexId=null) 보장. 삭제 시 연결 edge도 제거.

**Files:**
- Create: `lib/correction.ts`
- Test: `lib/correction.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`lib/correction.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { moveVertex, addVertex, deleteVertex } from "./correction";
import type { VertexDTO, EdgeDTO } from "./api";

const v = (id: string, x: number, y: number, imageIndex = 0): VertexDTO => ({
  id, x, y, z: 0, imageIndex, sourceVertexId: id,
});

describe("correction helpers", () => {
  it("moveVertex updates x,y and preserves id/imageIndex/sourceVertexId/z", () => {
    const verts = [v("a", 1, 1), v("b", 2, 2)];
    const out = moveVertex(verts, "a", 10, 20);
    expect(out.find((p) => p.id === "a")).toEqual({ id: "a", x: 10, y: 20, z: 0, imageIndex: 0, sourceVertexId: "a" });
    expect(out.find((p) => p.id === "b")).toEqual(verts[1]);
  });

  it("addVertex appends a new vertex with sourceVertexId null and given imageIndex", () => {
    const out = addVertex([], 5, 6, 2, () => "new-id");
    expect(out).toHaveLength(1);
    expect(out[0]).toEqual({ id: "new-id", x: 5, y: 6, z: 0, imageIndex: 2, sourceVertexId: null });
  });

  it("deleteVertex removes vertex and any edge touching it", () => {
    const verts = [v("a", 1, 1), v("b", 2, 2), v("c", 3, 3)];
    const edges: EdgeDTO[] = [
      { id: "e1", startVertexId: "a", endVertexId: "b" },
      { id: "e2", startVertexId: "b", endVertexId: "c" },
    ];
    const { vertices, edges: outEdges } = deleteVertex(verts, edges, "b");
    expect(vertices.map((p) => p.id)).toEqual(["a", "c"]);
    expect(outEdges).toEqual([]);
  });
});
```

- [ ] **Step 2: 테스트 실패 확인**

Run: `cd ~/AI-WEB && npx vitest run lib/correction.test.ts`
Expected: FAIL — `./correction` 없음.

- [ ] **Step 3: 최소 구현**

`lib/correction.ts`:
```ts
import type { EdgeDTO, VertexDTO } from "./api";

export function moveVertex(vertices: VertexDTO[], id: string, x: number, y: number): VertexDTO[] {
  return vertices.map((v) => (v.id === id ? { ...v, x, y } : v));
}

export function addVertex(
  vertices: VertexDTO[],
  x: number,
  y: number,
  imageIndex: number,
  genId: () => string = () => crypto.randomUUID(),
): VertexDTO[] {
  return [...vertices, { id: genId(), x, y, z: 0, imageIndex, sourceVertexId: null }];
}

export function deleteVertex(
  vertices: VertexDTO[],
  edges: EdgeDTO[],
  id: string,
): { vertices: VertexDTO[]; edges: EdgeDTO[] } {
  return {
    vertices: vertices.filter((v) => v.id !== id),
    edges: edges.filter((e) => e.startVertexId !== id && e.endVertexId !== id),
  };
}
```

- [ ] **Step 4: 테스트 통과 확인**

Run: `cd ~/AI-WEB && npx vitest run lib/correction.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
cd ~/AI-WEB && git add lib/correction.ts lib/correction.test.ts && git commit -m "feat: vertex 이동/추가/삭제 순수 헬퍼"
```

---

### Task 5: 업로드 중계 Route Handler (`app/api/upload/route.ts`)

multipart 파일을 받아 `AI_UPLOAD_DIR`에 `{uuid}.{ext}`로 저장하고 절대경로 배열을 반환. AI 서버가 그 경로를 읽는다.

**Files:**
- Create: `app/api/upload/route.ts`

- [ ] **Step 1: 구현 작성**

`app/api/upload/route.ts`:
```ts
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

const UPLOAD_DIR = process.env.AI_UPLOAD_DIR ?? "~/AI-Setup/data/uploads";

export async function POST(req: Request): Promise<NextResponse> {
  const form = await req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (files.length === 0) {
    return NextResponse.json({ error: "파일이 없습니다" }, { status: 400 });
  }

  await mkdir(UPLOAD_DIR, { recursive: true });

  const paths: string[] = [];
  for (const file of files) {
    const ext = path.extname(file.name) || ".jpg";
    const abs = path.join(UPLOAD_DIR, `${randomUUID()}${ext}`);
    const buf = Buffer.from(await file.arrayBuffer());
    await writeFile(abs, buf);
    paths.push(abs);
  }

  return NextResponse.json({ paths });
}
```

- [ ] **Step 2: 빌드로 타입/컴파일 확인**

Run: `cd ~/AI-WEB && npx tsc --noEmit`
Expected: 에러 없음.

- [ ] **Step 3: 수동 검증 (dev 서버)**

Run: `cd ~/AI-WEB && (npm run dev &) && sleep 5 && curl -s -F "files=@~/AI-Setup/data/real_rooms/20260603_220600.jpg" http://localhost:3000/api/upload`
Expected: `{"paths":["~/AI-Setup/data/uploads/<uuid>.jpg"]}`. 확인 후 dev 서버 종료(`pkill -f "next dev"`).

- [ ] **Step 4: Commit**

```bash
cd ~/AI-WEB && git add app/api/upload/route.ts && git commit -m "feat: 업로드 중계 route handler"
```

---

### Task 6: Stepper 컴포넌트 (`components/Stepper.tsx`)

4단계 진행 표시 + 클릭 이동.

**Files:**
- Create: `components/Stepper.tsx`

- [ ] **Step 1: 구현 작성**

`components/Stepper.tsx`:
```tsx
"use client";

export const STEPS = ["업로드", "분석", "점 수정", "3D 재구성"] as const;

export function Stepper({
  current,
  onSelect,
  maxReached,
}: {
  current: number;
  onSelect: (i: number) => void;
  maxReached: number;
}) {
  return (
    <ol className="flex gap-2">
      {STEPS.map((label, i) => {
        const active = i === current;
        const reachable = i <= maxReached;
        return (
          <li key={label}>
            <button
              disabled={!reachable}
              onClick={() => reachable && onSelect(i)}
              className={[
                "rounded-full px-4 py-1.5 text-sm font-medium transition",
                active ? "bg-sky-500 text-white" : reachable ? "bg-neutral-800 text-neutral-200 hover:bg-neutral-700" : "bg-neutral-900 text-neutral-600",
              ].join(" ")}
            >
              {i + 1}. {label}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
```

- [ ] **Step 2: 타입 확인**

Run: `cd ~/AI-WEB && npx tsc --noEmit`
Expected: 에러 없음.

- [ ] **Step 3: Commit**

```bash
cd ~/AI-WEB && git add components/Stepper.tsx && git commit -m "feat: Stepper 컴포넌트"
```

---

### Task 7: UploadPanel 컴포넌트 (`components/UploadPanel.tsx`)

파일 선택 + 미리보기 + roomName 입력 + 업로드/분석 트리거. 부모에 절대경로와 미리보기 URL, roomName을 전달.

**Files:**
- Create: `components/UploadPanel.tsx`

- [ ] **Step 1: 구현 작성**

`components/UploadPanel.tsx`:
```tsx
"use client";

import { useState } from "react";

export type UploadResult = {
  paths: string[];
  previews: string[]; // objectURL, imageIndex 순서와 일치
  roomName: string;
};

export function UploadPanel({
  busy,
  onAnalyze,
}: {
  busy: boolean;
  onAnalyze: (r: UploadResult) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [roomName, setRoomName] = useState("거실");
  const [error, setError] = useState<string | null>(null);

  const previews = files.map((f) => URL.createObjectURL(f));

  async function handleAnalyze() {
    setError(null);
    if (files.length === 0) {
      setError("이미지를 1장 이상 선택하세요");
      return;
    }
    try {
      const form = new FormData();
      files.forEach((f) => form.append("files", f));
      const res = await fetch("/api/upload", { method: "POST", body: form });
      if (!res.ok) throw new Error(`업로드 실패 (${res.status})`);
      const { paths } = (await res.json()) as { paths: string[] };
      onAnalyze({ paths, previews, roomName });
    } catch (e) {
      setError(e instanceof Error ? e.message : "업로드 오류");
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <label className="mb-1 block text-sm text-neutral-400">방 이름</label>
        <input
          value={roomName}
          onChange={(e) => setRoomName(e.target.value)}
          className="w-64 rounded bg-neutral-800 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-sky-500"
        />
      </div>
      <div>
        <label className="mb-1 block text-sm text-neutral-400">방 사진 (여러 장)</label>
        <input
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
          className="text-sm"
        />
      </div>
      {previews.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {previews.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={src} alt={`preview ${i}`} className="h-24 w-24 rounded object-cover" />
          ))}
        </div>
      )}
      {error && <p className="text-sm text-red-400">{error}</p>}
      <button
        onClick={handleAnalyze}
        disabled={busy}
        className="rounded bg-sky-500 px-5 py-2 text-sm font-medium text-white hover:bg-sky-400 disabled:opacity-50"
      >
        {busy ? "분석 중…" : "업로드 후 분석"}
      </button>
    </div>
  );
}
```

- [ ] **Step 2: 타입 확인**

Run: `cd ~/AI-WEB && npx tsc --noEmit`
Expected: 에러 없음.

- [ ] **Step 3: Commit**

```bash
cd ~/AI-WEB && git add components/UploadPanel.tsx && git commit -m "feat: UploadPanel 컴포넌트"
```

---

### Task 8: CorrectionCanvas 컴포넌트 (`components/CorrectionCanvas.tsx`)

이미지 위에 해당 `imageIndex`의 vertices를 SVG 점으로, edges를 선으로 표시. 드래그 이동, 클릭 추가, 선택+삭제. 좌표는 항상 원본 픽셀로 보관하고 렌더 시 `toScreen`, 저장 시 원본 그대로 사용.

**Files:**
- Create: `components/CorrectionCanvas.tsx`

- [ ] **Step 1: 구현 작성**

`components/CorrectionCanvas.tsx`:
```tsx
"use client";

import { useRef, useState } from "react";
import type { EdgeDTO, VertexDTO } from "@/lib/api";
import { toOriginal, toScreen, type ImageBox } from "@/lib/coords";
import { addVertex, deleteVertex, moveVertex } from "@/lib/correction";

type Mode = "move" | "add";

export function CorrectionCanvas({
  imageUrl,
  imageIndex,
  vertices,
  edges,
  onChange,
}: {
  imageUrl: string;
  imageIndex: number;
  vertices: VertexDTO[];
  edges: EdgeDTO[];
  onChange: (vertices: VertexDTO[], edges: EdgeDTO[]) => void;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  const [box, setBox] = useState<ImageBox | null>(null);
  const [mode, setMode] = useState<Mode>("move");
  const [selected, setSelected] = useState<string | null>(null);
  const dragging = useRef<string | null>(null);

  const shown = vertices.filter((v) => v.imageIndex === imageIndex);
  const shownIds = new Set(shown.map((v) => v.id));
  const shownEdges = edges.filter((e) => shownIds.has(e.startVertexId) && shownIds.has(e.endVertexId));

  function syncBox() {
    const img = imgRef.current;
    if (!img) return;
    setBox({
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
      renderWidth: img.clientWidth,
      renderHeight: img.clientHeight,
    });
  }

  function screenPos(v: VertexDTO) {
    if (!box) return { x: 0, y: 0 };
    return toScreen({ x: v.x, y: v.y }, box);
  }

  function localFromEvent(e: React.MouseEvent) {
    const rect = imgRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function handleSvgClick(e: React.MouseEvent) {
    if (mode !== "add" || !box) return;
    const local = localFromEvent(e);
    const orig = toOriginal(local, box);
    onChange(addVertex(vertices, orig.x, orig.y, imageIndex), edges);
  }

  function handleMouseMove(e: React.MouseEvent) {
    if (!dragging.current || !box) return;
    const orig = toOriginal(localFromEvent(e), box);
    onChange(moveVertex(vertices, dragging.current, orig.x, orig.y), edges);
  }

  function handleDelete() {
    if (!selected) return;
    const { vertices: v, edges: ed } = deleteVertex(vertices, edges, selected);
    setSelected(null);
    onChange(v, ed);
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <button
          onClick={() => setMode("move")}
          className={`rounded px-3 py-1 text-xs ${mode === "move" ? "bg-sky-500 text-white" : "bg-neutral-800"}`}
        >
          이동
        </button>
        <button
          onClick={() => setMode("add")}
          className={`rounded px-3 py-1 text-xs ${mode === "add" ? "bg-sky-500 text-white" : "bg-neutral-800"}`}
        >
          점 추가
        </button>
        <button
          onClick={handleDelete}
          disabled={!selected}
          className="rounded bg-red-600 px-3 py-1 text-xs text-white disabled:opacity-40"
        >
          선택 점 삭제
        </button>
        <span className="text-xs text-neutral-500">점 {shown.length}개</span>
      </div>

      <div className="relative inline-block select-none">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          src={imageUrl}
          alt={`view ${imageIndex}`}
          onLoad={syncBox}
          className="max-h-[70vh] w-auto rounded"
          draggable={false}
        />
        {box && (
          <svg
            className="absolute inset-0 h-full w-full"
            onClick={handleSvgClick}
            onMouseMove={handleMouseMove}
            onMouseUp={() => (dragging.current = null)}
            onMouseLeave={() => (dragging.current = null)}
          >
            {shownEdges.map((e) => {
              const a = shown.find((v) => v.id === e.startVertexId)!;
              const b = shown.find((v) => v.id === e.endVertexId)!;
              const pa = screenPos(a);
              const pb = screenPos(b);
              return <line key={e.id} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke="#38bdf8" strokeWidth={2} />;
            })}
            {shown.map((v) => {
              const p = screenPos(v);
              return (
                <circle
                  key={v.id}
                  cx={p.x}
                  cy={p.y}
                  r={7}
                  fill={selected === v.id ? "#f97316" : "#fbbf24"}
                  stroke="#000"
                  strokeWidth={1}
                  className="cursor-pointer"
                  onMouseDown={(ev) => {
                    ev.stopPropagation();
                    if (mode === "move") dragging.current = v.id;
                    setSelected(v.id);
                  }}
                />
              );
            })}
          </svg>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: 타입 확인**

Run: `cd ~/AI-WEB && npx tsc --noEmit`
Expected: 에러 없음.

- [ ] **Step 3: Commit**

```bash
cd ~/AI-WEB && git add components/CorrectionCanvas.tsx && git commit -m "feat: CorrectionCanvas 2D 드래그 수정"
```

---

### Task 9: Room3D 컴포넌트 (`components/Room3D.tsx`)

`finalVertices/finalEdges`를 Three.js 와이어프레임으로. bounding box 중심으로 카메라 자동 프레이밍, OrbitControls.

**Files:**
- Create: `components/Room3D.tsx`

- [ ] **Step 1: 구현 작성**

`components/Room3D.tsx`:
```tsx
"use client";

import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useMemo } from "react";
import * as THREE from "three";
import type { EdgeDTO, VertexDTO } from "@/lib/api";

function Wireframe({ vertices, edges }: { vertices: VertexDTO[]; edges: EdgeDTO[] }) {
  const { positions, center, radius } = useMemo(() => {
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
    const c = new THREE.Vector3();
    box.getCenter(c);
    const r = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1);
    return { positions: new Float32Array(pts), center: c, radius: r };
  }, [vertices, edges]);

  const lineGeom = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return g;
  }, [positions]);

  return (
    <group position={[-center.x, -center.y, -center.z]}>
      <lineSegments geometry={lineGeom}>
        <lineBasicMaterial color="#38bdf8" />
      </lineSegments>
      {vertices.map((v) => (
        <mesh key={v.id} position={[v.x, v.y, v.z]}>
          <sphereGeometry args={[radius * 0.015, 8, 8]} />
          <meshBasicMaterial color="#fbbf24" />
        </mesh>
      ))}
    </group>
  );
}

export function Room3D({ vertices, edges }: { vertices: VertexDTO[]; edges: EdgeDTO[] }) {
  if (vertices.length === 0) {
    return <p className="text-sm text-neutral-500">3D 데이터가 없습니다. 재구성을 실행하세요.</p>;
  }
  return (
    <div className="h-[70vh] w-full rounded bg-neutral-900">
      <Canvas camera={{ position: [3, 3, 3], fov: 50 }}>
        <ambientLight intensity={0.8} />
        <Wireframe vertices={vertices} edges={edges} />
        <OrbitControls />
        <gridHelper args={[10, 10, "#333", "#222"]} />
      </Canvas>
    </div>
  );
}
```

- [ ] **Step 2: 타입 확인**

Run: `cd ~/AI-WEB && npx tsc --noEmit`
Expected: 에러 없음.

- [ ] **Step 3: Commit**

```bash
cd ~/AI-WEB && git add components/Room3D.tsx && git commit -m "feat: Room3D 와이어프레임 뷰"
```

---

### Task 10: 페이지 오케스트레이터 (`app/page.tsx`)

4단계 상태 머신: 업로드 결과 → analyze → correction 편집/저장 → reconstruct → 3D. room 상태와 previews, 현재 편집 중인 vertices/edges를 보관.

**Files:**
- Modify: `app/page.tsx` (Task 1 플레이스홀더 교체)

- [ ] **Step 1: 구현 작성**

`app/page.tsx`:
```tsx
"use client";

import { useState } from "react";
import { Stepper } from "@/components/Stepper";
import { UploadPanel, type UploadResult } from "@/components/UploadPanel";
import { CorrectionCanvas } from "@/components/CorrectionCanvas";
import { Room3D } from "@/components/Room3D";
import {
  analyzeRoom,
  reconstructRoom,
  saveCorrection,
  type EdgeDTO,
  type RoomResponse,
  type VertexDTO,
} from "@/lib/api";

const AI_BASE = process.env.NEXT_PUBLIC_AI_BASE ?? "http://localhost:8000";

export default function Page() {
  const [step, setStep] = useState(0);
  const [maxReached, setMaxReached] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [previews, setPreviews] = useState<string[]>([]);
  const [room, setRoom] = useState<RoomResponse | null>(null);
  const [vertices, setVertices] = useState<VertexDTO[]>([]);
  const [edges, setEdges] = useState<EdgeDTO[]>([]);
  const [viewIdx, setViewIdx] = useState(0);

  function goto(i: number) {
    setStep(i);
    setMaxReached((m) => Math.max(m, i));
  }

  async function handleAnalyze(r: UploadResult) {
    setBusy(true);
    setError(null);
    try {
      const res = await analyzeRoom(AI_BASE, {
        roomId: crypto.randomUUID(),
        roomName: r.roomName,
        userId: crypto.randomUUID(),
        imagePaths: r.paths,
      });
      setPreviews(r.previews);
      setRoom(res);
      setVertices(res.aiVertices);
      setEdges(res.aiEdges);
      goto(1);
      goto(2);
    } catch (e) {
      setError(e instanceof Error ? e.message : "분석 실패");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveCorrection() {
    if (!room) return;
    setBusy(true);
    setError(null);
    try {
      const res = await saveCorrection(AI_BASE, room.id, { vertices, edges });
      setRoom(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "수정 저장 실패");
    } finally {
      setBusy(false);
    }
  }

  async function handleReconstruct() {
    if (!room) return;
    setBusy(true);
    setError(null);
    try {
      await saveCorrection(AI_BASE, room.id, { vertices, edges });
      const res = await reconstructRoom(AI_BASE, room.id);
      setRoom(res);
      goto(3);
    } catch (e) {
      setError(e instanceof Error ? e.message : "재구성 실패");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">met-a-round 데모</h1>
        <p className="text-sm text-neutral-400">AI-Setup 파이프라인 테스트 툴 · {AI_BASE}</p>
      </header>

      <Stepper current={step} onSelect={goto} maxReached={maxReached} />

      {error && <div className="rounded bg-red-950 px-4 py-2 text-sm text-red-300">{error}</div>}

      {step === 0 && <UploadPanel busy={busy} onAnalyze={handleAnalyze} />}

      {step === 2 && room && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {previews.map((_, i) => (
              <button
                key={i}
                onClick={() => setViewIdx(i)}
                className={`rounded px-3 py-1 text-xs ${viewIdx === i ? "bg-sky-500 text-white" : "bg-neutral-800"}`}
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
          <div className="flex gap-2">
            <button
              onClick={handleSaveCorrection}
              disabled={busy}
              className="rounded bg-neutral-700 px-4 py-2 text-sm hover:bg-neutral-600 disabled:opacity-50"
            >
              {busy ? "저장 중…" : "수정 저장"}
            </button>
            <button
              onClick={handleReconstruct}
              disabled={busy}
              className="rounded bg-sky-500 px-4 py-2 text-sm font-medium text-white hover:bg-sky-400 disabled:opacity-50"
            >
              {busy ? "재구성 중…" : "저장 후 3D 재구성"}
            </button>
          </div>
        </div>
      )}

      {step === 3 && room && <Room3D vertices={room.finalVertices} edges={room.finalEdges} />}
    </main>
  );
}
```

- [ ] **Step 2: 타입/빌드 확인**

Run: `cd ~/AI-WEB && npx tsc --noEmit && npm run build`
Expected: 에러 없음, 빌드 성공.

- [ ] **Step 3: Commit**

```bash
cd ~/AI-WEB && git add app/page.tsx && git commit -m "feat: 4단계 페이지 오케스트레이터"
```

---

### Task 11: 전체 수동 검증

**Files:** 없음 (검증만)

- [ ] **Step 1: 전체 테스트 실행**

Run: `cd ~/AI-WEB && npm run test`
Expected: 모든 단위 테스트 PASS (api 5 + coords 4 + correction 3 = 12).

- [ ] **Step 2: AI-Setup을 mock 전략으로 기동**

Run: `cd ~/AI-Setup && LAYOUT_STRATEGY=mock REGISTRATION_STRATEGY=mock poetry run uvicorn app.main:app --port 8000` (백그라운드)
Expected: `Application startup complete`. `curl -s localhost:8000/api/v1/health` 등으로 기동 확인(health 경로는 `app/interfaces/api/v1/health.py` 참고).

- [ ] **Step 3: 웹 dev 서버 기동 후 브라우저 흐름 검증**

Run: `cd ~/AI-WEB && npm run dev` 후 브라우저 `http://localhost:3000`.
검증 항목:
- 이미지 여러 장 선택 → "업로드 후 분석" → 점 수정 단계로 자동 이동, 이미지 위에 점 표시.
- 점 드래그 이동 / "점 추가" 모드 클릭 추가 / 점 선택 후 삭제 동작.
- "저장 후 3D 재구성" → 3D 단계로 이동, 와이어프레임이 마우스로 회전/줌 됨.
- Stepper로 이전 단계 이동 가능.
Expected: 위 항목 모두 동작. 콘솔에 치명적 에러 없음.

- [ ] **Step 4: 정리 및 문서 커밋**

Run: dev/uvicorn 서버 종료. README에 실행법(`.env.local` 복사, `npm install`, AI-Setup 기동, `npm run dev`) 기록 후:
```bash
cd ~/AI-WEB && git add -A && git commit -m "docs: 실행 방법 README"
```

---

## Self-Review

- **스펙 커버리지**: 업로드 중계(Task 5) / analyze·correction·reconstruct·get 클라이언트(Task 2) / 2D 드래그 수정(Task 4,8) / 3D 와이어프레임(Task 9) / 4단계 흐름(Task 6,10) / 좌표 스케일(Task 3,8) / 환경변수(Task 1) / 경량 테스트(Task 2,3,4,11) — 스펙 8개 섹션 모두 대응.
- **타입 일관성**: `VertexDTO`/`EdgeDTO`/`RoomResponse`는 Task 2에서 정의, 이후 태스크에서 `@/lib/api`로 import. `ImageBox`(Task 3), `UploadResult`(Task 7)도 정의 후 사용. `moveVertex/addVertex/deleteVertex` 시그니처가 Task 4 정의와 Task 8 사용에서 일치.
- **플레이스홀더**: 없음 — 모든 코드 스텝에 실제 코드 포함.
- **참고**: correction 저장은 GET 재조회 대신 서버가 반환한 RoomResponse를 그대로 신뢰(status 갱신 확인). reconstruct 전 최신 수정본을 한 번 더 저장해 누락 방지.
