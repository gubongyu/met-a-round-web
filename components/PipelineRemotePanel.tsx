"use client";

import { STEPS } from "@/lib/landing/steps";
import { STEP_COUNT, TIMELINE_MAX, stepFromT } from "@/lib/landing/scroll";
import { ISO_ELEV_DEG } from "@/lib/projector";
import type { PipelineCommand, PipelineState } from "@/lib/pipelineProjector";

/**
 * components/PipelineRemotePanel.tsx — 파이프라인 투사 리모컨
 *
 * 투사 창은 확장 모니터에 두고 손대지 않는다. 조작은 전부 이 패널에서 한다 — 별도 창
 * (`/projector/pipeline/remote`)이거나, 팝업이 막히면 투사 페이지 위 드로어다.
 * 상태를 스스로 갖지 않고 받은 `PipelineState` 를 그리기만 하므로 두 창이 어긋날 수 없다.
 */

/** 완주 시간(초) 프리셋 — 속도는 이 값으로 나눈 t/초 다. */
const FINISH_PRESETS = [30, 60, 90, 180];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="mono-label">{title}</h3>
      {children}
    </section>
  );
}

function Toggle({
  label,
  on,
  disabled,
  onClick,
}: {
  label: string;
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={[
        "flex w-full items-center justify-between rounded-2xl px-4 py-3 text-sm font-bold transition-all disabled:pointer-events-none disabled:opacity-40",
        on ? "bg-accent text-white" : "bg-tint text-body hover:bg-tint-strong",
      ].join(" ")}
    >
      {label}
      <span className={on ? "text-white/80" : "text-weak"}>{on ? "ON" : "OFF"}</span>
    </button>
  );
}

function Nudge({
  label,
  value,
  steps,
  unit = true,
  onNudge,
  onReset,
}: {
  label: string;
  value: string;
  steps: number[];
  unit?: boolean;
  onNudge: (delta: number) => void;
  onReset?: () => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-12 shrink-0 text-[13px] font-semibold text-weak">{label}</span>
      <div className="flex flex-1 items-center gap-1">
        {steps.map((s) => (
          <button
            key={`m${s}`}
            onClick={() => onNudge(-s)}
            className="toss-segment flex-1 bg-tint px-0 text-[13px] text-body hover:bg-tint-strong"
          >
            {unit ? `−${s}` : "−"}
          </button>
        ))}
        <span className="w-16 shrink-0 text-center font-mono text-[12px] text-strong">{value}</span>
        {steps.map((s) => (
          <button
            key={`p${s}`}
            onClick={() => onNudge(s)}
            className="toss-segment flex-1 bg-tint px-0 text-[13px] text-body hover:bg-tint-strong"
          >
            {unit ? `+${s}` : "+"}
          </button>
        ))}
      </div>
      {onReset && (
        <button
          onClick={onReset}
          className="toss-segment shrink-0 bg-tint px-2.5 text-[13px] text-body hover:bg-tint-strong"
        >
          리셋
        </button>
      )}
    </div>
  );
}

