"use client";

import Image from "next/image";
import { SCAN_VIEWS } from "@/lib/roomScan";

// 원본 사진 크기 — next/image 가 이 비율로 리사이즈본을 만든다.
const PHOTO_W = 4000;
const PHOTO_H = 2252;

/** 1단계 — 실제로 촬영한 방 사진 4장. 여기서 추정을 시작한다. */
export function ScanPhotos({ busy, onStart }: { busy: boolean; onStart: () => void }) {
  return (
    <div className="toss-card rise space-y-6">
      <div className="space-y-1.5">
        <p className="text-sm font-bold text-strong">촬영한 방 사진 4장</p>
        <p className="text-sm text-weak">
          한 회의실을 위치를 옮겨가며 찍은 사진입니다. 서버로 올리지 않고 브라우저 안에서
          코너·엣지 추정부터 3D 재구성까지 진행합니다.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {SCAN_VIEWS.map((v, i) => (
          <figure key={v.image} className="space-y-1.5">
            <Image
              src={v.image}
              alt={`촬영 ${i + 1}`}
              width={PHOTO_W}
              height={PHOTO_H}
              sizes="(max-width: 640px) 45vw, 220px"
              className="aspect-video w-full rounded-xl object-cover shadow-sm"
            />
            <figcaption className="mono-label">VIEW {String(i + 1).padStart(2, "0")}</figcaption>
          </figure>
        ))}
      </div>

      <button onClick={onStart} disabled={busy} className="toss-btn-primary">
        {busy ? "추정 중…" : "코너·엣지 추정하기"}
      </button>
    </div>
  );
}
