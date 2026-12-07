# 투사 모드를 시뮬레이션 전 단계로 확장 — 구현 계획

> 목표: 빔프로젝터 투사 모드가 지금은 `Room3D`(3D 구조·가구 배치 단계) 안에서만 켜진다.
> 사진 → 코너·엣지 추정 → 3D 구조 → 가구 배치 **네 단계 전부**가 같은 투사 화면(검정 배경,
> 비율 고정 박스, 같은 위치의 정렬 가이드) 안에 나오게 하고, 키보드만으로 단계를 오갈 수 있게 한다.

## 확인된 현재 구조 (재탐색 불필요)

- `app/simulation/page.tsx` — `step`(0~3)·`maxReached`·`busy` 상태. 0: `<ScanPhotos>`, 1: busy 스피너 또는
  `<ScanOverlay>` + "3D 구조 만들기" 버튼, 2~3: `<Room3D showFurniture={step===3}>` + (2일 때) "가구 배치하기" 버튼.
  `runEstimate()` 가 busy 를 켜고 1400ms 뒤 끈다.
- `components/Room3D.tsx` (1288줄) — 투사 관련이 전부 안에 있다:
  - 상태: `projector`(bool, L788), `proj: ProjectorParams`(L789), `fullscreen`(L786), `dayLoop`, `hour`, `seasonKey`.
  - 진입 시 거리 초기화 effect (L880~887), 단축키 effect (L898~921: Escape, G, Space, ←→, ↑↓, [ ], - = +, 1~4).
  - JSX: 검정 백드롭 `fixed inset-0 z-40 bg-black`(L955), 캔버스 컨테이너가 projector 면
    `fixed left-1/2 top-1/2 z-50 ... ` + `style={fitBox(aspect.ratio)}`(L958~967), ESC 버튼(L969~977),
    `<ProjectorCamera>`(L1092), `<ProjectorGuides ratio info=[…3줄]>` + 단축키 힌트 블록(L1103~1120),
    컨트롤 패널의 "빔프로젝터 투사" 섹션(비율 3버튼 + 투사 시작 + 키 안내, L1189~1216).
  - 투사 중에는 치수 라벨·나침반·OrbitControls 를 끄고 배경을 검정으로 바꾼다 (`projector &&`/`!projector &&` 분기 다수).
  - 래퍼: `overlay ? "block" : "rise grid gap-4 lg:grid-cols-[1fr_280px]"` — `rise` 의 transform 이 fixed 자식의
    containing block 을 만들기 때문에 오버레이 중엔 뺀다. **이 제약은 새 셸에도 그대로 적용된다.**
- `components/ProjectorView.tsx` — `ProjectorCamera`(R3F, 캔버스 안), `ProjectorGuides({ratio, info})`(SVG, 캔버스 밖 절대배치).
- `lib/projector.ts` — `PROJECTOR_ASPECTS`, `ProjectorParams`, `DEFAULT_PROJECTOR`, `fitBox(ratio)` 등 순수 함수. 테스트 `lib/projector.test.ts`.
- `components/ScanPhotos.tsx` — toss-card 안에 4장 그리드(`SCAN_VIEWS`, 4000×2252) + "코너·엣지 추정하기" 버튼.
- `components/ScanOverlay.tsx` — toss-card 안에 사진 1~4 세그먼트 + 오버레이 토글 + `<Image>` 위 SVG(viewBox 1000×563) + 설명문. 내부 상태 `idx`, `show`.
- `components/Stepper.tsx` — `STEPS = ["사진","코너·엣지 추정","3D 구조","가구 배치"]`.
- 검증 도구: `.claude/skills/run-ai-web/driver.mjs smoke` (dev 서버 http://localhost:3000 가 이미 떠 있음, 재시작 금지 —
  두 개 띄우면 `.next` 가 꼬인다). `npm test`(vitest), `npx tsc --noEmit`.

## 설계 결정 (확정)

1. **투사 상태를 페이지로 올린다.** `projector: boolean`, `proj: ProjectorParams` 를 `app/simulation/page.tsx` 가 소유.
   `Room3D` 는 `projector?: boolean`, `proj?: ProjectorParams`, `onProjChange?: (updater) => void` prop 으로 받는다.
   Room3D 내부의 `projector`/`proj` useState 는 제거한다.
2. **새 컴포넌트 `components/ProjectorShell.tsx`.** 항상 단계 콘텐츠를 감싸되(같은 트리 위치 유지 — Room3D 가
   리마운트되어 가구·카메라 상태가 날아가면 안 된다), `active=false` 면 그냥 `<>{children}</>` 통과, `active=true` 면
   - `fixed inset-0 z-40 bg-black` 백드롭
   - `fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 overflow-hidden bg-black` + `style=fitBox(ratio)` 박스 안에 children
   - `guides` 가 켜져 있으면 `<ProjectorGuides ratio info>` + 좌상단 "ESC 종료" 버튼 + 우상단 공통 키 힌트
     (`ESC 종료 · G 가이드 · PgUp/PgDn 단계`). 3D 전용 키 힌트는 Room3D 가 자기 자리에 그대로 그린다.
   - info 줄: `[aspect.label (sample)]`, `STEP {n+1} · {STEPS[n]}` 두 줄을 페이지가 넘긴다. Room3D 는 투사+가이드일 때
     자기 카메라/햇빛 줄(yaw/elev/dist, 계절·시각)을 **우하단**에 별도 텍스트 블록으로 그린다 (ProjectorGuides 의 info 와 겹치지 않게).
