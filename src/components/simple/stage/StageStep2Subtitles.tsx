import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import type { StoryPart } from "@/lib/simple/schemas";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { resolveSentenceTimings } from "@/lib/simple/subtitle-timing";
import { PageNavigator, type PageNavigatorExternalState } from "@/components/simple/PageNavigator";
import { formatMmSs } from "@/lib/simple/session-timer";
import { useRegisterSessionFooter } from "@/components/simple/SessionWorkspaceContext";

interface StageStep2SubtitlesProps {
  story: StoryPart;
  audioSpeed: 0.75 | 1 | 1.25;
  showVerifiedArabic: boolean;
  reduceMotion: boolean;
  showDevMetrics: boolean;
  initialSentenceIndex?: number;
  sessionPaused?: boolean;
  onChangeSpeed: (speed: 0.75 | 1 | 1.25) => void;
  onProgressReport?: (sentenceIndex: number, totalSentences: number) => void;
  onBackStep?: () => void;
  onCompleteStep: () => void;
}

export function StageStep2Subtitles({
  story,
  audioSpeed,
  showVerifiedArabic,
  reduceMotion,
  showDevMetrics,
  initialSentenceIndex = 0,
  sessionPaused = false,
  onChangeSpeed,
  onProgressReport,
  onBackStep,
  onCompleteStep,
}: StageStep2SubtitlesProps) {
  const [subtitleMode, setSubtitleMode] = useState<"en" | "en_ar">(
    showVerifiedArabic ? "en_ar" : "en",
  );
  const [playMode, setPlayMode] = useState<"idle" | "story" | "sentence">("idle");

  const timedSentences = useMemo(
    () => resolveSentenceTimings(story.sentences, story.durationSec),
    [story.sentences, story.durationSec],
  );
  const clampedStart = Math.max(
    0,
    Math.min(Math.max(0, timedSentences.length - 1), initialSentenceIndex),
  );
  const [activeSentenceIdx, setActiveSentenceIdx] = useState(clampedStart);
  const [elapsedMs, setElapsedMs] = useState(timedSentences[clampedStart]?.resolvedStartMs ?? 0);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [navState, setNavState] = useState<PageNavigatorExternalState | null>(null);
  const mountedRef = useRef(true);

  const audioTrackSentences = useMemo(
    () =>
      timedSentences.map((s) => ({
        text: s.text,
        startMs: s.resolvedStartMs,
        endMs: s.resolvedEndMs,
      })),
    [timedSentences],
  );

  useEffect(() => {
    mountedRef.current = true;
    onProgressReport?.(clampedStart + 1, timedSentences.length);
    return () => {
      mountedRef.current = false;
      audioManager.stop();
    };
  }, []);

  useEffect(() => {
    if (sessionPaused && playMode !== "idle") {
      audioManager.stop();
      setPlayMode("idle");
    }
  }, [sessionPaused, playMode]);

  const playFromSentence = useCallback(
    async (idx: number, singleSentenceOnly: boolean) => {
      const row = timedSentences[idx];
      if (!row) return;
      setActiveSentenceIdx(idx);
      setWarningMsg(null);
      setPlayMode(singleSentenceOnly ? "sentence" : "story");

      await audioManager.playTrack({
        rawUrl: story.audioUrl,
        fallbackText: row.text,
        sentences: audioTrackSentences,
        startIndex: idx,
        singleSentenceOnly,
        rate: audioSpeed,
        startMs: row.resolvedStartMs,
        ...(singleSentenceOnly ? { endMs: row.resolvedEndMs } : {}),
        onTimeMs: (ms) => {
          if (!mountedRef.current) return;
          setElapsedMs(ms);
        },
        onSentenceChange: (nextIdx) => {
          if (!mountedRef.current) return;
          if (!singleSentenceOnly) {
            setActiveSentenceIdx(nextIdx);
            onProgressReport?.(nextIdx + 1, timedSentences.length);
          }
        },
        onWarning: (msg) => {
          if (mountedRef.current) setWarningMsg(msg);
        },
        onEnded: () => {
          if (mountedRef.current) setPlayMode("idle");
        },
      });
    },
    [timedSentences, story.audioUrl, audioTrackSentences, audioSpeed, onProgressReport],
  );

  const toggleStoryPlay = () => {
    if (playMode === "story") {
      audioManager.stop();
      setPlayMode("idle");
    } else {
      void playFromSentence(activeSentenceIdx, false);
    }
  };

  const handlePlaySentence = () => {
    if (playMode === "sentence") {
      audioManager.stop();
      setPlayMode("idle");
    } else {
      void playFromSentence(activeSentenceIdx, true);
    }
  };

  useRegisterSessionFooter(
    {
      backLabel: "Back",
      backDisabled: !navState?.canGoBack && !onBackStep,
      onBack: () => {
        audioManager.stop();
        setPlayMode("idle");
        if (navState?.canGoBack) {
          navState.goBack();
        } else {
          onBackStep?.();
        }
      },
      primaryLabel: navState?.canGoNext ? "Next sentence" : "Next: Pick words",
      onPrimary: () => {
        audioManager.stop();
        setPlayMode("idle");
        if (navState?.canGoNext) {
          navState.goNext();
        } else {
          onCompleteStep();
        }
      },
      pageIndex: navState?.currentIndex ?? activeSentenceIdx,
      totalPages: timedSentences.length,
      onJumpPage: (idx) => navState?.jumpToPage(idx),
      centerStat: `${activeSentenceIdx + 1} of ${timedSentences.length}`,
    },
    [navState, activeSentenceIdx, timedSentences.length, onBackStep, onCompleteStep],
  );

  const currentSentence = timedSentences[activeSentenceIdx];

  return (
    <div className="dh-fade-up dh-two-col">
      {/* Main Subtitled Reading Workspace */}
      <div className="flex min-h-0 flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleStoryPlay}
              aria-pressed={playMode === "story"}
              className="dh-simple-btn dh-simple-btn-primary h-10 px-4 text-xs"
            >
              {playMode === "story" ? (
                <Pause className="size-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Play className="size-3.5 fill-current" aria-hidden="true" />
              )}
              <span>{playMode === "story" ? "Pause story" : "Play story"}</span>
            </button>

            <button
              type="button"
              onClick={handlePlaySentence}
              aria-pressed={playMode === "sentence"}
              className="dh-simple-btn dh-simple-btn-surface h-10 px-4 text-xs"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>{playMode === "sentence" ? "Stop line" : "Play sentence"}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSubtitleMode((m) => (m === "en" ? "en_ar" : "en"))}
              className="dh-simple-btn dh-simple-btn-surface h-10 px-4 text-xs"
            >
              Subtitles: {subtitleMode === "en_ar" ? "EN + AR" : "EN"}
            </button>
            <button
              type="button"
              onClick={() => {
                const nextRate = audioSpeed === 0.75 ? 1 : audioSpeed === 1 ? 1.25 : 0.75;
                onChangeSpeed(nextRate);
              }}
              className="dh-simple-btn dh-simple-btn-surface h-10 px-4 text-xs"
            >
              {audioSpeed}x
            </button>
          </div>
        </div>

        {warningMsg && (
          <p
            role="status"
            className="rounded-xl border border-[#ffb454]/40 bg-[#ffb454]/10 px-3 py-2 text-xs text-[#ffb454]"
          >
            {warningMsg}
          </p>
        )}

        <div className="min-h-[280px] flex-1">
          <PageNavigator
            totalPages={timedSentences.length}
            initialIndex={clampedStart}
            syncToIndex={activeSentenceIdx}
            autoAdvanceEnabled={false}
            reduceMotion={reduceMotion}
            showDevMetrics={showDevMetrics}
            hideFooterBar
            handleArrowKeys={false}
            onNavStateChange={setNavState}
            onPageChange={(idx) => {
              setActiveSentenceIdx(idx);
              onProgressReport?.(idx + 1, timedSentences.length);
              const row = timedSentences[idx];
              if (row) setElapsedMs(row.resolvedStartMs);
              if (playMode === "story") {
                void playFromSentence(idx, false);
              } else {
                audioManager.stop();
                setPlayMode("idle");
              }
            }}
            onCompleteStageRequest={() => {
              audioManager.stop();
              onCompleteStep();
            }}
            renderPage={(pageIdx) => {
              const prev = pageIdx > 0 ? timedSentences[pageIdx - 1] : null;
              const current = timedSentences[pageIdx];
              const next = pageIdx < timedSentences.length - 1 ? timedSentences[pageIdx + 1] : null;

              return (
                <div className="space-y-5 py-2">
                  {prev && (
                    <p className="dh-simple-reading font-bold text-[#5d5658]">{prev.text}</p>
                  )}

                  {current && (
                    <p className="inline-block border-b-2 border-[#2fd37a] pb-2 font-extrabold leading-[1.3] text-[#f4f1f0] text-[clamp(24px,2.4vw+12px,42px)] max-w-[65ch]">
                      {current.text}
                    </p>
                  )}

                  {next && (
                    <p className="dh-simple-reading font-bold text-[#5d5658]">{next.text}</p>
                  )}

                  {subtitleMode === "en_ar" && current?.arabic ? (
                    <p dir="rtl" className="dh-ar pt-3 text-lg font-medium text-[#2fd37a]">
                      {current.arabic}
                    </p>
                  ) : subtitleMode === "en_ar" ? (
                    <p className="pt-2 text-xs text-[#a8a2a3]">
                      Arabic line appears only when verified
                    </p>
                  ) : null}
                </div>
              );
            }}
          />
        </div>
      </div>

      {/* Desktop Right Inspector Panel / Mobile Summary Pill */}
      <aside className="dh-two-col-aside space-y-4">
        <div className="dh-simple-card space-y-3 p-4">
          <div className="flex items-center justify-between text-xs text-[#a8a2a3]">
            <span>Progress</span>
            <span className="dh-simple-tabular font-semibold text-[#f4f1f0]">
              {formatMmSs(elapsedMs / 1000)} / {formatMmSs(story.durationSec)}
            </span>
          </div>
          <p className="text-xs text-[#a8a2a3]">
            Use <strong className="text-[#f4f1f0]">Play story</strong> to hear continuously across
            lines, or <strong className="text-[#f4f1f0]">Play sentence</strong> to repeat only this
            line.
          </p>
        </div>

        {currentSentence && currentSentence.newWords.length > 0 && (
          <div className="dh-simple-card space-y-2.5 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-[#2fd37a]">
              Words in this sentence
            </p>
            <div className="flex flex-wrap gap-2">
              {currentSentence.newWords.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => audioManager.speakText(w, audioSpeed)}
                  className="dh-simple-pill min-h-[34px] px-3 text-xs"
                >
                  {w}
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
