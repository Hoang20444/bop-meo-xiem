"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  formatChatDateDivider,
  formatKnockTime,
  KNOCK_KIND_MAP,
  type ChatMessage,
  type ChatTimelineItem,
  type KnockEvent,
  type KnockKind,
  type MemberSlot,
} from "@/lib/types";
import { soundEngine } from "@/lib/soundEngine";
import { CloseIcon, PlayMiniIcon, TrashMiniIcon } from "./HandIcons";

interface ChatHistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  messages: ChatMessage[];
  knocks: KnockEvent[];
  mySlot: MemberSlot | null;
  friendName: string;
  hasMore: boolean;
  loadingHistory: boolean;
  tableMissing: boolean;
  onLoadMore: () => void;
  onReplayKnock: (knock: KnockEvent) => void;
  onDeleteMessage: (messageId: string) => void;
  draft: string;
  onDraftChange: (value: string) => void;
  onSendMessage: () => void;
  sendingMessage: boolean;
  selectedKind: KnockKind;
}

export function ChatHistoryDrawer({
  open,
  onClose,
  messages,
  knocks,
  mySlot,
  friendName,
  hasMore,
  loadingHistory,
  tableMissing,
  onLoadMore,
  onReplayKnock,
  onDeleteMessage,
  draft,
  onDraftChange,
  onSendMessage,
  sendingMessage,
  selectedKind,
}: ChatHistoryDrawerProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const wasOpenRef = useRef(false);

  const timeline = useMemo<ChatTimelineItem[]>(() => {
    const items: ChatTimelineItem[] = [
      ...messages.map((m) => ({
        type: "message" as const,
        data: m,
        createdAt: m.createdAt,
      })),
      ...knocks.map((k) => ({
        type: "knock" as const,
        data: k,
        createdAt: k.createdAt,
      })),
    ];
    items.sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
    return items;
  }, [messages, knocks]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Auto-scroll to newest entry when drawer opens or new message arrives
  useEffect(() => {
    if (open && (!wasOpenRef.current || timeline.length > 0)) {
      const id = window.requestAnimationFrame(() => {
        bottomRef.current?.scrollIntoView({
          behavior: wasOpenRef.current ? "smooth" : "auto",
          block: "end",
        });
      });
      wasOpenRef.current = true;
      return () => window.cancelAnimationFrame(id);
    }
    if (!open) {
      wasOpenRef.current = false;
    }
  }, [open, timeline.length]);

  if (!open) return null;

  const meta = KNOCK_KIND_MAP[selectedKind];
  let lastDateLabel = "";

  return (
    <div
      className="fixed left-0 right-0 z-50 flex items-end sm:items-stretch sm:justify-end"
      style={{
        top: "var(--vv-offset-top, 0px)",
        height: "var(--vv-height, 100dvh)",
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="chat-history-title"
    >
      {/* Soft ink backdrop */}
      <button
        type="button"
        aria-label="Đóng sổ trò chuyện"
        onClick={onClose}
        className="absolute inset-0 cursor-pointer border-0 bg-[#261F1B]/35 backdrop-blur-[1px]"
      />

      {/* Responsive sketchbook sheet: bottom sheet on mobile, right side drawer on desktop */}
      <aside
        className="relative z-10 flex h-[86%] w-full flex-col rounded-t-[24px] border-t-[3px] border-x-[3px] border-[var(--ink)] bg-[var(--paper)] shadow-[0_-6px_0_rgba(90,67,55,0.22)] sm:h-full sm:w-[390px] sm:max-w-[92vw] sm:rounded-t-none sm:rounded-l-[24px] sm:border-r-0 sm:border-t-0 sm:border-l-[3px] sm:shadow-[-6px_0_0_rgba(90,67,55,0.22)]"
        style={{
          paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))",
        }}
      >
        {/* Mobile grab bar */}
        <div
          aria-hidden="true"
          className="mx-auto mt-2 h-1.5 w-12 rounded-full bg-[var(--ink)]/25 sm:hidden"
        />

        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b-2 border-dashed border-[var(--ink)]/20 px-4 py-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="chat-history-title"
              className="font-sketch text-[1.18rem] font-extrabold leading-tight text-[var(--ink)] truncate"
            >
              Sổ trò chuyện
            </h2>
            <p className="text-[0.74rem] text-[var(--ink-soft)] truncate">
              Cùng {friendName} · {messages.length} tin · {knocks.length} lần gõ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng sổ trò chuyện"
            className="sketch-icon-btn w-9 h-9 shrink-0"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable timeline */}
        <div className="flex-1 overflow-y-auto scroll-panel-y px-3.5 py-3 flex flex-col gap-2">
          {tableMissing && (
            <div className="rounded-[14px] border-2 border-[var(--ink)] bg-[var(--butter-pastel)]/65 px-3 py-2 text-[0.76rem] leading-relaxed text-[var(--ink)]">
              Chưa tạo bảng <code>messages</code> trên Supabase — bạn chạy lại{" "}
              <code>supabase/schema.sql</code> trong SQL Editor để lưu lịch sử tin nhắn nhé!
            </div>
          )}

          {hasMore && (
            <button
              type="button"
              disabled={loadingHistory}
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playButtonClick(false);
                onLoadMore();
              }}
              className="font-sketch mx-auto mb-1 rounded-full border-2 border-[var(--ink)] bg-[var(--paper-warm)] px-3.5 py-1 text-[0.75rem] font-bold text-[var(--ink)] cursor-pointer shadow-[2px_2px_0_var(--ink)] disabled:opacity-60"
            >
              {loadingHistory ? "Đang lật trang…" : "Tải thêm tin cũ"}
            </button>
          )}

          {timeline.length === 0 ? (
            <p className="my-auto text-center text-[0.84rem] text-[var(--ink-soft)] px-4">
              Trang sổ còn mới tinh — nhắn một câu hoặc bấm Cốc cốc để mở đầu nhé!
            </p>
          ) : (
            timeline.map((item) => {
              const dateLabel = formatChatDateDivider(item.createdAt);
              const showDate = dateLabel && dateLabel !== lastDateLabel;
              lastDateLabel = dateLabel;

              if (item.type === "knock") {
                const k = item.data;
                const kMeta = KNOCK_KIND_MAP[k.kind];
                const isMine = mySlot !== null && k.senderSlot === mySlot;
                const who = isMine ? "Bạn" : k.senderName;
                const combo = k.rhythmMs.length > 1 ? ` ×${k.rhythmMs.length}` : "";
                const strong = k.intensity >= 0.72 ? " (siêu to)" : "";

                return (
                  <div key={`k-${k.id}`} className="flex flex-col gap-1.5">
                    {showDate && (
                      <span className="font-sketch mx-auto my-1 rounded-full border border-[var(--ink)]/30 bg-[var(--paper-warm)] px-2.5 py-0.5 text-[0.68rem] font-semibold text-[var(--ink-soft)]">
                        {dateLabel}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.unlock();
                        soundEngine.playButtonClick(true);
                        onReplayKnock(k);
                      }}
                      className="mx-auto inline-flex max-w-full items-center gap-2 rounded-full border-[1.8px] border-[var(--ink)]/70 bg-[var(--paper-warm)] px-3 py-1 text-[0.74rem] text-[var(--ink)] cursor-pointer hover:bg-[var(--paper-tint)]"
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full border border-[var(--ink)]"
                        style={{ backgroundColor: kMeta.accentHex }}
                      />
                      <span className="tabular-nums text-[0.68rem] text-[var(--ink-soft)] shrink-0">
                        {formatKnockTime(k.createdAt)}
                      </span>
                      <span className="truncate font-medium">
                        {who} {kMeta.verb}
                        <span className="font-semibold text-[var(--cocoa-point)]">
                          {combo}
                          {strong}
                        </span>
                      </span>
                      <PlayMiniIcon className="w-3.5 h-3.5 shrink-0 text-[var(--ink)]" />
                    </button>
                  </div>
                );
              }

              const m = item.data;
              const mMeta = KNOCK_KIND_MAP[m.kind];
              const isMine = mySlot !== null && m.senderSlot === mySlot;

              return (
                <div key={`m-${m.id}`} className="flex flex-col gap-1">
                  {showDate && (
                    <span className="font-sketch mx-auto my-1 rounded-full border border-[var(--ink)]/30 bg-[var(--paper-warm)] px-2.5 py-0.5 text-[0.68rem] font-semibold text-[var(--ink-soft)]">
                      {dateLabel}
                    </span>
                  )}
                  <div className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                    <div
                      className={`max-w-[82%] rounded-[16px] border-2 border-[var(--ink)] px-3 py-2 text-[0.86rem] leading-snug break-words ${
                        isMine
                          ? "rounded-br-[5px] bg-[var(--butter-pastel)]/85 text-[var(--ink)] shadow-[2px_2px_0_var(--ink)]"
                          : "rounded-bl-[5px] bg-[var(--paper-warm)] text-[var(--ink)] shadow-[2px_2px_0_var(--ink)]"
                      }`}
                    >
                      {!isMine && (
                        <div className="mb-0.5 flex items-center gap-1.5 text-[0.7rem] font-bold text-[var(--cocoa-point)]">
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full border border-[var(--ink)]"
                            style={{ backgroundColor: mMeta.accentHex }}
                          />
                          <span>{m.senderName}</span>
                        </div>
                      )}
                      <p className="m-0 whitespace-pre-wrap">{m.content}</p>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 px-1 text-[0.67rem] text-[var(--ink-soft)]">
                      <span className="tabular-nums">{formatKnockTime(m.createdAt)}</span>
                      {isMine && (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.unlock();
                            soundEngine.playButtonClick(false);
                            onDeleteMessage(m.id);
                          }}
                          className="inline-flex items-center gap-0.5 cursor-pointer border-0 bg-transparent p-0 text-[0.67rem] font-medium text-[var(--ink-soft)] hover:text-[#B84122]"
                          aria-label="Thu hồi tin nhắn này"
                        >
                          <TrashMiniIcon className="w-3 h-3" />
                          <span>Thu hồi</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Inline composer inside drawer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim() && !sendingMessage) onSendMessage();
          }}
          className="flex items-center gap-2 border-t-2 border-dashed border-[var(--ink)]/20 px-3 pt-2.5 shrink-0"
        >
          <input
            type="text"
            maxLength={280}
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (draft.trim() && !sendingMessage) onSendMessage();
              }
            }}
            placeholder={`Nhắn tiếp cho ${friendName}…`}
            className="min-w-0 flex-1 rounded-[14px] border-[2.2px] border-[var(--ink)] bg-[#FFFCF5] px-3 py-2 text-[16px] sm:text-[0.88rem] font-medium text-[var(--ink)] placeholder:text-[var(--ink-soft)]/70"
          />
          <button
            type="submit"
            disabled={!draft.trim() || sendingMessage}
            className="font-sketch sketch-card-btn shrink-0 rounded-[14px] px-3.5 py-2 text-[0.86rem] font-extrabold text-[var(--ink)] disabled:opacity-45"
            style={{
              backgroundColor: draft.trim() ? "#A7CD8E" : meta.accentHex,
              boxShadow: "2px 3px 0 var(--ink)",
            }}
          >
            {sendingMessage ? "…" : "Gửi"}
          </button>
        </form>
      </aside>
    </div>
  );
}
