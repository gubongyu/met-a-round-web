"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRevealOnTopHover } from "@/lib/useRevealOnTopHover";
import { Stepper, STEPS } from "@/components/Stepper";
import { ScanPhotos } from "@/components/ScanPhotos";
import { ScanOverlay } from "@/components/ScanOverlay";
import { Room3D } from "@/components/Room3D";
import { ProjectorShell } from "@/components/ProjectorShell";
import {
  ProjectorScene,
  type ProjectorStage,
  type ProjectorSun,
} from "@/components/ProjectorScene";
import {
  DEFAULT_PROJECTOR,
  type ProjectorParams,
} from "@/lib/projector";
import {
  applyCommand,
  commandForKey,
  useProjectorChannel,
  type ProjectorCommand,
  type ProjectorState,
} from "@/lib/projectorRemote";
import { RemotePanel } from "@/components/RemotePanel";
import { ROOM_DIMS, ROOM_EDGES, ROOM_SOUTH, ROOM_VERTICES, ROOM_WINDOWS } from "@/lib/roomScan";
import type { FurnitureItem } from "@/lib/room3d";
import { SEASONS } from "@/lib/sun";

// 추정 연출 시간(ms) — 실제 계산은 이미 구워져 있고, 단계 전환만 보여준다.
const ESTIMATE_MS = 1400;

