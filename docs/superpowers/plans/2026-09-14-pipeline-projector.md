# 파이프라인 투사 모드 — 랜딩 파이프라인 10단계를 L자 코너(2×2×2 m)에 아이소 정육각형으로

> 요구(2026-09-14): 랜딩 페이지 파이프라인(STEP 00~09)을 전체적으로 보여주는 프로젝터 모드를 하나 더 만든다.
> 조건은 기존 투사와 같다 — **직교하는 L자형 세 면(벽 2 + 바닥, 각 2×2 m)** 에 **아이소 뷰**로, 정육면체의 실루엣인 **정육각형**으로 영사한다.
> 면별 워핑은 MadMapper. 진입은 기존과 같이 **URL 로만**(웹 UI 에 링크·버튼 없음).

## 확인된 사실 (재탐색 불필요)

- 랜딩 파이프라인 `components/landing/Pipeline.tsx`: three.js 직접 렌더. `buildStory()`(`lib/landing/pipelineStory.ts`) 하나가 **t ∈ [0, TIMELINE_MAX=12.5]** 로 10단계를 전부 그린다(`story.update(t)`).
  `buildRoomParts()`(roomScene) 의 파트는 `updateScrub` 에서 **전부 visible=false** 라 사실상 미사용 → 투사 씬에는 story 만 있으면 된다.
  카메라는 `CAMERA_PRESETS`(perspective, 정면/탑다운/3·4 뷰)를 `stageRange(t).f` 로 smoothstep 보간(`scrubCamera`). 스크롤 진행도는 `disp += (target-disp)*0.12` 관성.
  조명: `AmbientLight(0xffffff, 0.85)` + `PointLight(0x00c6ff, 80, 100) at (8,14,10)`. `renderer.localClippingEnabled = true` **필수**(seg 크레파스 클립).
  배경은 밝은 그라데이션. 좌상단 헤드라인 `STEP {no} · {tag}` + `title`(`lib/landing/steps.ts` `STEPS`).
- `lib/landing/scroll.ts`: `STAGE_BOUNDS`, `stepFromT`, `stageRange(t) → {i, lo, hi, f}`, `stageFocus`, `lerp`, `TIMELINE_MAX`, `STEP_COUNT=10`. 테스트 `lib/landing/scroll.test.ts`.
- story 좌표: 방 박스 중심 `(0, CY=3, 0)`, 박스 `2D=8.6 × BOXH=4.6 × 8.6`, 사진 평면 5.6×3.5. 후반 단계는 `mvCloud.scale 1→1.7`, `exMesh.scale 1.7`(footprint ±5×±4 → 약 17×13.6), 코너·치수 그룹.
  즉 **단계마다 콘텐츠 크기가 다르다** — 랜딩은 카메라 거리를 바꿔 맞췄지만 투사는 카메라가 고정이므로 **콘텐츠 그룹의 scale/offset 을 단계별로 바꿔** 맞춘다.
- 기존 투사 부품(재사용): `components/ProjectorShell.tsx`(`active, proj, info, onExit, children` — 검정 백드롭·비율 박스·가이드·ESC/힌트), `components/ProjectorView.tsx` `ProjectorGuides`,
  `lib/projector.ts`(`ProjectorParams{aspect,yawDeg,elevDeg,distance,guides,zoom}`, `DEFAULT_PROJECTOR`, `ISO_ELEV_DEG`, `PROJECTOR_ASPECTS`, `fitBox`, `projectorCameraPosition`),
  `components/ProjectorScene.tsx` 의 `ProjectorIsoCamera`(직교 카메라를 매 프레임 덮어씀 — export 해서 재사용), `lib/projectorRemote.ts` 의 `useProjectorChannel` 패턴(BroadcastChannel), `components/RemotePanel.tsx` 의 UI 톤.
- 라우팅 규약: `app/simulation/page.tsx` 가 `?projector=1` 로만 투사 진입. 리모컨은 `/simulation/remote`. Next 16 App Router(`node_modules/next/dist/docs/`).

## 설계 (확정)

### A. 라우트 (숨김, URL 전용)
- **`/projector/pipeline`** — `app/projector/pipeline/page.tsx`("use client"). 로드 즉시 투사 진입. ESC 로 나오면 검정 배경의 작은 카드 하나(비율 세그먼트 · `투사 시작` · `리모컨 열기` · 키 안내)만 있는 페이지. 랜딩·시뮬레이션 어디에도 링크하지 않는다.
- **`/projector/pipeline/remote`** — 리모컨 창(D).
- `README.md` 의 투사 절에 "파이프라인 투사" 소절 추가.

