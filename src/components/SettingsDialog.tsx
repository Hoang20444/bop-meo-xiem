"use client";

import { useEffect, useRef, useState } from "react";
import type { MemberSlot } from "@/lib/types";
import { soundEngine } from "@/lib/soundEngine";
import { CloseIcon } from "./HandIcons";

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  roomCode: string;
  mySlot: MemberSlot;
  myName: string;
  pushSupported: boolean;
  pushSubscribed: boolean;
  pushBusy: boolean;
  pushStatusText: string | null;
  isIosSafariNeedsInstall: boolean;
  vapidConfigured: boolean;
  onSaveName: (name: string) => Promise<void>;
  onSwitchSlot: (nextSlot: MemberSlot) => Promise<void>;
  onTogglePush: () => Promise<void>;
  keySfxEnabled: boolean;
  onToggleKeySfx: () => void;
}

export function SettingsDialog({
  open,
  onClose,
  roomCode,
  mySlot,
  myName,
  pushSupported,
  pushSubscribed,
  pushBusy,
  pushStatusText,
  isIosSafariNeedsInstall,
  vapidConfigured,
  onSaveName,
  onSwitchSlot,
  onTogglePush,
  keySfxEnabled,
  onToggleKeySfx,
}: SettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [nameInput, setNameInput] = useState(myName);
  const [copied, setCopied] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [switchingSlot, setSwitchingSlot] = useState(false);

  useEffect(() => {
    setNameInput(myName);
  }, [myName, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const inviteSlot: MemberSlot = mySlot === 1 ? 2 : 1;

  const handleCopyLink = async () => {
    const configuredBase = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
    const baseOrigin =
      configuredBase && configuredBase.startsWith("https://")
        ? configuredBase
        : window.location.origin;
    const url = `${baseOrigin}/r/${roomCode}?join=${inviteSlot}`;
    try {
      await navigator.clipboard.writeText(url);
      soundEngine.unlock();
      soundEngine.playSuccessChime();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback prompt if clipboard API blocked
      window.prompt("Sao chép link mời bạn ấy vào phòng:", url);
    }
  };

  const handleSwitchSeat = async () => {
    setSwitchingSlot(true);
    try {
      await onSwitchSlot(inviteSlot);
    } finally {
      setSwitchingSlot(false);
    }
  };

  const handleNameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nameInput.trim();
    if (!clean) return;
    setSavingName(true);
    try {
      await onSaveName(clean);
    } finally {
      setSavingName(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="sketch-dialog"
      aria-labelledby="settings-title"
      onClose={onClose}
      {...({ closedby: "any" } as Record<string, string>)}
    >
      <div className="sketch-dialog-sheet max-h-[88dvh] overflow-y-auto scroll-panel-y">
        <span aria-hidden="true" className="washi-tape" />

        <div className="flex items-center justify-between mt-1 mb-3">
          <h2
            id="settings-title"
            className="font-sketch text-[1.28rem] font-extrabold text-[var(--ink)]"
          >
            Cài đặt góc sổ
          </h2>
          <form method="dialog">
            <button
              type="submit"
              aria-label="Đóng cài đặt"
              className="sketch-icon-btn w-9 h-9"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </form>
        </div>

        <div className="flex flex-col gap-3.5">
          {/* 1) Share link */}
          <div className="rounded-[15px] border-2 border-[var(--ink)] bg-[var(--paper-warm)] p-3">
            <p className="font-sketch text-[0.86rem] font-bold text-[var(--ink)]">
              Link mời bạn vào Ghế {inviteSlot}
            </p>
            <p className="mt-0.5 text-[0.76rem] text-[var(--ink-soft)] break-all">
              /r/{roomCode}?join={inviteSlot}
            </p>
            <button
              type="button"
              onClick={handleCopyLink}
              className="font-sketch sketch-card-btn mt-2.5 w-full rounded-[13px] bg-[var(--butter-pastel)] py-2 text-[0.9rem] font-bold text-[var(--ink)]"
              style={{ boxShadow: "3px 3px 0 var(--ink)" }}
            >
              {copied ? "Đã chép link rồi!" : `Chép link mời Ghế ${inviteSlot}`}
            </button>
          </div>

          {/* 2) Edit nickname */}
          <form onSubmit={handleNameSubmit} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="settings-name-input"
                className="font-sketch text-[0.86rem] font-bold text-[var(--ink)]"
              >
                Biệt danh của bạn (Ghế {mySlot})
              </label>
              <button
                type="button"
                disabled={switchingSlot}
                onClick={handleSwitchSeat}
                className="font-sketch rounded-full border-[1.8px] border-[var(--ink)] bg-[var(--butter-pastel)]/75 px-2.5 py-0.5 text-[0.7rem] font-bold text-[var(--ink)] cursor-pointer disabled:opacity-60"
              >
                {switchingSlot ? "Đang đổi…" : `Đổi sang Ghế ${inviteSlot}`}
              </button>
            </div>
            <div className="flex gap-2">
              <input
                id="settings-name-input"
                type="text"
                maxLength={24}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="flex-1 min-w-0 rounded-[12px] border-[2.3px] border-[var(--ink)] bg-[#FFFCF5] px-3 py-2 text-[16px] sm:text-[0.88rem] font-medium text-[var(--ink)]"
              />
              <button
                type="submit"
                disabled={savingName}
                className="font-sketch sketch-card-btn rounded-[12px] bg-[var(--paper-tint)] px-3.5 py-2 text-[0.85rem] font-bold text-[var(--ink)] shrink-0"
                style={{ boxShadow: "2px 3px 0 var(--ink)" }}
              >
                {savingName ? "…" : "Lưu"}
              </button>
            </div>
          </form>

          {/* 3) Push Notification controls + iOS Home Screen guide */}
          {(isIosSafariNeedsInstall || vapidConfigured) && (
            <div className="rounded-[15px] border-2 border-[var(--ink)] bg-[var(--paper-warm)] p-3">
              <p className="font-sketch text-[0.86rem] font-bold text-[var(--ink)]">
                Chuông báo khi tắt web
              </p>
              {isIosSafariNeedsInstall ? (
                <div className="mt-1.5 text-[0.79rem] leading-relaxed text-[var(--ink)]">
                  <p className="font-semibold text-[var(--cocoa-point)]">
                    Để iPhone báo chuông mà không cần tải app:
                  </p>
                  <ol className="mt-1 ml-4 list-decimal space-y-0.5 text-[var(--ink-soft)]">
                    <li>
                      Bấm nút <strong>Chia sẻ (↗)</strong> ở thanh dưới Safari
                    </li>
                    <li>
                      Chọn <strong>&ldquo;Thêm vào Màn hình chính&rdquo;</strong>
                    </li>
                    <li>Mở lại từ icon Bộp! và bấm bật chuông!</li>
                  </ol>
                </div>
              ) : !pushSupported ? (
                <p className="mt-1 text-[0.78rem] text-[var(--ink-soft)]">
                  Trình duyệt này chưa hỗ trợ Web Push nền. Bạn vẫn nhận tín hiệu tức thì khi mở trang nhé!
                </p>
              ) : (
                <>
                  <p className="mt-0.5 text-[0.76rem] leading-relaxed text-[var(--ink-soft)]">
                    Bật để nhận thông báo màn hình khóa lúc tắt web. Chạm vào thông báo là mèo nhảy &amp; kêu lại đúng nhịp!
                  </p>
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={onTogglePush}
                    className={`font-sketch sketch-card-btn mt-2 w-full rounded-[13px] py-2 text-[0.9rem] font-bold ${
                      pushSubscribed
                        ? "bg-[var(--paper-tint)] text-[var(--ink)]"
                        : "bg-[var(--meadow-marker)] text-[var(--paper)]"
                    }`}
                    style={{
                      boxShadow: "3px 3px 0 var(--ink)",
                      textShadow: pushSubscribed ? "none" : "1px 1px 0 #261F1B",
                    }}
                  >
                    {pushBusy
                      ? "Đang xử lý…"
                      : pushSubscribed
                        ? "Tắt chuông báo nền"
                        : "Bật chuông báo nền"}
                  </button>
                </>
              )}
              {pushStatusText && (
                <p className="mt-1.5 text-[0.75rem] font-medium text-[var(--cocoa-point)]">
                  {pushStatusText}
                </p>
              )}
            </div>
          )}

          {/* 4) Bongo keyboard typing SFX toggle */}
          <button
            type="button"
            onClick={onToggleKeySfx}
            aria-pressed={keySfxEnabled}
            className={`font-sketch sketch-card-btn w-full rounded-[14px] py-2 text-[0.88rem] font-bold ${
              keySfxEnabled
                ? "bg-[var(--meadow-marker)]/55 text-[var(--ink)]"
                : "bg-[var(--paper-tint)] text-[var(--ink-soft)]"
            }`}
            style={{ boxShadow: "3px 3px 0 var(--ink)" }}
          >
            {keySfxEnabled
              ? "Âm gõ phím Bongo Cat: BẬT"
              : "Âm gõ phím Bongo Cat: TẮT"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
