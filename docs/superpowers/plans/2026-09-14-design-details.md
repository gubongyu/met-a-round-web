# 디자인 세부 요소 수정 — 확정 목록

> 2026-09-14 스크린샷 검토(`.screenshots/d-*.png`, `proj-step-*.png`)로 확정한 항목만 다룬다.
> 각 항목은 독립적이며, 항목마다 커밋 하나. 검증은 `npx tsc --noEmit` + 항목별 스크린샷 육안 확인 + 마지막에 `driver.mjs smoke`.

## 1. 3D 패널 "카메라 각도" 위계 분리 — `components/Room3D.tsx` L1112~1141

현재 `아이소 ON` / `탑뷰 OFF` / `치수 ON` 세 버튼이 같은 모양으로 나란히 있어, 시점 프리셋(둘 중 하나 또는 없음)과
표시 토글(치수)이 같은 종류로 읽힌다.

- 아이소/탑뷰: `ScanOverlay` 의 사진 세그먼트와 같은 `inline-flex gap-1 rounded-2xl bg-tint p-1` + `toss-segment` 세그먼트로
  바꾼다. 활성은 `bg-white text-strong shadow-sm`, 비활성은 `text-weak hover:text-body`. 마우스로 시점을 돌려
  `activeAngle` 이 null 이면 둘 다 비활성. 라벨은 `아이소`/`탑뷰` 만 (ON/OFF 접미 제거 — 세그먼트가 상태를 보여준다).
- 치수: 버튼을 없애고 아래 "카메라" 섹션의 `Toggle` 행으로 옮긴다. 라벨 `치수 표시`, `배율 고정`·`시점 고정` 위에 둔다.
- 안내문 "마우스로 시점을 돌리면 자동으로 OFF 됩니다." → "마우스로 돌리면 프리셋이 풀립니다." 로 짧게.

## 2. 3D 패널 섹션 간격 통일 — `components/Room3D.tsx` 패널 전체 (L1108~ 끝)

섹션(카메라 각도 / 카메라 / 햇빛·방위 / 자석+가구 추가 / 선택)의 구분선·여백 규칙을 하나로 맞춘다:
- 첫 섹션 제외 모든 섹션 래퍼: `border-t border-line pt-4`. 섹션 제목 `<h3 className="mb-2.5 text-sm font-bold text-strong">`.
- 패널 카드의 `space-y-5` 는 유지하되 섹션 안쪽에서 `mb-4`·`mb-2` 가 제각각인 곳을 `space-y-3` 으로 정리한다.
- 현재 가구 단계에서 `자석` 토글이 `mb-4` 로 떠 있고 `가구 추가` 제목이 `FurniturePalette` 안에 있다. 자석 토글을
  "가구" 섹션(제목 `가구 배치`) 안의 첫 행으로 넣고 그 아래 팔레트가 오게 한다 (`components/FurniturePalette.tsx` 의
  내부 제목은 유지해도 되지만 위 규칙과 겹치면 `가구 추가` 소제목을 `text-xs text-weak` 로 낮춘다).

## 3. 햇빛 설명 문단 접기 — `components/Room3D.tsx` 햇빛·방위 섹션의 "서울(37.6°N) 기준. …" 문단

2줄 상태문(`태양 고도 … / 창으로 직사광이 …`)은 그대로 두고, 그 아래 4줄짜리 기준 설명은 `<details>` 로 접는다:
`<summary className="cursor-pointer text-[11px] text-weak hover:text-body">계산 기준</summary>` + 기존 문단(`mt-1.5`).
기본은 접힘.

## 4. 투사 카드 2열 레이아웃 — `app/simulation/page.tsx` L190~ "빔프로젝터 투사" 카드

풀폭 카드에 좁은 버튼들이 왼쪽에만 몰려 오른쪽이 빈다.
- 카드 내부를 `grid gap-5 sm:grid-cols-[1fr_auto] sm:items-center` 로.
- 왼쪽: 제목 + 설명(2줄) + 키 안내(11px). 오른쪽: 비율 세그먼트(항목 1과 같은 `bg-tint p-1` 세그먼트, 3개) 와 그 아래
  `투사 시작` 버튼(`toss-btn-primary w-full`, 세그먼트와 같은 너비 — `min-w-[220px]`).
