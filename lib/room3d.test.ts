import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { estimateSurfaces, toDisplay, toDisplayAll } from "@/lib/room3d";
import type { EdgeDTO, VertexDTO } from "@/lib/types";

// 단위 정육면체 방: 바닥 y=0 4점, 천장 y=1 4점
const v = (id: string, x: number, y: number, z: number): VertexDTO => ({
  id,
  x,
  y,
  z,
  imageIndex: null,
  sourceVertexId: null,
});

const cubeVerts: VertexDTO[] = [
  v("b0", 0, 0, 0),
  v("b1", 1, 0, 0),
  v("b2", 1, 0, 1),
  v("b3", 0, 0, 1),
  v("t0", 0, 1, 0),
  v("t1", 1, 1, 0),
  v("t2", 1, 1, 1),
  v("t3", 0, 1, 1),
];
describe("estimateSurfaces", () => {
  it("정육면체에서 바닥 폴리곤 4점과 벽 4개를 추정한다", () => {
    const r = estimateSurfaces(cubeVerts);
    expect(r.ok).toBe(true);
    expect(r.floor).toHaveLength(4);
    expect(r.walls).toHaveLength(4);
    expect(r.walls[0]).toHaveLength(4);
    expect(r.walls[0][0]).toHaveLength(3);
  });

  it("vertex가 부족하면 ok=false 폴백", () => {
    const r = estimateSurfaces([cubeVerts[0], cubeVerts[1]]);
    expect(r.ok).toBe(false);
    expect(r.floor).toBeNull();
    expect(r.walls).toHaveLength(0);
  });
});

describe("toDisplay (z-up → y-up)", () => {
  it("축을 [x,z,y]로 교환한다", () => {
    const d = toDisplay(v("a", 1, 2, 3));
    expect([d.x, d.y, d.z]).toEqual([1, 3, 2]);
  });

  it("z-up 서버 박스(4×3×2.5m)를 변환하면 바닥/벽 추정이 성공한다", () => {
    // 서버 mock 좌표계: z가 위 (천장 z=2.5)
    const zUpBox: VertexDTO[] = [
      v("b0", 0, 0, 0),
      v("b1", 4, 0, 0),
      v("b2", 4, 3, 0),
      v("b3", 0, 3, 0),
      v("t0", 0, 0, 2.5),
      v("t1", 4, 0, 2.5),
      v("t2", 4, 3, 2.5),
      v("t3", 0, 3, 2.5),
    ];
    // 변환 전(z-up)에는 y가 전부 다른 값이라 바닥 추정이 어긋난다 → 변환 후 넘긴다
    const r = estimateSurfaces(toDisplayAll(zUpBox));
    expect(r.ok).toBe(true);
    expect(r.floor).toHaveLength(4);
    expect(r.walls).toHaveLength(4);
  });
});

describe("estimateSurfaces — S3D 비볼록(L자) 방 링 walk", () => {
  type S3d = {
    vertices: { id: string; x: number; y: number; z: number }[];
    edges: [string, string][];
  };

  function loadS3d(): S3d {
    const p = resolve(process.cwd(), "public/s3d/scene.json");
    return JSON.parse(readFileSync(p, "utf-8")) as S3d;
  }

  it("바닥 12각형이 실제 엣지로 연결된 링 순서로 나오고 면적>0", () => {
    const raw = loadS3d();
    const verts: VertexDTO[] = raw.vertices.map((v) => ({
      ...v,
      imageIndex: null,
      sourceVertexId: null,
    }));
    const edges: EdgeDTO[] = raw.edges.map(([a, b], i) => ({
      id: `e${i}`,
      startVertexId: a,
      endVertexId: b,
    }));
    // z-up → y-up 표시 좌표로 변환 후 추정.
    const disp = verts.map(toDisplay);
    const r = estimateSurfaces(disp, edges);
    expect(r.ok).toBe(true);
    // 바닥 정점 12개(바닥 코너 s3d-bc-*)
    expect(r.floor).toHaveLength(12);

    // 원본 좌표계에서 링 인접쌍이 실제 바닥 엣지로 연결되었는지 검증.
    const floorEdgeSet = new Set<string>();
    const floorIds = new Set(
      raw.vertices.filter((v) => v.z === 0).map((v) => v.id),
    );
    for (const [a, b] of raw.edges) {
      if (floorIds.has(a) && floorIds.has(b)) {
        floorEdgeSet.add([a, b].sort().join("|"));
      }
    }
    // floor 순서 → id 로 되돌리기 (표시좌표 x,z 로 매칭).
    const dispFloor = disp.filter((v) => floorIds.has(v.id));
    const idOf = (pt: readonly [number, number, number]): string => {
      const m = dispFloor.find(
        (v) => Math.abs(v.x - pt[0]) < 1e-9 && Math.abs(v.z - pt[2]) < 1e-9,
      );
      return m!.id;
    };
    const ringIds = r.floor!.map(idOf);
    for (let i = 0; i < ringIds.length; i++) {
      const a = ringIds[i];
      const b = ringIds[(i + 1) % ringIds.length];
      expect(floorEdgeSet.has([a, b].sort().join("|"))).toBe(true);
    }

    // 폴리곤 면적(xz 평면) > 0 — shoelace.
    let area = 0;
    const f = r.floor!;
    for (let i = 0; i < f.length; i++) {
      const [x1, , z1] = f[i];
      const [x2, , z2] = f[(i + 1) % f.length];
      area += x1 * z2 - x2 * z1;
    }
    expect(Math.abs(area) / 2).toBeGreaterThan(0);
  });
});
