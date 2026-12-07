/**
 * lib/pipelineProjector.ts — 파이프라인 투사 모드의 명령과 리듀서
 *
 * `/projector/pipeline` 은 랜딩 파이프라인(STEP 00~09)을 L자 가벽에 아이소로 영사한다.
 * 시뮬레이션 투사(`lib/projectorRemote.ts`)와 같은 구조다 — 투사 창의 키보드와 리모컨
 * 창이 **같은 명령**을 만들고, 상태 전이는 순수 함수 `applyCommand` 한 곳에만 둔다.
 *
 * 다른 점은 "단계"가 이산적이지 않다는 것뿐이다. 랜딩은 스크롤 진행도 하나(t)로 10단계를
 * 연속으로 그리므로, 여기서도 상태의 중심은 **t ∈ [0, TIMELINE_MAX]** 이고 단계 이동은
 * 그 구간의 중앙 t 로 뛰는 일이다.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ISO_ELEV_DEG, type ProjectorParams } from "@/lib/projector";
import { STAGE_BOUNDS, STEP_COUNT, TIMELINE_MAX } from "@/lib/landing/scroll";

export type PipelineCommand =
  | { type: "enter" }
  | { type: "exit" }
  | { type: "toggleGuides" }
  | { type: "toggleLabel" }
  | { type: "stage"; dir: 1 | -1 }
  | { type: "gotoStage"; stage: number }
  | { type: "seek"; t: number }
  | { type: "seekDelta"; delta: number }
  | { type: "togglePlay" }
  | { type: "speed"; factor: number }
  | { type: "yaw"; delta: number }
  | { type: "elev"; delta: number }
  | { type: "resetCamera" };

export type PipelineState = {
  projector: boolean;
  proj: ProjectorParams;
  t: number;
  playing: boolean;
  speed: number; // 초당 t 증가량
  label: boolean; // 좌상단 STEP 라벨 표시
};

/** 카메라 고도 한계 — 바닥에 붙거나 정수리에서 내려다보면 세 면이 안 나온다. */
const ELEV_MIN = 2;
const ELEV_MAX = 85;
/** 기본 재생 속도 — 12.5 를 90초에 완주. */
export const DEFAULT_SPEED = TIMELINE_MAX / 90;
/** 속도 한계(완주 시간으로는 약 15초 ~ 10분). */
const SPEED_MIN = TIMELINE_MAX / 600;
const SPEED_MAX = TIMELINE_MAX / 15;
/** ←→ 한 번에 움직이는 t. */
export const SEEK_STEP = 0.1;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * 단계 i 의 중앙 t. 마지막 단계는 위 경계가 없으므로(Infinity) `lo + 0.5` 로 잡는다 —
 * 그 지점이 코너 연출(cornProg)이 다 올라온 자리다.
 */
export function stageCenterT(i: number): number {
  const k = clamp(Math.round(i), 0, STEP_COUNT - 1);
  const lo = k === 0 ? 0 : STAGE_BOUNDS[k - 1];
  const hi = STAGE_BOUNDS[k];
  return hi === Infinity ? lo + 0.5 : (lo + hi) / 2;
}

/** 키 하나가 뜻하는 명령. 시뮬레이션 투사와 달리 단계별로 뜻이 갈리는 키는 없다. */
export function commandForKey(e: { key: string; shiftKey: boolean }): PipelineCommand | null {
  const d = e.shiftKey ? 5 : 1;
  switch (e.key) {
    case "Escape":
      return { type: "exit" };
    case "g":
    case "G":
      return { type: "toggleGuides" };
    case "t":
    case "T":
      return { type: "toggleLabel" };
    case "PageDown":
      return { type: "stage", dir: 1 };
    case "PageUp":
      return { type: "stage", dir: -1 };
    case " ":
      return { type: "togglePlay" };
    case "ArrowLeft":
      return { type: "seekDelta", delta: -SEEK_STEP * d };
    case "ArrowRight":
      return { type: "seekDelta", delta: SEEK_STEP * d };
    case "[":
      return { type: "yaw", delta: -d };
    case "]":
      return { type: "yaw", delta: d };
    case "ArrowUp":
      return { type: "elev", delta: d };
    case "ArrowDown":
      return { type: "elev", delta: -d };
    case "0":
      return { type: "seek", t: 0 };
    case ",":
      return { type: "speed", factor: 1 / 1.25 };
    case ".":
      return { type: "speed", factor: 1.25 };
    default:
      return null;
  }
}

