# 투사 모드 3차 — 사진을 박스 벽면에, 햇빛·계절 조작, 리모컨 창

> 요구(2026-09-14):
> 1. **1단계(사진)**: 각 뷰 사진을 공간에 세우는 대신 **방 박스(정육면체)의 벽면에 붙인다.** 랜딩 파이프라인 STEP 00 처럼 네 벽이 사진으로 채워진 채 돈다. 2단계(추정)는 같은 벽면에 오버레이가 구워진 사진.
> 2. 투사 씬(3·4단계)에 **햇빛·계절 조작**을 넣는다 (일반 화면 Room3D 와 같은 시간별 햇빛).
> 3. **리모컨**: 투사 화면을 건드리지 않고 컴퓨터 화면에서 따로 조작할 수 있는 조작 창을 띄운다.

## 현재 구조 (재탐색 불필요)

- `components/ProjectorScene.tsx`(360줄): props `{stage, proj, items, spinning}`. `usePhotoTextures()` 가 `SCAN_VIEWS` 4장을 2000×1126 으로 굽고
  `{base, overlay}` 텍스처 쌍을 만든다(`bake` 가 `lib/scanOverlayCanvas.ts` 로 오버레이를 그림). stage ≤1: `SpinGroup`(useFrame 회전) 안에
  `PhotoRig`(`viewPlanePose` 로 세운 `PhotoPlane` 4장 + `Outline` 와이어 + 촬영 위치 마커). stage ≥2: `RoomStructure`(먼 벽 2면 + 바닥, `isFacingCamera` 로 가까운 벽 생략),
  `Outline`, `WindowPane lit=0.6`, stage 3 `StaticFurniture`. 조명은 ambient/hemisphere/directional 고정. `ProjectorIsoCamera` 가 직교 카메라를 매 프레임 덮어쓴다.
  Canvas 에 `shadows` 없음. 우하단 `yaw · elev · zoom` 정보 블록.
- `app/simulation/page.tsx`: 상태 `step, maxReached, busy, projector, proj, items, spinning`. 투사 중 키 리스너 하나(L58~113):
  Escape, g, PageUp/Down(`stepAfterKey`, 0→1 은 `runEstimate()`), Space(회전), `[ ]`, ↑↓, `+ = - _`, `0`. `ProjectorShell` 안에 `<ProjectorScene>`.
  하단 "빔프로젝터 투사" 카드(비율 세그먼트 + 투사 시작 + 키 안내).
- `components/Room3D.tsx`: 햇빛 구현 — 상태 `sunOn, seasonKey, hour, dayLoop`; `SEASONS`/`solarPosition`/`sunDirection`/`sunLighting`/`formatHour`(`lib/sun.ts`);
  `<SunLight direction color intensity radius>`(L294, directionalLight castShadow), `<ShadowShell bounds windows>`(L231, 창 구멍 뚫린 그림자 껍데기),
  `<WindowPane lit={sunFacesWindow ? 1 : 0}>`, `sunFacesWindow` 판정(L818~), 하루 재생 interval(05→20시를 약 20초, 60ms 마다 +0.05). `ROOM_SOUTH=[1,0]`.
  SunLight/ShadowShell 은 아직 export 안 됨 → `export` 만 붙여 재사용.
- `lib/roomScan.ts`: `ROOM_VERTICES` 순서 `bc-0, tc-0, bc-1, tc-1, bc-2, tc-2, bc-3, tc-3`(바닥/천장 번갈아, 코너 k = 인덱스 2k(바닥)·2k+1(천장)).
  코너 좌표(방 좌표 z-up): 0:(-2.12,-1.93) 1:(2.12,-1.93) 2:(2.12,1.93) 3:(-2.12,1.93). 벽 k 는 코너 k 와 (k+1)%4 사이. `SCAN_VIEWS[i].points` 는 같은 순서, 안 보이는 코너는 null.
  사진 4000×2252(비율 1.776). 방 좌표 → 표시 좌표 `(x, y, z) → (x, z, y)`.
