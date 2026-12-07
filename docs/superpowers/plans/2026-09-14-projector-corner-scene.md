# 투사 모드 재설계 — L자 코너(직교 3면) 투사 전용 3D 씬

> 요구(2026-09-14): 프로젝터는 **항상 L자형으로 직교하는 세 면(벽 2면 + 바닥)** 에 투사한다. MadMapper 가 면마다
> 워핑·보정하므로 우리 출력은 세 면이 화면에서 항상 같은 영역을 차지하도록 **한 대의 고정 아이소 카메라**로 렌더한다.
> 단계 연출은 세 가지다.
> 1. **사진**: 4장의 뷰 사진을 각 뷰의 실제 촬영 위치·방향으로 공간에 세우고, 전체가 공간에서 돈다(랜딩 파이프라인 STEP 00 처럼).
> 2. **코너·엣지 추정**: 1과 똑같은 배치·회전에, 사진에 코너·엣지 오버레이가 그려져 있다.
> 3. **3D 구조**: 방 3D 구조를 아이소로 보여준다. 방의 두 벽 + 바닥이 실물 L자의 두 벽 + 바닥에 하나씩 대응해야 한다.
>
> 가정(확인 안 됨, 구현자는 그대로 따를 것): 4단계(가구 배치)는 3과 같은 아이소 뷰에 가구가 추가된 화면으로 유지한다.

## 현재 구조 (재탐색 불필요)

- `app/simulation/page.tsx` — `projector`/`proj` 상태·공통 키(ESC, G, PgUp/PgDn)·`ProjectorShell` 로 단계 콘텐츠 감쌈.
  step 0 `<ScanPhotos projector>`, step 1 `<ScanOverlay projector>`(←→ 키), step ≥2 `<Room3D projector proj onProjChange>`.
- `components/ProjectorShell.tsx` — 검정 백드롭 + `fitBox` 비율 박스 + `ProjectorGuides` + ESC/키 힌트. **그대로 유지.**
- `components/ProjectorView.tsx` — `ProjectorCamera`(구면좌표 perspective, useFrame 으로 매 프레임 덮어씀), `ProjectorGuides`.
- `lib/projector.ts` — `PROJECTOR_ASPECTS`, `ProjectorParams{aspect,yawDeg,elevDeg,distance,guides}`, `DEFAULT_PROJECTOR(elev 30)`,
  `cornerBaseYaw(nx,nz)`(창 벽과 옆 벽이 만나는 모서리를 정면에 두는 yaw), `projectorCameraPosition`, `fitBox`, `stepAfterKey`. 테스트 `lib/projector.test.ts`.
- `components/Room3D.tsx` — 투사 분기가 여러 곳(`projector &&`): 검정 배경, ProjectorCamera, 치수·나침반·OrbitControls 끄기,
  우하단 정보 블록, 3D 전용 키(Space·←→·↑↓·[ ]·- =·1~4), 거리 초기화 effect. 가구 `items` 는 내부 useState(L778).
  재사용할 내부 함수: `useRoomGeom(vertices, edges)`(L43, `linePositions/center/surfaces{floor,walls}/floorBounds/radius/bounds`),
  `FloorMesh`(L91), `WallMesh`(L115, `ghostOpacity`), `WindowPane`(L199), `Outline`(L367), `FurnitureShape`(L406), `dispOf`(L187), `windowNormal`(L192).
- `lib/roomScan.ts` — `SCAN_VIEWS[i] = { image, points[8](u,v 0~1 | null, ROOM_VERTICES 순서), windows[], camera:[x,y,z] (방 좌표 z-up, m) }`,
  `SCAN_EDGE_PAIRS`(코너 인덱스 쌍 12개), `ROOM_VERTICES`(±2.1186, ±1.9297, 0|2.64), `ROOM_EDGES`, `ROOM_WINDOWS`, `ROOM_DIMS`.
  사진 원본 4000×2252. 방 좌표 → 표시 좌표는 `(x, y, z) → (x, z, y)`.
