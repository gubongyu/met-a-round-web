/**
 * lib/projector.ts — 빔프로젝터 투사 모드의 순수 계산부
 *
 * 실물 L자 가벽(벽 2면 + 바닥)의 모서리에 프로젝터 1대로 쏘는 시연을 위한 값들.
 *
 * 출력 비율 프리셋은 없다 — 투사 화면은 창을 꽉 채우고, 출력 사각형이 무슨 모양이든
 * 보정점 7개(`lib/projectorWarp.ts`)가 실물 모서리에 맞춰 준다.
 * 면별 워핑·마스킹은 `lib/projectorWarp.ts` 와 `lib/projectorWarpPass.ts` 가 맡고,
 * 여기서는 "무엇을 어떤 비율로
 * 어느 방향에서 렌더할지"만 정한다.
 */

export type ProjectorParams = {
  yawDeg: number; // 기준 방향에서 좌우로 튼 각도
  elevDeg: number; // 내려다보는 각도(0=수평, 90=바로 위)
  distance: number; // 방 중심에서 카메라까지 (m)
  zoom: number; // 자동 맞춤 배율(isoFitZoom)에 곱하는 배수. 1 = 자동 그대로
  guides: boolean;
};

/** 진짜 아이소메트릭 고도 — atan(1/√2). 세 직교면이 화면에서 같은 넓이를 갖는 각도. */
export const ISO_ELEV_DEG = 35.264;

export const DEFAULT_PROJECTOR: Omit<ProjectorParams, "distance"> = {
  yawDeg: 0,
  elevDeg: ISO_ELEV_DEG,
  zoom: 1,
  guides: true,
};

const DEG = Math.PI / 180;

/**
 * 카메라를 둘 기준 방향(yaw, 도) — 창이 난 벽과 그 옆 벽이 만나는 모서리를 정면으로 본다.
 * 두 벽이 화면에서 좌우로 갈라지므로 모서리 꺾임선이 화면 중앙에 선다.
 *
 * (nx, nz) 는 창이 난 벽의 바깥 법선(표시 좌표 수평 성분). 창이 없으면 +z 벽 기준.
 * yaw 는 +z 축에서 시계방향(three.js 의 atan2(x, z))으로 잰 각도다.
 */
export function cornerBaseYaw(nx = 0, nz = 1): number {
  // 법선 반대쪽(-n)에서, 벽을 따라가는 방향(tangent)으로 45° 틀어 모서리를 정면에 둔다.
  const tx = -nz;
  const tz = nx;
  const dx = -nx + tx;
  const dz = -nz + tz;
  return Math.atan2(dx, dz) / DEG;
}

/** 구면좌표 → 카메라 위치 (표시 좌표 y-up, 방 중심이 원점). */
export function projectorCameraPosition(
  baseYawDeg: number,
  params: Pick<ProjectorParams, "yawDeg" | "elevDeg" | "distance">,
): [number, number, number] {
  const yaw = (baseYawDeg + params.yawDeg) * DEG;
  const elev = params.elevDeg * DEG;
  const h = Math.cos(elev) * params.distance;
  return [Math.sin(yaw) * h, Math.sin(elev) * params.distance, Math.cos(yaw) * h];
}

/** 투사 중 단계 이동 키 처리 — 시뮬레이션 단계 수(0~3). */
export const PROJECTOR_STEP_MAX = 3;

/**
 * PageUp/PageDown 이 눌렸을 때 가야 할 단계. 움직일 곳이 없으면 null.
 * 추정 연출(busy) 중에는 단계를 건드리지 않는다 — 연출이 끝나야 다음이 의미가 있다.
 */
export function stepAfterKey(step: number, key: string, busy: boolean): number | null {
  if (busy) return null;
  if (key === "PageDown") return step < PROJECTOR_STEP_MAX ? step + 1 : null;
  if (key === "PageUp") return step > 0 ? step - 1 : null;
  return null;
}

// ── 직교(아이소) 투사용 계산 ────────────────────────────────────────────────

/** 안전 영역 — 이 비율만큼만 채운다 (바깥 10%는 매핑 마스킹 여유). */
const SAFE = 0.9;

