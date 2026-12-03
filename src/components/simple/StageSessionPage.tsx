import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { toast } from "sonner";
import {
  loadCatalog,
  loadGrammarRules,
  loadOxfordLevels,
  loadStoryPart,
  loadWords350,
} from "@/lib/simple/data";
import { buildStagePlan } from "@/lib/simple/plan";
import type {
  CatalogItem,
  GrammarRule,
  OxfordWord,
  SkillAccuracy,
  SpeakingReport,
  StageSessionState,
  StageStepResume,
  StoryPart,
  Word350Entry,
} from "@/lib/simple/schemas";
import { useSimpleStore } from "@/lib/simple/store/useSimpleStore";
import { flushSimpleStoreNow } from "@/lib/simple/store/local";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { evaluatePageArrowKey } from "@/lib/simple/navigator-state";
import { formatMmSs, useActiveSessionTimer } from "@/lib/simple/session-timer";
import {
  enterFullscreenSafely,
  exitFullscreenSafely,
  requestScreenWakeLock,
  type WakeLockController,
} from "@/lib/simple/fullscreen";
import { findGrammarRule, getGrammarStageNode } from "@/lib/simple/grammar-path";
import { buildStageReport } from "@/lib/simple/report-aggregator";
import { UI_STRINGS, pickUi } from "@/content/simple/ui-strings";
import { SimpleConfirmDialog } from "@/components/simple/SimpleConfirmDialog";
import {
  SessionWorkspaceProvider,
  type SessionFooterState,
} from "@/components/simple/SessionWorkspaceContext";
import { StageStep1Listen } from "@/components/simple/stage/StageStep1Listen";
import { StageStep2Subtitles } from "@/components/simple/stage/StageStep2Subtitles";
import { StageStep3PickWords } from "@/components/simple/stage/StageStep3PickWords";
import { StageStep4PracticeWords } from "@/components/simple/stage/StageStep4PracticeWords";
import { StageStep5ReadAndType } from "@/components/simple/stage/StageStep5ReadAndType";
import { StageStep6Grammar } from "@/components/simple/stage/StageStep6Grammar";
import { StageStep7FreeWriting } from "@/components/simple/stage/StageStep7FreeWriting";
import { StageStep8FreeSpeaking } from "@/components/simple/stage/StageStep8FreeSpeaking";
import { StageAnalysisCard } from "@/components/simple/stage/StageAnalysisCard";
import { StageStep9FinalExam } from "@/components/simple/stage/StageStep9FinalExam";

interface StageSessionPageProps {
  stageId: string;
  initialStep?: number;
}

function createFreshSessionState(stageId: string, step = 1): StageSessionState {
  const now = new Date().toISOString();
  return {
    stageId,
    currentStep: Math.min(9, Math.max(1, step)),
    startedAt: now,
    updatedAt: now,
    activeElapsedSec: 0,
    pickedWords: [],
    practicedWords: [],
    typingAccuracyPct: 100,
    typingWpm: 0,
    missedWords: [],
    missedSentences: [],
    grammarCorrectCount: 0,
    grammarTotalCount: 0,
    writingDrafts: [],
    speakingTranscript: "",
    speakingElapsedSec: 0,
    speakingReport: null,
    stepStats: [],
    examResultBySkill: null,
    completed: false,
    currentItemIndex: 1,
    currentItemTotal: 1,
    stepState: {},
  };
}