- 모바일(<640px)에서는 한 열로 쌓인다.

## 5. 코너·엣지 오버레이 선·창 대비 — `components/ScanOverlay.tsx` L45~90

사진 3의 창(노란 `#ffb020`, 3px)이 베이지 블라인드 위에서 거의 안 보인다. 밝은 벽 위 파란 선도 halo 가 없다.
- 벽 경계선과 창 사각형을 **두 겹**으로 그린다: 아래에 `stroke="rgba(0,0,0,0.55)" strokeWidth={6}` 같은 경로, 위에 기존 색
  (`#00c6ff` 3px / 창은 `#ffd400` 3px). 창은 halo 를 `strokeWidth={7}` 로 조금 더 두껍게.
- 코너 점(`scan-dot`, `#1428a0` 3.5px)도 바깥에 반투명 검정 링(`r+2`, `rgba(0,0,0,0.45)`)을 깔아 밝은 벽에서 뜨게 한다.
- 설명문의 "벽 경계(파랑)"·"노란 사각형" 문구는 그대로 맞는다.
- 투사 모드(`projector` prop)에서도 같은 SVG 를 쓰므로 자동 적용된다.

## 6. 투사 중 VIEW 라벨 위치 — `components/ScanOverlay.tsx` L112

`bottom-16 left-4` 라벨이 셸의 가이드 info 두 줄 바로 위에 붙어 보인다(`proj-step-2.png`).
`left-3 top-12` (셸의 좌상단 `ESC 종료` 버튼 아래)로 옮긴다. 색은 `text-white/35` 유지.

## 7. 디바이스프리 섹션 📷 이모지 → 인라인 SVG — `components/landing/DeviceFreeSection.tsx` L122

이모지는 시연 머신 폰트에 따라 □ 로 깨지고(컨테이너 스크린샷에서 확인) 톤도 랜딩과 맞지 않는다.
`<div className="text-5xl sm:text-6xl">📷</div>` 를 흰색 stroke 카메라 아이콘(인라인 `<svg viewBox="0 0 24 24" fill="none"
stroke="currentColor" strokeWidth={1.6}>` — 본체 라운드 사각형 + 렌즈 원 + 상단 돌출부, `h-14 w-14 sm:h-16 sm:w-16 text-white
drop-shadow-[0_2px_20px_rgba(0,0,0,0.5)]`)으로 교체. 아이콘 라이브러리는 추가하지 않는다(의존성 금지).

## 검토 후 변경하지 않기로 한 것

- 만든 사람들 카드: 사진 크기·여백은 현재 비율이 적당하다. 설명 줄 수 차이(2줄/3줄)로 생기는 카드 하단 여백은 카드 높이가
  이미 같아 문제없음.
- 상단 바 숨김 전환: `lib/useHideOnScroll.ts` 의 rAF + 6px 데드존 + 300ms ease-out 은 스크린샷과 코드로 확인했을 때 문제없음.

## 검증

- 항목 1~4: `/simulation` 에서 3D 구조·가구 배치 단계까지 진행 후 패널을 `locator(".toss-card").last()` 등으로 잘라 스크린샷.
  (dev 서버 http://localhost:3000 이 이미 떠 있다. **새로 띄우지 말 것.**) playwright 스크립트는 `.screenshots/` 안에 두고
  `node .screenshots/xxx.mjs` 로 실행. `chromium.launch()` 옵션 없음, `deviceScaleFactor` 1.
- 항목 5: 코너·엣지 추정 단계에서 `사진 3` 을 골라 `img` 요소 스크린샷 — 창 노란선이 블라인드 위에서 읽히는지 확인.
- 항목 6: `.screenshots/projector-steps.mjs` 를 다시 돌려 `proj-step-2.png` 확인.
- 항목 7: 랜딩 y≈3400 에서 뷰포트 스크린샷 — 아이콘이 렌더되는지.
- 마지막: `npx tsc --noEmit`, `npm test`, `node .claude/skills/run-ai-web/driver.mjs smoke` 통과.
