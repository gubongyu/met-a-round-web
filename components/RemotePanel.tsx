"use client";

import { STEPS } from "@/components/Stepper";
import {
  ISO_ELEV_DEG,
  PROJECTOR_STEP_MAX,
} from "@/lib/projector";
import type { ProjectorCommand, ProjectorState } from "@/lib/projectorRemote";
import { formatHour, SEASONS } from "@/lib/sun";

/**
 * components/RemotePanel.tsx — 투사 화면 리모컨
 *
 * 투사 창은 확장 모니터에 두고 손대지 않는다. 조작은 전부 이 패널에서 한다 — 별도 창
 * (`/simulation/remote`)으로 띄우거나, 팝업이 막히면 같은 페이지 위 드로어로 뜬다.
 * 어느 쪽이든 하는 일은 같다: 투사 페이지의 `ProjectorState` 를 받아 그리고, 명령을 보낸다.
 * 상태를 스스로 갖지 않으므로 두 창의 화면이 어긋날 여지가 없다.
 */

/** 시각 슬라이더 범위 — 해가 떠 있는 시간대만 다룬다. */
const HOUR_LO = 4;
const HOUR_HI = 20;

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

/** 값을 조금씩 밀고 당기는 버튼 묶음 — 카메라 미세 조정용. */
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
  unit?: boolean; // false 면 버튼에 숫자 없이 − / + 만 (배율처럼 단위가 배수일 때)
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
        <span className="w-16 shrink-0 text-center font-mono text-[12px] text-strong">
          {value}
        </span>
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

export function RemotePanel({
  state,
  connected,
  send,
  onClose,
}: {
  state: ProjectorState | null;
  connected: boolean;
  send: (cmd: ProjectorCommand) => void;
  onClose?: () => void;
}) {
  const stage = state?.step ?? 0;
  const busy = state?.busy ?? false;
  const live = state !== null;
  const season = SEASONS.find((s) => s.key === state?.seasonKey) ?? SEASONS[1];

  return (
    <div className="flex h-full flex-col bg-[var(--color-bg)]">
      {/* 헤더 — 연결 상태와 투사 켜고 끄기 */}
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
            투사 페이지(<span className="font-mono">/simulation</span>)를 열어 두세요. 같은
            브라우저의 다른 창이면 자동으로 이어집니다.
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
        </Section>

        <Section title="단계">
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-tint p-1">
            {STEPS.map((label, i) => (
              <button
                key={label}
                onClick={() => send({ type: "gotoStep", step: i })}
                disabled={!live || busy}
                className={[
                  "toss-segment px-2 text-[13px] disabled:pointer-events-none disabled:opacity-40",
                  stage === i ? "bg-white text-strong shadow-sm" : "text-weak hover:text-body",
                ].join(" ")}
              >
                {i + 1}. {label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => send({ type: "step", dir: -1 })}
              disabled={!live || busy || stage <= 0}
              className="toss-btn-ghost"
            >
              ◀ 이전
            </button>
            <button
              onClick={() => send({ type: "step", dir: 1 })}
              disabled={!live || busy || stage >= PROJECTOR_STEP_MAX}
              className="toss-btn-ghost"
            >
              다음 ▶
            </button>
          </div>
          {busy && <p className="text-[13px] text-weak">추정 연출이 끝나기를 기다리는 중…</p>}
        </Section>

        {stage <= 1 ? (
          <Section title="사진">
            <Toggle
              label="회전"
              on={state?.spinning ?? false}
              disabled={!live}
              onClick={() => send({ type: "toggleSpin" })}
            />
          </Section>
        ) : (
          <Section title="햇빛">
            <Toggle
              label="시간별 햇빛"
              on={state?.sunOn ?? false}
              disabled={!live}
              onClick={() => send({ type: "sunOn", on: !(state?.sunOn ?? false) })}
            />
            <div className="grid grid-cols-4 gap-1 rounded-2xl bg-tint p-1">
              {SEASONS.map((s) => (
                <button
                  key={s.key}
                  onClick={() => send({ type: "season", key: s.key })}
                  disabled={!live}
                  className={[
                    "toss-segment px-0 text-[12px] disabled:pointer-events-none disabled:opacity-40",
                    season.key === s.key
                      ? "bg-white text-strong shadow-sm"
                      : "text-weak hover:text-body",
                  ].join(" ")}
                >
                  {s.label.split(" ")[0]}
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-semibold text-weak">시각</span>
                <span className="font-mono text-strong">{formatHour(state?.hour ?? 11)}</span>
              </div>
              <input
                type="range"
                min={HOUR_LO}
                max={HOUR_HI}
                step={0.25}
                value={state?.hour ?? 11}
                disabled={!live}
                onChange={(e) => send({ type: "hour", value: Number(e.target.value) })}
                className="w-full"
              />
            </div>
            <Toggle
              label="하루 재생"
              on={state?.dayLoop ?? false}
              disabled={!live}
              onClick={() => send({ type: "toggleDayLoop" })}
            />
          </Section>
        )}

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
              ["G", "정렬 가이드"],
              ["PgUp / PgDn", "단계 이동"],
              ["Space", "회전(사진) / 하루 재생(3D)"],
              ["[ ]  ↑↓", "좌우 · 고저 (Shift 5배)"],
              ["0", "카메라 리셋"],
              ["← →", "시각 15분 (3D)"],
              ["1~4", "계절 (3D)"],
              ["S", "햇빛 켜기/끄기 (3D)"],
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
