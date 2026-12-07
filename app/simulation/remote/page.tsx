"use client";

import { RemotePanel } from "@/components/RemotePanel";
import { useRemoteChannel } from "@/lib/projectorRemote";

/**
 * app/simulation/remote/page.tsx — 리모컨 창
 *
 * 확장 모니터에 투사 창을 띄워 두고 노트북 화면에서 이 창으로 조작한다. 3D 는 그리지
 * 않고 BroadcastChannel 로 상태를 받아 그릴 뿐이라, 투사 화면의 프레임을 갉아먹지 않는다.
 */
export default function RemotePage() {
  const { state, connected, send } = useRemoteChannel();
  return (
    <div className="h-dvh">
      <RemotePanel state={state} connected={connected} send={send} />
    </div>
  );
}