/**
 * 직교 카메라의 `zoom` — 반지름 `radius` 인 방이 출력 박스의 안전 영역 안에 들어오는 배율.
 *
 * drei 의 OrthographicCamera 는 프러스텀을 픽셀 크기로 잡으므로, 화면에 보이는 월드 높이는
 * `viewportHeightPx / zoom` 이다. 가로/세로 중 좁은 쪽이 구속 조건이 된다.
 */
export function isoFitZoom(radius: number, ratio: number, viewportHeightPx: number): number {
  const h = viewportHeightPx;
  const w = h * ratio;
  return (Math.min(w, h) * SAFE) / (2 * Math.max(radius, 1e-6));
}

/**
 * 벽이 카메라 쪽을 보고 있는가 — 즉 카메라와 방 내부 사이를 가리는 "가까운 벽"인가.
 * `outwardNormal` 은 방 바깥을 향하는 벽 법선, 좌표는 모두 같은 공간(표시 좌표)이어야 한다.
 */
export function isFacingCamera(
  outwardNormal: [number, number, number],
  wallCenter: [number, number, number],
  cameraPos: [number, number, number],
): boolean {
  const dx = cameraPos[0] - wallCenter[0];
  const dy = cameraPos[1] - wallCenter[1];
  const dz = cameraPos[2] - wallCenter[2];
  return outwardNormal[0] * dx + outwardNormal[1] * dy + outwardNormal[2] * dz > 0;
}

/** 촬영 사진을 공간에 세울 포즈 — 위치(표시 좌표)와 y 회전(rad). */
export type ViewPose = { position: [number, number, number]; yaw: number };

type PoseView = {
  camera: [number, number, number]; // 방 좌표(z-up, m)
  points: readonly (unknown | null)[]; // 코너 순서는 corners 와 같다
};

/**
 * 한 뷰의 사진 평면 포즈.
 *
 * 시선은 "그 사진에 실제로 찍힌 코너들"의 평균점을 향한다 — 어느 벽을 찍었는지가 곧
 * 카메라가 어디를 봤는지다. 수평 성분만 써서 평면이 바닥에 수직으로 서게 하고, 평면은
 * 촬영 위치에서 시선 방향으로 `distance` 만큼 앞에 둔다.
 *
 * 좌표 변환은 방 좌표(z-up) → 표시 좌표(y-up): `(x, y, z) → (x, z, y)`.
 */
export function viewPlanePose(
  view: PoseView,
  corners: readonly { x: number; y: number; z: number }[],
  distance = 0.9,
): ViewPose {
  const cam: [number, number, number] = [view.camera[0], view.camera[2], view.camera[1]];
  let sx = 0;
  let sz = 0;
  let n = 0;
  view.points.forEach((p, i) => {
    const c = corners[i];
    if (!p || !c) return;
    sx += c.x;
    sz += c.y; // 방 좌표 y → 표시 좌표 z
    n += 1;
  });
  // 보이는 코너가 없으면 방 중심(원점)을 본다.
  let dx = n > 0 ? sx / n - cam[0] : -cam[0];
  let dz = n > 0 ? sz / n - cam[2] : -cam[2];
  const len = Math.hypot(dx, dz);
  if (len < 1e-9) {
    dx = 0;
    dz = -1;
  } else {
    dx /= len;
    dz /= len;
  }
  return {
    position: [cam[0] + dx * distance, cam[1], cam[2] + dz * distance],
    yaw: Math.atan2(dx, dz),
  };
}

// ── 방 박스 벽면 ───────────────────────────────────────────────────────────

type WallVertex = { x: number; y: number; z: number };

/** 방 코너 개수 — 직사각형 박스라 4개다. */
const WALL_COUNT = 4;

/**
 * 한 뷰가 통째로 담고 있는 벽 번호 (0~3). 없으면 null.
 *
 * 벽 k 는 코너 k 와 (k+1)%4 사이에 있고, `ROOM_VERTICES` / `ScanView.points` 는
 * 코너마다 바닥·천장을 번갈아 담으므로 그 네 꼭짓점은 `2k, 2k+1, 2j, 2j+1` (j=(k+1)%4) 이다.
 * 네 점이 모두 사진에 찍혀 있어야 그 벽 전체가 담긴 것이다.
 */