- 라우팅: `app/simulation/page.tsx` 만 있다. Next 16 App Router — 새 라우트는 `app/simulation/remote/page.tsx`. (`node_modules/next/dist/docs/` 확인)
- 테스트: `lib/projector.test.ts`(26), `lib/scanOverlayCanvas.test.ts`(4) 등 vitest 77개. `npm test`.

## 설계 (확정)

### A. stage 0·1 — 사진을 박스 벽면에

- `lib/projector.ts` 에 `viewWallIndex(view: ScanView): number | null` — 벽 k(0~3) 의 네 코너(`2k, 2k+1, 2((k+1)%4), 2((k+1)%4)+1`)가
  모두 `points` 에 있으면 그 k. 여러 벽이 맞으면 첫 번째, 없으면 null. 테스트: SCAN_VIEWS 네 뷰가 서로 다른 벽 0~3 에 하나씩 매핑되는지.
- `wallPlane(k, vertices)` — 벽 k 의 표시 좌표 중심·가로(코너 간 거리)·세로(높이)·**안쪽 법선**(방 중심 방향)·yaw 를 돌려준다. 테스트: 벽 0 의 법선이 +z(표시 좌표) 방향인지 등.
- `PhotoRig` 를 교체: 4장의 `PlaneGeometry(wallW, wallH)` 를 벽 위치에 안쪽을 보게 세운다. **`side: THREE.FrontSide`** (앞면 = 안쪽). 그래서 박스 밖에서 보는
  아이소 카메라에는 먼 벽 두 면의 사진만 보이고 가까운 두 벽은 백페이스 컬링으로 사라진다 — 회전하면서 자연스럽게 벽이 바뀐다. `DoubleSide` 금지.
- 텍스처는 **cover 크롭**: 벽 비율(예 4.24/2.64=1.606, 3.86/2.64=1.462)이 사진 비율(1.776)보다 좁으므로 `texture.repeat.x = wallAspect / 1.776`,
  `texture.offset.x = (1 - repeat.x) / 2`, `wrapS = ClampToEdge`. base/overlay 텍스처 둘 다 같은 repeat/offset (오버레이는 이미 구워져 있어 자동으로 맞는다).
  텍스처 객체를 공유하므로 repeat 설정은 `usePhotoTextures` 안에서 뷰별로 한 번만 한다(벽 비율은 `viewWallIndex` 로 정해진 벽 기준).
- 와이어(`Outline`, 시안)는 유지, **촬영 위치 마커와 `viewPlanePose` 사용은 제거**(함수·테스트는 남겨도 됨 — 삭제하면 테스트도 같이 정리).
- 바닥은 그리지 않는다(검정). 회전(`SpinGroup`)·Space 정지는 그대로.

### B. 투사 씬 햇빛·계절 (stage 2·3)

- 햇빛 상태를 **페이지로** 둔다(리모컨이 조작해야 하므로): `sunOn`(기본 true), `seasonKey`(기본 `SEASONS[1].key`), `hour`(기본 11), `dayLoop`(기본 false).
  `ProjectorScene` props 에 `sun: { on, seasonKey, hour, dayLoop }` 추가. 하루 재생 interval 은 Room3D 와 같은 규칙으로 페이지 effect 에서 돌린다.
- `Room3D.tsx` 의 `SunLight`, `ShadowShell` 에 `export` 를 붙이고 `sunFacesWindow` 판정은 순수 함수 `sunFacesWindow(sunDir, windows)` 로 `lib/sun.ts` 에 뽑아
  Room3D 와 ProjectorScene 이 같이 쓴다(테스트 2개).
- ProjectorScene stage ≥2: `<Canvas shadows>`. `sun.on` 이면 ambient 를 `light.ambientIntensity` 로 낮추고 `<SunLight direction={sunDir} color intensity radius>`
  + `<ShadowShell bounds windows>` + `<WindowPane lit={sunFacesWindow ? 1 : 0}>`; 바닥·먼 벽 mesh 에 `receiveShadow`(RoomStructure 의 FloorMesh/WallMesh 가 이미
  받는지 확인 — 아니면 prop 추가). `sun.on` 이 false 면 지금의 고정 조명. **배경은 어떤 경우에도 `#000` 유지**(Room3D 처럼 하늘색 배경으로 바꾸지 않는다 — 가벽 밖으로 빛이 샌다).
