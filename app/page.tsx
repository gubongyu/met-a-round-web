import Link from "next/link";
import { LandingNav } from "@/components/landing/LandingNav";
import { Hero } from "@/components/landing/Hero";
import { Pipeline } from "@/components/landing/Pipeline";
import { Showcase } from "@/components/landing/Showcase";
import { Reveal } from "@/components/landing/Reveal";
import { Developers } from "@/components/landing/Developers";
import { Promo } from "@/components/landing/Promo";

const FOOTER_TAGS = ["DA3-BASE", "Mask2Former ADE20K", "GeoCalib", "Depth Pro"];

export default function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-[#F3F6FC] text-[#0B1220]">
      <LandingNav />

      <Hero />

      <Promo />

      <Pipeline />

      <Reveal>
        <div id="showcase" className="scroll-mt-24">
          <Showcase />
        </div>
      </Reveal>

      {/* CTA */}
      <Reveal>
        <section className="mx-auto max-w-4xl px-6 py-24 text-center">
          <h2 className="mb-4 text-3xl font-extrabold leading-[1.2] text-[#0B1220]">
            당신의 방을 가상으로,
            <br />
            내린 결정을 현실로
          </h2>
          <p className="mx-auto mb-8 max-w-xl text-[15px] leading-relaxed text-[#5F6B7A]">
            사진 4장 → 코너·엣지 추정 → 3D 구조 → 가구 배치까지 브라우저에서 바로.
            <br />
            가상에서 내린 결정은 현실의 방으로 돌아옵니다 — 옮긴 가구, 바꾼 배치, 계약한 집.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/simulation"
              className="inline-block rounded-full bg-[#1428A0] px-8 py-4 text-[15px] font-semibold text-white shadow-[0_12px_30px_rgba(20,40,160,0.25)]"
            >
              실제 방 올려 보기 →
            </Link>
          </div>
        </section>
      </Reveal>

      {/* 개발자 소개 */}
      <Developers />

      {/* Footer — 세련된 다크 마감 */}
      <footer className="relative mt-10 overflow-hidden bg-[#0B1220] text-white">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-[linear-gradient(90deg,transparent,rgba(0,198,255,0.6),transparent)]" />
        <div className="pointer-events-none absolute -top-24 left-1/2 h-64 w-[42rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(20,40,160,0.5),transparent)]" />
        <div className="relative mx-auto max-w-7xl px-6 py-16 sm:px-10">
          <div className="flex flex-col gap-10 md:flex-row md:justify-between">
            {/* 브랜드 */}
            <div className="max-w-sm">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[linear-gradient(135deg,#1428A0,#00C6FF)] text-sm font-black text-white">
                  m
                </span>
                <span className="text-[17px] font-extrabold tracking-tight">
                  met<span className="text-[#00C6FF]">·</span>a<span className="text-[#00C6FF]">·</span>round
                </span>
              </div>
              <p className="mt-4 text-[14px] leading-relaxed text-white/60">
                사진에서 공간으로, 공간에서 사람에게로,
                <br />
                가상에서 다시 현실로.
              </p>
              <p className="mt-4 text-[15px] font-semibold text-white/85">met·a·round — 공간을 만나다.</p>
              <Link
                href="/simulation"
                className="mt-6 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-5 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-white/10"
              >
                실제 방 올려 보기 →
              </Link>
            </div>

            {/* 링크 · 기술 */}
            <div className="flex flex-col gap-10 sm:flex-row sm:gap-16">
              <div>
                <div className="mb-3 font-mono text-[11px] font-bold tracking-[0.14em] text-[#7fd8ff]">EXPLORE</div>
                <ul className="space-y-2.5 text-[14px] text-white/70">
                  <li><a href="#pipeline" className="transition-colors hover:text-white">작동 원리</a></li>
                  <li><a href="#showcase" className="transition-colors hover:text-white">3D 쇼케이스</a></li>
                  <li><Link href="/simulation" className="transition-colors hover:text-white">시뮬레이션</Link></li>
                </ul>
              </div>
              <div>
                <div className="mb-3 font-mono text-[11px] font-bold tracking-[0.14em] text-[#7fd8ff]">STACK</div>
                <div className="flex max-w-[220px] flex-wrap gap-2">
                  {FOOTER_TAGS.map((t) => (
                    <span
                      key={t}
                      className="rounded-full border border-white/12 bg-white/5 px-2.5 py-1 font-mono text-[11px] font-semibold text-white/70"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 하단 바 */}
          <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-white/10 pt-6 text-[12.5px] text-white/45 sm:flex-row sm:items-center">
            <span>© 2026 met·a·round · 한양대학교 소프트웨어학부 · 라이프놀로지 랩 3기</span>
            <span>구본규 · 전성민 · 서준혁</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