export function StageSessionPage({ stageId, initialStep }: StageSessionPageProps) {
  const navigate = useNavigate();
  const {
    settings,
    progress,
    myWords,
    stageStates,
    reports,
    grammar,
    updateSettings,
    updateProgress,
    updateGrammar,
    upsertWord,
    saveStageState,
    saveReport,
  } = useSimpleStore();

  const existingSaved = stageStates[stageId] ?? null;
  const [session, setSession] = useState<StageSessionState>(() =>
    existingSaved
      ? {
          ...existingSaved,
          ...(initialStep ? { currentStep: Math.min(9, Math.max(1, initialStep)) } : {}),
        }
      : createFreshSessionState(stageId, initialStep ?? 1),
  );

  const [story, setStory] = useState<StoryPart | null>(null);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [words350, setWords350] = useState<Word350Entry[]>([]);
  const [oxford, setOxford] = useState<OxfordWord[]>([]);
  const [grammarRules, setGrammarRules] = useState<GrammarRule[]>([]);
  const [showingStageAnalysis, setShowingStageAnalysis] = useState(false);
  const [stepBannerVisible, setStepBannerVisible] = useState(false);
  const [confirmBackOpen, setConfirmBackOpen] = useState(false);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);
  const [stepResetNonce, setStepResetNonce] = useState(0);
  const [isFullscreenOverlay, setIsFullscreenOverlay] = useState(false);
  const [footerState, setFooterState] = useState<SessionFooterState>({});
  const [completionInfo, setCompletionInfo] = useState<{
    sessionId: string;
    overallPct: number;
    nextPartId: string | null;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const wakeLockRef = useRef<WakeLockController | null>(null);
  const stepStartElapsedRef = useRef<number>(session.activeElapsedSec);
  const stepBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastArrowAtRef = useRef(0);
  const mountedRef = useRef(true);

  const todayUtcKey = new Date().toISOString().slice(0, 10);
  const studyDayOrdinal = useMemo(() => {
    const loggedDays = Object.keys(progress.minutesByDay).length;
    return Math.max(1, loggedDays + (progress.lastStudyUtcDay === todayUtcKey ? 0 : 1));
  }, [progress.minutesByDay, progress.lastStudyUtcDay, todayUtcKey]);

  const plan = useMemo(
    () => buildStagePlan(settings.dailyGoalMinutes, studyDayOrdinal),
    [settings.dailyGoalMinutes, studyDayOrdinal],
  );
  const totalPlannedSec = plan.perStageMinutes * 60;
  const timer = useActiveSessionTimer(totalPlannedSec, existingSaved?.activeElapsedSec ?? 0);
  const lang = settings.uiLang;

  const latestElapsedRef = useRef(timer.activeElapsedSec);
  latestElapsedRef.current = timer.activeElapsedSec;
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const persistSnapshotImmediately = useCallback(
    (overrideState?: StageSessionState) => {
      const target = overrideState ?? sessionRef.current;
      void saveStageState({
        ...target,
        activeElapsedSec: overrideState ? overrideState.activeElapsedSec : latestElapsedRef.current,
        updatedAt: new Date().toISOString(),
      });
      flushSimpleStoreNow();
    },
    [saveStageState],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      audioManager.stop();
      if (stepBannerTimerRef.current) {
        clearTimeout(stepBannerTimerRef.current);
      }
      persistSnapshotImmediately();
    };
  }, [persistSnapshotImmediately]);

  // Stop active audio cleanly when session pauses or tab hides
  useEffect(() => {
    if (timer.paused) {
      audioManager.stop();
      persistSnapshotImmediately();
    }
  }, [timer.paused, persistSnapshotImmediately]);

  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    const onHiddenOrUnload = () => {
      if (document.visibilityState === "hidden") {
        audioManager.stop();
        persistSnapshotImmediately();
      }
    };
    const onPageUnload = () => {
      audioManager.stop();
      persistSnapshotImmediately();
    };
    document.addEventListener("visibilitychange", onHiddenOrUnload);
    window.addEventListener("beforeunload", onPageUnload);
    window.addEventListener("pagehide", onPageUnload);
    return () => {
      document.removeEventListener("visibilitychange", onHiddenOrUnload);
      window.removeEventListener("beforeunload", onPageUnload);
      window.removeEventListener("pagehide", onPageUnload);
    };
  }, [persistSnapshotImmediately]);

  useEffect(() => {
    if (initialStep && initialStep >= 1 && initialStep <= 9) {
      audioManager.stop();
      setShowingStageAnalysis(false);
      setCompletionInfo(null);
      setSession((prev) =>
        prev.currentStep === initialStep ? prev : { ...prev, currentStep: initialStep },
      );
    }
  }, [initialStep]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      loadStoryPart(stageId),
      loadCatalog(),
      loadWords350(),
      loadOxfordLevels(),
      loadGrammarRules(),
    ]).then(([st, cat, w350, ox, gr]) => {
      if (!active) return;
      setStory(st);
      setCatalog(cat);
      setWords350(w350);
      setOxford(ox);
      setGrammarRules(gr);
    });
    return () => {
      active = false;
    };
  }, [stageId]);

  useEffect(() => {
    if (!settings.fullscreenSessions) return;
    let mounted = true;
    void enterFullscreenSafely(containerRef.current).then((mode) => {
      if (!mounted) return;
      if (mode === "ios_overlay") {
        setIsFullscreenOverlay(true);
      }
    });
    void requestScreenWakeLock().then((ctrl) => {
      if (mounted) wakeLockRef.current = ctrl;
    });
    return () => {
      mounted = false;
      void exitFullscreenSafely();
      void wakeLockRef.current?.release();
    };
  }, [settings.fullscreenSessions]);

  // Idle-scheduled persistence ONLY when structured session state changes (never every 1s timer tick)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const write = () => {
      void saveStageState({
        ...session,
        activeElapsedSec: latestElapsedRef.current,
        updatedAt: new Date().toISOString(),
      });
    };
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(write, { timeout: 600 });
      return () => window.cancelIdleCallback(id);
    }
    const tid = setTimeout(write, 0);
    return () => clearTimeout(tid);
  }, [session, saveStageState]);

  // Browser back-button interception
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.history.pushState({ dhStageGuard: true }, "");
    const onPopState = () => {
      setConfirmBackOpen(true);
      window.history.pushState({ dhStageGuard: true }, "");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const currentStepDef = plan.steps.find((s) => s.step === session.currentStep) ??
    plan.steps[0] ?? {
      step: session.currentStep,
      key: "listen",
      titleEn: "Listen",
      titleAr: "استمع",
      defaultMinutes: 4,
      plannedMinutes: 4,
    };

  const advanceToStep = useCallback(
    (nextStep: number, accuracyForCurrent?: number) => {
      audioManager.stop();
      const elapsedForStep = Math.max(1, latestElapsedRef.current - stepStartElapsedRef.current);
      stepStartElapsedRef.current = latestElapsedRef.current;

      setSession((prev) => {
        const filteredStats = prev.stepStats.filter((st) => st.step !== prev.currentStep);
        const nextStats = [
          ...filteredStats,
          {
            step: prev.currentStep,
            name: currentStepDef.titleEn,
            elapsedSec: elapsedForStep,
            accuracyPct: accuracyForCurrent ?? prev.typingAccuracyPct,
            completed: true,
          },
        ];

        const stepNums = plan.steps.map((s) => s.step);
        const target =
          nextStep < prev.currentStep
            ? Math.max(1, nextStep)
            : (stepNums.find((num) => num >= nextStep) ?? Math.min(9, nextStep));

        return {
          ...prev,
          currentStep: target,
          currentItemIndex: 1,
          currentItemTotal: 1,
          stepStats: nextStats,
        };
      });

      setStepBannerVisible(true);
      if (stepBannerTimerRef.current) clearTimeout(stepBannerTimerRef.current);
      stepBannerTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setStepBannerVisible(false);
      }, 600);
    },
    [currentStepDef.titleEn, plan.steps],
  );

  const goBackPreviousStep = useCallback(() => {
    const idx = plan.steps.findIndex((s) => s.step === session.currentStep);
    if (idx > 0) {
      const prevStep = plan.steps[idx - 1]!.step;
      advanceToStep(prevStep);
    } else if (session.currentStep > 1) {
      advanceToStep(session.currentStep - 1);
    }
  }, [plan.steps, session.currentStep, advanceToStep]);

  const updateResumeMeta = useCallback(
    (itemIndex: number, itemTotal: number, patch?: Partial<StageStepResume>) => {
      setSession((prev) => {
        const sameCounts =
          prev.currentItemIndex === itemIndex && prev.currentItemTotal === itemTotal;
        if (sameCounts && !patch) return prev;
        return {
          ...prev,
          currentItemIndex: itemIndex,
          currentItemTotal: itemTotal,
          ...(patch
            ? {
                stepState: {
                  ...prev.stepState,
                  ...patch,
                },
              }
            : {}),
        };
      });
    },
    [],
  );

  // Single capture-phase arrow key handler for the whole stage session
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (event: KeyboardEvent) => {
      const modalOpen = confirmBackOpen || confirmRestartOpen || Boolean(footerState.modalOpen);
      const el = event.target instanceof HTMLElement ? event.target : null;
      const dir = evaluatePageArrowKey({
        key: event.key,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        metaKey: event.metaKey,
        targetTagName: el?.tagName ?? null,
        isContentEditable: Boolean(el?.isContentEditable),
        isInsideTextRole: Boolean(el?.closest?.('[role="textbox"]')),
        typingInProgress: Boolean(footerState.typingInProgress),
        modalOpen,
      });
      if (!dir) return;

      const now = Date.now();
      if (now - lastArrowAtRef.current < 500) {
        event.preventDefault();
        return;
      }

      if (dir === "next" && footerState.onPrimary && !footerState.primaryDisabled) {
        event.preventDefault();
        lastArrowAtRef.current = now;
        footerState.onPrimary();
      } else if (dir === "prev" && footerState.onBack && !footerState.backDisabled) {
        event.preventDefault();
        lastArrowAtRef.current = now;
        footerState.onBack();
      }
    };

    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [confirmBackOpen, confirmRestartOpen, footerState]);

  const handleExitImmediately = useCallback(() => {
    audioManager.stop();
    persistSnapshotImmediately();
    toast.success(pickUi(UI_STRINGS.session.savedNotice, lang));
    void exitFullscreenSafely();
    void navigate({ to: "/learn/level" });
  }, [persistSnapshotImmediately, lang, navigate]);

  const handleRestartThisStep = useCallback(() => {
    audioManager.stop();
    setConfirmRestartOpen(false);
    setShowingStageAnalysis(false);
    setSession((prev) => {
      const clearedStepState: StageStepResume = { ...prev.stepState };
      if (prev.currentStep === 1) delete clearedStepState.listenElapsedMs;
      if (prev.currentStep === 2) delete clearedStepState.subtitleIndex;
      if (prev.currentStep === 4) delete clearedStepState.wordPracticeIndex;
      if (prev.currentStep === 5) {
        delete clearedStepState.step5Mode;
        delete clearedStepState.step5PageIndex;
        delete clearedStepState.typingPromptIndex;
        delete clearedStepState.typingValue;
        delete clearedStepState.completedTypingIndices;
      }
      if (prev.currentStep === 6) {
        delete clearedStepState.grammarShowingIntro;
        delete clearedStepState.grammarItemIndex;
      }
      if (prev.currentStep === 9) {
        delete clearedStepState.examQuestionIndex;
        delete clearedStepState.examAnswers;
      }
      const next: StageSessionState = {
        ...prev,
        ...(prev.currentStep === 3 ? { pickedWords: [] } : {}),
        ...(prev.currentStep === 4 ? { practicedWords: [] } : {}),
        ...(prev.currentStep === 7 ? { writingDrafts: [] } : {}),
        ...(prev.currentStep === 8
          ? { speakingTranscript: "", speakingElapsedSec: 0, speakingReport: null }
          : {}),
        currentItemIndex: 1,
        stepState: clearedStepState,
      };
      persistSnapshotImmediately(next);
      return next;
    });
    setStepResetNonce((n) => n + 1);
  }, [persistSnapshotImmediately]);

  const handleRestartWholeStage = useCallback(() => {
    audioManager.stop();
    setConfirmRestartOpen(false);
    setShowingStageAnalysis(false);
    setCompletionInfo(null);
    stepStartElapsedRef.current = 0;
    timer.reset(0);
    const fresh = createFreshSessionState(stageId, 1);
    setSession(fresh);
    persistSnapshotImmediately(fresh);
    setStepResetNonce((n) => n + 1);
  }, [stageId, timer, persistSnapshotImmediately]);

  const toggleFullscreen = async () => {
    if (typeof document !== "undefined" && document.fullscreenElement) {
      await exitFullscreenSafely();
      setIsFullscreenOverlay(false);
    } else if (isFullscreenOverlay) {
      setIsFullscreenOverlay(false);
    } else {
      const mode = await enterFullscreenSafely(containerRef.current);
      if (mode === "ios_overlay") setIsFullscreenOverlay(true);
    }
  };

  const handleRecordStep5Metrics = useCallback(
    (m: { accuracyPct: number; wpm: number; missedWords: string[]; missedSentences: string[] }) => {
      setSession((prev) => {
        if (
          prev.typingAccuracyPct === m.accuracyPct &&
          prev.typingWpm === m.wpm &&
          prev.missedWords.length === m.missedWords.length &&
          prev.missedSentences.length === m.missedSentences.length
        ) {
          return prev;
        }
        return {
          ...prev,
          typingAccuracyPct: m.accuracyPct,
          typingWpm: m.wpm,
          missedWords: m.missedWords,
          missedSentences: m.missedSentences,
        };
      });
    },
    [],
  );

  const nextPartId = useMemo(() => {
    if (catalog.length === 0) return null;
    const allParts = catalog.flatMap((c) => c.parts);
    const idx = allParts.indexOf(stageId);
    if (idx >= 0 && idx + 1 < allParts.length) {
      return allParts[idx + 1] ?? null;
    }
    return null;
  }, [catalog, stageId]);

  const handleFinishStageExam = async (
    result: { overallPct: number; bySkill: SkillAccuracy },
    afterAction: "report" | "next" = "report",
  ) => {
    if (!story) return;
    audioManager.stop();
    const grammarNode = getGrammarStageNode(story.grammarStageId);
    const grammarRule = findGrammarRule(grammarRules, grammarNode.primaryRuleId);

    const sessionId = `${stageId}-${Date.now()}`;
    const completedSession: StageSessionState = {
      ...session,
      activeElapsedSec: latestElapsedRef.current,
      examResultBySkill: result.bySkill,
      completed: true,
      updatedAt: new Date().toISOString(),
    };

    const report = buildStageReport({
      sessionId,
      stageTitle: story.title,
      session: completedSession,
      grammarRule,
      examBySkill: result.bySkill,
      previousReports: reports,
    });

    await saveStageState(completedSession);
    await saveReport(report);
    flushSimpleStoreNow();

    const todayKey = new Date().toISOString().slice(0, 10);
    const addedMinutes = Math.max(1, Math.round(latestElapsedRef.current / 60));
    const prevMinutesToday = progress.minutesByDay[todayKey] ?? 0;
    const completedIds = progress.completedStageIds.includes(stageId)
      ? progress.completedStageIds
      : [...progress.completedStageIds, stageId];

    const isNewStudyDay = progress.lastStudyUtcDay !== todayKey;
    await updateProgress({
      completedStageIds: completedIds,
      currentStageNumber:
        progress.currentStageNumber + (progress.completedStageIds.includes(stageId) ? 0 : 1),
      lastStudyUtcDay: todayKey,
      streakDays: isNewStudyDay ? progress.streakDays + 1 : Math.max(1, progress.streakDays),
      minutesByDay: {
        ...progress.minutesByDay,
        [todayKey]: prevMinutesToday + addedMinutes,
      },
    });

    await exitFullscreenSafely();

    if (afterAction === "next" && nextPartId) {
      setCompletionInfo({ sessionId, overallPct: result.overallPct, nextPartId });
      return;
    }

    void navigate({
      to: "/learn/report/$sessionId",
      params: { sessionId },
    });
  };

  const progressFraction = Math.min(1, Math.max(0.05, session.currentStep / 9));
  const activeGrammarNode = story ? getGrammarStageNode(story.grammarStageId) : null;
  const activeGrammarRule =
    story && activeGrammarNode && grammarRules.length > 0
      ? findGrammarRule(grammarRules, activeGrammarNode.primaryRuleId)
      : null;

  const pauseLabel = timer.paused
    ? pickUi(UI_STRINGS.session.resume, lang)
    : pickUi(UI_STRINGS.session.pause, lang);
  const restartLabel = pickUi(UI_STRINGS.session.restart, lang);
  const exitLabel = pickUi(UI_STRINGS.session.exit, lang);
  const fullscreenLabel = isFullscreenOverlay
    ? pickUi(UI_STRINGS.session.fullscreenExit, lang)
    : pickUi(UI_STRINGS.session.fullscreenEnter, lang);

  return (
    <SessionWorkspaceProvider value={{ setFooterState }}>
      <div
        ref={containerRef}
        data-reduce-motion={settings.reduceMotion ? "true" : "false"}
        className={`dh-simple dh-session-shell ${isFullscreenOverlay ? "fixed inset-0 z-50" : ""}`}
      >
        {/* Row 1: Progress Bar + Header Controls + Optional Paused Banner */}
        <div className="w-full shrink-0 border-b border-[#2b2728]/70 bg-[#0f0d0e]">
          <div className="h-1 w-full overflow-hidden bg-[#1b1819]">
            <div
              className="dh-progress-fill h-full w-full bg-[#2fd37a]"
              style={{ transform: `scaleX(${progressFraction})` }}
            />
          </div>

          <header className="dh-session-container flex items-center justify-between gap-3 px-4 py-3 sm:px-8 lg:px-12">
            <div className="flex min-w-0 items-center gap-3">
              <span
                dir={lang === "ar" ? "rtl" : "ltr"}
                className="inline-flex min-h-[34px] shrink-0 items-center rounded-full bg-[#2fd37a] px-3.5 text-xs font-extrabold text-[#072213]"
              >
                {lang === "ar"
                  ? `${pickUi(UI_STRINGS.session.stepOf, "ar")} ${session.currentStep} ${pickUi(UI_STRINGS.session.of, "ar")} 9`
                  : `Step ${session.currentStep} of 9`}
              </span>
              <span
                dir={lang === "ar" ? "rtl" : "ltr"}
                className="truncate text-sm font-semibold text-[#a8a2a3]"
              >
                {lang === "ar" ? currentStepDef.titleAr : currentStepDef.titleEn}
              </span>
            </div>

            {/* Labelled Header Buttons with inline SVG icons */}
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                dir={lang === "ar" ? "rtl" : "ltr"}
                onClick={timer.toggleManualPause}
                aria-label={pauseLabel}
                title={pauseLabel}
                aria-pressed={timer.paused}
                className="dh-simple-btn dh-simple-btn-surface min-h-[40px] px-3 text-xs"
              >
                {timer.paused ? (
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <polygon points="6 4 20 12 6 20 6 4" />
                  </svg>
                ) : (
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <rect x="6" y="4" width="4" height="16" rx="1" />
                    <rect x="14" y="4" width="4" height="16" rx="1" />
                  </svg>
                )}
                <span className="hidden sm:inline">{pauseLabel}</span>
              </button>

              <button
                type="button"
                dir={lang === "ar" ? "rtl" : "ltr"}
                onClick={() => setConfirmRestartOpen(true)}
                aria-label={restartLabel}
                title={restartLabel}
                className="dh-simple-btn dh-simple-btn-surface min-h-[40px] px-3 text-xs"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
                <span className="hidden sm:inline">{restartLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label={fullscreenLabel}
                title={fullscreenLabel}
                className="dh-simple-btn dh-simple-btn-surface min-h-[40px] px-2.5 text-xs"
              >
                {isFullscreenOverlay ? (
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M8 3v3a2 2 0 0 1-2 2H3" />
                    <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
                    <path d="M3 16h3a2 2 0 0 1 2 2v3" />
                    <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
                  </svg>
                ) : (
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M15 3h6v6" />
                    <path d="M9 21H3v-6" />
                    <path d="M21 3l-7 7" />
                    <path d="M3 21l7-7" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                dir={lang === "ar" ? "rtl" : "ltr"}
                onClick={handleExitImmediately}
                aria-label={exitLabel}
                title={exitLabel}
                className="dh-simple-btn dh-simple-btn-surface min-h-[40px] px-3 text-xs"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
                <span className="hidden sm:inline">{exitLabel}</span>
              </button>
            </div>
          </header>

          {timer.paused && (
            <div
              role="status"
              aria-live="polite"
              className="dh-session-container px-4 pb-3 sm:px-8 lg:px-12"
            >
              <div className="dh-simple-card flex w-full items-center justify-between gap-3 border-[#ffb454]/60 px-4 py-2.5 text-xs">
                <span dir={lang === "ar" ? "rtl" : "ltr"} className="font-semibold text-[#ffb454]">
                  {timer.pauseReason === "idle"
                    ? pickUi(UI_STRINGS.session.idlePaused, lang)
                    : pickUi(UI_STRINGS.session.pausedNotice, lang)}
                </span>
                <button
                  type="button"
                  dir={lang === "ar" ? "rtl" : "ltr"}
                  onClick={timer.resume}
                  className="dh-simple-btn dh-simple-btn-primary h-9 px-4 text-xs"
                >
                  {pickUi(UI_STRINGS.session.resume, lang)}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Subtle 600ms Step Banner on transition */}
        {stepBannerVisible && (
          <div className="pointer-events-none fixed inset-x-0 top-16 z-40 flex justify-center">
            <div
              dir={lang === "ar" ? "rtl" : "ltr"}
              className="dh-fade-up rounded-full border border-[#2fd37a] bg-[#1b1819] px-5 py-2 text-xs font-extrabold text-[#2fd37a] shadow-lg"
            >
              {lang === "ar"
                ? `${pickUi(UI_STRINGS.session.stepOf, "ar")} ${session.currentStep} ${pickUi(UI_STRINGS.session.of, "ar")} 9 · ${currentStepDef.titleAr}`
                : `Step ${session.currentStep} of 9 · ${currentStepDef.titleEn}`}
            </div>
          </div>
        )}

        {/* Row 2: Top-Aligned Scrollable Workspace */}
        <main className="dh-session-main">
          <div className="dh-session-container flex min-h-full flex-col">
            {completionInfo ? (
              <div className="dh-fade-up mx-auto my-auto w-full max-w-md space-y-6 rounded-[24px] border border-[#2fd37a]/40 bg-[#141112] p-8 text-center">
                <div className="dh-correct-anim mx-auto flex size-16 items-center justify-center rounded-full bg-[#2fd37a] text-[#072213]">
                  <Check className="size-8 stroke-[3]" aria-hidden="true" />
                </div>
                <div className="space-y-2" dir={lang === "ar" ? "rtl" : "ltr"}>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#2fd37a]">
                    {pickUi(UI_STRINGS.session.stageComplete, lang)} · {completionInfo.overallPct}%
                  </p>
                  <h2 className="text-2xl font-extrabold text-[#f4f1f0]">
                    {story?.title ?? stageId}
                  </h2>
                  <p className="text-sm text-[#a8a2a3]">
                    {pickUi(UI_STRINGS.session.nextStagePrompt, lang)}
                  </p>
                </div>
                <div className="flex flex-col gap-3">
                  {completionInfo.nextPartId && (
                    <button
                      type="button"
                      dir={lang === "ar" ? "rtl" : "ltr"}
                      onClick={() => {
                        const nextId = completionInfo.nextPartId!;
                        setCompletionInfo(null);
                        void navigate({
                          to: "/learn/session/$stageId",
                          params: { stageId: nextId },
                        });
                      }}
                      className="dh-simple-btn dh-simple-btn-primary w-full"
                    >
                      {pickUi(UI_STRINGS.session.startNextPart, lang)}
                    </button>
                  )}
                  <button
                    type="button"
                    dir={lang === "ar" ? "rtl" : "ltr"}
                    onClick={() =>
                      void navigate({
                        to: "/learn/report/$sessionId",
                        params: { sessionId: completionInfo.sessionId },
                      })
                    }
                    className="dh-simple-btn dh-simple-btn-surface w-full"
                  >
                    {pickUi(UI_STRINGS.session.viewReport, lang)}
                  </button>
                </div>
              </div>
            ) : !story ? (
              <div className="dh-simple-card w-full max-w-md p-6 text-sm text-[#a8a2a3]">
                Loading stage {stageId}...
              </div>
            ) : session.currentStep === 1 ? (
              <StageStep1Listen
                key={`1-${stepResetNonce}`}
                story={story}
                audioSpeed={settings.audioSpeed}
                initialElapsedMs={session.stepState?.listenElapsedMs ?? 0}
                sessionPaused={timer.paused}
                onChangeSpeed={(speed) => void updateSettings({ audioSpeed: speed })}
                onProgressReport={(ms) => updateResumeMeta(1, 1, { listenElapsedMs: ms })}
                onCompleteStep={() => advanceToStep(2, 100)}
              />
            ) : session.currentStep === 2 ? (
              <StageStep2Subtitles
                key={`2-${stepResetNonce}`}
                story={story}
                audioSpeed={settings.audioSpeed}
                showVerifiedArabic={settings.showVerifiedArabic}
                reduceMotion={settings.reduceMotion}
                showDevMetrics={progress.devFpsOverlay}
                initialSentenceIndex={session.stepState?.subtitleIndex ?? 0}
                sessionPaused={timer.paused}
                onChangeSpeed={(speed) => void updateSettings({ audioSpeed: speed })}
                onProgressReport={(idx, total) =>
                  updateResumeMeta(idx, total, { subtitleIndex: Math.max(0, idx - 1) })
                }
                onBackStep={() => advanceToStep(1)}
                onCompleteStep={() => advanceToStep(3, 100)}
              />
            ) : session.currentStep === 3 ? (
              <StageStep3PickWords
                key={`3-${stepResetNonce}`}
                story={story}
                words350={words350}
                oxford={oxford}
                selectedWords={session.pickedWords}
                onChangeSelectedWords={(next) =>
                  setSession((prev) => ({ ...prev, pickedWords: next }))
                }
                onProgressReport={(pickedCount, suggestedTotal) =>
                  updateResumeMeta(Math.max(1, pickedCount), Math.max(1, suggestedTotal))
                }
                onBackStep={() => advanceToStep(2)}
                onPracticeWords={() => advanceToStep(4, 100)}
              />
            ) : session.currentStep === 4 ? (
              <StageStep4PracticeWords
                key={`4-${stepResetNonce}`}
                story={story}
                pickedWords={session.pickedWords}
                words350={words350}
                oxford={oxford}
                existingMyWords={myWords}
                showVerifiedArabic={settings.showVerifiedArabic}
                autoAdvanceEnabled={settings.autoAdvance}
                reduceMotion={settings.reduceMotion}
                showDevMetrics={progress.devFpsOverlay}
                initialWordIndex={session.stepState?.wordPracticeIndex ?? 0}
                sessionPaused={timer.paused}
                onSaveWord={upsertWord}
                onMarkPracticed={(w) =>
                  setSession((prev) => ({
                    ...prev,
                    practicedWords: prev.practicedWords.includes(w)
                      ? prev.practicedWords
                      : [...prev.practicedWords, w],
                  }))
                }
                onProgressReport={(wordIdx, totalWords) =>
                  updateResumeMeta(wordIdx, totalWords, {
                    wordPracticeIndex: Math.max(0, wordIdx - 1),
                  })
                }
                onBackStep={() => advanceToStep(3)}
                onCompleteStep={() => advanceToStep(5, 100)}
              />
            ) : session.currentStep === 5 ? (
              <StageStep5ReadAndType
                key={`5-${stepResetNonce}`}
                story={story}
                words350={words350}
                oxford={oxford}
                myWords={myWords}
                pickedWords={session.pickedWords}
                audioSpeed={settings.audioSpeed}
                showVerifiedArabic={settings.showVerifiedArabic}
                reduceMotion={settings.reduceMotion}
                showDevMetrics={progress.devFpsOverlay}
                {...(session.stepState ? { initialResume: session.stepState } : {})}
                sessionPaused={timer.paused}
                onChangeSpeed={(speed) => void updateSettings({ audioSpeed: speed })}
                onUpsertWord={upsertWord}
                onRecordMetrics={handleRecordStep5Metrics}
                onProgressReport={({ itemIndex, itemTotal, ...patch }) =>
                  updateResumeMeta(itemIndex, itemTotal, patch)
                }
                onBackStep={() => advanceToStep(4)}
                onCompleteStep={() => advanceToStep(6, session.typingAccuracyPct)}
              />
            ) : session.currentStep === 6 && grammarRules.length > 0 ? (
              <StageStep6Grammar
                key={`6-${stepResetNonce}`}
                grammarStageId={story.grammarStageId}
                grammarRules={grammarRules}
                grammarState={grammar}
                {...(session.stepState?.grammarShowingIntro !== undefined
                  ? { initialShowingIntro: session.stepState.grammarShowingIntro }
                  : {})}
                initialItemIndex={session.stepState?.grammarItemIndex ?? 0}
                onSaveGrammarProgress={updateGrammar}
                onRecordCounts={(correct, total) =>
                  setSession((prev) => ({
                    ...prev,
                    grammarCorrectCount: correct,
                    grammarTotalCount: total,
                  }))
                }
                onProgressReport={(showingIntro, itemIdx, totalItems) =>
                  updateResumeMeta(itemIdx, totalItems, {
                    grammarShowingIntro: showingIntro,
                    grammarItemIndex: Math.max(0, itemIdx - 1),
                  })
                }
                onBackStep={() => advanceToStep(5)}
                onCompleteStep={() => {
                  const gAcc =
                    session.grammarTotalCount > 0
                      ? Math.round((session.grammarCorrectCount / session.grammarTotalCount) * 100)
                      : 100;
                  advanceToStep(7, gAcc);
                }}
              />
            ) : session.currentStep === 7 ? (
              <StageStep7FreeWriting
                key={`7-${stepResetNonce}`}
                story={story}
                targetWords={session.pickedWords}
                initialDrafts={session.writingDrafts}
                onSaveDrafts={(drafts) =>
                  setSession((prev) => ({
                    ...prev,
                    writingDrafts: drafts,
                    currentItemIndex: Math.max(1, drafts.filter((d) => d.trim().length > 0).length),
                    currentItemTotal: Math.max(1, story.writingQuestions.length || 3),
                  }))
                }
                onBackStep={() => advanceToStep(6)}
                onCompleteStep={() => advanceToStep(8, 100)}
              />
            ) : session.currentStep === 8 && !showingStageAnalysis ? (
              <StageStep8FreeSpeaking
                key={`8-${stepResetNonce}`}
                story={story}
                targetWords={session.pickedWords}
                initialTranscript={session.speakingTranscript}
                initialElapsedSec={session.speakingElapsedSec}
                sessionPaused={timer.paused}
                onDraftProgress={(transcript, elapsedSec) =>
                  setSession((prev) => ({
                    ...prev,
                    speakingTranscript: transcript,
                    speakingElapsedSec: elapsedSec,
                  }))
                }
                onBackStep={() => advanceToStep(7)}
                onFinishSpeaking={(transcript, elapsedSec) => {
                  setSession((prev) => ({
                    ...prev,
                    speakingTranscript: transcript,
                    speakingElapsedSec: elapsedSec,
                  }));
                  setShowingStageAnalysis(true);
                }}
              />
            ) : session.currentStep === 8 && showingStageAnalysis ? (
              <StageAnalysisCard
                key={`8a-${stepResetNonce}`}
                stageTitle={story.title}
                session={session}
                transcript={session.speakingTranscript}
                onSaveSpeakingReport={(rep: SpeakingReport) =>
                  setSession((prev) => ({ ...prev, speakingReport: rep }))
                }
                onSpeakAgain={() => {
                  setShowingStageAnalysis(false);
                  setSession((prev) => ({ ...prev, speakingReport: null }));
                }}
                onContinueToExam={() => {
                  setShowingStageAnalysis(false);
                  advanceToStep(9, 100);
                }}
              />
            ) : session.currentStep === 9 && activeGrammarRule ? (
              <StageStep9FinalExam
                key={`9-${stepResetNonce}`}
                story={story}
                pickedWords={session.pickedWords}
                words350={words350}
                grammarRule={activeGrammarRule}
                uiLang={lang}
                hasNextPart={Boolean(nextPartId)}
                initialQuestionIndex={session.stepState?.examQuestionIndex ?? 0}
                initialAnswers={session.stepState?.examAnswers ?? {}}
                onProgressReport={(idx, total, ans) =>
                  updateResumeMeta(idx, total, {
                    examQuestionIndex: Math.max(0, idx - 1),
                    examAnswers: ans,
                  })
                }
                onBackStep={() => advanceToStep(8)}
                onFinishExam={(res, action) => void handleFinishStageExam(res, action)}
              />
            ) : (
              <div className="dh-simple-card p-6 text-xs text-[#a8a2a3]">
                Preparing step {session.currentStep}...
              </div>
            )}
          </div>
        </main>

        {/* Row 3: Persistent Unified Bottom Footer Bar */}
        {!completionInfo && (
          <footer className="dh-session-footer shrink-0">
            <div className="dh-session-container flex flex-wrap items-center justify-between gap-3">
              {/* Back Button */}
              <button
                type="button"
                disabled={
                  Boolean(footerState.backDisabled) ||
                  (!footerState.onBack && session.currentStep <= 1)
                }
                onClick={() => {
                  if (footerState.onBack) {
                    footerState.onBack();
                  } else {
                    goBackPreviousStep();
                  }
                }}
                className="dh-simple-btn dh-simple-btn-surface min-h-[44px] px-4"
                aria-label={footerState.backLabel ?? pickUi(UI_STRINGS.session.back, lang)}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m15 18-6-6 6-6" />
                </svg>
                <span>{footerState.backLabel ?? pickUi(UI_STRINGS.session.back, lang)}</span>
              </button>

              {/* Center: Dots + Stats Pill + Desktop Arrow Hint */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                {footerState.totalPages && footerState.totalPages > 1 && (
                  <div
                    className="hidden items-center justify-center gap-1.5 sm:flex"
                    aria-label={`Item ${(footerState.pageIndex ?? 0) + 1} of ${footerState.totalPages}`}
                  >
                    {Array.from({ length: Math.min(footerState.totalPages, 10) }, (_, idx) => {
                      const totalP = footerState.totalPages!;
                      const mappedIdx = totalP <= 10 ? idx : Math.round((idx / 9) * (totalP - 1));
                      const active =
                        totalP <= 10
                          ? idx === (footerState.pageIndex ?? 0)
                          : Math.abs(mappedIdx - (footerState.pageIndex ?? 0)) <= 0;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => footerState.onJumpPage?.(mappedIdx)}
                          aria-label={`Go to item ${mappedIdx + 1}`}
                          className={`h-2 rounded-full transition-all ${
                            active ? "w-5 bg-[#2fd37a]" : "w-2 bg-[#5d5658]"
                          }`}
                        />
                      );
                    })}
                  </div>
                )}

                <div
                  dir={lang === "ar" ? "rtl" : "ltr"}
                  className="dh-simple-tabular inline-flex items-center gap-2.5 rounded-full border border-[#2b2728] bg-[#1b1819] px-4 py-2 text-xs font-semibold text-[#f4f1f0]"
                >
                  <span>
                    {formatMmSs(timer.remainingSec)} {pickUi(UI_STRINGS.session.left, lang)}
                  </span>
                  <span className="text-[#5d5658]">·</span>
                  <span className="text-[#2fd37a]">
                    {footerState.centerStat ??
                      `${session.typingAccuracyPct}% ${pickUi(UI_STRINGS.session.accuracy, lang)}`}
                  </span>
                </div>

                <span className="dh-arrow-hint text-xs font-medium text-[#5d5658]">
                  {pickUi(UI_STRINGS.session.arrowHint, lang)}
                </span>
              </div>

              {/* Primary Next CTA */}
              {!footerState.hidePrimary && (
                <button
                  type="button"
                  disabled={Boolean(footerState.primaryDisabled)}
                  onClick={() => {
                    if (footerState.onPrimary) {
                      footerState.onPrimary();
                    } else if (session.currentStep < 9) {
                      advanceToStep(session.currentStep + 1);
                    }
                  }}
                  className="dh-simple-btn dh-simple-btn-primary min-h-[44px] px-5"
                >
                  <span>{footerState.primaryLabel ?? pickUi(UI_STRINGS.session.next, lang)}</span>
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </button>
              )}
            </div>
          </footer>
        )}

        {/* Restart Confirmation Dialog (Keyboard Accessible + Focus Trapped) */}
        <SimpleConfirmDialog
          open={confirmRestartOpen}
          dir={lang === "ar" ? "rtl" : "ltr"}
          title={pickUi(UI_STRINGS.session.restartConfirmTitle, lang)}
          description={pickUi(UI_STRINGS.session.restartStepConfirmBody, lang)}
          onClose={() => setConfirmRestartOpen(false)}
          actions={[
            {
              label: pickUi(UI_STRINGS.settings.cancel, lang),
              variant: "surface",
              onClick: () => setConfirmRestartOpen(false),
            },
            {
              label: pickUi(UI_STRINGS.session.restartStep, lang),
              variant: "primary",
              onClick: handleRestartThisStep,
            },
            {
              label: pickUi(UI_STRINGS.session.restartWholeStage, lang),
              variant: "danger",
              onClick: handleRestartWholeStage,
            },
          ]}
        />

        {/* Browser Back Exit Confirmation Dialog */}
        <SimpleConfirmDialog
          open={confirmBackOpen}
          dir={lang === "ar" ? "rtl" : "ltr"}
          title={pickUi(UI_STRINGS.session.exitConfirm, lang)}
          onClose={() => setConfirmBackOpen(false)}
          actions={[
            {
              label: pickUi(UI_STRINGS.session.stayInStage, lang),
              variant: "surface",
              onClick: () => setConfirmBackOpen(false),
            },
            {
              label: pickUi(UI_STRINGS.session.leaveStage, lang),
              variant: "primary",
              onClick: () => {
                setConfirmBackOpen(false);
                handleExitImmediately();
              },
            },
          ]}
        />
      </div>
    </SessionWorkspaceProvider>
  );
}
