export type KnockKind = "knock" | "meow" | "pat" | "bell";

export type CatInteractAction =
  | "pet"
  | "poke_belly"
  | "poke_tail"
  | "pickup"
  | "drop"
  | "drop_dizzy";

export type MemberSlot = 1 | 2;

export type CatMood =
  | "idle_normal"
  | "idle_judgey"
  | "idle_sleepy"
  | "petting"
  | "startled_blep"
  | "charging"
  | "sending_boop"
  | "receiving_knock";

export interface RoomMember {
  slot: MemberSlot;
  nickname: string;
  updatedAt: string;
}

export interface SavedNotebook {
  code: string;
  friendName?: string;
  myName?: string;
  mySlot?: MemberSlot;
  lastVisitedAt: string;
}

export function formatRoomCodeDisplay(code: string): string {
  if (/^\d{6}$/.test(code)) {
    return `${code.slice(0, 3)} ${code.slice(3)}`;
  }
  return code;
}

export interface KnockEvent {
  id: string;
  roomCode: string;
  senderSlot: MemberSlot;
  senderName: string;
  kind: KnockKind;
  intensity: number; // 0..1
  rhythmMs: number[]; // relative tap offsets in ms, starting with 0
  createdAt: string;
}

export interface CatInteractEvent {
  id: string;
  roomCode: string;
  senderSlot: MemberSlot;
  senderName: string;
  action: CatInteractAction;
  createdAt: string;
}

export type CatDragPhase = "start" | "move" | "end";

export interface CatDragEvent {
  senderSlot: MemberSlot;
  senderName: string;
  phase: CatDragPhase;
  nx: number; // 0..1 normalized X within usable drag bounds [40, W - 40]
  ny: number; // 0..1 normalized Y within usable drag bounds [96, H - 12]
  nvx: number; // horizontal velocity normalized by max(320, W)
  dizzy?: boolean; // true on "end" when partner shook/flung fast
  ts: number; // sender Date.now() for out-of-order protection
}

export interface ChatMessage {
  id: string;
  roomCode: string;
  senderSlot: MemberSlot;
  senderName: string;
  content: string;
  kind: KnockKind;
  createdAt: string;
}

export type ChatTimelineItem =
  | { type: "message"; data: ChatMessage; createdAt: string }
  | { type: "knock"; data: KnockEvent; createdAt: string };

export interface RoomStatePayload {
  code: string;
  mode: "supabase" | "local";
  members: RoomMember[];
  recentKnocks: KnockEvent[];
  vapidPublicKey: string | null;
  pushEnabledSlots: MemberSlot[];
}

export interface KnockKindMeta {
  id: KnockKind;
  label: string;
  shortLabel: string;
  onomatopoeia: string;
  bigOnomatopoeia: string;
  verb: string;
  accentHex: string;
}

export const KNOCK_KINDS: KnockKindMeta[] = [
  {
    id: "knock",
    label: "Cốc cốc",
    shortLabel: "Cốc cốc",
    onomatopoeia: "CỐC CỐC!",
    bigOnomatopoeia: "CỐCCC!!",
    verb: "gõ cửa",
    accentHex: "#F4A488",
  },
  {
    id: "meow",
    label: "Méo gọi",
    shortLabel: "Méo gọi",
    onomatopoeia: "MÉO~",
    bigOnomatopoeia: "MEOOOO!!",
    verb: "méo gọi",
    accentHex: "#82B8D9",
  },
  {
    id: "pat",
    label: "Vỗ trán",
    shortLabel: "Vỗ trán",
    onomatopoeia: "BỘP!",
    bigOnomatopoeia: "BỘP BỘP!!",
    verb: "vỗ trán",
    accentHex: "#F7B0B4",
  },
  {
    id: "bell",
    label: "Rung chuông",
    shortLabel: "Chuông",
    onomatopoeia: "KENG!",
    bigOnomatopoeia: "KENG KENG!!",
    verb: "rung chuông",
    accentHex: "#A7CD8E",
  },
];

