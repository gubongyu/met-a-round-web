# 투사 페이지 내장 코너핀 워핑 (매핑 소프트웨어 제거)

- 날짜: 2026-09-15
- 대상: `/projector/pipeline` · `/simulation?projector=1`
- 목표: **MadMapper 같은 외부 매핑 소프트웨어 없이** 브라우저만으로 실물 L자 가벽(벽 2면 + 바닥, 각 2×2 m) 세 면에 밀착 투사한다.

## 배경

지금 투사 모드는 "고정 직교 아이소 카메라로 세 면이 같은 넓이로 오게 그릴 테니, **면별 워핑·마스킹은 매핑 소프트웨어가 맡는다**"는 분업을 전제한다 (`README` 빔프로젝터 투사 모드 · `lib/projector.ts` 머리말 · `components/ProjectorView.tsx`). 정렬 가이드(테두리 4점 · 중앙 빨간 세로선 · 안전영역 5%)도 그 소프트웨어에서 쿼드를 잡을 기준선으로 존재한다.

`.projector/` 의 현장 사진 5장은 프로젝터 자체 Corner Correction 으로 바깥 사각형만 대략 맞춘 상태다. 그리드 사진에서 왼쪽 벽은 맞지만 오른쪽 벽·바닥 하단이 실물 면에서 벗어난다 — 면별 보정이 없기 때문이다.

이 설계는 그 면별 보정을 **페이지 안으로** 들여온다.

## 핵심 구조

워핑은 `소스 쿼드 → 목적 쿼드` 두 벌로 이뤄진다. 둘의 소유자가 다르다.

| | 무엇 | 누가 정하나 |
|---|---|---|
| 소스 쿼드 | 이 씬에서 실물 세 면 노릇을 하는 3개 면이 **렌더 결과의 어디에 찍혔나** (NDC) | 씬이 매 프레임 자기 카메라로 계산 |
| 목적 쿼드 | 실물 세 면이 **출력 화면의 어디인가** (정규화 박스 좌표) | 사람이 현장에서 맞추고 localStorage 에 남는 보정값 **한 벌** |

목적 쿼드만 실물 세팅(프로젝터 위치 + 가벽)의 속성이므로 두 페이지가 공유한다. 소스 쿼드는 씬마다 다르다.

- 파이프라인: 기준 정육면체 `[-1,1] × [0,2] × [-1,1]` 의 **먼 세 면**
- 시뮬레이션: 방의 **먼 벽 2면 + 바닥** (`surfaces.walls` / `surfaces.floor` 가 이미 갖고 있다)

방이 정육면체가 아니어서 생기는 늘어남은 워핑이 흡수한다 — 매핑 소프트웨어가 손으로 하던 일과 같다. **시뮬레이션 씬의 지오메트리·카메라 맞춤(`isoFitZoom`)은 건드리지 않는다.** 방을 정육면체에 우겨넣는 비균등 스케일은 조명 노멀까지 망가뜨리는데, 보정값을 공유하는 데 필요하지 않다.

```
씬 렌더 ──▶ WebGLRenderTarget ──▶ 워핑 패스(쿼드 3장) ──▶ 화면 캔버스
                                       ▲
         소스 쿼드(씬이 계산) ──────────┤
         목적 쿼드 7점(공유 보정값) ────┘
```

## 보정점은 7개다

아이소 실루엣인 육각형의 바깥 6점 + 중심 1점이 실물 L자의 **보이는 코너 7개**와 일대일로 대응한다. 중심점은 두 벽과 바닥이 만나는 안쪽 모서리다(정육면체에서 가장 먼 꼭짓점과 가장 가까운 꼭짓점이 같은 자리에 투영된다).

```
        cornerTop
   leftTop ╱│╲ rightTop
         ╱  │  ╲
        │   │   │
 leftBottom─┼─rightBottom      ← 중심이 cornerInner
         ╲  │  ╱
          ╲ │ ╱
         floorFront
```

면 3장은 이 7점을 **공유**한다.

| 면 | 4점 |
|---|---|
| 왼쪽 벽 | `cornerTop` · `leftTop` · `leftBottom` · `cornerInner` |
| 오른쪽 벽 | `cornerTop` · `cornerInner` · `rightBottom` · `rightTop` |
| 바닥 | `cornerInner` · `leftBottom` · `floorFront` · `rightBottom` |