export function PipelineRemotePanel({
  state,
  connected,
  send,
  onClose,
}: {
  state: PipelineState | null;
  connected: boolean;
  send: (cmd: PipelineCommand) => void;
  onClose?: () => void;
}) {
  const live = state !== null;
  const t = state?.t ?? 0;
  const step = stepFromT(t);
  const speed = state?.speed ?? TIMELINE_MAX / 90;
  const finish = Math.round(TIMELINE_MAX / speed);

  return (
    <div className="flex h-full flex-col bg-[var(--color-bg)]">
      <header className="flex items-center justify-between border-b border-[rgba(20,40,160,0.10)] bg-white/70 px-5 py-3.5 backdrop-blur-xl">
        <div className="flex items-center gap-2.5">
          <span
            className={[
              "h-2 w-2 rounded-full",
              connected ? "bg-accent" : "bg-[rgba(20,40,160,0.25)]",
            ].join(" ")}
          />
          <span className="text-[13px] font-bold text-strong">
            {connected ? "연결됨" : "투사 창을 찾는 중…"}
          </span>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="toss-segment bg-tint px-3 text-[13px] text-body hover:bg-tint-strong"
          >
            닫기
          </button>
        )}
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
        {!connected && (
          <p className="rounded-2xl bg-tint px-4 py-3 text-[13px] leading-relaxed text-body">
            투사 페이지(<span className="font-mono">/projector/pipeline</span>)를 열어 두세요.
            같은 브라우저의 다른 창이면 자동으로 이어집니다.
          </p>
        )}

        <Section title="투사">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => send({ type: "enter" })}
              disabled={!live || state.projector}
              className="toss-btn-primary"
            >
              투사 시작
            </button>
            <button
              onClick={() => send({ type: "exit" })}
              disabled={!live || !state.projector}
              className="toss-btn-ghost"
            >
              투사 종료
            </button>
          </div>
          <Toggle
            label="정렬 가이드"
            on={state?.proj.guides ?? false}
            disabled={!live}
            onClick={() => send({ type: "toggleGuides" })}
          />
          <Toggle
            label="단계 라벨"
            on={state?.label ?? false}
            disabled={!live}
            onClick={() => send({ type: "toggleLabel" })}
          />
        </Section>

        <Section title="단계">
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-tint p-1">
            {STEPS.map((s, i) => (
              <button
                key={s.no}
                onClick={() => send({ type: "gotoStage", stage: i })}
                disabled={!live}
                className={[
                  "toss-segment flex items-center gap-1.5 px-2 text-[12px] disabled:pointer-events-none disabled:opacity-40",
                  step === i ? "bg-white text-strong shadow-sm" : "text-weak hover:text-body",
                ].join(" ")}
              >
                <span className="font-mono font-bold">{s.no}</span>
                <span className="truncate">{s.tag}</span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => send({ type: "stage", dir: -1 })}
              disabled={!live || step <= 0}
              className="toss-btn-ghost"
            >
              ◀ 이전
            </button>
            <button
              onClick={() => send({ type: "stage", dir: 1 })}
              disabled={!live || step >= STEP_COUNT - 1}
              className="toss-btn-ghost"
            >
              다음 ▶
            </button>
          </div>
          <p className="text-[12px] text-weak">{STEPS[step].title}</p>
        </Section>

        <Section title="타임라인">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[13px]">
              <span className="font-semibold text-weak">t</span>
              <span className="font-mono text-strong">
                {t.toFixed(2)} / {TIMELINE_MAX}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={TIMELINE_MAX}
              step={0.05}
              value={t}
              disabled={!live}
              onChange={(e) => send({ type: "seek", t: Number(e.target.value) })}
              className="w-full"
            />
          </div>
          <Toggle
            label="자동 재생"
            on={state?.playing ?? false}
            disabled={!live}
            onClick={() => send({ type: "togglePlay" })}
          />
          <div className="grid grid-cols-4 gap-1 rounded-2xl bg-tint p-1">
            {FINISH_PRESETS.map((sec) => (
              <button
                key={sec}
                onClick={() => send({ type: "speed", factor: TIMELINE_MAX / sec / speed })}
                disabled={!live}
                className={[
                  "toss-segment px-0 text-[12px] disabled:pointer-events-none disabled:opacity-40",
                  finish === sec ? "bg-white text-strong shadow-sm" : "text-weak hover:text-body",
                ].join(" ")}
              >
                {sec}s
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => send({ type: "seekDelta", delta: -0.1 })}
              disabled={!live}
              className="toss-btn-ghost"
            >
              − 0.1
            </button>
            <button
              onClick={() => send({ type: "seekDelta", delta: 0.1 })}
              disabled={!live}
              className="toss-btn-ghost"
            >
              + 0.1
            </button>
          </div>
        </Section>

        <Section title="카메라">
          <Nudge
            label="좌우"
            value={`${(state?.proj.yawDeg ?? 0) > 0 ? "+" : ""}${state?.proj.yawDeg ?? 0}°`}
            steps={[5, 1]}
            onNudge={(delta) => send({ type: "yaw", delta })}
          />
          <Nudge
            label="고저"
            value={`${(state?.proj.elevDeg ?? ISO_ELEV_DEG).toFixed(1)}°`}
            steps={[5, 1]}
            onNudge={(delta) => send({ type: "elev", delta })}
            onReset={() => send({ type: "resetCamera" })}
          />
        </Section>

        <Section title="키보드 (투사 창에 포커스가 있을 때)">
          <dl className="space-y-1 text-[12px] leading-relaxed text-weak">
            {[
              ["ESC", "투사 종료"],
              ["G / T", "정렬 가이드 / 단계 라벨"],
              ["PgUp / PgDn", "이전 · 다음 단계 중앙"],
              ["Space", "자동 재생 / 정지"],
              ["← →", "t ∓0.1 (Shift 5배)"],
              [", .", "재생 속도 ÷ × 1.25"],
              ["0", "처음으로"],
              ["[ ]  ↑↓", "좌우 · 고저 (Shift 5배)"],
              ["R", "리모컨 열기"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3">
                <dt className="font-mono text-strong">{k}</dt>
                <dd className="text-right">{v}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </div>
    </div>
  );
}
