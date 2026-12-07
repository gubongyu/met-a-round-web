"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ProjectorShell } from "@/components/ProjectorShell";
import { PipelineProjectorScene } from "@/components/PipelineProjectorScene";
import { PipelineRemotePanel } from "@/components/PipelineRemotePanel";
import {
  DEFAULT_PROJECTOR,
  type ProjectorParams,
} from "@/lib/projector";
import {
  applyCommand,
  commandForKey,
  DEFAULT_SPEED,
  usePipelineChannel,
  type PipelineCommand,
  type PipelineState,
} from "@/lib/pipelineProjector";
import { stageFocus, stepFromT, TIMELINE_MAX } from "@/lib/landing/scroll";
import { STEPS } from "@/lib/landing/steps";

/**
 * app/projector/pipeline/page.tsx — 파이프라인 투사 (URL 로만 들어오는 숨김 라우트)
 *
 * 랜딩 파이프라인 STEP 00~09 전체를 L자 가벽(벽 2면 + 바닥, 각 2×2 m)에 아이소로 영사한다.
 * 웹 UI 어디에도 이 주소로 가는 링크는 없다 — 시연자만 주소를 치고 들어온다.
 * 로드하면 곧바로 투사에 들어가고, ESC 로 나오면 검정 배경의 작은 카드만 남는다.
 *
 * 상태의 주인은 이 페이지다. 키보드와 리모컨(`/projector/pipeline/remote`)이 같은 명령을
 * 만들고, 전이는 `applyCommand` 하나만 탄다(`lib/pipelineProjector.ts`).
 */

