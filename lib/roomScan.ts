// 자동 생성 — scripts/gen_room_scan.py (수정하지 말 것)
// room6 실측 스캔: 사진 4장 + 뷰별 코너·엣지 2D 추정 + 방 3D 박스(미터).
import type { EdgeDTO, VertexDTO } from "@/lib/types";

/** 방 실측 치수 (m). */
export const ROOM_DIMS = { width: 4.24, depth: 3.86, height: 2.64 };

/** 방 3D 구조 — z-up, 바닥 중심이 원점. */
export const ROOM_VERTICES: VertexDTO[] = [
  { id: "bc-0", x: -2.1186, y: -1.9297, z: 0, imageIndex: null, sourceVertexId: null },
  { id: "tc-0", x: -2.1186, y: -1.9297, z: 2.64, imageIndex: null, sourceVertexId: null },
  { id: "bc-1", x: 2.1186, y: -1.9297, z: 0, imageIndex: null, sourceVertexId: null },
  { id: "tc-1", x: 2.1186, y: -1.9297, z: 2.64, imageIndex: null, sourceVertexId: null },
  { id: "bc-2", x: 2.1186, y: 1.9297, z: 0, imageIndex: null, sourceVertexId: null },
  { id: "tc-2", x: 2.1186, y: 1.9297, z: 2.64, imageIndex: null, sourceVertexId: null },
  { id: "bc-3", x: -2.1186, y: 1.9297, z: 0, imageIndex: null, sourceVertexId: null },
  { id: "tc-3", x: -2.1186, y: 1.9297, z: 2.64, imageIndex: null, sourceVertexId: null },
];

export const ROOM_EDGES: EdgeDTO[] = [
  { id: "e0", startVertexId: "bc-0", endVertexId: "bc-1" },
  { id: "e1", startVertexId: "tc-0", endVertexId: "tc-1" },
  { id: "e2", startVertexId: "bc-0", endVertexId: "tc-0" },
  { id: "e3", startVertexId: "bc-1", endVertexId: "bc-2" },
  { id: "e4", startVertexId: "tc-1", endVertexId: "tc-2" },
  { id: "e5", startVertexId: "bc-1", endVertexId: "tc-1" },
  { id: "e6", startVertexId: "bc-2", endVertexId: "bc-3" },
  { id: "e7", startVertexId: "tc-2", endVertexId: "tc-3" },
  { id: "e8", startVertexId: "bc-2", endVertexId: "tc-2" },
  { id: "e9", startVertexId: "bc-3", endVertexId: "bc-0" },
  { id: "e10", startVertexId: "tc-3", endVertexId: "tc-0" },
  { id: "e11", startVertexId: "bc-3", endVertexId: "tc-3" },
];

/** 한 사진에서 추정된 코너 — u·v 는 이미지 크기로 정규화(0~1). 카메라 뒤면 null. */
export type ScanPoint = { id: string; u: number; v: number } | null;

export type ScanView = {
  image: string;
  points: ScanPoint[];          // ROOM_VERTICES 와 같은 순서
  windows: ({ u: number; v: number }[] | null)[]; // ROOM_WINDOWS 와 같은 순서, 4모서리
  camera: [number, number, number]; // 촬영 위치 (방 좌표, m)
};

/** 코너·엣지 추정 결과 — 방 박스 8코너를 각 사진으로 재투영한 것. */
export const SCAN_VIEWS: ScanView[] = [
  {
    image: "/real_rooms/room6/20260811_202548.jpg",
    points: [
      { id: "bc-0", u: 0.7587, v: 0.838 },
      { id: "tc-0", u: 0.761, v: 0.2105 },
      { id: "bc-1", u: 0.2111, v: 0.858 },
      { id: "tc-1", u: 0.1897, v: 0.239 },
      null,
      null,
      null,
      null,
    ],
    windows: [
      null,
    ],
    camera: [-0.204, 1.692, 1.711],
  },
  {
    image: "/real_rooms/room6/20260811_202554.jpg",
    points: [
      { id: "bc-0", u: 0.231, v: 0.8235 },
      { id: "tc-0", u: 0.223, v: 0.241 },
      null,
      null,
      null,
      null,
      { id: "bc-3", u: 0.6974, v: 0.8187 },
      { id: "tc-3", u: 0.7049, v: 0.2482 },
    ],
    windows: [
      null,
    ],
    camera: [1.757, 0.191, 1.68],
  },
  {
    image: "/real_rooms/room6/20260811_202559.jpg",
    points: [
      null,
      null,
      null,
      null,
      { id: "bc-2", u: 0.7348, v: 0.813 },
      { id: "tc-2", u: 0.7471, v: 0.1913 },
      { id: "bc-3", u: 0.183, v: 0.8243 },
      { id: "tc-3", u: 0.1625, v: 0.191 },
    ],
    windows: [
      [{ u: 0.8915, v: 0.1211 }, { u: 0.7653, v: 0.2196 }, { u: 0.7536, v: 0.7693 }, { u: 0.8659, v: 0.9138 }],
    ],
    camera: [0.245, -1.649, 1.658],
  },
  {
    image: "/real_rooms/room6/20260811_202605.jpg",
    points: [
      null,
      null,
      { id: "bc-1", u: 0.6984, v: 0.775 },
      { id: "tc-1", u: 0.7013, v: 0.2284 },
      { id: "bc-2", u: 0.2654, v: 0.7822 },
      { id: "tc-2", u: 0.2495, v: 0.2481 },
      null,
      null,
    ],
    windows: [
      [{ u: 0.3989, v: 0.2785 }, { u: 0.279, v: 0.2835 }, { u: 0.2911, v: 0.7241 }, { u: 0.4069, v: 0.7218 }],
    ],
    camera: [-1.991, -0.305, 1.661],
  },
];

/** 벽에 난 창 — 사진 속 블라인드 모서리로 광선을 쏴 벽면과 교차시킨 값. */
export type RoomWindow = {
  id: string;
  axis: "x" | "y";                  // 창이 난 벽의 법선 축
  sign: 1 | -1;                     // 그 축의 + / - 쪽 벽
  center: [number, number, number]; // 방 좌표(z-up, m)
  width: number;                    // 벽을 따라가는 폭 (m)
  height: number;                   // 높이 (m)
};

export const ROOM_WINDOWS: RoomWindow[] = [
  { id: "win-0", axis: "x", sign: 1, center: [2.1186, 0.5816, 1.3808], width: 2.2, height: 2.1707 },
];

/**
 * 남쪽 방향 (방 좌표 xy 단위벡터).
 * 실제 촬영 방위는 사진에 남아 있지 않아 **창문이 난 벽을 남향으로 고정**했다.
 * 햇빛 시뮬레이션의 방위는 전부 이 벡터에서 파생된다.
 */
export const ROOM_SOUTH: [number, number] = [1, 0];

/** 엣지를 (코너 인덱스 쌍)으로 — 오버레이 선 그리기용. */
export const SCAN_EDGE_PAIRS: [number, number][] = [
  [0, 2], [1, 3], [0, 1], [2, 4], [3, 5], [2, 3], [4, 6], [5, 7], [4, 5], [6, 0], [7, 1], [6, 7]
];
