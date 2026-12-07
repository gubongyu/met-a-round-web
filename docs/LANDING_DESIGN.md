# met·a·round 랜딩 페이지 설계 문서

Multi-View 3D Room Reconstruction 서비스의 랜딩 페이지(`app/page.tsx`) 전체 설계·구현·자산 정리.
한양대학교 소프트웨어 학부 졸업 프로젝트 · 2026.

---

## 1. 개요 & 기술 스택

- **프레임워크**: Next.js 15 (App Router) · React 19 · TypeScript
- **스타일**: Tailwind CSS v4 (`app/globals.css` 커스텀 컴포넌트 클래스)
- **3D/애니메이션**: three.js 0.172 (`three/examples/jsm/*`), gsap 3.15 (ScrollTrigger)
- **테스트**: vitest (순수 계산 헬퍼)
- **컨셉**: 삼성생명 라이프놀로지 톤("보험을 넘어서는 보험 · 연결"), 애플식 스크롤 스크럽·핀 고정
- **브랜드 컬러**: 삼성블루 `#1428A0`, 시안 `#00C6FF`/`#22E0FF`, 다크 `#0B1220`, 배경 `#F3F6FC`

### 페이지 섹션 순서 (`app/page.tsx`)
1. **LandingNav** — 상단 네비
2. **Hero** — 히어로
3. **Promo** — 메인설명(벌집) · 강점섹션1~4 · 3단계
4. **Pipeline** — 파이프라인 스토리보드(스크롤 스크럽)
5. **Showcase** — 인터랙티브 3D 쇼케이스
6. **CTA** — 시뮬레이션 유도
7. **Developers** — 제작자
8. **Footer**

---

## 2. 데이터/자산 파이프라인

실사 방을 촬영 → 연구 저장소(`~/cv-to-3d-reconstruction`, poetry + 모델)에서 재구성 → 웹 자산(`public/`)으로 굽는 구조.

### 방(room) 분리 정책 — **중요**
| 대상 | 사용 room | 자산 경로 |
|---|---|---|
| **파이프라인** (스토리보드+카드) | **room5** | `public/pipeline/story5/*.bin`, `public/pipeline/step0-9.png`, `seg/depth*.png` |
| **쇼케이스** | **room5** | `buildShowcaseRoom("/pipeline/story5")` |
| 히어로 · 프로모 강점섹션 · 3단계 | **room6** | `public/hero/*`, `public/pipeline/story/*.bin` |
| 시뮬레이션 샘플 | **room6** | `public/real_rooms/room6/` |

> 공유 bin(`mv_*`, `footprint_poly`)이 파이프라인/쇼케이스(room5)와 프로모 3D(room6)에서 각각 쓰이므로 **`story` / `story5` 두 디렉터리로 분리**해 간섭을 막음.

### 생성 스크립트 (`scripts/`)
| 스크립트 | 산출물 |
|---|---|
| `gen_story_bins.py` | room6: story bins · step0-9 · seg/depth · hero(`room_ar`·줄자·`three_mid/3d`) · 중앙 스토리보드(v/depth_v/depth_pos) |
| `gen_pipeline_room5.py` | room5: story5 bins · step/seg/depth(in place) · `depth_dir.bin`(뷰별 카메라 방향). **히어로 출력 스킵** |
| `gen_hero_assets.py` | `hero/room.jpg`(뷰0) · `hero/structure.png`(다크 3D 방) |
| `gen_hex_cubes.py` | 벌집 단계 큐브 `hero/hex_{photo,seg,depth,point,wire,texture,3d}.png` |

- 원천 데이터: `assets-src/room5`, `assets-src/room6`, `real_room*_da3.npz`(DA3 캐시) + `assets-src/README.md`.
- 재구성 백엔드: GeoCalib(중력) · Mask2Former(seg) · Depth Pro(metric scale) · DA3(멀티뷰 월드포인트).

---

## 3. 섹션별 상세 설계

### 3.1 Hero (`Hero.tsx` + `HeroCanvas.tsx`)
- **배경**: three.js 떠다니는 도형 캔버스(가운데 뚫린 형상, 호버 시 2D→3D 기울기, 마우스 패럴럭스).
- **카피**: eyebrow `SAMSUNG LIFE · LIFENOLOGY` / 제목 "보험을 넘어서는 보험, 공간을 연결하다" / "흩어진 사진 몇 장을 연결해…". CTA 버튼 없음.
- **스크롤**: 175vh 핀 고정, 진행도 e=smoothstep → 배경 확대·상승, 텍스트 위로 밀리며 페이드아웃(parallax exit).

### 3.2 Promo — 메인설명: 벌집 다이아몬드 (`PromoHoneycomb.tsx`)
사진 → 실측 3D 공간이 되기까지의 파이프라인을 **정육각형(코너뷰 정육면체 방) 벌집**으로 시각화.

