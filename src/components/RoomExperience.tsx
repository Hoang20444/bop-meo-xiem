"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  buildCatInteractCopy,
  computeMessageBubbleDurationMs,
  detectMessageMood,
  DRAW_PALETTE,
  formatRoomCodeDisplay,
  KNOCK_KIND_MAP,
  type CatDragEvent,
  type CatInteractAction,
  type CatInteractEvent,
  type ChatMessage,
  type DrawBroadcastEvent,
  type KnockEvent,
  type KnockKind,
  type MemberSlot,
  type RoomMember,
  type RoomStatePayload,
} from "@/lib/types";
import { upsertNotebookShelf } from "@/lib/notebookShelf";
import { soundEngine } from "@/lib/soundEngine";
import { bgmEngine, type BgmTrackId } from "@/lib/bgmEngine";
import { getSupabaseBrowser } from "@/lib/supabaseClient";
import { useVisualViewport } from "@/lib/useVisualViewport";
import { SketchFilters } from "./SketchFilters";
import {
  CanvasBongoCat,
  type CatActionSignal,
  type CatBehaviorEvent,
  type CatDragSyncPayload,
  type CatSpeechBubble,
} from "./CanvasBongoCat";
import { DrawingCanvas, type DrawingCanvasHandle } from "./DrawingCanvas";
import { BoopButton } from "./BoopButton";
import { KindSelector } from "./KindSelector";
import { ChatHistoryDrawer } from "./ChatHistoryDrawer";
import { OnboardingModal } from "./OnboardingModal";
import { SettingsDialog } from "./SettingsDialog";
import {
  ChatHistoryIcon,
  EraserIcon,
  GearIcon,
  PencilIcon,
  SoundIcon,
  TinyCatEars,
  TrashMiniIcon,
  UndoIcon,
} from "./HandIcons";

interface RoomExperienceProps {
  roomCode: string;
}

const ONBOARDING_TIPS_COMMON = [
  "vuốt đầu tui thử đi, kêu rừ rừ á~",
  "cầm tui kéo đi chơi quanh màn hình cũng được nè",
  "chọc bụng tui đi, xoay 360° cho coi!",
];
const ONBOARDING_TIP_LAPTOP = "gõ phím laptop bừa đi, tui đập tay Bongo Cat cho!";

const WHISPER_BY_EVENT: Record<CatBehaviorEvent | "idle" | "online", string[]> = {
  idle: [
    "não trống rỗng.exe",
    "hôm nay ăn gì ta...",
    "đang thở, đừng làm phiền",
    "uống nước chưa đó?",
    "mèo không biết gì hết á",
    "sao tường này êm thế",
  ],
  arrived: [
    "chỗ này mát hơn nè",
    "đi tuần quanh nhà~",
    "đứng đây hóng gió xíu",
    "mỏi chân quá trời",
  ],
  back: [
    "đang suy ngẫm cuộc đời...",
    "không quay lại đâu lêu lêu",
    "tập trung nhìn vách nè",
  ],
  peek: [
    "ú òa! thấy hết rồi nha",
    "đang làm gì đóa?",
    "lén nhìn cái rồi đi",
  ],
  heart: [
    "bắt được cục gì hồng hồng",
    "ôm ké miếng nha",
  ],
  garden: [
    "chăm hoa như chăm bạn",
    "tưới xíu cho tươi nè",
  ],
  sleep: [
    "pin còn 3%...",
    "ngủ 5 phút thôi hứa luôn",
  ],
  pickup: [
    "á á bay lên rồi!!",
    "ê bỏ tui xuống~",
    "cao quá trời ơi!",
  ],
  drop: [
    "bịch! êm ghê~",
    "hạ cánh an toàn!",
    "phù~ tưởng rớt luôn",
  ],
  drop_dizzy: [
    "chóng mặt xíu thui~",
    "quay mòng mòng luôn á @.@",
    "từ từ thui bạn ơi!!",
  ],
  online: [
    "bạn kia đang mở kìa, cốc đi!",
    "im ắng quá, gõ thử cái coi",
  ],
};

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    output[i] = rawData.charCodeAt(i);
  }
  return output.buffer;
}

