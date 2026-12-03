import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  HelpCircle,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  X,
} from "lucide-react";
import type {
  MyWordRecord,
  OxfordWord,
  StageStepResume,
  StoryPage,
  StoryPart,
  Word350Entry,
} from "@/lib/simple/schemas";
import { PageNavigator, type PageNavigatorExternalState } from "@/components/simple/PageNavigator";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { resolveMediaUrl } from "@/lib/simple/data";
import { tokenizeSentenceWords } from "@/lib/simple/suggested-words";
import { computeTypingMetrics, evaluateTypingInput } from "@/lib/simple/typing-matcher";
import {
  buildWordQuizQuestion,
  createMyWordRecord,
  rateMyWordWithFsrs,
} from "@/lib/simple/word-bank";
import { formatMmSs } from "@/lib/simple/session-timer";
import { useRegisterSessionFooter } from "@/components/simple/SessionWorkspaceContext";

type Step5Mode = "reading_pages" | "typing_phrases" | "read_along" | "summary";

function mapResumeModeToInternal(m?: StageStepResume["step5Mode"]): Step5Mode {
  if (m === "type") return "typing_phrases";
  if (m === "readAlong") return "read_along";
  return "reading_pages";
}

function mapInternalModeToResume(m: Step5Mode): StageStepResume["step5Mode"] {
  if (m === "typing_phrases") return "type";
  if (m === "read_along" || m === "summary") return "readAlong";
  return "read";
}

const PromptChar = memo(function PromptChar({
  ch,
  state,
}: {
  ch: string;
  state: "matched" | "wrong" | "pending";
}) {
  if (state === "matched") {
    return <span className="text-[#f4f1f0]">{ch}</span>;
  }
  if (state === "wrong") {
    return <span className="border-b-4 border-[#ff5d5d] text-[#ff5d5d]">{ch}</span>;
  }
  return <span className="text-[#5d5658]">{ch}</span>;
});

interface StageStep5ReadAndTypeProps {
  story: StoryPart;
  words350: readonly Word350Entry[];
  oxford: readonly OxfordWord[];
  myWords: readonly MyWordRecord[];
  pickedWords: string[];
  audioSpeed: 0.75 | 1 | 1.25;
  showVerifiedArabic: boolean;
  reduceMotion: boolean;
  showDevMetrics: boolean;
  initialResume?: StageStepResume;
  sessionPaused?: boolean;
  onChangeSpeed: (speed: 0.75 | 1 | 1.25) => void;
  onUpsertWord: (word: MyWordRecord) => Promise<unknown>;
  onRecordMetrics: (metrics: {
    accuracyPct: number;
    wpm: number;
    missedWords: string[];
    missedSentences: string[];
  }) => void;
  onProgressReport?: (
    patch: Partial<StageStepResume> & { itemIndex: number; itemTotal: number },
  ) => void;
  onBackStep?: () => void;
  onCompleteStep: () => void;
}