- stage 0·1 에는 햇빛을 적용하지 않는다(사진 텍스처는 `MeshBasicMaterial`).
- 정보 블록(가이드 켜짐, 우하단)에 stage ≥2 이면 둘째 줄 `{season.label} {formatHour(hour)} 고도 n°{dayLoop ? " ▶" : ""}` 추가.

### C. 키 통합 — 명령 리듀서

- `lib/projectorRemote.ts` 신설: 리모컨과 키보드가 **같은 명령**을 보낸다.
  ```ts
  export type ProjectorCommand =
    | { type: "exit" } | { type: "toggleGuides" } | { type: "step"; dir: 1 | -1 } | { type: "gotoStep"; step: number }
    | { type: "toggleSpin" } | { type: "yaw"; delta: number } | { type: "elev"; delta: number } | { type: "zoom"; factor: number } | { type: "resetCamera" }
    | { type: "sunOn"; on: boolean } | { type: "season"; key: string } | { type: "hour"; value: number } | { type: "hourDelta"; delta: number } | { type: "toggleDayLoop" }
    | { type: "aspect"; key: AspectKey };
  export type ProjectorState = { step; busy; projector; proj; spinning; sunOn; seasonKey; hour; dayLoop };
  export function commandForKey(e: { key: string; shiftKey: boolean }, stage: number): ProjectorCommand | null;
  export function applyCommand(state: ProjectorState, cmd: ProjectorCommand): ProjectorState;  // 순수. step 은 stepAfterKey 규칙, hour 0~24 clamp, elev 2~85 clamp
  ```
  키 매핑: Escape→exit, g→toggleGuides, PageDown/Up→step ±1, Space→**stage ≤1 이면 toggleSpin, 아니면 toggleDayLoop**, `[ ]`→yaw ∓1(Shift 5),
  ↑↓→elev ±1(Shift 5), `+ = - _`→zoom ×÷1.05, `0`→resetCamera, ←→→hourDelta ∓0.25(stage ≥2 만), `1~4`→season(stage ≥2 만), `s`→sunOn 토글(stage ≥2 만).
  테스트: 키→명령 매핑 6개 이상, applyCommand 의 clamp·step 규칙 4개 이상.
- 페이지: 키 리스너는 `commandForKey` → `dispatch(cmd)` 만 한다. `dispatch` 는 `applyCommand` 로 새 상태를 만들되 **step 전이는 기존 `goto`/`runEstimate`
  (0→1 은 추정 연출) 를 타야 한다** — `applyCommand` 가 돌려준 step 이 현재와 다르면 그 경로로 처리.

### D. 리모컨 창

- **새 라우트 `app/simulation/remote/page.tsx`** ("use client"). 투사 페이지의 카드에 **`리모컨 열기`** 버튼을 추가해
  `window.open("/simulation/remote", "metaround-remote", "width=420,height=760,popup=yes")` 로 띄운다. 확장 모니터에 투사 창을 두고 노트북 화면에서 이 창으로 조작한다.
  팝업이 차단되면(`window.open` 이 null) 같은 패널을 **페이지 안 모달**(`fixed inset-0 z-[60]`, 반투명 백드롭, 오른쪽 드로어)로 띄운다 — 두 경우 모두 같은
  `components/RemotePanel.tsx` 를 쓴다. 모달은 투사 중에도 열 수 있어야 하고(z 가 셸의 z-50 보다 위), 헤더에 닫기 버튼.
- **통신은 `BroadcastChannel("metaround-projector")`**(same-origin 탭/창 간). 페이지가 `lib/projectorRemote.ts` 의 `useProjectorChannel` 로:
  - 상태가 바뀔 때마다 `{ type: "state", state: ProjectorState }` 를 방송하고, `{ type: "hello" }` 를 받으면 즉시 현재 상태를 방송.
  - `{ type: "cmd", cmd: ProjectorCommand }` 를 받으면 `dispatch(cmd)`. 투사가 꺼져 있을 때 `{type:"cmd", cmd:{type:"enter"}}` 를 받으면 투사 시작(명령에 `enter` 추가).
  - 모달(같은 창)일 때는 채널을 거치지 않고 `dispatch` 를 직접 prop 으로 준다 — RemotePanel 은 `state` 와 `send(cmd)` 만 받는다.
