import { describe, expect, it } from "vitest";
import {
  cornerBaseYaw,
  DEFAULT_PROJECTOR,
  isFacingCamera,
  cubeCorners,
  cubeWirePositions,
  fitZoomForPoints,
  isoFitZoom,
  ISO_ELEV_DEG,
  projectorCameraPosition,
  stepAfterKey,
  viewPlanePose,
  viewWallIndex,
  wallPlane,
} from "@/lib/projector";
import { ROOM_DIMS, ROOM_VERTICES, SCAN_VIEWS } from "@/lib/roomScan";

describe("cornerBaseYaw — 모서리를 정면으로 보는 방향", () => {
  // 표시 좌표: yaw 는 +z 에서 시계방향. 창 법선 +x 면 카메라는 (-x, +z) 쪽에 서야
  // (+x, -z) 모서리가 화면 중앙에 온다 → yaw = atan2(-1, 1) = -45°
  it("창이 +x 벽이면 -45° 방향에서 본다", () => {
    expect(cornerBaseYaw(1, 0)).toBeCloseTo(-45, 6);
  });

  it("창이 +z 벽이면 -135° (반대편 모서리를 본다)", () => {
    expect(cornerBaseYaw(0, 1)).toBeCloseTo(-135, 6);
    expect(cornerBaseYaw()).toBeCloseTo(-135, 6);
  });

  it("창 법선이 돈 만큼 시점도 같이 돈다", () => {
    const wrap = (d: number) => ((d + 540) % 360) - 180;
    // 법선 +x(yaw 90°) → (0,-1)(yaw 180°): 법선이 +90° 돌았다
    expect(wrap(cornerBaseYaw(0, -1) - cornerBaseYaw(1, 0))).toBeCloseTo(90, 6);
    // 법선 +x → -x: 180° 뒤집으면 시점도 180° 반대편으로
    expect(Math.abs(wrap(cornerBaseYaw(-1, 0) - cornerBaseYaw(1, 0)))).toBeCloseTo(180, 6);
  });
});

describe("projectorCameraPosition", () => {
  const params = { yawDeg: 0, elevDeg: 30, distance: 6 };

  it("거리는 항상 지정한 값이다", () => {
    const p = projectorCameraPosition(-45, params);
    expect(Math.hypot(...p)).toBeCloseTo(6, 6);
  });

  it("고도 30°면 높이는 거리의 sin(30°)", () => {
    const [, y] = projectorCameraPosition(-45, params);
    expect(y).toBeCloseTo(6 * 0.5, 6);
  });

  it("고도 90°면 바로 위에서 내려다본다", () => {
    const [x, y, z] = projectorCameraPosition(0, { ...params, elevDeg: 90 });
    expect(y).toBeCloseTo(6, 6);
    expect(Math.hypot(x, z)).toBeLessThan(1e-9);
  });

  it("yaw 보정은 기준 방향에 더해진다", () => {
    const a = projectorCameraPosition(-45, params);
    const b = projectorCameraPosition(0, { ...params, yawDeg: -45 });
    a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6));
  });
});

describe("stepAfterKey — 투사 중 PgUp/PgDn 단계 이동", () => {
  it("PageDown 은 다음 단계, 마지막(3)에서는 멈춘다", () => {
    expect(stepAfterKey(0, "PageDown", false)).toBe(1);
    expect(stepAfterKey(2, "PageDown", false)).toBe(3);
    expect(stepAfterKey(3, "PageDown", false)).toBeNull();
  });

  it("PageUp 은 이전 단계, 처음(0)에서는 멈춘다", () => {
    expect(stepAfterKey(3, "PageUp", false)).toBe(2);
    expect(stepAfterKey(0, "PageUp", false)).toBeNull();
  });

  it("추정 연출 중이거나 다른 키면 움직이지 않는다", () => {
    expect(stepAfterKey(0, "PageDown", true)).toBeNull();
    expect(stepAfterKey(1, "PageUp", true)).toBeNull();
    expect(stepAfterKey(1, "ArrowRight", false)).toBeNull();
  });
});

