import { isValidRoomCode, type MemberSlot, type SavedNotebook } from "./types";

const SHELF_STORAGE_KEY = "bop-notebook-shelf";
const LEGACY_LAST_ROOM_KEY = "bop-last-room";
const MAX_SHELF_ITEMS = 6;

function isSavedNotebook(value: unknown): value is SavedNotebook {
  if (!value || typeof value !== "object") return false;
  const item = value as SavedNotebook;
  return (
    typeof item.code === "string" &&
    isValidRoomCode(item.code) &&
    typeof item.lastVisitedAt === "string"
  );
}

/**
 * Reads saved notebooks from localStorage (max 6).
 * Automatically migrates the legacy single `bop-last-room` key so users never lose
 * their previous notebook after upgrading.
 */
export function readNotebookShelf(): SavedNotebook[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SHELF_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        const clean = parsed.filter(isSavedNotebook).slice(0, MAX_SHELF_ITEMS);
        if (clean.length > 0) return clean;
      }
    }

    const legacy = window.localStorage.getItem(LEGACY_LAST_ROOM_KEY);
    if (legacy && isValidRoomCode(legacy)) {
      const migrated: SavedNotebook[] = [
        { code: legacy, lastVisitedAt: new Date().toISOString() },
      ];
      window.localStorage.setItem(SHELF_STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

/**
 * Adds or updates a notebook on the local shelf, moves it to index 0, and caps at 6.
 */
export function upsertNotebookShelf(entry: {
  code: string;
  friendName?: string;
  myName?: string;
  mySlot?: MemberSlot;
}): SavedNotebook[] {
  if (typeof window === "undefined" || !isValidRoomCode(entry.code)) return [];
  const current = readNotebookShelf();
  const existing = current.find((item) => item.code === entry.code);

  const merged: SavedNotebook = {
    code: entry.code,
    friendName: entry.friendName?.trim() || existing?.friendName,
    myName: entry.myName?.trim() || existing?.myName,
    mySlot: entry.mySlot ?? existing?.mySlot,
    lastVisitedAt: new Date().toISOString(),
  };

  const next = [merged, ...current.filter((item) => item.code !== entry.code)].slice(
    0,
    MAX_SHELF_ITEMS,
  );
  try {
    window.localStorage.setItem(SHELF_STORAGE_KEY, JSON.stringify(next));
    window.localStorage.setItem(LEGACY_LAST_ROOM_KEY, entry.code);
  } catch {
    // ignore storage errors
  }
  return next;
}

/**
 * Hides a notebook from this device's shelf without deleting anything on the server.
 */
export function removeNotebookFromShelf(code: string): SavedNotebook[] {
  if (typeof window === "undefined") return [];
  const next = readNotebookShelf().filter((item) => item.code !== code);
  try {
    window.localStorage.setItem(SHELF_STORAGE_KEY, JSON.stringify(next));
    if (next.length > 0) {
      window.localStorage.setItem(LEGACY_LAST_ROOM_KEY, next[0].code);
    } else {
      window.localStorage.removeItem(LEGACY_LAST_ROOM_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return next;
}

export function formatShelfDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const now = new Date();
    const startOf = (dt: Date) =>
      new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
    const diffDays = Math.round((startOf(now) - startOf(d)) / 86400000);
    if (diffDays <= 0) return "Hôm nay";
    if (diffDays === 1) return "Hôm qua";
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}`;
  } catch {
    return "";
  }
}
