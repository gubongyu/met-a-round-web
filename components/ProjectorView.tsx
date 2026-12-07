"use client";

/**
 * components/ProjectorView.tsx — 빔프로젝터 투사 모드 부품
 *
 * 실물 L자 가벽(벽 2면 + 바닥)의 모서리에 대각선으로 쏘는 시연용. 3D 씬 자체는
 * components/ProjectorScene.tsx 가 그리고(고정 직교 아이소 카메라), 여기에는 그 위에
 * 얹는 정렬 가이드만 남는다 — 면별 워핑·마스킹은 `lib/projectorWarpPass.ts` 가 맡는다.
 */

/**
 * 정렬 가이드 — 보정 전 원본 실루엣을 확인하는 기준선.
 * 실제 면별 보정은 `K` 로 띄우는 7점 핸들(`ProjectorWarpEditor`)로 한다.
 * 화면 테두리(쿼드 워핑의 네 점), 중앙 세로선(가벽 모서리 꺾임선), 안전 영역을 그린다.
 */
export function ProjectorGuides({
  ratio,
  info,
}: {
  ratio: number;
  info: string[];
}) {
  const W = 1000;
  const H = Math.round(W / ratio);
  const tick = 26;
  const corners: [number, number][] = [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
  ];
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {/* 출력 테두리 = 쿼드 워핑으로 가벽 바깥선에 맞출 네 점 */}
      <rect x={1} y={1} width={W - 2} height={H - 2} fill="none" stroke="#00e5ff" strokeWidth={2} />
      {corners.map(([x, y], i) => (
        <g key={i} stroke="#00e5ff" strokeWidth={4}>
          <line x1={x} y1={y} x2={x + (x === 0 ? tick : -tick)} y2={y} />
          <line x1={x} y1={y} x2={x} y2={y + (y === 0 ? tick : -tick)} />
        </g>
      ))}
      {/* 가벽 모서리 꺾임선이 와야 할 중앙 세로선 */}
      <line x1={W / 2} y1={0} x2={W / 2} y2={H} stroke="#ff4949" strokeWidth={2} strokeDasharray="12 10" />
      {/* 안전 영역 5% — 이 밖은 마스킹으로 잘려나갈 수 있다 */}
      <rect
        x={W * 0.05}
        y={H * 0.05}
        width={W * 0.9}
        height={H * 0.9}
        fill="none"
        stroke="rgba(255,255,255,0.35)"
        strokeWidth={1.5}
        strokeDasharray="6 8"
      />
      {info.map((line, i) => (
        <text
          key={i}
          x={16}
          y={H - 16 - (info.length - 1 - i) * 20}
          fill="#00e5ff"
          fontSize={15}
          fontFamily="var(--font-sans)"
        >
          {line}
        </text>
      ))}
    </svg>
  );
}
