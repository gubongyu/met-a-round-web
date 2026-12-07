# 파이프라인 스토리보드 (스크롤 스크럽 애니메이션)

- 날짜: 2026-08-06
- 대상: 랜딩 파이프라인 섹션(`components/landing/Pipeline.tsx` + `lib/landing/pipelineStory.ts`)
- 구동: 스크롤 진행도 `t ∈ [0, 9]` (관성 보간). `>` 는 다음 단계로 넘어가는 전환 연출.

컬러: 벽=cyber-cyan/blue, 천장=coral, 바닥=green, 가구=회색(폐기), samsung-blue 액센트. 배경 밝음.

---

## 00 INPUT — 입력 이미지
- 4개 RGB 이미지(room4 촬영본)가 공중에 떠서 부유(각기 다른 위치·미세 회전).

> **전환:** 4개 이미지가 회전하며 중앙으로 모여 하나로 합쳐진다.

## 01 SEGMENTATION — Seg 분류
- 합쳐진 한 장의 이미지에서 벽·천장·바닥·가구를 색으로 분류(RGB→seg 크로스페이드).
- 필요 없는 가구는 회색으로 변경.

> **전환:** 이미지를 왼쪽으로 이동, 오른쪽에 동일한 이미지가 새로 떠오른다.

## 02 DEPTH — Depth 측정
- 오른쪽 이미지가 depth map으로 변함(seg→depth 크로스페이드).
- depth map은 depth에 따른 공간감이 느껴지도록 3D로 변형(displacementMap 으로 정점 변위).

> **전환:** 두 이미지가 합쳐지고, 다시 4개의 이미지가 나타났다가 박스로 합쳐진다.

## 03 MULTIVIEW — 멀티뷰 추론
- 박스가 point map으로 변함.
- 천장·벽·바닥 포인트를 서로 다른 색으로 표시(가구 포인트는 회색·옅게).

> **전환:** 중력 방향 화살표가 표시된 뒤, 중력 방향으로 박스 시점이 이동하고 정사영 이미지로 변경(top-down).

## 04 GRAVITY — 중력 법선면 정사영
- 정사영(top-down) 뷰에서 벽 포인트만 남김.
- 벽 포인트 색상을 뷰마다 다르게 설정.

> **전환:** 각 벽마다 벽선이 생성된다.

## 05 WALL LINE — 벽선 추출
- 뷰별 벽 포인트에서 축정렬 벽선 검출(파편 선). Manhattan-RANSAC 기본, NHH 상보.

> **전환:** 파편 선들이 이어지며 하나의 실선으로 병합.

## 06 MERGE — 뷰 간 병합
- 오프셋·span 겹침으로 여러 뷰 벽선을 하나로 병합(실선).

> **전환:** 병합 선이 닫힌 폴리곤으로 채워진다.

## 07 CLOSURE — 폐곡 조립
- 무한 V/H 격자 + occupancy로 rectilinear 폐곡 footprint(면 + 아웃라인).

> **전환:** footprint가 천장고까지 위로 압출된다.

## 08 EXTRUDE — 높이 + 실측 스케일
- footprint를 층고만큼 압출(scale 성장) + wireframe. Depth Pro 스케일로 metric.

> **전환:** 코너 스피어가 정점마다 튀어오른다(elastic).

## 09 CORNERS — 코너 표시
- footprint 정점을 코너로 표시. TC=천장 꺾임∩depth(kink), BC=footprint 단독.

---

## 구현 메모
- `lib/landing/pipelineStory.ts` : 텍스처 평면(입력 4장·seg·depth)로 스테이지 0~3의 연출 담당.
  `buildStory()` → `{ group, update(t), dispose }`. depth 3D 변형은 `MeshStandardMaterial.displacementMap` + 세분 PlaneGeometry.
- 스테이지 3~9의 포인트/라인/footprint/압출/코너는 기존 `lib/landing/roomScene.ts` 의 `buildRoomParts()` 를 재사용.
  스토리(이미지)는 t<3.5 에서 보이고 point map 이 뜨며 페이드아웃, 이후는 geometry 로 핸드오프.
- 텍스처 에셋: `public/pipeline/story/v0..3.jpg`(room4 4뷰), `public/pipeline/seg.png`, `public/pipeline/depth.png`.
- 카메라: `CAMERA_PRESETS`(scroll.ts) 10단계. 정면→측면(depth)→3/4(pointmap)→top-down(gravity~merge)→3/4(extrude/corners).