점을 공유하므로 면 사이에 틈·겹침이 **원리적으로** 생기지 않는다. 면당 4점을 독립으로 두는 12점 방식보다 맞추기 쉽고, 실물 프로젝터는 핀홀이고 면은 평면이라 면당 4점 호모그래피면 근사가 아니라 **정확**하다.

## 구성 요소

### `lib/projectorWarp.ts` — 순수 계산부

외부 라이브러리 없이 직접 푼다. vitest 대상.

```ts
export type Pt = [number, number];            // 정규화 박스 좌표 (0~1, 좌상단 원점)
export type Mat3 = [number, number, number, number, number, number, number, number, number];

export type WarpPoints = {
  cornerTop: Pt; cornerInner: Pt; floorFront: Pt;
  leftTop: Pt; leftBottom: Pt;
  rightTop: Pt; rightBottom: Pt;
};

export type WarpQuad = [Pt, Pt, Pt, Pt];      // 시계방향

/** 단위정사각형 → 쿼드. 4점 호모그래피의 표준 해법이 여기 한 번만 나온다. */
function squareToQuad(q: WarpQuad): Mat3;

/** dst 위의 점을 src 위의 점으로 보내는 호모그래피. 셰이더가 이걸 받는다. */
export function homography(dst: WarpQuad, src: WarpQuad): Mat3;

/** 7점 → 면 3장. 순서는 [왼쪽 벽, 오른쪽 벽, 바닥] 로 고정. */
export function warpQuads(p: WarpPoints): [WarpQuad, WarpQuad, WarpQuad];

/** 리셋 기준 — 출력 비율에서 안전영역 90% 에 꽉 찬 이상적 정육각형. */
export function defaultWarpPoints(ratio: number): WarpPoints;

/** 점 하나를 픽셀 단위로 민다. 박스 밖으로는 못 나간다. */
export function nudge(p: WarpPoints, key: keyof WarpPoints, dx: number, dy: number): WarpPoints;
```

저장은 `metaround-projector-warp` 키 하나. `{ version: 1, points: WarpPoints }` 형태로, 버전이 다르거나 파싱이 깨지거나 점이 하나라도 빠지거나 좌표가 [0,1] 밖이면 **전체를** 기본값으로 떨어뜨린다 — 반쯤 맞은 보정은 안 맞은 것보다 나쁘다.

직렬화는 순수 함수로 두고 `localStorage` 접근은 훅이 맡는다. vitest 가 `environment: node` 라 `lib/` 안에서는 스토리지를 테스트할 수 없고, 그럴 필요도 없다.

```ts
export function serializeWarp(p: WarpPoints): string;
export function parseWarp(raw: string | null, ratio: number): WarpPoints;
```

### `lib/projectorWarpPass.ts` — 렌더 부품

three.js 만 쓰고 R3F 에는 의존하지 않는다. 두 페이지가 이 파일 하나를 공유한다.

```ts
export type WarpPass = {
  /** 씬을 렌더타깃에 그린 뒤 워핑해서 화면에 낸다. */
  render(scene: THREE.Scene, camera: THREE.Camera, src: WarpQuad[], dst: WarpPoints): void;
  setSize(w: number, h: number): void;
  dispose(): void;
};
export function createWarpPass(renderer: THREE.WebGLRenderer): WarpPass;
```

- 렌더타깃 크기 = 드로잉 버퍼 크기 (`setPixelRatio` 는 이미 `min(dpr, 2)`).
- 워핑 씬은 `OrthographicCamera(-1, 1, 1, -1)` 와 쿼드 3장. 각 쿼드는 목적 4점을 NDC 로 옮긴 자리에 놓이고, 자기 `mat3` 유니폼 하나를 갖는다.
- 프래그먼트 셰이더: varying 으로 받은 NDC 좌표에 호모그래피를 먹여 uv 를 뽑고, `[0,1]` 밖이면 `discard`. **마스킹이 공짜로 따라온다** — 가벽 밖으로 새는 빛이 검정으로 잘린다.
- 배경은 `clearColor(0x000000, 1)`.

소스 쿼드 계산은 씬이 한다 (`THREE.Vector3.project(camera)` 로 면의 네 꼭짓점을 NDC 로).

### `components/ProjectorWarpEditor.tsx` — 보정 UI

`ProjectorShell` 안에 사는 SVG 오버레이. 두 페이지가 셸을 쓰므로 자동으로 얻는다.