3. **Room3D 의 투사 렌더는 셸 안에 채우기만 한다.** projector 면 백드롭·fixed 박스·fitBox 를 그리지 않고 캔버스 컨테이너를
   `absolute inset-0 bg-black` 으로 둔다. ProjectorCamera, 치수·나침반·OrbitControls 끄기, 배경 검정, 선택 해제 등 기존 분기는 유지.
   컨트롤 패널은 `projector || fullscreen` 이면 숨긴다. 거리 초기화 effect 는 유지하되 `onProjChange` 로 쓴다.
4. **키보드 분담.** 페이지(투사 중에만 리스너 등록): `Escape` 종료, `g/G` 가이드 토글, `PageDown` 다음 단계,
   `PageUp` 이전 단계. Room3D(투사 중에만): 기존 Space·←→·↑↓·[ ]·- =·1~4 그대로, 단 Escape/G 는 제거.
   `ScanOverlay`(투사 중에만): `←`/`→` 로 사진 1~4 순환. 2·3단계에서는 ←→ 가 시각 조절이므로 충돌 없음(단계별로 마운트되는 컴포넌트가 다르다).
   - PageDown: `busy` 면 무시. `step===0` 이면 `runEstimate()` (추정 연출을 보여준다), 아니면 `goto(min(step+1,3))`.
   - PageUp: `goto(max(step-1,0))`.
   - 단축키 리스너에서 `e.preventDefault()` 로 PageUp/Down 의 페이지 스크롤을 막는다.
5. **투사 진입 UI 를 페이지로 옮긴다.** Room3D 패널의 "빔프로젝터 투사" 섹션(비율 3버튼 + 투사 시작 + 키 안내)을
   Room3D 에서 지우고, 페이지 `<main>` 맨 아래에 같은 모양의 `toss-card` 로 둔다(모든 단계에서 보임). 키 안내 문구는
   `ESC 종료 · G 가이드 · PgUp/PgDn 단계 · (3D) Space 하루 재생 · ←→ 시각 · ↑↓ 고저 · [ ] 좌우 · +− 거리 · 1~4 계절` 로 갱신.
6. **1·2단계의 투사 렌더.** 두 컴포넌트에 `projector?: boolean` prop 추가.
   - `ScanPhotos` projector: toss-card·설명·버튼 없이 검정 배경 위 2×2 그리드(`grid h-full w-full grid-cols-2 gap-2 p-4 bg-black`),
     각 사진 `object-contain`, 캡션은 흰색 20% 정도의 mono 라벨. 흰 여백이 새면 안 되므로 배경은 순수 `#000`.
   - `ScanOverlay` projector: 세그먼트·토글·설명 없이 검정 배경 위에 사진+SVG 를 `h-full w-full` 로 `object-contain`
     중앙 배치(사진 비율 4000:2252 는 16:10 박스보다 넓어 위아래 레터박스가 생긴다 — 검정이라 괜찮다).
     좌하단에 `VIEW 0n / 04` 작은 라벨. 오버레이는 항상 켠다.
   - busy 스피너(page.tsx L84~92): projector 면 검정 배경·흰 글씨 버전으로 렌더.
   - 2·3단계 아래의 "3D 구조 만들기"/"가구 배치하기" 버튼은 projector 면 숨긴다(키로 이동).
7. **가이드·안전영역은 단계와 무관하게 셸이 그린다.** 단계가 바뀌어도 SVG 위치가 같으므로 매핑이 틀어지지 않는다.

## 작업 순서 (각 단계 끝에 `npx tsc --noEmit` 통과 → 커밋)

1. `ProjectorShell.tsx` 신설 + 페이지에 `projector`/`proj` 상태·키 리스너·진입 카드 추가 + 셸로 단계 콘텐츠 감싸기.
   이 시점에는 Room3D 가 아직 자체 백드롭을 그리므로 잠시 이중 렌더가 되어도 된다(다음 단계에서 제거).
2. Room3D 리팩터: 상태 → props, 백드롭/fixed 박스/패널 섹션/Escape·G 키 제거, 우하단 정보 블록 추가.
3. `ScanPhotos`·`ScanOverlay` 에 projector 렌더 + ScanOverlay ←→ 키. busy 스피너 다크 버전. 버튼 숨김.
4. 검증 스크립트 `.screenshots/projector-steps.mjs`(playwright-core, 저장소 안에서 실행해야 모듈이 잡힌다) 작성:
   `/simulation` 열기 → "투사 시작" 클릭 → 박스 `boundingBox()` 비율 ≈ 1.600 확인 → 각 단계에서 스크린샷
   (`.screenshots/proj-step-1..4.png`) → PageDown 으로 진행(1→2 는 busy 1400ms 대기) → PageUp 으로 한 칸 되돌아가 확인
   → ESC 로 종료되어 백드롭이 사라지는지 확인. **PNG 를 열어서 실제로 검정 배경 위에 콘텐츠와 가이드가 같은 자리에
   있는지 눈으로 볼 것.** 이어서 `driver.mjs smoke` 와 `npm test` 통과.
5. 문서: `README.md` 에 투사 모드 설명이 있으면 전 단계 지원·키 목록으로 갱신.
   `.claude/skills/run-ai-web/SKILL.md` 의 투사 모드 Gotcha 단락도 새 진입 위치(페이지 하단 카드)·PgUp/PgDn 으로 갱신.

## 제약

- dev 서버는 이미 http://localhost:3000 에 떠 있다. 새로 띄우지 말 것.
- `deviceScaleFactor` 는 1. 스크린샷 전 `networkidle` + 3D 단계는 캔버스 생성 후 800ms 정도 대기.
- 커밋 메시지는 한국어 conventional commit(`feat(simulation): …`)으로, 기존 로그 톤을 따른다.
- `lib/` 순수 함수를 새로 만들면 vitest 테스트를 함께 둔다(예: 단계 이동 `stepAfterKey(step, key, busy)` 를 뽑아내면 테스트하기 좋다).
