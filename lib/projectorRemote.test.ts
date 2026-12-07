import { describe, expect, it } from "vitest";
import { applyCommand, commandForKey, type ProjectorState } from "@/lib/projectorRemote";
import { DEFAULT_PROJECTOR, ISO_ELEV_DEG } from "@/lib/projector";
import { SEASONS } from "@/lib/sun";

const base: ProjectorState = {
  step: 0,
  busy: false,
  projector: true,
  proj: { ...DEFAULT_PROJECTOR, distance: 9 },
  spinning: true,
  sunOn: true,
  seasonKey: SEASONS[1].key,
  hour: 11,
  dayLoop: false,
};

const key = (k: string, shift = false) => ({ key: k, shiftKey: shift });

describe("commandForKey — 키 → 명령", () => {
  it("Escape·g·PgDn·PgUp", () => {
    expect(commandForKey(key("Escape"), 0)).toEqual({ type: "exit" });
    expect(commandForKey(key("g"), 0)).toEqual({ type: "toggleGuides" });
    expect(commandForKey(key("PageDown"), 0)).toEqual({ type: "step", dir: 1 });
    expect(commandForKey(key("PageUp"), 2)).toEqual({ type: "step", dir: -1 });
  });

  it("Space 는 사진 단계면 회전, 3D 단계면 하루 재생", () => {
    expect(commandForKey(key(" "), 1)).toEqual({ type: "toggleSpin" });
    expect(commandForKey(key(" "), 2)).toEqual({ type: "toggleDayLoop" });
  });

  it("Shift 를 누르면 카메라가 5배씩 움직인다", () => {
    expect(commandForKey(key("["), 0)).toEqual({ type: "yaw", delta: -1 });
    expect(commandForKey(key("]", true), 0)).toEqual({ type: "yaw", delta: 5 });
    expect(commandForKey(key("ArrowUp", true), 0)).toEqual({ type: "elev", delta: 5 });
    expect(commandForKey(key("ArrowDown"), 0)).toEqual({ type: "elev", delta: -1 });
  });

  // 소스 쿼드가 카메라를 따라가므로 배율은 화면에 아무 일도 하지 않고 해상도만 깎는다.
  it("+ − 는 아무 명령도 아니다 — 워핑이 배율을 대신한다", () => {
    expect(commandForKey(key("+"), 0)).toBeNull();
    expect(commandForKey(key("="), 0)).toBeNull();
    expect(commandForKey(key("-"), 0)).toBeNull();
    expect(commandForKey(key("_"), 0)).toBeNull();
  });

  it("0 은 카메라 리셋", () => {
    expect(commandForKey(key("0"), 0)).toEqual({ type: "resetCamera" });
  });

  it("햇빛 키는 3D 단계에만 있다", () => {
    expect(commandForKey(key("s"), 1)).toBe(null);
    expect(commandForKey(key("s"), 3)).toEqual({ type: "toggleSun" });
    expect(commandForKey(key("ArrowLeft"), 1)).toBe(null);
    expect(commandForKey(key("ArrowLeft"), 2)).toEqual({ type: "hourDelta", delta: -0.25 });
    expect(commandForKey(key("ArrowRight"), 2)).toEqual({ type: "hourDelta", delta: 0.25 });
    expect(commandForKey(key("3"), 2)).toEqual({ type: "season", key: SEASONS[2].key });
    expect(commandForKey(key("3"), 0)).toBe(null);
  });

  it("모르는 키는 null", () => {
    expect(commandForKey(key("q"), 0)).toBe(null);
  });
});

describe("applyCommand — 상태 전이", () => {
  it("step 은 stepAfterKey 규칙을 탄다 (끝에서 멈추고 busy 면 무시)", () => {
    expect(applyCommand(base, { type: "step", dir: 1 }).step).toBe(1);
    expect(applyCommand(base, { type: "step", dir: -1 }).step).toBe(0);
    expect(applyCommand({ ...base, step: 3 }, { type: "step", dir: 1 }).step).toBe(3);
    expect(applyCommand({ ...base, busy: true }, { type: "step", dir: 1 }).step).toBe(0);
  });

  it("gotoStep 은 0~3 으로 자르고 busy 면 무시한다", () => {
    expect(applyCommand(base, { type: "gotoStep", step: 9 }).step).toBe(3);
    expect(applyCommand(base, { type: "gotoStep", step: -2 }).step).toBe(0);
    expect(applyCommand({ ...base, busy: true }, { type: "gotoStep", step: 2 }).step).toBe(0);
  });

  it("고도는 2~85° 로 자른다", () => {
    expect(applyCommand(base, { type: "elev", delta: 999 }).proj.elevDeg).toBe(85);
    expect(applyCommand(base, { type: "elev", delta: -999 }).proj.elevDeg).toBe(2);
  });

  it("시각은 0~24 로 자른다", () => {
    expect(applyCommand(base, { type: "hour", value: 30 }).hour).toBe(24);
    expect(applyCommand({ ...base, hour: 0.1 }, { type: "hourDelta", delta: -0.25 }).hour).toBe(0);
    expect(applyCommand(base, { type: "hourDelta", delta: 0.25 }).hour).toBeCloseTo(11.25, 6);
  });

  it("카메라 리셋은 아이소 기본값으로 되돌린다", () => {
    const moved = applyCommand(
      applyCommand(base, { type: "yaw", delta: 12 }),
      { type: "elev", delta: 7 },
    );
    const reset = applyCommand(moved, { type: "resetCamera" });
    expect(reset.proj).toMatchObject({ yawDeg: 0, elevDeg: ISO_ELEV_DEG, zoom: 1 });
  });

  it("햇빛·계절·하루 재생·투사 시작/종료", () => {
    expect(applyCommand(base, { type: "toggleSun" }).sunOn).toBe(false);
    expect(applyCommand(base, { type: "sunOn", on: false }).sunOn).toBe(false);
    expect(applyCommand(base, { type: "season", key: "winter" }).seasonKey).toBe("winter");
    expect(applyCommand(base, { type: "season", key: "없음" }).seasonKey).toBe(base.seasonKey);
    expect(applyCommand(base, { type: "toggleDayLoop" }).dayLoop).toBe(true);
    expect(applyCommand({ ...base, projector: false }, { type: "enter" }).projector).toBe(true);
    expect(applyCommand(base, { type: "exit" }).projector).toBe(false);
  });

  it("원래 상태를 건드리지 않는다", () => {
    applyCommand(base, { type: "yaw", delta: 5 });
    expect(base.proj.yawDeg).toBe(0);
  });
});
