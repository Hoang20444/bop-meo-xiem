"use client";

import { useCallback, useEffect, useRef } from "react";
import type { MutableRefObject } from "react";
import type {
  DrawBroadcastEvent,
  DrawPoint,
  DrawStroke,
  MemberSlot,
} from "@/lib/types";

export interface DrawingCanvasHandle {
  handleRemoteEvent: (ev: DrawBroadcastEvent) => void;
  undoOwn: () => void;
  clearAll: () => void;
  requestSync: () => void;
}

interface DrawingCanvasProps {
  roomCode: string;
  drawMode: boolean;
  mySlot: MemberSlot | null;
  myName: string;
  color: string;
  brushSize: number;
  eraser: boolean;
  controllerRef: MutableRefObject<DrawingCanvasHandle | null>;
  onBroadcast: (ev: DrawBroadcastEvent) => void;
  onStrokeCountsChange?: (counts: { total: number; mine: number }) => void;
  onPartnerDrawing?: (drawing: boolean, senderName?: string) => void;
}

const MAX_STROKES = 80;
const MAX_POINTS_PER_STROKE = 450;
const FLUSH_INTERVAL_MS = 45;
const FLUSH_BATCH_SIZE = 14;
const MIN_POINT_DIST_PX = 2.5;

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function getDrawFrame(W: number, H: number): { cx: number; cy: number; scale: number } {
  return {
    cx: W / 2,
    cy: H / 2,
    scale: Math.max(200, Math.min(W, H * 0.48)),
  };
}

function toDrawPoint(x: number, y: number, W: number, H: number): DrawPoint {
  const { cx, cy, scale } = getDrawFrame(W, H);
  return {
    u: round4((x - cx) / scale),
    v: round4((y - cy) / scale),
  };
}

function fromDrawPoint(pt: DrawPoint, W: number, H: number): { x: number; y: number } {
  const { cx, cy, scale } = getDrawFrame(W, H);
  return {
    x: cx + pt.u * scale,
    y: cy + pt.v * scale,
  };
}

