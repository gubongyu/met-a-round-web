# 랜딩 페이지 (3D 스크롤 인터랙티브) — 설계

- 날짜: 2026-08-04
- 브랜치: feature/metaround-demo-web
- 상태: 승인 대기 → 구현 계획

## 배경 / 목표

현재 홈(`app/page.tsx`)은 "사진 업로드 → 점 수정 → 3D 재구성" 시뮬레이션 **도구**다. 이 도구를 서브 페이지로 내리고, 홈(`/`)을 프로젝트를 소개하는 **스크롤 인터랙티브 랜딩 페이지**로 새로 만든다.

두 레퍼런스를 참고한다:
- `3d_room_reconstruction_pipeline.html`(로컬 레퍼런스) — 다크 테마, sticky three.js 캔버스 + 스크롤 스텝 카드, GSAP ScrollTrigger로 스텝별 3D 상태·카메라 전환.
- `landing.zip`(로컬 레퍼런스)의 `Room Reconstruction.dc.html` — **라이트 테마**(#F3F6FC), 히어로 3D 틸트, 8-step 파이프라인 reveal, orbit 3D showcase + 레이어 토글, 풍부한 연구 카피.

랜딩은 두 레퍼런스를 결합한다: **라이트 톤 + GSAP 스크롤 구동 + sticky 3D 파이프라인 + 히어로 2D→3D 호버 모핑**.

## 핵심 결정

1. **라우팅**: 현재 `app/page.tsx`(도구)를 `app/simulation/page.tsx`로 이동(로직 무변경). `app/page.tsx`는 새 랜딩.
2. **비주얼**: three.js 위주 절차적 3D. 실사진은 보조(STEP 0 입력 카드 등 일부)로 `public/real_rooms` 사용.
3. **색상**: 전체 밝은 톤. 페이지 배경 `#F3F6FC`, 3D 캔버스도 투명/밝은 배경(다크 패널 없음). 액센트만 다크 테마 컬러 사용.
4. **애니메이션**: **GSAP + ScrollTrigger** 사용(신규 의존성 추가). 스크롤 구동 스텝 전환·reveal·히어로 틸트 모두 GSAP.
5. **렌더링**: raw three.js를 `useEffect` 안에서 imperative하게 사용(R3F 미사용). three 0.172 기존 의존성.

## 컬러 팔레트

```
--bg-light:      #F3F6FC   /* 페이지·캔버스 배경 */
--samsung-blue:  #1428A0   /* Primary accent, 메시 베이스, 라인 */
--cyber-cyan:    #00C6FF   /* 액티브 포인트/라인/글로우 */
--discard-red:   #FF4949   /* 폐기 가구 포인트 (opacity 0.2) */
--ink:           #0B1220   /* 헤딩/본문 강조 */
--ink-2:         #4A5568   /* 본문 */
--muted:         #8A94A6   /* 서브텍스트/테크 스펙 */
--glass-bg:      rgba(255,255,255,0.72)   /* 라이트 글래스 카드 */
--glass-border:  rgba(20,40,160,0.12)
--glass-border-hover: rgba(0,198,255,0.5)
```

라이트 배경에서 대비를 위해: 포인트 사이즈·글로우를 키우고, 폐기 가구점은 red opacity 0.2, 압출 메시는 반투명 블루(opacity ~0.35) + cyan wireframe.

## 페이지 구조 (위 → 아래)

1. **LandingNav** (fixed, frosted 라이트) — `met·a·round` 브랜드 · 기술 태그(DA3-BASE / Mask2Former / GeoCalib) · `시뮬레이션 시작` CTA → `/simulation`.
2. **Hero** (풀뷰포트) — three.js 절차적 가구·도형 배경. 기본은 납작(2D)한 실루엣, **마우스 호버 시 2D→3D 입체로 모핑** + 마우스 틸트 패럴랙스. 하단 밝은 그라데이션 페이드. 헤드라인 + 서브카피 + `파이프라인 보기 ↓` / `시뮬레이션 시작` 버튼.
3. **Pipeline** — sticky three.js 캔버스(데스크톱 우측 ~55%) + 좌측 스크롤 스텝 카드(STEP 0~8, 9개). 스크롤 시 GSAP ScrollTrigger가 스텝을 활성화하며 3D를 모핑하고 카메라를 이동. 카드는 라이트 글래스, 활성 시 cyan 보더/글로우. STEP 0 카드엔 실사진 썸네일.
4. **Showcase** — orbit 드래그 가능한 라이트 3D + 레이어 토글(Point Cloud / Footprint / 3D Mesh).
5. **CTA 밴드** — `/simulation` 유도.
6. **Footer** — 기술 태그 4종.

### 파이프라인 스텝 상태 (3D 모핑)

| Step | 라벨 | 3D 상태 | 카메라 |
|---|---|---|---|
| 0 | INPUT | 입력 이미지 평면들(와이어) 부유 | 정면 근접 |
| 1 | JOINT INFERENCE | 전체 포인트클라우드(벽 cyan + 가구 red 표시) | 기울어진 3/4 |
| 2 | SEGMENTATION | 가구 포인트 red opacity 0.2로 페이드 | 동일 |
| 3 | GRAVITY FRAME | 가구점 제거, 기울어진 클라우드를 수직 정렬(rotation→0) | 동일 |
| 4 | WALL LINE | 파편 벽선(frag) 표시, top-down | 탑다운 |
| 5 | MERGE | 실선 병합 벽선 | 탑다운 |
| 6 | CLOSURE | footprint 폐곡 폴리곤 fill + 아웃라인 | 약간 기울인 탑 |
| 7 | EXTRUDE | footprint를 천장고까지 압출(scale 성장 애니메이션) + wireframe | 3/4 |
| 8 | CORNERS | 압출 메시 + TC/BC 코너 스피어(바운스) | 근접 3/4 |

## 컴포넌트 / lib 분리

```
app/
  page.tsx                     # 랜딩 오케스트레이터 (client)
  simulation/page.tsx          # 기존 도구 이동
components/landing/
  LandingNav.tsx
  HeroCanvas.tsx               # 히어로 three.js + 호버 모핑 + 틸트
  Pipeline.tsx                 # sticky 캔버스 + 스텝 카드 + ScrollTrigger 연결
  StepCard.tsx                 # 개별 스텝 글래스 카드
  Showcase.tsx                 # orbit 3D + 레이어 토글
lib/landing/
  roomScene.ts                 # 방 파트 빌더(벽점/가구점/벽선/footprint/압출/코너) — Pipeline·Showcase 공유
  heroScene.ts                 # 히어로 가구/도형 빌더 + morph(progress)
  scroll.ts                    # 순수 헬퍼: 스텝별 카메라 프리셋, step 매핑, lerp, footprint 좌표
  steps.ts                     # 스텝 카피/메타 데이터(상수)
```

**단위 인터페이스**
- `roomScene.buildRoomParts(THREE)` → `{ pointsWall, pointsFurniture, fragLines, solidLines, footprint, extrudeMesh, corners }` (모두 Object3D). 순수 지오메트리 좌표 생성 함수는 `scroll.ts`/`roomScene.ts`에 분리해 THREE 없이 테스트.
- `heroScene.buildHero(THREE)` → `{ group, morph(p:0..1) }`.
- `scroll.ts`: `CAMERA_PRESETS[stepIndex] = {pos:[x,y,z], look:[x,y,z]}`, `footprintCoords()`, `lerp(a,b,t)`, `wallPointPositions(coords,height,perEdge)`(결정적 시드 or 순수 계산).

## 테스트 (vitest, 레포 관례)

`lib/landing/*.test.ts` 순수 함수만 테스트:
- `scroll.test.ts` — `lerp` 경계값, `CAMERA_PRESETS` 길이=9·유한값, `footprintCoords` 닫힌 폴리곤(≥4점).
- `roomScene.test.ts` — `wallPointPositions` 길이 = perEdge·edges·3, 좌표 유한, 압출 높이 상수 사용.

three.js/DOM에 의존하는 렌더 코드는 테스트하지 않음(브라우저 전용).

## 의존성

`package.json`에 `gsap`(^3.12) 추가. three는 기존.

## 반응형

- 데스크톱: Pipeline 좌 카드 45% / 우 sticky 캔버스 55%. Hero 풀스크린.
- 모바일(<768px): 캔버스가 상단 50vh로 이동, 카드가 그 아래 흐름. Showcase 높이 축소.

## 비목표 (YAGNI)

- 시뮬레이션 도구 자체의 기능 변경 없음(파일 이동만).
- 다국어/다크모드 토글 없음.
- 실제 파이프라인 산출 이미지(method_compare 등) 재현 없음 — 절차적 3D로 대체.
- SSR 3D 없음(캔버스는 클라이언트 전용, `"use client"`).

## 리스크

- GSAP ScrollTrigger + Next 15/React 19 client 컴포넌트 정리(cleanup) 시 `ScrollTrigger.kill()` 누락하면 HMR 중복. → `useEffect` cleanup에서 kill 처리.
- 라이트 배경에서 cyan/blue 포인트 대비 부족 → 사이즈·투명도·글로우로 보정, 필요 시 배경에 옅은 radial.
```