describe("아이소 기본값", () => {
  it("기본 고도는 진짜 아이소 각(atan(1/√2))이다", () => {
    expect(DEFAULT_PROJECTOR.elevDeg).toBe(ISO_ELEV_DEG);
    expect(Math.atan(1 / Math.SQRT2) * (180 / Math.PI)).toBeCloseTo(ISO_ELEV_DEG, 3);
  });

  it("zoom 기본은 자동 맞춤 그대로(1배)", () => {
    expect(DEFAULT_PROJECTOR.zoom).toBe(1);
  });
});

describe("isoFitZoom — 방이 안전 영역에 들어오는 직교 배율", () => {
  it("좁은 쪽(가로가 넓으면 세로)의 90%를 지름이 채운다", () => {
    const z = isoFitZoom(3, 1.6, 1000);
    expect((2 * 3 * z) / 1000).toBeCloseTo(0.9, 6);
  });

  it("세로가 더 넓은 비율이면 가로가 구속 조건이 된다", () => {
    const z = isoFitZoom(3, 0.5, 1000); // 보이는 폭 = 500px
    expect((2 * 3 * z) / 500).toBeCloseTo(0.9, 6);
  });

  it("방이 두 배 크면 배율은 절반", () => {
    expect(isoFitZoom(6, 1.6, 1000)).toBeCloseTo(isoFitZoom(3, 1.6, 1000) / 2, 9);
  });

  it("반지름 0 이어도 무한대가 되지 않는다", () => {
    expect(Number.isFinite(isoFitZoom(0, 1.6, 1000))).toBe(true);
  });
});

describe("isFacingCamera — 카메라를 가리는 가까운 벽 판정", () => {
  const center: [number, number, number] = [0, 1.3, 2];
  const outward: [number, number, number] = [0, 0, 1]; // +z 벽

  it("벽 바깥쪽에 카메라가 있으면 그 벽이 내부를 가린다", () => {
    expect(isFacingCamera(outward, center, [0, 4, 8])).toBe(true);
  });

  it("반대편에서 보면 먼 벽이라 가리지 않는다", () => {
    expect(isFacingCamera(outward, center, [0, 4, -8])).toBe(false);
  });

  it("벽 평면 위(내적 0)는 가리는 것으로 보지 않는다", () => {
    expect(isFacingCamera(outward, center, [5, 4, 2])).toBe(false);
  });
});