| 키 | 동작 |
|---|---|
| `K` | 보정 모드 진입 / 종료 |
| 드래그 | 7점 직접 이동 |
| `1`~`7` | 점 선택 (1 cornerTop · 2 leftTop · 3 leftBottom · 4 cornerInner · 5 rightBottom · 6 rightTop · 7 floorFront) |
| `←` `↑` `↓` `→` | 선택점 1 px 이동 (`Shift` 10 px) |
| `0` / `Shift+0` | 선택점 / 전체 리셋 |
| `C` | 7점 JSON 클립보드 복사 |

그리는 것: 7점 핸들(선택점은 강조) · 면 3장 외곽선 · 선택점 이름과 좌표 HUD.

보정 모드에서는 페이지의 기존 키 핸들러가 **전부 무효화**된다 — `←→`(t 이동)·`0`(처음으로)·`[ ]`(카메라)와 섞이면 안 된다. 상태와 키 처리는 `useProjectorWarp()` 훅 하나가 소유하고, 각 페이지의 키 핸들러는 `warp.editing` 이면 즉시 반환한다.

## 따라오는 변화

### 카메라를 틀어도 매핑이 안 틀어진다

소스 쿼드를 매 프레임 **살아있는 카메라**에서 뽑으므로, `[ ] ↑ ↓` 로 카메라를 틀어도 세 면은 항상 실물 세 면에 정확히 얹힌다. README 가 "한 번 맞춘 매핑이 시점 이동으로 틀어지면 안 된다"며 카메라를 못 박아 둔 제약이 사라진다.

### zoom 키는 뗀다

`+ −` 는 소스 쿼드가 같이 줄어 화면상 아무 일도 일어나지 않고 해상도만 깎는다. 두 페이지에서 키와 리모컨 버튼을 제거한다 (`ProjectorParams.zoom` 자체는 `fitZoomForPoints`/`isoFitZoom` 호출부가 여전히 쓰므로 기본값 1 로 남긴다).

### 정렬 가이드의 뜻이 바뀐다

중앙 빨간 세로선·테두리 4점은 "매핑 소프트웨어에서 잡을 기준선"이었다. 이제 워핑이 안에 있으므로 가이드는 **보정 전 원본 실루엣을 확인하는 용도**로만 남는다. 실제 기준선은 보정 모드의 7점 핸들이다.

## 테스트

`lib/projectorWarp.test.ts`

- `homography` 왕복 — dst 4점이 정확히 src 4점으로 간다 (부동소수 허용오차 1e-9).
- 항등 — dst == src 이면 단위행렬에 비례한다.
- 사다리꼴 — 단위정사각형의 중점이 사다리꼴의 좁아지는 쪽으로 쏠린다(원근 보간이 선형 보간과 다름을 확인).
- `warpQuads` — 인접 면이 공유하는 모서리의 두 점이 좌표까지 동일하다.
- `defaultWarpPoints` — 16:10 에서 정육각형(가로:세로 = √3:2)이고 안전영역 90% 안에 있다. 구속이 바뀌는 ratio = √3/2 아래(세로로 긴 출력)에서는 가로가 구속한다.
- `nudge` — 박스 밖으로 안 나간다.
- `parseWarp`/`serializeWarp` 라운드트립, 깨진 JSON·버전 불일치·점 누락·범위 밖 좌표에서 기본값.
- `warpQuads` 와인딩 — 세 면의 신발끈 부호가 같고 넓이가 같다(정육각형은 합동 마름모 3개).

렌더 패스는 단위 테스트하지 않는다. `.screenshots/pipeline-projector.mjs` 로 눈으로 확인한다.

## 문서

- README "현장 순서" 4번(매핑 소프트웨어)을 `K` 보정 절차로 교체.
- "워핑·마스킹은 매핑 소프트웨어가 맡는다" 문구가 있는 곳 정리: `README` 2곳 · `lib/projector.ts` 머리말 · `components/ProjectorView.tsx` 머리말 · `components/ProjectorScene.tsx` 머리말 · `app/projector/pipeline/page.tsx` 의 카드 설명("면별 보정은 MadMapper 가 맡습니다").
- 단축키 표에 `K` 추가, `+ −` 제거.

## 범위 밖

- 여러 대 프로젝터 · 엣지 블렌딩.
- 면 안쪽의 곡률 보정(그리드 워핑). 가벽이 평면이라 필요 없다.
- STEP 라벨·가이드·시계 등 DOM 오버레이의 워핑. 캔버스만 워핑하고 오버레이는 화면 좌표에 둔다 — 가이드·시계는 원래 보정용이라 안 휘는 게 맞고, STEP 라벨은 왼쪽 벽 위에 대략 올라간다.
