"use client";

import { PipelineRemotePanel } from "@/components/PipelineRemotePanel";
import { usePipelineRemoteChannel } from "@/lib/pipelineProjector";

/**
 * app/projector/pipeline/remote/page.tsx — 파이프라인 투사 리모컨 창
 *
 * 확장 모니터에 투사 창(`/projector/pipeline`)을 띄워 두고 노트북 화면에서 이 창으로
 * 조작한다. 3D 는 그리지 않고 BroadcastChannel 로 상태를 받아 그릴 뿐이라 투사 화면의
 * 프레임을 갉아먹지 않는다.
 */
export default function PipelineRemotePage() {
  const { state, connected, send } = usePipelineRemoteChannel();
  return (
    <div className="h-dvh">
      <PipelineRemotePanel state={state} connected={connected} send={send} />
    </div>
  );
}