export const KNOCK_KIND_MAP: Record<KnockKind, KnockKindMeta> = Object.fromEntries(
  KNOCK_KINDS.map((k) => [k.id, k]),
) as Record<KnockKind, KnockKindMeta>;

export function isValidKnockKind(value: unknown): value is KnockKind {
  return value === "knock" || value === "meow" || value === "pat" || value === "bell";
}

export function isValidCatInteractAction(value: unknown): value is CatInteractAction {
  return (
    value === "pet" ||
    value === "poke_belly" ||
    value === "poke_tail" ||
    value === "pickup" ||
    value === "drop" ||
    value === "drop_dizzy"
  );
}

export function buildCatInteractCopy(
  senderName: string,
  action: CatInteractAction,
): { title: string; body: string; bubbleText: string } {
  switch (action) {
    case "pet":
      return {
        title: "Rừ rừ~",
        body: `${senderName} đang vuốt đầu bé mèo nè.`,
        bubbleText: "rừ rừ~ sướng ghê",
      };
    case "poke_belly":
      return {
        title: "Nhột quá!",
        body: `${senderName} vừa chọc bụng làm bé mèo xoay 360°!`,
        bubbleText: "á nhột bụng!!",
      };
    case "poke_tail":
      return {
        title: "Hứ!",
        body: `${senderName} vừa lén chọc đuôi bé mèo đó.`,
        bubbleText: "hứ! ai chạm đuôi?",
      };
    case "pickup":
      return {
        title: "Á á bay lên rồi!",
        body: `${senderName} vừa nhấc bổng bé mèo đi dạo màn hình!`,
        bubbleText: "á á bay lên rồi!",
      };
    case "drop":
      return {
        title: "Bịch!",
        body: `${senderName} vừa thả bé mèo xuống êm ru.`,
        bubbleText: "bịch! êm ghê~",
      };
    case "drop_dizzy":
      return {
        title: "Quay mòng mòng @.@",
        body: `${senderName} vừa lắc bé mèo chóng mặt luôn rồi!`,
        bubbleText: "chóng mặt quá @.@",
      };
  }
}

export function isValidSlot(value: unknown): value is MemberSlot {
  return value === 1 || value === 2;
}

export function isValidRoomCode(value: string): boolean {
  return /^[a-z0-9-]{6,40}$/i.test(value);
}

/**
 * Playful, warm, strictly platonic best-friend notification copy (zero couple clichés).
 */
export function buildNotificationCopy(
  senderName: string,
  kind: KnockKind,
  intensity: number,
  beatCount: number,
): { title: string; body: string } {
  const isBig = intensity >= 0.72;
  const combo = beatCount > 1 ? ` ×${beatCount}` : "";

  switch (kind) {
    case "knock":
      if (isBig) {
        return {
          title: "Bộp! Cốc cốc mạnh lắm!",
          body: `${senderName} vừa gõ cửa cái RẦM${combo}. Vào xem bé mèo nhảy kìa!`,
        };
      }
      return {
        title: "Cốc cốc!",
        body: `${senderName} vừa gõ bạn${combo} nè.`,
      };

    case "meow":
      if (isBig) {
        return {
          title: "MÉO TO ĐÙNG!",
          body: `${senderName} vừa triệu hồi một tiếng méo khổng lồ${combo}!`,
        };
      }
      return {
        title: "Méo~",
        body: `${senderName} thả một tiếng méow sang máy bạn${combo}.`,
      };

    case "pat":
      if (isBig) {
        return {
          title: "BỘP BỘP!",
          body: `${senderName} vừa vỗ trán bạn một cái rõ to${combo}!`,
        };
      }
      return {
        title: "Này này~",
        body: `${senderName} vừa vỗ nhẹ vào trán bạn${combo}.`,
      };

    case "bell":
      if (isBig) {
        return {
          title: "KENG KENG KENG!",
          body: `${senderName} đang bấm chuông liên hồi${combo} kìa!`,
        };
      }
      return {
        title: "Keng!",
        body: `${senderName} vừa rung chuông xe đạp gọi bạn${combo}.`,
      };
  }
}

