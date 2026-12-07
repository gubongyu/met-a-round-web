"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** 뷰포트에 들어오면 아래→위 페이드인, 벗어나면 페이드아웃. 스크롤을 오르내릴 때마다 재생.
 *  delay(ms) 로 같은 그룹 요소를 순차(stagger) 등장시킨다. */
export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setShown(entry.isIntersecting), {
      threshold: 0.18,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={[
        "transition-all duration-700 ease-out will-change-[transform,opacity]",
        shown ? "translate-y-0 opacity-100 blur-0" : "translate-y-10 opacity-0 blur-[2px]",
        className ?? "",
      ].join(" ")}
    >
      {children}
    </div>
  );
}
