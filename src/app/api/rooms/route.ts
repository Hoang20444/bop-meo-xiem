import { NextResponse } from "next/server";
import { isSupabaseServerConfigured } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabaseServer";
import { generateRoomCode, getOrCreateLocalRoom } from "@/lib/localStore";

export async function POST() {
  const code = generateRoomCode();

  if (!isSupabaseServerConfigured()) {
    getOrCreateLocalRoom(code);
    return NextResponse.json({ code, mode: "local" });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    getOrCreateLocalRoom(code);
    return NextResponse.json({ code, mode: "local" });
  }

  const { error } = await supabase.from("rooms").insert({ code });
  if (error) {
    return NextResponse.json(
      { error: "Không tạo được phòng lúc này. Thử lại nhé!" },
      { status: 500 },
    );
  }

  return NextResponse.json({ code, mode: "supabase" });
}
