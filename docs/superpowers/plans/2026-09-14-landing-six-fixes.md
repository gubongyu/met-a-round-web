# 랜딩·가구 6건 — 파비콘, 상단 바 호버, 프로모 스크롤 길이, GLB 가구, 강점섹션3 방/배치, 쇼케이스 배치

> 요구(2026-09-14). 항목은 서로 독립이며 항목마다 커밋 하나. 순서는 1→6.

## 확인된 사실 (재탐색 불필요)

- 파비콘: `app/` 에 icon 파일 없음. `app/layout.tsx` metadata 에 icons 없음. `/app`(Vite 번들) 은 `public/app/index.html` 이 `/app/vite.svg` 를 씀.
  로고는 `components/landing/LandingNav.tsx` 의 `m` 배지 — `rounded-xl bg-[linear-gradient(135deg,#1428A0,#00C6FF)]` 위 흰 굵은 `m`.
  Next 문서: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/01-metadata/app-icons.md` (`app/icon.svg` 규약).
- 상단 바: `components/landing/LandingNav.tsx` 가 `useHideOnScroll()`(`lib/useHideOnScroll.ts`, rAF·6px 데드존)로 스크롤 방향에 따라 `-translate-y-[130%]`.
  `app/simulation/page.tsx` L38 의 상단 바도 같은 훅.
- 프로모 스크롤 길이: 각 섹션이 `style={{ height: "…vh" }}` 의 sticky 구간에서 `p = scrolled/total` 로 진행도를 계산한다(정규화라 높이만 바꾸면 느려진다).
  `DeviceFreeSection.tsx` L99 300vh · `MetricScaleSection.tsx` L128 260vh · `FurnitureShowcaseSection.tsx` L418 300vh · `RealEstateSection.tsx` L184 300vh.
  파이프라인(`Pipeline.tsx`)·벌집 인트로·3단계 섹션은 프로모 항목이 아니므로 손대지 않는다.
- 새 GLB 3개(`public/furniture/`, trimesh 생성, **mm 단위, y-up, 텍스처 없음**, 노드 변환 없음):
  - `chair.glb` — x −337..337, y 0..1209, z −375..356 (등받이가 −z, **앞이 +z**). 실측 0.673×1.209×0.731 m.
  - `desk.glb` — x 0..1200, y 0..700, z 0..600 (**원점이 모서리**). 1.2×0.7×0.6 m. 앞뒤 대칭.
  - `storage_bed.glb` — x 0..1175(선반 포함, 본체 0..1130), y 0..1000(헤드보드), z −190..1990 (헤드보드 −z, **발치가 +z**). 1.175×1.0×2.18 m.
- Room3D 가구: `lib/room3d.ts` `FURNITURE`(`size:[w,h,d]`, `defaultColor`), `FurnitureType = bed|sofa|desk|chair|rug`.
  `components/Room3D.tsx` `FurnitureShape({type,color})`(L406~, 절차 메시, export 됨) — `FurnitureMesh`(L508~)가 `position=[x, floorY + h/2, z]` 로 두므로
  **FurnitureShape 는 원점이 가구 중심(높이 절반)** 인 좌표계다. 투사 씬 `components/ProjectorScene.tsx` `StaticFurniture` 도 `FurnitureShape` 를 쓴다.
  `components/FurniturePalette.tsx` L99~ 에 선택 가구 `색상` input. `@react-three/drei ^10` 설치돼 있음(`useGLTF`).
- 강점섹션3 `components/landing/FurnitureShowcaseSection.tsx`: `/pipeline/story/footprint_poly.bin` 의 room6 다각형을 압출한 와이어프레임 + **바운딩 박스(halfW×halfD) 사각 그리드**
  → 다각형보다 그리드가 커서 "바닥이 구조보다 큼"(스크린샷 `05-*.png` 확인). 가전(삼성 GLB 5개)은 `slots` 좌표에 축정렬로 놓이고 드롭 시 `rotation.y = 0`.
  제목 위 `🛋️` 이모지(L433)와 하단 힌트(font-mono)가 이 컨테이너에서 □ 로 찍힌다. 캔버스 스프라이트 폰트 `ui-sans-serif`/`ui-monospace`.
- 쇼케이스 `lib/landing/showcaseRoom.ts`: room6 다각형 방. 가전 `APPL` 을 **바운딩 박스 극값(minx/maxx…)** 에 놓고 사각 clamp 만 하므로 다각형 밖에 놓인다
  (스크린샷 `09-*.png` 에서 Standby ME 가 방 오른쪽 바깥). 문/창은 다각형 **엣지** 기준(`e.x, e.z, e.ang, e.inx/inz` 안쪽 방향, L180~225)으로 잘 붙는다.

## 설계 (확정)

### 1. 파비콘 — 웹 페이지 로고(`m` 배지)로
- `app/icon.svg` 신설: 64×64, `rx=16` 둥근 사각형에 `linearGradient(135°, #1428A0 → #00C6FF)`, 가운데 흰색 굵은 `m`(font-weight 900, 시스템 sans, `text-anchor=middle`, `dominant-baseline=central`, 크기 40).
  글꼴 의존을 피하려면 `m` 을 path 로 그려도 된다(단순 세로선 3개 + 아치 2개 형태). 문서 규약대로 두면 Next 가 `<link rel="icon">` 을 자동으로 넣는다 — layout 에 수동 link 금지.
- `/app` 번들: 같은 SVG 를 `public/app/icon.svg` 로 복사하고 `public/app/index.html` 의 `href="/app/vite.svg"` 를 `/app/icon.svg` 로. `vite.svg` 삭제.
- 검증: `curl -sI localhost:3000/icon.svg` 200, 랜딩 HTML 에 `rel="icon"` 링크가 `icon.svg` 를 가리키는지.

### 2. 상단 바 — 마우스가 페이지 상단에 있을 때만
- `lib/useRevealOnTopHover.ts` 신설: `pointermove` 로 `clientY <= 96` 이거나 바 자체에 hover 중이면 `visible=true`, 아니면 false(숨김 지연 250ms 로 깜빡임 방지).
  `matchMedia("(hover: none)")` 인 터치 기기에서는 hover 가 없으므로 **기존 `useHideOnScroll` 동작으로 폴백**한다(훅 안에서 분기).
  페이지 맨 위(`scrollY < 80`)에서는 항상 보인다(첫 화면에서 바가 없으면 로고·CTA 를 못 본다).
- `LandingNav.tsx` 와 `app/simulation/page.tsx` 의 상단 바 둘 다 이 훅으로 교체. 숨김 transform·transition 은 그대로.
- 검증: playwright 로 스크롤 3000 → `mouse.move(720, 400)` 후 바 `boundingBox().y < 0`(숨김) → `mouse.move(720, 20)` 후 `y >= 0`(보임) → 다시 아래로 → 숨김.

### 3. 프로모 스크롤 길이 대폭 확대
- DeviceFree 300→**600vh**, MetricScale 260→**520vh**, FurnitureShowcase 300→**600vh**, RealEstate 300→**600vh** (각 2배).
  진행도가 정규화되어 있어 연출 타이밍 비율은 그대로. 다른 값은 건드리지 않는다.
- 검증: `driver.mjs shots --pipeline none` 로 섹션 목록·높이가 커졌는지, `smoke` 통과.

### 4. Room3D 가구 침대·책상·의자를 GLB 로
- `lib/room3d.ts` `FURNITURE` 의 size 를 실측으로: `bed [1.175, 1.0, 2.18]`, `desk [1.2, 0.7, 0.6]`, `chair [0.673, 1.209, 0.731]`. `FurnitureDef` 에 `model?: string`(`"/furniture/storage_bed.glb"` 등) 추가. 소파·러그는 절차 메시 유지.
- `components/Room3D.tsx` `FurnitureShape`: `def.model` 이 있으면 `GlbFurniture` 로 렌더 — `useGLTF(def.model)` 의 `scene` 을 `clone()` 해(`SkeletonUtils` 불필요, 일반 clone) 로드 시 `Box3` 로
  **바닥 y=0·xz 중심을 원점**에 맞춘 뒤 `0.001` 배(mm→m), 그리고 부모(FurnitureMesh)가 중심 높이에 두므로 `-h/2` 만큼 내려 바닥이 맞게 한다. `castShadow/receiveShadow` 를 traverse 로 켠다.
  `useGLTF.preload` 3개. `FurnitureShape` 를 쓰는 곳(Room3D·ProjectorScene)은 `<Suspense fallback={null}>` 로 감싼다.
- 앞 방향: chair·bed 의 앞(+z)이 Room3D 의 `rotationY=0` 에서 +z 를 보게 그대로 둔다(정면 = +z 규약, 소파도 같은 규약인지 확인만).
- 색상: GLB 는 자체 재질을 쓴다. `FurniturePalette` 의 `색상` 행은 `FURNITURE[type].model` 이 있으면 숨긴다. `defaultColor` 는 팔레트 아이콘 색으로만 남는다.
- 자석 스냅·선택 와이어·고정 링은 size 기반이라 새 size 로 자동 반영.
- 검증: `/simulation` 가구 배치 단계에서 침대·책상·의자를 놓고 스크린샷 — 바닥에 붙어 있고 크기가 방(4.24×3.86)에 비해 실측인지. 투사 4단계(`?projector=1` → PgDn×3)에서도 보이는지. `npm test`.

### 5. 강점섹션3 — 4×4×4 m 방, 바닥=구조, 가전은 외곽을 따라 안쪽을 보게
- footprint fetch 를 없애고 **`BoxGeometry(4, 4, 4)` 의 EdgesGeometry** 를 와이어프레임으로. `halfW=halfD=2`, `hM=4`, `floorY=-2`. 그리드는 그 4×4 바닥에 정확히 맞춤(이제 구조와 같다).
  카메라 프레이밍(`camera.position.set(maxd*1.9, …)`)은 `maxd=2` 기준으로 다시 잡아 방 전체와 제목이 안 겹치게(스크린샷으로 조정).
- 가전 배치 규칙 — `lib/landing/perimeter.ts` 신설(순수, vitest):
  - `snapToPerimeter(x, z, halfW, halfD, iw, id, margin)` → 네 벽 중 가장 가까운 벽에 붙인 `{x, z, rotationY}`. rotationY 는 **가전 앞(+z)이 방 중심을 보도록**:
    뒷벽(z=−halfD)→0, 앞벽(z=+halfD)→π, 좌벽(x=−halfW)→π/2, 우벽(x=+halfW)→−π/2 (three.js y 회전 부호 기준으로 테스트에서 검증).
  - 벽에 붙일 때 가전의 **회전 후 깊이**(벽에 수직인 치수)가 id 가 되도록 offset 은 `id/2 + margin`, 벽을 따라가는 방향은 `iw/2 + margin` 으로 clamp.
- `slots` 를 벽 기준 5자리로 재정의(뒷벽 좌·중, 우벽 중, 좌벽 중, 앞벽 우)하고 `target` 을 `snapToPerimeter` 로 만들며 `targetRot` 도 보관.
  드래그 중에는 `snapToPerimeter` 결과를 미리보기(하이라이트 위치·회전 갱신), 드롭 시 `pivot.rotation.y = targetRot`, `model.rotation.y = 0`. 즉 **어느 벽에든 놓을 수 있고 항상 안쪽을 본다**(기존 "지정 슬롯 0.7 m 이내만" 규칙은 제거).
  하이라이트 박스도 같은 회전을 따른다.
- 폰트: `🛋️` 이모지는 항목 7 과 같은 방식의 인라인 SVG(소파 아이콘, stroke, `text-[#1428A0]`)로. 캔버스 스프라이트·힌트는 `"Pretendard", ui-sans-serif, sans-serif` 로(힌트는 `font-mono` 유지 — 스택에 Pretendard 폴백이 이미 있음).
- 검증: 섹션 스크린샷(`driver.mjs shots --pipeline none` 의 05 파일)에서 그리드가 와이어프레임 안에 정확히 맞는지, 가전이 벽에 붙어 안쪽을 보는지(드롭 자동화: pointer down→move→up 으로 하나 놓아 보기).

### 6. 쇼케이스 — 가전이 다각형 밖에 놓이는 오류
- `lib/landing/polygon.ts` 신설(순수, vitest): `pointInPolygon(x, z, poly)`, `placeOnEdge(poly, edgeIndex, t, depth, margin)` → 엣지 위 비율 t 지점에서 안쪽 법선으로 `depth/2+margin` 들어간 `{x, z, rotationY}`(문/창 코드와 같은 `ang` 규약).
- `showcaseRoom.ts` `APPL` 을 바운딩 박스 좌표가 아니라 **엣지 인덱스 + t** 로 정의한다(가장 긴 엣지 두 개를 골라 냉장고·세탁기·에어컨은 긴 뒷벽, Standby ME 는 인접 벽, 전자레인지는 테이블 위 그대로).
  배치 후 `pointInPolygon` 으로 발자국 네 모서리(회전 반영)가 모두 안에 있는지 확인하고, 아니면 t 를 0.5 로 물려 재시도. `pivot.rotation.y` 는 안쪽을 보게.
- 검증: 쇼케이스 스크린샷(09 파일)에서 다섯 가전이 모두 방 안에 있는지 — 카메라를 `theta` 두 각도로 돌려 두 장.

## 작업 순서 (항목마다 `npx tsc --noEmit` → 커밋)
1 → 2 → 3 → 4 → 5 → 6. 마지막에 `npm test`, `node .claude/skills/run-ai-web/driver.mjs smoke`, `node .screenshots/projector-steps.mjs`.

## 제약
- dev 서버 http://localhost:3000 이 떠 있다. **새로 띄우지 말 것.** playwright 는 `.screenshots/` 안에서, `chromium.launch()` 옵션 없이, dpr 1. PNG 는 반드시 열어 볼 것.
- 새 의존성 금지(drei 는 이미 있음). 포매터 금지. Room3D.tsx 는 필요한 구간만 읽을 것.
- 이 컨테이너에는 한글 시스템 폰트가 없어 캔버스 텍스트의 한글이 □ 로 나올 수 있다 — Pretendard 로 지정해도 캔버스는 `document.fonts` 로드 후에 그려야 적용된다(`await document.fonts.load('bold 30px Pretendard')` 후 스프라이트 생성).
