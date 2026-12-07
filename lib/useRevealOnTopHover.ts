"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useHideOnScroll } from "./useHideOnScroll";

/**
 * 마우스가 화면 위쪽에 있을 때만 상단 바를 보여주는 훅.
 *
 * 스크롤 방향으로 여닫으면 긴 랜딩에서 바가 계속 튀어나오므로,
 * 포인터가 상단 `zone` px 안에 있거나 바 위에 있을 때만 보여준다.
 * 포인터가 벗어나면 `hideDelay` 뒤에 숨겨 경계에서 깜빡이지 않게 한다.
 *
 * hover 가 없는 터치 기기에서는 기존 `useHideOnScroll` 동작으로 폴백한다.
 *
 * @param barRef  바 엘리먼트 — 그 위에 포인터가 있으면 zone 밖이어도 보여준다
 * @param zone    상단에서 이 높이 안이면 보여준다(px)
 * @param revealAt 페이지가 이 높이보다 위면 항상 보여준다(첫 화면)
 * @returns 숨겨야 하면 true (useHideOnScroll 과 같은 규약)
 */
export function useRevealOnTopHover(
  barRef?: RefObject<HTMLElement | null>,
  zone = 96,
  revealAt = 80,
  hideDelay = 250,
): boolean {
  const scrollHidden = useHideOnScroll(revealAt);
  const [hoverCapable, setHoverCapable] = useState(true);
  const [visible, setVisible] = useState(true);
  const timer = useRef<number | null>(null);
  // 마지막 포인터 Y — 스크롤만 일어났을 때도 같은 판정을 쓰려고 들고 있는다.
  const pointerY = useRef(Number.POSITIVE_INFINITY);

  useEffect(() => {
    const mq = window.matchMedia("(hover: none)");
    const sync = () => setHoverCapable(!mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!hoverCapable) return;

    const clear = () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
    };
    const update = (near: boolean) => {
      if (near) {
        clear();
        setVisible(true);
        return;
      }
      if (timer.current !== null) return;
      timer.current = window.setTimeout(() => {
        timer.current = null;
        setVisible(false);
      }, hideDelay);
    };
    const nearTop = () => window.scrollY < revealAt || pointerY.current <= zone;

    const onMove = (e: PointerEvent) => {
      pointerY.current = e.clientY;
      const bar = barRef?.current;
      const onBar = !!bar && e.target instanceof Node && bar.contains(e.target);
      update(nearTop() || onBar);
    };
    const onOut = (e: PointerEvent) => {
      if (e.relatedTarget) return; // 창 밖으로 나갔을 때만
      pointerY.current = Number.POSITIVE_INFINITY;
      update(nearTop());
    };
    const onScroll = () => update(nearTop());

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerout", onOut);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      clear();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerout", onOut);
      window.removeEventListener("scroll", onScroll);
    };
  }, [hoverCapable, barRef, zone, revealAt, hideDelay]);

  return hoverCapable ? !visible : scrollHidden;
}
