"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { MutableRefObject, RefObject } from "react";
import { soundEngine } from "@/lib/soundEngine";
import type { CatDragEvent, CatDragPhase } from "@/lib/types";

export type SpriteName =
  | "idle_open"
  | "idle_blink"
  | "bongo_left"
  | "bongo_right"
  | "bongo_both"
  | "walk_1"
  | "walk_2"
  | "peek_edge"
  | "laugh_happy"
  | "shy_blush"
  | "angry_pout"
  | "surprised"
  | "sleep_loaf"
  | "hold_heart"
  | "roll_play"
  | "confused_tilt"
  | "water_flower"
  | "flower_friend";

type FaceName =
  | "face_neutral"
  | "face_half_blink"
  | "face_blink"
  | "face_happy_squint"
  | "face_laugh_open"
  | "face_surprised"
  | "face_wink"
  | "face_sleepy"
  | "face_grumpy"
  | "face_shy"
  | "face_pickup"
  | "face_falling"
  | "face_dizzy"
  | "face_land_squish";

type RigPartName =
  | "tail"
  | "body_base"
  | "head_base"
  | "paw_left"
  | "paw_right"
  | "prop_heart"
  | "prop_flower_pot"
  | "prop_watering_can";

type RigAssetKey = RigPartName | FaceName | "fallback_idle";

const RIG_ASSET_URLS: Record<RigAssetKey, string> = {
  tail: "/assets/cat/rig/tail.png",
  body_base: "/assets/cat/rig/body_base.png",
  head_base: "/assets/cat/rig/head_base.png",
  paw_left: "/assets/cat/rig/paw_left.png",
  paw_right: "/assets/cat/rig/paw_right.png",
  prop_heart: "/assets/cat/rig/prop_heart.png",
  prop_flower_pot: "/assets/cat/rig/prop_flower_pot.png",
  prop_watering_can: "/assets/cat/rig/prop_watering_can.png",
  face_neutral: "/assets/cat/rig/face_neutral.png",
  face_half_blink: "/assets/cat/rig/face_half_blink.png",
  face_blink: "/assets/cat/rig/face_blink.png",
  face_happy_squint: "/assets/cat/rig/face_happy_squint.png",
  face_laugh_open: "/assets/cat/rig/face_laugh_open.png",
  face_surprised: "/assets/cat/rig/face_surprised.png",
  face_wink: "/assets/cat/rig/face_wink.png",
  face_sleepy: "/assets/cat/rig/face_sleepy.png",
  face_grumpy: "/assets/cat/rig/face_grumpy.png",
  face_shy: "/assets/cat/rig/face_shy.png",
  face_pickup: "/assets/cat/rig/face_pickup.png",
  face_falling: "/assets/cat/rig/face_falling.png",
  face_dizzy: "/assets/cat/rig/face_dizzy.png",
  face_land_squish: "/assets/cat/rig/face_land_squish.png",
  fallback_idle: "/assets/cat/idle_open.png",
};

const TURN_ANGLES = [
  0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165,
  180, 195, 210, 225, 240, 255, 270, 285, 300, 315, 330, 345,
] as const;

// Verified pivots on normalized 320x320 rig & turnaround canvases
const RIG_SIZE = 320;
const BASELINE_Y = 294;
const PIVOT_HEAD = { x: 148, y: 196 };
const PIVOT_TAIL = { x: 220, y: 248 };
const PIVOT_LPAW = { x: 98, y: 224 };
const PIVOT_RPAW = { x: 198, y: 224 };

export type CatBehaviorEvent =
  | "arrived"
  | "peek"
  | "back"
  | "heart"
  | "garden"
  | "sleep"
  | "pickup"
  | "drop"
  | "drop_dizzy";

export interface CatSpeechBubble {
  text: string;
  accentHex?: string;
  subtext?: string;
  id: number;
  queueCount?: number;
}

export interface CatActionSignal {
  token: number;
  kind:
  | "tap_left"
  | "tap_right"
  | "tap_both"
  | "come_home_type_left"
  | "come_home_type_right"
  | "send_message"
  | "incoming"
  | "heart"
  | "happy"
  | "surprised"
  | "angry"
  | "shy"
  | "sleep";
  intensity?: number;
}

interface ObstacleRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  type: "heart" | "star" | "ring" | "zzz" | "drop" | "dust";
  color: string;
  rot: number;
}

type BehaviorMode =
  | "idle"
  | "walk_to"
  | "peek_walk_off"
  | "peek_pause"
  | "peek_in"
  | "peek_hold"
  | "peek_out"
  | "peek_return"
  | "heart_fall"
  | "heart_catch"
  | "heart_hug"
  | "heart_toss"
  | "pot_sprout"
  | "walk_to_pot"
  | "water_pour"
  | "garden_cheer"
  | "garden_fade"
  | "drowsy"
  | "sleep_settle"
  | "wake_stretch"
  | "wave_hello"
  | "curious_tilt"
  | "admire_back"
  | "sit_angle"
  | "happy_twirl";

export interface CatDragSyncPayload {
  phase: CatDragPhase;
  nx: number;
  ny: number;
  nvx: number;
  dizzy?: boolean;
  ts: number;
}

interface CanvasBongoCatProps {
  /** External trigger when user taps BoopButton or receives a knock */
  signal?: CatActionSignal | null;
  /** 0..1 while user holds down the giant BoopButton */
  chargeProgress: number;
  /** True while user is actively holding down the BoopButton */
  isCharging: boolean;
  /** Optional comic speech bubble shown right above the cat */
  bubble?: CatSpeechBubble | null;
  /** Callback when user taps/pets cat head or interacts directly */
  onPet?: () => void;
  /** Callback when user pokes cat cheek/belly/tail */
  onFunnyPoke?: (zone: "cheek" | "belly" | "tail") => void;
  /** Enable keyboard Bongo-Cat slapping on laptop */
  keyboardEnabled?: boolean;
  /** Enable compact inline cover mode (disables roaming) */
  compact?: boolean;
  /** Enable full-viewport 2D (X, Y) roaming that avoids [data-cat-obstacle] elements */
  fullScreen?: boolean;
  /** Optional DOM anchor for the cat's home Bongo perch above the Boop button */
  perchRef?: RefObject<HTMLDivElement | null>;
  /** Lightweight notification when the cat enters a cute autonomous moment */
  onBehaviorEvent?: (event: CatBehaviorEvent) => void;
  /** True while partner is actively typing a chat message */
  isPartnerTyping?: boolean;
  /** Optional click handler on the cat's speech bubble */
  onBubbleClick?: () => void;
  /** Throttled live drag sync callback (normalized viewport coordinates) */
  onDragSync?: (payload: CatDragSyncPayload) => void;
  /** Ref populated with a direct handler for incoming remote drag events (bypasses React state) */
  remoteDragHandlerRef?: MutableRefObject<((ev: CatDragEvent) => void) | null>;
  /** Called locally when a remote partner's dropped cat touches down */
  onRemoteDropLanded?: (dizzy: boolean, senderName: string) => void;
}

const DEG = Math.PI / 180;
const IDLE_SLEEP_MS = 65000;
const FACE_XFADE_SEC = 0.11;
const OBSTACLE_PAD = 10;

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function computeCatSize(
  W: number,
  H: number,
  fullScreen: boolean,
  compact: boolean,
): number {
  if (fullScreen) return Math.max(92, Math.min(156, Math.min(W * 0.31, H * 0.22)));
  if (compact) return Math.min(156, H - 14);
  return Math.min(176, H - 22);
}

function toNormalizedDrag(
  x: number,
  y: number,
  vx: number,
  W: number,
  H: number,
): { nx: number; ny: number; nvx: number } {
  return {
    nx: clamp((x - 40) / Math.max(1, W - 80), 0, 1),
    ny: clamp((y - 96) / Math.max(1, H - 108), 0, 1),
    nvx: clamp(vx / Math.max(320, W), -3, 3),
  };
}

function fromNormalizedDrag(
  nx: number,
  ny: number,
  nvx: number,
  W: number,
  H: number,
): { x: number; y: number; vx: number } {
  return {
    x: 40 + clamp(nx, 0, 1) * Math.max(0, W - 80),
    y: 96 + clamp(ny, 0, 1) * Math.max(0, H - 108),
    vx: clamp(nvx * Math.max(320, W), -950, 950),
  };
}

function normDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

function shortestDeltaDeg(a: number, b: number): number {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

function rectsOverlap(
  aL: number,
  aT: number,
  aR: number,
  aB: number,
  b: ObstacleRect,
  pad = 0,
): boolean {
  return aL < b.right + pad && aR > b.left - pad && aT < b.bottom + pad && aB > b.top - pad;
}

/** Check if placing the cat's feet at (x, y) clears viewport bounds and all interactive obstacles */
function isSpotSafe(
  x: number,
  y: number,
  catSize: number,
  W: number,
  H: number,
  obstacles: ObstacleRect[],
): boolean {
  const halfW = catSize * 0.34;
  const bodyH = catSize * 0.72;
  if (x - halfW < 8 || x + halfW > W - 8) return false;
  if (y - bodyH < 10 || y > H - 10) return false;
  for (let i = 0; i < obstacles.length; i++) {
    if (rectsOverlap(x - halfW, y - bodyH, x + halfW, y + 4, obstacles[i], OBSTACLE_PAD)) {
      return false;
    }
  }
  return true;
}

function findNearestSafeSpot(
  x: number,
  y: number,
  catSize: number,
  W: number,
  H: number,
  obstacles: ObstacleRect[],
  homeX: number,
  homeY: number,
): { x: number; y: number } {
  const cx = Math.max(catSize * 0.36, Math.min(W - catSize * 0.36, x));
  const cy = Math.max(catSize * 0.78, Math.min(H - 12, y));
  if (isSpotSafe(cx, cy, catSize, W, H, obstacles)) return { x: cx, y: cy };

  for (let r = 24; r <= 280; r += 26) {
    for (let a = 0; a < 12; a++) {
      const ang = (a * Math.PI * 2) / 12;
      const tx = cx + Math.cos(ang) * r;
      const ty = cy + Math.sin(ang) * r;
      if (isSpotSafe(tx, ty, catSize, W, H, obstacles)) {
        return { x: tx, y: ty };
      }
    }
  }
  return { x: homeX, y: homeY };
}

function pickSafeWaypoint(
  curX: number,
  curY: number,
  catSize: number,
  W: number,
  H: number,
  obstacles: ObstacleRect[],
  homeX: number,
  homeY: number,
): { x: number; y: number } {
  const candidates: { x: number; y: number }[] = [];
  // Sample broad screen grid so the kitten visits top corners, left/right wings, and lower walkways!
  const cols = 6;
  const rows = 5;
  const minX = catSize * 0.42;
  const maxX = Math.max(minX + 10, W - catSize * 0.42);
  const minY = catSize * 0.80;
  const maxY = Math.max(minY + 10, H - 18);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const fx = (c + 0.5) / cols + (Math.random() - 0.5) * 0.1;
      const fy = (r + 0.5) / rows + (Math.random() - 0.5) * 0.1;
      const tx = minX + Math.max(0, Math.min(1, fx)) * (maxX - minX);
      const ty = minY + Math.max(0, Math.min(1, fy)) * (maxY - minY);
      if (isSpotSafe(tx, ty, catSize, W, H, obstacles)) {
        candidates.push({ x: tx, y: ty });
      }
    }
  }

  // Always include a few playful random darts + home perch
  for (let i = 0; i < 10; i++) {
    const tx = minX + Math.random() * (maxX - minX);
    const ty = minY + Math.random() * (maxY - minY);
    if (isSpotSafe(tx, ty, catSize, W, H, obstacles)) {
      candidates.push({ x: tx, y: ty });
    }
  }

  const far = candidates.filter((pt) => Math.hypot(pt.x - curX, pt.y - curY) > 130);
  if (far.length > 0) {
    return far[Math.floor(Math.random() * far.length)];
  }
  const mid = candidates.filter((pt) => Math.hypot(pt.x - curX, pt.y - curY) > 75);
  if (mid.length > 0) {
    return mid[Math.floor(Math.random() * mid.length)];
  }
  if (candidates.length > 0) {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
  return { x: homeX, y: homeY };
}

/**
 * 60fps True 360° Full-Screen Living Cat Engine.
 * - In `fullScreen` mode: roams freely in 2D (X, Y) across the entire viewport
 *   while avoiding every `[data-cat-obstacle]` button/panel, using a tight
 *   pass-through hitbox so clicks anywhere else hit UI buttons unobstructed.
 * - In `compact` mode: stays neatly inside its inline container (landing page).
 */