describe("viewPlanePose — 사진 평면을 촬영 포즈로 세운다", () => {
  it("뷰 0 은 보이는 코너(-y 벽)를 향해 -z 쪽을 본다", () => {
    const pose = viewPlanePose(SCAN_VIEWS[0], ROOM_VERTICES);
    const dz = Math.cos(pose.yaw);
    expect(dz).toBeLessThan(0); // 표시 좌표 -z
    expect(Math.abs(Math.sin(pose.yaw))).toBeLessThan(0.2); // 거의 정면
  });

  it("평면 높이는 촬영 높이를 그대로 쓴다 (수직으로 선다)", () => {
    for (const v of SCAN_VIEWS) {
      const pose = viewPlanePose(v, ROOM_VERTICES);
      expect(pose.position[1]).toBeCloseTo(v.camera[2], 9); // 방 z → 표시 y
    }
  });

  it("평면은 촬영 위치에서 시선 방향으로 정확히 distance 앞에 선다", () => {
    const v = SCAN_VIEWS[2];
    const pose = viewPlanePose(v, ROOM_VERTICES, 1.5);
    const dx = pose.position[0] - v.camera[0];
    const dz = pose.position[2] - v.camera[1];
    expect(Math.hypot(dx, dz)).toBeCloseTo(1.5, 9);
    // 이동 방향과 yaw 가 같은 방향을 가리킨다
    expect(Math.atan2(dx, dz)).toBeCloseTo(pose.yaw, 9);
  });

  it("네 뷰가 서로 다른 방향을 본다 (사진이 겹쳐 서지 않는다)", () => {
    const yaws = SCAN_VIEWS.map((v) => viewPlanePose(v, ROOM_VERTICES).yaw);
    for (let i = 0; i < yaws.length; i++) {
      for (let j = i + 1; j < yaws.length; j++) {
        const d = Math.abs(((yaws[i] - yaws[j] + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
        expect(d).toBeGreaterThan(0.5);
      }
    }
  });

  it("보이는 코너가 하나도 없으면 방 중심을 본다", () => {
    const pose = viewPlanePose({ camera: [2, 0, 1], points: [null, null] }, ROOM_VERTICES);
    expect(Math.atan2(-2, -0)).toBeCloseTo(pose.yaw, 9);
  });
});

describe("viewWallIndex — 뷰가 통째로 담은 벽", () => {
  it("네 뷰가 서로 다른 벽 0~3 에 하나씩 매핑된다", () => {
    const walls = SCAN_VIEWS.map((v) => viewWallIndex(v));
    expect(walls.every((w) => w !== null)).toBe(true);
    expect([...walls].sort()).toEqual([0, 1, 2, 3]);
  });

  it("벽을 다 담지 못한 뷰는 null", () => {
    expect(viewWallIndex({ points: [1, 1, null, null, null, null, null, null] })).toBe(null);
    expect(viewWallIndex({ points: [] })).toBe(null);
  });
});

describe("wallPlane — 벽면 배치", () => {
  it("벽 0 의 안쪽 법선은 +z (표시 좌표)", () => {
    const p = wallPlane(0, ROOM_VERTICES)!;
    expect(p.normal[0]).toBeCloseTo(0, 6);
    expect(p.normal[2]).toBeCloseTo(1, 6);
    expect(p.yaw).toBeCloseTo(0, 6);
  });

  it("마주 보는 벽 0·2 의 법선은 정반대", () => {
    const a = wallPlane(0, ROOM_VERTICES)!;
    const b = wallPlane(2, ROOM_VERTICES)!;
    expect(a.normal[0] * b.normal[0] + a.normal[2] * b.normal[2]).toBeCloseTo(-1, 6);
  });

  it("모든 법선이 방 중심을 향한다", () => {
    for (let k = 0; k < 4; k++) {
      const p = wallPlane(k, ROOM_VERTICES)!;
      // 중심(원점)으로 가는 방향과 같은 쪽이어야 한다.
      expect(p.normal[0] * -p.center[0] + p.normal[2] * -p.center[2]).toBeGreaterThan(0);
    }
  });

  it("가로는 실측 폭·깊이, 세로는 층고", () => {
    const w0 = wallPlane(0, ROOM_VERTICES)!;
    const w1 = wallPlane(1, ROOM_VERTICES)!;
    expect(w0.width).toBeCloseTo(ROOM_DIMS.width, 2);
    expect(w1.width).toBeCloseTo(ROOM_DIMS.depth, 2);
    expect(w0.height).toBeCloseTo(ROOM_DIMS.height, 2);
    expect(w0.center[1]).toBeCloseTo(ROOM_DIMS.height / 2, 2);
  });

  it("코너가 모자라면 null", () => {
    expect(wallPlane(0, [])).toBe(null);
  });
});

describe("cubeCorners", () => {
  it("바닥 y=0, 한 변 2 m 인 정육면체의 여덟 꼭짓점", () => {
    const c = cubeCorners(2);
    expect(c).toHaveLength(8);
    expect(Math.min(...c.map((p) => p[1]))).toBe(0);
    expect(Math.max(...c.map((p) => p[1]))).toBe(2);
    expect(Math.min(...c.map((p) => p[0]))).toBe(-1);
    expect(Math.max(...c.map((p) => p[2]))).toBe(1);
  });
});

describe("fitZoomForPoints — 아이소 정육각형 꽉 채우기", () => {
  const CUBE = cubeCorners(2);
  const iso = { yawDeg: 45, elevDeg: ISO_ELEV_DEG };
  const H = 1200;

  // 화면에 보이는 월드 폭 = 픽셀 / zoom (isoFitZoom 과 같은 규약)
  const worldSpan = (zoom: number, px: number) => px / zoom;

  it("정육면체의 실루엣은 가로:세로 = √3 : 2 인 정육각형", () => {
    // 세로가 구속 조건이 되도록 아주 납작한 비율에서 재면 세로가 정확히 안전영역이다.
    const zoom = fitZoomForPoints(CUBE, iso, 16 / 10, H, 1);
    // 아이소 투영 폭(월드): 가로 2√2 · 세로 8/√6 → 비 √3:2
    const hexW = 2 * Math.SQRT2;
    const hexH = 8 / Math.sqrt(6);
    expect(hexW / hexH).toBeCloseTo(Math.sqrt(3) / 2, 6);
    // 16:10 에서는 세로가 먼저 찬다 → 보이는 월드 높이가 정확히 정육각형 높이
    expect(worldSpan(zoom, H)).toBeCloseTo(hexH, 4); // ISO_ELEV_DEG 는 소수 셋째 자리까지만
  });

  it("margin 만큼만 채운다", () => {
    const full = fitZoomForPoints(CUBE, iso, 16 / 10, H, 1);
    const safe = fitZoomForPoints(CUBE, iso, 16 / 10, H, 0.9);
    expect(safe).toBeCloseTo(full * 0.9, 6);
    expect(worldSpan(safe, H)).toBeCloseTo((8 / Math.sqrt(6)) / 0.9, 4);
  });

  it("가로가 좁으면 가로가 구속 조건이 된다", () => {
    // 세로로 긴 비율(0.5) 에서는 가로 폭이 먼저 찬다
    const zoom = fitZoomForPoints(CUBE, iso, 0.5, H, 1);
    expect(worldSpan(zoom, H * 0.5)).toBeCloseTo(2 * Math.SQRT2, 4);
  });

  it("yaw 를 45° 돌려도(모서리 대신 면을 보면) 실루엣이 달라진다", () => {
    const corner = fitZoomForPoints(CUBE, iso, 16 / 10, H, 1);
    const face = fitZoomForPoints(CUBE, { yawDeg: 0, elevDeg: ISO_ELEV_DEG }, 16 / 10, H, 1);
    expect(face).not.toBeCloseTo(corner, 3);
  });

  it("점이 없으면 1, 바로 위에서 내려다봐도 유한한 값", () => {
    expect(fitZoomForPoints([], iso, 1.6, H)).toBe(1);
    const top = fitZoomForPoints(CUBE, { yawDeg: 0, elevDeg: 90 }, 1.6, H, 1);
    expect(Number.isFinite(top)).toBe(true);
    expect(worldSpan(top, H)).toBeCloseTo(2, 6); // 위에서 보면 한 변 2 m 정사각형
  });

  it("점을 통째로 옮겨도 값이 같다 (중심을 본다는 전제)", () => {
    const moved = CUBE.map((p) => [p[0] + 7, p[1] - 3, p[2] + 2] as [number, number, number]);
    expect(fitZoomForPoints(moved, iso, 1.6, H)).toBeCloseTo(fitZoomForPoints(CUBE, iso, 1.6, H), 9);
  });
});

describe("cubeWirePositions — 시점 쪽 3모서리를 뺀 와이어", () => {
  const corners = cubeCorners(2); // [-1,1] × [0,2] × [-1,1]
  // 파이프라인 투사의 카메라 방향 — (+x, +y, +z) 쪽에 선다.
  const cam: [number, number, number] = [10, 10, 10];

  it("12모서리에서 3개를 뺀 9개가 나온다", () => {
    expect(cubeWirePositions(corners, cam).length).toBe(9 * 2 * 3);
  });

  it("가장 가까운 꼭짓점 (1, 2, 1) 은 어느 선분에도 안 쓰인다", () => {
    const p = cubeWirePositions(corners, cam);
    for (let i = 0; i < p.length; i += 3) {
      const hit = p[i] === 1 && p[i + 1] === 2 && p[i + 2] === 1;
      expect(hit).toBe(false);
    }
  });

  it("먼 꼭짓점 (-1, 0, -1) 은 3번 쓰인다 — 실물 L자의 세 모서리다", () => {
    const p = cubeWirePositions(corners, cam);
    let n = 0;
    for (let i = 0; i < p.length; i += 3)
      if (p[i] === -1 && p[i + 1] === 0 && p[i + 2] === -1) n++;
    expect(n).toBe(3);
  });

  it("카메라가 반대편에 서면 빠지는 꼭짓점도 반대가 된다", () => {
    const p = cubeWirePositions(corners, [-10, 10, -10]);
    for (let i = 0; i < p.length; i += 3) {
      const hit = p[i] === -1 && p[i + 1] === 2 && p[i + 2] === -1;
      expect(hit).toBe(false);
    }
  });
});
