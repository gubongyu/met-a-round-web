"use client";

import { useEffect, useRef, useState } from "react";
import { ProjectorGuides } from "@/components/ProjectorView";
import { ProjectorWarpEditor } from "@/components/ProjectorWarpEditor";
import { ProjectorWarpContext, useProjectorWarp } from "@/lib/useProjectorWarp";
import type { ProjectorParams } from "@/lib/projector";

/**
 * components/ProjectorShell.tsx — 투사 화면 셸
 *
 * 시뮬레이션 네 단계(사진 → 코너·엣지 추정 → 3D 구조 → 가구 배치)를 모두 같은 투사 화면
 * 안에 넣는다. 검정 백드롭 + 비율 고정 박스 + 정렬 가이드는 단계와 무관하게 여기서만
 * 그리므로, 단계를 넘겨도 한 번 잡아 둔 네 모서리가 그대로다.
 *
 * 코너핀 보정(`K`)도 여기 산다 — 두 투사 페이지가 이 셸을 쓰므로 보정 UI 와 보정값
 * context 를 한 곳에서 준다. 씬은 `useWarpPoints()` 로 받아 워핑 패스에 넘긴다.
 *
 * 투사 중에는 박스가 화면을 **꽉 채운다**. 예전에는 출력 비율 프리셋으로 레터박스를
 * 쳤는데, 그건 매핑 소프트웨어가 브라우저 창을 통째로 Live Input 으로 받던 시절의
 * 제약이었다. 이제 면별 워핑이 안에 있으니 출력 사각형이 무슨 모양이든 보정점 7개가
 * 실물 모서리에 맞춰 준다 — 레터박스는 프로젝터 픽셀만 버리는 셈이다.
 *
 * 그래서 기본 보정값·가이드·에디터는 프리셋이 아니라 **실제 박스 비율**을 쓴다.
 *
 * 켜고 끌 때도 children 의 트리 위치가 바뀌면 안 된다 (Room3D 가 리마운트되면 가구 배치와
 * 카메라가 날아간다). 그래서 꺼져 있을 때도 같은 래퍼를 두고 `display: contents` 로
 * 레이아웃에서만 사라지게 한다.
 */

/** 가이드 우상단 단축키 안내 기본값 — 시뮬레이션 투사의 키. */
const SIMULATION_HINT = [
  "ESC 종료 · G 가이드 · K 보정 · PgUp/PgDn 단계",
  "Space 회전/하루 재생 · [ ] 좌우 · ↑↓ 고저 · 0 리셋",
  "3D 단계 ←→ 시각 · 1~4 계절 · S 햇빛 · R 리모컨",
];

/**
 * 부모가 `space-y-*` 를 쓰면 형제 사이에 `margin-top` 이 붙는다(시뮬레이션 페이지의
 * `<main class="space-y-12">`). `top:0` + `bottom:0` 인 fixed 박스에 마진이 붙으면 높이가
 * 그만큼 **깎인다**(1600×900 창에서 852px). 예전에는 박스가 높이를 명시하고 가운데
 * 정렬이라 위치만 밀려 눈에 안 띄었다. 부모를 셸이 고를 수 없으므로 인라인으로 못 박는다.
 */
const NO_MARGIN = { margin: 0 } as const;

export function ProjectorShell({
  active,
  proj,
  info,
  hint = SIMULATION_HINT,
  onExit,
  children,
}: {
  active: boolean;
  proj: ProjectorParams;
  info: string[]; // 가이드 좌하단에 찍을 줄 (비율 · 단계)
  hint?: string[]; // 가이드 우상단 단축키 — 투사하는 씬마다 키가 다르다
  onExit: () => void;
  children: React.ReactNode;
}) {
  const guides = active && proj.guides;

  const boxRef = useRef<HTMLDivElement>(null);
  // 박스가 화면을 꽉 채우므로 실제 비율은 뷰포트 비율이다. 서버 렌더에는 창이 없으니
  // 마운트 뒤에야 잴 수 있다 — 그전에는 16:10 으로 두어 하이드레이션이 어긋나지 않게 한다.
  // 첫 **클라이언트** 렌더부터 진짜 크기를 안다 — effect 를 기다리면 그 한 프레임 동안
  // 기본 보정값이 대체 비율로 잡힌다. 서버에는 창이 없으므로 null 로 시작한다.
  const [out, setOut] = useState<{ w: number; h: number } | null>(() =>
    typeof window === "undefined" ? null : { w: window.innerWidth, h: window.innerHeight },
  );
  useEffect(() => {
    const measure = () => setOut({ w: window.innerWidth, h: window.innerHeight });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const ratio = out ? out.w / Math.max(1, out.h) : 16 / 10;
  const warp = useProjectorWarp(ratio, boxRef, active);

  return (
    <>
      {/* 쿼드 밖은 순수 검정 — 가벽 밖으로 새는 빛을 없앤다 */}
      <div className={active ? "fixed inset-0 z-40 bg-black" : "hidden"} style={NO_MARGIN} />

      <div
        ref={boxRef}
        className={active ? "fixed inset-0 z-50 overflow-hidden bg-black" : "contents"}
        style={NO_MARGIN}
      >
        <ProjectorWarpContext.Provider value={warp.points}>{children}</ProjectorWarpContext.Provider>

        {guides && (
          <>
            <ProjectorGuides
              ratio={ratio}
              // 실제로 내보내는 픽셀 크기 — 프로젝터 입력 해상도와 다르면 늘여서 쏘므로
              // 운영자가 바로 알아챌 수 있어야 한다.
              info={out ? [...info, `출력 ${out.w} × ${out.h}`] : info}
            />
            <button
              onClick={onExit}
              className="absolute left-3 top-3 z-10 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/70 transition hover:bg-white/20"
            >
              ESC 종료
            </button>
            <div className="pointer-events-none absolute right-3 top-3 rounded-lg bg-black/80 px-2.5 py-2 text-right text-[11px] leading-relaxed text-white/70">
              {hint.map((line, i) => (
                <div key={i}>{line}</div>
              ))}
            </div>
          </>
        )}

        {active && warp.editing && (
          <ProjectorWarpEditor
            ratio={ratio}
            points={warp.points}
            selected={warp.selected}
            onChange={warp.setPoints}
            onSelect={warp.select}
          />
        )}
      </div>
    </>
  );
}
