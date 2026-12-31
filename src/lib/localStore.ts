import crypto from "node:crypto";
import type { ChatMessage, KnockEvent, KnockKind, MemberSlot, RoomMember } from "./types";

interface LocalRoomRecord {
  code: string;
  createdAt: string;
  members: Map<MemberSlot, RoomMember>;
  knocks: KnockEvent[];
  messages: ChatMessage[];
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
  return String(crypto.randomInt(100000, 1000000));
}

export function hasLocalRoom(code: string): boolean {
  return getStore().has(code);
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
      messages: [],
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
  if (room.knocks.length > 50) {
    room.knocks.length = 50;
  }
  return knock;
}

export function addLocalMessage(
  code: string,
  senderSlot: MemberSlot,
  content: string,
  kind: KnockKind,
): ChatMessage {
  const room = getOrCreateLocalRoom(code);
  const member = room.members.get(senderSlot);
  const msg: ChatMessage = {
    id: crypto.randomUUID(),
    roomCode: code,
    senderSlot,
    senderName: member?.nickname || (senderSlot === 1 ? "Bạn 1" : "Bạn 2"),
    content: content.trim().slice(0, 280),
    kind,
    createdAt: new Date().toISOString(),
  };
  room.messages.unshift(msg);
  if (room.messages.length > 200) {
    room.messages.length = 200;
  }
  return msg;
}

export function deleteLocalMessage(
  code: string,
  messageId: string,
  senderSlot: MemberSlot,
): boolean {
  const room = getOrCreateLocalRoom(code);
  const idx = room.messages.findIndex(
    (m) => m.id === messageId && m.senderSlot === senderSlot,
  );
  if (idx === -1) return false;
  room.messages.splice(idx, 1);
  return true;
}

export function getLocalHistory(code: string, limit = 40, beforeIso?: string | null) {
  const room = getOrCreateLocalRoom(code);
  const beforeMs = beforeIso ? new Date(beforeIso).getTime() : null;
  const filteredMsgs =
    beforeMs !== null && Number.isFinite(beforeMs)
      ? room.messages.filter((m) => new Date(m.createdAt).getTime() < beforeMs)
      : room.messages;
  const filteredKnocks =
    beforeMs !== null && Number.isFinite(beforeMs)
      ? room.knocks.filter((k) => new Date(k.createdAt).getTime() < beforeMs)
      : room.knocks;

  const hasMore = filteredMsgs.length > limit;
  return {
    messages: filteredMsgs.slice(0, limit),
    knocks: filteredKnocks.slice(0, limit),
    hasMore,
  };
}

export function getLocalRoomSnapshot(code: string) {
  const room = getOrCreateLocalRoom(code);
  return {
    code: room.code,
    members: Array.from(room.members.values()).sort((a, b) => a.slot - b.slot),
    recentKnocks: room.knocks.slice(0, 3),
  };
}
