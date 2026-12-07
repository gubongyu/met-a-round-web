"use client";

import { useEffect, useRef, useState } from "react";

type Anchor = { x: number; y: number; val: string };
type RulerMeta = { h?: Anchor; w?: Anchor };
const NAT_W = 4000;
const NAT_H = 2252;

/** 강점섹션2 "실측 스케일 3D" — 강점섹션1 배경 방 사진을 그대로 유지하다,
 *  스크롤하면 화면 오른쪽 절반이 사진과 정렬된 3D(AR 구조 오버레이)로 갈라지고,
 *  이어서 AR 줄자(치수선)가 화면 전체에 그려지며 실측 크기를 보여준다. 스크롤 핀 스크럽. */
export function MetricScaleSection() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const arRef = useRef<HTMLImageElement>(null);
  const dividerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const rulerHRef = useRef<HTMLImageElement>(null);
  const rulerWRef = useRef<HTMLImageElement>(null);
  const labelHRef = useRef<HTMLDivElement>(null);
  const labelWRef = useRef<HTMLDivElement>(null);
  const badgeRef = useRef<HTMLDivElement>(null);
  const [meta, setMeta] = useState<RulerMeta | null>(null);
  const metaRef = useRef<RulerMeta | null>(null);

  useEffect(() => {
    fetch("/hero/ruler_meta.json")
      .then((r) => r.json())
      .then((m: RulerMeta) => {
        if (m.w) m.w.y = Math.max(0.05, m.w.y - 0.06); // 바닥 라인 위로 올려 가림 방지
        setMeta(m);
        metaRef.current = m;
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    const inner = innerRef.current;
    if (!section || !inner) return;
    const cl = (v: number) => Math.min(1, Math.max(0, v));
    const ss = (v: number) => {
      const c = cl(v);
      return c * c * (3 - 2 * c);
    };

    let raf = 0;
    const update = () => {
      const total = section.offsetHeight - window.innerHeight;
      const scrolled = Math.min(Math.max(-section.getBoundingClientRect().top, 0), Math.max(total, 1));
      const p = total > 0 ? scrolled / total : 0;

      // 인트로 텍스트 등장
      const intro = ss(p / 0.12);
      if (textRef.current) textRef.current.style.opacity = String(intro);

      // 화면 반 가르기: 오른쪽 절반이 AR 3D 로
      const split = ss((p - 0.12) / 0.33);
      const edge = 100 - split * 50; // 100% → 50%
      if (arRef.current) arRef.current.style.clipPath = `inset(0 0 0 ${edge}%)`;
      if (dividerRef.current) {
        dividerRef.current.style.left = `${edge}%`;
        dividerRef.current.style.opacity = String(cl(split * 3) * (1 - ss((p - 0.52) / 0.18)));
      }

      // AR 줄자 — 각자 축을 따라 천천히 뻗어 나옴. 높이(바닥→천장) 먼저 느리게, 가로(좌→우) 이어서
      const hp = ss(cl((p - 0.3) / 0.26)); // 0.30→0.56 세로로 천천히
      const wp = ss(cl((p - 0.56) / 0.22)); // 0.56→0.78 가로로
      if (rulerHRef.current) {
        rulerHRef.current.style.opacity = hp > 0.001 ? "1" : "0";
        rulerHRef.current.style.clipPath = `inset(${(1 - hp) * 100}% 0 0 0)`; // 바닥→천장
      }
      if (rulerWRef.current) {
        rulerWRef.current.style.opacity = wp > 0.001 ? "1" : "0";
        rulerWRef.current.style.clipPath = `inset(0 ${(1 - wp) * 100}% 0 0)`; // 좌→우
      }
      // 디지털 라벨 — 이미지 좌표(fraction)를 object-cover 매핑으로 화면 위치화
      const m = metaRef.current;
      if (m) {
        const cw = inner.clientWidth;
        const ch = inner.clientHeight;
        const scv = Math.max(cw / NAT_W, ch / NAT_H);
        const rw = NAT_W * scv;
        const rhh = NAT_H * scv;
        const offx = (cw - rw) / 2;
        const offy = (ch - rhh) / 2;
        const place = (el: HTMLDivElement | null, a: Anchor | undefined, prog: number) => {
          if (!el || !a) return;
          const px = Math.min(cw - 44, Math.max(44, offx + a.x * rw)); // 화면 밖 방지
          const py = Math.min(ch - 90, Math.max(60, offy + a.y * rhh));
          el.style.left = `${px}px`;
          el.style.top = `${py}px`;
          el.style.opacity = String(ss((prog - 0.6) / 0.3));
        };
        place(labelHRef.current, m.h, hp);
        place(labelWRef.current, m.w, wp);
      }
      if (badgeRef.current) {
        const bp = ss((wp - 0.5) / 0.5); // 가로까지 다 그려지면 등장
        badgeRef.current.style.opacity = String(bp);
        badgeRef.current.style.transform = `translate(-50%, ${(1 - bp) * 8}px)`;
      }

      // 종료(다음 섹션으로 핸드오프)
      const ex = ss((p - 0.82) / 0.18);
      inner.style.opacity = String(1 - ex * 0.9);
      inner.style.pointerEvents = ex > 0.6 ? "none" : "auto";
      if (stageRef.current) stageRef.current.style.transform = `scale(${1 + ex * 0.08})`;
      if (textRef.current) textRef.current.style.transform = `translateY(${-ex * 16}vh)`;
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
    <section ref={sectionRef} className="relative" style={{ height: "520vh" }}>
      <div ref={innerRef} className="sticky top-0 h-screen overflow-hidden will-change-[opacity]">
        {/* 사진 ↔ AR 3D 무대 */}
        <div ref={stageRef} className="absolute inset-0 will-change-transform">
          <img src="/hero/room.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
          <img
            ref={arRef}
            src="/hero/room_ar.png"
            alt="사진과 정렬된 3D 구조"
            className="absolute inset-0 h-full w-full object-cover"
            style={{ clipPath: "inset(0 0 0 100%)" }}
          />
          {/* 분할 스캔 라인 */}
          <div
            ref={dividerRef}
            className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-[linear-gradient(180deg,transparent,#22e0ff,transparent)] shadow-[0_0_18px_5px_rgba(34,224,255,0.6)]"
            style={{ left: "100%", opacity: 0 }}
          />
          {/* 가독성 베일 */}
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(8,12,24,0.4)_0%,transparent_26%,transparent_70%,rgba(243,246,252,0.9)_100%)]" />
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(8,12,24,0.6)_0%,rgba(8,12,24,0.15)_40%,transparent_70%)]" />
        </div>

        {/* AR 줄자(눈금) — 높이/가로 각각, 사진 정렬. 축 방향으로 뻗어 나옴 */}
        <img
          ref={rulerHRef}
          src="/hero/room_ruler_h.png"
          alt=""
          className="pointer-events-none absolute inset-0 z-10 h-full w-full object-cover"
          style={{ opacity: 0 }}
        />
        <img
          ref={rulerWRef}
          src="/hero/room_ruler_w.png"
          alt="AR 줄자 — 높이·가로 실측"
          className="pointer-events-none absolute inset-0 z-10 h-full w-full object-cover"
          style={{ opacity: 0 }}
        />
        {/* 디지털 숫자 라벨(작게) — JS 로 위치·opacity 제어 */}
        {meta?.h && (
          <div
            ref={labelHRef}
            className="pointer-events-none absolute left-0 top-0 z-30 -translate-x-1/2 -translate-y-1/2 rounded border border-[#22e0ff]/50 bg-[#04121b]/85 px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none tracking-[0.12em] text-[#5ff3ff] tabular-nums shadow-[0_0_10px_rgba(34,224,255,0.55)]"
            style={{ opacity: 0 }}
          >
            {meta.h.val}
            <span className="ml-0.5 text-[8px] opacity-70">m</span>
          </div>
        )}
        {meta?.w && (
          <div
            ref={labelWRef}
            className="pointer-events-none absolute left-0 top-0 z-30 -translate-x-1/2 -translate-y-1/2 rounded border border-[#22e0ff]/50 bg-[#04121b]/85 px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none tracking-[0.12em] text-[#5ff3ff] tabular-nums shadow-[0_0_10px_rgba(34,224,255,0.55)]"
            style={{ opacity: 0 }}
          >
            {meta.w.val}
            <span className="ml-0.5 text-[8px] opacity-70">m</span>
          </div>
        )}

        {/* 왼쪽 절반의 가운데 텍스트 */}
        <div
          ref={textRef}
          className="pointer-events-none absolute inset-y-0 left-0 z-20 flex w-1/2 flex-col items-center justify-center px-6 text-center will-change-[opacity,transform]"
          style={{ opacity: 0 }}
        >
          <div className="text-6xl sm:text-7xl">📐</div>
          <h2 className="mb-6 mt-7 text-[clamp(32px,5vw,60px)] font-extrabold leading-[1.1] tracking-tight text-white [text-shadow:0_2px_30px_rgba(0,0,0,0.6)]">
            눈대중이 아니라, 센티미터
          </h2>
          <p className="max-w-md text-[17px] leading-relaxed text-[rgba(255,255,255,0.9)] [text-shadow:0_1px_16px_rgba(0,0,0,0.6)]">
            실제 치수(metric) 그대로 복원합니다.
            <br />
            “들어갈 것 같은데”를 “들어갑니다”로 바꿔 드립니다.
          </p>
        </div>

        {/* 실측 배지 */}
        <div
          ref={badgeRef}
          className="absolute bottom-16 left-1/2 z-20 -translate-x-1/2 rounded-full border border-[#22e0ff]/40 bg-[#0b1220]/70 px-5 py-2 font-mono text-sm font-bold tracking-tight text-[#7fe9ff] backdrop-blur-md"
          style={{ opacity: 0 }}
        >
          실측 스케일 · 4.0 × 4.3 × 2.6 m
        </div>
      </div>
    </section>
  );
}