- **`RemotePanel` UI**(토스 톤, 컴퓨터 화면용이라 밝은 배경 OK):
  - 상단: 연결 상태(마지막 state 수신 시각 기준 "연결됨 / 투사 창을 찾는 중…"), `투사 시작`/`투사 종료` 버튼, 가이드 토글.
  - 단계: 4개 세그먼트(사진 / 코너·엣지 추정 / 3D 구조 / 가구 배치) + ◀ ▶. busy 면 비활성. 현재 단계 강조.
  - 사진 단계: `회전` 토글(Space 와 동일).
  - 3D 단계: `시간별 햇빛` 토글, 계절 4버튼, 시각 슬라이더(4~20, step 0.25, 값 `formatHour`), `하루 재생` 토글.
  - 카메라: yaw −/+ (1°, Shift 5°는 버튼 두 개로: ±1 / ±5), elev −/+, zoom −/+, `리셋`. 현재값 표시.
  - 비율 세그먼트(16:10 / 16:9 / 4:3).
  - 하단: 키보드 단축키 표(투사 창에 포커스가 있을 때만 키가 먹는다는 안내 한 줄).
- 리모컨 라우트는 채널 전용이고 3D 를 그리지 않는다. 처음에 `hello` 를 보내고 상태를 받을 때까지 "투사 페이지(/simulation)를 열어 두세요" 안내.

### E. 정리

- 투사 카드의 키 안내를 새 키 목록으로 갱신하고 `리모컨 열기` 버튼을 `투사 시작` 옆에 둔다.
- README 투사 절과 `.claude/skills/run-ai-web/SKILL.md` Gotcha 갱신(벽면 사진·햇빛 키·리모컨 창·BroadcastChannel).

## 작업 순서 (각 단계 `npx tsc --noEmit` → 커밋)

1. `lib/projector.ts` `viewWallIndex`/`wallPlane` + 테스트 → `PhotoRig` 교체(A). 스크린샷 확인.
2. `lib/sun.ts` `sunFacesWindow` 추출 + `SunLight`/`ShadowShell` export → 페이지 햇빛 상태 + `ProjectorScene` 햇빛(B). Room3D 가 추출 함수를 쓰도록 바꾸고 smoke.
3. `lib/projectorRemote.ts`(명령·리듀서·키 매핑) + 테스트 → 페이지 키 리스너를 리듀서 경유로(C).
4. `RemotePanel` + `/simulation/remote` 라우트 + BroadcastChannel 훅 + 모달 폴백(D).
5. 문서·카드 문구(E). `npm test`, smoke.

## 검증

- dev 서버 http://localhost:3000 이 떠 있다. **새로 띄우지 말 것.** playwright 는 `.screenshots/` 안에서, `chromium.launch()` 옵션 없이, dpr 1.
- `.screenshots/projector-steps.mjs` 갱신: stage 1 스크린샷에서 **먼 벽 두 면에 사진이 붙어 있고 가까운 벽은 안 보이는지**(회전 중이라 Space 로 멈춘 뒤),
  stage 2 에서 같은 벽면에 오버레이가 보이는지, stage 3 에서 `s` 로 햇빛을 껐다 켰을 때 두 프레임이 다른지, `←` 로 시각을 바꾸면 우하단 정보 둘째 줄이 바뀌는지.
- 리모컨: playwright 로 컨텍스트 하나에 페이지 두 개(`/simulation` 투사 진입 + `/simulation/remote`)를 열고, 리모컨에서 `3D 구조` 클릭 → 투사 페이지의
  가이드 info 가 `STEP 3 · 3D 구조` 로 바뀌는지, 계절 버튼 클릭 → 정보 블록 둘째 줄이 바뀌는지 확인. 모달 폴백은 `window.open` 을 null 로 스텁해 확인.
- 마지막: `npx tsc --noEmit`, `npm test`, `node .claude/skills/run-ai-web/driver.mjs smoke`. PNG 는 반드시 열어 볼 것.
