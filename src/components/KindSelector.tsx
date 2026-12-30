"use client";

import { KNOCK_KINDS, type KnockKind } from "@/lib/types";
import { KnockKindIcon } from "./HandIcons";
import { soundEngine } from "@/lib/soundEngine";

interface KindSelectorProps {
  selected: KnockKind;
  onSelect: (kind: KnockKind) => void;
}

const TILTS = ["-1.4deg", "1deg", "-0.8deg", "1.3deg"];

export function KindSelector({ selected, onSelect }: KindSelectorProps) {
  return (
    <div
      role="radiogroup"
      aria-label="Chọn kiểu tín hiệu gửi đi"
      className="grid grid-cols-4 gap-2 w-full"
    >
      {KNOCK_KINDS.map((item, idx) => {
        const isSelected = selected === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            data-selected={isSelected ? "true" : "false"}
            onClick={() => {
              soundEngine.unlock();
              soundEngine.playStampSelect(item.id, idx);
              onSelect(item.id);
            }}
            className="stamp-pill flex-col gap-0.5 py-2 px-1"
            style={
              {
                "--pill-tilt": TILTS[idx % TILTS.length],
              } as React.CSSProperties
            }
          >
            <span
              aria-hidden="true"
              className="stamp-pill-fill"
              style={{ backgroundColor: item.accentHex, opacity: isSelected ? 0.34 : 0 }}
            />
            <span className="relative z-10 flex flex-col items-center gap-0.5">
              <KnockKindIcon kind={item.id} className="w-5 h-5" />
              <span className="text-[0.76rem] font-bold tracking-tight whitespace-nowrap">
                {item.shortLabel}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