export function formatKnockTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    return "--:--";
  }
}

export function formatChatDateDivider(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const startOf = (dt: Date) =>
      new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
    const diffDays = Math.round((startOf(now) - startOf(d)) / 86400000);
    if (diffDays === 0) return "Hôm nay";
    if (diffDays === 1) return "Hôm qua";
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}`;
  } catch {
    return "";
  }
}

/** Auto-scale speech bubble display time from 3.5s (short) up to 9s (long message). */
export function computeMessageBubbleDurationMs(content: string): number {
  const len = content.trim().length;
  return Math.max(3500, Math.min(9000, 3500 + len * 65));
}

/** Detect playful cat emotion from Vietnamese keywords & emojis in a chat message. */
export function detectMessageMood(
  content: string,
): "happy" | "heart" | "sleep" | "surprised" | "incoming" {
  const s = content.toLowerCase();
  if (/(❤️|❤|💕|💖|💗|🥰|😘|thương|cảm ơn|iu |yêu |tốt bụng|dễ thương|cute|xinh)/.test(s)) {
    return "heart";
  }
  if (/(haha|hihi|kaka|hehe|kk+|😂|🤣|😄|😁|😆|vui quá|mắc cười|xỉu|cười)/.test(s)) {
    return "happy";
  }
  if (/(huhu|buồn|mệt|ngủ|chán|khóc|uể oải|😢|😭|😴|🥱|😪)/.test(s)) {
    return "sleep";
  }
  if (/(\?!|!\?|ủa|hả|trời ơi|ơ kìa|gì vậy|sao thế|😱|😲|😮|🤯)/.test(s)) {
    return "surprised";
  }
  return "incoming";
}

export function buildMessagePushCopy(
  senderName: string,
  content: string,
  kind: KnockKind,
): { title: string; body: string } {
  const meta = KNOCK_KIND_MAP[kind];
  const trimmed = content.trim();
  const preview = trimmed.length > 120 ? `${trimmed.slice(0, 117)}…` : trimmed;
  return {
    title: `${senderName} nhắn (${meta.shortLabel})`,
    body: preview,
  };
}

export interface DrawPoint {
  u: number; // centered uniform X coordinate relative to min(W, H * 0.48)
  v: number; // centered uniform Y coordinate relative to min(W, H * 0.48)
}

export interface DrawStroke {
  id: string;
  senderSlot: MemberSlot;
  color: string;
  size: number; // logical stroke width at scale=390 (e.g. 3.5, 6.5, 12.5)
  eraser?: boolean;
  points: DrawPoint[];
}

export type DrawBroadcastEvent =
  | {
      kind: "stroke_start";
      senderSlot: MemberSlot;
      senderName: string;
      stroke: DrawStroke;
    }
  | {
      kind: "stroke_points";
      senderSlot: MemberSlot;
      strokeId: string;
      points: DrawPoint[];
    }
  | {
      kind: "stroke_end";
      senderSlot: MemberSlot;
      strokeId: string;
    }
  | {
      kind: "undo";
      senderSlot: MemberSlot;
      strokeId: string;
    }
  | {
      kind: "clear";
      senderSlot: MemberSlot;
      senderName: string;
    }
  | {
      kind: "sync_request";
      senderSlot: MemberSlot;
    }
  | {
      kind: "sync_state";
      senderSlot: MemberSlot;
      strokes: DrawStroke[];
    };

export const DRAW_PALETTE = [
  { id: "ink", label: "Nâu mực", hex: "#5A4337" },
  { id: "tangerine", label: "Cam đào", hex: "#E38666" },
  { id: "blush", label: "Hồng phấn", hex: "#F08A92" },
  { id: "meadow", label: "Xanh lá", hex: "#7EB362" },
  { id: "sky", label: "Xanh trời", hex: "#6AAFD6" },
  { id: "butter", label: "Vàng nắng", hex: "#E8B84B" },
] as const;