### B. 씬 `components/PipelineProjectorScene.tsx`
- three.js 직접 렌더(랜딩과 같은 방식 — R3F 로 옮기지 않는다). `ProjectorShell` 안 `absolute inset-0 bg-black` 컨테이너에 렌더러. `localClippingEnabled = true`. 조명은 랜딩과 동일.
- `buildStory()` 를 `fitGroup`(THREE.Group) 아래에 넣고, 매 프레임 `story.update(t)` 후 `fitGroup.scale/position` 을 **단계별 맞춤값**으로 둔다.
- **카메라**: 직교, 고정 아이소. yaw = `45° + proj.yawDeg`(정육면체의 수직 모서리가 화면 중앙 빨간선에 오는 방향), elev = `proj.elevDeg`(기본 `ISO_ELEV_DEG`), `lookAt(0, 1, 0)`(2 m 정육면체 중심).
  `ProjectorIsoCamera` 는 R3F 훅이라 그대로 못 쓴다 — 같은 계산(`projectorCameraPosition`)을 rAF 안에서 직접 적용.
- **정육면체 기준**: 씬 단위 = m. 기준 정육면체 = `[-1,1]×[0,2]×[-1,1]`(바닥 y=0, 한 변 2 m). 그 세 먼 면(바닥 + 벽 2)이 실물 L자에 대응한다.
  줌: `lib/projector.ts` 에 `fitZoomForPoints(points, camera 방향 yaw/elev, ratio, viewportHeightPx, margin=0.9)` 추가 — 정육면체 8꼭짓점을 카메라 기준으로 투영해 화면 안전영역(90%)에 정육각형이 꽉 차는 직교 zoom 을 돌려준다(순수, 테스트: 정육면체 투영 폭/높이 비율이 정육각형 비 `2 : √3` 인지, margin 반영).
  `proj.zoom` 은 그 배수.
- **가이드가 켜졌을 때** 정육면체의 12모서리를 흰 20% 와이어(`LineSegments`)로 그려 실물 모서리와 맞추게 한다(가이드 SVG 의 빨간 중앙선과 정육면체 수직 먼 모서리가 겹쳐야 한다 — 스크린샷으로 확인).
- **단계별 맞춤 `lib/landing/projectorFit.ts`**(순수, vitest):
  ```ts
  export type StageFit = { scale: number; offset: [number, number, number] };
  export const STAGE_FIT: StageFit[]; // 10개 — 각 단계 중앙 t 에서 story 의 가시 콘텐츠 Box3 가 정육면체 안(여유 10%)에 들어가도록 측정한 값
  export function fitForT(t: number): StageFit; // stageRange(t).f 를 smoothstep 으로 i→i+1 보간 (scrubCamera 와 같은 규칙)
  ```
  값은 **측정해서 채운다**: 개발용 스크립트(`.screenshots/pipeline-fit.mjs`)로 `/projector/pipeline?debug=fit` 를 열면 페이지가 각 단계 중앙 t 에서 `story.update(t)` 후 `Box3.setFromObject(group)`(visible 만, `Points` 는 geometry.boundingBox 사용)를 콘솔에 찍는다.
  scale = `1.8 / max(size)`, offset = 박스 중심을 `(0, 1, 0)` 으로 옮기는 값(스케일 적용 후). 측정 후 `?debug=fit` 분기는 남겨 둬도 된다(문서화).
  0~3단계(사진 박스 회전·seg·depth)는 같은 박스 기준이므로 같은 값이 나오고, 4~8(탑다운 평면도)은 바닥에 눕는다 — 아이소라 바닥 면(실물 바닥)에 평면도가 깔리는 게 의도다.
- **타임라인 상태**(페이지 소유, 리듀서): `t`(목표), `disp`(표시 t, 관성 `+= (t-disp)*0.08` 프레임당), `playing`, `speed`(초당 t 증가량, 기본 `TIMELINE_MAX/90` = 90초 완주).
  자동재생 중 끝(12.5)에 닿으면 멈춘다. `PgDn/PgUp` = 다음/이전 **단계 중앙**으로(`(lo+hi)/2`, 마지막 단계는 `lo+0.5`), `←→` = t ∓0.1, `0` = 처음으로.
- **오버레이**(DOM, 셸 안): 좌상단 큰 라벨 `STEP {no} · {tag}` + `{title}`(흰색, 랜딩 헤드라인처럼 `stageFocus` 로 페이드). `T` 로 숨김/표시. 우하단(가이드 켜짐)에 `t 3.42 / 12.5 · ▶` 정보.
  셸 `info` 두 줄: `[aspect]`, `STEP nn · title`.