function renderStroke(
  ctx: CanvasRenderingContext2D,
  stroke: DrawStroke,
  W: number,
  H: number,
) {
  const pts = stroke.points;
  if (pts.length === 0) return;

  const { scale } = getDrawFrame(W, H);
  const lineWidth = Math.max(
    1.2,
    stroke.size * (scale / 390) * (stroke.eraser ? 2.4 : 1),
  );

  ctx.save();
  ctx.globalCompositeOperation = stroke.eraser ? "destination-out" : "source-over";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = stroke.eraser ? "#000000" : stroke.color;
  ctx.fillStyle = stroke.eraser ? "#000000" : stroke.color;

  if (pts.length === 1) {
    const p = fromDrawPoint(pts[0], W, H);
    ctx.beginPath();
    ctx.arc(p.x, p.y, lineWidth * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  const p0 = fromDrawPoint(pts[0], W, H);
  ctx.moveTo(p0.x, p0.y);

  for (let i = 1; i < pts.length - 1; i++) {
    const cur = fromDrawPoint(pts[i], W, H);
    const next = fromDrawPoint(pts[i + 1], W, H);
    const midX = (cur.x + next.x) * 0.5;
    const midY = (cur.y + next.y) * 0.5;
    ctx.quadraticCurveTo(cur.x, cur.y, midX, midY);
  }

  const last = fromDrawPoint(pts[pts.length - 1], W, H);
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

function makeStrokeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Full-viewport collaborative sketchbook overlay synced in real time across
 * phone & laptop using a centered uniform aspect-preserving coordinate frame.
 */
export function DrawingCanvas({
  roomCode,
  drawMode,
  mySlot,
  myName,
  color,
  brushSize,
  eraser,
  controllerRef,
  onBroadcast,
  onStrokeCountsChange,
  onPartnerDrawing,
}: DrawingCanvasProps) {
  const storageKey = `bop-drawings-${roomCode}`;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<DrawStroke[]>([]);
  const activeStrokeIdRef = useRef<string | null>(null);
  const lastPixelRef = useRef<{ x: number; y: number } | null>(null);
  const pendingPointsRef = useRef<DrawPoint[]>([]);
  const lastFlushAtRef = useRef(0);
  const saveTimerRef = useRef<number | null>(null);
  const partnerTimerRef = useRef<number | null>(null);

  const mySlotRef = useRef(mySlot);
  const myNameRef = useRef(myName);
  const onBroadcastRef = useRef(onBroadcast);
  const onCountsRef = useRef(onStrokeCountsChange);
  const onPartnerDrawingRef = useRef(onPartnerDrawing);

  mySlotRef.current = mySlot;
  myNameRef.current = myName;
  onBroadcastRef.current = onBroadcast;
  onCountsRef.current = onStrokeCountsChange;
  onPartnerDrawingRef.current = onPartnerDrawing;

  const emitCounts = useCallback(() => {
    const slot = mySlotRef.current;
    const total = strokesRef.current.length;
    const mine =
      slot === null
        ? 0
        : strokesRef.current.filter((st) => st.senderSlot === slot).length;
    onCountsRef.current?.({ total, mine });
  }, []);

  const scheduleSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      try {
        window.localStorage.setItem(
          storageKey,
          JSON.stringify(strokesRef.current.slice(-MAX_STROKES)),
        );
      } catch {
        // ignore quota errors
      }
    }, 300);
  }, [storageKey]);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const W = Math.round(rect.width);
    const H = Math.round(rect.height);
    if (W < 4 || H < 4) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(W * dpr);
    const targetH = Math.round(H * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    for (let i = 0; i < strokesRef.current.length; i++) {
      renderStroke(ctx, strokesRef.current[i], W, H);
    }
    ctx.restore();
  }, []);

  const flushPendingPoints = useCallback((force = false) => {
    const slot = mySlotRef.current;
    const strokeId = activeStrokeIdRef.current;
    const pending = pendingPointsRef.current;
    if (!slot || !strokeId || pending.length === 0) return;

    const now = performance.now();
    if (
      !force &&
      pending.length < FLUSH_BATCH_SIZE &&
      now - lastFlushAtRef.current < FLUSH_INTERVAL_MS
    ) {
      return;
    }
    lastFlushAtRef.current = now;
    const batch = pending.splice(0, pending.length);
    onBroadcastRef.current({
      kind: "stroke_points",
      senderSlot: slot,
      strokeId,
      points: batch,
    });
  }, []);

  const bumpPartnerDrawing = useCallback((senderName?: string, ms = 2200) => {
    onPartnerDrawingRef.current?.(true, senderName);
    if (partnerTimerRef.current !== null) {
      window.clearTimeout(partnerTimerRef.current);
    }
    partnerTimerRef.current = window.setTimeout(() => {
      partnerTimerRef.current = null;
      onPartnerDrawingRef.current?.(false);
    }, ms);
  }, []);

  // Load saved strokes once per room & keep canvas 1:1 on viewport resize/scroll
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          strokesRef.current = parsed
            .filter(
              (s): s is DrawStroke =>
                Boolean(s) &&
                typeof s === "object" &&
                typeof (s as DrawStroke).id === "string" &&
                ((s as DrawStroke).senderSlot === 1 || (s as DrawStroke).senderSlot === 2) &&
                typeof (s as DrawStroke).color === "string" &&
                typeof (s as DrawStroke).size === "number" &&
                Array.isArray((s as DrawStroke).points),
            )
            .slice(-MAX_STROKES);
        }
      }
    } catch {
      // ignore corrupted storage
    }

    redraw();
    emitCounts();

    const onResize = () => {
      redraw();
    };
    const vv = window.visualViewport;
    window.addEventListener("resize", onResize);
    vv?.addEventListener("resize", onResize);
    vv?.addEventListener("scroll", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      vv?.removeEventListener("resize", onResize);
      vv?.removeEventListener("scroll", onResize);
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      if (partnerTimerRef.current !== null) window.clearTimeout(partnerTimerRef.current);
    };
  }, [emitCounts, redraw, storageKey]);

  // Recompute `mine` count once user selects their seat
  useEffect(() => {
    emitCounts();
  }, [emitCounts, mySlot]);

  // Expose imperative controller for realtime sync & toolbar actions
  useEffect(() => {
    controllerRef.current = {
      handleRemoteEvent: (ev: DrawBroadcastEvent) => {
        const slot = mySlotRef.current;
        if (slot !== null && ev.senderSlot === slot) return;

        switch (ev.kind) {
          case "stroke_start": {
            if (strokesRef.current.some((s) => s.id === ev.stroke.id)) return;
            strokesRef.current.push({
              ...ev.stroke,
              points: [...ev.stroke.points],
            });
            if (strokesRef.current.length > MAX_STROKES) {
              strokesRef.current.splice(0, strokesRef.current.length - MAX_STROKES);
            }
            redraw();
            emitCounts();
            scheduleSave();
            bumpPartnerDrawing(ev.senderName, 2200);
            break;
          }
          case "stroke_points": {
            const target = strokesRef.current.find((s) => s.id === ev.strokeId);
            if (!target || !Array.isArray(ev.points) || ev.points.length === 0) return;
            target.points.push(...ev.points);
            redraw();
            bumpPartnerDrawing(undefined, 2200);
            break;
          }
          case "stroke_end": {
            scheduleSave();
            if (partnerTimerRef.current !== null) {
              window.clearTimeout(partnerTimerRef.current);
            }
            partnerTimerRef.current = window.setTimeout(() => {
              partnerTimerRef.current = null;
              onPartnerDrawingRef.current?.(false);
            }, 350);
            break;
          }
          case "undo": {
            const idx = strokesRef.current.findIndex((s) => s.id === ev.strokeId);
            if (idx === -1) return;
            strokesRef.current.splice(idx, 1);
            redraw();
            emitCounts();
            scheduleSave();
            break;
          }
          case "clear": {
            strokesRef.current = [];
            redraw();
            emitCounts();
            scheduleSave();
            break;
          }
          case "sync_request": {
            if (slot !== null && strokesRef.current.length > 0) {
              onBroadcastRef.current({
                kind: "sync_state",
                senderSlot: slot,
                strokes: strokesRef.current.slice(-MAX_STROKES),
              });
            }
            break;
          }
          case "sync_state": {
            if (!Array.isArray(ev.strokes) || ev.strokes.length === 0) return;
            const seen = new Set(strokesRef.current.map((s) => s.id));
            let changed = false;
            for (const incoming of ev.strokes) {
              if (!incoming?.id || seen.has(incoming.id)) continue;
              seen.add(incoming.id);
              strokesRef.current.push(incoming);
              changed = true;
            }
            if (changed) {
              if (strokesRef.current.length > MAX_STROKES) {
                strokesRef.current.splice(0, strokesRef.current.length - MAX_STROKES);
              }
              redraw();
              emitCounts();
              scheduleSave();
            }
            break;
          }
        }
      },
      undoOwn: () => {
        const slot = mySlotRef.current;
        if (slot === null) return;
        for (let i = strokesRef.current.length - 1; i >= 0; i--) {
          if (strokesRef.current[i].senderSlot === slot) {
            const removed = strokesRef.current.splice(i, 1)[0];
            redraw();
            emitCounts();
            scheduleSave();
            onBroadcastRef.current({
              kind: "undo",
              senderSlot: slot,
              strokeId: removed.id,
            });
            break;
          }
        }
      },
      clearAll: () => {
        const slot = mySlotRef.current;
        if (slot === null) return;
        strokesRef.current = [];
        redraw();
        emitCounts();
        scheduleSave();
        onBroadcastRef.current({
          kind: "clear",
          senderSlot: slot,
          senderName: myNameRef.current || "Bạn ấy",
        });
      },
      requestSync: () => {
        const slot = mySlotRef.current;
        if (slot === null) return;
        onBroadcastRef.current({
          kind: "sync_request",
          senderSlot: slot,
        });
      },
    };
    return () => {
      controllerRef.current = null;
    };
  }, [bumpPartnerDrawing, controllerRef, emitCounts, redraw, scheduleSave]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawMode || mySlotRef.current === null) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const W = Math.round(rect.width);
    const H = Math.round(rect.height);
    if (W < 4 || H < 4) return;

    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const firstPt = toDrawPoint(px, py, W, H);
    const slot = mySlotRef.current;
    const stroke: DrawStroke = {
      id: makeStrokeId(),
      senderSlot: slot,
      color,
      size: brushSize,
      eraser: eraser || undefined,
      points: [firstPt],
    };

    activeStrokeIdRef.current = stroke.id;
    lastPixelRef.current = { x: px, y: py };
    pendingPointsRef.current = [];
    lastFlushAtRef.current = performance.now();

    strokesRef.current.push(stroke);
    if (strokesRef.current.length > MAX_STROKES) {
      strokesRef.current.splice(0, strokesRef.current.length - MAX_STROKES);
    }
    redraw();
    emitCounts();

    onBroadcastRef.current({
      kind: "stroke_start",
      senderSlot: slot,
      senderName: myNameRef.current || "Bạn ấy",
      stroke,
    });

    const onMove = (ev: PointerEvent) => {
      const activeId = activeStrokeIdRef.current;
      if (!activeId || mySlotRef.current === null) return;
      const curRect = canvas.getBoundingClientRect();
      const curW = Math.round(curRect.width);
      const curH = Math.round(curRect.height);
      const x = ev.clientX - curRect.left;
      const y = ev.clientY - curRect.top;
      const prevPx = lastPixelRef.current;
      if (prevPx && Math.hypot(x - prevPx.x, y - prevPx.y) < MIN_POINT_DIST_PX) {
        return;
      }

      const activeStroke = strokesRef.current.find((s) => s.id === activeId);
      if (!activeStroke) return;

      const pt = toDrawPoint(x, y, curW, curH);
      lastPixelRef.current = { x, y };

      if (activeStroke.points.length >= MAX_POINTS_PER_STROKE) {
        flushPendingPoints(true);
        const curSlot = mySlotRef.current;
        onBroadcastRef.current({
          kind: "stroke_end",
          senderSlot: curSlot,
          strokeId: activeId,
        });
        const prevLast = activeStroke.points[activeStroke.points.length - 1];
        const nextStroke: DrawStroke = {
          id: makeStrokeId(),
          senderSlot: curSlot,
          color: activeStroke.color,
          size: activeStroke.size,
          eraser: activeStroke.eraser,
          points: [prevLast, pt],
        };
        activeStrokeIdRef.current = nextStroke.id;
        strokesRef.current.push(nextStroke);
        if (strokesRef.current.length > MAX_STROKES) {
          strokesRef.current.splice(0, strokesRef.current.length - MAX_STROKES);
        }
        redraw();
        emitCounts();
        onBroadcastRef.current({
          kind: "stroke_start",
          senderSlot: curSlot,
          senderName: myNameRef.current || "Bạn ấy",
          stroke: nextStroke,
        });
        lastFlushAtRef.current = performance.now();
        return;
      }

      activeStroke.points.push(pt);
      pendingPointsRef.current.push(pt);
      redraw();
      flushPendingPoints(false);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);

      const finishedId = activeStrokeIdRef.current;
      if (finishedId && mySlotRef.current !== null) {
        flushPendingPoints(true);
        onBroadcastRef.current({
          kind: "stroke_end",
          senderSlot: mySlotRef.current,
          strokeId: finishedId,
        });
      }
      activeStrokeIdRef.current = null;
      lastPixelRef.current = null;
      scheduleSave();
      emitCounts();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  return (
    <div
      className={`fixed left-0 right-0 overflow-hidden ${
        drawMode ? "z-[25] pointer-events-auto" : "z-[15] pointer-events-none"
      }`}
      style={{
        top: "var(--vv-offset-top, 0px)",
        height: "var(--vv-height, 100dvh)",
      }}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        aria-label={drawMode ? "Bảng vẽ chung toàn màn hình" : undefined}
        aria-hidden={!drawMode}
        className={`absolute inset-0 h-full w-full ${
          drawMode ? "cursor-crosshair touch-none no-select" : "pointer-events-none"
        }`}
      />
    </div>
  );
}