- **육각형**: pointy-top(위/아래 꼭짓점, 수직 좌우변). 각 큐브는 **중심 세로 스포크가 화면 수직과 평행, 바닥면 아래**를 향하는 아이소메트릭 방.
- **레이아웃**: 5행 `[7,8,9,8,7]`로 가로로 넓은 다이아몬드. 세로선 간격 = 반 칸.
  - **홀수 세로선(주요 열)**: 파이프라인 단계 이미지 1장 — 왼쪽부터 **실제 방 → Seg → Depth → Point Map → Wireframe(정중앙) → Texture → 3D 방**.
  - **짝수 세로선(사이 열)**: 왼쪽 단계 | 오른쪽 단계로 좌우 **그라디언트 마스크(18~82%)** 로 부드럽게 겹치며 전환. 큐브 수직 seam이 분할선과 일치.
- **등장 애니메이션**: IntersectionObserver로 뷰 진입 시 **왼쪽 열부터 순차로 높은 곳에서 떨어지며(translateY −170px→0) 강한 바운스(`cubic-bezier(0.3,2.2,0.5,1)`)로 쌓임**. 뷰를 벗어나면 리셋 → **재진입 시 재생**.
- **단계 큐브 이미지**(`hero/hex_*.png`, room6): pointy-top 정육각형 실루엣, 투명 배경. seg/depth는 room6 파이프라인 이미지를 3면 매핑, point는 seg색 점 구름, wire는 선만(투명), 3d는 텍스처+가구 iso 렌더.

### 3.3 강점섹션1 = 디바이스프리 (`DeviceFreeSection.tsx`)
"특별한 장비 불필요" — 방 사진 위로 갤럭시 S26이 촬영 → 3D 전환.
- 스크롤 핀(300vh). 순서: **배경 방 사진 리빌 → 제목(딜레이) → 폰(제목 뒤, 천천히, 화면과 평행 유지) → 셔터 플래시/버튼 펄스 → 화면이 방 사진→3D 구조로 전환 + 동시에 뒤 배경도 다크 3D 배경으로 전환**.
- 폰: CSS 목업(티타늄 프레임·펀치홀), 오른쪽에서 슬라이드→중앙, 86vh 확대. 뷰파인더(SCAN UI·스캔라인)·촬영 버튼. 복원 배지 "3D 복원 완료 · 4.0×4.3×2.6 m".
- 텍스트 중앙 상단.

### 3.4 강점섹션2 = 실측 스케일 (`MetricScaleSection.tsx`)
- 배경 방 사진 유지 → 스크롤 시 화면 **오른쪽 절반이 사진과 픽셀 정렬된 AR 3D**(바닥/벽/천장 색 플레인 + 원근 바닥 그리드 + 코너 노드, `hero/room_ar.png`)로 갈라짐(글로우 스캔 분할선).
- 이어서 **AR 줄자**: 높이(천장~바닥 수직 모서리) 먼저 세로로 천천히, 가로(바닥 모서리 축) 이어서. 눈금(0.5/1m) 포함, 실측 투영 정렬(`room_ruler_h/w.png` + `ruler_meta.json`). 길이 라벨은 **작은 디지털 숫자**(DOM, object-cover 매핑으로 줄자 위 배치).
- 텍스트는 **왼쪽 절반 중앙**. 실측 배지.

### 3.5 강점섹션3 = 가구 배치 (`FurnitureShowcaseSection.tsx`) — 라이브 three.js
- 밝은 푸른 배경 스크롤 리빌 → **빈 room6 와이어프레임 방 먼저 등장 → 삼성 가전 GLB 등장(스태거)**.
- **인터랙션**: 각 가전마다 방 안 지정 배치 위치. **클릭 → 그 자리 하이라이트(펄스) → 드래그(바닥 이동) → 하이라이트 근처(0.7m)에 놓으면 스냅 고정**(초록, 잠금). 배치 시 박스 축과 방향 정렬.
- GLB(`public/furniture/*.glb`, 냉장고·세탁기·에어컨·StandbyME·전자레인지)를 파일명 mm 치수로 실측 정규화 + 실측 치수 라벨. 카메라 줌아웃+lookAt로 상단 제목과 안 겹치고 화면 안에.

### 3.6 강점섹션4 = 부동산 (`RealEstateSection.tsx`) — 라이브 three.js + DOM
- **실제 OSM 지도 타일**(강남 일대 7×6) 스크롤 리빌 → **매물 마커(가격 핀)가 하나씩 등장** → 모두 등장 후 **대표 마커 클릭(튐+리플)** → **매물 상세 카드** 슬라이드인.
- 상세 카드: 최상단 **텍스처·가구 완성 라이브 3D 방**(`showcaseRoom` furnished, 자동 회전, RoomEnvironment+ACES 톤매핑). 스펙 그리드(면적/방·욕실/층/방향/관리비/입주)·실측 치수·풀옵션 태그·CTA.

