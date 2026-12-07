"use client";

import { useEffect, useRef, useState } from "react";

/** pointy-top 정육각형(코너뷰 큐브) 벌집 다이아몬드.
 *  홀수 세로선(중심이 지나는 열) = 주요 단계 이미지 1장.
 *  짝수 세로선(사이 열) = 왼쪽 단계|오른쪽 단계로 좌우 반반 분할(큐브 수직 seam 기준).
 *  단계: 실제 방(start) → Seg → Depth → Point → Wireframe(정중앙) → 치수 → Texture → 가구(end) → 완성(빛). */
const STAGES = [
  "/hero/hex_photo.png", // 0 실제 방(start.png)
  "/hero/hex_seg.png", //   1 Seg(start 기반 Mask2Former)
  "/hero/hex_depth.png", // 2 Depth(start 기반 DepthPro)
  "/hero/hex_point.png", // 3 Point Map
  "/hero/hex_wire.png", //  4 Wireframe(정중앙)
  "/hero/hex_dims.png", //  5 실제 치수 표기
  "/hero/hex_texture.png", // 6 Texture(빈 방)
  "/hero/hex_furn.png", //  7 가구 배치(end.png 내부)
  "/hero/hex_complete.png", // 8 완성(빛 추가)
];
const ROWS = [7, 8, 9, 8, 7]; // 홀수행=주요열(9칸), 짝수행=분할열(8칸)
const R = ROWS.length;
const M = Math.max(...ROWS);
const HW = 1155 / 1000;
const ROW_STEP = 0.75 * HW;
const TOTAL_W = M;
const TOTAL_H = HW + (R - 1) * ROW_STEP;
const CELL_W = (100 / M).toFixed(4);
const CELL_H = ((HW / TOTAL_H) * 100).toFixed(4);
const cl = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

type Cell = { left: number; top: number; delay: number; major?: number; leftS?: number; rightS?: number };
const CELLS: Cell[] = [];
ROWS.forEach((n, r) => {
  for (let j = 0; j < n; j++) {
    const cx = M / 2 + (j - (n - 1) / 2);
    const cy = TOTAL_H / 2 + (r - (R - 1) / 2) * ROW_STEP;
    const base: Cell = { left: ((cx - 0.5) / M) * 100, top: ((cy - HW / 2) / TOTAL_H) * 100, delay: (cx / M) * 0.95 + r * 0.02 };
    if (Math.round(cx * 2) % 2 === 1) {
      base.major = cl(Math.round(cx - 0.5), 0, STAGES.length - 1); // 홀수선 = 주요 단계
    } else {
      base.leftS = cl(cx - 1, 0, STAGES.length - 1); // 짝수선 = 좌우 반반
      base.rightS = cl(cx, 0, STAGES.length - 1);
    }
    CELLS.push(base);
  }
});

export function PromoHoneycomb() {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // 뷰에 들어오면 재생, 벗어나면 리셋 → 다시 스크롤해도 재생됨
    const io = new IntersectionObserver((es) => setShown(es[0].isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className="relative mx-auto w-[min(96vw,1160px)]" style={{ aspectRatio: `${TOTAL_W} / ${TOTAL_H}` }}>
      {CELLS.map((cell, i) => (
        <div
          key={i}
          className="absolute transition-all duration-[720ms] ease-[cubic-bezier(0.3,2.2,0.5,1)] will-change-[opacity,transform]"
          style={{
            left: `${cell.left}%`,
            top: `${cell.top}%`,
            width: `${CELL_W}%`,
            height: `${CELL_H}%`,
            opacity: shown ? 1 : 0,
            // 왼쪽부터 순서대로 높은 곳에서 떨어지며 강한 바운스로 쌓임
            transform: shown ? "translateY(0)" : "translateY(-170px)",
            transitionDelay: `${cell.delay}s`,
            filter: "drop-shadow(0 8px 18px rgba(20,40,160,0.16))",
          }}
        >
          {cell.major !== undefined ? (
            <img src={STAGES[cell.major]} alt="" className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <>
              <img
                src={STAGES[cell.leftS!]}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
                style={{
                  WebkitMaskImage: "linear-gradient(to right, #000 18%, transparent 82%)",
                  maskImage: "linear-gradient(to right, #000 18%, transparent 82%)",
                }}
              />
              <img
                src={STAGES[cell.rightS!]}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
                style={{
                  WebkitMaskImage: "linear-gradient(to left, #000 18%, transparent 82%)",
                  maskImage: "linear-gradient(to left, #000 18%, transparent 82%)",
                }}
              />
            </>
          )}
        </div>
      ))}
    </div>
  );
}