### C. 명령·키 `lib/pipelineProjector.ts` (순수, vitest)
```ts
export type PipelineCommand =
  | {type:"enter"} | {type:"exit"} | {type:"toggleGuides"} | {type:"toggleLabel"}
  | {type:"stage"; dir:1|-1} | {type:"gotoStage"; stage:number} | {type:"seek"; t:number} | {type:"seekDelta"; delta:number}
  | {type:"togglePlay"} | {type:"speed"; factor:number}
  | {type:"yaw"; delta:number} | {type:"elev"; delta:number} | {type:"zoom"; factor:number} | {type:"resetCamera"} | {type:"aspect"; key:AspectKey};
export type PipelineState = { projector:boolean; proj:ProjectorParams; t:number; playing:boolean; speed:number; label:boolean };
export function commandForKey(e:{key:string; shiftKey:boolean}): PipelineCommand | null;
export function applyCommand(s:PipelineState, c:PipelineCommand): PipelineState; // t clamp [0, TIMELINE_MAX]; stage 이동은 단계 중앙 t
export function stageCenterT(i:number): number;
```
키: Escape·G·T·PgDn/PgUp·Space(재생/정지)·←→·`[ ]`·↑↓·`+ = - _`·`0`·`,`/`.`(속도 ÷×1.25)·`R`(리모컨 열기 — 페이지에서 처리, 명령 아님). 테스트 8개 이상.

### D. 리모컨 `/projector/pipeline/remote`
- `BroadcastChannel("metaround-pipeline-projector")`. 페이지: 상태 바뀔 때 `{type:"state", state}` 방송, `hello` 에 응답, `{type:"cmd", cmd}` 수신 → dispatch. `enter` 는 이 라우트에서는 항상 허용(라우트 자체가 숨김이라).
- `components/PipelineRemotePanel.tsx`: 연결 상태 · 투사 시작/종료 · 가이드/라벨 토글 · **단계 10개 그리드(00~09, tag)** + ◀ ▶ · 재생/정지 + 속도(30s/60s/90s/180s 완주 프리셋) · 타임라인 슬라이더(0~12.5, step 0.05) · 카메라 yaw/elev/zoom(±1/±5, 리셋) · 비율 세그먼트 · 단축키 표.
  팝업 차단 시 페이지 안 드로어 폴백(기존 `RemotePanel` 드로어와 같은 방식, z-60).

## 작업 순서 (각 단계 `npx tsc --noEmit` → 커밋)
1. `lib/pipelineProjector.ts` + `lib/landing/projectorFit.ts`(임시 값) + `fitZoomForPoints` + 테스트.
2. `PipelineProjectorScene.tsx` + `/projector/pipeline` 페이지(셸·키·오버레이). `?debug=fit` 측정 → `STAGE_FIT` 확정 → 커밋.
3. 리모컨 라우트·패널·채널·드로어 폴백.
4. README 갱신, `.claude/skills/run-ai-web/SKILL.md` Gotcha 추가(라우트·키·측정 스크립트).

## 검증
- dev 서버 http://localhost:3000 이 떠 있다. **새로 띄우지 말 것.** playwright 는 `.screenshots/` 안에서, `chromium.launch()` 옵션 없이, dpr 1.
- `.screenshots/pipeline-projector.mjs`: `/projector/pipeline` 열기 → 박스 비율 1.600 → 가이드 켠 채 정육면체 와이어의 **수직 먼 모서리가 중앙 빨간선과 겹치는지**, 정육각형이 안전영역 안에 들어오는지 → 10단계를 PgDn 으로 돌며 `pp-step-00..09.png`(각 단계 관성 수렴 후 1.5초 대기) → 모든 단계에서 콘텐츠가 정육면체 밖으로 크게 벗어나지 않는지 → Space 재생 후 1초 간격 두 프레임이 다른지 → 리모컨 창에서 단계 07 클릭 시 라벨이 바뀌는지 → ESC.
- **PNG 를 열어 볼 것**: 특히 STEP 00(사진 박스가 정육면체 안에서 회전), 04~07(평면도가 바닥 면에 깔림), 08~09(압출 방이 정육면체 안).
- 마지막: `npx tsc --noEmit`, `npm test`, `node .claude/skills/run-ai-web/driver.mjs smoke`, `node .screenshots/projector-steps.mjs`(기존 투사가 깨지지 않았는지).

## 제약
- 랜딩 `Pipeline.tsx`·`pipelineStory.ts` 의 동작은 바꾸지 않는다(필요한 export 만 추가). 새 의존성·포매터 금지.
- 배경은 항상 순수 검정. story 재질 중 검정 배경에서 안 보이는 것(어두운 선 등)이 있으면 **투사 씬에서만** 재질 색을 밝게 덮어쓴다(story 코드 수정 금지 — traverse 로 덮기).
