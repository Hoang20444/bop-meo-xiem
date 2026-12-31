"use client";

import { useEffect, useRef, useState } from "react";
import type { MemberSlot, RoomMember } from "@/lib/types";
import { soundEngine } from "@/lib/soundEngine";

interface OnboardingModalProps {
  open: boolean;
  members: RoomMember[];
  initialSlot: MemberSlot;
  initialName: string;
  lockedSlot?: MemberSlot | null;
  onSave: (slot: MemberSlot, nickname: string) => Promise<void>;
}

export function OnboardingModal({
  open,
  members,
  initialSlot,
  initialName,
  lockedSlot = null,
  onSave,
}: OnboardingModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [slot, setSlot] = useState<MemberSlot>(lockedSlot ?? initialSlot);
  const [allowSlotChange, setAllowSlotChange] = useState(false);
  const [nickname, setNickname] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSlot(lockedSlot ?? initialSlot);
      setAllowSlotChange(false);
    }
  }, [initialSlot, lockedSlot, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const member1 = members.find((m) => m.slot === 1);
  const member2 = members.find((m) => m.slot === 2);
  const isLocked = lockedSlot !== null && !allowSlotChange;
  const otherMember = lockedSlot === 1 ? member2 : lockedSlot === 2 ? member1 : undefined;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nickname.trim();
    if (!clean) {
      setError("Nhập một cái tên ngắn dễ nhớ nhé!");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(slot, clean);
    } catch {
      setError("Chưa lưu được, bạn thử bấm lại xem sao.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="sketch-dialog"
      aria-labelledby="onboarding-title"
      onCancel={(e) => {
        // Keep onboarding open until user picks a nickname
        e.preventDefault();
      }}
    >
      <div className="sketch-dialog-sheet">
        <span aria-hidden="true" className="washi-tape" />

        <h1
          id="onboarding-title"
          className="font-sketch mt-2 text-center text-[1.45rem] font-extrabold text-[var(--ink)]"
        >
          Chào bạngg!!
        </h1>
        <p className="mt-1 text-center text-[0.86rem] leading-relaxed text-[var(--ink-soft)]">
          Chọn chỗ ngồi và tên để bên kia biết ai đang cốc cốc nhé.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3.5">
          {isLocked && (
            <div className="flex flex-col items-center gap-1 rounded-[14px] border-2 border-[var(--ink)] bg-[var(--butter-pastel)]/75 px-3 py-2 text-center">
              <span className="font-sketch text-[0.9rem] font-bold text-[var(--ink)]">
                Bạn đang vào Ghế {lockedSlot}
                {otherMember ? ` cùng ${otherMember.nickname}` : ""}
              </span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.playToggle(false);
                  setAllowSlotChange(true);
                }}
                className="cursor-pointer border-0 bg-transparent p-0 text-[0.74rem] font-medium text-[var(--cocoa-point)] underline underline-offset-2"
              >
                Muốn chọn lại ghế khác?
              </button>
            </div>
          )}

          <div>
            <span className="font-sketch block text-[0.86rem] font-bold text-[var(--ink)] mb-1.5">
              Bạn ngồi ghế nào?
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isLocked && lockedSlot !== 1}
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.playToggle(true);
                  setSlot(1);
                }}
                aria-pressed={slot === 1}
                className={`sketch-card-btn rounded-[15px_12px_14px_16px] px-3 py-2 text-left text-[0.85rem] disabled:opacity-45 disabled:cursor-not-allowed ${slot === 1
                  ? "bg-[var(--butter-pastel)] text-[var(--ink)]"
                  : "bg-[var(--paper-warm)] text-[var(--ink-soft)]"
                  }`}
                style={{ boxShadow: slot === 1 ? "3px 4px 0 var(--ink)" : "2px 2px 0 var(--ink)" }}
              >
                <span className="font-sketch block font-bold text-[var(--ink)]">
                  Ghế 1
                </span>
                <span className="block truncate text-[0.74rem]">
                  {member1 ? `Đang tên: ${member1.nickname}` : "Còn trống"}
                </span>
              </button>

              <button
                type="button"
                disabled={isLocked && lockedSlot !== 2}
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.playToggle(true);
                  setSlot(2);
                }}
                aria-pressed={slot === 2}
                className={`sketch-card-btn rounded-[13px_16px_12px_15px] px-3 py-2 text-left text-[0.85rem] disabled:opacity-45 disabled:cursor-not-allowed ${slot === 2
                  ? "bg-[var(--butter-pastel)] text-[var(--ink)]"
                  : "bg-[var(--paper-warm)] text-[var(--ink-soft)]"
                  }`}
                style={{ boxShadow: slot === 2 ? "3px 4px 0 var(--ink)" : "2px 2px 0 var(--ink)" }}
              >
                <span className="font-sketch block font-bold text-[var(--ink)]">
                  Ghế 2
                </span>
                <span className="block truncate text-[0.74rem]">
                  {member2 ? `Đang tên: ${member2.nickname}` : "Còn trống"}
                </span>
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="nickname-input"
              className="font-sketch block text-[0.86rem] font-bold text-[var(--ink)] mb-1"
            >
              Tên hiển thị của bạn
            </label>
            <input
              id="nickname-input"
              type="text"
              maxLength={24}
              placeholder="Cho name vô đây👌"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              autoFocus
              className="w-full rounded-[13px_15px_12px_14px] border-[2.5px] border-[var(--ink)] bg-[#FFFCF5] px-3.5 py-2.5 text-[16px] sm:text-[0.95rem] font-medium text-[var(--ink)] placeholder:text-[var(--ink-soft)]/70"
            />
            {error && (
              <p className="mt-1 text-[0.78rem] font-medium text-[#B84122]">
                {error}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            onClick={() => {
              soundEngine.unlock();
              soundEngine.playButtonClick(true);
            }}
            className="font-sketch sketch-card-btn mt-1 w-full rounded-[17px_14px_19px_15px] bg-[var(--oil-tangerine)] py-3 text-[1.08rem] font-extrabold text-[var(--paper)] disabled:opacity-60"
            style={{
              textShadow: "1.5px 1.5px 0 #261F1B",
            }}
          >
            {saving ? "Đang ghi tên…" : "Vào cốc cốc thôi!"}
          </button>
        </form>
      </div>
    </dialog>
  );
}
