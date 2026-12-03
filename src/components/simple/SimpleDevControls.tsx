import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Activity, RotateCcw, Unlock, Wrench } from "lucide-react";
import { useSimpleStore } from "@/lib/simple/store/useSimpleStore";

const BUILD_STAMP_KEY = "dh-simple-build-stamp";
const APP_VERSION = "v2.1";

export function SimpleDevControls({
  stageId,
  onJumpToStep,
}: {
  stageId?: string;
  onJumpToStep?: (step: number) => void;
}) {
  const { settings, progress, updateSettings, updateProgress, resetAll } = useSimpleStore();
  const [minutesInput, setMinutesInput] = useState(String(settings.dailyGoalMinutes));
  const [stepInput, setStepInput] = useState("1");
  const [status, setStatus] = useState<string | null>(null);
  const [buildStamp, setBuildStamp] = useState<string>(`${APP_VERSION} (dev)`);

  useEffect(() => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    const stamp = `${APP_VERSION} · ${now.toISOString().slice(0, 10)} ${hh}:${mm}:${ss}`;
    setBuildStamp(stamp);
    try {
      window.sessionStorage.setItem(BUILD_STAMP_KEY, stamp);
    } catch {
      // ignore
    }
  }, []);

  if (!import.meta.env.DEV) return null;

  return (
    <section
      aria-label="DEV ONLY Simple Mode controls"
      className="dh-simple-card space-y-3 border-dashed border-[#2fd37a]/40 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-[#2fd37a]">
          <Wrench className="size-3.5" aria-hidden="true" />
          DEV ONLY · Simple Mode · Build {buildStamp}
        </span>
        <span className="font-mono text-xs text-[#a8a2a3]">
          Stage {progress.currentStageNumber} · {settings.dailyGoalMinutes}m/day
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            void updateProgress({ devUnlockAllStages: !progress.devUnlockAllStages });
            setStatus(
              !progress.devUnlockAllStages
                ? "Unlocked all stages & grammar stages."
                : "Restored normal stage locks.",
            );
          }}
          className="dh-simple-btn dh-simple-btn-surface min-h-[38px] px-3 text-xs"
        >
          <Unlock className="size-3.5 text-[#2fd37a]" aria-hidden="true" />
          <span>{progress.devUnlockAllStages ? "Simple unlocked" : "Unlock Simple stages"}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            void updateProgress({ devFpsOverlay: !progress.devFpsOverlay });
            setStatus(!progress.devFpsOverlay ? "FPS overlay enabled." : "FPS overlay hidden.");
          }}
          className="dh-simple-btn dh-simple-btn-surface min-h-[38px] px-3 text-xs"
        >
          <Activity className="size-3.5 text-[#ffb454]" aria-hidden="true" />
          <span>{progress.devFpsOverlay ? "Hide FPS" : "Show FPS overlay"}</span>
        </button>

        <div className="flex items-center gap-1.5">
          <label htmlFor="dev-simple-minutes" className="text-xs text-[#a8a2a3]">
            Minutes:
          </label>
          <input
            id="dev-simple-minutes"
            type="number"
            min={30}
            max={360}
            step={15}
            value={minutesInput}
            onChange={(e) => setMinutesInput(e.target.value)}
            className="h-9 w-20 rounded-[10px] border border-[#2b2728] bg-[#0f0d0e] px-2 font-mono text-xs text-[#f4f1f0]"
          />
          <button
            type="button"
            onClick={() => {
              const val = Math.max(30, Math.min(360, Number(minutesInput) || 60));
              void updateSettings({ dailyGoalMinutes: val });
              setMinutesInput(String(val));
              setStatus(`Daily minutes overridden to ${val} min.`);
            }}
            className="dh-simple-btn dh-simple-btn-surface min-h-[36px] px-3 text-xs"
          >
            Set goal
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <label htmlFor="dev-simple-step" className="text-xs text-[#a8a2a3]">
            Step:
          </label>
          <select
            id="dev-simple-step"
            value={stepInput}
            onChange={(e) => setStepInput(e.target.value)}
            className="h-9 rounded-[10px] border border-[#2b2728] bg-[#0f0d0e] px-2 text-xs text-[#f4f1f0]"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((s) => (
              <option key={s} value={s}>
                Step {s}
              </option>
            ))}
          </select>
          {onJumpToStep ? (
            <button
              type="button"
              onClick={() => {
                const step = Number(stepInput) || 1;
                onJumpToStep(step);
                setStatus(`Jumped to step ${step}.`);
              }}
              className="dh-simple-btn dh-simple-btn-surface min-h-[36px] px-3 text-xs"
            >
              Jump
            </button>
          ) : (
            <Link
              to="/learn/session/$stageId"
              params={{ stageId: stageId ?? progress.activeStageId }}
              search={{ step: Number(stepInput) || 1 }}
              className="dh-simple-btn dh-simple-btn-surface min-h-[36px] px-3 text-xs"
            >
              Jump
            </Link>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            void resetAll();
            setStatus("Cleared dh-simple-mode-v2.");
          }}
          className="dh-simple-btn dh-simple-btn-surface min-h-[36px] px-3 text-xs text-[#ff5d5d]"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      {status && (
        <p role="status" className="text-xs text-[#a8a2a3]">
          {status}
        </p>
      )}
    </section>
  );
}
