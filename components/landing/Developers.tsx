import { Reveal } from "@/components/landing/Reveal";

type Dev = {
  name: string;
  role: string;
  initials: string;
  /** public/developer/ 아래 사진 파일. 없으면 이니셜 원으로 표시한다. */
  photo?: string;
  desc: string;
};

const DEVELOPERS: Dev[] = [
  {
    name: "구본규",
    role: "AI (3D Vision)",
    initials: "구",
    photo: "구본규.jpg",
    desc: "다중 뷰 기하·벽선 추출·병합으로 실측 3D 방을 복원하는 비전 파이프라인을 설계·구현했습니다.",
  },
  {
    name: "전성민",
    role: "Backend (Spring)",
    initials: "전",
    desc: "Spring 기반 재구성 API와 AI 추론 서버 연동 백엔드를 구현했습니다.",
  },
  {
    name: "서준혁",
    role: "Frontend (Kotlin)",
    initials: "서",
    desc: "Kotlin 기반 프론트엔드로 3D 방 뷰어와 배치·공유 UI를 구현했습니다.",
  },
];

function Avatar({ dev }: { dev: Dev }) {
  if (!dev.photo) {
    return (
      <div
        aria-label={dev.name}
        className="flex h-28 w-28 items-center justify-center rounded-full bg-[#1428A0]/[0.08] text-4xl font-extrabold text-[#1428A0] ring-2 ring-[#00C6FF]/40"
      >
        {dev.initials}
      </div>
    );
  }
  return (
    <img
      src={`/developer/${encodeURIComponent(dev.photo)}`}
      alt={dev.name}
      className="h-28 w-28 rounded-full object-cover ring-2 ring-[#00C6FF]/40"
    />
  );
}

/** 페이지 최하단 개발자 소개 섹션. 헤더·카드가 순차 등장. */
export function Developers() {
  return (
    <section className="mx-auto max-w-5xl px-6 py-24 text-center sm:px-10">
      <Reveal>
        <div className="mb-3 font-mono text-xs font-semibold tracking-[0.08em] text-[#1428A0]">TEAM</div>
        <h2 className="mb-3 text-3xl font-extrabold text-[#0B1220]">만든 사람들</h2>
        <p className="mb-12 text-[15px] text-[#5F6B7A]">한양대학교 소프트웨어학부 · 라이프놀로지 랩 3기</p>
      </Reveal>
      <div className="grid gap-8 sm:grid-cols-3">
        {DEVELOPERS.map((d, i) => (
          <Reveal key={d.name} delay={i * 110} className="glass-lite flex flex-col items-center p-8 text-center">
            <Avatar dev={d} />
            <div className="mt-5 text-lg font-bold text-[#0B1220]">{d.name}</div>
            <span className="tech-tag mt-2 inline-block">{d.role}</span>
            <p className="mt-4 break-keep text-sm leading-relaxed text-[#4A5568]">{d.desc}</p>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