- `components/ScanOverlay.tsx` L45~90 — 오버레이 그리기 규칙(halo 포함): 벽선 `#00c6ff` 3px 위에 검정 55% 6px halo,
  창 `#ffd400` 3px + fill `rgba(255,212,0,0.16)` + halo 7px, 코너 점 흰 원 + `#1428a0` 3.5px 테두리 + 바깥 검정 45% 링. viewBox 1000×563.
- 랜딩 STEP 00 참고: `lib/landing/pipelineStory.ts` L53~69, L403~414 — 사진 평면 4장 + 박스 와이어(`0x00c6ff`) 그룹을 `rotation.y = spin·2π` 로 돌린다.

## 설계 (확정)

### A. 새 컴포넌트 `components/ProjectorScene.tsx` — 투사 전용 캔버스

투사 중에는 단계와 무관하게 **이 컴포넌트 하나**가 `ProjectorShell` 안을 채운다. 자체 `<Canvas>`(`absolute inset-0`, 배경 `#000`,
`dpr=[1,2]`, `orthographic`). props: `stage: 0|1|2|3`, `proj: ProjectorParams`, `items: FurnitureItem[]`, `spinning: boolean`.

- **카메라: 직교 아이소, 고정.** `<OrthographicCamera makeDefault>` 를 `ProjectorIsoCamera` 가 매 프레임 덮어쓴다(기존 `ProjectorCamera` 와
  같은 방식, 흔들림 금지). 방향은 `cornerBaseYaw(창 법선) + proj.yawDeg`, 고도 `proj.elevDeg`(**기본 35.264° = 아이소**), 거리는 `proj.distance`
  (직교라 거리는 near/far 용이고, 화면 배율은 `zoom` 으로: `zoom = proj.zoom`(신설, 기본값은 방 radius 기준 자동 계산해 방이 안전영역 90% 안에 들어오게)).
  `lookAt(방 중심)`. 카메라 up (0,1,0).
- **`lib/projector.ts` 변경**: `DEFAULT_PROJECTOR.elevDeg` 를 35.264 로, `ProjectorParams` 에 `zoom: number`(기본 1 = 자동 맞춤 배율의 배수)
  추가, 순수 함수 `isoFitZoom(radius, ratio, viewportHeightPx)` 와 `viewPlanePose(view, visibleCorners)`(아래 B) 를 추가하고 vitest 를 붙인다.
  `stepAfterKey` 는 그대로.
- **조명**: `ambientLight 0.55` + `hemisphereLight(#e6f0ff, #a79d8d, 0.9)` + 약한 `directionalLight` 하나. 햇빛 시뮬레이션·계절·시각은 투사 씬에 넣지 않는다.

### B. stage 0·1 — 뷰 사진을 촬영 포즈로 세우고 회전

- 각 `SCAN_VIEWS[i]`: 촬영 위치 `cam = dispOf(view.camera)`. 시선 방향은 **그 뷰에서 보이는 코너들(points 가 null 이 아닌 인덱스)의
  ROOM_VERTICES 평균점**을 향한다(수평 성분만 쓰고 y 는 cam.y 유지 → 평면이 수직으로 선다). 이 계산을 `viewPlanePose(view)` 로 뽑아
  `{ position, yaw }` 를 돌려주고 테스트한다(뷰 0 은 (-2.1,−1.9)/(2.1,−1.9) 코너를 보므로 시선이 −z 쪽인지 등).
- 사진 평면: `PlaneGeometry(1.8, 1.8·2252/4000)`, 위치 = `cam + dir·0.9`(카메라 앞 0.9 m), 평면의 앞면이 카메라 쪽을 보게 `rotation.y = yaw + π`
  (`DoubleSide` 로 두어 회전 중 뒷면도 보이게). `MeshBasicMaterial({map, toneMapped:false})`.
