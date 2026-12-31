"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { KNOCK_KIND_MAP, type KnockKind } from "@/lib/types";
import { soundEngine } from "@/lib/soundEngine";
import { useBoilFilter } from "./SketchFilters";

interface BoopButtonProps {
  kind: KnockKind;
  disabled?: boolean;
  compact?: boolean;
  hasDraftText?: boolean;
  sendingMessage?: boolean;
  onSendMessage?: () => void;
  onLocalTap: (intensity: number, beatCount: number) => void;
  onChargeChange: (progress: number, charging: boolean) => void;
  onCommitKnock: (intensity: number, rhythmMs: number[]) => void;
}

const HOLD_THRESHOLD_MS = 420;
const MAX_CHARGE_MS = 1750;
const COMBO_WINDOW_MS = 760;
const MAX_BEATS = 6;

/**
 * The signature single giant tactile cushion button ("CỐC CỐC!").
 * Supports:
 *   1. Single tap -> instant 0ms sound + cat bonk
 *   2. Rapid multi-tap combo (up to 6 beats) -> preserves exact rhythm offsets!
 *   3. Press & hold (>= 420ms) -> butter-pastel charge ring -> Super Knock!
 */
export function BoopButton({
  kind,
  disabled = false,
  compact = false,
  hasDraftText = false,
  sendingMessage = false,
  onSendMessage,
  onLocalTap,
  onChargeChange,
  onCommitKnock,
}: BoopButtonProps) {
  const boilFilter = useBoilFilter(true);
  const [pressed, setPressed] = useState(false);
  const [charge, setCharge] = useState(0); // 0..1
  const [comboCount, setComboCount] = useState(0);
  const [ripples, setRipples] = useState<number[]>([]);

  const pointerDownAtRef = useRef<number | null>(null);
  const isChargingRef = useRef(false);
  const chargeRafRef = useRef<number>(0);
  const lastTickRef = useRef(0);

  // Combo accumulator state
  const comboOffsetsRef = useRef<number[]>([]);
  const comboFirstAtRef = useRef<number>(0);
  const comboTimerRef = useRef<number>(0);

  const meta = KNOCK_KIND_MAP[kind];

  const flushCombo = useCallback(() => {
    if (comboTimerRef.current) {
      window.clearTimeout(comboTimerRef.current);
      comboTimerRef.current = 0;
    }
    const offsets = comboOffsetsRef.current;
    if (offsets.length === 0) return;

    const payloadOffsets = [...offsets];
    comboOffsetsRef.current = [];
    comboFirstAtRef.current = 0;
    setComboCount(0);

    // Light tap base intensity scales gently with combo energy
    const intensity = Math.min(0.65, 0.34 + (payloadOffsets.length - 1) * 0.06);
    onCommitKnock(intensity, payloadOffsets);
  }, [onCommitKnock]);

  const spawnRipple = () => {
    const id = Date.now() + Math.random();
    setRipples((prev) => [...prev.slice(-2), id]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((item) => item !== id));
    }, 560);
  };

  const stopChargeLoop = useCallback(() => {
    if (chargeRafRef.current) {
      window.cancelAnimationFrame(chargeRafRef.current);
      chargeRafRef.current = 0;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopChargeLoop();
      if (comboTimerRef.current) window.clearTimeout(comboTimerRef.current);
    };
  }, [stopChargeLoop]);

  const handlePressStart = () => {
    if (disabled) return;
    if (hasDraftText) {
      soundEngine.unlock();
      soundEngine.playButtonClick(true);
      setPressed(true);
      return;
    }
    soundEngine.unlock();
    soundEngine.playButtonClick(true);
    setPressed(true);
    isChargingRef.current = false;

    const startTime = performance.now();
    pointerDownAtRef.current = startTime;

    const loop = (now: number) => {
      const elapsed = now - startTime;
      if (elapsed >= HOLD_THRESHOLD_MS) {
        if (!isChargingRef.current) {
          isChargingRef.current = true;
          // Flush any pending short taps before entering hold-charge
          if (comboOffsetsRef.current.length > 0) {
            flushCombo();
          }
        }
        const raw = (elapsed - HOLD_THRESHOLD_MS) / (MAX_CHARGE_MS - HOLD_THRESHOLD_MS);
        const progress = Math.max(0, Math.min(1, raw));
        setCharge(progress);
        onChargeChange(progress, true);

        if (now - lastTickRef.current > 155 - progress * 70) {
          lastTickRef.current = now;
          soundEngine.playChargeTick(progress);
        }
      }
      if (pointerDownAtRef.current !== null && elapsed < MAX_CHARGE_MS + 800) {
        chargeRafRef.current = window.requestAnimationFrame(loop);
      }
    };

    chargeRafRef.current = window.requestAnimationFrame(loop);
  };

  const handlePressEnd = () => {
    if (hasDraftText) {
      if (!pressed) return;
      setPressed(false);
      if (!sendingMessage) {
        spawnRipple();
        onSendMessage?.();
      }
      return;
    }
    if (pointerDownAtRef.current === null) return;
    const elapsed = performance.now() - pointerDownAtRef.current;
    pointerDownAtRef.current = null;
    stopChargeLoop();
    setPressed(false);

    if (isChargingRef.current) {
      // Release charged Super Knock immediately!
      const intensity = Math.max(
        0.65,
        Math.min(1, 0.55 + (elapsed - HOLD_THRESHOLD_MS) / (MAX_CHARGE_MS - HOLD_THRESHOLD_MS) * 0.45),
      );
      isChargingRef.current = false;
      setCharge(0);
      onChargeChange(0, false);

      spawnRipple();
      soundEngine.playKind(kind, intensity);
      onLocalTap(intensity, 1);
      onCommitKnock(intensity, [0]);
      return;
    }

    onChargeChange(0, false);

    // Quick tap -> play immediately + add to combo rhythm buffer
    const now = performance.now();
    spawnRipple();

    if (comboOffsetsRef.current.length === 0) {
      comboFirstAtRef.current = now;
      comboOffsetsRef.current = [0];
    } else {
      const offset = Math.round(now - comboFirstAtRef.current);
      if (comboOffsetsRef.current.length < MAX_BEATS && offset < 3200) {
        comboOffsetsRef.current.push(offset);
      } else {
        flushCombo();
        comboFirstAtRef.current = now;
        comboOffsetsRef.current = [0];
      }
    }

    const count = comboOffsetsRef.current.length;
    setComboCount(count);
    const localIntensity = Math.min(0.62, 0.35 + (count - 1) * 0.05);
    soundEngine.playKind(kind, localIntensity);
    onLocalTap(localIntensity, count);

    if (comboTimerRef.current) window.clearTimeout(comboTimerRef.current);
    if (count >= MAX_BEATS) {
      flushCombo();
    } else {
      comboTimerRef.current = window.setTimeout(flushCombo, COMBO_WINDOW_MS);
    }
  };

  const handleCancel = () => {
    pointerDownAtRef.current = null;
    stopChargeLoop();
    setPressed(false);
    if (isChargingRef.current) {
      isChargingRef.current = false;
      setCharge(0);
      onChargeChange(0, false);
    }
  };

  // Ring geometry for oil-pastel hold-charge progress
  const ringPerimeter = 590;
  const dashOffset = ringPerimeter * (1 - charge);

  return (
    <div className="relative flex items-center justify-center w-full max-w-[290px] mx-auto my-0.5">
      {/* Subtle ink ripples on press */}
      {ripples.map((rid) => (
        <span
          key={rid}
          aria-hidden="true"
          className="anim-burst pointer-events-none absolute -inset-3 rounded-[36px_30px_38px_32px] border-[3px] border-[var(--ink)] opacity-45"
        />
      ))}

      {/* Butter-pastel charge ring around button */}
      {charge > 0.01 && (
        <svg
          aria-hidden="true"
          viewBox="0 0 280 120"
          preserveAspectRatio="none"
          className="pointer-events-none absolute -inset-2.5 w-[calc(100%+20px)] h-[calc(100%+20px)] overflow-visible"
        >
          <rect
            x="8"
            y="8"
            width="264"
            height="104"
            rx="32"
            fill="none"
            stroke="#F5CE5B"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={ringPerimeter}
            strokeDashoffset={dashOffset}
            style={{ filter: boilFilter }}
          />
          <rect
            x="8"
            y="8"
            width="264"
            height="104"
            rx="32"
            fill="none"
            stroke="#261F1B"
            strokeWidth="2.5"
            strokeDasharray="10 8"
            opacity="0.45"
          />
        </svg>
      )}

      {/* Hand-drawn button container with off-register oil-tangerine marker fill */}
      <button
        type="button"
        disabled={disabled || sendingMessage}
        aria-label={
          hasDraftText
            ? "Gửi tin nhắn qua bé mèo"
            : `${meta.label} — chạm để gõ, bấm liên tiếp để gửi nhịp, hoặc nhấn giữ để nạp lực mạnh`
        }
        onPointerDown={(e) => {
          if (hasDraftText) e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          handlePressStart();
        }}
        onPointerUp={handlePressEnd}
        onPointerCancel={handleCancel}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            handlePressStart();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            handlePressEnd();
          }
        }}
        className={`group relative w-full ${compact ? "min-h-[62px]" : "min-h-[96px]"} cursor-pointer border-0 bg-transparent p-0 focus-visible:outline-offset-4 no-select disabled:opacity-60`}
        style={{
          touchAction: "none",
          transform: pressed
            ? "translate(4px, 5px) scale(0.975)"
            : charge > 0
              ? `scale(${1 + charge * 0.03})`
              : "translate(0, 0) rotate(-0.8deg)",
          transition: pressed
            ? "transform 0.08s ease-out"
            : "transform 0.24s cubic-bezier(0.34, 1.56, 0.64, 1)",
        }}
      >
        {/* SVG hand-drawn cushion silhouette (hard offset ink shadow + misregistered color fill) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 280 106"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full overflow-visible"
          style={{ filter: boilFilter }}
        >
          {/* Hard comic ink shadow (shrinks when pressed) */}
          <path
            d="M12 52 C12 20 34 8 140 8 C246 8 268 20 268 52 C268 84 246 96 140 96 C34 96 12 84 12 52 Z"
            fill="#5A4337"
            transform={pressed ? "translate(2, 2)" : "translate(6, 7)"}
          />
          {/* Off-register cream base */}
          <path
            d="M12 52 C12 20 34 8 140 8 C246 8 268 20 268 52 C268 84 246 96 140 96 C34 96 12 84 12 52 Z"
            fill="#FFF9EF"
          />
          {/* Off-register oil pastel marker fill shifted slightly for human print feel */}
          <path
            d="M16 53 C16 23 37 12 140 12 C243 12 264 23 264 53 C264 81 243 92 140 92 C37 92 16 81 16 53 Z"
            fill={hasDraftText ? "#A7CD8E" : charge > 0.15 ? "#F8DE88" : meta.accentHex}
            transform="translate(3, 3.5)"
            opacity={pressed ? 0.96 : 0.9}
            style={{ mixBlendMode: "multiply" }}
          />
          {/* Subtle hand-drawn highlight scribble along upper left */}
          <path
            d="M42 22 Q72 15 104 18"
            fill="none"
            stroke="#FFF9EF"
            strokeWidth="4.2"
            strokeLinecap="round"
            opacity="0.62"
          />
          {/* Bold felt-tip outline */}
          <path
            d="M12 52 C12 20 34 8 140 8 C246 8 268 20 268 52 C268 84 246 96 140 96 C34 96 12 84 12 52 Z"
            fill="none"
            stroke="#5A4337"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        {/* Button label */}
        <span className={`font-sketch relative z-10 flex flex-col items-center justify-center ${compact ? "px-6 pt-2 pb-2" : "px-8 pt-4 pb-3.5"} text-[var(--paper)]`}>
          <span
            className={`${compact ? "text-[1.22rem] sm:text-[1.35rem]" : "text-[1.52rem] sm:text-[1.64rem]"} font-extrabold leading-[1.15] tracking-wide text-[var(--ink)]`}
          >
            {hasDraftText
              ? sendingMessage
                ? "ĐANG GỬI…"
                : "GỬI TIN!"
              : charge > 0.12
                ? charge >= 0.95
                  ? "THẢ RA!"
                  : "ĐANG NẠP…"
                : `${meta.label.toUpperCase()}!`}
          </span>
          <span
            className={`mt-0.5 font-sans ${compact ? "text-[0.65rem]" : "text-[0.7rem] sm:text-[0.73rem]"} font-semibold text-[var(--ink)] opacity-80 whitespace-nowrap`}
          >
            {hasDraftText
              ? `Bấm hoặc Enter · kèm ${meta.shortLabel}`
              : comboCount > 1
                ? `Nhịp ×${comboCount} — tiếp nào!`
                : charge > 0.12
                  ? "Gõ siêu to luôn đó"
                  : "Chạm nhanh · Giữ nạp lực"}
          </span>
        </span>
      </button>
    </div>
  );
}
