/**
 * 사각형 방의 네 벽 중 가장 가까운 벽에 가전을 붙이는 순수 계산.
 *
 * 좌표계는 three.js(y-up) 의 바닥 평면 xz, 방 중심이 원점이다.
 * 가전은 로컬 +z 가 정면이라는 규약을 쓰고, 벽에 붙으면 항상 방 안쪽을 본다.
 * y 회전 θ 는 로컬 +z 를 (sinθ, 0, cosθ) 로 보내므로
 *   뒷벽(z=-halfD) 0 · 앞벽(z=+halfD) π · 좌벽(x=-halfW) π/2 · 우벽(x=+halfW) -π/2.
 */
export type PerimeterSpot = { x: number; z: number; rotationY: number };

export type Wall = "back" | "front" | "left" | "right";

export const WALL_ROTATION: Record<Wall, number> = {
  back: 0,
  front: Math.PI,
  left: Math.PI / 2,
  right: -Math.PI / 2,
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 가장 가까운 벽을 고른다. 동률이면 back → front → left → right 순. */
export function nearestWall(x: number, z: number, halfW: number, halfD: number): Wall {
  const d: Array<[Wall, number]> = [
    ["back", Math.abs(z + halfD)],
    ["front", Math.abs(halfD - z)],
    ["left", Math.abs(x + halfW)],
    ["right", Math.abs(halfW - x)],
  ];
  let best = d[0];
  for (const cur of d) if (cur[1] < best[1]) best = cur;
  return best[0];
}

/**
 * 지정한 벽에 가전을 붙인다.
 * 벽에 수직인 치수는 회전 뒤 항상 `id`(깊이)가 되므로 벽에서 `id/2 + margin` 떨어뜨리고,
 * 벽을 따라가는 방향은 `iw/2 + margin` 만큼 여유를 두고 방 안으로 clamp 한다.
 */
export function placeOnWall(
  wall: Wall,
  x: number,
  z: number,
  halfW: number,
  halfD: number,
  iw: number,
  id: number,
  margin = 0.05,
): PerimeterSpot {
  const off = id / 2 + margin;
  const rotationY = WALL_ROTATION[wall];
  if (wall === "back" || wall === "front") {
    const lim = Math.max(0, halfW - iw / 2 - margin);
    return { x: clamp(x, -lim, lim), z: wall === "back" ? -halfD + off : halfD - off, rotationY };
  }
  const lim = Math.max(0, halfD - iw / 2 - margin);
  return { x: wall === "left" ? -halfW + off : halfW - off, z: clamp(z, -lim, lim), rotationY };
}

/** (x, z) 에서 가장 가까운 벽에 붙인 자리. */
export function snapToPerimeter(
  x: number,
  z: number,
  halfW: number,
  halfD: number,
  iw: number,
  id: number,
  margin = 0.05,
): PerimeterSpot {
  return placeOnWall(nearestWall(x, z, halfW, halfD), x, z, halfW, halfD, iw, id, margin);
}
