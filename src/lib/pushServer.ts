import webpush from "web-push";
import { isWebPushConfigured } from "./env";
import { getSupabaseAdmin } from "./supabaseServer";
import {
  buildCatInteractCopy,
  buildMessagePushCopy,
  buildNotificationCopy,
  type CatInteractEvent,
  type ChatMessage,
  type KnockEvent,
  type MemberSlot,
} from "./types";

let vapidInitialized = false;

function ensureVapid() {
  if (vapidInitialized || !isWebPushConfigured()) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT!,
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  vapidInitialized = true;
}

export interface PushDeliverySummary {
  configured: boolean;
  attempted: number;
  delivered: number;
  removedStale: number;
}

async function dispatchPushPayload(
  roomId: string,
  targetSlot: MemberSlot,
  payload: string,
  ttlSeconds: number,
  urgency: "high" | "normal",
): Promise<PushDeliverySummary> {
  if (!isWebPushConfigured()) {
    return { configured: false, attempted: 0, delivered: 0, removedStale: 0 };
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return { configured: false, attempted: 0, delivered: 0, removedStale: 0 };
  }

  ensureVapid();

  const { data: subs, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("room_id", roomId)
    .eq("member_slot", targetSlot);

  if (error || !subs || subs.length === 0) {
    return { configured: true, attempted: 0, delivered: 0, removedStale: 0 };
  }

  let delivered = 0;
  const staleIds: string[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          payload,
          { TTL: ttlSeconds, urgency },
        );
        delivered += 1;
      } catch (err: unknown) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(sub.id);
        }
      }
    }),
  );

  if (staleIds.length > 0) {
    await supabase.from("push_subscriptions").delete().in("id", staleIds);
  }

  return {
    configured: true,
    attempted: subs.length,
    delivered,
    removedStale: staleIds.length,
  };
}

function buildUrl(relativePath: string): string {
  const appBase = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  return appBase ? `${appBase}${relativePath}` : relativePath;
}

export async function sendPushForKnock(
  roomId: string,
  knock: KnockEvent,
  targetSlot: MemberSlot,
): Promise<PushDeliverySummary> {
  const { title, body } = buildNotificationCopy(
    knock.senderName,
    knock.kind,
    knock.intensity,
    Math.max(1, knock.rhythmMs.length),
  );
  const relativePath = `/r/${knock.roomCode}?replay=${encodeURIComponent(knock.id)}`;
  const payload = JSON.stringify({
    web_push: 8030,
    notification: {
      title,
      body,
      navigate: buildUrl(relativePath),
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
    },
    title,
    body,
    url: relativePath,
    data: {
      knockId: knock.id,
      roomCode: knock.roomCode,
      kind: knock.kind,
      intensity: knock.intensity,
    },
  });
  return dispatchPushPayload(roomId, targetSlot, payload, 60 * 60 * 6, "high");
}

export async function sendPushForCatInteract(
  roomId: string,
  event: CatInteractEvent,
  targetSlot: MemberSlot,
): Promise<PushDeliverySummary> {
  const { title, body } = buildCatInteractCopy(event.senderName, event.action);
  const relativePath = `/r/${event.roomCode}`;
  const payload = JSON.stringify({
    web_push: 8030,
    notification: {
      title,
      body,
      navigate: buildUrl(relativePath),
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
    },
    title,
    body,
    url: relativePath,
    data: {
      roomCode: event.roomCode,
      action: event.action,
      interactId: event.id,
    },
  });
  return dispatchPushPayload(roomId, targetSlot, payload, 60 * 60 * 2, "normal");
}

export async function sendPushForMessage(
  roomId: string,
  msg: ChatMessage,
  targetSlot: MemberSlot,
): Promise<PushDeliverySummary> {
  const { title, body } = buildMessagePushCopy(msg.senderName, msg.content, msg.kind);
  const relativePath = `/r/${msg.roomCode}?msg=${encodeURIComponent(msg.id)}`;
  const payload = JSON.stringify({
    web_push: 8030,
    notification: {
      title,
      body,
      navigate: buildUrl(relativePath),
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
    },
    title,
    body,
    url: relativePath,
    data: {
      roomCode: msg.roomCode,
      messageId: msg.id,
      kind: msg.kind,
    },
  });
  return dispatchPushPayload(roomId, targetSlot, payload, 60 * 60 * 12, "high");
}
