# met-a-round 데모 웹 — Toss 리디자인 & 인터랙티브 3D 룸 (Design)

- 날짜: 2026-07-06
- 스택: Next.js 15 (App Router) + TypeScript + Tailwind CSS v4 + Three.js (@react-three/fiber + drei)
- 위치: `~/AI-WEB/`
- 선행 설계: `2026-07-04-metaround-demo-web-design.md`

## 1. 목적

기존 개발자 데모 툴(다크 테마, 와이어프레임 3D)을 두 축으로 개편한다.

1. **Toss 디자인 테마** — 전역 라이트 UI로 리스킨. 기능/로직·데이터 흐름은 그대로 유지.
2. **인터랙티브 3D 룸** — 마지막 3D 단계에서 방을 여러 각도로 돌려 보고, 벽/바닥 색을 바꾸고, 프리셋 가구를 배치할 수 있게 확장.

모든 신규 인터랙션은 **프론트엔드 상태만** 사용한다(백엔드 저장·API 확장 없음). 파이프라인 계약(analyze/correction/reconstruct)과 좌표 로직은 변경하지 않는다.

## 2. Toss 디자인 테마

### 2.1 디자인 토큰 (`app/globals.css`)

Tailwind v4 `@theme`/CSS 변수로 정의:

- 배경 `--bg: #F9FAFB`, 카드 `--surface: #FFFFFF`
- 텍스트 `--text-strong: #191F28`, `--text: #4E5968`, `--text-weak: #8B95A1`
- 액센트 `--accent: #3182F6`, hover `#1B64DA`
- 경계 `--border: #E5E8EB`
- 반경 `--radius: 16px`, 그림자 `--shadow: 0 1px 3px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.04)`
- 폰트: Pretendard (CDN `@import`) → 기본 sans

### 2.2 재사용 유틸 클래스 (globals.css `@layer`)

`.toss-card`, `.toss-btn-primary`, `.toss-btn-ghost`, `.toss-input`, `.toss-segment` — 컴포넌트가 일관되게 사용.

### 2.3 컴포넌트 리스킨 (구조·로직 변경 없음)

- `layout.tsx` — body 라이트 배경 + Pretendard, metadata 유지.
- `Stepper` — 넘버 배지 + 연결선, 활성 파랑, 완료 단계 체크 표시.
- `UploadPanel` — 파일 input을 드래그&드롭 카드로, 썸네일 라운드+그림자, primary 버튼. **objectURL 생성/revoke 로직은 그대로 보존.**
- `CorrectionCanvas` — 카드로 감싸고 이미지 선택을 세그먼트 컨트롤로. **캔버스 드로잉/좌표/vertex 로직은 손대지 않음.**
- `page.tsx` — 카드 레이아웃, 여백/타이포 정리, 에러 배너를 Toss 토스트 스타일로. 오케스트레이션 로직 유지.

## 3. 인터랙티브 3D 룸

`components/Room3D.tsx`를 확장하고, 보조 로직은 `lib/room3d.ts`(순수 함수, 단위 테스트 대상)로 분리한다.

### 3.1 면(surface) 추정 — `lib/room3d.ts`

입력: `finalVertices`, `finalEdges`. 출력: 바닥 폴리곤 + 벽 quad 목록.

- **바닥**: 최저 y(또는 축 방향 자동 감지) 부근 vertex들을 모아 폴리곤 구성.
- **벽**: 바닥 폴리곤 각 변에서 위로 올라가는 vertex 쌍을 찾아 수직 quad 구성.
- 순수 함수로 만들어 `lib/room3d.test.ts`에서 단순 박스형 방 케이스를 검증.

**폴백**: 면 추정이 애매하면(폴리곤이 닫히지 않음/vertex 부족) 솔리드 면을 그리지 않고 **바닥 그리드 + 방 윤곽 와이어프레임**만 렌더. 가구 배치와 색상은 이 폴백 위에서도 동작한다(바닥 평면 기준). 추정 성공/실패 여부를 `Room3D`가 받아 UI에 조용히 반영.

### 3.2 렌더링 — 솔리드 면 + 색상

- 벽/바닥을 `meshStandardMaterial`로 채우고 색상 반영. 윤곽선은 은은하게 유지.
- 조명: `ambientLight` + `directionalLight`.
- 벽/바닥 색상은 `Room3D` state(`wallColor`, `floorColor`)로 관리, 컬러 피커로 변경.

### 3.3 멀티 앵글 뷰

- `OrbitControls`(자유 회전) 유지.
- 프리셋 각도 버튼: 정면 / 좌측 / 우측 / 탑뷰 / 아이소메트릭. 클릭 시 카메라를 해당 위치로 부드럽게 이동(간단한 lerp 또는 즉시 이동 + damping). 방 bounding box 기준으로 거리 계산.

### 3.4 가구 배치 — 프리셋 클릭 추가 + 드래그

- 프리셋 팔레트: 침대·소파·책상·의자·러그 등. 각 가구는 기본 도형(박스/도형 조합)으로 구성.
- 클릭 → 바닥 중앙에 추가. 상태: `Furniture = { id, type, position:[x,z], rotationY, color }` 배열.
- 바닥 평면 위에서 **드래그로 이동**(포인터 → 바닥 평면 교차점). 선택 시 회전 슬라이더 + 색상 + 삭제.
- 가구 높이/기본 형상은 `type`별 정의 테이블에서 결정. y는 바닥 위에 안착.

### 3.5 레이아웃

- 좌: 3D 뷰포트(큰 카드). 우(또는 하단, 반응형): 컨트롤 패널
  - 앵글 프리셋 버튼
  - 벽/바닥 컬러 피커
  - 가구 팔레트
  - 선택된 가구 편집(회전/색상/삭제)

## 4. 컴포넌트/파일 경계

| 파일 | 역할 | 상태 |
|---|---|---|
| `app/globals.css` | Toss 토큰 + 유틸 클래스 | 개편 |
| `app/layout.tsx` | 라이트 배경 + 폰트 | 수정 |
| `app/page.tsx` | 오케스트레이터(로직 유지) + 리스킨 | 수정 |
| `components/Stepper.tsx` | 리스킨 | 수정 |
| `components/UploadPanel.tsx` | 리스킨(objectURL 로직 보존) | 수정 |
| `components/CorrectionCanvas.tsx` | 리스킨(드로잉 로직 보존) | 수정 |
| `components/Room3D.tsx` | 솔리드+색상+앵글+가구 | 대폭 확장 |
| `components/FurniturePalette.tsx` | 가구 팔레트 UI | 신규(선택적 분리) |
| `lib/room3d.ts` | 면 추정·가구 정의 순수 함수 | 신규 |
| `lib/room3d.test.ts` | 면 추정 단위 테스트 | 신규 |

## 5. 비목표 (YAGNI)

- 백엔드 저장/복원, API 확장 없음.
- 실측 텍스처/사실적 3D 모델 없음(프리셋 도형으로 충분).
- 다크/라이트 토글 없음(라이트 단일).
- 가구 충돌/스냅/물리 없음.

## 6. 검증

- `npm run test` — `lib/room3d.ts` 면 추정 순수 로직 단위 테스트 통과.
- `npm run dev` 수동 확인: 4단계 흐름 정상, Toss 테마 적용, 3D 앵글/색상/가구 배치 동작, 폴백 케이스 렌더.