- 방 박스 와이어: `Outline`(ROOM_EDGES 의 `linePositions`)을 `#00c6ff` 로 stage 0·1 에 표시해 공간 맥락을 준다. 바닥은 그리지 않는다(검정 유지).
- 카메라 위치 작은 마커: 각 촬영 위치에 반지름 0.05 의 흰 구 + 평면까지 얇은 선(선택 — 있으면 좋고 없어도 됨).
- **회전**: 사진 4장 + 와이어 + 마커를 한 `<group>` 에 넣고 `useFrame` 으로 `rotation.y += dt · (2π/24)`(24초에 한 바퀴). `spinning=false` 면 멈춤.
  회전은 **방 중심을 축**으로 한다.
- stage 1 텍스처: 사진 위에 오버레이를 **CanvasTexture 로 굽는다** — `lib/scanOverlayCanvas.ts` 에 `drawScanOverlay(ctx, view, w, h)` 를 두고
  ScanOverlay 의 규칙(색·halo·창 fill·코너 점)을 픽셀 단위로 옮긴다(선 두께는 w/1000 배율로 환산). 2000×1126 캔버스로 굽고
  `THREE.CanvasTexture`(colorSpace sRGB). 이미지 로드는 `new Image()` + `crossOrigin` 불필요(same-origin). 텍스처 4장은 마운트 시 한 번 만들고 `useMemo`/ref 로 보관.
  stage 0 은 원본 텍스처, stage 1 은 구운 텍스처로 material.map 만 교체(위치·회전각 동일 → "처음과 동일하게").
  단계가 0↔1 로 바뀌어도 group 의 rotation 은 리셋하지 않는다.

### C. stage 2·3 — 방 구조를 아이소로, 세 면이 실물 L자에 대응

- `useRoomGeom` 으로 `surfaces.floor`·`surfaces.walls` 를 얻어 `FloorMesh` + `WallMesh` 를 그린다. **카메라를 향한(가까운) 두 벽은
  `ghostOpacity=0` 으로 완전히 숨기고**, 먼 두 벽만 불투명하게 그린다 — 화면에는 바닥 + 먼 벽 2면만 남고 그 모서리 꺾임선이
  가이드의 중앙 빨간 세로선에 온다. (WallMesh 가 이미 카메라 방향으로 ghost 를 판단한다면 그 로직을 재사용, 아니면 벽 법선·카메라 방향
  내적으로 판단하는 `isFacingCamera` 를 `lib/projector.ts` 에 두고 테스트.)
- 창(`WindowPane`, lit 고정 0.6)·`Outline`(흰색 30%)·치수 라벨 없음·나침반 없음.
- stage 3: `items.map(FurnitureShape)` 를 `position/rotation` 그대로 정적으로 배치(드래그 없음). 가구는 페이지에서 내려온다(아래 D).
- 정보 블록(가이드 켜졌을 때, 우하단): `yaw ±n° · elev n° · zoom ×n`.

### D. 페이지·Room3D 정리

- **가구 상태를 페이지로 올린다**: `app/simulation/page.tsx` 에 `items` useState, `Room3D` 는 `items`/`onItemsChange` prop 으로 받는다
  (내부 `setItems` 호출을 전부 `onItemsChange` 로). 이렇게 해야 Room3D 가 언마운트돼도 가구가 유지되고 투사 stage 3 에 나온다.
- 페이지: `projector` 가 true 면 `ProjectorShell` 안에 **`<ProjectorScene stage={step} proj items spinning>` 만** 렌더하고, 일반 단계
  컴포넌트(ScanPhotos/ScanOverlay/Room3D)는 렌더하지 않는다. false 면 기존대로. (트리 위치 보존 걱정은 이제 필요 없다 — Room3D 상태 중 남길 것은 가구뿐이고 그건 페이지가 가진다.)
