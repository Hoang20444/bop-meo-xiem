import { NextResponse } from "next/server";
import { isSupabaseServerConfigured } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabaseServer";
import {
  generateRoomCode,
  getOrCreateLocalRoom,
  hasLocalRoom,
} from "@/lib/localStore";

const MAX_CODE_ATTEMPTS = 8;

export async function POST() {
  if (!isSupabaseServerConfigured()) {
    let code = generateRoomCode();
    for (let i = 0; i < MAX_CODE_ATTEMPTS && hasLocalRoom(code); i++) {
      code = generateRoomCode();
    }
    getOrCreateLocalRoom(code);
    return NextResponse.json({ code, mode: "local" });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    let code = generateRoomCode();
    for (let i = 0; i < MAX_CODE_ATTEMPTS && hasLocalRoom(code); i++) {
      code = generateRoomCode();
    }
    getOrCreateLocalRoom(code);
    return NextResponse.json({ code, mode: "local" });
  }

  for (let i = 0; i < MAX_CODE_ATTEMPTS; i++) {
    const code = generateRoomCode();
    const { error } = await supabase.from("rooms").insert({ code });
    if (!error) {
      return NextResponse.json({ code, mode: "supabase" });
    }
    if (error.code === "23505") {
      continue;
    }
    return NextResponse.json(
      { error: "Không tạo được phòng lúc này. Thử lại nhé!" },
      { status: 500 },
    );
  }

  return NextResponse.json(
    { error: "Không tạo được mã phòng mới. Thử lại nhé!" },
    { status: 500 },
  );
}
