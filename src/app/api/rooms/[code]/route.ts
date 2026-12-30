import { NextRequest, NextResponse } from "next/server";
import { getVapidPublicKey, isSupabaseServerConfigured } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabaseServer";
import { getLocalRoomSnapshot, setLocalMember } from "@/lib/localStore";
import {
  isValidKnockKind,
  isValidRoomCode,
  isValidSlot,
  type KnockEvent,
  type MemberSlot,
  type RoomMember,
  type RoomStatePayload,
} from "@/lib/types";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  if (!isValidRoomCode(code)) {
    return NextResponse.json({ error: "Mã phòng không hợp lệ." }, { status: 400 });
  }

  const vapidPublicKey = getVapidPublicKey();

  if (!isSupabaseServerConfigured()) {
    const snap = getLocalRoomSnapshot(code);
    const payload: RoomStatePayload = {
      code: snap.code,
      mode: "local",
      members: snap.members,
      recentKnocks: snap.recentKnocks,
      vapidPublicKey,
      pushEnabledSlots: [],
    };
    return NextResponse.json(payload);
  }

  const supabase = getSupabaseAdmin()!;
  let { data: room } = await supabase
    .from("rooms")
    .select("id, code")
    .eq("code", code)
    .maybeSingle();

  if (!room) {
    // Lazily create room if someone visits a valid custom/shared code
    const { data: created, error: createErr } = await supabase
      .from("rooms")
      .insert({ code })
      .select("id, code")
      .single();
    if (createErr || !created) {
      return NextResponse.json({ error: "Không tìm thấy phòng." }, { status: 404 });
    }
    room = created;
  }

  const [{ data: memberRows }, { data: knockRows }, { data: pushRows }] = await Promise.all([
    supabase
      .from("room_members")
      .select("slot, nickname, updated_at")
      .eq("room_id", room.id)
      .order("slot", { ascending: true }),
    supabase
      .from("knocks")
      .select("id, sender_slot, kind, intensity, rhythm_ms, created_at")
      .eq("room_id", room.id)
      .order("created_at", { ascending: false })
      .limit(3),
    supabase
      .from("push_subscriptions")
      .select("member_slot")
      .eq("room_id", room.id),
  ]);

  const members: RoomMember[] = (memberRows || []).map((row) => ({
    slot: row.slot as MemberSlot,
    nickname: row.nickname,
    updatedAt: row.updated_at,
  }));

  const nameBySlot = new Map<number, string>(members.map((m) => [m.slot, m.nickname]));

  const recentKnocks: KnockEvent[] = (knockRows || [])
    .filter((k) => isValidKnockKind(k.kind) && isValidSlot(k.sender_slot))
    .map((k) => ({
      id: k.id,
      roomCode: code,
      senderSlot: k.sender_slot as MemberSlot,
      senderName:
        nameBySlot.get(k.sender_slot) || (k.sender_slot === 1 ? "Bạn 1" : "Bạn 2"),
      kind: k.kind,
      intensity: Number(k.intensity ?? 0.35),
      rhythmMs: Array.isArray(k.rhythm_ms) && k.rhythm_ms.length > 0 ? k.rhythm_ms : [0],
      createdAt: k.created_at,
    }));

  const pushEnabledSlots = Array.from(
    new Set((pushRows || []).map((p) => p.member_slot as MemberSlot)),
  );

  const payload: RoomStatePayload = {
    code,
    mode: "supabase",
    members,
    recentKnocks,
    vapidPublicKey,
    pushEnabledSlots,
  };

  return NextResponse.json(payload);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  if (!isValidRoomCode(code)) {
    return NextResponse.json({ error: "Mã phòng không hợp lệ." }, { status: 400 });
  }

  let body: { slot?: unknown; nickname?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  if (!isValidSlot(body.slot)) {
    return NextResponse.json({ error: "Vị trí thành viên không hợp lệ." }, { status: 400 });
  }

  const cleanName = typeof body.nickname === "string" ? body.nickname.trim().slice(0, 24) : "";
  if (!cleanName) {
    return NextResponse.json({ error: "Bạn nhập biệt danh ngắn nhé!" }, { status: 400 });
  }

  if (!isSupabaseServerConfigured()) {
    const members = setLocalMember(code, body.slot, cleanName);
    return NextResponse.json({ members, mode: "local" });
  }

  const supabase = getSupabaseAdmin()!;
  const { data: room } = await supabase
    .from("rooms")
    .select("id")
    .eq("code", code)
    .maybeSingle();

  if (!room) {
    return NextResponse.json({ error: "Không tìm thấy phòng." }, { status: 404 });
  }

  const { error: upsertErr } = await supabase.from("room_members").upsert(
    {
      room_id: room.id,
      slot: body.slot,
      nickname: cleanName,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "room_id,slot" },
  );

  if (upsertErr) {
    return NextResponse.json({ error: "Không lưu được biệt danh." }, { status: 500 });
  }

  const { data: memberRows } = await supabase
    .from("room_members")
    .select("slot, nickname, updated_at")
    .eq("room_id", room.id)
    .order("slot", { ascending: true });

  const members: RoomMember[] = (memberRows || []).map((row) => ({
    slot: row.slot as MemberSlot,
    nickname: row.nickname,
    updatedAt: row.updated_at,
  }));

  return NextResponse.json({ members, mode: "supabase" });
}
