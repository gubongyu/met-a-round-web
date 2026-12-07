/**
 * lib/projectorRemote.ts — 투사 모드의 명령과 리듀서
 *
 * 투사 화면을 움직이는 길은 둘이다. 투사 창에서 누르는 키보드와, 다른 창에 띄운 리모컨.
 * 둘이 각자 상태를 만지면 반드시 어긋나므로 **같은 명령(ProjectorCommand)** 으로 모으고,
 * 상태 전이는 순수 함수 `applyCommand` 한 곳에만 둔다. 키보드는 `commandForKey` 로
 * 명령을 만들 뿐이고, 리모컨은 BroadcastChannel 로 같은 명령을 보낸다.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ISO_ELEV_DEG,
  PROJECTOR_STEP_MAX,
  stepAfterKey,
  type ProjectorParams,
} from "@/lib/projector";
import { SEASONS } from "@/lib/sun";

export type ProjectorCommand =
  | { type: "enter" }
  | { type: "exit" }
  | { type: "toggleGuides" }
  | { type: "step"; dir: 1 | -1 }
  | { type: "gotoStep"; step: number }
  | { type: "toggleSpin" }
  | { type: "yaw"; delta: number }
  | { type: "elev"; delta: number }
  | { type: "resetCamera" }
  | { type: "sunOn"; on: boolean }
  | { type: "toggleSun" }
  | { type: "season"; key: string }
  | { type: "hour"; value: number }
  | { type: "hourDelta"; delta: number }
  | { type: "toggleDayLoop" };

export type ProjectorState = {
  step: number;
  busy: boolean;
  projector: boolean;
  proj: ProjectorParams;
  spinning: boolean;
  sunOn: boolean;
  seasonKey: string;
  hour: number;
  dayLoop: boolean;
};

/** 카메라 고도 한계 — 바닥에 붙거나 정수리에서 내려다보면 세 면이 안 나온다. */
const ELEV_MIN = 2;
const ELEV_MAX = 85;
/** 시각 슬라이더 범위. */
export const HOUR_MIN = 0;
export const HOUR_MAX = 24;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * 키 하나가 뜻하는 명령. stage 를 받는 까닭은 같은 키가 단계마다 다른 뜻이기 때문이다 —
 * Space 는 사진 단계에서 회전, 3D 단계에서 하루 재생이고, 시각·계절 키는 3D 단계에만 있다.
 */
export function commandForKey(
  e: { key: string; shiftKey: boolean },
  stage: number,
): ProjectorCommand | null {
  const d = e.shiftKey ? 5 : 1;
  switch (e.key) {
    case "Escape":
      return { type: "exit" };
    case "g":
    case "G":
      return { type: "toggleGuides" };
    case "PageDown":
      return { type: "step", dir: 1 };
    case "PageUp":
      return { type: "step", dir: -1 };
    case " ":
      return stage <= 1 ? { type: "toggleSpin" } : { type: "toggleDayLoop" };
    case "[":
      return { type: "yaw", delta: -d };
    case "]":
      return { type: "yaw", delta: d };
    case "ArrowUp":
      return { type: "elev", delta: d };
    case "ArrowDown":
      return { type: "elev", delta: -d };
    case "ArrowLeft":
      return stage >= 2 ? { type: "hourDelta", delta: -0.25 } : null;
    case "ArrowRight":
      return stage >= 2 ? { type: "hourDelta", delta: 0.25 } : null;
    case "0":
      return { type: "resetCamera" };
    case "s":
    case "S":
      // 키는 현재 값을 모르니 토글, 리모컨은 스위치라 on/off 를 직접 정한다.
      return stage >= 2 ? { type: "toggleSun" } : null;
    case "1":
    case "2":
    case "3":
    case "4": {
      if (stage < 2) return null;
      const season = SEASONS[Number(e.key) - 1];
      return season ? { type: "season", key: season.key } : null;
    }
    default:
      return null;
  }
}

