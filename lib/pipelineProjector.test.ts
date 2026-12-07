import { describe, expect, it } from "vitest";
import {
  applyCommand,
  commandForKey,
  DEFAULT_SPEED,
  stageCenterT,
  type PipelineState,
} from "@/lib/pipelineProjector";
import { DEFAULT_PROJECTOR, ISO_ELEV_DEG } from "@/lib/projector";
import { STAGE_BOUNDS, STEP_COUNT, TIMELINE_MAX, stepFromT } from "@/lib/landing/scroll";

const base: PipelineState = {
  projector: false,
  proj: { ...DEFAULT_PROJECTOR, distance: 8 },
  t: 0,
  playing: false,
  speed: DEFAULT_SPEED,
  label: true,
};

describe("stageCenterT", () => {
  it("각 단계의 중앙 t 는 그 단계 안에 있다", () => {
    for (let i = 0; i < STEP_COUNT; i++) expect(stepFromT(stageCenterT(i))).toBe(i);
  });
  it("마지막 단계는 위 경계가 없으므로 lo + 0.5", () => {
    expect(stageCenterT(STEP_COUNT - 1)).toBeCloseTo(STAGE_BOUNDS[STEP_COUNT - 2] + 0.5, 6);
  });
  it("단조 증가하고 범위 안이다", () => {
    for (let i = 1; i < STEP_COUNT; i++) expect(stageCenterT(i)).toBeGreaterThan(stageCenterT(i - 1));
    expect(stageCenterT(0)).toBeGreaterThanOrEqual(0);
    expect(stageCenterT(STEP_COUNT - 1)).toBeLessThanOrEqual(TIMELINE_MAX);
  });
  it("범위 밖 인덱스는 잘린다", () => {
    expect(stageCenterT(-3)).toBe(stageCenterT(0));
    expect(stageCenterT(99)).toBe(stageCenterT(STEP_COUNT - 1));
  });
});

describe("commandForKey", () => {
  const k = (key: string, shiftKey = false) => commandForKey({ key, shiftKey });
  it("ESC·G·T·Space 는 각각의 토글", () => {
    expect(k("Escape")).toEqual({ type: "exit" });
    expect(k("g")).toEqual({ type: "toggleGuides" });
    expect(k("T")).toEqual({ type: "toggleLabel" });
    expect(k(" ")).toEqual({ type: "togglePlay" });
  });
  it("PgDn/PgUp 은 단계 이동", () => {
    expect(k("PageDown")).toEqual({ type: "stage", dir: 1 });
    expect(k("PageUp")).toEqual({ type: "stage", dir: -1 });
  });
  it("←→ 는 t 를 0.1 씩, Shift 면 5배", () => {
    expect(k("ArrowLeft")).toEqual({ type: "seekDelta", delta: -0.1 });
    expect(k("ArrowRight", true)).toEqual({ type: "seekDelta", delta: 0.5 });
  });
  it("카메라 키 — [ ] ↑↓ 0", () => {
    expect(k("[")).toEqual({ type: "yaw", delta: -1 });
    expect(k("]", true)).toEqual({ type: "yaw", delta: 5 });
    expect(k("ArrowUp")).toEqual({ type: "elev", delta: 1 });
    expect(k("ArrowDown")).toEqual({ type: "elev", delta: -1 });
    expect(k("0")).toEqual({ type: "seek", t: 0 });
  });

  // 소스 쿼드가 카메라를 따라가므로 배율은 화면에 아무 일도 하지 않고 해상도만 깎는다.
  it("+ − 는 아무 명령도 아니다 — 워핑이 배율을 대신한다", () => {
    expect(k("+")).toBeNull();
    expect(k("=")).toBeNull();
    expect(k("-")).toBeNull();
    expect(k("_")).toBeNull();
  });
  it(", . 는 재생 속도", () => {
    expect(k(",")).toEqual({ type: "speed", factor: 1 / 1.25 });
    expect(k(".")).toEqual({ type: "speed", factor: 1.25 });
  });
  it("모르는 키는 null", () => {
    expect(k("q")).toBeNull();
    expect(k("F5")).toBeNull();
  });
});

