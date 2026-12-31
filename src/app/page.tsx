"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { SketchFilters } from "@/components/SketchFilters";
import {
  CanvasBongoCat,
  type CatActionSignal,
  type CatSpeechBubble,
} from "@/components/CanvasBongoCat";
import {
  formatRoomCodeDisplay,
  isValidRoomCode,
  type RoomMember,
  type SavedNotebook,
} from "@/lib/types";
import {
  formatShelfDate,
  readNotebookShelf,
  removeNotebookFromShelf,
  upsertNotebookShelf,
} from "@/lib/notebookShelf";
import { soundEngine } from "@/lib/soundEngine";
import { useVisualViewport } from "@/lib/useVisualViewport";

function extractRoomCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const match = trimmed.match(/\/r\/([a-z0-9-]+)/i);
  if (match && match[1]) return match[1].trim();
  return trimmed.replace(/^#/, "").replace(/\s+/g, "").replace(/^\/+|\/+$/g, "");
}

export default function HomePage() {
  useVisualViewport();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [confirmNewOpen, setConfirmNewOpen] = useState(false);
  const [shelf, setShelf] = useState<SavedNotebook[]>([]);
  const [codeInput, setCodeInput] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [catSignal, setCatSignal] = useState<CatActionSignal | null>(null);
  const [bubble, setBubble] = useState<CatSpeechBubble | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setShelf(readNotebookShelf());
  }, []);

  const handleCreateRoom = async () => {
    soundEngine.unlock();
    soundEngine.playSuccessChime();
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/rooms", { method: "POST" });
      if (!res.ok) throw new Error("Create room failed");
      const data = (await res.json()) as { code: string };
      setShelf(upsertNotebookShelf({ code: data.code }));
      router.push(`/r/${data.code}`);
    } catch {
      setError("Chưa tạo được sổ mới, bạn thử bấm lại nhé!");
      setCreating(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = extractRoomCode(codeInput);
    if (!isValidRoomCode(cleanCode)) {
      setJoinError("Nhập đủ 6 chữ số (VD: 482916) hoặc dán link phòng nhé!");
      return;
    }
    setJoining(true);
    setJoinError(null);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(cleanCode)}`, {
        cache: "no-store",
      });
      if (res.status === 404) {
        setJoinError(
          `Không tìm thấy cuốn sổ #${formatRoomCodeDisplay(cleanCode)} — kiểm tra lại 6 số nhé!`,
        );
        return;
      }
      if (!res.ok) {
        setJoinError("Chưa kiểm tra được mã phòng, thử lại chút xíu nhé!");
        return;
      }
      const data = (await res.json()) as { members?: RoomMember[] };
      const firstMemberName = data.members?.[0]?.nickname;
      setShelf(
        upsertNotebookShelf({
          code: cleanCode,
          friendName: firstMemberName,
        }),
      );
      soundEngine.unlock();
      soundEngine.playPaperFlip(true);
      router.push(`/r/${cleanCode}`);
    } catch {
      setJoinError("Mất kết nối — kiểm tra mạng rồi thử lại nhé!");
    } finally {
      setJoining(false);
    }
  };

  const handleRemoveFromShelf = (code: string) => {
    soundEngine.unlock();
    soundEngine.playButtonClick(false);
    setShelf(removeNotebookFromShelf(code));
  };

  const latestNotebook = shelf[0] ?? null;

  return (
    <>
      <SketchFilters />
      <main className="notebook-shell items-center justify-center text-center gap-2.5">
        <div className="flex flex-col items-center shrink-0">
          <div className="inline-block rounded-full border-2 border-[var(--ink)] bg-[var(--butter-pastel)] px-3 py-0.5 text-[0.75rem] font-semibold text-[var(--ink)] -rotate-2 mb-2">
            góc nhỏ của toi
          </div>

          <h1
            className="font-sketch text-[2.85rem] sm:text-[3.1rem] font-extrabold leading-none tracking-tight text-[var(--ink)]"
            style={{ transform: "rotate(-1.2deg)" }}
          >
            Bộp!
          </h1>
          <p className="mt-1.5 max-w-[300px] text-[0.92rem] leading-relaxed text-[var(--ink-soft)]">
            Một cái nút và bé mèl.
          </p>
        </div>

        <CanvasBongoCat
          compact
          signal={catSignal}
          chargeProgress={0}
          isCharging={false}
          bubble={bubble}
          keyboardEnabled={false}
          onPet={() => {
            setCatSignal({ token: Date.now(), kind: "shy" });
            setBubble({ text: "meo~", accentHex: "#E38666", id: Date.now() });
            window.setTimeout(() => setBubble(null), 3000);
          }}
          onFunnyPoke={(zone) => {
            setCatSignal({
              token: Date.now(),
              kind: zone === "tail" ? "angry" : "surprised",
            });
            setBubble({
              text: zone === "tail" ? "hứ!" : "nhột!!",
              accentHex: "#5A4337",
              id: Date.now(),
            });
            window.setTimeout(() => setBubble(null), 3000);
          }}
        />

        <div className="flex flex-col items-center gap-2 w-full max-w-[312px] shrink-0">
          {latestNotebook ? (
            <Link
              href={`/r/${latestNotebook.code}`}
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playPaperFlip(true);
              }}
              className="font-sketch sketch-card-btn w-full rounded-[20px_17px_22px_18px] bg-[var(--oil-tangerine)] px-5 py-3 text-[1.06rem] font-extrabold text-[var(--ink)] no-underline leading-tight"
              style={{ transform: "rotate(-0.5deg)" }}
            >
              <span className="block">
                Vào lại sổ (#{formatRoomCodeDisplay(latestNotebook.code)})
              </span>
              {latestNotebook.friendName && (
                <span className="mt-0.5 block font-sans text-[0.74rem] font-semibold text-[var(--ink)]/80">
                  Cùng {latestNotebook.friendName}
                </span>
              )}
            </Link>
          ) : (
            <button
              type="button"
              disabled={creating}
              onClick={handleCreateRoom}
              className="font-sketch sketch-card-btn w-full rounded-[20px_17px_22px_18px] bg-[var(--oil-tangerine)] px-6 py-3.5 text-[1.12rem] font-extrabold text-[var(--ink)] disabled:opacity-65"
              style={{ transform: "rotate(-0.6deg)" }}
            >
              {creating ? "Đang gấp sổ…" : "Mở 1 cuốn sổ mới"}
            </button>
          )}

          {/* Always-visible 6-digit join box (also accepts pasted URL / legacy meo-... codes) */}
          <form
            onSubmit={handleJoinRoom}
            className="flex w-full flex-col gap-1 rounded-[15px] border-2 border-[var(--ink)] bg-[var(--paper-warm)] p-2"
            style={{ boxShadow: "2px 3px 0 var(--ink)" }}
          >
            <div className="flex gap-1.5">
              <input
                id="join-room-input"
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="Nhập mã 6 số (VD: 482916)"
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value);
                  if (joinError) setJoinError(null);
                }}
                aria-label="Nhập mã 6 số hoặc dán link phòng"
                className="min-w-0 flex-1 rounded-[10px] border-2 border-[var(--ink)] bg-[#FFFCF5] px-2.5 py-1.5 text-[16px] sm:text-[0.88rem] font-semibold text-[var(--ink)] placeholder:text-[var(--ink-soft)]/70"
              />
              <button
                type="submit"
                disabled={joining}
                className="font-sketch sketch-card-btn shrink-0 rounded-[10px] bg-[var(--meadow-marker)] px-3.5 py-1.5 text-[0.86rem] font-bold text-[var(--ink)] disabled:opacity-60"
                style={{ boxShadow: "2px 2px 0 var(--ink)" }}
              >
                {joining ? "…" : "Vào"}
              </button>
            </div>
            {joinError && (
              <p className="text-left text-[0.74rem] font-medium text-[#B84122] px-0.5">
                {joinError}
              </p>
            )}
          </form>

          {/* Local Notebook Shelf */}
          {shelf.length > 0 && (
            <div
              className="w-full rounded-[15px] border-2 border-[var(--ink)] bg-[var(--paper-warm)] p-2 text-left"
              style={{ boxShadow: "2px 3px 0 var(--ink)" }}
            >
              <div className="mb-1 flex items-center justify-between px-1">
                <span className="font-sketch text-[0.78rem] font-bold text-[var(--ink)]">
                  Kệ sổ của bạn ({shelf.length})
                </span>
                <span className="text-[0.68rem] text-[var(--ink-soft)]">
                  Lưu trên máy này
                </span>
              </div>
              <div className="max-h-[108px] overflow-y-auto scroll-panel-y flex flex-col gap-1 pr-0.5">
                {shelf.map((item) => (
                  <div
                    key={item.code}
                    className="flex items-center gap-1.5 rounded-[10px] border-[1.8px] border-[var(--ink)]/70 bg-[#FFFCF5] px-2 py-1"
                  >
                    <Link
                      href={`/r/${item.code}`}
                      onClick={() => {
                        soundEngine.unlock();
                        soundEngine.playPaperFlip(true);
                      }}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 text-[var(--ink)] no-underline"
                    >
                      <span className="min-w-0 truncate">
                        <span className="font-sketch text-[0.8rem] font-extrabold tabular-nums">
                          #{formatRoomCodeDisplay(item.code)}
                        </span>
                        <span className="ml-1.5 text-[0.72rem] text-[var(--ink-soft)]">
                          {item.friendName || "Sổ của bạn"}
                        </span>
                      </span>
                      <span className="shrink-0 text-[0.66rem] text-[var(--ink-soft)] tabular-nums">
                        {formatShelfDate(item.lastVisitedAt)}
                      </span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleRemoveFromShelf(item.code)}
                      aria-label={`Ẩn sổ #${formatRoomCodeDisplay(item.code)} khỏi kệ trên máy`}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-0 bg-transparent font-sketch text-sm font-bold leading-none text-[var(--ink-soft)] cursor-pointer hover:text-[#B84122]"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && (
            <p className="text-[0.8rem] font-medium text-[#B84122]">{error}</p>
          )}

          {/* Secondary create-new trigger with gentle confirmation */}
          {shelf.length > 0 && (
            !confirmNewOpen ? (
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.playToggle(true);
                  setConfirmNewOpen(true);
                }}
                className="font-sketch cursor-pointer border-0 bg-transparent p-1 text-[0.84rem] font-bold text-[var(--cocoa-point)] underline decoration-2 underline-offset-4 hover:text-[var(--oil-tangerine-deep)]"
              >
                Mở 1 cuốn sổ mới
              </button>
            ) : (
              <div
                className="flex w-full flex-col gap-1.5 rounded-[14px] border-2 border-[var(--ink)] bg-[var(--butter-pastel)]/75 p-2 text-left"
                style={{ boxShadow: "2px 2px 0 var(--ink)" }}
              >
                <p className="text-[0.75rem] leading-snug text-[var(--ink)]">
                  Sổ cũ vẫn nằm trong <strong>Kệ sổ</strong> để quay lại sau. Mở sổ mới chứ?
                </p>
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.unlock();
                      soundEngine.playButtonClick(false);
                      setConfirmNewOpen(false);
                    }}
                    className="font-sketch rounded-[9px] border-[1.8px] border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1 text-[0.76rem] font-bold text-[var(--ink)] cursor-pointer"
                  >
                    Thôi
                  </button>
                  <button
                    type="button"
                    disabled={creating}
                    onClick={handleCreateRoom}
                    className="font-sketch rounded-[9px] border-[1.8px] border-[var(--ink)] bg-[var(--oil-tangerine)] px-3 py-1 text-[0.76rem] font-extrabold text-[var(--ink)] cursor-pointer disabled:opacity-60"
                  >
                    {creating ? "Đang tạo…" : "Tạo mới"}
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      </main>
    </>
  );
}
