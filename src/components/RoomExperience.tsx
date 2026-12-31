"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  buildCatInteractCopy,
  KNOCK_KIND_MAP,
  type CatInteractAction,
  type CatInteractEvent,
  type KnockEvent,
  type KnockKind,
  type MemberSlot,
  type RoomMember,
  type RoomStatePayload,
} from "@/lib/types";
import { soundEngine } from "@/lib/soundEngine";
import { getSupabaseBrowser } from "@/lib/supabaseClient";
import { SketchFilters } from "./SketchFilters";
import {
  CanvasBongoCat,
  type CatActionSignal,
  type CatBehaviorEvent,
  type CatSpeechBubble,
} from "./CanvasBongoCat";
import { BoopButton } from "./BoopButton";
import { KindSelector } from "./KindSelector";
import { MiniKnockLog } from "./MiniKnockLog";
import { OnboardingModal } from "./OnboardingModal";
import { SettingsDialog } from "./SettingsDialog";
import { GearIcon, SoundIcon, TinyCatEars } from "./HandIcons";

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
  const identityKey = `bop-identity-${roomCode}`;
  const sessionIdentityKey = `bop-session-identity-${roomCode}`;
  const localLogKey = `bop-local-log-${roomCode}`;

  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"supabase" | "local">("supabase");
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [recentKnocks, setRecentKnocks] = useState<KnockEvent[]>([]);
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

  // Hybrid Canvas Bongo-Cat state
  const [catSignal, setCatSignal] = useState<CatActionSignal | null>(null);
  const [chargeProgress, setChargeProgress] = useState(0);
  const [isCharging, setIsCharging] = useState(false);
  const [bubble, setBubble] = useState<CatSpeechBubble | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);
  const bubblePriorityRef = useRef<"none" | "action" | "whisper">("none");
  const tipQueueRef = useRef<string[]>([]);
  const tipsSeededRef = useRef(false);
  const recentWhispersRef = useRef<string[]>([]);
  const lastWhisperAtRef = useRef(0);
  const pawToggleRef = useRef<"left" | "right">("left");
  const perchRef = useRef<HTMLDivElement | null>(null);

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
  const seenInteractIdsRef = useRef<Set<string>>(new Set());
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
      priority: "action" | "whisper" = "action",
      durationMs?: number,
    ) => {
      if (priority === "whisper" && bubblePriorityRef.current === "action") {
        return;
      }
      if (bubbleTimerRef.current !== null) {
        window.clearTimeout(bubbleTimerRef.current);
      }
      bubblePriorityRef.current = priority;
      setBubble({ text, accentHex, subtext, id: Date.now() + Math.random() });
      const ttl = durationMs ?? (priority === "whisper" ? 5400 : 3000);
      bubbleTimerRef.current = window.setTimeout(() => {
        setBubble(null);
        bubblePriorityRef.current = "none";
        bubbleTimerRef.current = null;
      }, ttl);
    },
    [],
  );

  // Pick a fresh natural tip (first few whispers) or context-aware "vô tri" line
  const sayWhisper = useCallback(
    (ev: CatBehaviorEvent | "idle") => {
      if (showOnboarding || showSettings) return;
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
    [friendOnline, showBubble, showOnboarding, showSettings],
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

  // Emit local cat interaction to partner (Realtime + rate-limited Web Push when offline)
  const emitCatInteraction = useCallback(
    (action: CatInteractAction) => {
      if (!mySlot || !myName) return;
      const now = Date.now();
      const lastSent = lastInteractBroadcastAtRef.current[action] || 0;
      if (now - lastSent < 1200) return;
      lastInteractBroadcastAtRef.current[action] = now;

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

    try {
      window.localStorage.setItem("bop-last-room", roomCode);
    } catch {
      // ignore storage errors
    }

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
        const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error("Failed");
        const data = (await res.json()) as RoomStatePayload;
        if (cancelled) return;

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
      } catch {
        showToast("Chưa tải được sổ phòng — kiểm tra mạng nhé!");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [identityKey, localLogKey, roomCode, sessionIdentityKey, showToast]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "REPLAY_KNOCK" && event.data?.knockId) {
        const found = recentKnocks.find((k) => k.id === event.data.knockId);
        if (found) triggerIncomingKnock(found, true);
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [recentKnocks, triggerIncomingKnock]);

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
      localBroadcastRef.current = bc;
      return () => {
        bc.close();
        localBroadcastRef.current = null;
      };
    }
  }, [handleIncomingCatInteract, mode, myName, mySlot, roomCode, showToast, triggerIncomingKnock]);

  // Foreground catch-up sync when returning to the app tab on phone/laptop
  useEffect(() => {
    if (!mySlot) return;
    const onVisible = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as RoomStatePayload;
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
      } catch {
        // ignore transient network errors
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [mySlot, roomCode, triggerIncomingKnock]);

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

  const hasSlot1 = members.some((m) => m.slot === 1);
  const hasSlot2 = members.some((m) => m.slot === 2);
  const lockedSlot: MemberSlot | null =
    invitedSlot ??
    (hasSlot1 && !hasSlot2 ? 2 : hasSlot2 && !hasSlot1 ? 1 : null);
  const suggestedSlot: MemberSlot = lockedSlot ?? 1;

  return (
    <>
      <SketchFilters />

      <main className="notebook-shell">
        <header data-cat-obstacle className="relative z-10 flex items-center justify-between gap-2 shrink-0">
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
                <span className="truncate max-w-[125px]">
                  {friendOnline ? `${friendName} đang mở` : friendName}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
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
                setShowSettings(true);
              }}
              aria-label="Mở cài đặt phòng và chuông báo"
              className="sketch-icon-btn w-10 h-10"
            >
              <GearIcon className="w-5 h-5" />
            </button>
          </div>
        </header>

        {showIosBanner && isIosSafariNeedsInstall && !showOnboarding && (
          <div data-cat-obstacle className="relative z-10 mt-1.5 flex items-center justify-between gap-2 rounded-[13px] border-2 border-[var(--ink)] bg-[var(--butter-pastel)]/65 px-3 py-1.5 text-[0.74rem] font-medium text-[var(--ink)] shrink-0">
            <span>
              Muốn iPhone báo chuông? Bấm <strong>Chia sẻ (↗)</strong> →{" "}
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
            className="relative z-10 mt-1.5 flex items-center justify-between gap-2 rounded-[13px] border-2 border-[var(--ink)] bg-[var(--oil-tangerine)]/45 px-3 py-1.5 text-[0.74rem] font-medium text-[var(--ink)] shrink-0"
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

        {!loading &&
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
                className="w-full max-w-[320px] h-[184px] shrink-0 pointer-events-none"
              />

              <div data-cat-obstacle className="relative z-10 flex w-full max-w-[296px] flex-col items-center gap-1">
                <BoopButton
                  kind={selectedKind}
                  disabled={showOnboarding}
                  onLocalTap={handleLocalTap}
                  onChargeChange={handleChargeChange}
                  onCommitKnock={handleCommitKnock}
                />
              </div>
            </>
          )}
        </section>

        <footer data-cat-obstacle className="relative z-10 flex flex-col gap-2 shrink-0 w-full">
          <KindSelector selected={selectedKind} onSelect={setSelectedKind} />
          <MiniKnockLog
            knocks={recentKnocks}
            mySlot={mySlot}
            onReplay={(k) => {
              soundEngine.unlock();
              triggerIncomingKnock(k, true);
            }}
          />
        </footer>

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="font-sketch fixed bottom-20 left-1/2 -translate-x-1/2 z-50 rounded-[14px] border-2 border-[var(--ink)] bg-[var(--paper)] px-3.5 py-1.5 text-[0.82rem] font-bold text-[var(--ink)] shadow-[3px_3px_0_var(--ink)] whitespace-nowrap"
          >
            {toast}
          </div>
        )}
      </main>

      {!loading && (
        <CanvasBongoCat
          fullScreen
          perchRef={perchRef}
          signal={catSignal}
          chargeProgress={chargeProgress}
          isCharging={isCharging}
          bubble={bubble}
          keyboardEnabled={!showOnboarding && !showSettings}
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
      />
    </>
  );
}