describe("applyCommand", () => {
  it("enter/exit 는 투사만 바꾼다", () => {
    expect(applyCommand(base, { type: "enter" }).projector).toBe(true);
    expect(applyCommand({ ...base, projector: true }, { type: "exit" }).projector).toBe(false);
  });

  it("seek 은 [0, TIMELINE_MAX] 로 잘린다", () => {
    expect(applyCommand(base, { type: "seek", t: -5 }).t).toBe(0);
    expect(applyCommand(base, { type: "seek", t: 99 }).t).toBe(TIMELINE_MAX);
    expect(applyCommand(base, { type: "seekDelta", delta: -1 }).t).toBe(0);
    expect(applyCommand({ ...base, t: 3 }, { type: "seekDelta", delta: 0.25 }).t).toBeCloseTo(3.25, 6);
  });

  it("stage 이동은 단계 중앙 t 로 가고 재생을 멈춘다", () => {
    // t=0 은 아직 첫 단계 중앙 앞이다 — 첫 PgDn 은 STEP 00 중앙으로 온다.
    const s = applyCommand({ ...base, playing: true }, { type: "stage", dir: 1 });
    expect(s.t).toBeCloseTo(stageCenterT(0), 6);
    expect(s.playing).toBe(false);
    // 단계 3 중앙에서 한 칸씩
    const at3 = { ...base, t: stageCenterT(3) };
    expect(applyCommand(at3, { type: "stage", dir: 1 }).t).toBeCloseTo(stageCenterT(4), 6);
    expect(applyCommand(at3, { type: "stage", dir: -1 }).t).toBeCloseTo(stageCenterT(2), 6);
  });

  it("구간 중간에서도 한 번 누르면 다음/이전 중앙으로 넘어간다", () => {
    const mid = { ...base, t: (stageCenterT(4) + stageCenterT(5)) / 2 };
    expect(applyCommand(mid, { type: "stage", dir: 1 }).t).toBeCloseTo(stageCenterT(5), 6);
    expect(applyCommand(mid, { type: "stage", dir: -1 }).t).toBeCloseTo(stageCenterT(4), 6);
  });

  it("양 끝에서는 더 나가지 않는다", () => {
    const first = { ...base, t: stageCenterT(0) };
    expect(applyCommand(first, { type: "stage", dir: -1 }).t).toBeCloseTo(stageCenterT(0), 6);
    const last = { ...base, t: stageCenterT(STEP_COUNT - 1) };
    expect(applyCommand(last, { type: "stage", dir: 1 }).t).toBeCloseTo(
      stageCenterT(STEP_COUNT - 1),
      6,
    );
  });

  it("gotoStage 는 인덱스를 잘라 중앙으로 간다", () => {
    expect(applyCommand(base, { type: "gotoStage", stage: 7 }).t).toBeCloseTo(stageCenterT(7), 6);
    expect(applyCommand(base, { type: "gotoStage", stage: 42 }).t).toBeCloseTo(
      stageCenterT(STEP_COUNT - 1),
      6,
    );
  });

  it("togglePlay — 끝에서 다시 누르면 처음부터", () => {
    expect(applyCommand(base, { type: "togglePlay" }).playing).toBe(true);
    const end = applyCommand({ ...base, t: TIMELINE_MAX }, { type: "togglePlay" });
    expect(end.playing).toBe(true);
    expect(end.t).toBe(0);
    expect(applyCommand({ ...base, playing: true }, { type: "togglePlay" }).playing).toBe(false);
  });

  it("speed 는 한계 안에서만 곱해진다", () => {
    let s = base;
    for (let i = 0; i < 30; i++) s = applyCommand(s, { type: "speed", factor: 1.25 });
    expect(s.speed).toBeLessThanOrEqual(TIMELINE_MAX / 15 + 1e-9);
    for (let i = 0; i < 60; i++) s = applyCommand(s, { type: "speed", factor: 1 / 1.25 });
    expect(s.speed).toBeGreaterThanOrEqual(TIMELINE_MAX / 600 - 1e-9);
  });

  it("카메라 명령과 리셋", () => {
    let s = applyCommand(base, { type: "yaw", delta: 5 });
    s = applyCommand(s, { type: "elev", delta: 90 }); // 한계에서 멈춘다
    expect(s.proj.yawDeg).toBe(5);
    expect(s.proj.elevDeg).toBe(85);
    const r = applyCommand(s, { type: "resetCamera" });
    expect(r.proj).toMatchObject({ yawDeg: 0, elevDeg: ISO_ELEV_DEG, zoom: 1 });
    expect(applyCommand(base, { type: "elev", delta: -90 }).proj.elevDeg).toBe(2);
  });

  it("가이드·라벨 토글", () => {
    expect(applyCommand(base, { type: "toggleGuides" }).proj.guides).toBe(!base.proj.guides);
    expect(applyCommand(base, { type: "toggleLabel" }).label).toBe(false);
  });

  it("상태를 제자리에서 고치지 않는다", () => {
    const snapshot = JSON.stringify(base);
    applyCommand(base, { type: "seek", t: 5 });
    applyCommand(base, { type: "yaw", delta: 3 });
    expect(JSON.stringify(base)).toBe(snapshot);
  });
});
