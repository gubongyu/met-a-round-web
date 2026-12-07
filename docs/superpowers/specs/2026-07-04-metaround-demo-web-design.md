# met-a-round AI 데모 웹 — 설계 (Design)

- 날짜: 2026-07-04
- 스택: Next.js (App Router) + TypeScript + Tailwind CSS + Three.js (@react-three/fiber + @react-three/drei)
- 위치: `~/AI-WEB/`
- 대상 백엔드: AI-Setup (met-a-round AI Server, FastAPI) — 기본 `http://localhost:8000`

## 1. 목적

Spring Boot 없이 브라우저에서 직접 AI-Setup의 전체 파이프라인을 눈으로 확인하는 **개발자 데모/테스트 툴**. 한 화면 흐름으로:

**이미지 업로드 → analyze → 2D 점 수정(correction) → reconstruct → 3D 뷰**

프로덕션 사용자 서비스가 아니라, AI 서버 동작 검증용 경량 프론트엔드다.

## 2. 대상 API 계약 (AI-Setup)

CORS는 기본 `*` 허용이라 브라우저에서 직접 호출 가능. 모든 좌표/필드는 **camelCase** JSON.

| 메서드 | 경로 | 바디 | 응답 |
|---|---|---|---|
| POST | `/api/v1/rooms/analyze` | `{ roomId, roomName, userId, imagePaths[] }` | `RoomResponse` (201) |
| GET | `/api/v1/rooms/{roomId}` | — | `RoomResponse` |
| PATCH | `/api/v1/rooms/{roomId}/correction` | `{ vertices[], edges[] }` | `RoomResponse` |
| POST | `/api/v1/rooms/{roomId}/reconstruct` | — | `RoomResponse` |

### 타입 (camelCase)

```ts
type VertexDTO = {
  id: string;            // UUID
  x: number;
  y: number;
  z: number;
  imageIndex: number | null;
  sourceVertexId: string | null;
};

type EdgeDTO = {
  id: string;            // UUID
  startVertexId: string;
  endVertexId: string;
};

type RoomStatus = string; // pending_correction | completed | ...

type RoomResponse = {
  id: string;
  roomName: string;
  userId: string;
  status: RoomStatus;
  aiVertices: VertexDTO[];
  aiEdges: EdgeDTO[];
  correctedVertices: VertexDTO[];
  correctedEdges: EdgeDTO[];
  isCorrected: boolean;
  finalVertices: VertexDTO[];
  finalEdges: EdgeDTO[];
};
```

- **Phase 1 좌표계**: `aiVertices`는 각 이미지에 투영된 2D 픽셀 좌표 (`z`는 보통 0), `imageIndex`로 어느 이미지인지, `sourceVertexId`로 공통 3D 점과 연결.
- **Phase 2 좌표계**: `finalVertices`는 공통 metric 3D 좌표 (x, y, z 실제 값).

## 3. 아키텍처

- **Next.js App Router 클라이언트 SPA.** 대부분의 API 호출은 브라우저 → AI-Setup 직결.
- **단 하나의 서버 코드**: `POST /api/upload` Route Handler — 업로드 중계 전용.
  - 이유: `analyze`는 파일 바이트가 아니라 **AI 서버가 읽을 수 있는 로컬 파일 경로**만 받는다 (`ImageHandler`가 `Path(path).read_bytes()`로 절대경로 로드). 브라우저는 서버 파일시스템에 파일을 놓을 수 없으므로 Next 서버가 중계한다.
  - 동작: multipart 파일 수신 → `AI_UPLOAD_DIR`(절대경로 env)에 `{uuid}.{ext}` 로 저장 → 저장된 **절대경로 배열** 반환.
  - 전제: Next과 AI-Setup이 같은 머신(WSL)에서 실행되어 파일시스템을 공유한다.

```
브라우저 ──multipart──▶ Next /api/upload ──파일저장──▶ AI_UPLOAD_DIR (절대경로)
   │                         └──────── 절대경로[] ────────▶ 브라우저
   │
   └──analyze/correction/reconstruct/get──▶ AI-Setup :8000 (직결)
```

## 4. 사용자 흐름 (단일 페이지 4단계 스텝퍼)

