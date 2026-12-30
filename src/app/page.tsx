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
import { isValidRoomCode } from "@/lib/types";
import { soundEngine } from "@/lib/soundEngine";

const LAST_ROOM_STORAGE_KEY = "bop-last-room";

function extractRoomCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const match = trimmed.match(/\/r\/([a-z0-9-]+)/i);
  if (match && match[1]) return match[1].trim();
  return trimmed.replace(/^\/+|\/+$/g, "");
}

export default function HomePage() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [lastRoom, setLastRoom] = useState<string | null>(null);
  const [showJoinForm, setShowJoinForm] = useState(false);
  const [codeInput, setCodeInput] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [catSignal, setCatSignal] = useState<CatActionSignal | null>(null);
  const [bubble, setBubble] = useState<CatSpeechBubble | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LAST_ROOM_STORAGE_KEY);
      if (saved && isValidRoomCode(saved)) {
        setLastRoom(saved);
      }
    } catch {
      // ignore storage errors
    }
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
      try {
        window.localStorage.setItem(LAST_ROOM_STORAGE_KEY, data.code);
      } catch {
        // ignore storage errors
      }
      router.push(`/r/${data.code}`);
    } catch {
      setError("Chưa tạo được sổ mới, bạn thử bấm lại nhé!");
      setCreating(false);
    }
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = extractRoomCode(codeInput);
    if (!isValidRoomCode(cleanCode)) {
      setJoinError("Mã phòng chưa đúng — bạn dán link /r/meo-... hoặc mã từ 6 ký tự nhé!");
      return;
    }
    setJoinError(null);
    soundEngine.unlock();
    soundEngine.playPaperFlip(true);
    try {
      window.localStorage.setItem(LAST_ROOM_STORAGE_KEY, cleanCode);
    } catch {
      // ignore storage errors
    }
    router.push(`/r/${cleanCode}`);
  };

  return (
    <>
      <SketchFilters />
      <main className="notebook-shell items-center justify-center text-center gap-3">
        <div className="flex flex-col items-center">
          <div className="inline-block rounded-full border-2 border-[var(--ink)] bg-[var(--butter-pastel)] px-3 py-0.5 text-[0.75rem] font-semibold text-[var(--ink)] -rotate-2 mb-3">
            góc nhỏ bạn thân · không quảng cáo
          </div>

          <h1
            className="font-sketch text-[3.1rem] font-extrabold leading-none tracking-tight text-[var(--ink)]"
            style={{ transform: "rotate(-1.2deg)" }}
          >
            Bộp!
          </h1>
          <p className="mt-2 max-w-[300px] text-[0.94rem] leading-relaxed text-[var(--ink-soft)]">
            Một cái nút vẽ tay và bé mèo phấn sáp 360° để hai đứa cốc cốc nhau thật vui — khỏi cần tải thêm app.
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

        <div className="flex flex-col items-center gap-2.5 w-full max-w-[300px]">
          <button
            type="button"
            disabled={creating}
            onClick={handleCreateRoom}
            className="font-sketch sketch-card-btn w-full rounded-[20px_17px_22px_18px] bg-[var(--oil-tangerine)] px-6 py-3.5 text-[1.12rem] font-extrabold text-[var(--ink)] disabled:opacity-65"
            style={{ transform: "rotate(-0.6deg)" }}
          >
            {creating ? "Đang gấp sổ…" : "Mở cuốn sổ riêng cho 2 đứa"}
          </button>

          {lastRoom && (
            <Link
              href={`/r/${lastRoom}`}
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playPaperFlip(true);
              }}
              className="font-sketch sketch-card-btn w-full rounded-[16px_14px_17px_15px] bg-[var(--butter-pastel)] px-4 py-2.5 text-[0.94rem] font-bold text-[var(--ink)] no-underline"
              style={{ boxShadow: "3px 3px 0 var(--ink)" }}
            >
              Quay lại sổ gần đây
            </Link>
          )}

          {error && (
            <p className="text-[0.8rem] font-medium text-[#B84122]">{error}</p>
          )}

          {!showJoinForm ? (
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playToggle(true);
                setShowJoinForm(true);
              }}
              className="font-sketch mt-0.5 cursor-pointer border-0 bg-transparent p-1 text-[0.88rem] font-bold text-[var(--cocoa-point)] underline decoration-2 underline-offset-4 hover:text-[var(--oil-tangerine-deep)]"
            >
              Đã có mã phòng? Nhập mã vào ngay
            </button>
          ) : (
            <form
              onSubmit={handleJoinRoom}
              className="mt-1 flex w-full flex-col gap-1.5 rounded-[16px] border-2 border-[var(--ink)] bg-[var(--paper-warm)] p-2.5"
              style={{ boxShadow: "3px 3px 0 var(--ink)" }}
            >
              <label
                htmlFor="join-room-input"
                className="font-sketch text-left text-[0.78rem] font-bold text-[var(--ink)]"
              >
                Dán link hoặc mã phòng:
              </label>
              <div className="flex gap-1.5">
                <input
                  id="join-room-input"
                  type="text"
                  autoFocus
                  placeholder="meo-abc123..."
                  value={codeInput}
                  onChange={(e) => {
                    setCodeInput(e.target.value);
                    if (joinError) setJoinError(null);
                  }}
                  className="min-w-0 flex-1 rounded-[10px] border-2 border-[var(--ink)] bg-[#FFFCF5] px-2.5 py-1.5 text-[0.84rem] font-medium text-[var(--ink)] placeholder:text-[var(--ink-soft)]/70"
                />
                <button
                  type="submit"
                  className="font-sketch sketch-card-btn shrink-0 rounded-[10px] bg-[var(--meadow-marker)] px-3 py-1.5 text-[0.84rem] font-bold text-[var(--ink)]"
                  style={{ boxShadow: "2px 2px 0 var(--ink)" }}
                >
                  Vào
                </button>
              </div>
              {joinError && (
                <p className="text-left text-[0.74rem] font-medium text-[#B84122]">
                  {joinError}
                </p>
              )}
            </form>
          )}
        </div>
      </main>
    </>
  );
}
