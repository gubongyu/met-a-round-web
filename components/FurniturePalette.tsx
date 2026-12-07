"use client";

import { FURNITURE, FURNITURE_TYPES, type FurnitureItem, type FurnitureType } from "@/lib/room3d";

// 토스식 스위치 토글 (재사용)
export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between text-sm text-body">
      {label}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={[
          "relative h-6 w-10 rounded-full transition-colors",
          checked ? "bg-accent" : "bg-tint-strong",
        ].join(" ")}
      >
        <span
          className={[
            // left-0 기준 + translate-x 로 트랙(h-6 w-10) 안에서만 knob 이동
            "absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform",
            checked ? "translate-x-[18px]" : "translate-x-[2px]",
          ].join(" ")}
        />
      </button>
    </label>
  );
}

export function FurniturePalette({
  onAdd,
  selected,
  onUpdate,
  onRemove,
}: {
  onAdd: (type: FurnitureType) => void;
  selected: FurnitureItem | null;
  onUpdate: (patch: Partial<FurnitureItem>) => void;
  onRemove: () => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h3 className="mb-2 text-xs font-semibold text-weak">가구 추가</h3>
        <div className="grid grid-cols-3 gap-2">
          {FURNITURE_TYPES.map((t) => (
            <button
              key={t}
              onClick={() => onAdd(t)}
              className="flex flex-col items-center gap-1.5 rounded-xl bg-tint px-2 py-2.5 text-xs font-semibold text-body transition hover:bg-tint-strong active:scale-[0.97]"
            >
              <span
                className="h-3.5 w-3.5 rounded-md"
                style={{ background: FURNITURE[t].defaultColor }}
              />
              {FURNITURE[t].label}
            </button>
          ))}
        </div>
      </div>

      {selected && (
        <div className="space-y-3 border-t border-line pt-4">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-strong">
            선택: {FURNITURE[selected.type].label}
            {selected.locked && (
              <span className="rounded-md bg-tint px-1.5 py-0.5 text-[11px] font-semibold text-weak">
                고정됨
              </span>
            )}
          </h3>
          <Toggle
            label="고정 (드래그 잠금)"
            checked={selected.locked}
            onChange={(v) => onUpdate({ locked: v })}
          />
          <label className="flex items-center justify-between text-sm text-body">
            회전
            <input
              type="range"
              min={0}
              max={Math.PI * 2}
              step={0.05}
              value={selected.rotationY}
              onChange={(e) => onUpdate({ rotationY: Number(e.target.value) })}
            />
          </label>
          {/* GLB 가구는 모델 자체 재질을 쓰므로 색상을 바꿀 수 없다. */}
          {!FURNITURE[selected.type].model && (
            <label className="flex items-center justify-between text-sm text-body">
              색상
              <input
                type="color"
                value={selected.color}
                onChange={(e) => onUpdate({ color: e.target.value })}
              />
            </label>
          )}
          <button
            onClick={onRemove}
            className="w-full rounded-xl bg-danger/[0.08] px-3 py-2 text-xs font-semibold text-danger transition hover:bg-danger/[0.16] active:scale-[0.98]"
          >
            삭제
          </button>
        </div>
      )}
      <p className="text-xs text-weak">가구를 클릭해 선택하고, 드래그로 이동하세요.</p>
    </div>
  );
}
