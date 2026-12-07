# assets-src — 랜딩/시뮬레이션 에셋 원천 데이터 & 생성 파이프라인

이 폴더는 `public/` 에 들어가는 이미지·바이너리 에셋을 **재생성**하기 위한 원천 데이터와 스크립트 매핑을 보관합니다.
현재 모든 에셋은 **room6** 기준입니다.

## 원천 데이터 (여기 보관)
- `room6/*.jpg` — room6 촬영 4뷰 (원본, `data/real_rooms/room6` 사본)
- `real_room6_da3.npz` — DA3 멀티뷰 재구성 캐시(world_points·extr·intr·depth). AR 투영/멀티뷰/depth 클라우드에 사용.

> 실제 파이프라인 실행은 연구 저장소 `~/cv-to-3d-reconstruction` 의 poetry 환경 + 모델(mask2former·GeoCalib·Depth Pro·DA3)이 필요합니다. 위 두 데이터는 그 입력입니다.

## 생성 스크립트 (`../scripts/`) → 산출물(`../public/`)
| 스크립트 | 실행 | 산출물 |
|---|---|---|
| `gen_story_bins.py` | `poetry -C ~/cv-to-3d-reconstruction run python scripts/gen_story_bins.py` | `public/pipeline/story/*.bin`(mv·pv·merged·footprint·depth_pos/col), `public/pipeline/step0-9.png`, `public/pipeline/{seg,seg_gray,depth,depth_gray}.png`, `public/pipeline/story/{v0-3.jpg,depth_v0-3.png}`, `public/hero/{room_ar,room_ruler_h,room_ruler_w}.png`, `public/hero/ruler_meta.json`, `public/pipeline/story/{footprint_poly,metrics}.bin` |
| `gen_hero_assets.py` | 〃 | `public/hero/room.jpg`(뷰0), `public/hero/structure.png`(어두운 3D 방) |
| `gen_hex_cubes.py` | 〃 | `public/hero/hex_{photo,seg,depth,point,wire,texture,3d}.png` (프로모 벌집 단계 큐브) |
| `gen_ar_overlay.py` | 〃 | (레거시) `public/hero/room_ar.png` — 현재는 gen_story_bins 가 생성 |
| `gen_room_scan.py` | `python3 scripts/gen_room_scan.py` (연구 환경 불필요 — 표준 라이브러리만) | `lib/roomScan.ts` — /simulation 의 사진 4장·뷰별 코너/엣지 추정·방 3D 박스 |

## 소비처(프론트)
- **히어로/디바이스프리/실측**: `public/hero/room.jpg·structure.png·room_ar.png·room_ruler_*·ruler_meta.json`
- **프로모 벌집**: `public/hero/hex_*.png`
- **파이프라인 스토리보드(중앙)**: `public/pipeline/story/*.bin`, `public/pipeline/{seg,depth,...}.png`, `story/{v*,depth_v*}`
- **파이프라인 카드(오른쪽)**: `public/pipeline/step0-9.png`
- **쇼케이스/가구/부동산 3D**: `public/pipeline/story/{mv_*,footprint*,metrics}.bin` (`lib/landing/showcaseRoom.ts`)
- **/simulation**: `public/real_rooms/room6/*.jpg` + `lib/roomScan.ts`(`gen_room_scan.py` 산출물)

## 방 교체 방법
`scripts/gen_story_bins.py`·`gen_hero_assets.py` 상단의 `room6`/뷰 파일명(`202548`)을 새 방으로 바꾸고 세 스크립트를 순서대로 실행 → 하드코딩 치수(컴포넌트의 `4.0 × 4.3 × 2.6 m`)를 새 metrics 로 갱신.
