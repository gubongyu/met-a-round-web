"use client";

import Image from "next/image";
import { useState } from "react";
import { ROOM_DIMS, SCAN_EDGE_PAIRS, SCAN_VIEWS } from "@/lib/roomScan";

// 오버레이 좌표계 — 사진 정규화 좌표(0~1)에 곱해 쓰는 가상 캔버스 크기.
const VB_W = 1000;
const VB_H = 563; // 4000×2252 사진 비율
const PHOTO_W = 4000;
const PHOTO_H = 2252;

/**
 * 2단계 — 사진 위에 추정된 방 코너(점)와 벽 경계(선)를 얹어 보여준다.
 * 좌표는 lib/roomScan.ts 에 구워져 있다 (방 3D 박스를 각 사진으로 재투영한 값).
 */
export function ScanOverlay() {
  const [idx, setIdx] = useState(0);
  const [show, setShow] = useState(true);
  const view = SCAN_VIEWS[idx];
  const pts = view.points;

  const overlaySvg = (
    <svg
      key={idx}
      viewBox={`0 0 ${VB_W} ${VB_H}`}
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {SCAN_EDGE_PAIRS.map(([a, b], i) => {
        const p = pts[a];
        const q = pts[b];
        if (!p || !q) return null; // 카메라 뒤 코너를 잇는 벽선은 이 사진에 없다
        // 밝은 벽 위에서도 읽히도록 검정 halo 를 아래에 깔고 색선을 위에 얹는다
        const geom = {
          x1: p.u * VB_W,
          y1: p.v * VB_H,
          x2: q.u * VB_W,
          y2: q.v * VB_H,
        };
        const style = { animationDelay: `${i * 60}ms` };
        return (
          <g key={i}>
            <line
              {...geom}
              stroke="rgba(0,0,0,0.55)"
              strokeWidth={6}
              strokeLinecap="round"
              className="scan-line"
              style={style}
            />
            <line
              {...geom}
              stroke="#00c6ff"
              strokeWidth={3}
              strokeLinecap="round"
              className="scan-line"
              style={style}
            />
          </g>
        );
      })}
      {view.windows.map((quad, i) => {
        if (!quad) return null;
        const points = quad.map((q) => `${q.u * VB_W},${q.v * VB_H}`).join(" ");
        const style = { animationDelay: "700ms" };
        return (
          <g key={`w${i}`}>
            <polygon
              points={points}
              fill="none"
              stroke="rgba(0,0,0,0.55)"
              strokeWidth={7}
              strokeLinejoin="round"
              className="scan-line"
              style={style}
            />
            <polygon
              points={points}
              fill="rgba(255,212,0,0.16)"
              stroke="#ffd400"
              strokeWidth={3}
              strokeLinejoin="round"
              className="scan-line"
              style={style}
            />
          </g>
        );
      })}
      {pts.map((p, i) => {
        if (!p) return null;
        const c = { cx: p.u * VB_W, cy: p.v * VB_H };
        const style = { animationDelay: `${400 + i * 50}ms` };
        return (
          <g key={i}>
            <circle
              {...c}
              r={9}
              fill="none"
              stroke="rgba(0,0,0,0.45)"
              strokeWidth={3}
              className="scan-dot"
              style={style}
            />
            <circle
              {...c}
              r={7}
              fill="#fff"
              stroke="#1428a0"
              strokeWidth={3.5}
              className="scan-dot"
              style={style}
            />
          </g>
        );
      })}
    </svg>
  );

  return (
    <div className="toss-card rise space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex gap-1 rounded-2xl bg-tint p-1">
          {SCAN_VIEWS.map((_, i) => (
            <button
              key={i}
              onClick={() => setIdx(i)}
              className={[
                "toss-segment",
                idx === i ? "bg-white text-strong shadow-sm" : "text-weak hover:text-body",
              ].join(" ")}
            >
              사진 {i + 1}
            </button>
          ))}
        </div>
        <button
          onClick={() => setShow((s) => !s)}
          className={[
            "rounded-xl px-3 py-1.5 text-[13px] font-semibold transition active:scale-[0.97]",
            show ? "bg-accent text-white" : "bg-tint text-body hover:bg-tint-strong",
          ].join(" ")}
        >
          추정 오버레이 {show ? "ON" : "OFF"}
        </button>
      </div>

      <div className="relative overflow-hidden rounded-2xl bg-tint">
        <Image
          src={view.image}
          alt={`촬영 ${idx + 1}`}
          width={PHOTO_W}
          height={PHOTO_H}
          sizes="(max-width: 1024px) 100vw, 940px"
          priority
          className="block h-auto w-full"
        />
        {show && overlaySvg}
      </div>

      <p className="text-sm text-weak">
        네 장 모두 같은 방 하나로 정합돼, 추정된 벽 경계(파랑)가 사진마다 실제 모서리 위에
        놓입니다. 노란 사각형은 <b className="font-semibold text-body">창</b> — 한 장에서 읽은
        창 모서리를 벽면과 교차시켜 3D 위치를 구한 뒤 나머지 사진에도 되쏜 것입니다. 여기서 얻은
        구조가 {ROOM_DIMS.width}m × {ROOM_DIMS.depth}m × {ROOM_DIMS.height}m 방이 됩니다.
      </p>
    </div>
  );
}
