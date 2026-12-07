"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  defaultWarpPoints,
  nudge,
  parseWarpOrNull,
  serializeWarp,
  WARP_KEYS,
  WARP_STORAGE_KEY,
  type WarpKey,
  type WarpPoints,
} from "@/lib/projectorWarp";

/**
 * lib/useProjectorWarp.ts — 투사 코너핀 보정의 상태·키·저장
 *
 * 보정값은 콘텐츠가 아니라 **실물 세팅(프로젝터 위치 + 가벽)**의 속성이라, 두 투사
 * 페이지가 localStorage 한 벌을 공유한다.
 *
 * 키 리스너는 **캡처 단계**에 붙고, 보정 모드에서는 `stopImmediatePropagation()` 으로
 * 페이지의 기존 window 리스너(버블 단계)를 전부 막는다. 그래서 `←→`(t 이동)·`0`(처음
 * 으로)·`[ ]`(카메라)와 섞이지 않고, 페이지 쪽 키 핸들러는 손댈 필요가 없다.
 *
 * 저장 규칙: **로드는 절대 되쓰지 않는다. 저장은 `commit` 을 지나는 변경에만 일어난다.**
 * 저장을 "상태가 있다"의 부수효과(useEffect)로 모델링하면 마운트 시 로드 effect가
 * 아직 이전 렌더의 기본값을 들고 있는 저장 effect를 먼저 트리거해, 저장된 보정값을
 * 기본값으로 순간적으로 덮어쓰는 사고가 난다. 그래서 저장은 effect가 아니라 상태를
 * 바꾸는 setter(`commit`) 안에서, 사람이 실제로 움직였을 때만 일어나게 한다.
 *
 * 활성 규칙: **투사 중이 아닐 때 이 리스너는 아무것도 하지 않는다** — 안 보이는 보정
 * 모드가 페이지 키를 삼키면 원인을 찾을 수 없다.
 */

export type ProjectorWarp = {
  points: WarpPoints;
  editing: boolean;
  selected: WarpKey;
  setPoints: (p: WarpPoints) => void;
  select: (k: WarpKey) => void;
};

/** 보정값을 씬에게 내려 주는 통로 — `ProjectorShell` 이 provider 다. */
export const ProjectorWarpContext = createContext<WarpPoints | null>(null);

/** 씬에서 쓴다. provider 밖이면 null 이고, 그때는 워핑 없이 그대로 그린다. */
export function useWarpPoints(): WarpPoints | null {
  return useContext(ProjectorWarpContext);
}

/** 미세조정 한 번에 움직이는 픽셀 (Shift 는 10배). */
const NUDGE_PX = 1;
const NUDGE_COARSE = 10;

