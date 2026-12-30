"use client";

import {
  KNOCK_KIND_MAP,
  formatKnockTime,
  type KnockEvent,
  type MemberSlot,
} from "@/lib/types";
import { PlayMiniIcon } from "./HandIcons";
import { soundEngine } from "@/lib/soundEngine";

interface MiniKnockLogProps {
  knocks: KnockEvent[];
  mySlot: MemberSlot | null;
  onReplay: (knock: KnockEvent) => void;
}

export function MiniKnockLog({ knocks, mySlot, onReplay }: MiniKnockLogProps) {
  const latest = knocks.slice(0, 3);

  return (
    <section aria-label="Nhật ký 3 lần gõ gần nhất" className="w-full pt-2">
      <hr className="pencil-divider mb-2" />
      {latest.length === 0 ? (
        <p className="text-center text-[0.78rem] text-[var(--ink-soft)] py-1">
          Trang sổ còn mới tinh — bấm thử cái nút cam kia đi!
        </p>
      ) : (
        <ul className="flex flex-col gap-1 m-0 p-0 list-none">
          {latest.map((k) => {
            const meta = KNOCK_KIND_MAP[k.kind];
            const isMine = mySlot !== null && k.senderSlot === mySlot;
            const who = isMine ? "Bạn" : k.senderName;
            const combo = k.rhythmMs.length > 1 ? ` ×${k.rhythmMs.length}` : "";
            const strong = k.intensity >= 0.72 ? " (siêu to)" : "";

            return (
              <li key={k.id}>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.playButtonClick(true);
                    onReplay(k);
                  }}
                  className="w-full flex items-center justify-between gap-2 rounded-[10px] px-2 py-1 text-left transition-colors hover:bg-[var(--paper-tint)] cursor-pointer border-0 bg-transparent text-[var(--ink)]"
                  aria-label={`Nghe lại ${who} ${meta.verb}${combo}${strong}`}
                >
                  <span className="flex items-center gap-2 min-w-0 text-[0.78rem] leading-snug">
                    <span
                      aria-hidden="true"
                      className="inline-block w-2 h-2 rounded-full shrink-0 border border-[var(--ink)]"
                      style={{ backgroundColor: meta.accentHex }}
                    />
                    <span className="tabular-nums text-[0.72rem] text-[var(--ink-soft)] shrink-0">
                      {formatKnockTime(k.createdAt)}
                    </span>
                    <span className="truncate font-medium">
                      {who} {meta.verb}
                      <span className="font-semibold text-[var(--cocoa-point)]">
                        {combo}
                        {strong}
                      </span>
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="inline-flex items-center justify-center w-6 h-6 rounded-full border-[1.8px] border-[var(--ink)] bg-[var(--paper-warm)] text-[var(--ink)] shrink-0"
                  >
                    <PlayMiniIcon className="w-3.5 h-3.5" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
