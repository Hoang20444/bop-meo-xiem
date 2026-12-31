import webpush from "web-push";
import { isWebPushConfigured } from "./env";
import { getSupabaseAdmin } from "./supabaseServer";
import {
  buildCatInteractCopy,
  buildNotificationCopy,
  type CatInteractEvent,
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

export async function sendPushForKnock(
  roomId: string,
  knock: KnockEvent,
  targetSlot: MemberSlot,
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

  const { title, body } = buildNotificationCopy(
    knock.senderName,
    knock.kind,
    knock.intensity,
    Math.max(1, knock.rhythmMs.length),
  );

  const relativePath = `/r/${knock.roomCode}?replay=${encodeURIComponent(knock.id)}`;
  const appBase = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  const navigateUrl = appBase ? `${appBase}${relativePath}` : relativePath;

  // Dual-compatible payload:
  // - `web_push: 8030` + `notification` satisfies Safari iOS 18.4+ Declarative Web Push
  // - `data` + top-level fields are read by our Service Worker on Chrome/Edge/Firefox/older Safari
  const payload = JSON.stringify({
    web_push: 8030,
    notification: {
      title,
      body,
      navigate: navigateUrl,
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
          {
            TTL: 60 * 60 * 6, // 6 hours
            urgency: "high",
          },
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

export async function sendPushForCatInteract(
  roomId: string,
  event: CatInteractEvent,
  targetSlot: MemberSlot,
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

  const { title, body } = buildCatInteractCopy(event.senderName, event.action);
  const relativePath = `/r/${event.roomCode}`;
  const appBase = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  const navigateUrl = appBase ? `${appBase}${relativePath}` : relativePath;

  const payload = JSON.stringify({
    web_push: 8030,
    notification: {
      title,
      body,
      navigate: navigateUrl,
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
          {
            TTL: 60 * 60 * 2,
            urgency: "normal",
          },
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
