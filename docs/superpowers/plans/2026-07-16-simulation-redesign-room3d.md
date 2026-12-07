# 시뮬레이션 모드 + 상용 수준 리디자인 + Room3D 강화 Implementation Plan

**Goal:** 백엔드 없이 전체 파이프라인(analyze→correction→reconstruct→3D)을 시연하는 시뮬레이션 모드를 추가하고, 토스/애플 디자인 언어로 상용 모델링 웹처럼 리디자인하며, 최종 3D 룸 뷰를 대폭 강화한다. 라이브 서버 입력(업로드→분석) 기능은 그대로 유지한다.

**참조:** `~/AI-port-strategies` (met-a-round AI Server). API 계약은 현 `lib/api.ts`와 일치. 서버 좌표계는 **z-up** (`recon_meta.v_up=[0,0,1]`, mock 박스 4×3×2.5m) — 웹 3D는 y-up 가정이라 변환 필요.

**Stack:** Next.js 15 · TS · Tailwind v4 · three/@react-three/fiber/drei · Vitest

---

## 배경 (참조 소스)

| 소스 | 내용 |
|---|---|
| `~/AI-port-strategies/models/mock_registration.py` | 결정적 박스 8코너/12엣지 + 뷰별 핀홀 투영(intrinsic 500/320/240, proc 480×640, cam (2,-5-0.5i,1.25), R=[[1,0,0],[0,0,-1],[0,1,0]]) — 시뮬레이션 TS 포팅 원본 |
| `~/AI-port-strategies/app/domain/services/lift_service.py` | Phase2 lift: 이동=깊이보존 역투영, 전뷰 삭제=제거, 추가=ray∩바닥평면 |
| `~/AI-port-strategies/data/test_images/img_00{1,2,3}.jpg` | 샘플 이미지 → `public/samples/`로 복사 |
| `~/AI-port-strategies/app/domain/schemas/room_schemas.py` | RoomResponse camelCase 계약 (현 lib/api.ts와 동일) |

현재 브랜치의 미커밋 diff(디자인 1차 패스)는 유지하고 그 위에 작업한다.

---

## Task 1: `lib/simulation.ts` — 클라이언트 시뮬레이션 엔진 (+테스트)

mock_registration.py를 TS로 포팅한 순수 모듈. 서버와 동일한 `RoomResponse`를 반환하는 인메모리 구현.

- `simAnalyze(roomName, imageCount, imageSizes)` → 박스 8코너(z-up)+12엣지를 `finalVertices/finalEdges`로, 각 뷰 핀홀 투영을 `aiVertices/aiEdges`(imageIndex/sourceVertexId 포함)로 반환. 상태 `pending_correction`.
- `simSaveCorrection(room, vertices, edges)` → corrected_* 저장, isCorrected=true.
- `simReconstruct(room)` → lift_service 로직 재현:
  - 이동: sourceVertexId 매칭 → 원 3D점의 카메라 깊이 보존한 채 새 (u,v) 역투영
  - 전뷰 삭제: 해당 3D vertex + 인접 edge 제거
  - 추가(sourceVertexId null): ray∩바닥평면(z=0)
  - 상태 `completed`.
- 카메라 파라미터(intrinsic/extrinsic/proc_hw/orig_hw)는 모듈 내부 보관 (mock과 동일 값).
- Vitest: 투영 왕복(3D→2D→lift→3D 오차 <1e-6), 삭제/추가 케이스.

## Task 2: 시뮬레이션/라이브 모드 통합 (`app/page.tsx`, `UploadPanel`)

- 모드 토글(세그먼트 컨트롤): **시뮬레이션**(기본) / **라이브 서버**. 라이브는 기존 upload→analyze 경로 그대로.
- 시뮬레이션 진입: "샘플 데이터로 체험" CTA → `public/samples/img_00*.jpg` 3장을 previews로 쓰고 simAnalyze 호출. 사용자가 직접 올린 이미지로도 시뮬레이션 가능(파일→objectURL, 서버 전송 없음).
- 이후 저장/재구성 버튼이 모드에 따라 sim* 또는 실제 API를 호출 — 페이지 로직은 공통 인터페이스(`PipelineClient` 등)로 분기 1곳.
- 헤더에 현재 모드 뱃지 표시 (라이브면 AI_BASE 호스트).

## Task 3: 토스/애플 리디자인 (`globals.css`, 전 컴포넌트)

현 다크 앰버/블루프린트 테마 → 밝고 정제된 상용 톤으로 전환:

- 배경 `#f9fafb`~white, 카드 white + `rounded-3xl` + 은은한 그림자(`0 1px 3px`+`0 12px 32px -16px`), Toss Blue `#3182f6` 프라이머리, 텍스트 `#191f28/#4e5968/#8b95a1` (토스 그레이스케일), Pretendard 유지.
- 애플식 히어로: 큰 타이포("사진 몇 장으로 완성하는 3D 공간"), 넉넉한 여백, frosted 스티키 탑바(blur + white/70).
- Stepper → 토스식 진행 인디케이터(원형 번호 + 체크 + 연결선, 완료=blue).
- 버튼/입력/세그먼트를 토스 컴포넌트 문법으로 재정의(기존 `.toss-*` 클래스 갱신), `active:scale-[0.98]` 마이크로 인터랙션, 단계 전환 fade/rise 유지.
- 3D 캔버스 배경도 라이트 톤(#f2f4f6 계열)으로 일관.

## Task 4: Room3D 강화 (제일 중요)

- **z-up→y-up 변환**: `lib/room3d.ts`에 `toDisplay(v) = [x, z, y]` 도입, Room3D 전체가 이를 통해 렌더 — mock/vggt 데이터에서 바닥·벽 면 추정이 실제로 성공하게 됨. estimateSurfaces 테스트를 z-up 박스 입력으로 보강.
- **비주얼 품질**: drei `Environment`(preset apartment/city) + `ContactShadows` + `SoftShadows`, 바닥은 살짝 러프한 `meshStandardMaterial`, 벽 안쪽만 보이게 **카메라 방향 벽 자동 숨김**(상용 인테리어 뷰어 방식: 벽 법선·카메라 벡터 내적으로 per-frame visible 토글) — 기존 opacity 0.85 반투명 대체.
- **치수 표시**: 바닥 변마다 길이(m) 라벨(drei `Html` 또는 `Text`), 토글 가능.
- **카메라 프리셋 부드러운 전환**: 즉시 점프 대신 lerp 애니메이션(useFrame), 프리셋(정면/좌/우/탑/아이소) 유지.
- **가구 개선**: 단순 box → 타입별 간단 복합 메시(침대=매트리스+헤드보드, 소파=시트+등받이+팔걸이, 책상=상판+다리, 의자=시트+등받이, 러그=원형/사각 평면), 선택 시 외곽 하이라이트, 드래그 시 방 바닥 범위로 클램프.
- 컨트롤 패널을 토스 스타일로 재구성(각도 세그먼트, 색상 스와치 프리셋 + 커스텀, 가구 팔레트 카드).

## Task 5: 문서/검증

- `README.md` 갱신: 시뮬레이션 모드, 좌표계 변환, 새 구조.
- `cp ~/AI-port-strategies/data/test_images/img_00*.jpg public/samples/`
- 검증: `npm run test` 전체 통과, `npm run build` 성공.
- 커밋: 논리 단위별(시뮬레이션 / 리디자인 / Room3D / docs).