export function CanvasBongoCat({
  signal,
  chargeProgress,
  isCharging,
  bubble,
  onPet,
  onFunnyPoke,
  keyboardEnabled = true,
  compact = false,
  fullScreen = false,
  perchRef,
  onBehaviorEvent,
  isPartnerTyping = false,
  onBubbleClick,
  onDragSync,
  remoteDragHandlerRef,
  onRemoteDropLanded,
}: CanvasBongoCatProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitBoxRef = useRef<HTMLDivElement | null>(null);
  const bubbleWrapRef = useRef<HTMLDivElement | null>(null);
  const bubbleTailRef = useRef<HTMLSpanElement | null>(null);

  const assetsRef = useRef<Partial<Record<RigAssetKey, HTMLImageElement>>>({});
  const turnRef = useRef<(HTMLImageElement | undefined)[]>(new Array(24));
  const walkRRef = useRef<(HTMLImageElement | undefined)[]>(new Array(12));
  const walkLRef = useRef<(HTMLImageElement | undefined)[]>(new Array(12));
  const obstaclesRef = useRef<ObstacleRect[]>([]);
  const lastObstacleScanRef = useRef(0);
  const lastStageHRef = useRef(0);

  const isChargingRef = useRef(isCharging);
  const chargeRef = useRef(chargeProgress);
  const interactiveRef = useRef(keyboardEnabled);
  const behaviorEventRef = useRef(onBehaviorEvent);
  const partnerTypingRef = useRef(isPartnerTyping);
  const dragSyncRef = useRef(onDragSync);
  const remoteDropLandedRef = useRef(onRemoteDropLanded);

  isChargingRef.current = isCharging;
  chargeRef.current = chargeProgress;
  interactiveRef.current = keyboardEnabled;
  behaviorEventRef.current = onBehaviorEvent;
  partnerTypingRef.current = isPartnerTyping;
  dragSyncRef.current = onDragSync;
  remoteDropLandedRef.current = onRemoteDropLanded;

  const simRef = useRef({
    initializedPos: false,
    mode: "idle" as BehaviorMode,
    modeStartedAt: 0,
    modeEndAt: 0,
    nextBehaviorAt: 0,
    lastInteractAt: 0,
    escapingObstacle: false,

    // Screen/container coordinates of the kitten's feet!
    posX: 160,
    posY: 180,
    homeX: 160,
    homeY: 180,
    targetX: 160,
    targetY: 180,
    vx: 0,
    vy: 0,

    // True 360° yaw rotation (0=front, 90=right, 180=back, 270=left)
    yawDeg: 0,
    yawTargetDeg: 0,
    twirlRemainingDeg: 0,
    walkFramePhase: 0,
    lastWalkStepIdx: 0,
    wasFrontRig: true,
    peekSide: "left" as "left" | "right",
    peekSlide: 0,
    peekY: 220,

    // Front-rig squash/stretch, head, tail & paw springs
    scaleX: 1,
    scaleY: 1,
    bodyTilt: 0,
    hopY: 0,
    hopVy: 0,
    headTilt: 0,
    headTiltTarget: 0,
    headDropY: 0,
    headDropTarget: 0,
    tailAngle: 0,
    tailImpulse: 0,
    leftPawAngle: 0,
    leftPawLiftY: 0,
    leftPawSlapTimer: 0,
    rightPawAngle: 0,
    rightPawLiftY: 0,
    rightPawSlapTimer: 0,
    leftKeyDepress: 0,
    rightKeyDepress: 0,
    deskAlpha: 1,

    // Expressions & 3-stage blinking
    baseFace: "face_neutral" as FaceName,
    activeFace: "face_neutral" as FaceName,
    prevFace: "face_neutral" as FaceName,
    faceBlend: 1,
    faceOverride: null as FaceName | null,
    faceOverrideUntil: 0,
    blinkPhase: 0,
    blinkTimer: 0,
    nextBlinkAt: 0,
    sleepSettle: 0,

    // Props (world-space coordinates in px)
    heartMode: "none" as "none" | "falling" | "hug" | "tossing",
    heartX: 160,
    heartY: 60,
    heartScale: 0,
    heartAlpha: 0,
    heartRot: 0,
    heartAge: 0,

    potSide: -1 as -1 | 1,
    potX: 100,
    potY: 180,
    potScale: 0,
    potSway: 0,
    canAlpha: 0,
    canTilt: 0,
    canLift: 0,
    waterDropTimer: 0,
    waterSfxTimer: 0,

    // Pointer look-at (world-space coords)
    pointerX: 0,
    pointerY: 0,
    hasPointer: false,
    nextPaw: "left" as "left" | "right",

    // Dragging & drop physics (Shimeji-style lift, pendulum swing & landing bounce)
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragBaseX: 0,
    dragBaseY: 0,
    dragLift: 0,
    dragSwingAngle: 0,
    dragSwingVel: 0,
    dragLastX: 0,
    dragLastTime: 0,
    dragVx: 0,
    dropLandingPending: false,
    dropGlideVx: 0,
    dragTrailTimer: 0,
    dragPeakSpeed: 0,
    dragDizzyUntil: 0,
    postDropDizzyUntil: 0,

    // Synchronized remote drag state (zero React re-renders)
    remoteDragging: false,
    remoteDragUpdatedAt: 0,
    remoteDragLastTs: 0,
    remoteDragSenderSlot: 0,
    remoteDragSenderName: "",
    remoteTargetX: 160,
    remoteTargetY: 180,
    remoteDropActive: false,
    remoteDropDizzy: false,
    remoteDropTargetX: 160,
    remoteDropTargetY: 180,
    dragSyncLastSentAt: 0,
    dragSyncLastNx: -1,
    dragSyncLastNy: -1,

    particles: [] as Particle[],
    reducedMotion: false,
  });

  const getStageMetrics = useCallback(() => {
    if (fullScreen && typeof window !== "undefined") {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (rect && rect.width > 10 && rect.height > 10) {
        return {
          left: rect.left,
          top: rect.top,
          W: Math.round(rect.width),
          H: Math.round(rect.height),
        };
      }
      const vv = window.visualViewport;
      return {
        left: 0,
        top: vv ? vv.offsetTop : 0,
        W: Math.round(vv ? vv.width : window.innerWidth),
        H: Math.round(vv ? vv.height : window.innerHeight),
      };
    }
    const rect = containerRef.current?.getBoundingClientRect();
    return {
      left: rect?.left || 0,
      top: rect?.top || 0,
      W: Math.max(220, Math.round(rect?.width || 320)),
      H: Math.max(170, Math.round(rect?.height || 208)),
    };
  }, [fullScreen]);

  // Measure live DOM obstacles & home perch (throttled ~600ms + resize)
  const measureEnvironment = (force = false) => {
    const now = performance.now();
    if (!force && now - lastObstacleScanRef.current < 580) return;
    lastObstacleScanRef.current = now;

    const { left: stageL, top: stageT, W, H } = getStageMetrics();

    if (fullScreen && typeof window !== "undefined") {
      const els = document.querySelectorAll("[data-cat-obstacle]");
      const rects: ObstacleRect[] = [];
      els.forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > 4 && r.height > 4) {
          rects.push({
            left: r.left - stageL,
            top: r.top - stageT,
            right: r.right - stageL,
            bottom: r.bottom - stageT,
          });
        }
      });
      obstaclesRef.current = rects;

      const perchEl = perchRef?.current;
      if (perchEl) {
        const pr = perchEl.getBoundingClientRect();
        simRef.current.homeX = pr.left - stageL + pr.width / 2;
        simRef.current.homeY = pr.bottom - stageT - 8;
      } else {
        simRef.current.homeX = W / 2;
        simRef.current.homeY = H * 0.44;
      }
    } else {
      obstaclesRef.current = [];
      simRef.current.homeX = W / 2;
      simRef.current.homeY = H - 14;
    }
  };

  const positionFullScreenBubble = (
    W: number,
    H: number,
    catSize: number,
    drawX: number,
    drawY: number,
    isPeeking: boolean,
  ) => {
    const el = bubbleWrapRef.current;
    if (!el) return;
    const s = simRef.current;
    const bw = Math.min(W - 24, el.offsetWidth || 140);
    const bh = el.offsetHeight || 44;
    const halfW = bw / 2;
    const edgePad = 12;
    const rawX = isPeeking ? (s.peekSide === "left" ? 86 : W - 86) : drawX;
    const bx = clamp(
      rawX,
      Math.min(W / 2, halfW + edgePad),
      Math.max(W / 2, W - halfW - edgePad),
    );
    const rawBy = (isPeeking ? s.peekY : drawY - s.dragLift + s.hopY) - catSize * 0.94;
    const by = clamp(rawBy, bh + 10, Math.max(bh + 10, H - 12));
    el.style.transform = `translate3d(${Math.round(bx)}px, ${Math.round(by)}px, 0) translate(-50%, -100%)`;

    if (bubbleTailRef.current) {
      const maxShift = Math.max(0, halfW - 20);
      const tailShift = clamp(rawX - bx, -maxShift, maxShift);
      bubbleTailRef.current.style.transform = `translateX(calc(-50% + ${Math.round(tailShift)}px)) rotate(45deg)`;
    }
  };

  useLayoutEffect(() => {
    if (!fullScreen || !bubble) return;
    const s = simRef.current;
    const { W, H } = getStageMetrics();
    const catSize = computeCatSize(W, H, fullScreen, compact);
    const isPeeking =
      s.mode === "peek_pause" ||
      s.mode === "peek_in" ||
      s.mode === "peek_hold" ||
      s.mode === "peek_out";
    positionFullScreenBubble(W, H, catSize, s.posX, s.posY, isPeeking);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bubble?.id, fullScreen]);

  // Preload 18 front-rig layers + 24 turnaround angles + 24 4-legged walk frames
  useEffect(() => {
    let active = true;
    for (const key of Object.keys(RIG_ASSET_URLS) as RigAssetKey[]) {
      const img = new Image();
      img.decoding = "async";
      img.src = RIG_ASSET_URLS[key];
      img.onload = () => {
        if (active) assetsRef.current[key] = img;
      };
    }
    TURN_ANGLES.forEach((deg, idx) => {
      const img = new Image();
      img.decoding = "async";
      img.src = `/assets/cat/turnaround/turn_${String(deg).padStart(3, "0")}.png`;
      img.onload = () => {
        if (active) turnRef.current[idx] = img;
      };
    });
    for (let i = 0; i < 12; i++) {
      const ir = new Image();
      ir.decoding = "async";
      ir.src = `/assets/cat/turnaround/walk_r_${i}.png`;
      ir.onload = () => {
        if (active) walkRRef.current[i] = ir;
      };
      const il = new Image();
      il.decoding = "async";
      il.src = `/assets/cat/turnaround/walk_l_${i}.png`;
      il.onload = () => {
        if (active) walkLRef.current[i] = il;
      };
    }
    const now = performance.now();
    simRef.current.lastInteractAt = now;
    simRef.current.nextBlinkAt = now + 2200;
    simRef.current.nextBehaviorAt = now + 4000;

    const onResize = () => {
      measureEnvironment(true);
      const s = simRef.current;
      if (fullScreen && s.initializedPos) {
        const { W, H } = getStageMetrics();
        const catSize = computeCatSize(W, H, fullScreen, compact);
        const safe = findNearestSafeSpot(
          s.posX,
          s.posY,
          catSize,
          W,
          H,
          obstaclesRef.current,
          s.homeX,
          s.homeY,
        );
        s.posX = safe.x;
        s.posY = safe.y;
        s.targetX = safe.x;
        s.targetY = safe.y;
      }
    };
    const vv = window.visualViewport;
    window.addEventListener("resize", onResize);
    vv?.addEventListener("resize", onResize);
    vv?.addEventListener("scroll", onResize);
    return () => {
      active = false;
      window.removeEventListener("resize", onResize);
      vv?.removeEventListener("resize", onResize);
      vv?.removeEventListener("scroll", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullScreen]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    simRef.current.reducedMotion = mq.matches;
    const onChange = (e: MediaQueryListEvent) => {
      simRef.current.reducedMotion = e.matches;
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const setFace = (face: FaceName, overrideMs = 0) => {
    const s = simRef.current;
    const now = performance.now();
    if (overrideMs > 0) {
      s.faceOverride = face;
      s.faceOverrideUntil = now + overrideMs;
    } else {
      s.baseFace = face;
      if (now >= s.faceOverrideUntil) s.faceOverride = null;
    }
  };

  const spawnParticles = (
    type: Particle["type"],
    count: number,
    worldX: number,
    worldY: number,
    color?: string,
  ) => {
    const s = simRef.current;
    for (let i = 0; i < count; i++) {
      if (s.particles.length >= 76) s.particles.shift();
      if (type === "drop") {
        s.particles.push({
          x: worldX + (Math.random() - 0.5) * 6,
          y: worldY + (Math.random() - 0.5) * 4,
          vx: -28 - Math.random() * 24,
          vy: 28 + Math.random() * 34,
          life: 0,
          maxLife: 0.48 + Math.random() * 0.16,
          size: 3.4 + Math.random() * 1.4,
          type,
          color: "#83D2E8",
          rot: 0,
        });
        continue;
      }
      if (type === "dust") {
        s.particles.push({
          x: worldX + (Math.random() - 0.5) * 14,
          y: worldY,
          vx: (Math.random() - 0.5) * 28,
          vy: -12 - Math.random() * 16,
          life: 0,
          maxLife: 0.36 + Math.random() * 0.14,
          size: 3.8 + Math.random() * 2.2,
          type,
          color: "rgba(182, 160, 140, 0.55)",
          rot: 0,
        });
        continue;
      }
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.4;
      const spd = type === "zzz" ? 16 : type === "ring" ? 0 : 48 + Math.random() * 68;
      s.particles.push({
        x: worldX + (Math.random() - 0.5) * 24,
        y: worldY + (Math.random() - 0.5) * 12,
        vx: type === "zzz" ? 14 + Math.random() * 8 : Math.cos(angle) * spd,
        vy: type === "zzz" ? -26 : Math.sin(angle) * spd - 14,
        life: 0,
        maxLife:
          type === "ring" ? 0.34 : type === "zzz" ? 1.65 : 0.78 + Math.random() * 0.35,
        size:
          type === "ring"
            ? 15
            : type === "zzz"
              ? 12 + Math.random() * 4
              : 7.5 + Math.random() * 4.5,
        type,
        color:
          color ||
          (type === "heart"
            ? "#F7A6AA"
            : type === "star"
              ? "#F6D476"
              : type === "zzz"
                ? "#8A6D5D"
                : "#F4A488"),
        rot: (Math.random() - 0.5) * 0.6,
      });
    }
  };

  const interruptToInteractive = (now: number) => {
    const s = simRef.current;
    s.lastInteractAt = now;
    s.twirlRemainingDeg = 0;
    s.escapingObstacle = false;
    if (s.mode === "peek_pause" || s.mode === "peek_in" || s.mode === "peek_hold") {
      s.mode = "peek_out";
      s.modeStartedAt = now;
      s.modeEndAt = now + 260;
    } else if (s.mode === "peek_walk_off" || s.mode === "peek_return") {
      s.mode = "walk_to";
      s.modeStartedAt = now;
      s.targetX = s.homeX;
      s.targetY = s.homeY;
    } else if (
      s.mode === "pot_sprout" ||
      s.mode === "walk_to_pot" ||
      s.mode === "water_pour" ||
      s.mode === "garden_cheer"
    ) {
      s.mode = "garden_fade";
      s.modeStartedAt = now;
      s.modeEndAt = now + 420;
    } else if (s.mode === "sleep_settle" || s.mode === "drowsy") {
      s.mode = "wake_stretch";
      s.modeStartedAt = now;
      s.modeEndAt = now + 380;
    } else if (s.mode === "admire_back" || s.mode === "sit_angle" || s.mode === "happy_twirl") {
      s.mode = "idle";
      s.yawTargetDeg = 0;
    } else if (s.heartMode === "hug" || s.heartMode === "falling") {
      s.heartMode = "tossing";
      s.heartAge = 0;
    }
    s.nextBehaviorAt = now + 5200 + Math.random() * 2400;
  };

  const triggerPawSlap = (
    side: "left" | "right" | "both",
    withSound = true,
    intensity = 0.45,
  ) => {
    const s = simRef.current;
    const now = performance.now();
    interruptToInteractive(now);
    s.yawTargetDeg = 0;

    if (side === "left" || side === "both") {
      s.leftPawSlapTimer = 0.24;
      s.leftKeyDepress = 1;
    }
    if (side === "right" || side === "both") {
      s.rightPawSlapTimer = 0.24;
      s.rightKeyDepress = 1;
    }

    if (side === "both") {
      setFace("face_laugh_open", 460);
      s.scaleX = 1.15 + intensity * 0.06;
      s.scaleY = 0.85 - intensity * 0.05;
      s.hopVy = -195;
      s.headTiltTarget = (Math.random() - 0.5) * 6;
      s.tailImpulse = 26;
      spawnParticles("star", 5, s.posX, s.posY - 82);
      spawnParticles("heart", 3, s.posX, s.posY - 94);
      spawnParticles("ring", 1, s.posX - 34, s.posY + 2, "#F4A488");
      spawnParticles("ring", 1, s.posX + 34, s.posY + 2, "#F7B0B4");
    } else {
      setFace(Math.random() > 0.35 ? "face_happy_squint" : "face_wink", 260);
      s.scaleX = 1.09;
      s.scaleY = 0.91;
      s.hopVy = -68;
      s.headTiltTarget = side === "left" ? -6 : 6;
      s.tailImpulse = side === "left" ? 14 : -14;
      spawnParticles("ring", 1, s.posX + (side === "left" ? -34 : 34), s.posY + 2, "#F8DE88");
      if (Math.random() < 0.35) {
        spawnParticles("star", 1, s.posX + (side === "left" ? -28 : 28), s.posY - 40);
      }
    }

    if (withSound) {
      soundEngine.unlock();
      soundEngine.playKeyThock(side);
    }
  };

  const emitLocalDrag = (
    phase: CatDragPhase,
    W: number,
    H: number,
    x: number,
    y: number,
    vx: number,
    dizzy?: boolean,
  ) => {
    const s = simRef.current;
    const { nx, ny, nvx } = toNormalizedDrag(x, y, vx, W, H);
    const now = performance.now();
    if (phase === "move") {
      const elapsed = now - s.dragSyncLastSentAt;
      const moved =
        Math.abs(nx - s.dragSyncLastNx) > 0.003 ||
        Math.abs(ny - s.dragSyncLastNy) > 0.003;
      if (!((moved && elapsed >= 55) || elapsed >= 800)) {
        return;
      }
    }
    s.dragSyncLastSentAt = now;
    s.dragSyncLastNx = nx;
    s.dragSyncLastNy = ny;
    dragSyncRef.current?.({ phase, nx, ny, nvx, dizzy, ts: Date.now() });
  };

  useEffect(() => {
    if (!remoteDragHandlerRef) return;

    const beginRemoteLift = (now: number) => {
      const s = simRef.current;
      interruptToInteractive(now);
      s.mode = "idle";
      s.peekSlide = 0;
      s.heartMode = "none";
      s.potScale = 0;
      s.canAlpha = 0;
      s.escapingObstacle = false;
      s.remoteDragging = true;
      s.remoteDropActive = false;
      s.dropLandingPending = false;
      s.dropGlideVx = 0;
      s.hopY = 0;
      s.hopVy = 0;
      s.dragPeakSpeed = 0;
      s.dragDizzyUntil = 0;
      s.postDropDizzyUntil = 0;
      s.dragTrailTimer = 0;
      setFace("face_pickup", 400);
      soundEngine.playPickup();
      spawnParticles("star", 2, s.posX, s.posY - 26, "#F6D476");
    };

    const triggerRemoteDrop = (
      now: number,
      targetX: number,
      targetY: number,
      dizzy: boolean,
    ) => {
      const s = simRef.current;
      s.remoteDragging = false;
      s.remoteDropActive = true;
      s.remoteDropDizzy = dizzy;
      s.remoteDropTargetX = targetX;
      s.remoteDropTargetY = targetY;
      s.targetX = targetX;
      s.targetY = targetY;
      s.escapingObstacle = false;
      s.yawTargetDeg = 0;
      if (s.reducedMotion) {
        const { W, H } = getStageMetrics();
        const catSize = computeCatSize(W, H, fullScreen, compact);
        s.posX = targetX;
        s.posY = targetY;
        s.hopY = 0;
        s.hopVy = 0;
        s.dragLift = 0;
        s.dropLandingPending = false;
        s.remoteDropActive = false;
        s.dragSwingAngle = 0;
        s.nextBehaviorAt = now + 9500 + Math.random() * 2000;
        soundEngine.playDropLand(dizzy);
        remoteDropLandedRef.current?.(dizzy, s.remoteDragSenderName);
        if (fullScreen && !isSpotSafe(s.posX, s.posY, catSize, W, H, obstaclesRef.current)) {
          const safe = findNearestSafeSpot(
            s.posX,
            s.posY,
            catSize,
            W,
            H,
            obstaclesRef.current,
            s.homeX,
            s.homeY,
          );
          s.targetX = safe.x;
          s.targetY = safe.y;
          s.mode = "walk_to";
          s.modeStartedAt = now;
          s.escapingObstacle = true;
        }
      } else {
        s.hopY = -Math.max(22, s.dragLift || 38);
        s.hopVy = -45;
        s.dragLift = 0;
        s.dropLandingPending = true;
        s.dropGlideVx = 0;
        setFace("face_falling", 600);
      }
    };

    const applyRemoteDragEvent = (ev: CatDragEvent) => {
      const s = simRef.current;
      if (compact || s.dragging) return;
      if (s.remoteDragSenderSlot === ev.senderSlot && ev.ts < s.remoteDragLastTs) return;
      s.remoteDragSenderSlot = ev.senderSlot;
      s.remoteDragSenderName = ev.senderName;
      s.remoteDragLastTs = ev.ts;

      const { W, H } = getStageMetrics();
      const mapped = fromNormalizedDrag(ev.nx, ev.ny, ev.nvx, W, H);

      if (document.visibilityState === "hidden") {
        if (ev.phase === "end") {
          s.posX = mapped.x;
          s.posY = mapped.y;
          s.targetX = mapped.x;
          s.targetY = mapped.y;
          s.remoteDragging = false;
          s.dropLandingPending = false;
          s.remoteDropActive = false;
          s.mode = "idle";
        } else {
          s.remoteTargetX = mapped.x;
          s.remoteTargetY = mapped.y;
          s.posX = mapped.x;
          s.posY = mapped.y;
        }
        return;
      }

      const now = performance.now();
      if (ev.phase === "start") {
        s.remoteDragUpdatedAt = now;
        s.remoteTargetX = mapped.x;
        s.remoteTargetY = mapped.y;
        s.dragVx = mapped.vx;
        beginRemoteLift(now);
      } else if (ev.phase === "move") {
        s.remoteDragUpdatedAt = now;
        s.remoteTargetX = mapped.x;
        s.remoteTargetY = mapped.y;
        s.dragVx = s.dragVx * 0.35 + mapped.vx * 0.65;
        if (!s.remoteDragging) {
          beginRemoteLift(now);
        }
      } else if (ev.phase === "end") {
        triggerRemoteDrop(now, mapped.x, mapped.y, Boolean(ev.dizzy));
      }
    };

    remoteDragHandlerRef.current = applyRemoteDragEvent;
    return () => {
      remoteDragHandlerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact, fullScreen, remoteDragHandlerRef]);

  const startHeartSequence = (now: number) => {
    const s = simRef.current;
    s.mode = "heart_fall";
    s.modeStartedAt = now;
    s.modeEndAt = now + 760;
    s.yawTargetDeg = 0;
    s.heartMode = "falling";
    s.heartAge = 0;
    s.heartX = s.posX;
    s.heartY = Math.max(18, s.posY - 190);
    s.heartScale = 0.35;
    s.heartAlpha = 0.1;
    s.heartRot = -0.18;
    setFace("face_surprised", 850);
  };

  const startGardenSequence = (now: number, W: number, H: number, catSize: number) => {
    const s = simRef.current;
    // Choose a side for the daisy pot that is completely clear of buttons!
    const candidates: (-1 | 1)[] = Math.random() > 0.5 ? [1, -1] : [-1, 1];
    const dist = Math.max(58, catSize * 0.48);
    let chosenSide: -1 | 1 | null = null;
    for (const side of candidates) {
      const px = s.posX + side * dist;
      const py = s.posY;
      if (isSpotSafe(px, py, catSize * 0.65, W, H, obstaclesRef.current)) {
        chosenSide = side;
        break;
      }
    }
    if (chosenSide === null) {
      // No safe room beside cat right now — just do a happy wink!
      s.mode = "wave_hello";
      s.modeStartedAt = now;
      s.modeEndAt = now + 1500;
      setFace("face_wink", 1500);
      return;
    }
    s.potSide = chosenSide;
    s.potX = s.posX + chosenSide * dist;
    s.potY = s.posY;
    s.potScale = 0;
    s.potSway = 0;
    s.canAlpha = 0;
    s.canTilt = 0;
    s.canLift = 0;
    s.mode = "pot_sprout";
    s.modeStartedAt = now;
    s.modeEndAt = now + 480;
    setFace("face_surprised", 500);
  };

  const startHappyTwirl = (now: number) => {
    const s = simRef.current;
    s.mode = "happy_twirl";
    s.modeStartedAt = now;
    s.twirlRemainingDeg = 360;
    s.hopVy = -145;
    setFace("face_laugh_open", 1100);
    spawnParticles("star", 5, s.posX, s.posY - 82, "#F6D476");
  };

  useEffect(() => {
    if (!signal) return;
    const s = simRef.current;
    const now = performance.now();

    switch (signal.kind) {
      case "tap_left":
        triggerPawSlap("left", false, signal.intensity ?? 0.45);
        break;
      case "tap_right":
        triggerPawSlap("right", false, signal.intensity ?? 0.45);
        break;
      case "tap_both":
        triggerPawSlap("both", false, signal.intensity ?? 0.8);
        break;
      case "come_home_type_left":
      case "come_home_type_right": {
        const side = signal.kind === "come_home_type_left" ? "left" : "right";
        const distFromHome = Math.hypot(s.posX - s.homeX, s.posY - s.homeY);
        if (distFromHome > 44) {
          interruptToInteractive(now);
          s.targetX = s.homeX;
          s.targetY = s.homeY;
          s.mode = "walk_to";
          s.modeStartedAt = now;
          s.escapingObstacle = true;
          soundEngine.unlock();
          soundEngine.playKeyThock(side);
        } else {
          triggerPawSlap(side, true, 0.36);
        }
        break;
      }
      case "send_message":
        triggerPawSlap("both", false, 0.72);
        setFace("face_laugh_open", 700);
        spawnParticles("heart", 4, s.posX, s.posY - 90);
        spawnParticles("star", 5, s.posX, s.posY - 82, "#F6D476");
        break;
      case "incoming": {
        interruptToInteractive(now);
        const big = (signal.intensity ?? 0.45) >= 0.72;
        if (big) {
          startHappyTwirl(now);
          spawnParticles("heart", 5, s.posX, s.posY - 88);
        } else {
          setFace("face_laugh_open", 1150);
          s.hopVy = -165;
          s.scaleX = 0.88;
          s.scaleY = 1.15;
          s.tailImpulse = 22;
          spawnParticles("heart", 5, s.posX, s.posY - 76);
        }
        break;
      }
      case "heart":
        interruptToInteractive(now);
        startHeartSequence(now);
        break;
      case "happy":
        interruptToInteractive(now);
        startHappyTwirl(now);
        break;
      case "shy":
        interruptToInteractive(now);
        setFace("face_shy", 1500);
        s.yawTargetDeg = 0;
        s.headTiltTarget = -8;
        s.scaleX = 1.06;
        s.scaleY = 0.94;
        spawnParticles("heart", 3, s.posX, s.posY - 82);
        break;
      case "angry":
        interruptToInteractive(now);
        setFace("face_grumpy", 1400);
        s.yawTargetDeg = 30;
        s.headTiltTarget = 10;
        s.tailImpulse = -30;
        break;
      case "surprised":
        interruptToInteractive(now);
        setFace("face_surprised", 1100);
        s.yawTargetDeg = 0;
        s.hopVy = -185;
        break;
      case "sleep":
        s.lastInteractAt = now - IDLE_SLEEP_MS;
        s.mode = "drowsy";
        s.yawTargetDeg = 0;
        s.modeStartedAt = now;
        s.modeEndAt = now + 900;
        setFace("face_sleepy", 1000);
        break;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signal?.token]);

  useEffect(() => {
    if (!isCharging) return;
    const s = simRef.current;
    const now = performance.now();
    interruptToInteractive(now);
    s.yawTargetDeg = 0;
    setFace("face_happy_squint", 300);
    s.leftKeyDepress = 1;
    s.rightKeyDepress = 1;
  }, [isCharging, chargeProgress]);

  useEffect(() => {
    if (!keyboardEnabled || compact) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const s = simRef.current;
      if (e.key === " ") {
        triggerPawSlap("both", true, 0.55);
      } else {
        const side = s.nextPaw;
        s.nextPaw = side === "left" ? "right" : "left";
        triggerPawSlap(side, true, 0.4);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyboardEnabled, compact]);

  useEffect(() => {
    if (compact) return;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const s = simRef.current;
      if (fullScreen) {
        const { left: stageL, top: stageT } = getStageMetrics();
        s.pointerX = e.clientX - stageL;
        s.pointerY = e.clientY - stageT;
      } else {
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        s.pointerX = e.clientX - rect.left;
        s.pointerY = e.clientY - rect.top;
      }
      s.hasPointer = true;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [compact, fullScreen, getStageMetrics]);

  // Main 60fps Canvas Render & Full-Screen Obstacle-Avoiding Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();
    let hidden = false;
    const onVis = () => {
      hidden = document.visibilityState === "hidden";
      last = performance.now();
    };
    document.addEventListener("visibilitychange", onVis);

    const drawHeartParticle = (x: number, y: number, sz: number, color: string) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = color;
      ctx.strokeStyle = "#7E6253";
      ctx.lineWidth = 1.3;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(0, sz * 0.4);
      ctx.bezierCurveTo(-sz, -sz * 0.25, -sz * 0.65, -sz * 0.95, 0, -sz * 0.35);
      ctx.bezierCurveTo(sz * 0.65, -sz * 0.95, sz, -sz * 0.25, 0, sz * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const drawStarParticle = (
      x: number,
      y: number,
      sz: number,
      color: string,
      rot: number,
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = color;
      ctx.strokeStyle = "#7E6253";
      ctx.lineWidth = 1.1;
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.lineTo(Math.cos(a) * sz, Math.sin(a) * sz);
        ctx.lineTo(
          Math.cos(a + Math.PI / 4) * sz * 0.38,
          Math.sin(a + Math.PI / 4) * sz * 0.38,
        );
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const drawPivoted = (
      img: HTMLImageElement | undefined,
      pivotX: number,
      pivotY: number,
      angleDeg: number,
      dx = 0,
      dy = 0,
    ) => {
      if (!img) return;
      ctx.save();
      ctx.translate(pivotX + dx, pivotY + dy);
      ctx.rotate(angleDeg * DEG);
      ctx.drawImage(img, -pivotX, -pivotY, RIG_SIZE, RIG_SIZE);
      ctx.restore();
    };

    const drawTurnaroundFrame = (yawDeg: number) => {
      const idx = Math.round(normDeg(yawDeg) / 15) % 24;
      const img = turnRef.current[idx];
      if (img) ctx.drawImage(img, -RIG_SIZE / 2, -BASELINE_Y, RIG_SIZE, RIG_SIZE);
    };

    const drawWalkCycleFrame = (facingRight: boolean, phase: number) => {
      const frames = facingRight ? walkRRef.current : walkLRef.current;
      const idx = ((Math.floor(phase) % 12) + 12) % 12;
      const img = frames[idx];
      if (img) ctx.drawImage(img, -RIG_SIZE / 2, -BASELINE_Y, RIG_SIZE, RIG_SIZE);
    };

    const loop = (now: number) => {
      if (!hidden) {
        const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
        last = now;

        measureEnvironment(false);
        const { W, H } = getStageMetrics();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const s = simRef.current;
        const isHeld = s.dragging || s.remoteDragging;

        const targetBufW = Math.round(W * dpr);
        const targetBufH = Math.round(H * dpr);
        if (canvas.width !== targetBufW || canvas.height !== targetBufH) {
          canvas.width = targetBufW;
          canvas.height = targetBufH;
          measureEnvironment(true);
          if (
            fullScreen &&
            s.initializedPos &&
            !isHeld &&
            lastStageHRef.current > 0 &&
            Math.abs(H - lastStageHRef.current) > 24
          ) {
            if (H < lastStageHRef.current) {
              // Keyboard opened / viewport shrank — gently perch above button
              s.posX = s.homeX;
              s.posY = s.homeY;
              s.targetX = s.homeX;
              s.targetY = s.homeY;
              s.mode = "idle";
              s.peekSlide = 0;
              s.escapingObstacle = false;
              s.yawTargetDeg = 0;
            } else {
              const resizedCatSize = computeCatSize(W, H, fullScreen, compact);
              const safe = findNearestSafeSpot(
                s.posX,
                s.posY,
                resizedCatSize,
                W,
                H,
                obstaclesRef.current,
                s.homeX,
                s.homeY,
              );
              s.posX = safe.x;
              s.posY = safe.y;
              s.targetX = safe.x;
              s.targetY = safe.y;
            }
          }
          lastStageHRef.current = H;
        }

        const charging = isChargingRef.current;
        const charge = chargeRef.current;
        const catSize = computeCatSize(W, H, fullScreen, compact);
        const unit = catSize / RIG_SIZE;
        const obstacles = obstaclesRef.current;

        if (!s.initializedPos) {
          s.initializedPos = true;
          s.posX = s.homeX;
          s.posY = s.homeY;
          s.targetX = s.homeX;
          s.targetY = s.homeY;
          lastStageHRef.current = H;
        }

        // -------------------------------------------------------------
        // 1. AUTONOMOUS FULL-SCREEN 360° BEHAVIOR STATE MACHINE
        // -------------------------------------------------------------
        if (!compact && !isHeld && !s.dropLandingPending && !charging && !s.reducedMotion) {
          // If resting on top of any interactive obstacle (e.g. after resize/drop), immediately walk off!
          if (
            fullScreen &&
            s.mode === "idle" &&
            !isSpotSafe(s.posX, s.posY, catSize, W, H, obstacles)
          ) {
            const safe = findNearestSafeSpot(
              s.posX,
              s.posY,
              catSize,
              W,
              H,
              obstacles,
              s.homeX,
              s.homeY,
            );
            s.targetX = safe.x;
            s.targetY = safe.y;
            s.mode = "walk_to";
            s.modeStartedAt = now;
            s.escapingObstacle = true;
          } else if (s.mode === "idle" && now > s.nextBehaviorAt) {
            const idleMs = now - s.lastInteractAt;
            if (idleMs > IDLE_SLEEP_MS) {
              s.mode = "drowsy";
              s.yawTargetDeg = 0;
              s.modeStartedAt = now;
              s.modeEndAt = now + 900;
              setFace("face_sleepy");
              behaviorEventRef.current?.("sleep");
            } else {
              const r = Math.random();
              if (r < 0.58) {
                // Single cozy walk to a new open spot, then rest ~10s!
                const wp = fullScreen
                  ? pickSafeWaypoint(s.posX, s.posY, catSize, W, H, obstacles, s.homeX, s.homeY)
                  : {
                    x:
                      s.homeX +
                      (Math.random() > 0.5 ? 1 : -1) *
                      Math.max(46, (W - catSize) * 0.45) *
                      (0.4 + Math.random() * 0.55),
                    y: s.homeY,
                  };
                s.targetX = wp.x;
                s.targetY = wp.y;
                s.mode = "walk_to";
                s.modeStartedAt = now;
                s.escapingObstacle = false;
              } else if (r < 0.67) {
                s.mode = "admire_back";
                s.modeStartedAt = now;
                s.modeEndAt = now + 2400;
                s.yawTargetDeg = 180;
                behaviorEventRef.current?.("back");
              } else if (r < 0.75) {
                startHappyTwirl(now);
              } else if (r < 0.83) {
                s.mode = "sit_angle";
                s.modeStartedAt = now;
                s.modeEndAt = now + 2200;
                s.yawTargetDeg = Math.random() > 0.5 ? 30 : 330;
              } else if (r < 0.88) {
                // Occasional cute edge-peek surprise (5%)
                s.peekSide = Math.random() > 0.5 ? "right" : "left";
                s.peekSlide = 0;
                let py = s.posY;
                if (fullScreen) {
                  for (let tries = 0; tries < 10; tries++) {
                    const testY = catSize * 0.85 + Math.random() * Math.max(40, H - catSize - 24);
                    if (
                      isSpotSafe(
                        s.peekSide === "right" ? W - catSize * 0.5 : catSize * 0.5,
                        testY,
                        catSize,
                        W,
                        H,
                        obstacles,
                      )
                    ) {
                      py = testY;
                      break;
                    }
                  }
                }
                s.peekY = py;
                s.targetX = s.peekSide === "right" ? W + catSize * 0.45 : -catSize * 0.45;
                s.targetY = py;
                s.mode = "peek_walk_off";
                s.modeStartedAt = now;
              } else if (r < 0.93) {
                startHeartSequence(now);
              } else if (r < 0.97) {
                startGardenSequence(now, W, H, catSize);
              } else {
                s.mode = "wave_hello";
                s.yawTargetDeg = 0;
                s.modeStartedAt = now;
                s.modeEndAt = now + 1700;
                setFace("face_wink", 1700);
              }
            }
          }

          switch (s.mode) {
            case "walk_to": {
              const dist = Math.hypot(s.targetX - s.posX, s.targetY - s.posY);
              const timedOut = now - s.modeStartedAt > 7500;
              if (dist < 10 || timedOut) {
                const wasEscape = s.escapingObstacle;
                s.vx = 0;
                s.vy = 0;
                s.escapingObstacle = false;
                s.mode = "idle";
                s.yawTargetDeg = 0;
                // Calm 10-second rest at the new spot before moving again!
                s.nextBehaviorAt = now + 9500 + Math.random() * 2000;
                if (!wasEscape && !timedOut) {
                  behaviorEventRef.current?.("arrived");
                }
              }
              break;
            }
            case "admire_back":
            case "sit_angle": {
              if (now >= s.modeEndAt) {
                s.yawTargetDeg = 0;
                s.mode = "idle";
                s.nextBehaviorAt = now + 6500 + Math.random() * 2500;
              }
              break;
            }
            case "happy_twirl": {
              const step = 420 * dt;
              if (s.twirlRemainingDeg > 0) {
                const take = Math.min(step, s.twirlRemainingDeg);
                s.yawDeg = normDeg(s.yawDeg + take);
                s.twirlRemainingDeg -= take;
              } else {
                s.yawTargetDeg = 0;
                s.mode = "idle";
                s.nextBehaviorAt = now + 7000 + Math.random() * 2500;
              }
              break;
            }
            case "peek_walk_off": {
              const timedOut = now - s.modeStartedAt > 8500;
              if (Math.abs(s.targetX - s.posX) < 14) {
                s.vx = 0;
                s.vy = 0;
                s.mode = "peek_pause";
                s.modeStartedAt = now;
                s.modeEndAt = now + 320;
              } else if (timedOut) {
                s.vx = 0;
                s.vy = 0;
                s.yawTargetDeg = 0;
                s.mode = "idle";
                s.nextBehaviorAt = now + 2000;
              }
              break;
            }
            case "peek_pause": {
              if (now >= s.modeEndAt) {
                s.yawDeg = 0;
                s.yawTargetDeg = 0;
                s.mode = "peek_in";
                s.modeStartedAt = now;
                s.modeEndAt = now + 420;
                setFace("face_neutral");
              }
              break;
            }
            case "peek_in": {
              const p = Math.min(1, (now - s.modeStartedAt) / 420);
              s.peekSlide = 1 - Math.pow(1 - p, 3);
              if (p >= 1) {
                s.mode = "peek_hold";
                s.modeStartedAt = now;
                s.modeEndAt = now + 2200;
                behaviorEventRef.current?.("peek");
              }
              break;
            }
            case "peek_hold": {
              if (now >= s.modeEndAt) {
                s.mode = "peek_out";
                s.modeStartedAt = now;
                s.modeEndAt = now + 320;
              }
              break;
            }
            case "peek_out": {
              const p = Math.min(1, (now - s.modeStartedAt) / 320);
              s.peekSlide = 1 - p * p;
              if (p >= 1) {
                s.peekSlide = 0;
                s.mode = "peek_return";
                s.modeStartedAt = now;
                s.targetX = s.homeX;
                s.targetY = s.homeY;
                s.yawDeg = s.peekSide === "right" ? 270 : 90;
                s.yawTargetDeg = s.yawDeg;
              }
              break;
            }
            case "peek_return": {
              const timedOut = now - s.modeStartedAt > 8500;
              if (Math.hypot(s.targetX - s.posX, s.targetY - s.posY) < 14 || timedOut) {
                s.vx = 0;
                s.vy = 0;
                s.yawTargetDeg = 0;
                s.mode = "idle";
                s.nextBehaviorAt = now + 1300 + Math.random() * 1400;
              }
              break;
            }
            case "heart_fall": {
              if (now >= s.modeEndAt) {
                s.mode = "heart_catch";
                s.modeStartedAt = now;
                s.modeEndAt = now + 220;
                s.hopVy = -135;
                s.scaleX = 1.12;
                s.scaleY = 0.89;
                soundEngine.playPat(0.28);
              }
              break;
            }
            case "heart_catch": {
              if (now >= s.modeEndAt) {
                s.mode = "heart_hug";
                s.modeStartedAt = now;
                s.modeEndAt = now + 2200;
                s.heartMode = "hug";
                s.heartAge = 0;
                setFace("face_shy", 2200);
                s.tailImpulse = 20;
                spawnParticles("heart", 2, s.posX, s.posY - 82);
                behaviorEventRef.current?.("heart");
              }
              break;
            }
            case "heart_hug": {
              if (now >= s.modeEndAt) {
                s.mode = "heart_toss";
                s.modeStartedAt = now;
                s.modeEndAt = now + 760;
                s.heartMode = "tossing";
                s.heartAge = 0;
                s.hopVy = -115;
                setFace("face_laugh_open", 780);
              }
              break;
            }
            case "heart_toss": {
              if (now >= s.modeEndAt) {
                s.mode = "idle";
                s.heartMode = "none";
                s.nextBehaviorAt = now + 1300 + Math.random() * 1400;
              }
              break;
            }
            case "pot_sprout": {
              const p = Math.min(1, (now - s.modeStartedAt) / 480);
              s.potScale = p < 0.72 ? (p / 0.72) * 1.1 : 1.1 - ((p - 0.72) / 0.28) * 0.1;
              if (p >= 1) {
                s.potScale = 1;
                s.mode = "water_pour";
                s.modeStartedAt = now;
                s.modeEndAt = now + 2600;
                s.yawTargetDeg = 0;
                setFace("face_happy_squint", 2600);
                behaviorEventRef.current?.("garden");
              }
              break;
            }
            case "water_pour": {
              s.canAlpha = damp(s.canAlpha, 1, 9, dt);
              s.canLift = damp(s.canLift, 1, 8, dt);
              s.canTilt = damp(s.canTilt, -26 + Math.sin(now * 0.008) * 6, 10, dt);
              s.potSway = Math.sin(now * 0.011) * 4.5;
              s.waterDropTimer += dt;
              if (s.waterDropTimer > 0.09) {
                s.waterDropTimer = 0;
                spawnParticles("drop", 1, s.potX - s.potSide * 10, s.potY - catSize * 0.42);
              }
              s.waterSfxTimer += dt;
              if (s.waterSfxTimer >= 0.3) {
                s.waterSfxTimer = 0;
                const waterPan = clamp((s.potX / Math.max(1, W)) * 1.1 - 0.55, -0.55, 0.55);
                soundEngine.playWaterDrop(waterPan);
              }
              if (now >= s.modeEndAt) {
                s.mode = "garden_cheer";
                s.modeStartedAt = now;
                s.modeEndAt = now + 800;
                s.hopVy = -135;
                setFace("face_laugh_open", 820);
                soundEngine.playSparkle();
                spawnParticles("star", 4, s.potX, s.potY - 46, "#F6D476");
              }
              break;
            }
            case "garden_cheer": {
              s.canAlpha = damp(s.canAlpha, 0, 12, dt);
              s.canLift = damp(s.canLift, 0, 10, dt);
              s.canTilt = damp(s.canTilt, 0, 10, dt);
              s.potSway = damp(s.potSway, 0, 6, dt);
              if (now >= s.modeEndAt) {
                s.mode = "garden_fade";
                s.modeStartedAt = now;
                s.modeEndAt = now + 450;
              }
              break;
            }
            case "garden_fade": {
              s.canAlpha = damp(s.canAlpha, 0, 14, dt);
              s.potScale = damp(s.potScale, 0, 10, dt);
              if (now >= s.modeEndAt) {
                s.potScale = 0;
                s.canAlpha = 0;
                s.mode = "idle";
                s.nextBehaviorAt = now + 1300 + Math.random() * 1400;
              }
              break;
            }
            case "drowsy": {
              s.headDropTarget = 3 + Math.sin((now - s.modeStartedAt) * 0.011) * 5;
              s.headTiltTarget = Math.sin((now - s.modeStartedAt) * 0.006) * 5;
              if (now >= s.modeEndAt) {
                s.mode = "sleep_settle";
                s.modeStartedAt = now;
                s.modeEndAt = now + 10000;
                setFace("face_sleepy");
              }
              break;
            }
            case "sleep_settle": {
              if (Math.random() < dt * 0.72) {
                spawnParticles("zzz", 1, s.posX + 26, s.posY - 82);
              }
              if (now >= s.modeEndAt) {
                // Naturally wake up after a cozy nap so the cat never stays stuck asleep forever!
                s.lastInteractAt = now - 8000;
                s.mode = "wake_stretch";
                s.modeStartedAt = now;
                s.modeEndAt = now + 380;
              }
              break;
            }
            case "wake_stretch": {
              if (now >= s.modeEndAt) {
                s.mode = "idle";
                s.headDropTarget = 0;
                setFace("face_neutral");
                s.nextBlinkAt = now + 180;
                s.nextBehaviorAt = now + 1300 + Math.random() * 900;
              }
              break;
            }
            case "wave_hello": {
              s.rightPawAngle = 48 + Math.sin((now - s.modeStartedAt) * 0.017) * 20;
              s.rightPawLiftY = -20;
              s.headTiltTarget = 6;
              if (now >= s.modeEndAt) {
                s.mode = "idle";
                s.nextBehaviorAt = now + 1300 + Math.random() * 1400;
              }
              break;
            }
            case "curious_tilt": {
              if (now >= s.modeEndAt) {
                s.mode = "idle";
                s.headTiltTarget = 0;
                s.nextBehaviorAt = now + 1300 + Math.random() * 1400;
              }
              break;
            }
          }
        }

        // -------------------------------------------------------------
        // 2. TRUE 2D (X, Y) OBSTACLE-AVOIDING LOCOMOTION & 360° YAW
        // -------------------------------------------------------------
        const isWalkingMode =
          s.mode === "walk_to" ||
          s.mode === "peek_walk_off" ||
          s.mode === "peek_return";

        if (!isHeld && !s.reducedMotion) {
          if (isWalkingMode) {
            const dx = s.targetX - s.posX;
            const dy = s.targetY - s.posY;
            const dist = Math.hypot(dx, dy);

            if (dist > 3) {
              const ux = dx / dist;
              const uy = dy / dist;
              const maxSpd = s.mode === "peek_walk_off" || s.mode === "peek_return" ? 112 : 84;
              const speed = Math.min(maxSpd, dist * 3.0);
              let desVx = ux * speed;
              let desVy = uy * speed;

              // Bypass obstacle blocking while escaping from inside an obstacle (e.g. dragged onto button)!
              const currentlyUnsafe =
                fullScreen && !isSpotSafe(s.posX, s.posY, catSize, W, H, obstacles);
              const bypassObstacles = s.escapingObstacle || currentlyUnsafe;

              // Gently deflect sideways/vertically around obstacles during normal walk_to
              if (fullScreen && s.mode === "walk_to" && !bypassObstacles) {
                const probeX = s.posX + ux * 26;
                const probeY = s.posY + uy * 26;
                if (!isSpotSafe(probeX, probeY, catSize, W, H, obstacles)) {
                  const perp1Ok = isSpotSafe(s.posX - uy * 34, s.posY + ux * 34, catSize, W, H, obstacles);
                  const perp2Ok = isSpotSafe(s.posX + uy * 34, s.posY - ux * 34, catSize, W, H, obstacles);
                  if (perp1Ok) {
                    desVx = -uy * speed * 0.9;
                    desVy = ux * speed * 0.9;
                  } else if (perp2Ok) {
                    desVx = uy * speed * 0.9;
                    desVy = -ux * speed * 0.9;
                  } else {
                    desVx = 0;
                    desVy = 0;
                    s.mode = "idle";
                    s.yawTargetDeg = 0;
                    s.nextBehaviorAt = now + 2200;
                  }
                }
              }

              // Choose 360° travel direction based on velocity!
              let travelYaw = s.yawTargetDeg;
              if (Math.abs(desVx) >= Math.abs(desVy) * 0.65) {
                travelYaw = desVx >= 0 ? 90 : 270;
              } else if (desVy < -12) {
                travelYaw = 180;
              } else if (desVy > 12) {
                travelYaw = 0;
              }
              s.yawTargetDeg = travelYaw;

              const yawErr = Math.abs(shortestDeltaDeg(s.yawDeg, travelYaw));
              const turnReady = yawErr < 50 || Math.hypot(s.vx, s.vy) > 22 || bypassObstacles;
              s.vx = damp(s.vx, turnReady ? desVx : 0, 8.5, dt);
              s.vy = damp(s.vy, turnReady ? desVy : 0, 8.5, dt);

              const nextX = s.posX + s.vx * dt;
              const nextY = s.posY + s.vy * dt;
              if (
                s.mode !== "walk_to" ||
                !fullScreen ||
                bypassObstacles ||
                isSpotSafe(nextX, nextY, catSize, W, H, obstacles)
              ) {
                s.posX = nextX;
                s.posY = nextY;
                if (
                  s.escapingObstacle &&
                  isSpotSafe(s.posX, s.posY, catSize, W, H, obstacles)
                ) {
                  // Safely clear of the button — smoothly rest now or continue to target!
                  s.escapingObstacle = false;
                }
              } else {
                s.vx = 0;
                s.vy = 0;
                s.mode = "idle";
                s.yawTargetDeg = 0;
                s.nextBehaviorAt = now + 2500;
              }

              const curSpd = Math.hypot(s.vx, s.vy);
              if (curSpd > 8) {
                s.walkFramePhase = (s.walkFramePhase + curSpd * dt * 0.24) % 12;
                const stepIdx = Math.floor(s.walkFramePhase / 6);
                if (stepIdx !== s.lastWalkStepIdx) {
                  s.lastWalkStepIdx = stepIdx;
                  spawnParticles("dust", 1, s.posX, s.posY);
                  if (s.posX > 10 && s.posX < W - 10 && Math.random() < 0.65) {
                    const stepPan = clamp((s.posX / Math.max(1, W)) * 1.1 - 0.55, -0.55, 0.55);
                    soundEngine.playStep(stepPan);
                  }
                }
              }
            } else {
              // Explicitly zero velocity once within 3px so arrival never deadlocks!
              s.vx = 0;
              s.vy = 0;
            }
          } else {
            s.vx = damp(s.vx, 0, 10, dt);
            s.vy = damp(s.vy, 0, 10, dt);
          }

          if (s.mode !== "happy_twirl") {
            const dYaw = shortestDeltaDeg(s.yawDeg, s.yawTargetDeg);
            const turnRate = s.mode === "admire_back" ? 3.2 : 6.4;
            s.yawDeg = normDeg(s.yawDeg + dYaw * (1 - Math.exp(-turnRate * dt)));
          }
        } else if (isHeld) {
          if (s.remoteDragging) {
            if (now - s.remoteDragUpdatedAt > 2600) {
              s.remoteDragging = false;
              s.remoteDropActive = true;
              s.remoteDropDizzy = false;
              s.remoteDropTargetX = s.posX;
              s.remoteDropTargetY = s.posY;
              s.targetX = s.posX;
              s.targetY = s.posY;
              s.escapingObstacle = false;
              s.yawTargetDeg = 0;
              s.hopY = -Math.max(22, s.dragLift || 38);
              s.hopVy = -45;
              s.dragLift = 0;
              s.dropLandingPending = true;
              s.dropGlideVx = 0;
              setFace("face_falling", 600);
            } else if (s.reducedMotion) {
              s.posX = s.remoteTargetX;
              s.posY = s.remoteTargetY;
            } else {
              s.posX = damp(s.posX, s.remoteTargetX, 18, dt);
              s.posY = damp(s.posY, s.remoteTargetY, 18, dt);
            }
          } else if (s.dragging) {
            emitLocalDrag("move", W, H, s.posX, s.posY, s.dragVx);
          }

          s.vx = 0;
          s.vy = 0;
          s.dragVx = damp(s.dragVx, 0, 5.5, dt);
          s.dragPeakSpeed = Math.max(s.dragPeakSpeed, Math.abs(s.dragVx));
          if (Math.abs(s.dragVx) > 420) s.dragDizzyUntil = now + 480;
          s.dragLift = damp(s.dragLift, 38, 15, dt);
          s.yawTargetDeg = clamp(s.dragVx * 0.02, -16, 16);
          const dYaw = shortestDeltaDeg(s.yawDeg, s.yawTargetDeg);
          s.yawDeg = normDeg(s.yawDeg + dYaw * (1 - Math.exp(-10 * dt)));

          const targetSwing =
            clamp(-s.dragVx * 0.032, -26, 26) +
            (Math.abs(s.dragVx) < 40 ? Math.sin(now * 0.0048) * 3.5 : 0);
          const springK = 140;
          const dampingC = 11.5;
          s.dragSwingVel +=
            ((targetSwing - s.dragSwingAngle) * springK - s.dragSwingVel * dampingC) * dt;
          s.dragSwingAngle = clamp(s.dragSwingAngle + s.dragSwingVel * dt, -34, 34);

          setFace(now < s.dragDizzyUntil ? "face_dizzy" : "face_pickup", 220);

          if (Math.abs(s.dragVx) > 260) {
            s.dragTrailTimer += dt;
            if (s.dragTrailTimer >= 0.075) {
              s.dragTrailTimer = 0;
              spawnParticles(
                "star",
                1,
                s.posX,
                s.posY - s.dragLift - catSize * 0.42,
                Math.random() > 0.5 ? "#F6D476" : "#F7A6AA",
              );
            }
          } else {
            s.dragTrailTimer = 0;
          }
        }

        // -------------------------------------------------------------
        // 3. SLEEP, BREATHING, HEAD LOOK-AT & SPRING PHYSICS
        // -------------------------------------------------------------
        const sleepTarget = s.mode === "sleep_settle" ? 1 : 0;
        s.sleepSettle = damp(s.sleepSettle, sleepTarget, 4.5, dt);

        if (s.mode === "wake_stretch") {
          const p = Math.min(1, (now - s.modeStartedAt) / 380);
          s.scaleX = 1 - Math.sin(p * Math.PI) * 0.08;
          s.scaleY = 1 + Math.sin(p * Math.PI) * 0.13;
        }

        const curSpd = Math.hypot(s.vx, s.vy);
        const walkingAmt = Math.min(1, curSpd / 50);
        const verticalWalkBob =
          walkingAmt > 0.25 && Math.abs(s.vy) > Math.abs(s.vx)
            ? Math.abs(Math.sin((s.walkFramePhase / 12) * Math.PI * 2)) * 5
            : 0;

        if (!isHeld) {
          s.dragLift = damp(s.dragLift, 0, 14, dt);
          if (s.dropLandingPending && s.hopY < 0) {
            if (s.remoteDropActive) {
              s.posX = damp(s.posX, s.remoteDropTargetX, 16, dt);
              s.posY = damp(s.posY, s.remoteDropTargetY, 16, dt);
            } else {
              s.posX = clamp(s.posX + s.dropGlideVx * dt, 42, Math.max(42, W - 42));
              s.dropGlideVx = damp(s.dropGlideVx, 0, 3.2, dt);
            }
            s.dragSwingAngle = damp(s.dragSwingAngle, 0, 12, dt);
            s.dragSwingVel = 0;
            setFace("face_falling", 220);
          } else if (!s.dropLandingPending) {
            s.dragSwingAngle = damp(s.dragSwingAngle, 0, 14, dt);
            s.dragSwingVel = 0;
          }
        }

        if (s.hopY < 0 || s.hopVy !== 0) {
          const gravity = s.dropLandingPending ? 780 : 920;
          s.hopVy += gravity * dt;
          s.hopY += s.hopVy * dt;
          if (s.hopY >= 0) {
            s.hopY = 0;
            if (s.dropLandingPending) {
              const wasRemoteDrop = s.remoteDropActive;
              const wasFlungFast = wasRemoteDrop
                ? s.remoteDropDizzy
                : s.dragPeakSpeed >= 360 || Math.abs(s.dropGlideVx) >= 60;
              if (wasRemoteDrop) {
                s.posX = s.remoteDropTargetX;
                s.posY = s.remoteDropTargetY;
                s.remoteDropActive = false;
              }
              s.dropLandingPending = false;
              s.dropGlideVx = 0;
              s.dragSwingAngle = 0;
              s.dragSwingVel = 0;
              s.scaleX = 1.26;
              s.scaleY = 0.76;
              s.tailImpulse = 22;
              s.nextBehaviorAt = now + 9500 + Math.random() * 2000;
              spawnParticles("ring", 1, s.posX, s.posY + 2, "#E8B8A2");
              spawnParticles("dust", 5, s.posX, s.posY);
              soundEngine.playDropLand(wasFlungFast);
              if (wasFlungFast) {
                setFace("face_dizzy", 1250);
                s.postDropDizzyUntil = now + 1250;
                spawnParticles("star", 4, s.posX, s.posY - 84, "#F6D476");
                if (wasRemoteDrop) {
                  remoteDropLandedRef.current?.(true, s.remoteDragSenderName);
                } else {
                  behaviorEventRef.current?.("drop_dizzy");
                }
              } else {
                setFace("face_land_squish", 950);
                spawnParticles("star", 2, s.posX, s.posY - 26, "#F6D476");
                if (wasRemoteDrop) {
                  remoteDropLandedRef.current?.(false, s.remoteDragSenderName);
                } else {
                  behaviorEventRef.current?.("drop");
                }
              }

              if (fullScreen && !isSpotSafe(s.posX, s.posY, catSize, W, H, obstacles)) {
                const safe = findNearestSafeSpot(
                  s.posX,
                  s.posY,
                  catSize,
                  W,
                  H,
                  obstacles,
                  s.homeX,
                  s.homeY,
                );
                s.targetX = safe.x;
                s.targetY = safe.y;
                s.mode = "walk_to";
                s.modeStartedAt = now;
                s.escapingObstacle = true;
              } else {
                s.targetX = s.posX;
                s.targetY = s.posY;
                s.escapingObstacle = false;
              }
            } else if (Math.abs(s.hopVy) > 110) {
              s.scaleX = 1.13;
              s.scaleY = 0.88;
            }
            s.hopVy = 0;
          }
        }

        const chargeSquashX = charging ? 1 + charge * 0.14 : 1;
        const chargeSquashY = charging ? 1 - charge * 0.17 : 1;
        const targetScaleX = isHeld
          ? 0.9
          : s.dropLandingPending && s.hopY < 0
            ? 0.94
            : chargeSquashX + s.sleepSettle * 0.07;
        const targetScaleY = isHeld
          ? 1.13
          : s.dropLandingPending && s.hopY < 0
            ? 1.07
            : chargeSquashY - s.sleepSettle * 0.13;
        s.scaleX = damp(s.scaleX, targetScaleX, 13, dt);
        s.scaleY = damp(s.scaleY, targetScaleY, 13, dt);

        const breath = s.reducedMotion
          ? 0
          : Math.sin(now * (s.sleepSettle > 0.4 ? 0.0021 : 0.0036)) *
          (0.018 + s.sleepSettle * 0.012);

        let cursorTilt = 0;
        if (!compact && s.hasPointer && s.mode === "idle" && s.sleepSettle < 0.2) {
          cursorTilt = Math.max(-6, Math.min(6, ((s.pointerX - s.posX) / 260) * 6));
        }
        const breathLagHeadY = s.reducedMotion
          ? 0
          : Math.sin(now * (s.sleepSettle > 0.4 ? 0.0021 : 0.0036) - 0.55) * 1.9;
        const targetHeadTilt =
          now < s.postDropDizzyUntil && !isHeld
            ? Math.sin(now * 0.016) * 9
            : partnerTypingRef.current && s.mode === "idle" && !isHeld
              ? 9 + Math.sin(now * 0.005) * 2
              : s.mode === "curious_tilt" || s.mode === "wave_hello" || s.mode === "drowsy"
                ? s.headTiltTarget
                : s.sleepSettle > 0.4
                  ? 6.5
                  : cursorTilt + s.headTiltTarget * 0.5;
        if (partnerTypingRef.current && s.mode === "idle" && !isHeld) {
          s.yawTargetDeg = 0;
        }
        s.headTilt = damp(s.headTilt, targetHeadTilt, 8.5, dt);
        s.headTiltTarget = damp(s.headTiltTarget, 0, 5.5, dt);
        s.headDropY = damp(
          s.headDropY,
          s.headDropTarget + s.sleepSettle * 5.5 + breathLagHeadY,
          9,
          dt,
        );
        if (s.mode !== "drowsy") s.headDropTarget = damp(s.headDropTarget, 0, 6, dt);

        const wagFreq = isHeld
          ? 0.014
          : s.heartMode === "hug"
            ? 0.013
            : s.sleepSettle > 0.4
              ? 0.0022
              : 0.0042;
        const wagAmp = isHeld
          ? 22
          : s.heartMode === "hug"
            ? 15
            : s.sleepSettle > 0.4
              ? 5
              : 7.5;
        s.tailImpulse = damp(s.tailImpulse, 0, 8, dt);
        s.tailAngle = Math.sin(now * wagFreq) * wagAmp + s.tailImpulse;

        let targetLPawDeg = 0;
        let targetLPawY = 0;
        let targetRPawDeg = 0;
        let targetRPawY = 0;

        if (isHeld) {
          targetLPawDeg = Math.sin(now * 0.013) * 34;
          targetLPawY = -12 + Math.cos(now * 0.013) * 4;
        } else if (s.dropLandingPending && s.hopY < 0) {
          targetLPawDeg = -48;
          targetLPawY = -16;
        } else if (s.leftPawSlapTimer > 0) {
          s.leftPawSlapTimer = Math.max(0, s.leftPawSlapTimer - dt);
          const p = 1 - s.leftPawSlapTimer / 0.24;
          if (p < 0.38) {
            targetLPawDeg = -46 * (p / 0.38);
            targetLPawY = -14 * (p / 0.38);
          } else {
            const q = (p - 0.38) / 0.62;
            targetLPawDeg = -46 * (1 - q) + 14 * Math.sin(q * Math.PI);
            targetLPawY = -14 * (1 - q) + 6 * Math.sin(q * Math.PI);
          }
        } else if (s.heartMode === "hug") {
          targetLPawDeg = -22;
          targetLPawY = -6;
        } else if (charging) {
          targetLPawDeg = -34 - charge * 18;
          targetLPawY = -11 - charge * 5;
        }

        if (s.mode !== "wave_hello") {
          if (isHeld) {
            targetRPawDeg = Math.sin(now * 0.013 + Math.PI) * 34;
            targetRPawY = -12 + Math.cos(now * 0.013 + Math.PI) * 4;
          } else if (s.dropLandingPending && s.hopY < 0) {
            targetRPawDeg = 48;
            targetRPawY = -16;
          } else if (s.rightPawSlapTimer > 0) {
            s.rightPawSlapTimer = Math.max(0, s.rightPawSlapTimer - dt);
            const p = 1 - s.rightPawSlapTimer / 0.24;
            if (p < 0.38) {
              targetRPawDeg = 46 * (p / 0.38);
              targetRPawY = -14 * (p / 0.38);
            } else {
              const q = (p - 0.38) / 0.62;
              targetRPawDeg = 46 * (1 - q) - 14 * Math.sin(q * Math.PI);
              targetRPawY = -14 * (1 - q) + 6 * Math.sin(q * Math.PI);
            }
          } else if (s.heartMode === "hug") {
            targetRPawDeg = 22;
            targetRPawY = -6;
          } else if (charging) {
            targetRPawDeg = 34 + charge * 18;
            targetRPawY = -11 - charge * 5;
          }
          s.rightPawAngle = damp(s.rightPawAngle, targetRPawDeg, 22, dt);
          s.rightPawLiftY = damp(s.rightPawLiftY, targetRPawY, 22, dt);
        }
        s.leftPawAngle = damp(s.leftPawAngle, targetLPawDeg, 22, dt);
        s.leftPawLiftY = damp(s.leftPawLiftY, targetLPawY, 22, dt);

        s.leftKeyDepress = damp(s.leftKeyDepress, 0, 14, dt);
        s.rightKeyDepress = damp(s.rightKeyDepress, 0, 14, dt);

        const yawDistFromFront = Math.abs(shortestDeltaDeg(s.yawDeg, 0));
        const nearHome =
          !compact &&
          !isHeld &&
          s.mode !== "sleep_settle" &&
          Math.hypot(s.posX - s.homeX, s.posY - s.homeY) < 34 &&
          yawDistFromFront < 28 &&
          s.peekSlide < 0.05;
        s.deskAlpha = damp(s.deskAlpha, nearHome ? 1 : 0, 7, dt);

        // 3-stage smooth blink + 110ms expression cross-fade
        let desiredFace: FaceName =
          s.faceOverride && now < s.faceOverrideUntil ? s.faceOverride : s.baseFace;
        if (desiredFace === "face_neutral" && s.sleepSettle < 0.2) {
          if (s.blinkPhase === 0 && now > s.nextBlinkAt) {
            s.blinkPhase = 1;
            s.blinkTimer = 0.045;
          } else if (s.blinkPhase > 0) {
            s.blinkTimer -= dt;
            if (s.blinkTimer <= 0) {
              if (s.blinkPhase === 1) {
                s.blinkPhase = 2;
                s.blinkTimer = 0.095;
              } else if (s.blinkPhase === 2) {
                s.blinkPhase = 3;
                s.blinkTimer = 0.045;
              } else {
                s.blinkPhase = 0;
                s.nextBlinkAt = now + 2600 + Math.random() * 3400;
              }
            }
          }
          if (s.blinkPhase === 1 || s.blinkPhase === 3) desiredFace = "face_half_blink";
          else if (s.blinkPhase === 2) desiredFace = "face_blink";
        } else {
          s.blinkPhase = 0;
        }
        if (desiredFace !== s.activeFace) {
          s.prevFace = s.activeFace;
          s.activeFace = desiredFace;
          s.faceBlend = 0;
        }
        if (s.faceBlend < 1) {
          s.faceBlend = Math.min(1, s.faceBlend + dt / FACE_XFADE_SEC);
        }

        // Advance heart prop lifecycle in world coords
        if (s.heartMode !== "none") {
          s.heartAge += dt;
          if (s.heartMode === "falling") {
            const p = Math.min(1, s.heartAge / 0.76);
            s.heartX = s.posX + Math.sin(p * Math.PI * 2.2) * 14 * (1 - p);
            s.heartY = Math.max(18, s.posY - 170) + (1 - Math.pow(1 - p, 2)) * 116;
            s.heartScale = 0.42 + p * 0.58;
            s.heartAlpha = Math.min(1, p * 3.5);
            s.heartRot = Math.sin(p * Math.PI * 2.2) * 0.22;
          } else if (s.heartMode === "hug") {
            s.heartX = s.posX;
            s.heartY = s.posY - 48 + Math.sin(now * 0.008) * 3;
            s.heartScale = 0.96 + Math.sin(now * 0.01) * 0.04;
            s.heartAlpha = 1;
            s.heartRot = Math.sin(now * 0.006) * 0.06;
          } else if (s.heartMode === "tossing") {
            const p = Math.min(1, s.heartAge / 0.76);
            s.heartX = s.posX + Math.sin(p * Math.PI) * 16;
            s.heartY = s.posY - 52 - p * 98;
            s.heartScale = 1 - p * 0.35;
            s.heartAlpha = 1 - Math.pow(p, 1.8);
            s.heartRot = p * 0.35;
            if (p > 0.65 && Math.random() < dt * 12) {
              spawnParticles("star", 1, s.heartX, s.heartY + 12, "#F7A6AA");
            }
            if (p >= 1) s.heartMode = "none";
          }
        }

        // -------------------------------------------------------------
        // 4. UPDATE PASS-THROUGH HITBOX & FOLLOWING SPEECH BUBBLE
        // -------------------------------------------------------------
        const isPeeking =
          s.mode === "peek_pause" ||
          s.mode === "peek_in" ||
          s.mode === "peek_hold" ||
          s.mode === "peek_out";
        const jitterX =
          charging && !s.reducedMotion
            ? Math.sin(now * 0.055) * (1.2 + charge * 2.2)
            : 0;
        const drawX = s.posX + jitterX;
        const drawY = s.posY;

        if (fullScreen && hitBoxRef.current) {
          const hbW = Math.round(catSize * 0.68);
          const hbH = Math.round(catSize * 0.78);
          const hiddenOff =
            !interactiveRef.current || (isPeeking && s.peekSlide < 0.25);
          hitBoxRef.current.style.width = `${hbW}px`;
          hitBoxRef.current.style.height = `${hbH}px`;
          hitBoxRef.current.style.pointerEvents = hiddenOff ? "none" : "auto";
          const hx = isPeeking
            ? s.peekSide === "left"
              ? Math.max(0, s.peekSlide * hbW * 0.55 - hbW * 0.1)
              : W - Math.max(0, s.peekSlide * hbW * 0.55 + hbW * 0.9)
            : drawX - hbW / 2;
          const hy =
            (isPeeking ? s.peekY : drawY - s.dragLift + s.hopY) - hbH;
          hitBoxRef.current.style.transform = `translate3d(${Math.round(hx)}px, ${Math.round(hy)}px, 0)`;
        }

        if (fullScreen && bubbleWrapRef.current) {
          positionFullScreenBubble(W, H, catSize, drawX, drawY, isPeeking);
        }

        // -------------------------------------------------------------
        // 5. RENDER FRAME
        // -------------------------------------------------------------
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, W, H);

        // Home Bongo desk & keycaps fade smoothly when cat walks away from perch
        if (s.deskAlpha > 0.02) {
          ctx.save();
          ctx.globalAlpha = s.deskAlpha;
          ctx.strokeStyle = "rgba(126, 98, 83, 0.34)";
          ctx.lineWidth = 1.8;
          ctx.lineCap = "round";
          ctx.setLineDash([44, 6, 56, 5, 22]);
          ctx.beginPath();
          ctx.moveTo(s.homeX - 72, s.homeY + 2);
          ctx.lineTo(s.homeX + 72, s.homeY + 2);
          ctx.stroke();
          ctx.setLineDash([]);

          const drawKey = (kx: number, depress: number) => {
            const pressed = depress > 0.25;
            ctx.fillStyle = pressed ? "#F4A9A4" : "#FFFBF2";
            ctx.strokeStyle = "#7E6253";
            ctx.lineWidth = 1.5;
            const drop = depress * 3.2;
            ctx.beginPath();
            ctx.roundRect(kx - 16, s.homeY - 5 + drop, 32, 8.5 - depress * 2.5, 4);
            ctx.fill();
            ctx.stroke();
          };
          drawKey(s.homeX - 33, s.leftKeyDepress);
          drawKey(s.homeX + 33, s.rightKeyDepress);
          ctx.restore();
        }

        // World-space flower pot
        const potImg = assetsRef.current.prop_flower_pot;
        if (potImg && s.potScale > 0.02) {
          const pw = 62 * s.potScale;
          const ph = 62 * s.potScale;
          ctx.save();
          ctx.translate(s.potX, s.potY + 2);
          ctx.rotate(s.potSway * DEG);
          ctx.drawImage(potImg, -pw / 2, -ph, pw, ph);
          ctx.restore();
        }

        // Ground shadow
        const shadowAlpha = isPeeking
          ? 0
          : Math.max(
            0,
            Math.min(
              1,
              Math.min(s.posX + 20, W - s.posX + 20) / 40,
            ),
          );
        if (shadowAlpha > 0.01) {
          const heightOffGround = Math.max(0, s.dragLift - s.hopY);
          const shadowScale = isHeld
            ? 0.6
            : Math.max(0.55, 1 - (heightOffGround + verticalWalkBob) / 110);
          const shadowOpacity = isHeld
            ? 0.09
            : Math.max(0.08, 0.14 - heightOffGround / 480);
          ctx.save();
          ctx.globalAlpha = shadowAlpha;
          ctx.fillStyle = `rgba(90, 67, 55, ${shadowOpacity.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(
            drawX,
            drawY + 3,
            catSize * 0.28 * shadowScale,
            5.5 * shadowScale,
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();
          ctx.restore();
        }

        const drawFrontRig = (alpha: number) => {
          if (alpha <= 0.01) return;
          const a = assetsRef.current;
          ctx.save();
          ctx.globalAlpha = alpha;
          if (!a.body_base || !a.head_base) {
            if (a.fallback_idle) {
              ctx.drawImage(a.fallback_idle, -RIG_SIZE / 2, -BASELINE_Y, RIG_SIZE, RIG_SIZE);
            }
            ctx.restore();
            return;
          }
          ctx.translate(-RIG_SIZE / 2, -BASELINE_Y);
          drawPivoted(a.tail, PIVOT_TAIL.x, PIVOT_TAIL.y, s.tailAngle);
          ctx.drawImage(a.body_base, 0, 0, RIG_SIZE, RIG_SIZE);

          if (s.heartMode === "hug" && a.prop_heart) {
            ctx.save();
            ctx.translate(148, 232);
            ctx.rotate(s.heartRot);
            const hs = 86 * s.heartScale;
            ctx.drawImage(a.prop_heart, -hs / 2, -hs / 2, hs, hs);
            ctx.restore();
          }

          ctx.save();
          ctx.translate(PIVOT_HEAD.x, PIVOT_HEAD.y + s.headDropY);
          ctx.rotate(s.headTilt * DEG);
          ctx.translate(-PIVOT_HEAD.x, -PIVOT_HEAD.y);
          ctx.drawImage(a.head_base, 0, 0, RIG_SIZE, RIG_SIZE);

          const prevImg = a[s.prevFace];
          const currImg = a[s.activeFace] || a.face_neutral;
          if (s.faceBlend < 1 && prevImg) {
            ctx.save();
            ctx.globalAlpha = alpha * (1 - s.faceBlend);
            ctx.drawImage(prevImg, 0, 0, RIG_SIZE, RIG_SIZE);
            ctx.restore();
          }
          if (currImg) {
            ctx.save();
            ctx.globalAlpha = alpha * s.faceBlend;
            ctx.drawImage(currImg, 0, 0, RIG_SIZE, RIG_SIZE);
            ctx.restore();
          }
          ctx.restore();

          drawPivoted(a.paw_left, PIVOT_LPAW.x, PIVOT_LPAW.y, s.leftPawAngle, 0, s.leftPawLiftY);
          drawPivoted(a.paw_right, PIVOT_RPAW.x, PIVOT_RPAW.y, s.rightPawAngle, 0, s.rightPawLiftY);

          if (a.prop_watering_can && s.canAlpha > 0.02) {
            ctx.save();
            ctx.globalAlpha = alpha * s.canAlpha;
            ctx.translate(s.potSide > 0 ? 226 : 94, 224 - s.canLift * 14);
            ctx.scale(s.potSide > 0 ? -1 : 1, 1);
            ctx.rotate(s.canTilt * DEG);
            ctx.drawImage(a.prop_watering_can, -46, -42, 92, 92);
            ctx.restore();
          }
          ctx.restore();
        };

        if (isPeeking) {
          if (s.peekSlide > 0.01) {
            ctx.save();
            if (s.peekSide === "left") {
              const tx = -catSize * 0.42 + s.peekSlide * catSize * 0.36;
              ctx.translate(tx, s.peekY - catSize * 0.02);
              ctx.rotate(16 * s.peekSlide * DEG);
              ctx.scale(unit * s.scaleX, unit * s.scaleY);
            } else {
              const tx = W + catSize * 0.42 - s.peekSlide * catSize * 0.36;
              ctx.translate(tx, s.peekY - catSize * 0.02);
              ctx.rotate(-16 * s.peekSlide * DEG);
              ctx.scale(-unit * s.scaleX, unit * s.scaleY);
            }
            drawFrontRig(1);
            ctx.restore();
          }
        } else {
          const airLift = Math.max(s.dragLift, s.dropLandingPending ? -s.hopY : 0);
          const pivotOffsetY = -catSize * 0.58 * clamp(airLift / 38, 0, 1);
          ctx.save();
          ctx.translate(
            drawX,
            drawY + s.hopY - s.dragLift - verticalWalkBob + pivotOffsetY,
          );
          ctx.rotate((s.bodyTilt + s.dragSwingAngle) * DEG);
          ctx.translate(0, -pivotOffsetY);
          ctx.scale(unit * (s.scaleX - breath * 0.5), unit * (s.scaleY + breath));

          const hasTurnaround = Boolean(turnRef.current[0] && turnRef.current[6] && turnRef.current[12]);
          const hasWalkFrames = Boolean(walkRRef.current[0] && walkLRef.current[0]);
          const horizontalWalk =
            !isHeld &&
            !s.dropLandingPending &&
            walkingAmt > 0.25 &&
            Math.abs(s.vx) >= Math.abs(s.vy) * 0.65 &&
            hasWalkFrames;
          const useFrontNow =
            isHeld ||
            s.dropLandingPending ||
            (!horizontalWalk && !(hasTurnaround && yawDistFromFront >= 8));

          if (useFrontNow !== s.wasFrontRig) {
            s.wasFrontRig = useFrontNow;
            if (!isHeld && !s.dropLandingPending) {
              s.scaleX = 1.04;
              s.scaleY = 0.96;
            }
          }

          if (horizontalWalk) {
            drawWalkCycleFrame(s.vx >= 0, s.walkFramePhase);
          } else if (!isHeld && !s.dropLandingPending && hasTurnaround && yawDistFromFront >= 8) {
            drawTurnaroundFrame(s.yawDeg);
          } else {
            drawFrontRig(1);
          }
          ctx.restore();
        }

        // World-space heart prop (falling & tossing)
        const heartImg = assetsRef.current.prop_heart;
        if (
          heartImg &&
          (s.heartMode === "falling" || s.heartMode === "tossing") &&
          s.heartAlpha > 0.01
        ) {
          const hs = 44 * s.heartScale;
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, s.heartAlpha));
          ctx.translate(s.heartX, s.heartY);
          ctx.rotate(s.heartRot);
          ctx.drawImage(heartImg, -hs / 2, -hs / 2, hs, hs);
          ctx.restore();
        }

        // Particles in world coords
        for (let i = s.particles.length - 1; i >= 0; i--) {
          const p = s.particles[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            s.particles.splice(i, 1);
            continue;
          }
          const t = p.life / p.maxLife;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.type === "drop") p.vy += 240 * dt;
          else if (p.type !== "zzz" && p.type !== "ring" && p.type !== "dust") p.vy += 115 * dt;

          const alpha = 1 - t;
          ctx.save();
          ctx.globalAlpha = Math.max(0, alpha);
          if (p.type === "ring") {
            ctx.strokeStyle = p.color;
            ctx.lineWidth = 2.4 * (1 - t);
            ctx.beginPath();
            ctx.ellipse(
              p.x,
              p.y,
              p.size * (0.5 + t * 1.4),
              p.size * 0.32 * (0.5 + t * 1.4),
              0,
              0,
              Math.PI * 2,
            );
            ctx.stroke();
          } else if (p.type === "drop") {
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.ellipse(p.x, p.y, p.size * 0.72, p.size * 1.15, 0.25, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.type === "dust") {
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y - 2, p.size * (0.7 + t * 0.6), 0, Math.PI * 2);
            ctx.fill();
          } else if (p.type === "heart") {
            drawHeartParticle(p.x, p.y, p.size * (0.85 + t * 0.25), p.color);
          } else if (p.type === "star") {
            drawStarParticle(p.x, p.y, p.size * (1 - t * 0.25), p.color, p.rot + t * 1.6);
          } else if (p.type === "zzz") {
            ctx.fillStyle = p.color;
            ctx.font = `700 ${Math.round(p.size + t * 6)}px var(--font-sketch), sans-serif`;
            ctx.fillText("z", p.x, p.y);
          }
          ctx.restore();
        }

        ctx.restore();
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact, fullScreen]);

  // Direct hit-zone & drag interaction (works on both inline canvas and tight fullScreen hitbox!)
  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    const s = simRef.current;
    const now = performance.now();
    const { left: stageL, top: stageT } = getStageMetrics();
    const clickX = e.clientX - stageL;
    const clickY = e.clientY - stageT;

    s.dragging = false;
    s.dragStartX = e.clientX;
    s.dragStartY = e.clientY;
    s.dragBaseX = s.posX;
    s.dragBaseY = s.posY;
    interruptToInteractive(now);
    soundEngine.unlock();

    const relX = clickX - s.posX;
    const relY = clickY - s.posY; // negative = above feet

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - s.dragStartX;
      const dy = ev.clientY - s.dragStartY;
      if ((s.dragging || Math.hypot(dx, dy) > 8) && !compact) {
        const moveNow = performance.now();
        let justStarted = false;
        if (!s.dragging) {
          justStarted = true;
          s.dragging = true;
          s.remoteDragging = false;
          s.remoteDropActive = false;
          s.mode = "idle";
          s.dropLandingPending = false;
          s.dropGlideVx = 0;
          s.dragLastX = ev.clientX;
          s.dragLastTime = moveNow;
          s.dragVx = 0;
          s.dragTrailTimer = 0;
          s.dragPeakSpeed = 0;
          s.dragDizzyUntil = 0;
          s.postDropDizzyUntil = 0;
          setFace("face_pickup", 400);
          soundEngine.playPickup();
          behaviorEventRef.current?.("pickup");
          spawnParticles("star", 2, s.posX, s.posY - 26, "#F6D476");
        } else {
          const moveDt = Math.max(0.008, (moveNow - s.dragLastTime) / 1000);
          const instVx = (ev.clientX - s.dragLastX) / moveDt;
          s.dragVx = clamp(s.dragVx * 0.45 + instVx * 0.55, -950, 950);
          s.dragLastX = ev.clientX;
          s.dragLastTime = moveNow;
        }
        const { W, H } = getStageMetrics();
        s.posX = clamp(s.dragBaseX + dx, 40, Math.max(40, W - 40));
        s.posY = clamp(s.dragBaseY + dy, 96, Math.max(96, H - 12));
        emitLocalDrag(justStarted ? "start" : "move", W, H, s.posX, s.posY, s.dragVx);
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      const upNow = performance.now();
      if (s.dragging) {
        const { W, H } = getStageMetrics();
        const dropGlideVx = clamp(s.dragVx * 0.16, -180, 180);
        const predictedLandX = clamp(s.posX + dropGlideVx * 0.22, 40, Math.max(40, W - 40));
        const willBeDizzy = s.dragPeakSpeed >= 360 || Math.abs(dropGlideVx) >= 60;
        emitLocalDrag("end", W, H, predictedLandX, s.posY, s.dragVx, willBeDizzy);

        s.dragging = false;
        s.hopY = -Math.max(22, s.dragLift);
        s.hopVy = -45;
        s.dragLift = 0;
        s.dropLandingPending = true;
        s.dropGlideVx = dropGlideVx;
        setFace("face_falling", 600);
        s.yawTargetDeg = 0;
        s.targetX = s.posX;
        s.targetY = s.posY;
        s.escapingObstacle = false;
        if (s.reducedMotion) {
          const catSize = computeCatSize(W, H, fullScreen, compact);
          s.hopY = 0;
          s.hopVy = 0;
          s.dropLandingPending = false;
          s.dropGlideVx = 0;
          s.dragSwingAngle = 0;
          s.nextBehaviorAt = upNow + 9500 + Math.random() * 2000;
          soundEngine.playDropLand(false);
          behaviorEventRef.current?.("drop");
          if (fullScreen && !isSpotSafe(s.posX, s.posY, catSize, W, H, obstaclesRef.current)) {
            const safe = findNearestSafeSpot(
              s.posX,
              s.posY,
              catSize,
              W,
              H,
              obstaclesRef.current,
              s.homeX,
              s.homeY,
            );
            s.targetX = safe.x;
            s.targetY = safe.y;
            s.mode = "walk_to";
            s.modeStartedAt = upNow;
            s.escapingObstacle = true;
          }
        }
        return;
      }

      if (Math.abs(relX) > 36 && relY > -42) {
        setFace("face_grumpy", 1400);
        s.yawTargetDeg = relX > 0 ? 150 : 210;
        setTimeout(() => {
          if (simRef.current.mode === "idle") simRef.current.yawTargetDeg = 0;
        }, 900);
        s.tailImpulse = -36;
        soundEngine.playGrumpy();
        onFunnyPoke?.("tail");
      } else if (relY < -52) {
        setFace(Math.random() > 0.4 ? "face_shy" : "face_happy_squint", 1500);
        s.yawTargetDeg = 0;
        s.scaleX = 1.07;
        s.scaleY = 0.93;
        s.headDropTarget = 3.5;
        s.tailImpulse = 24;
        spawnParticles("heart", 4, s.posX, s.posY - 82);
        soundEngine.playPurr();
        onPet?.();
      } else {
        startHappyTwirl(now);
        soundEngine.playChirp();
        onFunnyPoke?.("belly");
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  if (fullScreen) {
    return (
      <div
        className="fixed left-0 right-0 z-20 overflow-hidden pointer-events-none"
        style={{
          top: "var(--vv-offset-top, 0px)",
          height: "var(--vv-height, 100dvh)",
        }}
      >
        {/* Viewport-locked transparent pass-through canvas (1:1 aspect ratio, NEVER blocks UI clicks!) */}
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="absolute inset-0 h-full w-full pointer-events-none"
        />

        {/* Tight cat-sized interactive hitbox that follows the kitten everywhere */}
        <div
          ref={hitBoxRef}
          role="button"
          tabIndex={-1}
          onPointerDown={handlePointerDown}
          aria-label="Bé mèo vẽ tay tương tác 360 độ — chạm đầu để vuốt, chạm bụng để xoay 360°, chạm đuôi để chọc, hoặc kéo đi khắp màn hình"
          className="absolute left-0 top-0 z-10 cursor-grab active:cursor-grabbing touch-none no-select"
          style={{ width: 96, height: 110, willChange: "transform" }}
        />

        {/* Comic speech bubble following the kitten's live position */}
        {bubble && (
          <div
            ref={bubbleWrapRef}
            onClick={onBubbleClick}
            role={onBubbleClick ? "button" : undefined}
            tabIndex={onBubbleClick ? 0 : undefined}
            onKeyDown={
              onBubbleClick
                ? (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onBubbleClick();
                  }
                }
                : undefined
            }
            aria-label={onBubbleClick ? "Xem tiếp hoặc mở lịch sử trò chuyện" : undefined}
            className={`absolute left-0 top-0 z-20 w-max max-w-[min(248px,calc(100vw-24px))] whitespace-normal ${
              onBubbleClick ? "pointer-events-auto cursor-pointer" : "pointer-events-none"
            }`}
            style={{ willChange: "transform" }}
          >
            <div key={bubble.id} className="anim-bubble-in">
              <div
                className="font-sketch relative rounded-[18px_22px_17px_21px] border-[2.4px] border-[var(--ink)] bg-[var(--paper)] px-3.5 py-1.5 text-center font-bold tracking-wide leading-snug break-words"
                style={{
                  boxShadow: "3px 3px 0 var(--ink)",
                  color: bubble.accentHex || "var(--ink)",
                  fontSize:
                    bubble.text.length > 26
                      ? "0.82rem"
                      : bubble.text.length > 12
                        ? "0.9rem"
                        : "1.04rem",
                }}
              >
                {bubble.text}
                {bubble.subtext && (
                  <span className="ml-1.5 font-sans text-[0.72rem] font-semibold text-[var(--ink-soft)]">
                    {bubble.subtext}
                  </span>
                )}
                {bubble.queueCount && bubble.queueCount > 0 ? (
                  <span className="ml-1.5 inline-flex items-center rounded-full border-[1.5px] border-[var(--ink)] bg-[var(--butter-pastel)] px-1.5 text-[0.66rem] font-extrabold text-[var(--ink)]">
                    +{bubble.queueCount}
                  </span>
                ) : null}
                <span
                  ref={bubbleTailRef}
                  aria-hidden="true"
                  className="absolute -bottom-[8px] left-1/2 h-3 w-3 border-r-[2.4px] border-b-[2.4px] border-[var(--ink)] bg-[var(--paper)]"
                  style={{ transform: "translateX(-50%) rotate(45deg)" }}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative w-full flex items-end justify-center no-select ${compact ? "h-[168px] max-w-[260px]" : "h-[208px] max-w-[440px]"
        }`}
    >
      {bubble && (
        <div
          key={bubble.id}
          className="anim-comic-pop pointer-events-none absolute -top-1 left-1/2 z-20 w-max max-w-[calc(100vw-24px)] whitespace-normal"
        >
          <div
            className="font-sketch relative rounded-[18px_22px_17px_21px] border-[2.4px] border-[var(--ink)] bg-[var(--paper)] px-3.5 py-1 text-center font-extrabold tracking-wide"
            style={{
              boxShadow: "3px 3px 0 var(--ink)",
              color: bubble.accentHex || "var(--ink)",
              fontSize: bubble.text.length > 10 ? "0.94rem" : "1.1rem",
            }}
          >
            {bubble.text}
            {bubble.subtext && (
              <span className="ml-1.5 font-sans text-[0.72rem] font-semibold text-[var(--ink-soft)]">
                {bubble.subtext}
              </span>
            )}
            <span
              aria-hidden="true"
              className="absolute -bottom-[8px] left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-r-[2.4px] border-b-[2.4px] border-[var(--ink)] bg-[var(--paper)]"
            />
          </div>
        </div>
      )}

      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        aria-label="Bé mèo vẽ tay tương tác 360 độ"
        className="w-full h-full cursor-pointer touch-none"
      />
    </div>
  );
}