export default function Page() {
  // 마우스가 화면 위쪽(또는 바 위)에 있을 때만 내려온다. 터치 기기는 스크롤 방향 폴백.
  const topBarRef = useRef<HTMLDivElement | null>(null);
  const hideTopBar = useRevealOnTopHover(topBarRef);
  const [step, setStep] = useState(0);
  const [maxReached, setMaxReached] = useState(0);
  const [busy, setBusy] = useState(false);
  // 빔프로젝터 투사 모드 — 네 단계가 모두 같은 투사 화면 안에서 돌아가므로 페이지가 소유한다.
  const [projector, setProjector] = useState(false);
  // 투사는 웹 UI 에서 숨긴다 — /simulation?projector=1 로 직접 들어와야만 열린다.
  // (심사·시연장에서 관객이 버튼을 눌러 투사 화면이 튀어나오지 않게)
  const [projectorEnabled, setProjectorEnabled] = useState(false);
  const projectorEnabledRef = useRef(false);
  const [proj, setProj] = useState<ProjectorParams>({ ...DEFAULT_PROJECTOR, distance: 9 });
  // 배치한 가구도 페이지가 소유한다 — Room3D 가 언마운트돼도 배치가 살아남아야 한다.
  const [items, setItems] = useState<FurnitureItem[]>([]);
  // 투사 stage 0·1 의 회전 — Space 로 멈췄다 이어 돌린다.
  const [spinning, setSpinning] = useState(true);
  // 투사 stage 2·3 의 햇빛 — 리모컨도 같은 값을 바꾸므로 페이지가 소유한다.
  const [sun, setSun] = useState<ProjectorSun>({
    on: true,
    seasonKey: SEASONS[1].key,
    hour: 11,
    dayLoop: false,
  });

  function goto(i: number) {
    setStep(i);
    setMaxReached((m) => Math.max(m, i));
  }

  function runEstimate() {
    setBusy(true);
    goto(1);
    window.setTimeout(() => {
      setBusy(false);
      setMaxReached((m) => Math.max(m, 1));
    }, ESTIMATE_MS);
  }

  // 하루 재생 — Room3D 와 같은 규칙(05→20시를 약 20초).
  useEffect(() => {
    if (!projector || !sun.dayLoop) return;
    const id = window.setInterval(() => {
      setSun((s) => ({ ...s, hour: s.hour >= 20 ? 5 : Math.round((s.hour + 0.05) * 100) / 100 }));
    }, 60);
    return () => window.clearInterval(id);
  }, [projector, sun.dayLoop]);

  // ── 명령 한 곳으로 모으기 ────────────────────────────────────────────────
  // 투사 화면을 움직이는 길은 키보드와 리모컨 둘이다. 둘이 각자 setState 를 부르면
  // 규칙이 갈라지므로, 상태 전이는 순수 리듀서(applyCommand) 하나만 타게 한다.
  const state: ProjectorState = {
    step,
    busy,
    projector,
    proj,
    spinning,
    sunOn: sun.on,
    seasonKey: sun.seasonKey,
    hour: sun.hour,
    dayLoop: sun.dayLoop,
  };
  // 리스너·채널 콜백이 늘 최신 상태를 보도록 ref 로 들고 있는다.
  const stateRef = useRef(state);
  stateRef.current = state;

  const dispatch = useCallback((cmd: ProjectorCommand) => {
    // URL 로 열지 않은 페이지에서는 진입 명령을 버린다 (리모컨의 '투사 시작' 포함).
    if (cmd.type === "enter" && !projectorEnabledRef.current) return;
    const prev = stateRef.current;
    const next = applyCommand(prev, cmd);
    if (next === prev) return;
    if (next.projector !== prev.projector) setProjector(next.projector);
    if (next.proj !== prev.proj) setProj(next.proj);
    if (next.spinning !== prev.spinning) setSpinning(next.spinning);
    if (
      next.sunOn !== prev.sunOn ||
      next.seasonKey !== prev.seasonKey ||
      next.hour !== prev.hour ||
      next.dayLoop !== prev.dayLoop
    ) {
      setSun({ on: next.sunOn, seasonKey: next.seasonKey, hour: next.hour, dayLoop: next.dayLoop });
    }
    let busyNow = prev.busy;
    if (next.step !== prev.step) {
      // 0 → 1 만은 추정 연출을 거쳐 간다 — 리듀서는 결과 단계만 알고 연출은 모른다.
      if (prev.step === 0 && next.step === 1) {
        runEstimate();
        busyNow = true;
      } else {
        goto(next.step);
      }
    }
    // 같은 틱에 명령이 연달아 와도 어긋나지 않게 즉시 반영해 둔다(렌더가 곧 덮어쓴다).
    stateRef.current = { ...next, busy: busyNow };
    // goto/runEstimate 는 렌더마다 새로 만들어지지만 하는 일이 같다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ?projector=1 — 카드를 보이고 곧바로 투사에 들어간다. useSearchParams 대신 location 을
  // 읽는 이유: 이 페이지는 클라이언트 컴포넌트 하나라 Suspense 경계를 두는 편익이 없다.
  useEffect(() => {
    const on = new URLSearchParams(window.location.search).has("projector");
    projectorEnabledRef.current = on;
    setProjectorEnabled(on);
    if (on) dispatch({ type: "enter" });
  }, [dispatch]);

  // 리모컨 — 별도 창으로 띄우고, 팝업이 막히면 같은 페이지 위 드로어로 대신한다.
  useProjectorChannel(state, dispatch);
  const [remoteDrawer, setRemoteDrawer] = useState(false);

  function openRemote() {
    const win = window.open(
      "/simulation/remote",
      "metaround-remote",
      "width=420,height=760,popup=yes",
    );
    // 팝업 차단 — 같은 창 안에서라도 조작할 수 있어야 한다.
    if (!win) setRemoteDrawer(true);
  }

  // 투사 중 단축키 — 리스너는 이 하나뿐이다. 키는 명령으로 바꿔 dispatch 로만 보낸다.
  useEffect(() => {
    if (!projector) return;
    const onKey = (e: KeyboardEvent) => {
      // R — 투사 중에는 카드가 셸에 가려 버튼을 누를 수 없으니 키로 연다.
      if (e.key === "r" || e.key === "R") {
        openRemote();
        return;
      }
      const cmd = commandForKey(e, step);
      if (!cmd) return;
      // 스페이스·PgUp/PgDn·화살표의 기본 동작은 스크롤이다 — 뒤 페이지가 밀리면
      // 투사 박스 밖이 어긋난다.
      if (e.key === " " || e.key.startsWith("Page") || e.key.startsWith("Arrow")) {
        e.preventDefault();
      }
      dispatch(cmd);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [projector, step, dispatch]);

  return (
    <>
      {/* 랜딩과 통일한 은은한 상단 시안 글로우 */}
      <div className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_50%_-10%,rgba(0,198,255,0.10),transparent_55%)]" />

      {/* frosted 스티키 탑바 — 아래로 스크롤하면 접힌다 */}
      <div
        ref={topBarRef}
        className={[
          "sticky top-0 z-30 border-b border-[rgba(20,40,160,0.08)] bg-[rgba(243,246,252,0.75)] backdrop-blur-xl transition-transform duration-300 ease-out",
          hideTopBar ? "-translate-y-full" : "translate-y-0",
        ].join(" ")}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-accent text-sm font-black text-white">
              m
            </span>
            <span className="text-[15px] font-bold tracking-tight text-strong">
              met·a·round
            </span>
          </Link>
          <span className="mono-label rounded-lg bg-tint px-2.5 py-1">Simulation</span>
        </div>
      </div>

      <main className="mx-auto max-w-5xl space-y-12 px-6 pb-24 pt-12">
        {/* 애플식 히어로 */}
        <header className="rise space-y-5 pt-6 text-center">
          <div className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-accent">
            REAL PHOTOS · IN-BROWSER
          </div>
          <h1 className="mx-auto max-w-2xl text-4xl font-extrabold leading-[1.12] tracking-tight text-strong sm:text-5xl">
            실제 사진 4장으로 완성하는
            <br />
            <span className="text-accent">3D 공간</span>
          </h1>
          <p className="mx-auto max-w-lg text-[15px] leading-relaxed text-body">
            촬영한 방 사진에서 코너와 벽 경계를 추정하고, {ROOM_DIMS.width}m ×{" "}
            {ROOM_DIMS.depth}m × {ROOM_DIMS.height}m 실측 3D 룸으로 재구성한 뒤 가구까지
            배치합니다.
          </p>
        </header>

        <Stepper current={step} onSelect={goto} maxReached={maxReached} />

        <ProjectorShell
          active={projector}
          proj={proj}
          info={[`STEP ${step + 1} · ${STEPS[step]}`]}
          onExit={() => dispatch({ type: "exit" })}
        >
          {projector ? (
            /* 투사 중에는 단계와 무관하게 이 씬 하나가 박스를 채운다 — 카메라가 고정이라
               한 번 잡아 둔 보정 네 모서리가 단계를 넘겨도 그대로다. */
            <ProjectorScene
              stage={step as ProjectorStage}
              proj={proj}
              items={items}
              spinning={spinning}
              sun={sun}
            />
          ) : (
            <>
              {step === 0 && <ScanPhotos busy={busy} onStart={runEstimate} />}

              {step === 1 &&
                (busy ? (
                  <div className="toss-card rise flex flex-col items-center justify-center gap-5 py-24 text-center">
                    <span className="h-10 w-10 animate-spin rounded-full border-[3px] border-tint-strong border-t-accent" />
                    <div className="space-y-1.5">
                      <p className="text-[15px] font-bold text-strong">
                        사진 속 공간의 코너와 벽 경계를 추정하고 있습니다
                      </p>
                      <p className="text-sm text-weak">잠시만 기다려 주세요…</p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-5">
                    <ScanOverlay />
                    <button onClick={() => goto(2)} className="toss-btn-primary">
                      3D 구조 만들기
                    </button>
                  </div>
                ))}

              {step >= 2 && (
                <div className="space-y-5">
                  <Room3D
                    vertices={ROOM_VERTICES}
                    edges={ROOM_EDGES}
                    showFurniture={step === 3}
                    windows={ROOM_WINDOWS}
                    south={ROOM_SOUTH}
                    items={items}
                    onItemsChange={setItems}
                  />
                  {step === 2 && (
                    <button onClick={() => goto(3)} className="toss-btn-primary">
                      가구 배치하기
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </ProjectorShell>

        {/* 빔프로젝터 투사 — 일반 방문자에게는 숨기고 ?projector=1 로 들어왔을 때만 보인다 */}
        {projectorEnabled && (
        <div className="toss-card grid gap-5 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-strong">빔프로젝터 투사</h3>
            <p className="text-[11px] leading-relaxed text-weak">
              L자 가벽(벽 2면 + 바닥) 모서리에 쏘는 시연용. 고정 아이소 카메라로 세 면이
              항상 같은 자리에 오게 렌더하고, 면별 보정은 `K` 로 이 화면 안에서 합니다.
            </p>
            <p className="text-[11px] leading-relaxed text-weak">
              ESC 종료 · G 가이드 · PgUp/PgDn 단계 · Space 회전(사진)/하루 재생(3D) ·
              [ ] 좌우 · ↑↓ 고저 · 0 카메라 리셋 (Shift 로 5배씩) · K 보정 ·
              3D 단계에서 ←→ 시각 · 1~4 계절 · S 햇빛 · R 리모컨
            </p>
            <p className="text-[11px] leading-relaxed text-weak">
              투사 창을 확장 모니터에 두고 이 화면에서 조작하려면 <b>리모컨 열기</b>. 팝업이
              막히면 같은 창에 드로어로 뜹니다.
            </p>
          </div>
          <div className="space-y-2.5 sm:min-w-[220px]">
            <button onClick={() => dispatch({ type: "enter" })} className="toss-btn-primary w-full">
              투사 시작
            </button>
            <button onClick={openRemote} className="toss-btn-ghost w-full">
              리모컨 열기
            </button>
          </div>
        </div>
        )}

      </main>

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
            <RemotePanel
              state={state}
              connected
              send={dispatch}
              onClose={() => setRemoteDrawer(false)}
            />
          </div>
        </div>
      )}
    </>
  );
}