/** 재생 중 t 를 밀어 주는 간격(ms). 매 프레임 setState 하지 않으려고 나눠 둔다. */
const PLAY_TICK_MS = 50;
export default function Page() {
  const [state, setState] = useState<PipelineState>({
    projector: false,
    proj: { ...DEFAULT_PROJECTOR, distance: 20 },
    t: 0,
    playing: false,
    speed: DEFAULT_SPEED,
    label: true,
  });
  const stateRef = useRef(state);
  stateRef.current = state;
  const [debugFit, setDebugFit] = useState(false);

  const dispatch = useCallback((cmd: PipelineCommand) => {
    setState((prev) => {
      const next = applyCommand(prev, cmd);
      stateRef.current = next;
      return next;
    });
  }, []);

  // 로드 즉시 투사 진입 — 이 라우트 자체가 숨겨져 있으므로 파라미터를 따로 받지 않는다.
  useEffect(() => {
    setDebugFit(new URLSearchParams(window.location.search).get("debug") === "fit");
    dispatch({ type: "enter" });
  }, [dispatch]);

  // 자동 재생 — 끝(TIMELINE_MAX)에 닿으면 멈춘다.
  useEffect(() => {
    if (!state.projector || !state.playing) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      const cur = stateRef.current;
      const nt = cur.t + cur.speed * dt;
      if (nt >= TIMELINE_MAX) {
        dispatch({ type: "seek", t: TIMELINE_MAX });
        dispatch({ type: "togglePlay" }); // 재생 중이므로 정지가 된다
      } else {
        dispatch({ type: "seek", t: nt });
      }
    }, PLAY_TICK_MS);
    return () => window.clearInterval(id);
  }, [state.projector, state.playing, dispatch]);

  // ── 표시 t 는 씬이 관성으로 따라간다. 오버레이는 그 값을 받아 DOM 을 직접 고친다 ──
  const labelRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const stepRef = useRef(0);
  const onDisp = useCallback((d: number) => {
    const focus = stageFocus(d);
    if (labelRef.current) {
      labelRef.current.style.opacity = String(focus);
      labelRef.current.style.transform = `translateX(${(1 - focus) * -30}px)`;
    }
    if (clockRef.current) {
      clockRef.current.textContent = `t ${d.toFixed(2)} / ${TIMELINE_MAX} · ${
        stateRef.current.playing ? "▶" : "❚❚"
      }`;
    }
    const s = stepFromT(d);
    if (s !== stepRef.current) {
      stepRef.current = s;
      setStep(s);
    }
  }, []);

  // 리모컨 — 별도 창. 팝업이 막히면 같은 페이지 위 드로어로 대신한다.
  usePipelineChannel(state, dispatch);
  const [remoteDrawer, setRemoteDrawer] = useState(false);
  const openRemote = useCallback(() => {
    const win = window.open(
      "/projector/pipeline/remote",
      "metaround-pipeline-remote",
      "width=420,height=820,popup=yes",
    );
    if (!win) setRemoteDrawer(true);
  }, []);

  // 투사 중 단축키 — 리스너는 이 하나뿐이다.
  useEffect(() => {
    if (!state.projector) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "r" || e.key === "R") {
        openRemote();
        return;
      }
      const cmd = commandForKey(e);
      if (!cmd) return;
      // 스페이스·PgUp/PgDn·화살표의 기본 동작(스크롤)은 박스를 흔든다.
      if (e.key === " " || e.key.startsWith("Page") || e.key.startsWith("Arrow")) e.preventDefault();
      dispatch(cmd);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [state.projector, dispatch, openRemote]);

  const cur = STEPS[step];
  const keyHelp = [
    "ESC 종료 · G 가이드 · T 라벨 · K 보정 · R 리모컨",
    "PgDn/PgUp 단계 · ←→ t ∓0.1 · 0 처음으로",
    "Space 재생/정지 · , . 속도 · [ ] 좌우 · ↑↓ 고저",
  ];

  return (
    <div className="min-h-dvh bg-black text-white">
      <ProjectorShell
        active={state.projector}
        proj={state.proj}
        info={[`STEP ${cur.no} · ${cur.title}`]}
        hint={keyHelp}
        onExit={() => dispatch({ type: "exit" })}
      >
        {state.projector && (
          <>
            <PipelineProjectorScene
              proj={state.proj}
              t={state.t}
              debugFit={debugFit}
              onDisp={onDisp}
            />

            {/* 좌상단 단계 라벨 — 랜딩 헤드라인과 같은 규칙으로 페이드한다 */}
            {state.label && (
              <div
                ref={labelRef}
                className="pointer-events-none absolute left-[6%] top-[8%] z-10 max-w-[46%] will-change-[transform,opacity]"
              >
                <div className="font-mono text-[13px] font-bold uppercase tracking-[0.18em] text-[#00C6FF] sm:text-base">
                  STEP {cur.no} · {cur.tag}
                </div>
                <h2 className="mt-2 text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl">
                  {cur.title}
                </h2>
              </div>
            )}

            {state.proj.guides && (
              <div
                ref={clockRef}
                className="pointer-events-none absolute bottom-3 right-3 z-10 rounded-lg bg-black/80 px-2.5 py-1.5 font-mono text-[11px] text-white/70"
              />
            )}
          </>
        )}
      </ProjectorShell>

      {/* ESC 로 나왔을 때 — 링크 하나 없는 검정 화면에 작은 카드만 */}
      {!state.projector && (
        <main className="flex min-h-dvh items-center justify-center p-6">
          <div className="w-full max-w-sm space-y-4 rounded-3xl border border-white/10 bg-white/[0.04] p-6">
            <div>
              <h1 className="text-base font-bold">파이프라인 투사</h1>
              <p className="mt-1.5 text-[11px] leading-relaxed text-white/50">
                랜딩 파이프라인 STEP 00~09 을 L자 가벽(벽 2면 + 바닥, 각 2×2 m)에 아이소로
                영사합니다. 정육면체의 먼 세 면이 실물 세 면이고, 면별 보정은 `K` 로 이
                화면 안에서 합니다.
              </p>
            </div>
            <button
              onClick={() => dispatch({ type: "enter" })}
              className="w-full rounded-2xl bg-[#00C6FF] px-4 py-3 text-sm font-bold text-black transition hover:brightness-110"
            >
              투사 시작
            </button>
            <button
              onClick={openRemote}
              className="w-full rounded-2xl bg-white/[0.08] px-4 py-3 text-sm font-bold text-white/80 transition hover:bg-white/15"
            >
              리모컨 열기
            </button>
            <div className="space-y-1 text-[11px] leading-relaxed text-white/40">
              {keyHelp.map((l) => (
                <p key={l}>{l}</p>
              ))}
            </div>
          </div>
        </main>
      )}

      {/* 팝업이 막혔을 때의 리모컨 — 투사 중(z-50)에도 위에 떠야 한다. */}
      {remoteDrawer && (
        <div className="fixed inset-0 z-[60]">
          <button
            aria-label="리모컨 닫기"
            onClick={() => setRemoteDrawer(false)}
            className="absolute inset-0 cursor-default bg-black/40"
          />
          <div className="absolute inset-y-0 right-0 w-full max-w-[420px] shadow-2xl">
            {/* 같은 창이라 채널을 거치지 않고 dispatch 를 직접 준다. */}
            <PipelineRemotePanel
              state={state}
              connected
              send={dispatch}
              onClose={() => setRemoteDrawer(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
