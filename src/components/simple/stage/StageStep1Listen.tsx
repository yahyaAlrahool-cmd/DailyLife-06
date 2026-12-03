import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, SlidersHorizontal } from "lucide-react";
import type { StoryPart } from "@/lib/simple/schemas";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { resolveMediaUrl } from "@/lib/simple/data";
import { resolveSentenceTimings } from "@/lib/simple/subtitle-timing";
import { formatMmSs } from "@/lib/simple/session-timer";
import { useRegisterSessionFooter } from "@/components/simple/SessionWorkspaceContext";

interface StageStep1ListenProps {
  story: StoryPart;
  audioSpeed: 0.75 | 1 | 1.25;
  initialElapsedMs?: number;
  sessionPaused?: boolean;
  onChangeSpeed: (speed: 0.75 | 1 | 1.25) => void;
  onProgressReport?: (elapsedMs: number) => void;
  onCompleteStep: () => void;
}

const WAVE_HEIGHTS = [
  24, 42, 32, 60, 48, 72, 36, 64, 52, 84, 46, 68, 38, 76, 54, 62, 34, 70, 48, 56, 30, 62, 44, 50,
  28, 54, 38, 46, 26, 40,
];

export function StageStep1Listen({
  story,
  audioSpeed,
  initialElapsedMs = 0,
  sessionPaused = false,
  onChangeSpeed,
  onProgressReport,
  onCompleteStep,
}: StageStep1ListenProps) {
  const [playing, setPlaying] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(initialElapsedMs);
  const [showSettings, setShowSettings] = useState(false);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const mountedRef = useRef(true);

  const timedSentences = useMemo(
    () =>
      resolveSentenceTimings(story.sentences, story.durationSec).map((s) => ({
        text: s.text,
        startMs: s.resolvedStartMs,
        endMs: s.resolvedEndMs,
      })),
    [story.sentences, story.durationSec],
  );

  const durationMs = Math.max(1000, story.durationSec * 1000);
  const progressRatio = Math.min(1, elapsedMs / durationMs);
  const fullText = story.sentences.map((s) => s.text).join(" ");
  const coverSrc = resolveMediaUrl(story.coverUrl ?? story.pages[0]?.imageUrl);

  useEffect(() => {
    mountedRef.current = true;
    audioManager.preload(story.audioUrl);
    return () => {
      mountedRef.current = false;
      audioManager.stop();
    };
  }, [story.audioUrl]);

  useEffect(() => {
    if (sessionPaused && playing) {
      audioManager.stop();
      setPlaying(false);
    }
  }, [sessionPaused, playing]);

  const startPlayback = async (restart = false) => {
    const fromMs = restart ? 0 : elapsedMs;
    if (restart) {
      setElapsedMs(0);
      onProgressReport?.(0);
    }
    setWarningMsg(null);
    setPlaying(true);

    const startIdx = restart
      ? 0
      : Math.max(
          0,
          timedSentences.findIndex((s) => fromMs < (s.endMs ?? 0)),
        );

    await audioManager.playTrack({
      rawUrl: story.audioUrl,
      fallbackText: fullText,
      sentences: timedSentences,
      startIndex: startIdx >= 0 ? startIdx : 0,
      rate: audioSpeed,
      startMs: fromMs,
      onTimeMs: (ms) => {
        if (!mountedRef.current) return;
        setElapsedMs(ms);
      },
      onSentenceChange: (idx) => {
        const cur = timedSentences[idx];
        if (cur) onProgressReport?.(cur.startMs ?? idx * 3000);
      },
      onWarning: (msg) => {
        if (mountedRef.current) setWarningMsg(msg);
      },
      onEnded: () => {
        if (!mountedRef.current) return;
        setPlaying(false);
        onProgressReport?.(durationMs);
      },
    });
  };

  const togglePlay = () => {
    if (playing) {
      audioManager.stop();
      setPlaying(false);
      onProgressReport?.(elapsedMs);
    } else {
      void startPlayback(false);
    }
  };

  useRegisterSessionFooter(
    {
      backDisabled: true,
      onBack: null,
      primaryLabel: "Continue to subtitles",
      onPrimary: () => {
        audioManager.stop();
        onProgressReport?.(elapsedMs);
        onCompleteStep();
      },
      centerStat: `${formatMmSs(elapsedMs / 1000)} / ${formatMmSs(story.durationSec)}`,
    },
    [elapsedMs, story.durationSec, onCompleteStep],
  );

  return (
    <div className="dh-fade-up dh-two-col">
      {/* Main Audio Focus */}
      <div className="flex flex-col justify-between gap-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center rounded-full border border-[#2b2728] bg-[#1b1819] px-3 py-1 text-xs font-semibold text-[#a8a2a3]">
            Step A · Just listen
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void startPlayback(true)}
              className="dh-simple-btn dh-simple-btn-surface h-10 px-3 text-xs"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>Replay</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              className="dh-simple-btn dh-simple-btn-surface h-10 px-3 text-xs"
              aria-expanded={showSettings}
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              <span>Speed</span>
            </button>
          </div>
        </div>

        <div className="dh-simple-card px-6 py-8 text-center sm:px-10 sm:py-10">
          <h2 className="text-2xl font-extrabold tracking-tight text-[#f4f1f0] sm:text-4xl">
            Listen to the whole story
          </h2>
          <p className="mt-2 text-sm text-[#a8a2a3] sm:text-base">
            The text is hidden on purpose. Focus on the sounds and rhythm first.
          </p>

          {warningMsg && (
            <p
              role="status"
              className="mx-auto mt-4 max-w-md rounded-xl border border-[#ffb454]/40 bg-[#ffb454]/10 px-3 py-2 text-xs text-[#ffb454]"
            >
              {warningMsg}
            </p>
          )}

          {/* Waveform Visual */}
          <div
            className="mx-auto my-8 flex h-24 max-w-lg items-center justify-center gap-1.5"
            aria-hidden="true"
          >
            {WAVE_HEIGHTS.map((h, i) => {
              const filled = i / WAVE_HEIGHTS.length <= progressRatio;
              return (
                <span
                  key={i}
                  className="w-2 rounded-full transition-colors duration-200"
                  style={{
                    height: `${h}%`,
                    backgroundColor: filled ? "var(--dh-green)" : "#332e30",
                  }}
                />
              );
            })}
          </div>

          {/* Center Controls */}
          <div className="flex items-center justify-center gap-6">
            <span className="dh-simple-tabular text-sm font-semibold text-[#a8a2a3]">
              {formatMmSs(elapsedMs / 1000)}
            </span>

            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? "Pause audio" : "Play story audio"}
              aria-pressed={playing}
              className={`flex size-[76px] items-center justify-center rounded-full bg-[#2fd37a] text-[#072213] shadow-lg transition-transform hover:scale-[1.03] active:scale-[0.98] ${
                playing ? "dh-mic-pulse" : ""
              }`}
            >
              {playing ? (
                <Pause className="size-7 fill-current" aria-hidden="true" />
              ) : (
                <Play className="ml-0.5 size-7 fill-current" aria-hidden="true" />
              )}
            </button>

            <span className="dh-simple-tabular text-sm font-semibold text-[#a8a2a3]">
              {formatMmSs(story.durationSec)}
            </span>
          </div>

          {/* Speed Pills */}
          <div className="mt-7 flex items-center justify-center gap-2">
            {([0.75, 1, 1.25] as const).map((rate) => (
              <button
                key={rate}
                type="button"
                data-active={audioSpeed === rate}
                onClick={() => onChangeSpeed(rate)}
                className="dh-simple-pill min-h-[40px] px-4 text-xs"
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>

        {showSettings && (
          <div className="dh-simple-card dh-fade-up flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
            <span className="font-semibold text-[#f4f1f0]">Default playback speed</span>
            <div className="flex gap-2">
              {([0.75, 1, 1.25] as const).map((rate) => (
                <button
                  key={rate}
                  type="button"
                  data-active={audioSpeed === rate}
                  onClick={() => onChangeSpeed(rate)}
                  className="dh-simple-pill min-h-[36px] px-3 text-xs"
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right Sticky Story Cover Card */}
      <aside className="dh-two-col-aside hidden lg:block">
        <div className="relative flex min-h-[380px] flex-col justify-between overflow-hidden rounded-[24px] border border-[#2b2728] bg-[#164a41] p-6">
          {coverSrc ? (
            <>
              <img
                src={coverSrc}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(180deg, rgba(15, 13, 14, 0.2), rgba(15, 13, 14, 0.85))",
                }}
              />
            </>
          ) : (
            <>
              <div className="mx-auto mt-6 size-20 rounded-full bg-[#ffb454]" aria-hidden="true" />
              <div className="-mx-6 -mb-6 h-36 rounded-t-full bg-[#217a65]/80" aria-hidden="true" />
            </>
          )}
          <div className="relative z-10 mt-auto space-y-1 pt-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#2fd37a]">
              {story.level} · Part {story.partNumber}
            </p>
            <p className="text-xl font-extrabold text-[#f4f1f0]">{story.title}</p>
            <p className="text-xs text-[#a8a2a3]">{story.sentences.length} sentences</p>
          </div>
        </div>
      </aside>
    </div>
  );
}