1. **Upload** — 이미지 N장(≥1) 선택 → `/api/upload` → 절대경로 배열 + 미리보기(브라우저 objectURL).
2. **Analyze** — `roomId`(클라이언트에서 uuid 생성), `roomName`(입력), `userId`(uuid 생성/고정), `imagePaths`로 `POST /analyze` → `RoomResponse` 저장. 상태 `pending_correction`.
3. **Correct** — 이미지별로 `aiVertices`를 `imageIndex`로 필터해 이미지 위 SVG 오버레이 점으로 표시. `aiEdges`는 선으로. 상호작용:
   - **이동**: 점 드래그 → x,y 갱신 (id/imageIndex/sourceVertexId/z 보존)
   - **추가**: 이미지 빈 곳 클릭 → 새 vertex (새 uuid, `sourceVertexId=null`, `z=0`, 해당 `imageIndex`)
   - **삭제**: 점 선택 후 삭제 → 그 vertex 및 연결 edge 제거
   - 저장: `PATCH /correction` 바디 `{ vertices: 모든 이미지의 수정 vertices, edges }`.
4. **Reconstruct & 3D** — `POST /reconstruct` → `finalVertices/finalEdges` → Three.js 와이어프레임(선분) 렌더, OrbitControls로 회전/줌/패닝. 상태 `completed`.

스텝퍼로 뒤로 가기 가능. `GET /rooms/{id}`로 언제든 현재 상태 재조회.

## 5. 파일 구성

```
AI-WEB/
├── package.json, tsconfig.json, next.config.mjs, tailwind config, postcss
├── .env.local.example        # NEXT_PUBLIC_AI_BASE, AI_UPLOAD_DIR
├── app/
│   ├── layout.tsx            # Tailwind 전역, 폰트
│   ├── page.tsx              # 4단계 상태 오케스트레이터 (room 상태 보관)
│   └── api/upload/route.ts   # 업로드 중계
├── lib/
│   ├── api.ts                # AI-Setup 타입 + analyze/getRoom/saveCorrection/reconstruct
│   └── api.test.ts           # fetch mock 단위 테스트
└── components/
    ├── Stepper.tsx           # 4단계 진행 표시
    ├── UploadPanel.tsx       # 파일 선택 + 업로드 + roomName 입력
    ├── CorrectionCanvas.tsx  # 이미지 + SVG 드래그 오버레이
    └── Room3D.tsx            # R3F 와이어프레임 + OrbitControls
```

## 6. 세부 결정

- **좌표 스케일 (2D)**: `aiVertices`는 원본 이미지 픽셀 좌표. `CorrectionCanvas`는 렌더된 `<img>`의 실제 크기(clientWidth/Height)와 원본 크기(naturalWidth/Height)의 비율로 좌표를 화면↔원본 변환. 저장 시 항상 원본 픽셀 좌표로 되돌려 전송. 창 리사이즈에 반응.
- **점 수정 라운드트립**: 수정 UI는 서버가 준 vertex 객체(id/imageIndex/sourceVertexId/z)를 그대로 유지하고 x,y만 변경. 신규 점만 새 uuid + `sourceVertexId=null`. 이 규약을 지켜야 reconstruct에서 3D 반영됨.
- **UUID 생성**: 브라우저 `crypto.randomUUID()`.
- **환경변수**:
  - `NEXT_PUBLIC_AI_BASE` (기본 `http://localhost:8000`) — 브라우저에서 AI-Setup 호출.
  - `AI_UPLOAD_DIR` (기본 `~/AI-Setup/data/uploads`) — Next 서버가 파일 저장.
- **에러/로딩**: 각 단계 버튼에 로딩 상태, API 실패(특히 502 모델 추론 실패)는 응답 메시지를 배너로 표시.
- **3D 렌더**: `finalEdges`를 `finalVertices` 좌표로 이어 `LineSegments` 와이어프레임. 좌표 bounding box 기준 자동 카메라 프레이밍. 정점은 작은 구/포인트로 표시.

## 7. 테스트 전략

데모 툴 성격상 경량:
- `lib/api.ts` — `fetch`를 mock 해 각 함수가 올바른 URL/메서드/바디로 호출하고 응답을 파싱하는지 단위 테스트.
- 나머지(업로드 중계, 2D 드래그, 3D 렌더)는 AI-Setup을 `mock` 전략으로 띄워 **수동 검증**(브라우저에서 전체 흐름 1회).

## 8. 범위 밖 (YAGNI)

- 인증/사용자 관리, 다중 room 목록/영속화 (한 세션 = 한 room).
- S3 업로드 경로 (로컬 경로 중계만).
- Spring Boot 연동.
- 3D 솔리드 면/텍스처 렌더 (와이어프레임만).
