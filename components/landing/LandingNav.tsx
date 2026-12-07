"use client";

import { useRef } from "react";

import { useRevealOnTopHover } from "@/lib/useRevealOnTopHover";

const LINKS = [
  { label: "작동 원리", href: "#pipeline" },
  { label: "쇼케이스", href: "#showcase" },
  { label: "활용 사례", href: "#usecases" },
];

export function LandingNav() {
  // 마우스가 화면 위쪽(또는 바 위)에 있을 때만 내려온다. 터치 기기는 스크롤 방향 폴백.
  const navRef = useRef<HTMLElement | null>(null);
  const hidden = useRevealOnTopHover(navRef);

  return (
    <nav
      ref={navRef}
      className={[
        "fixed inset-x-0 top-0 z-50 flex items-center justify-between px-4 py-3 transition-transform duration-300 ease-out sm:px-8",
        hidden ? "-translate-y-[130%]" : "translate-y-0",
      ].join(" ")}
    >
      <div className="flex w-full items-center justify-between rounded-2xl border border-white/50 bg-white/65 px-4 py-2.5 shadow-[0_8px_30px_-12px_rgba(20,40,160,0.3)] backdrop-blur-xl sm:px-5">
        {/* 로고 */}
        <a href="#" className="flex items-center gap-2.5">
          <span className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-[linear-gradient(135deg,#1428A0,#00C6FF)] text-sm font-black text-white shadow-[0_4px_12px_-2px_rgba(0,198,255,0.5)]">
            m
          </span>
          <span className="text-[16px] font-extrabold tracking-tight text-[#0B1220]">
            met<span className="text-[#00C6FF]">·</span>a<span className="text-[#00C6FF]">·</span>round
          </span>
        </a>

        {/* 중앙 네비 */}
        <div className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold text-[#4A5568] transition-colors hover:bg-[#1428A0]/[0.06] hover:text-[#1428A0]"
            >
              {l.label}
            </a>
          ))}
        </div>

        {/* CTA — 시뮬레이션(3D 데모) */}
        <div className="flex items-center gap-2">
        <a
          href="/simulation"
          className="group flex items-center gap-1.5 rounded-full bg-[#1428A0] px-4 py-2 text-[13.5px] font-semibold text-white shadow-[0_8px_20px_-8px_rgba(20,40,160,0.6)] transition-all hover:bg-[#0f1f7a]"
        >
          실제 방 올려 보기
          <span className="transition-transform group-hover:translate-x-0.5">→</span>
        </a>
        </div>
      </div>
    </nav>
  );
}
