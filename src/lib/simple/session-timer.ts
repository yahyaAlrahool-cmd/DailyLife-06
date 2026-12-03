import { useCallback, useEffect, useRef, useState } from "react";

export type PauseReason = "manual" | "hidden" | "idle" | null;

export const IDLE_PAUSE_THRESHOLD_MS = 30_000;

export interface ActiveTimerState {
  activeElapsedSec: number;
  paused: boolean;
  pauseReason: PauseReason;
  lastActivityAtMs: number;
}

export function createInitialTimerState(
  initialElapsedSec = 0,
  nowMs = Date.now(),
): ActiveTimerState {
  return {
    activeElapsedSec: Math.max(0, initialElapsedSec),
    paused: false,
    pauseReason: null,
    lastActivityAtMs: nowMs,
  };
}

export function pauseTimerState(
  state: ActiveTimerState,
  reason: Exclude<PauseReason, null>,
): ActiveTimerState {
  return {
    ...state,
    paused: true,
    pauseReason: state.pauseReason === "manual" ? "manual" : reason,
  };
}

export function resumeTimerState(state: ActiveTimerState, nowMs = Date.now()): ActiveTimerState {
  return {
    ...state,
    paused: false,
    pauseReason: null,
    lastActivityAtMs: nowMs,
  };
}

export function recordTimerActivity(state: ActiveTimerState, nowMs = Date.now()): ActiveTimerState {
  // Manual pause stays paused until user clicks Resume
  if (state.paused && state.pauseReason === "manual") {
    return state;
  }
  // Idle auto-pause wakes on explicit activity
  if (state.paused && state.pauseReason === "idle") {
    return {
      ...state,
      paused: false,
      pauseReason: null,
      lastActivityAtMs: nowMs,
    };
  }
  return {
    ...state,
    lastActivityAtMs: nowMs,
  };
}

export function applyVisibilityChange(
  state: ActiveTimerState,
  hidden: boolean,
  nowMs = Date.now(),
): ActiveTimerState {
  if (hidden) {
    return pauseTimerState(state, "hidden");
  }
  if (state.paused && state.pauseReason === "hidden") {
    return resumeTimerState(state, nowMs);
  }
  return state;
}

export function tickTimerSecond(state: ActiveTimerState, nowMs = Date.now()): ActiveTimerState {
  if (state.paused) return state;
  if (nowMs - state.lastActivityAtMs >= IDLE_PAUSE_THRESHOLD_MS) {
    return pauseTimerState(state, "idle");
  }
  return {
    ...state,
    activeElapsedSec: state.activeElapsedSec + 1,
  };
}

export function formatMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function useActiveSessionTimer(totalPlannedSec: number, initialElapsedSec = 0) {
  const [timer, setTimer] = useState<ActiveTimerState>(() =>
    createInitialTimerState(initialElapsedSec),
  );
  const timerRef = useRef(timer);
  timerRef.current = timer;

  useEffect(() => {
    const interval = setInterval(() => {
      setTimer((prev) => tickTimerSecond(prev, Date.now()));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;

    const onVisibility = () => {
      setTimer((prev) =>
        applyVisibilityChange(prev, document.visibilityState === "hidden", Date.now()),
      );
    };

    let lastRecorded = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - lastRecorded < 500) return;
      lastRecorded = now;
      setTimer((prev) => recordTimerActivity(prev, now));
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pointerdown", onActivity, { passive: true });
    window.addEventListener("keydown", onActivity, { passive: true });
    window.addEventListener("input", onActivity, { passive: true });

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
      window.removeEventListener("input", onActivity);
    };
  }, []);

  const toggleManualPause = useCallback(() => {
    setTimer((prev) =>
      prev.paused ? resumeTimerState(prev, Date.now()) : pauseTimerState(prev, "manual"),
    );
  }, []);

  const resume = useCallback(() => {
    setTimer((prev) => resumeTimerState(prev, Date.now()));
  }, []);

  const reset = useCallback((newElapsedSec = 0) => {
    setTimer(createInitialTimerState(newElapsedSec, Date.now()));
  }, []);

  const remainingSec = Math.max(0, totalPlannedSec - timer.activeElapsedSec);

  return {
    activeElapsedSec: timer.activeElapsedSec,
    remainingSec,
    paused: timer.paused,
    pauseReason: timer.pauseReason,
    toggleManualPause,
    resume,
    reset,
  };
}
