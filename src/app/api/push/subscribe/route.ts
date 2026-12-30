import { NextRequest, NextResponse } from "next/server";
import { isSupabaseServerConfigured } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabaseServer";
import { isValidRoomCode, isValidSlot } from "@/lib/types";

interface SubscribeBody {
  roomCode?: unknown;
  memberSlot?: unknown;
  subscription?: {
    endpoint?: unknown;
    keys?: {
      p256dh?: unknown;
      auth?: unknown;
    };
  };
}

export async function POST(req: NextRequest) {
  let body: SubscribeBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const roomCode = typeof body.roomCode === "string" ? body.roomCode : "";
  if (!isValidRoomCode(roomCode) || !isValidSlot(body.memberSlot)) {
    return NextResponse.json({ error: "Thiếu thông tin phòng hoặc thành viên." }, { status: 400 });
  }

  const endpoint = body.subscription?.endpoint;
  const p256dh = body.subscription?.keys?.p256dh;
  const auth = body.subscription?.keys?.auth;
  if (
    typeof endpoint !== "string" ||
    !endpoint.startsWith("https://") ||
    typeof p256dh !== "string" ||
    typeof auth !== "string"
  ) {
    return NextResponse.json({ error: "Push subscription không hợp lệ." }, { status: 400 });
  }

  if (!isSupabaseServerConfigured()) {
    return NextResponse.json({ ok: true, mode: "local" });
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

  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      room_id: room.id,
      member_slot: body.memberSlot,
      endpoint,
      p256dh,
      auth,
      user_agent: req.headers.get("user-agent")?.slice(0, 220) || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "endpoint" },
  );

  if (error) {
    return NextResponse.json({ error: "Không lưu được đăng ký thông báo." }, { status: 500 });
  }

  return NextResponse.json({ ok: true, mode: "supabase" });
}

export async function DELETE(req: NextRequest) {
  let body: { endpoint?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
  }

  const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
  if (!endpoint) {
    return NextResponse.json({ error: "Thiếu endpoint." }, { status: 400 });
  }

  if (!isSupabaseServerConfigured()) {
    return NextResponse.json({ ok: true, mode: "local" });
  }

  const supabase = getSupabaseAdmin()!;
  await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  return NextResponse.json({ ok: true, mode: "supabase" });
}
