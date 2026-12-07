import { describe, expect, it } from "vitest";
import {
  applyMat3,
  defaultWarpPoints,
  homography,
  nudge,
  parseWarp,
  serializeWarp,
  WARP_KEYS,
  warpQuads,
  type WarpPoints,
  type WarpQuad,
} from "@/lib/projectorWarp";

/** 두 점이 같은지 — 부동소수 오차를 허용한다. */
function expectPt(got: [number, number], want: [number, number]) {
  expect(got[0]).toBeCloseTo(want[0], 9);
  expect(got[1]).toBeCloseTo(want[1], 9);
}

const UNIT: WarpQuad = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

describe("homography — dst 쿼드를 src 쿼드로 보내는 사영변환", () => {
  it("네 꼭짓점이 정확히 대응점으로 간다", () => {
    const dst: WarpQuad = [
      [0.1, 0.2],
      [0.9, 0.1],
      [0.8, 0.95],
      [0.15, 0.9],
    ];
    const src: WarpQuad = [
      [0.2, 0.25],
      [0.7, 0.2],
      [0.75, 0.8],
      [0.3, 0.85],
    ];
    const H = homography(dst, src);
    for (let i = 0; i < 4; i++) expectPt(applyMat3(H, dst[i]), src[i]);
  });

  it("평행사변형(아핀) 분기 — 네 꼭짓점이 정확히 대응점으로 간다", () => {
    // 기본 보정값의 벽 면이 평행사변형이라 이 분기가 실사용 경로다. 축에 나란하지
    // 않고 기울어진(전단+확대+평행이동) 평행사변형으로 계수가 뒤바뀌는 실수를 잡는다.
    const para: WarpQuad = [
      [0.25, 0.5],
      [1.75, 0.25],
      [1.25, 1.5],
      [-0.25, 1.75],
    ];
    const H = homography(para, UNIT);
    for (let i = 0; i < 4; i++) expectPt(applyMat3(H, para[i]), UNIT[i]);
  });

  it("dst 와 src 가 같으면 항등이다", () => {
    const H = homography(UNIT, UNIT);
    expectPt(applyMat3(H, [0.37, 0.62]), [0.37, 0.62]);
  });

  it("사다리꼴은 원근 보간이다 — 중점이 선형 보간과 다른 자리로 간다", () => {
    // 아래로 갈수록 좁아지는 사다리꼴 위에 정사각형(단위 좌표)을 투사하면, 정사각형의
    // 세로 중점은 사다리꼴에서 0.5 보다 아래(값이 큰 쪽) — 좁아지는 쪽으로 쏠린다.
    const trap: WarpQuad = [
      [0, 0],
      [1, 0],
      [0.75, 1],
      [0.25, 1],
    ];
    const H = homography(UNIT, trap);
    const mid = applyMat3(H, [0.5, 0.5]);
    expect(mid[0]).toBeCloseTo(0.5, 9);
    expect(mid[1]).toBeGreaterThan(0.55);
  });
});

describe("warpQuads — 7점에서 면 3장", () => {
  const p = defaultWarpPoints(16 / 10);

  it("면 3장이 나온다", () => {
    expect(warpQuads(p)).toHaveLength(3);
  });

  it("왼쪽 벽과 바닥이 공유하는 모서리는 좌표까지 같다", () => {
    const [left, , floor] = warpQuads(p);
    // 왼쪽 벽 = [cornerTop, leftTop, leftBottom, cornerInner]
    // 바닥    = [cornerInner, leftBottom, floorFront, rightBottom]
    expect(left[2]).toEqual(floor[1]); // leftBottom
    expect(left[3]).toEqual(floor[0]); // cornerInner
  });

  it("오른쪽 벽과 바닥이 공유하는 모서리도 좌표까지 같다", () => {
    const [, right, floor] = warpQuads(p);
    // 오른쪽 벽 = [cornerTop, cornerInner, rightBottom, rightTop]
    expect(right[1]).toEqual(floor[0]); // cornerInner
    expect(right[2]).toEqual(floor[3]); // rightBottom
  });

  it("두 벽이 공유하는 수직 모서리도 좌표까지 같다", () => {
    const [left, right] = warpQuads(p);
    expect(left[0]).toEqual(right[0]); // cornerTop
    expect(left[3]).toEqual(right[1]); // cornerInner
  });

  /** 쿼드 네 점의 부호 있는 넓이(신발끈 공식). 부호가 감는 방향을 말해준다. */
  function signedArea(q: WarpQuad): number {
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      const [x0, y0] = q[i];
      const [x1, y1] = q[(i + 1) % 4];
      sum += x0 * y1 - x1 * y0;
    }
    return sum / 2;
  }

  it("면 3장의 감는 방향이 모두 같다 — 한 면만 뒤집히면 실물 벽에서 그 면의 내용이 돌아가거나 뒤집힌다", () => {
    const areas = warpQuads(p).map(signedArea);
    const signs = areas.map(Math.sign);
    expect(signs[1]).toBe(signs[0]);
    expect(signs[2]).toBe(signs[0]);
    // 정육각형은 합동인 마름모 3개로 쪼개지므로 넓이 크기도 정확히 같아야 한다.
    expect(Math.abs(areas[1])).toBeCloseTo(Math.abs(areas[0]), 9);
    expect(Math.abs(areas[2])).toBeCloseTo(Math.abs(areas[0]), 9);
  });
});

