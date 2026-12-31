import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isSupabaseServerConfigured } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabaseServer";
import { sendPushForCatInteract } from "@/lib/pushServer";
import {
  isValidCatInteractAction,
  isValidRoomCode,
  isValidSlot,
  type CatInteractEvent,
  type MemberSlot,
} from "@/lib/types";

interface InteractRequestBody {
  roomCode?: unknown;
  senderSlot?: unknown;
  action?: unknown;
}

export async function POST(req: NextRequest) {
  let body: InteractRequestBody;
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
  if (!isValidCatInteractAction(body.action)) {
    return NextResponse.json({ error: "Tương tác không hợp lệ." }, { status: 400 });
  }

  if (!isSupabaseServerConfigured()) {
    return NextResponse.json({
      ok: true,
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

  const { data: senderMember } = await supabase
    .from("room_members")
    .select("nickname")
    .eq("room_id", room.id)
    .eq("slot", body.senderSlot)
    .maybeSingle();

  const event: CatInteractEvent = {
    id: crypto.randomUUID(),
    roomCode,
    senderSlot: body.senderSlot,
    senderName:
      senderMember?.nickname || (body.senderSlot === 1 ? "Bạn 1" : "Bạn 2"),
    action: body.action,
    createdAt: new Date().toISOString(),
  };

  const targetSlot: MemberSlot = body.senderSlot === 1 ? 2 : 1;
  const push = await sendPushForCatInteract(room.id, event, targetSlot);

  return NextResponse.json({
    ok: true,
    mode: "supabase",
    event,
    push,
  });
}