export function viewWallIndex(view: { points: readonly (unknown | null)[] }): number | null {
  for (let k = 0; k < WALL_COUNT; k++) {
    const j = (k + 1) % WALL_COUNT;
    if (view.points[2 * k] && view.points[2 * k + 1] && view.points[2 * j] && view.points[2 * j + 1]) {
      return k;
    }
  }
  return null;
}

/** 벽면 하나의 배치 — 좌표는 모두 표시 좌표(y-up). */
export type WallPlane = {
  center: [number, number, number];
  width: number; // 코너 사이 가로 (m)
  height: number; // 바닥→천장 세로 (m)
  normal: [number, number, number]; // 방 **안쪽**(방 중심 방향) 법선
  yaw: number; // +z 를 normal 로 돌리는 y 회전 (rad)
};

/**
 * 벽 k 의 중심·크기·안쪽 법선.
 *
 * 사진을 이 평면에 `FrontSide` 로 붙이면 앞면이 방 안쪽을 보므로, 박스 밖에서 보는
 * 아이소 카메라에는 먼 벽 두 면만 남고 가까운 두 벽은 백페이스 컬링으로 사라진다.
 * 좌표 변환은 방 좌표(z-up) → 표시 좌표(y-up): `(x, y, z) → (x, z, y)`.
 */
export function wallPlane(k: number, vertices: readonly WallVertex[]): WallPlane | null {
  const j = (k + 1) % WALL_COUNT;
  const b0 = vertices[2 * k];
  const t0 = vertices[2 * k + 1];
  const b1 = vertices[2 * j];
  if (!b0 || !t0 || !b1) return null;

  const width = Math.hypot(b1.x - b0.x, b1.y - b0.y);
  const height = Math.abs(t0.z - b0.z);
  if (width < 1e-9) return null;

  // 방 중심(바닥 코너 평균)의 수평 위치 — 어느 쪽이 "안쪽"인지 가른다.
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let i = 0; i < WALL_COUNT; i++) {
    const v = vertices[2 * i];
    if (!v) continue;
    sx += v.x;
    sy += v.y;
    n += 1;
  }
  const roomX = n > 0 ? sx / n : 0;
  const roomY = n > 0 ? sy / n : 0;

  const cx = (b0.x + b1.x) / 2;
  const cy = (b0.y + b1.y) / 2;
  // 벽을 따라가는 단위벡터를 90° 돌린 두 후보 중 방 중심 쪽을 고른다.
  const dx = (b1.x - b0.x) / width;
  const dy = (b1.y - b0.y) / width;
  let nx = -dy;
  let ny = dx;
  if (nx * (roomX - cx) + ny * (roomY - cy) < 0) {
    nx = -nx;
    ny = -ny;
  }

  return {
    center: [cx, (b0.z + t0.z) / 2, cy],
    width,
    height,
    normal: [nx, 0, ny],
    yaw: Math.atan2(nx, ny),
  };
}

// ── 아이소 뷰에 정육면체(또는 임의의 점 뭉치)를 꽉 채우기 ──────────────────

/**
 * 점 뭉치가 출력 박스의 안전 영역(`margin`)에 꽉 차는 직교 `zoom`.
 *
 * `isoFitZoom` 은 구(반지름)로 어림잡는다 — 아이소 정육각형처럼 가로세로가 다른 실루엣을
 * 넣으면 위아래가 남는다. 여기서는 카메라 기준 평면(right·up)으로 점들을 직접 투영해
 * **가로·세로 각각** 의 실제 폭을 재고, 둘 중 더 빡빡한 쪽을 따른다.
 *
 * 카메라는 점 뭉치의 중심을 본다고 본다 — 그래서 위치가 아니라 **폭**(max−min)만 쓴다.
 * 프러스텀은 `isoFitZoom` 과 같은 규약(픽셀 크기)이라 보이는 월드 폭은 `px / zoom` 이다.
 */
