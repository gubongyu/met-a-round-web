"use client";

import { useRef } from "react";
import { nudge, WARP_KEYS, warpQuads, type WarpKey, type WarpPoints } from "@/lib/projectorWarp";

/**
 * components/ProjectorWarpEditor.tsx — 코너핀 보정 오버레이
 *
 * `K` 로 켜면 7개 보정점 핸들과 면 3장 외곽선이 뜬다. 드래그로 대충 맞추고 `1`~`7` +
 * 화살표로 미세조정한다(키는 `lib/useProjectorWarp.ts` 가 캡처 단계에서 받는다).
 *
 * 좌표계는 `ProjectorGuides` 와 같은 규약을 쓴다 — `viewBox="0 0 1000 H"`(H = 1000/비율)에
 * 기본 `preserveAspectRatio`. 비율을 보존해야 핸들 원이 타원으로 찌그러지지 않는다.
 * 정규화 보정점 (u, v) 는 (u·W, v·H) 로 찍는다.
 *
 * 드래그는 핸들에 포인터 캡처를 건다 — 포인터가 창 밖으로 나가도 `pointerup` 이
 * 반드시 그 핸들로 오므로 드래그가 물리지 않는다(투사 장비는 대개 멀티모니터라
 * 창 경계를 넘기기 쉽다). `pointercancel`(터치 스크롤·드래그 중 우클릭 등으로 브라우저가
 * 포인터를 가로챔)도 같이 풀어 줘야 같은 방식으로 멈춰버리는 걸 막는다.
 */

/** 면 3장 외곽선 색 — 왼쪽 벽 · 오른쪽 벽 · 바닥. */
const FACE_COLOR = ["#00e5ff", "#ffd166", "#7bff8a"];
/** 가이드와 같은 가상 폭. 핸들 반지름도 이 단위라 화면에서 크기가 일정하다. */
const W = 1000;

export function ProjectorWarpEditor({
  ratio,
  points,
  selected,
  onChange,
  onSelect,
}: {
  ratio: number;
  points: WarpPoints;
  selected: WarpKey;
  onChange: (p: WarpPoints) => void;
  onSelect: (k: WarpKey) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  // 지금 어느 핸들이 캡처를 들고 있는지 — 포인터 이동마다 바뀌므로 state 로 두면
  // 렌더가 매번 돈다. ref 로 충분하다.
  const dragging = useRef<WarpKey | null>(null);

  const H = W / ratio;
  const quads = warpQuads(points);
  const sel = points[selected];

  const endDrag = (e: React.PointerEvent<SVGCircleElement>) => {
    e.currentTarget.releasePointerCapture(e.pointerId);
    dragging.current = null;
  };

  return (
    <>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="pointer-events-none absolute inset-0 z-20 h-full w-full"
      >
        {quads.map((q, i) => (
          <polygon
            key={i}
            points={q.map(([u, v]) => `${u * W},${v * H}`).join(" ")}
            fill="none"
            stroke={FACE_COLOR[i]}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {WARP_KEYS.map((k, i) => {
          const [u, v] = points[k];
          const on = k === selected;
          return (
            <g key={k} className="pointer-events-auto touch-none" style={{ cursor: "grab" }}>
              <circle
                cx={u * W}
                cy={v * H}
                r={on ? 14 : 10}
                fill={on ? "#ff4949" : "rgba(255,255,255,0.85)"}
                stroke="#000000"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onSelect(k);
                  dragging.current = k;
                }}
                onPointerMove={(e) => {
                  if (dragging.current !== k) return;
                  const svg = svgRef.current;
                  if (!svg) return;
                  const r = svg.getBoundingClientRect();
                  // 드래그는 화면 픽셀 → 정규화. viewBox 와 무관하게 실제 박스 크기로 나눈다.
                  const nu = (e.clientX - r.left) / r.width;
                  const nv = (e.clientY - r.top) / r.height;
                  // 절대 좌표를 다시 델타로 바꿔 nudge 를 재사용한다 — 그래야 드래그도
                  // 화살표 키와 같은 축별 [0,1] 클램프를 받고, "범위 안"의 정의가 한 곳에만 있다.
                  onChange(nudge(points, k, nu - points[k][0], nv - points[k][1]));
                }}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
              />
              <text
                x={u * W}
                y={v * H}
                fill="#000000"
                fontSize={13}
                fontWeight="bold"
                textAnchor="middle"
                dominantBaseline="central"
                className="pointer-events-none select-none"
              >
                {i + 1}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-lg bg-black/85 px-3 py-2 font-mono text-[11px] leading-relaxed text-white/80">
        <div className="font-bold text-[#ff4949]">
          보정 모드 · {WARP_KEYS.indexOf(selected) + 1} {selected}
        </div>
        <div>
          u {sel[0].toFixed(4)} · v {sel[1].toFixed(4)}
        </div>
        <div className="text-white/50">
          드래그 · 1~7 선택 · ←↑↓→ 1px(Shift 10px) · 0 점 리셋 · Shift+0 전체 · C 복사 · K 종료
        </div>
      </div>
    </>
  );
}