export function useProjectorWarp<T extends HTMLElement>(
  ratio: number,
  boxRef: React.RefObject<T | null>,
  active: boolean,
): ProjectorWarp {
  const [points, setPoints] = useState<WarpPoints>(() => defaultWarpPoints(ratio));
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<WarpKey>("cornerInner");

  // 투사가 꺼지면 보정 모드도 강제로 닫는다 — ESC 로 투사를 나갔는데 안 보이는 편집
  // 모드만 남아 있다가, 다시 들어왔을 때 느닷없이 되살아나는 걸 막는다.
  useEffect(() => {
    if (!active) setEditing(false);
  }, [active]);

  // 저장값은 클라이언트에서만 읽는다 (서버 렌더에는 localStorage 가 없다).
  // 사람이 맞춰 둔 보정이 있으면 그것을 쓰고, 없으면 그 비율의 기본 정육각형을 쓴다.
  const didLoad = useRef(false);
  /** 사람이 맞춰 둔 보정인가 — 저장값을 읽었거나 `commit` 을 지났으면 참. */
  const calibrated = useRef(false);
  useEffect(() => {
    if (didLoad.current) return;
    didLoad.current = true;
    let stored: WarpPoints | null = null;
    try {
      stored = parseWarpOrNull(window.localStorage.getItem(WARP_STORAGE_KEY));
    } catch {
      stored = null; // 저장이 막힌 환경 — 기본값으로 시작한다
    }
    if (stored) calibrated.current = true;
    setPoints(stored ?? defaultWarpPoints(ratio));
  }, [ratio]);

  /**
   * 아직 사람이 손대지 않은 **기본값은 창 비율을 따라간다**.
   *
   * 기본 정육각형은 비율마다 모양이 다른데, 마운트 시점에는 서버 렌더용 대체 비율밖에
   * 없다. 셸이 창을 재서 진짜 비율이 들어오거나 F11 로 전체화면에 들어가면 그때 다시
   * 잡아야 한다 — 안 그러면 기본 육각형이 실제 정육면체 실루엣과 어긋난 채로 남고,
   * 운영자는 이미 틀어진 자리에서 보정을 시작하게 된다.
   *
   * 사람이 맞춰 둔 보정은 절대 건드리지 않는다. 자동 리셋은 멀쩡한 보정을 조용히
   * 날려버리는 쪽이 더 나쁘다 — 그때는 `Shift+0` 이 복구 경로다.
   */
  useEffect(() => {
    if (!didLoad.current || calibrated.current) return;
    setPoints(defaultWarpPoints(ratio));
  }, [ratio]);

  const stateRef = useRef({ editing, selected, points, ratio, active });
  // 리스너는 React 바깥에서 돈다. 커밋된 값만 보도록 렌더가 아니라 커밋 뒤에 맞춘다 —
  // 렌더 중에 넣으면 버려진 렌더의 값을 읽을 수 있다.
  useEffect(() => {
    stateRef.current = { editing, selected, points, ratio, active };
  });

  /** 상태를 바꾸면서 저장까지 한다 — 저장은 "상태가 있다"가 아니라 "사람이 움직였다"의 결과다. */
  const commit = useCallback((p: WarpPoints) => {
    calibrated.current = true; // 사람이 움직였다 — 이제 창 비율을 따라가지 않는다
    setPoints(p);
    try {
      window.localStorage.setItem(WARP_STORAGE_KEY, serializeWarp(p));
    } catch {
      // 사파리 시크릿 모드 등 저장이 막힌 환경 — 이번 세션에서만 쓰고 넘어간다.
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const cur = stateRef.current;
      // 투사 중이 아니면 이 리스너는 존재하지 않는 것처럼 굴어야 한다 — 삼키지도,
      // 토글하지도 않는다. 안 그러면 화면엔 아무것도 안 보이는데 페이지 키만 죽는
      // 상태가 생긴다.
      if (!cur.active) return;

      if (e.key === "k" || e.key === "K") {
        e.stopImmediatePropagation();
        e.preventDefault();
        setEditing((v) => !v);
        return;
      }
      if (!cur.editing) return;

      // 보정 모드에서는 이 리스너가 키를 전부 삼킨다 — 페이지에 포커스 가능한 텍스트
      // 입력(input/contentEditable)이 없다는 전제다. 나중에 생기면 이 preventDefault
      // 가 타이핑을 막으니 그때 다시 봐야 한다.
      e.stopImmediatePropagation();
      e.preventDefault();

      if (e.key === "Escape") {
        setEditing(false);
        return;
      }
      const num = Number(e.key);
      if (Number.isInteger(num) && num >= 1 && num <= 7) {
        setSelected(WARP_KEYS[num - 1]);
        return;
      }
      if (e.key === "0") {
        commit(
          e.shiftKey
            ? defaultWarpPoints(cur.ratio)
            : { ...cur.points, [cur.selected]: defaultWarpPoints(cur.ratio)[cur.selected] },
        );
        return;
      }
      if (e.key === "c" || e.key === "C") {
        navigator.clipboard?.writeText(serializeWarp(cur.points)).catch(() => {});
        return;
      }
      const box = boxRef.current;
      const w = box?.clientWidth ?? 0;
      const h = box?.clientHeight ?? 0;
      // 0 이면 잴 박스가 없다는 뜻 — 임의로 1 폴백을 쓰면 한 칸이 정규화 전체 단위가
      // 되어 점이 가장자리로 튕겨나간다. 그 자리에서 그냥 움직이지 않는다.
      if (w === 0 || h === 0) return;
      const px = e.shiftKey ? NUDGE_COARSE : NUDGE_PX;
      const move = (dx: number, dy: number) =>
        commit(nudge(cur.points, cur.selected, (dx * px) / w, (dy * px) / h));
      if (e.key === "ArrowLeft") move(-1, 0);
      else if (e.key === "ArrowRight") move(1, 0);
      else if (e.key === "ArrowUp") move(0, -1);
      else if (e.key === "ArrowDown") move(0, 1);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [boxRef, commit]);

  const select = useCallback((k: WarpKey) => setSelected(k), []);
  return { points, editing, selected, setPoints: commit, select };
}