/** 상태 전이는 여기 하나뿐 — 키보드와 리모컨이 같은 규칙을 탄다. */
export function applyCommand(state: ProjectorState, cmd: ProjectorCommand): ProjectorState {
  switch (cmd.type) {
    case "enter":
      return { ...state, projector: true };
    case "exit":
      return { ...state, projector: false };
    case "toggleGuides":
      return { ...state, proj: { ...state.proj, guides: !state.proj.guides } };
    case "step": {
      const next = stepAfterKey(state.step, cmd.dir === 1 ? "PageDown" : "PageUp", state.busy);
      return next === null ? state : { ...state, step: next };
    }
    case "gotoStep": {
      if (state.busy) return state;
      return { ...state, step: clamp(Math.round(cmd.step), 0, PROJECTOR_STEP_MAX) };
    }
    case "toggleSpin":
      return { ...state, spinning: !state.spinning };
    case "yaw":
      return { ...state, proj: { ...state.proj, yawDeg: state.proj.yawDeg + cmd.delta } };
    case "elev":
      return {
        ...state,
        proj: { ...state.proj, elevDeg: clamp(state.proj.elevDeg + cmd.delta, ELEV_MIN, ELEV_MAX) },
      };
    case "resetCamera":
      return {
        ...state,
        proj: { ...state.proj, yawDeg: 0, elevDeg: ISO_ELEV_DEG, zoom: 1 },
      };
    case "sunOn":
      return { ...state, sunOn: cmd.on };
    case "toggleSun":
      return { ...state, sunOn: !state.sunOn };
    case "season":
      return SEASONS.some((s) => s.key === cmd.key) ? { ...state, seasonKey: cmd.key } : state;
    case "hour":
      return { ...state, hour: clamp(cmd.value, HOUR_MIN, HOUR_MAX) };
    case "hourDelta":
      return { ...state, hour: clamp(state.hour + cmd.delta, HOUR_MIN, HOUR_MAX) };
    case "toggleDayLoop":
      return { ...state, dayLoop: !state.dayLoop };
    default:
      return state;
  }
}

// ── 창 사이 통신 ───────────────────────────────────────────────────────────
/**
 * 투사 창(확장 모니터)과 리모컨 창(노트북 화면)은 서로 다른 창이라 React 상태를 나눌 수
 * 없다. same-origin 창끼리 주고받는 `BroadcastChannel` 로 **투사 페이지가 상태를 방송하고
 * 리모컨이 명령을 보내는** 한 방향 구조를 쓴다 — 상태의 주인은 언제나 투사 페이지다.
 */
export const PROJECTOR_CHANNEL = "metaround-projector";

export type ChannelMessage =
  | { type: "hello" } // 리모컨이 붙었다 — 지금 상태를 알려 달라
  | { type: "state"; state: ProjectorState }
  | { type: "cmd"; cmd: ProjectorCommand };

/** 상태가 살아 있다고 볼 시간(ms) — 이보다 오래 못 받으면 투사 창이 닫힌 것으로 본다. */
const ALIVE_MS = 6000;
/** 하트비트/재시도 간격(ms). */
const PING_MS = 2000;

/** 투사 페이지 쪽 — 상태를 방송하고 리모컨의 명령을 dispatch 로 넘긴다. */
export function useProjectorChannel(
  state: ProjectorState,
  dispatch: (cmd: ProjectorCommand) => void,
) {
  const stateRef = useRef(state);
  stateRef.current = state;
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;
  const chanRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(PROJECTOR_CHANNEL);
    chanRef.current = ch;
    ch.onmessage = (e: MessageEvent<ChannelMessage>) => {
      const m = e.data;
      if (!m) return;
      if (m.type === "hello") ch.postMessage({ type: "state", state: stateRef.current });
      else if (m.type === "cmd") dispatchRef.current(m.cmd);
    };
    // 하트비트 — 리모컨이 "연결됨"을 유지할 수 있게 한다.
    const id = window.setInterval(
      () => ch.postMessage({ type: "state", state: stateRef.current }),
      PING_MS,
    );
    return () => {
      window.clearInterval(id);
      ch.close();
      chanRef.current = null;
    };
  }, []);

  // 상태가 바뀔 때마다 즉시 방송한다 (직렬화한 값이 같으면 건너뛴다).
  const sig = JSON.stringify(state);
  useEffect(() => {
    chanRef.current?.postMessage({ type: "state", state: stateRef.current });
  }, [sig]);
}

/** 리모컨 쪽 — 상태를 받아 그리고, 명령만 보낸다. */
export function useRemoteChannel(): {
  state: ProjectorState | null;
  connected: boolean;
  send: (cmd: ProjectorCommand) => void;
} {
  const [state, setState] = useState<ProjectorState | null>(null);
  const [lastSeen, setLastSeen] = useState(0);
  const [now, setNow] = useState(0);
  const chanRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(PROJECTOR_CHANNEL);
    chanRef.current = ch;
    ch.onmessage = (e: MessageEvent<ChannelMessage>) => {
      if (e.data?.type !== "state") return;
      setState(e.data.state);
      setLastSeen(Date.now());
    };
    ch.postMessage({ type: "hello" });
    const id = window.setInterval(() => {
      ch.postMessage({ type: "hello" });
      setNow(Date.now());
    }, PING_MS);
    setNow(Date.now());
    return () => {
      window.clearInterval(id);
      ch.close();
      chanRef.current = null;
    };
  }, []);

  const send = useCallback((cmd: ProjectorCommand) => {
    chanRef.current?.postMessage({ type: "cmd", cmd });
  }, []);

  return { state, connected: state !== null && now - lastSeen < ALIVE_MS, send };
}