### 3.7 Promo 3단계 = 대각선 3분할 (`ThreeStepSection.tsx`)
같은 room6 뷰가 **한 사진처럼 이어지되 처리만 다름**:
- **왼쪽 = 일반 사진**(`room.jpg`) · **가운데 = 3D 복원**(바닥 초록/벽 파랑/천장 빨강 진한 색 오버레이 `three_mid.jpg`) · **오른쪽 = 삼성 GLB 실제 모델**(trimesh로 사진 카메라 포즈에 정렬 렌더 `three_3d.jpg`).
- 세 레이어를 **대각선 그라디언트 마스크**로 부드럽게 겹침(굵은 선 없이 **약간의 블러만** 준 얇은 분할선).
- 각 분할 영역 가운데에 단계 설명: **① 촬영 · ② AI 3D 복원 · ③ 배치·공유**.

### 3.8 Pipeline (`Pipeline.tsx` + `lib/landing/pipelineStory.ts`) — room5
스크롤 핀 스크럽 3D 스토리보드(10스텝, `TIMELINE_MAX` t∈[0,12.5]). 왼쪽 상단 단계 카드(제목·설명·미리보기 이미지 `step0-9.png`), 하단 MET-A-ROUND 워드마크 프로그레스.

**10 스텝**: 00 입력(4장) → 01 Seg → 02 Depth → 03 멀티뷰 → 04 중력 정사영 → 05 벽선 → 06 병합 → 07 폐곡(footprint) → 08 압출(실측 3D) → 09 코너.
- **DEPTH→3D**: 컬러 depth(turbo)에서 **바로 컬러 3D 포인트**로 전환(중간 흑백 masking 제거). depth 클라우드는 depth turbo로 채색(2D와 색 일치).
- **멀티뷰 합침**: depth 클라우드가 **뷰별 카메라 반대 방향(-dir, `depth_dir.bin`)으로 흩어져 코너가 바깥을 향함** → 모이면 방 형태. 중앙 완전 수렴 없음.
- 카메라 프리셋(`lib/landing/scroll.ts`) 비균등 STAGE_BOUNDS로 후반 단계 느리게. 벽선 뷰별 고채도색 + 병합 시 공통 offset 슬라이드.

### 3.9 Showcase (`Showcase.tsx` + `lib/landing/showcaseRoom.ts`) — room5
드래그 회전 인터랙티브 3D. 레이어 토글: **Point Cloud · Footprint · 3D Wireframe · 가구 배치**(텍스처 벽/바닥 + 문·창문·가구). 기본 "가구 배치" 켜짐.

### 3.10 Developers (`Developers.tsx`)
- 헤더 "만든 사람들" / 부제 **"한양대학교 소프트웨어 학부"**.
- 카드 3: **구본규 — AI (3D Vision)** · **전성민 — Backend (Spring)** · **서준혁 — Frontend (Kotlin)**. 사진 `public/developer/{이름}.jpg`(encodeURIComponent).

---

## 4. 디자인 시스템 & 공통 패턴

- **글래스모피즘**: `.glass-lite`(기본), `.glass-morph`(강화 — 반투명 그라디언트·blur·광택·시안 글로우, 파이프라인 카드).
- **스크롤 스크럽 패턴**: 대부분 섹션이 `sticky top-0 h-screen` + 진행도 p 계산 → `smoothstep(ss)` 로 요소 opacity/transform 갱신(rAF). 각 섹션 자체 `update()`.
- **소프트 전환**: `linear-gradient` mask-image(벌집 짝수열·3단계 분할)로 하드 경계 대신 겹침.
- **투명 배경 정렬 오버레이**: room_ar/줄자/three_* 는 모두 동일 카메라 포즈(extr/intr) 투영 → object-cover로 겹치면 픽셀 정렬.
- **실측 스케일**: Depth Pro `SCALE`(=median(depthpro/da3)) 로 미터 환산, `s2m`(scene→meter)로 프론트에서 치수 라벨 계산.

---

## 5. 자산 재생성 방법

```bash
# room6 (히어로/프로모/3단계)
poetry -C ~/cv-to-3d-reconstruction run python scripts/gen_story_bins.py
poetry -C ~/cv-to-3d-reconstruction run python scripts/gen_hero_assets.py
poetry -C ~/cv-to-3d-reconstruction run python scripts/gen_hex_cubes.py
# room5 (파이프라인/쇼케이스)
poetry -C ~/cv-to-3d-reconstruction run python scripts/gen_pipeline_room5.py
```
- 방 교체: 스크립트 상단 `room6`/`room5`·뷰 파일명 수정 후 재실행 → 컴포넌트 하드코딩 치수(`4.0 × 4.3 × 2.6 m` 등)를 새 `metrics` 로 갱신.
- 실행에는 연구 저장소의 poetry 환경 + 모델(Mask2Former·GeoCalib·Depth Pro·DA3) 필요.

---

## 6. 실측 참고값
- **room6**(히어로/프로모): 약 4.0 × 4.3 × 2.6 m
- **room5**(파이프라인/쇼케이스): 약 4.97 × 4.94 × 2.33 m
