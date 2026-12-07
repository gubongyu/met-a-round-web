"use client";

export const STEPS = ["사진", "코너·엣지 추정", "3D 구조", "가구 배치"] as const;

export function Stepper({
  current,
  onSelect,
  maxReached,
}: {
  current: number;
  onSelect: (i: number) => void;
  maxReached: number;
}) {
  return (
    <ol className="flex items-center justify-center">
      {STEPS.map((label, i) => {
        const active = i === current;
        const done = i < maxReached;
        const reachable = i <= maxReached;
        return (
          <li key={label} className="flex items-center">
            <button
              disabled={!reachable}
              onClick={() => reachable && onSelect(i)}
              className="group flex items-center gap-2.5 rounded-full py-2 pr-1 transition disabled:cursor-default"
            >
              <span
                className={[
                  "flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-bold transition-all",
                  active
                    ? "bg-accent text-white shadow-[0_8px_20px_-8px_rgba(49,130,246,0.7)]"
                    : done
                      ? "bg-accent text-white"
                      : "bg-tint text-weak",
                ].join(" ")}
              >
                {done ? "✓" : String(i + 1)}
              </span>
              <span
                className={[
                  "hidden whitespace-nowrap text-sm font-semibold transition-colors sm:inline",
                  active
                    ? "text-strong"
                    : reachable
                      ? "text-body group-hover:text-strong"
                      : "text-weak",
                ].join(" ")}
              >
                {label}
              </span>
            </button>
            {i < STEPS.length - 1 && (
              <span
                className={[
                  "mx-2 h-0.5 w-8 rounded-full transition-colors sm:w-12",
                  i < maxReached ? "bg-accent" : "bg-tint-strong",
                ].join(" ")}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
