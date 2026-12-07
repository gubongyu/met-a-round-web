"use client";

import { useEffect, useRef, useState } from "react";

/**
 * 아래로 스크롤하면 숨고, 위로 올리면 다시 나오는 상단 바용 훅.
 *
 * 스크롤 이벤트마다 상태를 바꾸면 긴 랜딩(4만 px)에서 리렌더가 쏟아지므로,
 * rAF 로 한 프레임에 한 번만 읽고 방향이 바뀐 순간에만 상태를 갱신한다.
 *
 * @param revealAt 이 높이 안에서는 항상 보여준다 (맨 위에서 바가 사라지면 어색하다)
 * @param minDelta 손떨림·관성 스크롤로 깜빡이지 않도록 하는 최소 이동량(px)
 */
export function useHideOnScroll(revealAt = 80, minDelta = 6): boolean {
  const [hidden, setHidden] = useState(false);
  const lastY = useRef(0);
  const ticking = useRef(false);

  useEffect(() => {
    lastY.current = window.scrollY;

    const update = () => {
      ticking.current = false;
      const y = window.scrollY;
      const delta = y - lastY.current;
      if (Math.abs(delta) < minDelta) return;
      lastY.current = y;
      setHidden(y > revealAt && delta > 0);
    };

    const onScroll = () => {
      if (ticking.current) return;
      ticking.current = true;
      requestAnimationFrame(update);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [revealAt, minDelta]);

  return hidden;
}