export function fitZoomForPoints(
  points: readonly (readonly [number, number, number])[],
  view: { yawDeg: number; elevDeg: number },
  ratio: number,
  viewportHeightPx: number,
  margin = SAFE,
): number {
  if (points.length === 0) return 1;
  const yaw = view.yawDeg * DEG;
  const elev = view.elevDeg * DEG;
  // 중심 → 카메라 방향(단위). projectorCameraPosition 과 같은 규약.
  const d: [number, number, number] = [
    Math.sin(yaw) * Math.cos(elev),
    Math.sin(elev),
    Math.cos(yaw) * Math.cos(elev),
  ];
  // 화면 가로축 = up × d, 세로축 = d × right. 바로 위에서 내려다보면 가로축이 사라진다.
  let r: [number, number, number] = [d[2], 0, -d[0]];
  const rl = Math.hypot(r[0], r[1], r[2]);
  r = rl < 1e-9 ? [1, 0, 0] : [r[0] / rl, r[1] / rl, r[2] / rl];
  const u: [number, number, number] = [
    d[1] * r[2] - d[2] * r[1],
    d[2] * r[0] - d[0] * r[2],
    d[0] * r[1] - d[1] * r[0],
  ];

  let rMin = Infinity;
  let rMax = -Infinity;
  let uMin = Infinity;
  let uMax = -Infinity;
  for (const p of points) {
    const a = p[0] * r[0] + p[1] * r[1] + p[2] * r[2];
    const b = p[0] * u[0] + p[1] * u[1] + p[2] * u[2];
    if (a < rMin) rMin = a;
    if (a > rMax) rMax = a;
    if (b < uMin) uMin = b;
    if (b > uMax) uMax = b;
  }
  const w = viewportHeightPx * ratio;
  const h = viewportHeightPx;
  const ew = Math.max(rMax - rMin, 1e-6);
  const eh = Math.max(uMax - uMin, 1e-6);
  return Math.min((w * margin) / ew, (h * margin) / eh);
}

/**
 * 정렬용 정육면체 와이어의 선분 좌표 — 카메라에 **가장 가까운 꼭짓점에 붙은 3모서리는 뺀다**.
 *
 * 그 셋은 육각형 안쪽을 가로질러 콘텐츠 위에 겹치기만 한다(실물에서는 벽·바닥 한가운데에
 * 흰 줄로 떨어진다). 남는 9개는 실루엣 육각형 6개와 **먼 꼭짓점의 3개**인데, 후자가 곧
 * 실물 L자의 세 모서리라 보정할 때 여기에 맞춘다.
 *
 * 축정렬 상자에서 두 꼭짓점은 좌표 하나만 다를 때 모서리로 이어진다.
 */
export function cubeWirePositions(
  corners: readonly (readonly [number, number, number])[],
  cameraPos: readonly [number, number, number],
): Float32Array {
  let near = 0;
  let best = Infinity;
  corners.forEach((c, i) => {
    const d =
      (c[0] - cameraPos[0]) ** 2 + (c[1] - cameraPos[1]) ** 2 + (c[2] - cameraPos[2]) ** 2;
    if (d < best) {
      best = d;
      near = i;
    }
  });
  const out: number[] = [];
  for (let i = 0; i < corners.length; i++) {
    for (let j = i + 1; j < corners.length; j++) {
      if (i === near || j === near) continue;
      let differ = 0;
      for (let k = 0; k < 3; k++) if (Math.abs(corners[i][k] - corners[j][k]) > 1e-9) differ++;
      if (differ !== 1) continue;
      out.push(...corners[i], ...corners[j]);
    }
  }
  return new Float32Array(out);
}

/** 한 변 `size`, 바닥 y=0, 수평 중심이 원점인 정육면체의 여덟 꼭짓점. */
export function cubeCorners(size = 2): Array<[number, number, number]> {
  const a = size / 2;
  const out: Array<[number, number, number]> = [];
  for (const x of [-a, a]) for (const y of [0, size]) for (const z of [-a, a]) out.push([x, y, z]);
  return out;
}
