/**
 * lib/types.ts — 파이프라인 전 구간이 공유하는 방/정점/엣지 계약.
 *
 * 원래 AI 서버(AI-Setup) 응답 스키마였고, 시뮬레이션 엔진도 같은 모양을 그대로
 * 돌려주기 때문에 서버 호출을 걷어낸 뒤에도 이 타입만 계약으로 남겼다.
 */
export type VertexDTO = {
  id: string;
  x: number;
  y: number;
  z: number;
  imageIndex: number | null;
  sourceVertexId: string | null;
};

export type EdgeDTO = {
  id: string;
  startVertexId: string;
  endVertexId: string;
};

export type RoomResponse = {
  id: string;
  roomName: string;
  userId: string;
  status: string;
  aiVertices: VertexDTO[];
  aiEdges: EdgeDTO[];
  correctedVertices: VertexDTO[];
  correctedEdges: EdgeDTO[];
  isCorrected: boolean;
  finalVertices: VertexDTO[];
  finalEdges: EdgeDTO[];
};
