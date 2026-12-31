"use client";

import { useEffect, useState } from "react";

export interface VisualViewportState {
  height: number;
  offsetTop: number;
  keyboardOpen: boolean;
}

/**
 * Tracks the real visible viewport (`window.visualViewport`) on iOS Safari / Android Chrome
 * so fixed app shells, full-screen canvas stages, and chat drawers stay pinned above
 * the software keyboard without pushing the header off-screen or stretching the canvas.
 */
export function useVisualViewport(): VisualViewportState {
  const [state, setState] = useState<VisualViewportState>({
    height: 0,
    offsetTop: 0,
    keyboardOpen: false,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    const root = document.documentElement;
    const vv = window.visualViewport;
    let baselineHeight = Math.max(window.innerHeight, vv?.height ?? window.innerHeight);
    let lastWidth = Math.round(vv?.width ?? window.innerWidth);
    let rafId = 0;
    let blurTimer: number | null = null;

    const sync = () => {
      rafId = 0;
      const curVv = window.visualViewport;
      const w = Math.round(curVv ? curVv.width : window.innerWidth);
      const h = Math.round(curVv ? curVv.height : window.innerHeight);
      const offsetTop = Math.max(0, Math.round(curVv ? curVv.offsetTop : 0));

      if (Math.abs(w - lastWidth) > 40) {
        lastWidth = w;
        baselineHeight = Math.max(window.innerHeight, h);
      } else {
        baselineHeight = Math.max(baselineHeight, h);
      }

      const activeTag = document.activeElement?.tagName;
      const inputFocused = activeTag === "INPUT" || activeTag === "TEXTAREA";
      const heightDrop = Math.max(window.innerHeight - h, baselineHeight - h);
      const keyboardOpen =
        heightDrop > 110 || (inputFocused && h < baselineHeight - 70);

      root.style.setProperty("--vv-height", `${h}px`);
      root.style.setProperty("--vv-offset-top", `${offsetTop}px`);

      setState((prev) =>
        prev.height === h &&
        prev.offsetTop === offsetTop &&
        prev.keyboardOpen === keyboardOpen
          ? prev
          : { height: h, offsetTop, keyboardOpen },
      );
    };

    const scheduleSync = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(sync);
    };

    const handleFocusOut = () => {
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        blurTimer = null;
        if (window.scrollY !== 0 || window.scrollX !== 0) {
          window.scrollTo(0, 0);
        }
        scheduleSync();
      }, 90);
    };

    sync();
    vv?.addEventListener("resize", scheduleSync);
    vv?.addEventListener("scroll", scheduleSync);
    window.addEventListener("resize", scheduleSync);
    window.addEventListener("orientationchange", scheduleSync);
    window.addEventListener("focusin", scheduleSync);
    window.addEventListener("focusout", handleFocusOut);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      vv?.removeEventListener("resize", scheduleSync);
      vv?.removeEventListener("scroll", scheduleSync);
      window.removeEventListener("resize", scheduleSync);
      window.removeEventListener("orientationchange", scheduleSync);
      window.removeEventListener("focusin", scheduleSync);
      window.removeEventListener("focusout", handleFocusOut);
    };
  }, []);

  return state;
}
