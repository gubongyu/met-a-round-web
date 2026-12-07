"use client";

import { useEffect, useRef } from "react";

/** "특별한 장비 불필요" — 방 사진 배경 위로 갤럭시 S26 이 등장해 촬영(셔터)하면
 *  화면이 방 사진에서 3D 방 구조로 전환된다(히어로와 동일 연출). 스크롤 핀 스크럽. */
export function DeviceFreeSection() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const phoneRef = useRef<HTMLDivElement>(null);
  const vfRef = useRef<HTMLDivElement>(null);
  const structRef = useRef<HTMLImageElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const scanRef = useRef<HTMLDivElement>(null);
  const badgeRef = useRef<HTMLDivElement>(null);
  const shutterRef = useRef<HTMLDivElement>(null);
  const bg3dRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    const inner = innerRef.current;
    if (!section || !inner) return;
    const ss = (x: number) => {
      const c = Math.min(1, Math.max(0, x));
      return c * c * (3 - 2 * c);
    };

    let raf = 0;
    const update = () => {
      const total = section.offsetHeight - window.innerHeight;
      const scrolled = Math.min(Math.max(-section.getBoundingClientRect().top, 0), Math.max(total, 1));
      const p = total > 0 ? scrolled / total : 0;

      // 1) 배경 방 사진 리빌
      const bgReveal = ss(p / 0.16);
      const revealOut = ss((p - 0.68) / 0.2); // 촬영 후 배경 사진 페이드아웃
      if (photoRef.current) {
        photoRef.current.style.opacity = String(bgReveal * (1 - revealOut));
        photoRef.current.style.transform = `scale(${1.12 - bgReveal * 0.12})`;
      }
      // 2) 제목 문구 — 배경 뒤 약간의 딜레이로 등장
      const titleP = ss((p - 0.14) / 0.16);
      // 3) 스마트폰 — 제목 등장 후 딜레이, 천천히, 화면과 평행(수평) 유지
      const slide = ss((p - 0.34) / 0.28);
      const phone = phoneRef.current;
      if (phone) {
        phone.style.opacity = String(Math.min(1, slide * 1.3));
        phone.style.transform = `translateX(${(1 - slide) * 128}%) scale(${0.92 + slide * 0.08})`; // rotateY 제거 → 평행
      }
      // 4) 촬영(셔터) — 폰 안착 후
      const flash = Math.max(0, 1 - Math.abs(p - 0.66) / 0.05);
      if (flashRef.current) flashRef.current.style.opacity = String(flash);
      if (shutterRef.current) {
        const pr = Math.max(0, 1 - Math.abs(p - 0.66) / 0.09);
        shutterRef.current.style.transform = `scale(${1 - pr * 0.22})`;
      }
      const scan = ss((p - 0.58) / 0.12) * (1 - ss((p - 0.72) / 0.08));
      if (scanRef.current) {
        scanRef.current.style.opacity = String(scan);
        scanRef.current.style.transform = `translateY(${(-0.5 + ss((p - 0.58) / 0.14)) * 100}%)`;
      }
      // 5) 화면 전환: 방 사진 → 3D 구조. 동시에 뒤 배경 사진도 사라지며 3D 배경으로 전환
      const reveal = ss((p - 0.68) / 0.2);
      if (vfRef.current) vfRef.current.style.opacity = String(1 - reveal);
      if (structRef.current) structRef.current.style.opacity = String(reveal);
      if (bg3dRef.current) bg3dRef.current.style.opacity = String(reveal);
      if (badgeRef.current) {
        badgeRef.current.style.opacity = String(ss((p - 0.82) / 0.12));
        badgeRef.current.style.transform = `translateY(${(1 - ss((p - 0.82) / 0.12)) * 8}px)`;
      }

      const ex = ss((p - 0.9) / 0.1);
      inner.style.opacity = String(1 - ex * 0.9);
      inner.style.pointerEvents = ex > 0.6 ? "none" : "auto";
      if (bgRef.current) bgRef.current.style.transform = `scale(${1 + ex * 0.1})`;
      if (textRef.current) {
        textRef.current.style.opacity = String(titleP * (1 - ex));
        textRef.current.style.transform = `translateY(${(1 - titleP) * 4 - ex * 16}vh)`;
      }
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
    <section ref={sectionRef} className="relative" style={{ height: "600vh" }}>
      <div ref={innerRef} className="sticky top-0 h-screen overflow-hidden will-change-[opacity]">
        {/* 3D 배경 — 촬영 후 방 사진이 사라지며 드러남 */}
        <div
          ref={bg3dRef}
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_46%,#0e2036,#05070d_74%)]"
          style={{ opacity: 0 }}
        />
        {/* 방 사진 배경 — 스크롤로 드러남(reveal) */}
        <div ref={bgRef} className="absolute inset-0 will-change-transform">
          <div ref={photoRef} className="absolute inset-0 will-change-[opacity,transform]" style={{ opacity: 0 }}>
            <img src="/hero/room.jpg" alt="" className="h-full w-full object-cover" />
            <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(8,12,24,0.72)_0%,rgba(8,12,24,0.42)_42%,rgba(8,12,24,0.12)_72%,rgba(8,12,24,0.30)_100%)]" />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(8,12,24,0.35)_0%,transparent_28%,transparent_72%,rgba(243,246,252,0.9)_100%)]" />
          </div>
        </div>

        {/* 중앙 상단 텍스트 */}
        <div
          ref={textRef}
          className="pointer-events-none absolute inset-x-0 top-[6vh] z-30 flex flex-col items-center px-6 text-center will-change-[opacity,transform]"
          style={{ opacity: 0 }}
        >
          {/* 이모지는 머신 폰트에 따라 □ 로 깨져 인라인 SVG 로 그린다 (의존성 없음) */}
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="h-14 w-14 text-white drop-shadow-[0_2px_20px_rgba(0,0,0,0.5)] sm:h-16 sm:w-16"
          >
            <path d="M9 4h6l1.2 2.4H20a1.8 1.8 0 0 1 1.8 1.8v9.6A1.8 1.8 0 0 1 20 19.6H4a1.8 1.8 0 0 1-1.8-1.8V8.2A1.8 1.8 0 0 1 4 6.4h3.8L9 4Z" />
            <circle cx="12" cy="13" r="3.8" />
          </svg>
          <h2 className="mb-4 mt-4 text-[clamp(30px,4.6vw,54px)] font-extrabold leading-[1.08] tracking-tight text-white [text-shadow:0_2px_30px_rgba(0,0,0,0.6)]">
            주머니 속 장비면 충분합니다
          </h2>
          <p className="max-w-md text-[16px] leading-relaxed text-[rgba(255,255,255,0.9)] [text-shadow:0_1px_16px_rgba(0,0,0,0.6)]">
            LiDAR도 스캐너도 필요 없습니다. 코너마다 2장 이상, 살짝 겹치게 찍어 주세요.
            <br />
            겹친 부분이 많을수록 AI가 더 정확하게 이어 붙입니다.
          </p>
        </div>

        {/* 갤럭시 S26 — 오른쪽에서 등장해 중앙에 크게 */}
        <div className="pointer-events-none absolute inset-0 z-20 hidden items-center justify-center [perspective:1400px] lg:flex">
          <div
            ref={phoneRef}
            className="relative mt-[8vh] h-[86vh] max-h-[820px] rounded-[2.6rem] bg-[linear-gradient(145deg,#3a3f4a,#14171d_55%,#2a2e37)] p-[11px] shadow-[0_40px_90px_rgba(0,0,0,0.55)] will-change-transform [transform-style:preserve-3d]"
            style={{ aspectRatio: "9 / 19.5", opacity: 0 }}
          >
            <div className="relative h-full w-full overflow-hidden rounded-[2.1rem] bg-black">
              {/* 뷰파인더(방 사진) */}
              <div ref={vfRef} className="absolute inset-0">
                <img src="/hero/room.jpg" alt="" className="h-full w-full object-cover" />
                <div className="absolute inset-5">
                  <div className="absolute left-0 top-0 h-7 w-7 border-l-2 border-t-2 border-white/80" />
                  <div className="absolute right-0 top-0 h-7 w-7 border-r-2 border-t-2 border-white/80" />
                  <div className="absolute bottom-0 left-0 h-7 w-7 border-b-2 border-l-2 border-white/80" />
                  <div className="absolute bottom-0 right-0 h-7 w-7 border-b-2 border-r-2 border-white/80" />
                </div>
                <div className="absolute left-1/2 top-6 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/45 px-3 py-1 backdrop-blur-sm">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff5b5b]" />
                  <span className="font-mono text-[10px] font-semibold tracking-wider text-white/90">SCAN</span>
                </div>
                <div ref={scanRef} className="absolute inset-x-0 top-0 h-[3px] bg-[linear-gradient(90deg,transparent,#22e0ff,transparent)] shadow-[0_0_14px_4px_rgba(34,224,255,0.6)]" style={{ opacity: 0 }} />
              </div>

              {/* 3D 구조 결과 */}
              <img
                ref={structRef}
                src="/hero/structure.png"
                alt="복원된 3D 방 구조"
                className="absolute inset-0 h-full w-full object-cover"
                style={{ opacity: 0 }}
              />
              <div
                ref={badgeRef}
                className="absolute left-1/2 top-6 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#00c6ff]/20 px-3 py-1 backdrop-blur-sm"
                style={{ opacity: 0 }}
              >
                <span className="font-mono text-[10px] font-bold tracking-wider text-[#7fe9ff]">3D 복원 완료 · 4.0 × 4.3 × 2.6 m</span>
              </div>

              <div ref={flashRef} className="pointer-events-none absolute inset-0 bg-white" style={{ opacity: 0 }} />

              <div className="absolute inset-x-0 bottom-5 flex justify-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-white/80">
                  <div ref={shutterRef} className="h-10 w-10 rounded-full bg-white will-change-transform" />
                </div>
              </div>

              <div className="absolute left-1/2 top-2.5 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-black ring-2 ring-[#0a0c12]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