describe("defaultWarpPoints — 안전영역에 꽉 찬 정육각형", () => {
  const ratio = 16 / 10;
  const p = defaultWarpPoints(ratio);
  /** 정규화 u 를 물리 폭으로 되돌린다 — 박스가 정사각형이 아니다. */
  const px = (q: [number, number]): [number, number] => [q[0] * ratio, q[1]];

  it("세로로 안전영역 90% 를 채운다", () => {
    expect(p.floorFront[1] - p.cornerTop[1]).toBeCloseTo(0.9, 9);
  });

  it("가로:세로 = √3:2 인 정육각형이다", () => {
    const w = px(p.rightTop)[0] - px(p.leftTop)[0];
    const h = p.floorFront[1] - p.cornerTop[1];
    expect(w / h).toBeCloseTo(Math.sqrt(3) / 2, 9);
  });

  it("안쪽 모서리가 박스 중앙이다", () => {
    expect(p.cornerInner[0]).toBeCloseTo(0.5, 9);
    expect(p.cornerInner[1]).toBeCloseTo(0.5, 9);
  });

  it("모든 점이 박스 안에 있다", () => {
    for (const k of WARP_KEYS) {
      expect(p[k][0]).toBeGreaterThanOrEqual(0);
      expect(p[k][0]).toBeLessThanOrEqual(1);
      expect(p[k][1]).toBeGreaterThanOrEqual(0);
      expect(p[k][1]).toBeLessThanOrEqual(1);
    }
  });

  it("세로로 긴 비율에서는 가로가 구속한다", () => {
    // 교차점은 ratio = √3/2 ≈ 0.866 — 16:10, 16:9, 4:3 같은 가로형 프리셋은 전부
    // 세로가 구속한다(위 테스트들 참고). 가로 구속 분기를 실제로 타려면 그보다
    // 좁은, 세로로 긴(포트레이트) 비율이 필요해서 0.75 를 쓴다.
    const ratio = 3 / 4;
    const q = defaultWarpPoints(ratio);
    const w = (q.rightTop[0] - q.leftTop[0]) * ratio;
    const h = q.floorFront[1] - q.cornerTop[1];
    expect(w).toBeCloseTo(0.9 * ratio, 9);
    expect(h).toBeLessThan(0.9);
  });
});

describe("nudge — 점 하나를 민다", () => {
  const p = defaultWarpPoints(16 / 10);

  it("선택한 점만 움직인다", () => {
    const moved = nudge(p, "leftBottom", 0.01, -0.02);
    expect(moved.leftBottom[0]).toBeCloseTo(p.leftBottom[0] + 0.01, 9);
    expect(moved.leftBottom[1]).toBeCloseTo(p.leftBottom[1] - 0.02, 9);
    expect(moved.cornerTop).toEqual(p.cornerTop);
  });

  it("박스 밖으로는 안 나간다", () => {
    const moved = nudge(p, "floorFront", 0, 99);
    expect(moved.floorFront[1]).toBe(1);
  });

  it("원본을 건드리지 않는다", () => {
    const before = p.leftBottom[0];
    nudge(p, "leftBottom", 0.01, 0);
    expect(p.leftBottom[0]).toBe(before);
  });
});

describe("parseWarp / serializeWarp — 저장값 왕복", () => {
  const ratio = 16 / 10;
  const p = nudge(defaultWarpPoints(ratio), "rightBottom", 0.03, 0.02);

  it("왕복하면 같은 값이다", () => {
    expect(parseWarp(serializeWarp(p), ratio)).toEqual(p);
  });

  it("null 이면 기본값이다", () => {
    expect(parseWarp(null, ratio)).toEqual(defaultWarpPoints(ratio));
  });

  it("깨진 JSON 이면 기본값이다", () => {
    expect(parseWarp("{{{", ratio)).toEqual(defaultWarpPoints(ratio));
  });

  it("버전이 다르면 기본값이다", () => {
    const bad = JSON.stringify({ version: 99, points: p });
    expect(parseWarp(bad, ratio)).toEqual(defaultWarpPoints(ratio));
  });

  it("점이 하나라도 빠지면 기본값이다", () => {
    const partial = JSON.parse(serializeWarp(p)) as { points: Partial<WarpPoints> };
    delete partial.points.floorFront;
    expect(parseWarp(JSON.stringify(partial), ratio)).toEqual(defaultWarpPoints(ratio));
  });

  it("좌표가 유한하지만 [0,1] 범위를 벗어나면 clamp 하지 않고 기본값으로 떨어진다", () => {
    const broken = JSON.parse(serializeWarp(p)) as { points: WarpPoints };
    broken.points.rightBottom = [50, -30];
    expect(parseWarp(JSON.stringify(broken), ratio)).toEqual(defaultWarpPoints(ratio));
  });
});
