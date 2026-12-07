"use client";

import { useEffect, useRef } from "react";
import { HeroCanvas } from "@/components/landing/HeroCanvas";

/** 히어로: 스크롤 동안 캔버스가 화면에 고정(pin)된 채,
 *  배경은 살짝 줌·상승, 텍스트는 더 빠르게 위로 밀리며 페이드아웃(parallax). */
export function Hero() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    const inner = innerRef.current;
    const bg = bgRef.current;
    const text = textRef.current;
    if (!section || !inner || !bg || !text) return;

    let raf = 0;
    const update = () => {
      const total = section.offsetHeight - window.innerHeight;
      const scrolled = Math.min(Math.max(-section.getBoundingClientRect().top, 0), Math.max(total, 1));
      const p = total > 0 ? scrolled / total : 0;
      const e = p * p * (3 - 2 * p); // smoothstep
      inner.style.opacity = String(1 - e);
      inner.style.pointerEvents = e > 0.6 ? "none" : "auto";
      bg.style.transform = `scale(${1 + e * 0.12}) translateY(${-e * 4}vh)`;
      text.style.transform = `translateY(${-e * 20}vh)`;
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <section ref={sectionRef} className="relative" style={{ height: "175vh" }}>
      <div
        ref={innerRef}
        className="sticky top-0 flex h-screen items-center justify-center overflow-hidden will-change-[opacity]"
      >
        <div ref={bgRef} className="absolute inset-0 will-change-transform">
          <HeroCanvas />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(243,246,252,0.05)_0%,rgba(243,246,252,0.28)_58%,rgba(243,246,252,0.82)_92%,#F3F6FC_100%)]" />
        <div ref={textRef} className="relative px-6 pb-16 pt-32 text-center will-change-transform">
          <div className="mb-5 font-mono text-xs font-semibold tracking-[0.14em] text-[#1428A0]">
            라이프놀로지 랩 3기 — 연결
          </div>
          <h1 className="mx-auto mb-6 max-w-4xl text-[clamp(34px,6vw,66px)] font-extrabold leading-[1.12] tracking-tight text-[#0B1220] [text-shadow:0_2px_30px_rgba(255,255,255,0.6)]">
            사진에서 공간으로,
            <br />
            가상에서 현실로
          </h1>
          <div className="mt-4 font-mono text-sm font-semibold tracking-[0.1em] text-[#1428A0]">met·a·round</div>
          <p className="mx-auto max-w-xl text-[17px] leading-relaxed text-[#3D4A5C]">
            스마트폰 사진 몇 장이 실측 3D 공간으로,
            <br />
            그 안에서 옮겨 본 가구가 다시 현실의 방으로.
          </p>
        </div>
      </div>
    </section>
  );
}
