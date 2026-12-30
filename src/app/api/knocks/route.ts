import { NextRequest, NextResponse } from "next/server";
import { isSupabaseServerConfigured } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabaseServer";
import { addLocalKnock } from "@/lib/localStore";
import { sendPushForKnock } from "@/lib/pushServer";
import {
  isValidKnockKind,
  isValidRoomCode,
  isValidSlot,
  type KnockEvent,
  type MemberSlot,
} from "@/lib/types";

interface KnockRequestBody {
  roomCode?: unknown;
  senderSlot?: unknown;
  kind?: unknown;
  intensity?: unknown;
  rhythmMs?: unknown;
  skipPush?: unknown;
}

function sanitizeRhythm(raw: unknown): number[] {
  if (!Array.isArray(raw) || raw.length === 0) return [0];
  const nums = raw
    .slice(0, 6)
    .map((n) => Math.max(0, Math.min(4000, Math.round(Number(n) || 0))))
    .sort((a, b) => a - b);
  // Normalize first beat to 0
  const base = nums[0] ?? 0;
  return nums.map((n) => n - base);
}

export async function POST(req: NextRequest) {
  let body: KnockRequestBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const roomCode = typeof body.roomCode === "string" ? body.roomCode : "";
  if (!isValidRoomCode(roomCode)) {
    return NextResponse.json({ error: "Mã phòng không hợp lệ." }, { status: 400 });
  }
  if (!isValidSlot(body.senderSlot)) {
    return NextResponse.json({ error: "Người gửi không hợp lệ." }, { status: 400 });
  }
  if (!isValidKnockKind(body.kind)) {
    return NextResponse.json({ error: "Kiểu tín hiệu không hợp lệ." }, { status: 400 });
  }

  const intensity = Math.max(0, Math.min(1, Number(body.intensity ?? 0.35) || 0.35));
  const rhythmMs = sanitizeRhythm(body.rhythmMs);
  const senderSlot = body.senderSlot;
  const targetSlot: MemberSlot = senderSlot === 1 ? 2 : 1;

  if (!isSupabaseServerConfigured()) {
    const knock = addLocalKnock(roomCode, senderSlot, body.kind, intensity, rhythmMs);
    return NextResponse.json({
      knock,
      mode: "local",
      push: { configured: false, attempted: 0, delivered: 0, removedStale: 0 },
    });
  }

  const supabase = getSupabaseAdmin()!;
  const { data: room } = await supabase
    .from("rooms")
    .select("id")
    .eq("code", roomCode)
    .maybeSingle();

  if (!room) {
    return NextResponse.json({ error: "Không tìm thấy phòng." }, { status: 404 });
  }

  const [{ data: inserted, error: insertErr }, { data: senderMember }] =
    await Promise.all([
      supabase
        .from("knocks")
        .insert({
          room_id: room.id,
          sender_slot: senderSlot,
          kind: body.kind,
          intensity,
          rhythm_ms: rhythmMs,
        })
        .select("id, created_at")
        .single(),
      supabase
        .from("room_members")
        .select("nickname")
        .eq("room_id", room.id)
        .eq("slot", senderSlot)
        .maybeSingle(),
    ]);

  if (insertErr || !inserted) {
    return NextResponse.json({ error: "Không gửi được tín hiệu." }, { status: 500 });
  }

  const knock: KnockEvent = {
    id: inserted.id,
    roomCode,
    senderSlot,
    senderName:
      senderMember?.nickname || (senderSlot === 1 ? "Bạn 1" : "Bạn 2"),
    kind: body.kind,
    intensity,
    rhythmMs,
    createdAt: inserted.created_at,
  };

  // Send Web Push to the other slot's subscribed devices
  const pushSummary = body.skipPush
    ? { configured: true, attempted: 0, delivered: 0, removedStale: 0 }
    : await sendPushForKnock(room.id, knock, targetSlot);

  return NextResponse.json({
    knock,
    mode: "supabase",
    push: pushSummary,
  });
}