export function RoomExperience({ roomCode }: RoomExperienceProps) {
  const router = useRouter();
  const { keyboardOpen } = useVisualViewport();
  const identityKey = `bop-identity-${roomCode}`;
  const sessionIdentityKey = `bop-session-identity-${roomCode}`;
  const localLogKey = `bop-local-log-${roomCode}`;

  const [loading, setLoading] = useState(true);
  const [roomNotFound, setRoomNotFound] = useState(false);
  const [creatingReplacement, setCreatingReplacement] = useState(false);
  const [mode, setMode] = useState<"supabase" | "local">("supabase");
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [recentKnocks, setRecentKnocks] = useState<KnockEvent[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [historyKnocks, setHistoryKnocks] = useState<KnockEvent[]>([]);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [draft, setDraft] = useState("");
  const [sendingMessage, setSendingMessage] = useState(false);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);

  const [mySlot, setMySlot] = useState<MemberSlot | null>(null);
  const [myName, setMyName] = useState("");
  const [invitedSlot, setInvitedSlot] = useState<MemberSlot | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [friendOnline, setFriendOnline] = useState(false);
  const [sameSlotConflict, setSameSlotConflict] = useState(false);

  const [selectedKind, setSelectedKind] = useState<KnockKind>("knock");
  const [muted, setMuted] = useState(false);
  const [keySfxEnabled, setKeySfxEnabled] = useState(true);
  const [bgmEnabled, setBgmEnabled] = useState(true);
  const [bgmTrack, setBgmTrack] = useState<BgmTrackId>("sunny");
  const [bgmVolume, setBgmVolume] = useState(0.38);

  // Live shared drawing mode state
  const [drawMode, setDrawMode] = useState(false);
  const [drawColor, setDrawColor] = useState<string>(DRAW_PALETTE[0].hex);
  const [drawSize, setDrawSize] = useState<number>(6.5);
  const [drawEraser, setDrawEraser] = useState(false);
  const [strokeCounts, setStrokeCounts] = useState({ total: 0, mine: 0 });
  const [partnerDrawing, setPartnerDrawing] = useState(false);
  const drawControllerRef = useRef<DrawingCanvasHandle | null>(null);
  const lastPartnerDrawToastRef = useRef(0);

  // Hybrid Canvas Bongo-Cat state
  const [catSignal, setCatSignal] = useState<CatActionSignal | null>(null);
  const [chargeProgress, setChargeProgress] = useState(0);
  const [isCharging, setIsCharging] = useState(false);
  const [bubble, setBubble] = useState<CatSpeechBubble | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);
  const bubblePriorityRef = useRef<"none" | "action" | "whisper" | "message">("none");
  const tipQueueRef = useRef<string[]>([]);
  const tipsSeededRef = useRef(false);
  const recentWhispersRef = useRef<string[]>([]);
  const lastWhisperAtRef = useRef(0);
  const pawToggleRef = useRef<"left" | "right">("left");
  const typingPawRef = useRef<"left" | "right">("left");
  const perchRef = useRef<HTMLDivElement | null>(null);
  const messageQueueRef = useRef<ChatMessage[]>([]);
  const showingMsgBubbleRef = useRef(false);
  const showHistoryRef = useRef(false);
  const partnerTypingTimerRef = useRef<number | null>(null);
  const lastTypingSentRef = useRef(0);
  showHistoryRef.current = showHistory;

  // Push states
  const [pushSupported, setPushSupported] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushStatusText, setPushStatusText] = useState<string | null>(null);
  const [isIosSafariNeedsInstall, setIsIosSafariNeedsInstall] = useState(false);
  const [showIosBanner, setShowIosBanner] = useState(false);
  const [dismissedPushBanner, setDismissedPushBanner] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const seenKnockIdsRef = useRef<Set<string>>(new Set());
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const seenInteractIdsRef = useRef<Set<string>>(new Set());
  const remoteDragHandlerRef = useRef<((ev: CatDragEvent) => void) | null>(null);
  const lastInteractBroadcastAtRef = useRef<Record<string, number>>({});
  const lastInteractPushAtRef = useRef(0);
  const channelRef = useRef<ReturnType<NonNullable<ReturnType<typeof getSupabaseBrowser>>["channel"]> | null>(null);
  const localBroadcastRef = useRef<BroadcastChannel | null>(null);

  const friendMember = members.find((m) => mySlot !== null && m.slot !== mySlot) || null;
  const friendName = friendMember?.nickname || (mySlot === 1 ? "Bạn 2" : "Bạn ấy");

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 2400);
  }, []);

  const showBubble = useCallback(
    (
      text: string,
      accentHex?: string,
      subtext?: string,
      priority: "action" | "whisper" | "message" = "action",
      durationMs?: number,
      queueCount?: number,
    ) => {
      if (bubblePriorityRef.current === "message" && priority !== "message") {
        return;
      }
      if (priority === "whisper" && bubblePriorityRef.current === "action") {
        return;
      }
      if (bubbleTimerRef.current !== null) {
        window.clearTimeout(bubbleTimerRef.current);
      }
      bubblePriorityRef.current = priority;
      setBubble({
        text,
        accentHex,
        subtext,
        queueCount,
        id: Date.now() + Math.random(),
      });
      const ttl = durationMs ?? (priority === "whisper" ? 5400 : 3000);
      bubbleTimerRef.current = window.setTimeout(() => {
        setBubble(null);
        bubblePriorityRef.current = "none";
        bubbleTimerRef.current = null;
      }, ttl);
    },
    [],
  );

  const displayNextMessageBubble = useCallback(() => {
    const next = messageQueueRef.current.shift();
    if (!next) {
      showingMsgBubbleRef.current = false;
      bubblePriorityRef.current = "none";
      setBubble(null);
      return;
    }
    showingMsgBubbleRef.current = true;
    const meta = KNOCK_KIND_MAP[next.kind];
    const ttl = computeMessageBubbleDurationMs(next.content);
    const mood = detectMessageMood(next.content);

    soundEngine.playKind(next.kind, 0.48);
    setCatSignal({
      token: Date.now() + Math.random(),
      kind: mood,
      intensity: 0.55,
    });

    if (bubbleTimerRef.current !== null) {
      window.clearTimeout(bubbleTimerRef.current);
    }
    bubblePriorityRef.current = "message";
    setBubble({
      text: next.content,
      accentHex: meta.accentHex === "#F8DE88" ? "#6D5244" : "#5A4337",
      subtext: `· ${next.senderName}`,
      queueCount: messageQueueRef.current.length,
      id: Date.now() + Math.random(),
    });
    bubbleTimerRef.current = window.setTimeout(() => {
      displayNextMessageBubble();
    }, ttl);
  }, []);

  const enqueueMessageBubble = useCallback(
    (msg: ChatMessage) => {
      messageQueueRef.current.push(msg);
      if (!showingMsgBubbleRef.current) {
        displayNextMessageBubble();
      } else {
        setBubble((cur) =>
          cur ? { ...cur, queueCount: messageQueueRef.current.length } : cur,
        );
      }
    },
    [displayNextMessageBubble],
  );

  const handleBubbleClick = useCallback(() => {
    if (showingMsgBubbleRef.current && messageQueueRef.current.length > 0) {
      if (bubbleTimerRef.current !== null) {
        window.clearTimeout(bubbleTimerRef.current);
        bubbleTimerRef.current = null;
      }
      displayNextMessageBubble();
      return;
    }
    soundEngine.unlock();
    soundEngine.playPaperFlip(true);
    setUnreadCount(0);
    setShowHistory(true);
  }, [displayNextMessageBubble]);

  // Pick a fresh natural tip (first few whispers) or context-aware "vô tri" line
  const sayWhisper = useCallback(
    (ev: CatBehaviorEvent | "idle") => {
      if (showOnboarding || showSettings || showHistory || showingMsgBubbleRef.current) return;
      const now = Date.now();
      if (now - lastWhisperAtRef.current < 16000) return;

      let line: string | undefined;
      if (tipQueueRef.current.length > 0 && (ev === "idle" || ev === "arrived")) {
        line = tipQueueRef.current.shift();
      } else {
        const pool =
          ev === "idle" && friendOnline && Math.random() < 0.35
            ? WHISPER_BY_EVENT.online
            : WHISPER_BY_EVENT[ev];
        const fresh = pool.filter((s) => !recentWhispersRef.current.includes(s));
        const pickFrom = fresh.length > 0 ? fresh : pool;
        line = pickFrom[Math.floor(Math.random() * pickFrom.length)];
        if (line) {
          recentWhispersRef.current = [line, ...recentWhispersRef.current].slice(0, 5);
        }
      }

      if (!line) return;
      lastWhisperAtRef.current = now;
      showBubble(line, "#6D5244", undefined, "whisper", line.length > 26 ? 6200 : 5200);
    },
    [friendOnline, showBubble, showHistory, showOnboarding, showSettings],
  );

  // Seed friendly onboarding tips inside the cat's speech bubble (once room opens)
  useEffect(() => {
    if (loading || showOnboarding || showSettings) return;
    if (!tipsSeededRef.current) {
      tipsSeededRef.current = true;
      const isDesktop = window.matchMedia("(pointer: fine)").matches;
      tipQueueRef.current = isDesktop
        ? [...ONBOARDING_TIPS_COMMON, ONBOARDING_TIP_LAPTOP]
        : [...ONBOARDING_TIPS_COMMON];
      const firstTimer = window.setTimeout(() => {
        sayWhisper("idle");
      }, 3000);
      return () => window.clearTimeout(firstTimer);
    }
  }, [loading, sayWhisper, showOnboarding, showSettings]);

  // Occasional calm "vô tri" whisper while idling (every ~22-30s)
  useEffect(() => {
    if (loading || showOnboarding || showSettings) return;
    const id = window.setInterval(() => {
      if (Math.random() < 0.72) sayWhisper("idle");
    }, 22000);
    return () => window.clearInterval(id);
  }, [loading, sayWhisper, showOnboarding, showSettings]);

  // Incoming knock animation & audio
  const triggerIncomingKnock = useCallback(
    (knock: KnockEvent, isReplay = false) => {
      if (!isReplay) {
        if (seenKnockIdsRef.current.has(knock.id)) return;
        seenKnockIdsRef.current.add(knock.id);
        setRecentKnocks((prev) => {
          const next = [knock, ...prev.filter((k) => k.id !== knock.id)].slice(0, 3);
          try {
            window.localStorage.setItem(localLogKey, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
        setHistoryKnocks((prev) => [knock, ...prev.filter((k) => k.id !== knock.id)]);
      }

      const meta = KNOCK_KIND_MAP[knock.kind];
      const isBig = knock.intensity >= 0.72;
      const label = isBig ? meta.bigOnomatopoeia : meta.onomatopoeia;

      soundEngine.playRhythm(knock.kind, knock.intensity, knock.rhythmMs, () => {
        setCatSignal({
          token: Date.now() + Math.random(),
          kind: isBig ? "surprised" : knock.kind === "pat" ? "heart" : "incoming",
          intensity: knock.intensity,
        });
        showBubble(
          label,
          meta.accentHex,
          isReplay ? "nghe lại" : `từ ${knock.senderName}`,
        );
      });
    },
    [localLogKey, showBubble],
  );

  // Incoming direct chat message delivered onto the cat's speech bubble
  const handleIncomingChatMessage = useCallback(
    (msg: ChatMessage) => {
      if (!msg || !msg.id) return;
      if (seenMsgIdsRef.current.has(msg.id)) return;
      seenMsgIdsRef.current.add(msg.id);

      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [msg, ...prev];
      });

      if (msg.senderSlot !== mySlot) {
        setPartnerTyping(false);
        if (partnerTypingTimerRef.current !== null) {
          window.clearTimeout(partnerTypingTimerRef.current);
          partnerTypingTimerRef.current = null;
        }
        if (!showHistoryRef.current) {
          setUnreadCount((c) => c + 1);
        }
        enqueueMessageBubble(msg);
      }
    },
    [enqueueMessageBubble, mySlot],
  );

  const handleIncomingChatDelete = useCallback((messageId: string) => {
    if (!messageId) return;
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
    messageQueueRef.current = messageQueueRef.current.filter(
      (m) => m.id !== messageId,
    );
  }, []);

  // Incoming shared cat interaction (pet, poke, pickup, drop)
  const handleIncomingCatInteract = useCallback(
    (ev: CatInteractEvent) => {
      if (!ev || ev.senderSlot === mySlot) return;
      if (seenInteractIdsRef.current.has(ev.id)) return;
      seenInteractIdsRef.current.add(ev.id);

      const copy = buildCatInteractCopy(ev.senderName, ev.action);
      const token = Date.now() + Math.random();
      switch (ev.action) {
        case "pet":
          soundEngine.playPurr();
          setCatSignal({ token, kind: "shy" });
          break;
        case "poke_belly":
          soundEngine.playChirp();
          setCatSignal({ token, kind: "happy" });
          break;
        case "poke_tail":
          soundEngine.playGrumpy();
          setCatSignal({ token, kind: "angry" });
          break;
        case "pickup":
          soundEngine.playPickup();
          setCatSignal({ token, kind: "surprised" });
          break;
        case "drop":
          soundEngine.playDropLand(false);
          setCatSignal({ token, kind: "happy" });
          break;
        case "drop_dizzy":
          soundEngine.playDropLand(true);
          setCatSignal({ token, kind: "surprised" });
          break;
      }
      showBubble(copy.bubbleText, "#6D5244", `từ ${ev.senderName}`, "action", 3200);
    },
    [mySlot, showBubble],
  );

  // Live synchronized drag-and-drop (normalized 0..1 coordinates)
  const handleLocalCatDrag = useCallback(
    (payload: CatDragSyncPayload) => {
      if (!mySlot || !myName) return;
      const ev: CatDragEvent = {
        senderSlot: mySlot,
        senderName: myName,
        ...payload,
      };
      channelRef.current?.send({
        type: "broadcast",
        event: "cat_drag",
        payload: ev,
      });
      localBroadcastRef.current?.postMessage({ type: "cat_drag", event: ev });
    },
    [myName, mySlot],
  );

  const handleIncomingCatDrag = useCallback(
    (ev: CatDragEvent) => {
      if (!ev || ev.senderSlot === mySlot) return;
      remoteDragHandlerRef.current?.(ev);
      if (ev.phase === "start") {
        const copy = buildCatInteractCopy(ev.senderName, "pickup");
        showBubble(copy.bubbleText, "#6D5244", `từ ${ev.senderName}`, "action", 3200);
      }
    },
    [mySlot, showBubble],
  );

  const handleRemoteDropLanded = useCallback(
    (dizzy: boolean, senderName: string) => {
      const who = senderName || friendName;
      const copy = buildCatInteractCopy(who, dizzy ? "drop_dizzy" : "drop");
      showBubble(copy.bubbleText, "#6D5244", `từ ${who}`, "action", 3000);
    },
    [friendName, showBubble],
  );

  // Live shared drawing broadcast handlers
  const handleLocalDrawBroadcast = useCallback((ev: DrawBroadcastEvent) => {
    channelRef.current?.send({
      type: "broadcast",
      event: "draw_event",
      payload: ev,
    });
    localBroadcastRef.current?.postMessage({ type: "draw_event", event: ev });
  }, []);

  const handleIncomingDrawEvent = useCallback(
    (ev: DrawBroadcastEvent) => {
      if (!ev || ev.senderSlot === mySlot) return;
      drawControllerRef.current?.handleRemoteEvent(ev);
      if (ev.kind === "clear") {
        soundEngine.playPaperFlip(false);
        showToast(`${ev.senderName} vừa xóa bảng vẽ`);
      }
    },
    [mySlot, showToast],
  );

  const handlePartnerDrawing = useCallback(
    (drawing: boolean, senderName?: string) => {
      setPartnerDrawing(drawing);
      if (drawing && senderName) {
        const now = Date.now();
        if (now - lastPartnerDrawToastRef.current > 18000) {
          lastPartnerDrawToastRef.current = now;
          showToast(`${senderName} đang vẽ nè!`);
        }
      }
    },
    [showToast],
  );

  // Emit local cat interaction to partner (Realtime + rate-limited Web Push when offline)
  const emitCatInteraction = useCallback(
    (action: CatInteractAction) => {
      if (!mySlot || !myName) return;
      const now = Date.now();
      const lastSent = lastInteractBroadcastAtRef.current[action] || 0;
      if (now - lastSent < 1200) return;
      lastInteractBroadcastAtRef.current[action] = now;

      const isDragAction =
        action === "pickup" || action === "drop" || action === "drop_dizzy";
      if (!isDragAction) {
        const event: CatInteractEvent = {
          id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
          roomCode,
          senderSlot: mySlot,
          senderName: myName,
          action,
          createdAt: new Date(now).toISOString(),
        };
        seenInteractIdsRef.current.add(event.id);

        channelRef.current?.send({
          type: "broadcast",
          event: "cat_interact",
          payload: event,
        });
        localBroadcastRef.current?.postMessage({ type: "cat_interact", event });
      }

      if (!friendOnline && mode === "supabase" && now - lastInteractPushAtRef.current >= 20000) {
        lastInteractPushAtRef.current = now;
        fetch("/api/interact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ roomCode, senderSlot: mySlot, action }),
        }).catch(() => {});
      }
    },
    [friendOnline, mode, myName, mySlot, roomCode],
  );

  // Initial load: room state + saved identity + SW + push check + iOS detect
  useEffect(() => {
    setMuted(soundEngine.isMuted());
    setKeySfxEnabled(soundEngine.isKeySfxEnabled());
    setBgmEnabled(bgmEngine.isEnabled());
    setBgmTrack(bgmEngine.getTrack());
    setBgmVolume(bgmEngine.getVolume());

    const ua = navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/.test(ua);
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as unknown as { standalone?: boolean }).standalone);
    if (isIos && !isStandalone) {
      setIsIosSafariNeedsInstall(true);
      setShowIosBanner(true);
    }

    const clearBadge = () => {
      if (typeof navigator !== "undefined" && "clearAppBadge" in navigator) {
        (navigator as unknown as { clearAppBadge: () => Promise<void> })
          .clearAppBadge()
          .catch(() => { });
      }
    };
    clearBadge();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") clearBadge();
    });

    const supported =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setPushSupported(supported);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then(async (reg) => {
          if (supported) {
            const sub = await reg.pushManager.getSubscription();
            setPushSubscribed(Boolean(sub));
          }
        })
        .catch(() => { });
    }

    let cancelled = false;
    (async () => {
      try {
        const [roomRes, msgRes] = await Promise.all([
          fetch(`/api/rooms/${encodeURIComponent(roomCode)}`, { cache: "no-store" }),
          fetch(`/api/messages?roomCode=${encodeURIComponent(roomCode)}&limit=40`, {
            cache: "no-store",
          }).catch(() => null),
        ]);
        if (roomRes.status === 404) {
          if (!cancelled) setRoomNotFound(true);
          return;
        }
        if (!roomRes.ok) throw new Error("Failed");
        const data = (await roomRes.json()) as RoomStatePayload;
        if (cancelled) return;

        upsertNotebookShelf({ code: roomCode });
        setMode(data.mode);
        setMembers(data.members);
        setVapidPublicKey(data.vapidPublicKey);

        let initialKnocks = data.recentKnocks;
        if (data.mode === "local" && initialKnocks.length === 0) {
          try {
            const savedLog = window.localStorage.getItem(localLogKey);
            if (savedLog) initialKnocks = JSON.parse(savedLog) as KnockEvent[];
          } catch {
            // ignore
          }
        }
        initialKnocks.forEach((k) => seenKnockIdsRef.current.add(k.id));
        setRecentKnocks(initialKnocks.slice(0, 3));

        let loadedMessages: ChatMessage[] = [];
        if (msgRes && msgRes.ok) {
          const hist = (await msgRes.json()) as {
            messages?: ChatMessage[];
            knocks?: KnockEvent[];
            hasMore?: boolean;
            tableMissing?: boolean;
          };
          if (!cancelled) {
            loadedMessages = Array.isArray(hist.messages) ? hist.messages : [];
            loadedMessages.forEach((m) => seenMsgIdsRef.current.add(m.id));
            setMessages(loadedMessages);
            setHasMoreHistory(Boolean(hist.hasMore));
            setTableMissing(Boolean(hist.tableMissing));
            const histKnocks = Array.isArray(hist.knocks) ? hist.knocks : initialKnocks;
            histKnocks.forEach((k) => seenKnockIdsRef.current.add(k.id));
            setHistoryKnocks(histKnocks);
          }
        } else {
          setHistoryKnocks(initialKnocks);
        }

        const readSaved = (storage: Storage | undefined, key: string) => {
          try {
            const raw = storage?.getItem(key);
            if (!raw) return null;
            const parsed = JSON.parse(raw) as { slot?: unknown; nickname?: unknown };
            if ((parsed.slot === 1 || parsed.slot === 2) && typeof parsed.nickname === "string" && parsed.nickname.trim()) {
              return { slot: parsed.slot as MemberSlot, nickname: parsed.nickname };
            }
          } catch {
            // ignore
          }
          return null;
        };

        const params = new URLSearchParams(window.location.search);
        const joinRaw = Number(params.get("join"));
        const inviteSlot: MemberSlot | null = joinRaw === 1 || joinRaw === 2 ? joinRaw : null;
        setInvitedSlot(inviteSlot);

        const sessionId = readSaved(window.sessionStorage, sessionIdentityKey);
        const localId = readSaved(window.localStorage, identityKey);

        if (inviteSlot) {
          const matched =
            sessionId?.slot === inviteSlot
              ? sessionId
              : localId?.slot === inviteSlot
                ? localId
                : null;
          if (matched) {
            setMySlot(matched.slot);
            setMyName(matched.nickname);
            setShowOnboarding(false);
          } else {
            setMySlot(null);
            setMyName("");
            setShowOnboarding(true);
          }
        } else {
          const picked = sessionId || localId;
          if (picked) {
            setMySlot(picked.slot);
            setMyName(picked.nickname);
            setShowOnboarding(false);
          } else {
            setShowOnboarding(true);
          }
        }

        const replayId = params.get("replay");
        if (replayId) {
          const target = initialKnocks.find((k) => k.id === replayId);
          if (target) {
            showToast(`Có tín hiệu từ ${target.senderName} — chạm để nghe!`);
          }
        }
        const msgId = params.get("msg");
        if (msgId) {
          const targetMsg = loadedMessages.find((m) => m.id === msgId);
          if (targetMsg) {
            window.setTimeout(() => enqueueMessageBubble(targetMsg), 450);
          }
        }
      } catch {
        showToast("Chưa tải được sổ phòng — kiểm tra mạng nhé!");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enqueueMessageBubble, identityKey, localLogKey, roomCode, sessionIdentityKey, showToast]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "REPLAY_KNOCK" && event.data?.knockId) {
        const found = recentKnocks.find((k) => k.id === event.data.knockId);
        if (found) triggerIncomingKnock(found, true);
      } else if (event.data?.type === "SHOW_MESSAGE" && event.data?.messageId) {
        const foundMsg = messages.find((m) => m.id === event.data.messageId);
        if (foundMsg) enqueueMessageBubble(foundMsg);
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [enqueueMessageBubble, messages, recentKnocks, triggerIncomingKnock]);

  // Realtime sync: Supabase Broadcast + Presence
  useEffect(() => {
    if (!mySlot || !myName) return;

    const supabase = mode === "supabase" ? getSupabaseBrowser() : null;
    if (supabase) {
      const channel = supabase.channel(`room:${roomCode}`, {
        config: {
          broadcast: { self: false },
          presence: { key: `slot-${mySlot}` },
        },
      });

      channel
        .on("broadcast", { event: "knock" }, ({ payload }) => {
          const knock = payload as KnockEvent;
          if (knock && knock.senderSlot !== mySlot) triggerIncomingKnock(knock, false);
        })
        .on("broadcast", { event: "cat_interact" }, ({ payload }) => {
          handleIncomingCatInteract(payload as CatInteractEvent);
        })
        .on("broadcast", { event: "cat_drag" }, ({ payload }) => {
          handleIncomingCatDrag(payload as CatDragEvent);
        })
        .on("broadcast", { event: "draw_event" }, ({ payload }) => {
          handleIncomingDrawEvent(payload as DrawBroadcastEvent);
        })
        .on("broadcast", { event: "chat_message" }, ({ payload }) => {
          handleIncomingChatMessage(payload as ChatMessage);
        })
        .on("broadcast", { event: "chat_delete" }, ({ payload }) => {
          if (typeof payload?.id === "string") handleIncomingChatDelete(payload.id);
        })
        .on("broadcast", { event: "typing" }, ({ payload }) => {
          if (payload?.senderSlot === mySlot) return;
          setPartnerTyping(Boolean(payload?.isTyping));
          if (partnerTypingTimerRef.current !== null) {
            window.clearTimeout(partnerTypingTimerRef.current);
          }
          if (payload?.isTyping) {
            partnerTypingTimerRef.current = window.setTimeout(() => {
              setPartnerTyping(false);
              partnerTypingTimerRef.current = null;
            }, 3200);
          }
        })
        .on("broadcast", { event: "member_updated" }, ({ payload }) => {
          const list = payload?.members as RoomMember[] | undefined;
          if (Array.isArray(list)) setMembers(list);
        })
        .on("broadcast", { event: "member_joined" }, ({ payload }) => {
          const slot = payload?.slot as MemberSlot | undefined;
          const nickname = typeof payload?.nickname === "string" ? payload.nickname.trim() : "";
          if (!slot || !nickname || slot === mySlot) return;
          setMembers((prev) => {
            const exists = prev.some((m) => m.slot === slot);
            if (exists) {
              return prev.map((m) => (m.slot === slot ? { ...m, nickname } : m));
            }
            return [...prev, { slot, nickname, updatedAt: new Date().toISOString() }].sort(
              (a, b) => a.slot - b.slot,
            );
          });
          showToast(`${nickname} vừa vào phòng nè!`);
        })
        .on("presence", { event: "sync" }, () => {
          const state = channel.presenceState();
          const myKey = `slot-${mySlot}`;
          const otherSlot: MemberSlot = mySlot === 1 ? 2 : 1;
          const otherKey = `slot-${otherSlot}`;
          const myEntries = state[myKey] || [];
          const otherEntries = state[otherKey] || [];

          setSameSlotConflict(myEntries.length > 1);
          setFriendOnline(otherEntries.length > 0);

          const otherMeta = otherEntries[0] as { nickname?: unknown } | undefined;
          const otherName =
            typeof otherMeta?.nickname === "string" ? otherMeta.nickname.trim() : "";
          if (otherName) {
            setMembers((prev) => {
              const existing = prev.find((m) => m.slot === otherSlot);
              if (existing && existing.nickname === otherName) return prev;
              const next = prev.filter((m) => m.slot !== otherSlot);
              next.push({
                slot: otherSlot,
                nickname: otherName,
                updatedAt: new Date().toISOString(),
              });
              return next.sort((a, b) => a.slot - b.slot);
            });
          }
        })
        .subscribe(async (status) => {
          if (status === "SUBSCRIBED") {
            await channel.track({ slot: mySlot, nickname: myName });
            await channel.send({
              type: "broadcast",
              event: "member_joined",
              payload: { slot: mySlot, nickname: myName },
            });
            drawControllerRef.current?.requestSync();
          }
        });

      channelRef.current = channel;
      return () => {
        supabase.removeChannel(channel);
        channelRef.current = null;
      };
    }

    // Local BroadcastChannel fallback
    if (typeof BroadcastChannel !== "undefined") {
      const bc = new BroadcastChannel(`bop-local-${roomCode}`);
      bc.onmessage = (event) => {
        const msg = event.data;
        if (msg?.type === "knock" && msg.knock?.senderSlot !== mySlot) {
          triggerIncomingKnock(msg.knock as KnockEvent, false);
        } else if (msg?.type === "cat_interact" && msg.event) {
          handleIncomingCatInteract(msg.event as CatInteractEvent);
        } else if (msg?.type === "cat_drag" && msg.event) {
          handleIncomingCatDrag(msg.event as CatDragEvent);
        } else if (msg?.type === "draw_event" && msg.event) {
          handleIncomingDrawEvent(msg.event as DrawBroadcastEvent);
        } else if (msg?.type === "chat_message" && msg.message) {
          handleIncomingChatMessage(msg.message as ChatMessage);
        } else if (msg?.type === "chat_delete" && typeof msg.id === "string") {
          handleIncomingChatDelete(msg.id);
        } else if (msg?.type === "typing" && msg.senderSlot !== mySlot) {
          setPartnerTyping(Boolean(msg.isTyping));
          if (partnerTypingTimerRef.current !== null) {
            window.clearTimeout(partnerTypingTimerRef.current);
          }
          if (msg.isTyping) {
            partnerTypingTimerRef.current = window.setTimeout(() => {
              setPartnerTyping(false);
              partnerTypingTimerRef.current = null;
            }, 3200);
          }
        } else if (msg?.type === "ping" && msg.slot !== mySlot) {
          setFriendOnline(true);
          bc.postMessage({ type: "pong", slot: mySlot, name: myName });
        } else if (msg?.type === "pong" && msg.slot !== mySlot) {
          setFriendOnline(true);
        } else if (msg?.type === "member_updated" && Array.isArray(msg.members)) {
          setMembers(msg.members);
        } else if (msg?.type === "member_joined" && msg.slot !== mySlot && msg.nickname) {
          const slot = msg.slot as MemberSlot;
          const nickname = String(msg.nickname).trim();
          setMembers((prev) => {
            const next = prev.filter((m) => m.slot !== slot);
            next.push({ slot, nickname, updatedAt: new Date().toISOString() });
            return next.sort((a, b) => a.slot - b.slot);
          });
          showToast(`${nickname} vừa vào phòng nè!`);
        }
      };
      bc.postMessage({ type: "ping", slot: mySlot, name: myName });
      bc.postMessage({ type: "member_joined", slot: mySlot, nickname: myName });
      drawControllerRef.current?.requestSync();
      localBroadcastRef.current = bc;
      return () => {
        bc.close();
        localBroadcastRef.current = null;
      };
    }
  }, [
    handleIncomingCatDrag,
    handleIncomingCatInteract,
    handleIncomingChatDelete,
    handleIncomingChatMessage,
    handleIncomingDrawEvent,
    mode,
    myName,
    mySlot,
    roomCode,
    showToast,
    triggerIncomingKnock,
  ]);

  // Foreground catch-up sync when returning to the app tab on phone/laptop
  useEffect(() => {
    if (!mySlot) return;
    const onVisible = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const [roomRes, msgRes] = await Promise.all([
          fetch(`/api/rooms/${encodeURIComponent(roomCode)}`, { cache: "no-store" }),
          fetch(`/api/messages?roomCode=${encodeURIComponent(roomCode)}&limit=40`, {
            cache: "no-store",
          }).catch(() => null),
        ]);
        if (roomRes.ok) {
          const data = (await roomRes.json()) as RoomStatePayload;
          if (Array.isArray(data.members) && data.members.length > 0) {
            setMembers(data.members);
          }
          const incomingUnseen = data.recentKnocks.filter(
            (k) => k.senderSlot !== mySlot && !seenKnockIdsRef.current.has(k.id),
          );
          if (incomingUnseen.length > 0) {
            const newest = incomingUnseen[0];
            data.recentKnocks.forEach((k) => {
              if (k.id !== newest.id) seenKnockIdsRef.current.add(k.id);
            });
            triggerIncomingKnock(newest, false);
          }
        }
        if (msgRes && msgRes.ok) {
          const hist = (await msgRes.json()) as {
            messages?: ChatMessage[];
            knocks?: KnockEvent[];
            tableMissing?: boolean;
          };
          if (hist.tableMissing) setTableMissing(true);
          if (Array.isArray(hist.knocks)) {
            setHistoryKnocks(hist.knocks);
          }
          if (Array.isArray(hist.messages)) {
            const unseenPartner = hist.messages
              .filter((m) => m.senderSlot !== mySlot && !seenMsgIdsRef.current.has(m.id))
              .reverse();
            hist.messages.forEach((m) => seenMsgIdsRef.current.add(m.id));
            setMessages((prev) => {
              const map = new Map<string, ChatMessage>();
              [...hist.messages!, ...prev].forEach((m) => map.set(m.id, m));
              return Array.from(map.values()).sort(
                (a, b) =>
                  new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
              );
            });
            if (unseenPartner.length > 0) {
              if (!showHistoryRef.current) {
                setUnreadCount((c) => c + unseenPartner.length);
              }
              unseenPartner.slice(-3).forEach((m) => enqueueMessageBubble(m));
            }
          }
        }
      } catch {
        // ignore transient network errors
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [enqueueMessageBubble, mySlot, roomCode, triggerIncomingKnock]);

  const handleSaveIdentity = async (slot: MemberSlot, nickname: string) => {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slot, nickname }),
    });
    if (!res.ok) throw new Error("Save failed");
    const data = (await res.json()) as { members: RoomMember[] };
    setMembers(data.members);
    setMySlot(slot);
    setMyName(nickname);
    setShowOnboarding(false);

    try {
      window.sessionStorage.setItem(sessionIdentityKey, JSON.stringify({ slot, nickname }));
      const rawLocal = window.localStorage.getItem(identityKey);
      const localSlot = rawLocal ? (JSON.parse(rawLocal) as { slot?: number }).slot : undefined;
      if (!invitedSlot || !localSlot || localSlot === slot) {
        window.localStorage.setItem(identityKey, JSON.stringify({ slot, nickname }));
      }
    } catch {
      // ignore
    }

    soundEngine.unlock();
    soundEngine.playSuccessChime();

    channelRef.current?.send({
      type: "broadcast",
      event: "member_updated",
      payload: { members: data.members },
    });
    localBroadcastRef.current?.postMessage({ type: "member_updated", members: data.members });
  };

  const handleSwitchSlot = async (nextSlot: MemberSlot) => {
    setInvitedSlot(nextSlot);
    setSameSlotConflict(false);
    await handleSaveIdentity(nextSlot, myName || `Bạn ${nextSlot}`);
    showToast(`Đã chuyển sang Ghế ${nextSlot}!`);
  };

  // Immediate Bongo-Cat paw-slap when user taps the giant Boop Button
  const handleLocalTap = useCallback(
    (intensity: number, beatCount: number) => {
      const meta = KNOCK_KIND_MAP[selectedKind];
      const isBig = intensity >= 0.72;
      if (isBig) {
        setCatSignal({
          token: Date.now() + Math.random(),
          kind: "tap_both",
          intensity,
        });
        soundEngine.playSparkle();
      } else {
        const side = pawToggleRef.current;
        pawToggleRef.current = side === "left" ? "right" : "left";
        setCatSignal({
          token: Date.now() + Math.random(),
          kind: side === "left" ? "tap_left" : "tap_right",
          intensity,
        });
      }
      showBubble(
        isBig
          ? meta.bigOnomatopoeia
          : beatCount > 1
            ? `${meta.onomatopoeia} ×${beatCount}`
            : meta.onomatopoeia,
        meta.accentHex,
      );
    },
    [selectedKind, showBubble],
  );

  const handleChargeChange = useCallback((progress: number, charging: boolean) => {
    setChargeProgress(progress);
    setIsCharging(charging);
  }, []);

  const handleCommitKnock = useCallback(
    async (intensity: number, rhythmMs: number[]) => {
      if (!mySlot) return;
      try {
        const res = await fetch("/api/knocks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            roomCode,
            senderSlot: mySlot,
            kind: selectedKind,
            intensity,
            rhythmMs,
          }),
        });
        if (!res.ok) throw new Error("Send failed");
        const data = (await res.json()) as { knock: KnockEvent };
        const knock = data.knock;

        seenKnockIdsRef.current.add(knock.id);
        setRecentKnocks((prev) => {
          const next = [knock, ...prev.filter((k) => k.id !== knock.id)].slice(0, 3);
          try {
            window.localStorage.setItem(localLogKey, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
        setHistoryKnocks((prev) => [knock, ...prev.filter((k) => k.id !== knock.id)]);

        channelRef.current?.send({
          type: "broadcast",
          event: "knock",
          payload: knock,
        });
        localBroadcastRef.current?.postMessage({ type: "knock", knock });
      } catch {
        showToast("Tín hiệu chưa bay đi được — thử lại nhé!");
      }
    },
    [localLogKey, mySlot, roomCode, selectedKind, showToast],
  );

  const emitTyping = useCallback(
    (isTyping: boolean) => {
      if (!mySlot) return;
      channelRef.current?.send({
        type: "broadcast",
        event: "typing",
        payload: { senderSlot: mySlot, isTyping },
      });
      localBroadcastRef.current?.postMessage({
        type: "typing",
        senderSlot: mySlot,
        isTyping,
      });
    },
    [mySlot],
  );

  const handleDraftChange = useCallback(
    (nextVal: string) => {
      const prevLen = draft.length;
      setDraft(nextVal);
      if (nextVal.length !== prevLen) {
        const side = typingPawRef.current;
        typingPawRef.current = side === "left" ? "right" : "left";
        setCatSignal({
          token: Date.now() + Math.random(),
          kind: side === "left" ? "come_home_type_left" : "come_home_type_right",
        });
      }
      const now = Date.now();
      if (nextVal.trim().length > 0 && now - lastTypingSentRef.current >= 1800) {
        lastTypingSentRef.current = now;
        emitTyping(true);
      } else if (nextVal.trim().length === 0) {
        emitTyping(false);
      }
    },
    [draft.length, emitTyping],
  );

  const handleSendMessage = useCallback(async () => {
    const content = draft.trim();
    if (!content || !mySlot || sendingMessage) return;

    setSendingMessage(true);
    emitTyping(false);
    const meta = KNOCK_KIND_MAP[selectedKind];

    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomCode,
          senderSlot: mySlot,
          content,
          kind: selectedKind,
        }),
      });
      const data = (await res.json()) as {
        message?: ChatMessage;
        error?: string;
        tableMissing?: boolean;
      };
      if (!res.ok || !data.message) {
        if (data.tableMissing) setTableMissing(true);
        showToast(data.error || "Chưa gửi được tin nhắn — thử lại nhé!");
        return;
      }

      const sent = data.message;
      seenMsgIdsRef.current.add(sent.id);
      setMessages((prev) => [sent, ...prev.filter((m) => m.id !== sent.id)]);
      setDraft("");
      soundEngine.unlock();
      soundEngine.playKind(selectedKind, 0.42);
      setCatSignal({
        token: Date.now() + Math.random(),
        kind: "send_message",
      });
      showBubble(`đã gửi cho ${friendName}!`, meta.accentHex, undefined, "action", 2200);

      channelRef.current?.send({
        type: "broadcast",
        event: "chat_message",
        payload: sent,
      });
      localBroadcastRef.current?.postMessage({ type: "chat_message", message: sent });
    } catch {
      showToast("Chưa gửi được tin nhắn — kiểm tra mạng nhé!");
    } finally {
      setSendingMessage(false);
    }
  }, [draft, emitTyping, friendName, mySlot, roomCode, selectedKind, sendingMessage, showBubble, showToast]);

  const handleDeleteMessage = useCallback(
    async (messageId: string) => {
      if (!mySlot) return;
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      channelRef.current?.send({
        type: "broadcast",
        event: "chat_delete",
        payload: { id: messageId },
      });
      localBroadcastRef.current?.postMessage({ type: "chat_delete", id: messageId });
      try {
        await fetch("/api/messages", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ roomCode, messageId, senderSlot: mySlot }),
        });
      } catch {
        showToast("Chưa thu hồi được trên máy chủ.");
      }
    },
    [mySlot, roomCode, showToast],
  );

  const handleLoadMoreHistory = useCallback(async () => {
    if (loadingHistory || messages.length === 0) return;
    setLoadingHistory(true);
    try {
      const oldest = messages[messages.length - 1]?.createdAt;
      const res = await fetch(
        `/api/messages?roomCode=${encodeURIComponent(roomCode)}&limit=40&before=${encodeURIComponent(oldest)}`,
        { cache: "no-store" },
      );
      if (!res.ok) return;
      const hist = (await res.json()) as {
        messages?: ChatMessage[];
        knocks?: KnockEvent[];
        hasMore?: boolean;
      };
      if (Array.isArray(hist.messages)) {
        hist.messages.forEach((m) => seenMsgIdsRef.current.add(m.id));
        setMessages((prev) => {
          const map = new Map<string, ChatMessage>();
          [...prev, ...hist.messages!].forEach((m) => map.set(m.id, m));
          return Array.from(map.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
          );
        });
      }
      if (Array.isArray(hist.knocks)) {
        hist.knocks.forEach((k) => seenKnockIdsRef.current.add(k.id));
        setHistoryKnocks((prev) => {
          const map = new Map<string, KnockEvent>();
          [...prev, ...hist.knocks!].forEach((k) => map.set(k.id, k));
          return Array.from(map.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
          );
        });
      }
      setHasMoreHistory(Boolean(hist.hasMore));
    } catch {
      showToast("Chưa tải thêm được tin cũ.");
    } finally {
      setLoadingHistory(false);
    }
  }, [loadingHistory, messages, roomCode, showToast]);

  const handleTogglePush = async () => {
    if (!pushSupported || !mySlot || !vapidPublicKey) return;
    setPushBusy(true);
    setPushStatusText(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      if (pushSubscribed) {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          await fetch("/api/push/subscribe", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: sub.endpoint }),
          });
          await sub.unsubscribe();
        }
        setPushSubscribed(false);
        soundEngine.unlock();
        soundEngine.playToggle(false);
        setPushStatusText("Đã tắt chuông báo nền.");
      } else {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") {
          setPushStatusText("Bạn chưa cho phép thông báo trong cài đặt trình duyệt.");
          return;
        }
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
        const res = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            roomCode,
            memberSlot: mySlot,
            subscription: sub.toJSON(),
          }),
        });
        if (!res.ok) throw new Error("Subscribe API error");
        setPushSubscribed(true);
        soundEngine.unlock();
        soundEngine.playSuccessChime();
        setPushStatusText("Bật rồi! Khi bạn ấy gõ, máy bạn sẽ báo ngay.");
      }
    } catch {
      setPushStatusText("Chưa bật được chuông báo — thử mở lại app nhé!");
    } finally {
      setPushBusy(false);
    }
  };

  const toggleMute = () => {
    soundEngine.unlock();
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
    if (!next) soundEngine.playToggle(true);
  };

  // Cozy procedural BGM lifecycle: start on first user gesture, pause when hidden
  useEffect(() => {
    const tryStart = () => {
      soundEngine.unlock();
      bgmEngine.startIfEnabled();
    };
    bgmEngine.startIfEnabled();

    window.addEventListener("pointerdown", tryStart, { passive: true });
    window.addEventListener("keydown", tryStart);
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        bgmEngine.pauseForHidden();
      } else {
        bgmEngine.resumeFromVisible();
      }
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      window.removeEventListener("pointerdown", tryStart);
      window.removeEventListener("keydown", tryStart);
      document.removeEventListener("visibilitychange", onVis);
      bgmEngine.stop(0.2);
    };
  }, []);

  const toggleKeySfx = () => {
    soundEngine.unlock();
    const next = !keySfxEnabled;
    soundEngine.setKeySfxEnabled(next);
    setKeySfxEnabled(next);
    soundEngine.playToggle(next);
    if (next) {
      soundEngine.playKeyThock("left");
    }
  };

  const handleToggleBgm = () => {
    soundEngine.unlock();
    const next = !bgmEnabled;
    bgmEngine.setEnabled(next);
    setBgmEnabled(next);
    soundEngine.playToggle(next);
  };

  const handleSelectBgmTrack = (track: BgmTrackId) => {
    soundEngine.unlock();
    bgmEngine.setTrack(track);
    setBgmTrack(track);
    setBgmEnabled(true);
    soundEngine.playButtonClick(true);
  };

  const handleChangeBgmVolume = (vol: number) => {
    soundEngine.unlock();
    bgmEngine.setVolume(vol);
    setBgmVolume(vol);
    if (bgmEnabled) {
      bgmEngine.startIfEnabled();
    }
  };

  const hasSlot1 = members.some((m) => m.slot === 1);
  const hasSlot2 = members.some((m) => m.slot === 2);
  const lockedSlot: MemberSlot | null =
    invitedSlot ??
    (hasSlot1 && !hasSlot2 ? 2 : hasSlot2 && !hasSlot1 ? 1 : null);
  const suggestedSlot: MemberSlot = lockedSlot ?? 1;

  // Keep local notebook shelf metadata synced with latest names
  useEffect(() => {
    if (loading || roomNotFound) return;
    upsertNotebookShelf({
      code: roomCode,
      friendName: friendMember?.nickname,
      myName: myName || undefined,
      mySlot: mySlot ?? undefined,
    });
  }, [friendMember?.nickname, loading, myName, mySlot, roomCode, roomNotFound]);

  const handleCreateReplacementRoom = async () => {
    soundEngine.unlock();
    soundEngine.playSuccessChime();
    setCreatingReplacement(true);
    try {
      const res = await fetch("/api/rooms", { method: "POST" });
      if (!res.ok) throw new Error("Create room failed");
      const data = (await res.json()) as { code: string };
      upsertNotebookShelf({ code: data.code });
      router.push(`/r/${data.code}`);
    } catch {
      showToast("Chưa tạo được sổ mới, bạn thử bấm lại nhé!");
      setCreatingReplacement(false);
    }
  };

  if (roomNotFound) {
    return (
      <>
        <SketchFilters />
        <main className="notebook-shell items-center justify-center text-center gap-3">
          <div
            className="w-full max-w-[320px] rounded-[22px_18px_24px_19px] border-[3px] border-[var(--ink)] bg-[var(--paper)] p-5"
            style={{ boxShadow: "5px 6px 0 var(--ink)" }}
          >
            <h1 className="font-sketch text-[1.45rem] font-extrabold leading-tight text-[var(--ink)]">
              Không tìm thấy cuốn sổ này rồi!
            </h1>
            <p className="mt-2 text-[0.88rem] leading-relaxed text-[var(--ink-soft)]">
              Mã{" "}
              <strong className="font-sketch text-[var(--ink)] tabular-nums">
                #{formatRoomCodeDisplay(roomCode)}
              </strong>{" "}
              chưa tồn tại hoặc gõ nhầm mất 1 số rồi.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <Link
                href="/"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.playPaperFlip(true);
                }}
                className="font-sketch sketch-card-btn w-full rounded-[16px] bg-[var(--butter-pastel)] py-2.5 text-[0.95rem] font-extrabold text-[var(--ink)] no-underline"
                style={{ boxShadow: "3px 3px 0 var(--ink)" }}
              >
                Về trang chủ nhập lại
              </Link>
              <button
                type="button"
                disabled={creatingReplacement}
                onClick={handleCreateReplacementRoom}
                className="font-sketch sketch-card-btn w-full rounded-[16px] bg-[var(--oil-tangerine)] py-2.5 text-[0.95rem] font-extrabold text-[var(--ink)] disabled:opacity-60"
                style={{ boxShadow: "3px 3px 0 var(--ink)" }}
              >
                {creatingReplacement ? "Đang gấp sổ…" : "Mở 1 cuốn sổ mới"}
              </button>
            </div>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <SketchFilters />

      <main
        className={`notebook-shell${keyboardOpen ? " keyboard-open" : ""} ${
          drawMode ? "z-30 pointer-events-none" : "z-10"
        }`}
      >
        <header data-cat-obstacle className="relative z-30 pointer-events-auto flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/"
              className="font-sketch text-[1.45rem] font-extrabold leading-none tracking-tight text-[var(--ink)] no-underline shrink-0"
              style={{ transform: "rotate(-1.5deg)" }}
            >
              Bộp!
            </Link>

            {mySlot !== null && (
              <div
                className={`inline-flex items-center gap-1 rounded-full border-2 border-[var(--ink)] px-2.5 py-0.5 text-[0.74rem] font-semibold min-w-0 transition-colors ${friendOnline
                  ? "bg-[#DDF0D6] text-[var(--ink)]"
                  : "bg-[var(--paper-warm)] text-[var(--ink-soft)]"
                  }`}
              >
                {friendOnline ? (
                  <span className="anim-ear-peek inline-flex shrink-0">
                    <TinyCatEars className="w-4 h-3.5 text-[var(--ink)]" />
                  </span>
                ) : (
                  <span
                    aria-hidden="true"
                    className="inline-block w-2 h-2 rounded-full bg-[var(--ink-soft)]/50 shrink-0"
                  />
                )}
                <span className="truncate max-w-[84px] sm:max-w-[132px]">
                  {partnerDrawing
                    ? `${friendName} đang vẽ…`
                    : partnerTyping
                      ? `${friendName} đang gõ…`
                      : friendOnline
                        ? `${friendName} đang mở`
                        : friendName}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                const next = !drawMode;
                soundEngine.playPaperFlip(next);
                if (next && document.activeElement instanceof HTMLElement) {
                  document.activeElement.blur();
                }
                setDrawMode(next);
              }}
              aria-label={drawMode ? "Tắt chế độ vẽ màn hình" : "Bật chế độ vẽ màn hình"}
              aria-pressed={drawMode}
              className={`sketch-icon-btn w-10 h-10 ${
                drawMode ? "!bg-[var(--butter-pastel)]" : ""
              }`}
            >
              <PencilIcon className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playPaperFlip(true);
                setDrawMode(false);
                setUnreadCount(0);
                setShowHistory(true);
              }}
              aria-label="Mở sổ lịch sử trò chuyện"
              className="sketch-icon-btn w-10 h-10"
            >
              <ChatHistoryIcon className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-[var(--ink)] bg-[var(--oil-tangerine)] px-1 font-sketch text-[0.66rem] font-extrabold leading-none text-[var(--ink)]">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
              aria-pressed={muted}
              className="sketch-icon-btn w-10 h-10"
            >
              <SoundIcon muted={muted} className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playPaperFlip(true);
                setDrawMode(false);
                setShowSettings(true);
              }}
              aria-label="Mở cài đặt phòng và chuông báo"
              className="sketch-icon-btn w-10 h-10"
            >
              <GearIcon className="w-5 h-5" />
            </button>
          </div>
        </header>

        {!keyboardOpen && !drawMode && showIosBanner && isIosSafariNeedsInstall && !showOnboarding && (
          <div data-cat-obstacle className="relative z-10 mt-1.5 flex items-center justify-between gap-2 rounded-[13px] border-2 border-[var(--ink)] bg-[var(--butter-pastel)]/65 px-3 py-1.5 text-[0.74rem] font-medium text-[var(--ink)] shrink-0">
            <span>
              Muốn iPhone báo chuông? Bấm <strong>Chia sẻ trong Safari (↗)</strong> →{" "}
              <strong>Thêm vào MH chính</strong>
            </span>
            <button
              type="button"
              onClick={() => setShowIosBanner(false)}
              aria-label="Ẩn hướng dẫn"
              className="font-sketch font-bold text-sm px-1.5 py-0.5 bg-transparent border-0 cursor-pointer text-[var(--ink)] shrink-0"
            >
              ×
            </button>
          </div>
        )}

        {!loading && !showOnboarding && sameSlotConflict && mySlot !== null && (
          <div
            data-cat-obstacle
            className="relative z-10 pointer-events-auto mt-1.5 flex items-center justify-between gap-2 rounded-[13px] border-2 border-[var(--ink)] bg-[var(--oil-tangerine)]/45 px-3 py-1.5 text-[0.74rem] font-medium text-[var(--ink)] shrink-0"
          >
            <span className="min-w-0 leading-snug">
              Đang có 2 máy/tab ngồi chung <strong>Ghế {mySlot}</strong>!
            </span>
            <button
              type="button"
              onClick={() => handleSwitchSlot(mySlot === 1 ? 2 : 1)}
              className="font-sketch shrink-0 rounded-[9px] border-[1.8px] border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1 text-[0.72rem] font-bold text-[var(--ink)] cursor-pointer shadow-[2px_2px_0_var(--ink)]"
            >
              Đổi sang Ghế {mySlot === 1 ? 2 : 1}
            </button>
          </div>
        )}

        {!keyboardOpen &&
          !drawMode &&
          !loading &&
          !showOnboarding &&
          pushSupported &&
          Boolean(vapidPublicKey) &&
          !pushSubscribed &&
          !isIosSafariNeedsInstall &&
          !dismissedPushBanner && (
            <div
              data-cat-obstacle
              className="relative z-10 mt-1.5 flex items-center justify-between gap-2 rounded-[13px] border-2 border-[var(--ink)] bg-[var(--meadow-marker)]/45 px-3 py-1.5 text-[0.74rem] font-medium text-[var(--ink)] shrink-0"
            >
              <span className="min-w-0 leading-snug">
                Bật chuông để nhận thông báo khi <strong>{friendName}</strong> cốc cốc hoặc chơi với mèo!
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={handleTogglePush}
                  className="font-sketch rounded-[9px] border-[1.8px] border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1 text-[0.72rem] font-bold text-[var(--ink)] cursor-pointer shadow-[2px_2px_0_var(--ink)] disabled:opacity-60"
                >
                  {pushBusy ? "…" : "Bật ngay"}
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedPushBanner(true)}
                  aria-label="Ẩn lời nhắc bật chuông"
                  className="font-sketch font-bold text-sm px-1 py-0.5 bg-transparent border-0 cursor-pointer text-[var(--ink)]"
                >
                  ×
                </button>
              </div>
            </div>
          )}

        {/* Center Stage: Home Perch Placeholder + Giant Button (Cat roams full viewport!) */}
        <section
          aria-label="Khu vực tương tác chính"
          className="flex flex-1 flex-col items-center justify-center gap-1 min-h-0 py-1"
        >
          {loading ? (
            <p className="font-sketch text-base text-[var(--ink-soft)]">Đang lật sổ…</p>
          ) : (
            <>
              <div
                ref={perchRef}
                aria-hidden="true"
                className={
                  keyboardOpen
                    ? "w-full max-w-[320px] h-[104px] shrink-0 pointer-events-none"
                    : "w-full max-w-[320px] h-[184px] shrink-0 pointer-events-none"
                }
              />

              <div
                data-cat-obstacle
                className={`relative z-10 flex w-full max-w-[296px] flex-col items-center gap-1 transition-opacity ${
                  drawMode ? "opacity-25 pointer-events-none" : ""
                }`}
              >
                <BoopButton
                  kind={selectedKind}
                  compact={keyboardOpen}
                  disabled={showOnboarding}
                  hasDraftText={Boolean(draft.trim())}
                  sendingMessage={sendingMessage}
                  onSendMessage={handleSendMessage}
                  onLocalTap={handleLocalTap}
                  onChargeChange={handleChargeChange}
                  onCommitKnock={handleCommitKnock}
                />
              </div>
            </>
          )}
        </section>

        <footer data-cat-obstacle className="relative z-30 pointer-events-auto flex flex-col gap-2 shrink-0 w-full">
          {drawMode ? (
            <div
              role="toolbar"
              aria-label="Thanh công cụ vẽ chung"
              className="flex flex-col gap-2 rounded-[18px_20px_17px_19px] border-[2.5px] border-[var(--ink)] bg-[var(--paper)] p-2.5 shadow-[3px_4px_0_var(--ink)]"
            >
              {/* Row 1: Pastel colors + Eraser */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  {DRAW_PALETTE.map((swatch) => {
                    const active = !drawEraser && drawColor === swatch.hex;
                    return (
                      <button
                        key={swatch.id}
                        type="button"
                        aria-label={`Chọn màu ${swatch.label}`}
                        aria-pressed={active}
                        onClick={() => {
                          soundEngine.unlock();
                          soundEngine.playToggle(true);
                          setDrawEraser(false);
                          setDrawColor(swatch.hex);
                        }}
                        className={`h-8 w-8 rounded-full border-[2.3px] border-[var(--ink)] cursor-pointer transition-transform ${
                          active
                            ? "scale-110 shadow-[0_0_0_2px_var(--paper),0_0_0_4px_var(--ink)]"
                            : "hover:scale-105"
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      />
                    );
                  })}
                </div>
                <button
                  type="button"
                  aria-label="Bật tẩy nét vẽ"
                  aria-pressed={drawEraser}
                  onClick={() => {
                    soundEngine.unlock();
                    soundEngine.playToggle(!drawEraser);
                    setDrawEraser((prev) => !prev);
                  }}
                  className={`font-sketch inline-flex h-8 items-center gap-1 rounded-[11px] border-2 border-[var(--ink)] px-2.5 text-[0.76rem] font-bold text-[var(--ink)] cursor-pointer shrink-0 ${
                    drawEraser
                      ? "bg-[var(--butter-pastel)] shadow-[1px_1px_0_var(--ink)] translate-y-[1px]"
                      : "bg-[var(--paper-warm)] shadow-[2px_2px_0_var(--ink)]"
                  }`}
                >
                  <EraserIcon className="w-3.5 h-3.5" />
                  <span>Tẩy</span>
                </button>
              </div>

              {/* Row 2: Brush sizes + Undo + Clear + Done */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  {[
                    { size: 3.5, dot: 7, label: "Nét mảnh" },
                    { size: 6.5, dot: 12, label: "Nét vừa" },
                    { size: 12.5, dot: 18, label: "Nét đậm" },
                  ].map((b) => {
                    const active = drawSize === b.size;
                    return (
                      <button
                        key={b.size}
                        type="button"
                        aria-label={b.label}
                        aria-pressed={active}
                        onClick={() => {
                          soundEngine.unlock();
                          soundEngine.playToggle(true);
                          setDrawSize(b.size);
                        }}
                        className={`flex h-8 w-8 items-center justify-center rounded-[10px] border-2 border-[var(--ink)] cursor-pointer ${
                          active
                            ? "bg-[var(--paper-tint)] shadow-[1px_1px_0_var(--ink)]"
                            : "bg-[var(--paper-warm)] shadow-[2px_2px_0_var(--ink)]"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="rounded-full"
                          style={{
                            width: b.dot,
                            height: b.dot,
                            backgroundColor: drawEraser ? "#8D7365" : drawColor,
                          }}
                        />
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={strokeCounts.mine === 0}
                    aria-label="Hoàn tác nét vẽ cuối của bạn"
                    onClick={() => {
                      soundEngine.unlock();
                      soundEngine.playButtonClick(false);
                      drawControllerRef.current?.undoOwn();
                    }}
                    className="font-sketch inline-flex h-8 items-center gap-1 rounded-[10px] border-2 border-[var(--ink)] bg-[var(--paper-warm)] px-2 text-[0.74rem] font-bold text-[var(--ink)] shadow-[2px_2px_0_var(--ink)] cursor-pointer disabled:opacity-40"
                  >
                    <UndoIcon className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Hoàn tác</span>
                  </button>
                  <button
                    type="button"
                    disabled={strokeCounts.total === 0}
                    aria-label="Xóa toàn bộ bảng vẽ"
                    onClick={() => {
                      soundEngine.unlock();
                      soundEngine.playPaperFlip(false);
                      drawControllerRef.current?.clearAll();
                    }}
                    className="font-sketch inline-flex h-8 items-center gap-1 rounded-[10px] border-2 border-[var(--ink)] bg-[var(--paper-warm)] px-2 text-[0.74rem] font-bold text-[var(--ink)] shadow-[2px_2px_0_var(--ink)] cursor-pointer disabled:opacity-40"
                  >
                    <TrashMiniIcon className="w-3.5 h-3.5" />
                    <span>Xóa</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.unlock();
                      soundEngine.playPaperFlip(false);
                      setDrawMode(false);
                    }}
                    className="font-sketch inline-flex h-8 items-center rounded-[10px] border-2 border-[var(--ink)] bg-[var(--butter-pastel)] px-3 text-[0.76rem] font-extrabold text-[var(--ink)] shadow-[2px_2px_0_var(--ink)] cursor-pointer"
                  >
                    Xong
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              {!keyboardOpen && (
                <KindSelector selected={selectedKind} onSelect={setSelectedKind} />
              )}
              <div className="relative flex w-full items-center">
                <input
                  type="text"
                  maxLength={280}
                  value={draft}
                  disabled={showOnboarding}
                  onChange={(e) => handleDraftChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      if (draft.trim() && !sendingMessage) handleSendMessage();
                    }
                  }}
                  placeholder={`Nhắn gì đó cho ${friendName}…`}
                  aria-label="Ô nhập tin nhắn gửi qua bé mèo"
                  className="w-full rounded-[15px_17px_14px_16px] border-[2.4px] border-[var(--ink)] bg-[#FFFCF5] py-2.5 pl-3.5 pr-9 text-[16px] sm:text-[0.9rem] font-medium text-[var(--ink)] placeholder:text-[var(--ink-soft)]/75 shadow-[2px_3px_0_var(--ink)] focus-visible:outline-offset-2 disabled:opacity-60"
                />
                {draft.length > 0 && (
                  <button
                    type="button"
                    aria-label="Xóa chữ đang nhập"
                    onClick={() => {
                      soundEngine.unlock();
                      soundEngine.playButtonClick(false);
                      setDraft("");
                      emitTyping(false);
                    }}
                    className="absolute right-2.5 flex h-6 w-6 items-center justify-center rounded-full border-0 bg-transparent font-sketch text-lg font-bold leading-none text-[var(--ink-soft)] cursor-pointer hover:text-[var(--ink)]"
                  >
                    ×
                  </button>
                )}
              </div>
            </>
          )}
        </footer>

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="font-sketch pointer-events-none absolute bottom-20 left-1/2 -translate-x-1/2 z-50 rounded-[14px] border-2 border-[var(--ink)] bg-[var(--paper)] px-3.5 py-1.5 text-[0.82rem] font-bold text-[var(--ink)] shadow-[3px_3px_0_var(--ink)] whitespace-nowrap"
          >
            {toast}
          </div>
        )}
      </main>

      {!loading && (
        <DrawingCanvas
          roomCode={roomCode}
          drawMode={drawMode}
          mySlot={mySlot}
          myName={myName}
          color={drawColor}
          brushSize={drawSize}
          eraser={drawEraser}
          controllerRef={drawControllerRef}
          onBroadcast={handleLocalDrawBroadcast}
          onStrokeCountsChange={setStrokeCounts}
          onPartnerDrawing={handlePartnerDrawing}
        />
      )}

      {!loading && (
        <CanvasBongoCat
          fullScreen
          perchRef={perchRef}
          signal={catSignal}
          chargeProgress={chargeProgress}
          isCharging={isCharging}
          bubble={bubble}
          keyboardEnabled={!showOnboarding && !showSettings && !showHistory && !drawMode}
          isPartnerTyping={partnerTyping}
          onBubbleClick={handleBubbleClick}
          onDragSync={handleLocalCatDrag}
          remoteDragHandlerRef={remoteDragHandlerRef}
          onRemoteDropLanded={handleRemoteDropLanded}
          onBehaviorEvent={(ev) => {
            if (ev === "pickup" || ev === "drop" || ev === "drop_dizzy") {
              const pool = WHISPER_BY_EVENT[ev];
              const line = pool[Math.floor(Math.random() * pool.length)];
              showBubble(line, "#6D5244", undefined, "action", 3000);
              emitCatInteraction(ev);
              return;
            }
            if (Math.random() < 0.65 || ev === "peek" || ev === "sleep") {
              sayWhisper(ev);
            }
          }}
          onPet={() => {
            showBubble("rừ rừ~", "#E38666");
            emitCatInteraction("pet");
          }}
          onFunnyPoke={(zone) => {
            showBubble(
              zone === "tail" ? "hứ! đuôi đó!" : "nhột quá~",
              "#5A4337",
            );
            emitCatInteraction(zone === "tail" ? "poke_tail" : "poke_belly");
          }}
        />
      )}

      <ChatHistoryDrawer
        open={showHistory}
        onClose={() => {
          soundEngine.playPaperFlip(false);
          setShowHistory(false);
        }}
        messages={messages}
        knocks={historyKnocks}
        mySlot={mySlot}
        friendName={friendName}
        hasMore={hasMoreHistory}
        loadingHistory={loadingHistory}
        tableMissing={tableMissing}
        onLoadMore={handleLoadMoreHistory}
        onReplayKnock={(k) => {
          soundEngine.unlock();
          triggerIncomingKnock(k, true);
        }}
        onDeleteMessage={handleDeleteMessage}
        draft={draft}
        onDraftChange={handleDraftChange}
        onSendMessage={handleSendMessage}
        sendingMessage={sendingMessage}
        selectedKind={selectedKind}
      />

      <OnboardingModal
        open={!loading && showOnboarding}
        members={members}
        initialSlot={suggestedSlot}
        initialName={myName}
        lockedSlot={lockedSlot}
        onSave={handleSaveIdentity}
      />

      <SettingsDialog
        open={showSettings}
        onClose={() => {
          soundEngine.playPaperFlip(false);
          setShowSettings(false);
        }}
        roomCode={roomCode}
        mySlot={mySlot || 1}
        myName={myName}
        pushSupported={pushSupported}
        pushSubscribed={pushSubscribed}
        pushBusy={pushBusy}
        pushStatusText={pushStatusText}
        isIosSafariNeedsInstall={isIosSafariNeedsInstall}
        vapidConfigured={Boolean(vapidPublicKey)}
        onSaveName={(name) => handleSaveIdentity(mySlot || 1, name)}
        onSwitchSlot={handleSwitchSlot}
        onTogglePush={handleTogglePush}
        keySfxEnabled={keySfxEnabled}
        onToggleKeySfx={toggleKeySfx}
        bgmEnabled={bgmEnabled}
        bgmTrack={bgmTrack}
        bgmVolume={bgmVolume}
        onToggleBgm={handleToggleBgm}
        onSelectBgmTrack={handleSelectBgmTrack}
        onChangeBgmVolume={handleChangeBgmVolume}
      />
    </>
  );
}