export function StageStep5ReadAndType({
  story,
  words350,
  oxford,
  myWords,
  pickedWords,
  audioSpeed,
  showVerifiedArabic,
  reduceMotion,
  showDevMetrics,
  initialResume,
  sessionPaused = false,
  onChangeSpeed,
  onUpsertWord,
  onRecordMetrics,
  onProgressReport,
  onBackStep,
  onCompleteStep,
}: StageStep5ReadAndTypeProps) {
  const pages: StoryPage[] = useMemo(() => {
    if (story.pages.length > 0) return story.pages;
    return [
      {
        pageNumber: 1,
        text: story.sentences.map((s) => s.text).join(" "),
        imageUrl: null,
        phrases: story.sentences.slice(0, 6).map((s) => s.text),
      },
    ];
  }, [story.pages, story.sentences]);

  const initialPageIdx = Math.max(
    0,
    Math.min(Math.max(0, pages.length - 1), initialResume?.step5PageIndex ?? 0),
  );

  const [mode, setMode] = useState<Step5Mode>(() =>
    mapResumeModeToInternal(initialResume?.step5Mode),
  );
  const [activePageIndex, setActivePageIndex] = useState(initialPageIdx);
  const [selectedTapWord, setSelectedTapWord] = useState<string | null>(null);
  const [showPagesDrawer, setShowPagesDrawer] = useState(false);
  const [readNavState, setReadNavState] = useState<PageNavigatorExternalState | null>(null);

  const [typingSource, setTypingSource] = useState<"phrases" | "sentences">(
    initialResume?.typingSource ?? "phrases",
  );
  const [promptIdx, setPromptIdx] = useState(initialResume?.typingPromptIndex ?? 0);
  const [typedValue, setTypedValue] = useState(initialResume?.typingValue ?? "");
  const [wrongFlashCount, setWrongFlashCount] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [showFullStoryDrawer, setShowFullStoryDrawer] = useState(false);
  const [autoReplay10s, setAutoReplay10s] = useState(true);
  const [lenientPunctuation, setLenientPunctuation] = useState(true);

  const [activeQuizWord, setActiveQuizWord] = useState<{
    word: string;
    sentence: string;
  } | null>(null);
  const [quizWrongIndices, setQuizWrongIndices] = useState<number[]>([]);
  const [quizSolved, setQuizSolved] = useState(false);
  const [quizRevealed, setQuizRevealed] = useState(false);

  const [correctChars, setCorrectChars] = useState(0);
  const [totalKeystrokes, setTotalKeystrokes] = useState(0);
  const [typingElapsedMs, setTypingElapsedMs] = useState(0);
  const [missedWords, setMissedWords] = useState<string[]>([]);
  const [missedSentences, setMissedSentences] = useState<string[]>([]);
  const [completedIndices, setCompletedIndices] = useState<number[]>(
    initialResume?.completedTypingIndices ?? [],
  );

  const inputRef = useRef<HTMLInputElement | null>(null);
  const typingStartRef = useRef<number | null>(null);
  const stuckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quizAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quizzedWordsRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      audioManager.stop();
      if (stuckTimerRef.current) clearTimeout(stuckTimerRef.current);
      if (quizAdvanceTimerRef.current) clearTimeout(quizAdvanceTimerRef.current);
    };
  }, []);

  const activePage = pages[activePageIndex] ?? pages[0]!;

  useEffect(() => {
    const nextPage = pages[activePageIndex + 1];
    const resolved = resolveMediaUrl(nextPage?.imageUrl);
    if (!resolved || typeof Image === "undefined") return;
    const img = new Image();
    img.src = resolved;
    if (typeof img.decode === "function") {
      void img.decode().catch(() => {});
    }
  }, [pages, activePageIndex]);

  const typingPrompts = useMemo(() => {
    if (typingSource === "sentences") {
      return story.sentences.map((s) => s.text);
    }
    const pagePhrases = activePage.phrases;
    if (pagePhrases.length >= 6) return pagePhrases.slice(0, 8);
    const merged = pages.flatMap((p) => p.phrases);
    if (merged.length > 0) return merged.slice(0, 8);
    return story.sentences.slice(0, 6).map((s) => s.text);
  }, [typingSource, activePage.phrases, pages, story.sentences]);

  const safePromptIdx = Math.max(0, Math.min(Math.max(0, typingPrompts.length - 1), promptIdx));
  const currentPrompt = typingPrompts[safePromptIdx] ?? typingPrompts[0] ?? "";
  const evalResult = evaluateTypingInput(currentPrompt, typedValue, { lenientPunctuation });
  const preloadImageUrls = useMemo(() => pages.map((p) => resolveMediaUrl(p.imageUrl)), [pages]);
  const coverImageUrl = resolveMediaUrl(story.coverUrl) ?? resolveMediaUrl(activePage.imageUrl);

  const { accuracyPct, wpm } = useMemo(
    () =>
      computeTypingMetrics({
        correctChars,
        totalKeystrokes,
        elapsedMs: typingElapsedMs,
      }),
    [correctChars, totalKeystrokes, typingElapsedMs],
  );

  useEffect(() => {
    onRecordMetrics({
      accuracyPct,
      wpm,
      missedWords,
      missedSentences,
    });
  }, [accuracyPct, wpm, missedWords, missedSentences, onRecordMetrics]);

  // Report structured resume position whenever Step 5 position changes
  useEffect(() => {
    const itemIndex = mode === "typing_phrases" ? safePromptIdx + 1 : activePageIndex + 1;
    const itemTotal = mode === "typing_phrases" ? typingPrompts.length : pages.length;
    onProgressReport?.({
      step5Mode: mapInternalModeToResume(mode),
      step5PageIndex: activePageIndex,
      typingSource,
      typingPromptIndex: safePromptIdx,
      typingValue: typedValue,
      completedTypingIndices: completedIndices,
      itemIndex,
      itemTotal,
    });
  }, [
    mode,
    activePageIndex,
    typingSource,
    safePromptIdx,
    typingPrompts.length,
    pages.length,
    typedValue,
    completedIndices,
  ]);

  useEffect(() => {
    if (sessionPaused) {
      audioManager.stop();
    }
  }, [sessionPaused]);

  useEffect(() => {
    if (mode !== "typing_phrases" || !autoReplay10s || activeQuizWord || sessionPaused) return;
    if (stuckTimerRef.current) clearTimeout(stuckTimerRef.current);
    stuckTimerRef.current = setTimeout(() => {
      if (mountedRef.current) {
        audioManager.speakText(currentPrompt, audioSpeed);
      }
    }, 10_000);
    return () => {
      if (stuckTimerRef.current) {
        clearTimeout(stuckTimerRef.current);
        stuckTimerRef.current = null;
      }
    };
  }, [mode, autoReplay10s, currentPrompt, audioSpeed, typedValue, activeQuizWord, sessionPaused]);

  useEffect(() => {
    if (mode !== "typing_phrases") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") {
        e.preventDefault();
        audioManager.speakText(currentPrompt, audioSpeed);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, currentPrompt, audioSpeed]);

  useEffect(() => {
    if (
      mode === "typing_phrases" &&
      !activeQuizWord &&
      !showFullStoryDrawer &&
      !showSettingsDrawer
    ) {
      inputRef.current?.focus();
    }
  }, [mode, safePromptIdx, activeQuizWord, showFullStoryDrawer, showSettingsDrawer]);

  const inspectedInfo = useMemo(() => {
    if (!selectedTapWord) return null;
    const clean = selectedTapWord.toLowerCase();
    const w350 = words350.find((w) => w.word.toLowerCase() === clean);
    const ox = oxford.find((o) => o.word.toLowerCase() === clean);
    const mine = myWords.find((m) => m.word.toLowerCase() === clean);
    return {
      word: clean,
      pos: w350?.pos ?? ox?.pos ?? mine?.pos ?? "word",
      ar:
        showVerifiedArabic && (w350?.arMeaning ?? mine?.meaningAr)
          ? (w350?.arMeaning ?? mine?.meaningAr ?? null)
          : null,
      example: w350?.exampleEn ?? mine?.examples[0] ?? null,
    };
  }, [selectedTapWord, words350, oxford, myWords, showVerifiedArabic]);

  const quizQuestion = useMemo(() => {
    if (!activeQuizWord) return null;
    return buildWordQuizQuestion({
      targetWord: activeQuizWord.word,
      sentence: activeQuizWord.sentence,
      words350,
      oxford,
      myWords,
    });
  }, [activeQuizWord, words350, oxford, myWords]);

  const goToNextPromptOrSummary = () => {
    setActiveQuizWord(null);
    setTypedValue("");
    setShowHint(false);
    if (safePromptIdx < typingPrompts.length - 1) {
      setPromptIdx(safePromptIdx + 1);
    } else {
      setMode("read_along");
    }
  };

  const advanceTypingPrompt = (completedText: string) => {
    setCompletedIndices((prev) => (prev.includes(safePromptIdx) ? prev : [...prev, safePromptIdx]));

    const candidates = new Set<string>([
      ...pickedWords.map((w) => w.toLowerCase()),
      ...story.sentences.flatMap((s) => s.newWords.map((w) => w.toLowerCase())),
    ]);
    const matchedQuizWord = Array.from(candidates).find(
      (w) =>
        !quizzedWordsRef.current.has(w) &&
        new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(completedText),
    );

    if (matchedQuizWord && !activeQuizWord) {
      quizzedWordsRef.current.add(matchedQuizWord);
      setActiveQuizWord({ word: matchedQuizWord, sentence: completedText });
      setQuizWrongIndices([]);
      setQuizSolved(false);
      setQuizRevealed(false);
      return;
    }

    goToNextPromptOrSummary();
  };

  const handleTypingChange = (nextRaw: string) => {
    if (typingStartRef.current === null) {
      typingStartRef.current = Date.now();
    }
    setTypingElapsedMs(Date.now() - typingStartRef.current);

    if (nextRaw.length < typedValue.length) {
      setTypedValue(nextRaw);
      return;
    }

    const addedCount = nextRaw.length - typedValue.length;
    setTotalKeystrokes((k) => k + Math.max(1, addedCount));

    const check = evaluateTypingInput(currentPrompt, nextRaw, { lenientPunctuation });
    if (check.hadWrongChar) {
      setWrongFlashCount((c) => c + 1);
      const tokenIdx = currentPrompt.slice(0, check.wrongCharIndex ?? 0).split(/\s+/).length - 1;
      const errWord = currentPrompt
        .split(/\s+/)
        [tokenIdx]?.toLowerCase()
        .replace(/[^a-z']/g, "");
      if (errWord) {
        setMissedWords((prev) => (prev.includes(errWord) ? prev : [...prev, errWord]));
      }
      setMissedSentences((prev) =>
        prev.includes(currentPrompt) ? prev : [...prev, currentPrompt],
      );
      return;
    }

    setCorrectChars((c) => c + addedCount);
    setTypedValue(nextRaw);

    if (check.isComplete) {
      advanceTypingPrompt(currentPrompt);
    }
  };

  const persistQuizRating = (
    wordStr: string,
    sentence: string,
    rating: "Good" | "Hard" | "Again",
  ) => {
    const clean = wordStr.toLowerCase();
    const existing = myWords.find((m) => m.word.toLowerCase() === clean);
    if (existing) {
      void onUpsertWord(rateMyWordWithFsrs(existing, rating));
      return;
    }
    const w350 = words350.find((w) => w.word.toLowerCase() === clean);
    const ox = oxford.find((o) => o.word.toLowerCase() === clean);
    const created = createMyWordRecord({
      word: clean,
      pos: w350?.pos ?? ox?.pos ?? "word",
      meaningAr: w350?.arMeaning ?? null,
      examples: [sentence],
      source: {
        stageId: story.id,
        part: story.partNumber,
        stepName: "Word quiz",
        sentenceText: sentence,
      },
    });
    void onUpsertWord(rateMyWordWithFsrs(created, rating));
  };

  const handleQuizChoice = (optIdx: number) => {
    if (!quizQuestion || quizSolved || quizRevealed || !activeQuizWord) return;
    if (optIdx === quizQuestion.correctIndex) {
      setQuizSolved(true);
      persistQuizRating(
        quizQuestion.word,
        activeQuizWord.sentence,
        quizWrongIndices.length > 0 ? "Hard" : "Good",
      );
      if (quizAdvanceTimerRef.current) clearTimeout(quizAdvanceTimerRef.current);
      quizAdvanceTimerRef.current = setTimeout(() => {
        if (mountedRef.current) goToNextPromptOrSummary();
      }, 500);
    } else {
      const nextWrong = [...quizWrongIndices, optIdx];
      setQuizWrongIndices(nextWrong);
      if (nextWrong.length >= 2) {
        setQuizRevealed(true);
        persistQuizRating(quizQuestion.word, activeQuizWord.sentence, "Again");
      }
    }
  };

  const maskedHint = useMemo(() => {
    const words = currentPrompt.split(" ");
    const typedWords = typedValue.trim().split(" ");
    const targetWord = words[Math.max(0, typedWords.length - 1)] ?? words[0] ?? "";
    if (targetWord.length <= 1) return targetWord;
    return `${targetWord[0]} ${"_ ".repeat(Math.min(6, targetWord.length - 1)).trim()}`;
  }, [currentPrompt, typedValue]);

  const enterTypingMode = () => {
    audioManager.stop();
    setTypingSource("phrases");
    setPromptIdx(0);
    setTypedValue("");
    setMode("typing_phrases");
  };

  const isTypingMidPhrase =
    mode === "typing_phrases" && typedValue.length > 0 && !evalResult.isComplete;

  useRegisterSessionFooter(
    mode === "reading_pages"
      ? {
          backLabel: "Back",
          backDisabled: !readNavState?.canGoBack && !onBackStep,
          onBack: () => {
            audioManager.stop();
            if (readNavState?.canGoBack) {
              readNavState.goBack();
            } else {
              onBackStep?.();
            }
          },
          primaryLabel: activePageIndex < pages.length - 1 ? "Next page" : "Type phrases",
          onPrimary: () => {
            audioManager.stop();
            if (readNavState?.canGoNext) {
              readNavState.goNext();
            } else {
              enterTypingMode();
            }
          },
          pageIndex: readNavState?.currentIndex ?? activePageIndex,
          totalPages: pages.length,
          onJumpPage: (idx) => readNavState?.jumpToPage(idx),
          modalOpen: showPagesDrawer,
          centerStat: `Page ${activePageIndex + 1} of ${pages.length}`,
        }
      : mode === "typing_phrases"
        ? {
            backLabel: "Back",
            onBack: () => {
              audioManager.stop();
              if (safePromptIdx > 0) {
                setPromptIdx(safePromptIdx - 1);
                setTypedValue("");
              } else {
                setMode("reading_pages");
              }
            },
            primaryLabel: "Skip to Read along",
            onPrimary: () => {
              audioManager.stop();
              setMode("read_along");
            },
            typingInProgress: isTypingMidPhrase,
            modalOpen: showFullStoryDrawer || showSettingsDrawer || Boolean(activeQuizWord),
            centerStat: `${safePromptIdx + 1} of ${typingPrompts.length}`,
          }
        : mode === "read_along"
          ? {
              backLabel: "Back",
              onBack: () => {
                audioManager.stop();
                setMode("typing_phrases");
              },
              primaryLabel: "Finish reading & typing",
              onPrimary: () => {
                audioManager.stop();
                setMode("summary");
              },
              centerStat: "Read along",
            }
          : {
              backLabel: "Back",
              onBack: () => setMode("read_along"),
              primaryLabel: "Next: Grammar",
              onPrimary: () => {
                audioManager.stop();
                onCompleteStep();
              },
              centerStat: `${accuracyPct}% accuracy`,
            },
    [
      mode,
      readNavState,
      activePageIndex,
      pages.length,
      safePromptIdx,
      typingPrompts.length,
      isTypingMidPhrase,
      showPagesDrawer,
      showFullStoryDrawer,
      showSettingsDrawer,
      activeQuizWord,
      accuracyPct,
      onBackStep,
      onCompleteStep,
    ],
  );

  /* ---------------- VIEW: 5A READING PAGES ---------------- */
  if (mode === "reading_pages") {
    return (
      <div className="dh-fade-up flex h-full min-h-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center rounded-full border border-[#2b2728] bg-[#1b1819] px-3 py-1 text-xs font-semibold text-[#a8a2a3]">
            Reading · Page {activePageIndex + 1} of {pages.length}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => audioManager.speakText(activePage.text, audioSpeed)}
              className="dh-simple-btn dh-simple-btn-surface h-10 px-3 text-xs"
            >
              <Volume2 className="size-3.5" aria-hidden="true" />
              <span>Listen</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPagesDrawer((v) => !v)}
              className="dh-simple-btn dh-simple-btn-surface h-10 px-3 text-xs"
            >
              <BookOpen className="size-3.5" aria-hidden="true" />
              <span>Pages</span>
            </button>
            <button
              type="button"
              onClick={enterTypingMode}
              className="dh-simple-btn dh-simple-btn-primary h-10 px-4 text-xs"
            >
              Type phrases ({Math.min(8, Math.max(6, activePage.phrases.length))})
            </button>
          </div>
        </div>

        {/* Pages Slide-In Drawer */}
        <div
          aria-hidden={!showPagesDrawer}
          onClick={() => setShowPagesDrawer(false)}
          className={`dh-drawer-scrim fixed inset-0 z-40 bg-black/60 ${
            showPagesDrawer ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
          }`}
        />
        <aside
          role="dialog"
          aria-modal={showPagesDrawer}
          aria-label="Pages"
          className={`dh-drawer-panel fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col gap-4 border-l border-[#2b2728] bg-[#141112] p-5 shadow-2xl ${
            showPagesDrawer ? "translate-x-0" : "pointer-events-none translate-x-full"
          }`}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold text-[#f4f1f0]">Pages ({pages.length})</h3>
            <button
              type="button"
              onClick={() => setShowPagesDrawer(false)}
              aria-label="Close pages drawer"
              className="rounded-lg p-1.5 text-[#a8a2a3] hover:bg-[#231f21] hover:text-[#f4f1f0]"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto pr-1">
            {pages.map((p, i) => (
              <button
                key={p.pageNumber}
                type="button"
                data-active={i === activePageIndex}
                onClick={() => {
                  setActivePageIndex(i);
                  setSelectedTapWord(null);
                  setShowPagesDrawer(false);
                }}
                className={`flex w-full items-start gap-3 rounded-[14px] border p-3 text-left transition-colors ${
                  i === activePageIndex
                    ? "border-[#2fd37a] bg-[#2fd37a]/10 text-[#f4f1f0]"
                    : "border-[#2b2728] bg-[#1b1819] text-[#a8a2a3] hover:bg-[#231f21] hover:text-[#f4f1f0]"
                }`}
              >
                <span className="dh-simple-tabular shrink-0 rounded-md bg-[#231f21] px-2 py-0.5 text-xs font-bold text-[#2fd37a]">
                  P{p.pageNumber}
                </span>
                <span className="line-clamp-2 text-xs leading-relaxed">{p.text}</span>
              </button>
            ))}
          </div>
        </aside>

        <div className="min-h-[280px] flex-1">
          <PageNavigator
            totalPages={pages.length}
            initialIndex={activePageIndex}
            syncToIndex={activePageIndex}
            preloadImageUrls={preloadImageUrls}
            autoAdvanceEnabled={false}
            reduceMotion={reduceMotion}
            showDevMetrics={showDevMetrics}
            hideFooterBar
            handleArrowKeys={false}
            onNavStateChange={setReadNavState}
            onPageChange={(idx) => {
              audioManager.stop();
              setActivePageIndex(idx);
              setSelectedTapWord(null);
            }}
            onCompleteStageRequest={enterTypingMode}
            renderPage={(pageIdx) => {
              const p = pages[pageIdx] ?? pages[0]!;
              const imgUrl = resolveMediaUrl(p.imageUrl);
              const tokens = tokenizeSentenceWords(p.text);

              return (
                <div className="dh-two-col py-2">
                  <div className="space-y-5">
                    <p className="dh-simple-reading font-bold text-[#f4f1f0]">
                      {tokens.map((tok, i) =>
                        !tok.isWord ? (
                          <span key={i}>{tok.raw}</span>
                        ) : (
                          <button
                            key={i}
                            type="button"
                            onClick={() => {
                              setSelectedTapWord(tok.clean);
                              audioManager.speakText(tok.clean);
                            }}
                            className={`inline rounded-md px-0.5 transition-colors hover:bg-[#2fd37a]/15 ${
                              selectedTapWord === tok.clean
                                ? "border-b-2 border-[#2fd37a] text-[#2fd37a]"
                                : ""
                            }`}
                          >
                            {tok.raw}
                          </button>
                        ),
                      )}
                    </p>

                    {inspectedInfo ? (
                      <div className="dh-simple-card dh-fade-up inline-flex flex-wrap items-center gap-3 px-4 py-2.5">
                        {inspectedInfo.ar && (
                          <span dir="rtl" className="dh-ar text-base font-bold text-[#f4f1f0]">
                            {inspectedInfo.ar}
                          </span>
                        )}
                        <span className="text-sm font-bold text-[#2fd37a]">
                          {inspectedInfo.word}
                        </span>
                        <span className="text-xs text-[#a8a2a3]">{inspectedInfo.pos}</span>
                        {inspectedInfo.example && (
                          <span className="text-xs text-[#a8a2a3]">· {inspectedInfo.example}</span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            const rec = createMyWordRecord({
                              word: inspectedInfo.word,
                              pos: inspectedInfo.pos,
                              meaningAr: inspectedInfo.ar,
                              examples: inspectedInfo.example ? [inspectedInfo.example] : [p.text],
                              source: {
                                stageId: story.id,
                                part: story.partNumber,
                                stepName: "Reading",
                                sentenceText: p.text,
                              },
                            });
                            void onUpsertWord(rec);
                          }}
                          className="rounded-full bg-[#2fd37a]/15 px-2.5 py-1 text-xs font-semibold text-[#2fd37a] hover:bg-[#2fd37a]/25"
                        >
                          + Save word
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-[#a8a2a3]">
                        Tap any word to hear it and check its details.
                      </p>
                    )}
                  </div>

                  <aside className="dh-two-col-aside">
                    {imgUrl ? (
                      <div className="aspect-[4/3] w-full overflow-hidden rounded-[22px] border border-[#2b2728] bg-[#1b1819]">
                        <img
                          src={imgUrl}
                          alt={`Illustration for page ${p.pageNumber}`}
                          className="dh-img-fade h-full w-full object-cover"
                          decoding="async"
                        />
                      </div>
                    ) : (
                      <div className="dh-simple-card space-y-2 p-4 text-xs text-[#a8a2a3]">
                        <p className="font-bold text-[#f4f1f0]">
                          {story.title} · Page {p.pageNumber}
                        </p>
                        <p>Read carefully, tap unfamiliar words, then practice typing phrases.</p>
                      </div>
                    )}
                  </aside>
                </div>
              );
            }}
          />
        </div>
      </div>
    );
  }

  /* ---------------- VIEW: 5C READ ALONG ---------------- */
  if (mode === "read_along") {
    return (
      <div className="dh-fade-up dh-two-col py-2">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center rounded-full border border-[#2b2728] bg-[#1b1819] px-3 py-1 text-xs font-semibold text-[#2fd37a]">
              Step C · Read along
            </span>
            <button
              type="button"
              onClick={() =>
                audioManager.speakText(story.sentences.map((s) => s.text).join(" "), audioSpeed)
              }
              className="dh-simple-btn dh-simple-btn-surface h-10 px-4 text-xs"
            >
              <Play className="size-3.5" aria-hidden="true" />
              <span>Play all</span>
            </button>
          </div>

          <div className="dh-simple-card space-y-3 p-6">
            <p className="dh-simple-reading font-bold text-[#f4f1f0]">
              {story.sentences.map((s, idx) => {
                const missed = missedSentences.includes(s.text);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => audioManager.speakText(s.text, audioSpeed)}
                    className={`mr-2 inline rounded-lg px-1.5 py-0.5 text-left transition-colors hover:bg-[#231f21] ${
                      missed ? "border-b-2 border-[#ff5d5d]" : ""
                    }`}
                  >
                    {s.text}
                  </button>
                );
              })}
            </p>
            <p className="text-xs text-[#a8a2a3]">
              Tap any sentence to hear it again. Sentences with missed letters are underlined red.
            </p>
          </div>
        </div>

        <aside className="dh-two-col-aside hidden lg:block">
          <div className="aspect-[3/4] w-full overflow-hidden rounded-[22px] border border-[#2b2728] bg-[#1b1819]">
            {coverImageUrl ? (
              <img
                src={coverImageUrl}
                alt={story.title}
                className="dh-img-fade h-full w-full object-cover"
              />
            ) : (
              <div
                className="flex h-full w-full flex-col justify-between p-5"
                style={{
                  background: "linear-gradient(155deg, #1b2822 0%, #141112 65%, #1e1915 100%)",
                }}
              >
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#2fd37a]">
                  Part {story.partNumber}
                </span>
                <div>
                  <p className="text-lg font-extrabold leading-tight text-[#f4f1f0]">
                    {story.title}
                  </p>
                  <p className="mt-1 text-xs text-[#a8a2a3]">{story.level}</p>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    );
  }

  /* ---------------- VIEW: 5D SUMMARY ---------------- */
  if (mode === "summary") {
    return (
      <div className="dh-fade-up space-y-6 py-2">
        <div>
          <p className="text-xs font-semibold text-[#2fd37a]">Reading &amp; typing block done</p>
          <h2 className="mt-1 text-3xl font-extrabold text-[#f4f1f0]">Nice work, {story.title}</h2>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="dh-simple-card p-4">
            <p className="dh-simple-tabular text-3xl font-extrabold text-[#2fd37a]">
              {accuracyPct}%
            </p>
            <p className="mt-1 text-xs text-[#a8a2a3]">typing accuracy</p>
          </div>
          <div className="dh-simple-card p-4">
            <p className="dh-simple-tabular text-3xl font-extrabold text-[#2fd37a]">{wpm}</p>
            <p className="mt-1 text-xs text-[#a8a2a3]">words per minute</p>
          </div>
          <div className="dh-simple-card p-4">
            <p className="dh-simple-tabular text-3xl font-extrabold text-[#2fd37a]">
              {completedIndices.length}/{typingPrompts.length}
            </p>
            <p className="mt-1 text-xs text-[#a8a2a3]">phrases completed</p>
          </div>
          <div className="dh-simple-card p-4">
            <p className="dh-simple-tabular text-3xl font-extrabold text-[#2fd37a]">
              {formatMmSs(typingElapsedMs / 1000)}
            </p>
            <p className="mt-1 text-xs text-[#a8a2a3]">active time</p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="dh-simple-card space-y-2 p-4">
            <h3 className="text-sm font-bold text-[#f4f1f0]">Words to review</h3>
            {missedWords.length === 0 ? (
              <p className="text-xs text-[#a8a2a3]">Clean accuracy — zero missed words.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {missedWords.map((w) => (
                  <span
                    key={w}
                    className="rounded-full border border-[#2b2728] bg-[#0f0d0e] px-3 py-1 text-xs font-semibold text-[#f4f1f0]"
                  >
                    {w}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="dh-simple-card space-y-2 p-4">
            <h3 className="text-sm font-bold text-[#f4f1f0]">Sentence to retry</h3>
            <p className="text-xs text-[#a8a2a3]">
              {missedSentences[0] ?? "No missed sentences in this block."}
            </p>
          </div>
        </div>

        {missedSentences.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => {
                setPromptIdx(0);
                setTypedValue("");
                setMode("typing_phrases");
              }}
              className="dh-simple-btn dh-simple-btn-surface"
            >
              Retry missed
            </button>
          </div>
        )}
      </div>
    );
  }

  /* ---------------- VIEW: 5B TYPING PHRASES / SENTENCES + WORD QUIZ ---------------- */
  const matchedLen = evalResult.matchedLength;

  return (
    <div className="dh-fade-up relative flex flex-col gap-5 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-full border border-[#2b2728] bg-[#1b1819] px-3 py-1 text-xs font-semibold text-[#a8a2a3]">
            Phrase {safePromptIdx + 1} of {typingPrompts.length}
          </span>
          <button
            type="button"
            onClick={() => {
              setTypingSource((s) => (s === "phrases" ? "sentences" : "phrases"));
              setPromptIdx(0);
              setTypedValue("");
            }}
            className="dh-simple-btn dh-simple-btn-surface h-9 px-3 text-xs"
          >
            Mode: {typingSource === "phrases" ? "Key phrases" : "Full sentences"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => audioManager.speakText(currentPrompt, audioSpeed)}
            className="dh-simple-btn dh-simple-btn-surface h-9 px-3 text-xs"
            aria-label="Replay audio (Tab)"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span>Replay</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("reading_pages")}
            className="dh-simple-btn dh-simple-btn-surface h-9 px-3 text-xs"
          >
            Show page
          </button>
          <button
            type="button"
            onClick={() => setShowFullStoryDrawer((v) => !v)}
            className="dh-simple-btn dh-simple-btn-surface h-9 px-3 text-xs"
          >
            Full story
          </button>
          <button
            type="button"
            onClick={() => setShowSettingsDrawer((v) => !v)}
            className="dh-simple-btn dh-simple-btn-surface h-9 px-3 text-xs"
          >
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            <span>Settings</span>
          </button>
        </div>
      </div>

      {/* Big Character-Level Prompt + Cover */}
      <div className="dh-two-col items-start">
        <div
          key={`${safePromptIdx}-${wrongFlashCount}`}
          onClick={() => inputRef.current?.focus()}
          className={`cursor-text py-2 ${wrongFlashCount > 0 ? "dh-wrong-shake" : ""}`}
        >
          <p className="dh-simple-sentence select-none">
            {currentPrompt.split("").map((ch, i) => {
              const state: "matched" | "wrong" | "pending" =
                i < matchedLen
                  ? "matched"
                  : i === matchedLen && wrongFlashCount > 0
                    ? "wrong"
                    : "pending";
              return <PromptChar key={i} ch={ch} state={state} />;
            })}
          </p>

          <input
            ref={inputRef}
            type="text"
            value={typedValue}
            onChange={(e) => handleTypingChange(e.target.value)}
            aria-label="Type what you hear"
            placeholder="Start typing here... (Tab replays audio)"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="mt-5 min-h-[48px] w-full max-w-xl rounded-[14px] border border-[#2b2728] bg-[#1b1819] px-4 text-base font-semibold text-[#f4f1f0] placeholder:text-[#5d5658] focus:border-[#2fd37a] focus:outline-none"
          />
        </div>

        <aside className="dh-two-col-aside hidden lg:block">
          <div className="aspect-[3/4] w-full max-w-[260px] overflow-hidden rounded-[22px] border border-[#2b2728] bg-[#1b1819]">
            {coverImageUrl ? (
              <img
                src={coverImageUrl}
                alt={story.title}
                className="dh-img-fade h-full w-full object-cover"
              />
            ) : (
              <div
                className="flex h-full w-full flex-col justify-between p-4"
                style={{
                  background: "linear-gradient(155deg, #1b2822 0%, #141112 65%, #1e1915 100%)",
                }}
              >
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#2fd37a]">
                  Part {story.partNumber}
                </span>
                <div>
                  <p className="text-base font-extrabold leading-tight text-[#f4f1f0]">
                    {story.title}
                  </p>
                  <p className="mt-1 text-xs text-[#a8a2a3]">{story.level}</p>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowHint((v) => !v)}
            className="dh-simple-btn dh-simple-btn-surface h-10 px-4 text-xs"
          >
            <HelpCircle className="size-3.5" aria-hidden="true" />
            <span>{showHint ? `Hint: ${maskedHint}` : "Hint"}</span>
          </button>
          <span className="text-xs text-[#a8a2a3]">
            Wrong letter flashes red and pauses advance. Backspace is fine.
          </span>
        </div>

        <span className="dh-simple-tabular rounded-full border border-[#2b2728] bg-[#1b1819] px-3.5 py-1.5 text-xs font-semibold text-[#f4f1f0]">
          {safePromptIdx + 1} of {typingPrompts.length} ·{" "}
          <span className="text-[#2fd37a]">{accuracyPct}%</span>
        </span>
      </div>

      {/* Inline Word Quiz Card after completing a prompt containing a new word */}
      {activeQuizWord && quizQuestion && (
        <div className="dh-simple-card dh-fade-up space-y-4 border-[#2fd37a]/50 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#2fd37a]">
              Quick word quiz · {quizQuestion.word}
            </span>
            <button
              type="button"
              onClick={goToNextPromptOrSummary}
              className="text-xs text-[#a8a2a3] hover:text-[#f4f1f0]"
            >
              Skip
            </button>
          </div>
          <p className="text-base font-bold text-[#f4f1f0]">{quizQuestion.prompt}</p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {quizQuestion.options.map((opt, idx) => {
              const isCorrect = idx === quizQuestion.correctIndex;
              const isWrongPicked = quizWrongIndices.includes(idx);
              const highlightGreen = (quizSolved || quizRevealed) && isCorrect;

              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleQuizChoice(idx)}
                  className={`flex min-h-[48px] items-center justify-between rounded-[14px] border px-4 text-left text-sm font-semibold transition-colors ${
                    highlightGreen
                      ? "dh-correct-anim border-[#2fd37a] bg-[#2fd37a] text-[#072213]"
                      : isWrongPicked
                        ? "dh-wrong-shake border-[#ff5d5d] bg-[#ff5d5d]/15 text-[#ff5d5d]"
                        : "border-[#2b2728] bg-[#0f0d0e] text-[#f4f1f0] hover:bg-[#231f21]"
                  }`}
                >
                  <span>
                    {idx + 1}. {opt}
                  </span>
                  {highlightGreen && <Check className="size-4" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
          {quizRevealed && (
            <button
              type="button"
              onClick={goToNextPromptOrSummary}
              className="dh-simple-btn dh-simple-btn-primary h-10 px-4 text-xs"
            >
              Continue typing
            </button>
          )}
        </div>
      )}

      {showSettingsDrawer && (
        <div className="dh-simple-card dh-fade-up grid gap-4 p-4 sm:grid-cols-3">
          <div>
            <p className="mb-2 text-xs font-semibold text-[#a8a2a3]">Speed</p>
            <div className="flex gap-2">
              {([0.75, 1, 1.25] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  data-active={audioSpeed === r}
                  onClick={() => onChangeSpeed(r)}
                  className="dh-simple-pill min-h-[36px] px-3 text-xs"
                >
                  {r}x
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-[#a8a2a3]">Auto replay when stuck</p>
            <div className="flex gap-2">
              <button
                type="button"
                data-active={!autoReplay10s}
                onClick={() => setAutoReplay10s(false)}
                className="dh-simple-pill min-h-[36px] px-3 text-xs"
              >
                Off
              </button>
              <button
                type="button"
                data-active={autoReplay10s}
                onClick={() => setAutoReplay10s(true)}
                className="dh-simple-pill min-h-[36px] px-3 text-xs"
              >
                10 s
              </button>
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-[#a8a2a3]">Case and end punctuation</p>
            <button
              type="button"
              data-active={lenientPunctuation}
              onClick={() => setLenientPunctuation((v) => !v)}
              className="dh-simple-pill min-h-[36px] px-4 text-xs"
            >
              {lenientPunctuation ? "Lenient" : "Strict"}
            </button>
          </div>
        </div>
      )}

      {/* Full Story 240ms Slide-In Drawer */}
      <div
        aria-hidden={!showFullStoryDrawer}
        onClick={() => setShowFullStoryDrawer(false)}
        className={`dh-drawer-scrim fixed inset-0 z-40 bg-black/60 ${
          showFullStoryDrawer ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
      />
      <aside
        role="dialog"
        aria-modal={showFullStoryDrawer}
        aria-label="Full story sentences"
        className={`dh-drawer-panel fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col gap-4 border-l border-[#2b2728] bg-[#141112] p-5 shadow-2xl ${
          showFullStoryDrawer ? "translate-x-0" : "pointer-events-none translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-[#f4f1f0]">Full story</h3>
          <button
            type="button"
            onClick={() => setShowFullStoryDrawer(false)}
            aria-label="Close full story"
            className="rounded-lg p-1.5 text-[#a8a2a3] hover:bg-[#231f21] hover:text-[#f4f1f0]"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto pr-1">
          {story.sentences.map((s, idx) => {
            const done = completedIndices.includes(idx);
            const active = typingSource === "sentences" && idx === safePromptIdx;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setTypingSource("sentences");
                  setPromptIdx(idx);
                  setTypedValue("");
                  setShowFullStoryDrawer(false);
                }}
                className={`flex w-full items-center gap-3 rounded-[12px] border px-3.5 py-2.5 text-left text-sm transition-colors ${
                  active
                    ? "border-[#2fd37a] bg-[#2fd37a]/10 text-[#f4f1f0]"
                    : "border-[#2b2728] bg-[#0f0d0e] text-[#f4f1f0] hover:bg-[#231f21]"
                }`}
              >
                <span
                  className={`size-2.5 shrink-0 rounded-full ${
                    done ? "bg-[#2fd37a]" : "bg-[#5d5658]"
                  }`}
                />
                <span>{s.text}</span>
              </button>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