- **Room3D 에서 투사 코드 제거**: `projector`/`proj`/`onProjChange` prop, `ProjectorCamera` 사용, 검정 배경·치수·나침반·OrbitControls 의 `projector` 분기,
  우하단 정보 블록, 투사 단축키 effect, 거리 초기화 effect, `top-12` 키 힌트. `fullscreen` 은 유지. `ProjectorView.tsx` 의 `ProjectorCamera` 는 삭제,
  `ProjectorGuides` 만 남긴다.
- `ScanPhotos`·`ScanOverlay` 의 `projector` prop 과 ScanOverlay 의 ←→ 키 리스너, VIEW 라벨(투사용) 제거 → 원래 카드 모습만 남긴다.
- **키(투사 중, 페이지 리스너 하나로 통합)**: `Escape` 종료, `g` 가이드, `PageDown/PageUp` 단계(기존 `stepAfterKey`), `Space` 회전 일시정지/재개(stage 0·1),
  `[ ]` yaw ±1°(Shift ±5°), `↑ ↓` elev ±1°(Shift ±5°, 2~85 clamp), `+ -` zoom ×1.05 / ÷1.05, `0` 카메라 리셋(yaw 0 · elev 35.264 · zoom 1).
  `e.preventDefault()` 는 PgUp/PgDn/Space 에.
- 투사 카드(페이지 하단)의 키 안내 문구를 위 목록으로 갱신. 설명문은 "L자 가벽(벽 2면 + 바닥) 모서리에 쏘는 시연용. 고정 아이소 카메라로
  세 면이 항상 같은 자리에 오게 렌더하고, 면별 보정은 MadMapper 가 맡습니다." 로.
- 문서: README 의 투사 모드 절과 `.claude/skills/run-ai-web/SKILL.md` 의 투사 Gotcha 를 새 동작(전용 씬·아이소·회전·키)으로 갱신.

## 작업 순서 (각 단계 `npx tsc --noEmit` 통과 → 커밋)

1. `lib/projector.ts` 확장(`zoom`, elev 기본 35.264, `isoFitZoom`, `viewPlanePose`, `isFacingCamera`) + 테스트. `lib/scanOverlayCanvas.ts` + 테스트는 순수 부분만(좌표 환산).
2. 페이지로 가구 상태 리프트(`Room3D items/onItemsChange`). 기존 동작 그대로인지 smoke 로 확인.
3. `ProjectorScene.tsx` 신설(stage 0·1 먼저: 사진·와이어·회전·오버레이 텍스처) + 페이지 연결. 스크린샷으로 확인.
4. stage 2·3(방 구조 아이소·가구) + 정보 블록 + 키 통합.
5. Room3D/ScanPhotos/ScanOverlay/ProjectorView 에서 옛 투사 코드 제거. smoke·테스트.
6. 문서 갱신.

## 검증

- dev 서버 http://localhost:3000 이 이미 떠 있다. **새로 띄우지 말 것.** playwright 는 `.screenshots/` 안에서 `node .screenshots/xxx.mjs`,
  `chromium.launch()` 옵션 없이, dpr 1.
- `.screenshots/projector-steps.mjs` 를 새 동작에 맞게 고쳐서: 투사 진입 → 박스 비율 1.600 → stage 별 스크린샷 `proj-step-1..4.png` →
  stage 1 에서 1초 간격 두 장을 찍어 **픽셀이 달라졌는지(회전 중)** 확인, Space 후 두 장이 같은지 확인 → PgDn 진행 → ESC.
- `proj-step-3.png` 에서 **바닥 + 먼 벽 2면만** 보이고 모서리 세로선이 중앙 빨간 점선과 겹치는지, 근접 벽이 화면을 가리지 않는지 눈으로 확인.
- `proj-step-2.png` 에서 사진 위 오버레이(파란 벽선·노란 창·코너 점)가 stage 1 과 같은 위치의 평면에 그려졌는지 확인.
- 마지막: `npx tsc --noEmit`, `npm test`, `node .claude/skills/run-ai-web/driver.mjs smoke`.