/** 상태 전이는 여기 하나뿐 — 키보드와 리모컨이 같은 규칙을 탄다. */
export function applyCommand(state: PipelineState, cmd: PipelineCommand): PipelineState {
  const seek = (t: number) => ({ ...state, t: clamp(t, 0, TIMELINE_MAX) });
  switch (cmd.type) {
    case "enter":
      return { ...state, projector: true };
    case "exit":
      return { ...state, projector: false };
    case "toggleGuides":
      return { ...state, proj: { ...state.proj, guides: !state.proj.guides } };
    case "toggleLabel":
      return { ...state, label: !state.label };
    case "stage": {
      // 지금 t 가 어느 단계의 중앙에 붙어 있든, 한 칸 옆 단계의 중앙으로 간다.
      const cur = stageIndexForSeek(state.t, cmd.dir);
      const next = clamp(cur + cmd.dir, 0, STEP_COUNT - 1);
      return { ...state, t: stageCenterT(next), playing: false };
    }
    case "gotoStage":
      return { ...state, t: stageCenterT(cmd.stage), playing: false };
    case "seek":
      return seek(cmd.t);
    case "seekDelta":
      return seek(state.t + cmd.delta);
    case "togglePlay":
      // 끝에서 재생을 누르면 처음부터 다시 — 멈춘 자리에서는 움직일 데가 없다.
      return state.playing
        ? { ...state, playing: false }
        : { ...state, playing: true, t: state.t >= TIMELINE_MAX - 1e-6 ? 0 : state.t };
    case "speed":
      return { ...state, speed: clamp(state.speed * cmd.factor, SPEED_MIN, SPEED_MAX) };
    case "yaw":
      return { ...state, proj: { ...state.proj, yawDeg: state.proj.yawDeg + cmd.delta } };
    case "elev":
      return {
        ...state,
        proj: { ...state.proj, elevDeg: clamp(state.proj.elevDeg + cmd.delta, ELEV_MIN, ELEV_MAX) },
      };
    case "resetCamera":
      return { ...state, proj: { ...state.proj, yawDeg: 0, elevDeg: ISO_ELEV_DEG, zoom: 1 } };
    default:
      return state;
  }
}

/**
 * 단계 이동의 출발점. 단계 중앙이 아니라 구간 어딘가에 있을 때(←→ 로 훑는 중, 재생 중)
 * 는 **가려는 방향 쪽 경계**를 기준으로 삼아야 한 번 눌러 제자리로 돌아오지 않는다.
 */
function stageIndexForSeek(t: number, dir: 1 | -1): number {
  for (let i = 0; i < STEP_COUNT; i++) {
    const c = stageCenterT(i);
    if (dir === 1 && t < c - 1e-6) return i - 1;
    if (dir === -1 && t <= c + 1e-6) return i;
  }
  return dir === 1 ? STEP_COUNT - 1 : STEP_COUNT - 1;
}

// ── 창 사이 통신 ───────────────────────────────────────────────────────────
/** 시뮬레이션 투사와 섞이지 않게 채널 이름을 따로 쓴다. */
export const PIPELINE_CHANNEL = "metaround-pipeline-projector";

export type PipelineChannelMessage =
  | { type: "hello" }
  | { type: "state"; state: PipelineState }
  | { type: "cmd"; cmd: PipelineCommand };

/** 상태가 살아 있다고 볼 시간(ms). */
const ALIVE_MS = 6000;
/** 하트비트/재시도 간격(ms). */
const PING_MS = 2000;

/** 투사 페이지 쪽 — 상태를 방송하고 리모컨의 명령을 dispatch 로 넘긴다. */
export function usePipelineChannel(
  state: PipelineState,
  dispatch: (cmd: PipelineCommand) => void,
) {
  const stateRef = useRef(state);
  stateRef.current = state;
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;
  const chanRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(PIPELINE_CHANNEL);
    chanRef.current = ch;
    ch.onmessage = (e: MessageEvent<PipelineChannelMessage>) => {
      const m = e.data;
      if (!m) return;
      if (m.type === "hello") ch.postMessage({ type: "state", state: stateRef.current });
      else if (m.type === "cmd") dispatchRef.current(m.cmd);
    };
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

  const sig = JSON.stringify(state);
  useEffect(() => {
    chanRef.current?.postMessage({ type: "state", state: stateRef.current });
  }, [sig]);
}

/** 리모컨 쪽 — 상태를 받아 그리고, 명령만 보낸다. */
export function usePipelineRemoteChannel(): {
  state: PipelineState | null;
  connected: boolean;
  send: (cmd: PipelineCommand) => void;
} {
  const [state, setState] = useState<PipelineState | null>(null);
  const [lastSeen, setLastSeen] = useState(0);
  const [now, setNow] = useState(0);
  const chanRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel(PIPELINE_CHANNEL);
    chanRef.current = ch;
    ch.onmessage = (e: MessageEvent<PipelineChannelMessage>) => {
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

  const send = useCallback((cmd: PipelineCommand) => {
    chanRef.current?.postMessage({ type: "cmd", cmd });
  }, []);

  return { state, connected: state !== null && now - lastSeen < ALIVE_MS, send };
}
