"use client";

import { Reveal } from "@/components/landing/Reveal";

/** 3단계 — 화면을 대각선으로 3등분. 같은 방(room6) 뷰가 한 사진처럼 이어지되,
 *  왼쪽=일반 사진, 가운데=와이어프레임, 오른쪽=텍스처+가구. 각 설명은 분할 영역 가운데. */

// 대각선 소프트 블렌드(마스크) — 굵은 분할선 없이 자연스럽게 섞임
const MID_MASK = "linear-gradient(96deg, transparent 20%, #000 46%)"; // ~33% 경계에서 부드럽게 등장
const RIGHT_MASK = "linear-gradient(96deg, transparent 56%, #000 82%)"; // ~69% 경계

const STEPS = [
  { no: "1", title: "촬영", desc: "방을 여러 각도에서 담습니다. 겹쳐 찍는 것이 핵심입니다.", cx: 15 },
  { no: "2", title: "AI 3D 복원", desc: "사진들을 이어 벽·바닥을 세우고, 실측 3D 방을 만듭니다.", cx: 49 },
  { no: "3", title: "배치 · 공유", desc: "가구를 놓고, 링크 하나로 함께 봅니다.", cx: 82 },
];

export function ThreeStepSection() {
  return (
    <section className="relative flex min-h-screen flex-col overflow-hidden bg-black">
      {/* 한 사진처럼 이어지는 3분할 — 같은 뷰, 처리만 다르게 대각선으로 부드럽게 섞임 */}
      <img src="/hero/room.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
      <img
        src="/hero/three_mid.jpg"
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        style={{ WebkitMaskImage: MID_MASK, maskImage: MID_MASK }}
      />
      <img
        src="/hero/three_3d.jpg"
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        style={{ WebkitMaskImage: RIGHT_MASK, maskImage: RIGHT_MASK }}
      />

      {/* 대각선 구분선 — 약간의 블러만(굵지 않게) */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        style={{ filter: "blur(1.6px)" }}
      >
        <g stroke="rgba(255,255,255,0.5)" strokeWidth="0.28" vectorEffect="non-scaling-stroke">
          <line x1="35" y1="0" x2="29" y2="100" />
          <line x1="71" y1="0" x2="65" y2="100" />
        </g>
      </svg>

      {/* 가독성 베일 */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(6,10,20,0.5)_0%,rgba(6,10,20,0.12)_30%,rgba(6,10,20,0.12)_62%,rgba(6,10,20,0.72)_100%)]" />

      {/* 상단 라벨 */}
      <Reveal className="relative z-10 pt-[8vh] text-center">
        <div className="font-mono text-xs font-semibold tracking-[0.14em] text-[#7fd8ff]">3 STEPS</div>
        <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-5xl [text-shadow:0_2px_20px_rgba(0,0,0,0.6)]">
          찍고 · 잇고 · 나눈다
        </h2>
      </Reveal>

      {/* 각 분할 영역 가운데 설명 */}
      <div className="relative z-10 flex-1">
        {STEPS.map((s) => (
          <div
            key={s.no}
            className="pointer-events-none absolute top-1/2 w-[26%] max-w-[300px] -translate-x-1/2 -translate-y-1/2 px-2 text-center"
            style={{ left: `${s.cx}%` }}
          >
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#1428A0] text-lg font-black text-white shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
              {s.no}
            </div>
            <h3 className="text-2xl font-extrabold text-white [text-shadow:0_2px_16px_rgba(0,0,0,0.75)]">{s.title}</h3>
            <p className="mx-auto mt-2 max-w-[240px] text-[15px] leading-relaxed text-white/85 [text-shadow:0_1px_12px_rgba(0,0,0,0.8)]">
              {s.desc}
            </p>
          </div>
        ))}
      </div>

      <div className="relative z-10 pb-10 text-center text-sm text-white/70 [text-shadow:0_1px_10px_rgba(0,0,0,0.7)]">
        AI가 사진을 3D로 잇는 과정을 단계별로 살펴보세요 ↓
      </div>
    </section>
  );
}
