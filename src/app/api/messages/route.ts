import { NextRequest, NextResponse } from "next/server";
import { isSupabaseServerConfigured } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabaseServer";
import {
  addLocalMessage,
  deleteLocalMessage,
  getLocalHistory,
} from "@/lib/localStore";
import { sendPushForMessage } from "@/lib/pushServer";
import {
  isValidKnockKind,
  isValidRoomCode,
  isValidSlot,
  type ChatMessage,
  type KnockEvent,
  type MemberSlot,
} from "@/lib/types";

function isMissingTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === "42P01" || err.code === "PGRST205") return true;
  const msg = (err.message || "").toLowerCase();
  return msg.includes("does not exist") || msg.includes("schema cache");
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const roomCode = searchParams.get("roomCode") || "";
  if (!isValidRoomCode(roomCode)) {
    return NextResponse.json({ error: "Mã phòng không hợp lệ." }, { status: 400 });
  }

  const rawLimit = Number(searchParams.get("limit") || "40");
  const limit = Math.max(10, Math.min(80, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 40));
  const before = searchParams.get("before");
  const validBefore = before && !Number.isNaN(new Date(before).getTime()) ? before : null;

  if (!isSupabaseServerConfigured()) {
    const history = getLocalHistory(roomCode, limit, validBefore);
    return NextResponse.json({
      ...history,
      mode: "local",
      tableMissing: false,
    });
  }

  const supabase = getSupabaseAdmin()!;
  const { data: room } = await supabase
    .from("rooms")
    .select("id")
    .eq("code", roomCode)
    .maybeSingle();

  if (!room) {
    return NextResponse.json({
      messages: [],
      knocks: [],
      hasMore: false,
      mode: "supabase",
      tableMissing: false,
    });
  }

  const msgQuery = supabase
    .from("messages")
    .select("id, sender_slot, content, kind, created_at")
    .eq("room_id", room.id)
    .order("created_at", { ascending: false })
    .limit(limit + 1);
  if (validBefore) msgQuery.lt("created_at", validBefore);

  const knockQuery = supabase
    .from("knocks")
    .select("id, sender_slot, kind, intensity, rhythm_ms, created_at")
    .eq("room_id", room.id)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (validBefore) knockQuery.lt("created_at", validBefore);

  const [
    { data: memberRows },
    { data: messageRows, error: msgErr },
    { data: knockRows },
  ] = await Promise.all([
    supabase
      .from("room_members")
      .select("slot, nickname")
      .eq("room_id", room.id),
    msgQuery,
    knockQuery,
  ]);

  const nameBySlot = new Map<number, string>(
    (memberRows || []).map((m) => [m.slot, m.nickname]),
  );

  const knocks: KnockEvent[] = (knockRows || [])
    .filter((k) => isValidKnockKind(k.kind) && isValidSlot(k.sender_slot))
    .map((k) => ({
      id: k.id,
      roomCode,
      senderSlot: k.sender_slot as MemberSlot,
      senderName:
        nameBySlot.get(k.sender_slot) || (k.sender_slot === 1 ? "Bạn 1" : "Bạn 2"),
      kind: k.kind,
      intensity: Number(k.intensity ?? 0.35),
      rhythmMs: Array.isArray(k.rhythm_ms) && k.rhythm_ms.length > 0 ? k.rhythm_ms : [0],
      createdAt: k.created_at,
    }));

  if (msgErr && isMissingTableError(msgErr)) {
    return NextResponse.json({
      messages: [],
      knocks,
      hasMore: false,
      mode: "supabase",
      tableMissing: true,
    });
  }

  const rawMsgs = messageRows || [];
  const hasMore = rawMsgs.length > limit;
  const messages: ChatMessage[] = rawMsgs
    .slice(0, limit)
    .filter((m) => isValidSlot(m.sender_slot) && isValidKnockKind(m.kind))
    .map((m) => ({
      id: m.id,
      roomCode,
      senderSlot: m.sender_slot as MemberSlot,
      senderName:
        nameBySlot.get(m.sender_slot) || (m.sender_slot === 1 ? "Bạn 1" : "Bạn 2"),
      content: m.content,
      kind: m.kind,
      createdAt: m.created_at,
    }));

  return NextResponse.json({
    messages,
    knocks,
    hasMore,
    mode: "supabase",
    tableMissing: false,
  });
}

export async function POST(req: NextRequest) {
  let body: {
    roomCode?: unknown;
    senderSlot?: unknown;
    content?: unknown;
    kind?: unknown;
  };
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
  const content = typeof body.content === "string" ? body.content.trim().slice(0, 280) : "";
  if (!content) {
    return NextResponse.json({ error: "Tin nhắn đang trống." }, { status: 400 });
  }
  const kind = isValidKnockKind(body.kind) ? body.kind : "knock";
  const senderSlot = body.senderSlot;
  const targetSlot: MemberSlot = senderSlot === 1 ? 2 : 1;

  if (!isSupabaseServerConfigured()) {
    const message = addLocalMessage(roomCode, senderSlot, content, kind);
    return NextResponse.json({
      message,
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
        .from("messages")
        .insert({
          room_id: room.id,
          sender_slot: senderSlot,
          content,
          kind,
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

  if (insertErr) {
    if (isMissingTableError(insertErr)) {
      return NextResponse.json(
        {
          error: "Bảng messages chưa được tạo trên Supabase — chạy lại file schema.sql nhé!",
          tableMissing: true,
        },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: "Không gửi được tin nhắn." }, { status: 500 });
  }

  if (!inserted) {
    return NextResponse.json({ error: "Không gửi được tin nhắn." }, { status: 500 });
  }

  const message: ChatMessage = {
    id: inserted.id,
    roomCode,
    senderSlot,
    senderName:
      senderMember?.nickname || (senderSlot === 1 ? "Bạn 1" : "Bạn 2"),
    content,
    kind,
    createdAt: inserted.created_at,
  };

  const push = await sendPushForMessage(room.id, message, targetSlot);

  return NextResponse.json({
    message,
    mode: "supabase",
    push,
  });
}

export async function DELETE(req: NextRequest) {
  let body: {
    roomCode?: unknown;
    messageId?: unknown;
    senderSlot?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const roomCode = typeof body.roomCode === "string" ? body.roomCode : "";
  const messageId = typeof body.messageId === "string" ? body.messageId : "";
  if (!isValidRoomCode(roomCode) || !messageId || !isValidSlot(body.senderSlot)) {
    return NextResponse.json({ error: "Thiếu thông tin thu hồi tin." }, { status: 400 });
  }

  if (!isSupabaseServerConfigured()) {
    deleteLocalMessage(roomCode, messageId, body.senderSlot);
    return NextResponse.json({ ok: true, id: messageId, mode: "local" });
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

  const { error } = await supabase
    .from("messages")
    .delete()
    .eq("id", messageId)
    .eq("room_id", room.id)
    .eq("sender_slot", body.senderSlot);

  if (error) {
    return NextResponse.json({ error: "Không thu hồi được tin nhắn." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id: messageId, mode: "supabase" });
}
