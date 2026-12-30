import crypto from "node:crypto";
import type { KnockEvent, KnockKind, MemberSlot, RoomMember } from "./types";

interface LocalRoomRecord {
  code: string;
  createdAt: string;
  members: Map<MemberSlot, RoomMember>;
  knocks: KnockEvent[];
}

const globalForLocal = globalThis as typeof globalThis & {
  __bopLocalRooms?: Map<string, LocalRoomRecord>;
};

function getStore(): Map<string, LocalRoomRecord> {
  if (!globalForLocal.__bopLocalRooms) {
    globalForLocal.__bopLocalRooms = new Map<string, LocalRoomRecord>();
  }
  return globalForLocal.__bopLocalRooms;
}

export function generateRoomCode(): string {
  const bytes = crypto.randomBytes(6).toString("hex"); // 12 chars
  return `meo-${bytes}`;
}

export function getOrCreateLocalRoom(code: string): LocalRoomRecord {
  const store = getStore();
  let room = store.get(code);
  if (!room) {
    room = {
      code,
      createdAt: new Date().toISOString(),
      members: new Map<MemberSlot, RoomMember>(),
      knocks: [],
    };
    store.set(code, room);
  }
  return room;
}

export function setLocalMember(
  code: string,
  slot: MemberSlot,
  nickname: string,
): RoomMember[] {
  const room = getOrCreateLocalRoom(code);
  room.members.set(slot, {
    slot,
    nickname: nickname.trim().slice(0, 24),
    updatedAt: new Date().toISOString(),
  });
  return Array.from(room.members.values()).sort((a, b) => a.slot - b.slot);
}

export function addLocalKnock(
  code: string,
  senderSlot: MemberSlot,
  kind: KnockKind,
  intensity: number,
  rhythmMs: number[],
): KnockEvent {
  const room = getOrCreateLocalRoom(code);
  const member = room.members.get(senderSlot);
  const knock: KnockEvent = {
    id: crypto.randomUUID(),
    roomCode: code,
    senderSlot,
    senderName: member?.nickname || (senderSlot === 1 ? "Bạn 1" : "Bạn 2"),
    kind,
    intensity,
    rhythmMs,
    createdAt: new Date().toISOString(),
  };
  room.knocks.unshift(knock);
  if (room.knocks.length > 15) {
    room.knocks.length = 15;
  }
  return knock;
}

export function getLocalRoomSnapshot(code: string) {
  const room = getOrCreateLocalRoom(code);
  return {
    code: room.code,
    members: Array.from(room.members.values()).sort((a, b) => a.slot - b.slot),
    recentKnocks: room.knocks.slice(0, 3),
  };
}
