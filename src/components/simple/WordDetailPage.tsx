import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Check, Mic, RotateCcw, Volume2 } from "lucide-react";
import { useSimpleStore } from "@/lib/simple/store/useSimpleStore";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { useSpeechRecognition } from "@/lib/simple/useSpeechRecognition";
import { loadOxfordLevels, loadWords350 } from "@/lib/simple/data";
import type { OxfordWord, Word350Entry } from "@/lib/simple/schemas";
import {
  evaluateTypingInput,
  scoreSpokenWordMatch,
  splitSyllablesHint,
} from "@/lib/simple/typing-matcher";
import {
  buildWordQuizQuestion,
  deriveWordStatus,
  formatWordSourceTag,
  rateMyWordWithFsrs,
} from "@/lib/simple/word-bank";
import { SimpleConfirmDialog } from "@/components/simple/SimpleConfirmDialog";
import { UI_STRINGS, pickUi } from "@/content/simple/ui-strings";

type DrillMode = "listen" | "say" | "type" | "quiz";

export function WordDetailPage({ wordId }: { wordId: string }) {
  const { myWords, settings, upsertWord } = useSimpleStore();
  const lang = settings.uiLang;
  const record = myWords.find((w) => w.id === wordId);

  const [drill, setDrill] = useState<DrillMode>("listen");
  const [typed, setTyped] = useState("");
  const [sayMatch, setSayMatch] = useState<number | null>(null);
  const [quizChoice, setQuizChoice] = useState<number | null>(null);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);
  const [nextReviewLabel, setNextReviewLabel] = useState("soon");

  const [words350, setWords350] = useState<Word350Entry[]>([]);
  const [oxford, setOxford] = useState<OxfordWord[]>([]);

  const speech = useSpeechRecognition({
    continuous: false,
    interimResults: false,
    lang: "en-US",
    onFinalSegment: (segment) => {
      if (!record) return;
      const score = scoreSpokenWordMatch(record.word, segment);
      setSayMatch(score);
      void upsertWord(rateMyWordWithFsrs(record, score >= 75 ? "Good" : "Hard"));
    },
  });

  useEffect(() => {
    let active = true;
    void Promise.all([loadWords350(), loadOxfordLevels()]).then(([w, o]) => {
      if (!active) return;
      setWords350(w);
      setOxford(o);
    });
    return () => {
      active = false;
      audioManager.stop();
    };
  }, []);

  useEffect(() => {
    if (!record) return;
    const days = Math.max(
      0,
      Math.ceil((new Date(record.fsrsCard.dueAt).getTime() - Date.now()) / 86_400_000),
    );
    setNextReviewLabel(days === 0 ? "due today" : days === 1 ? "tomorrow" : `in ${days}d`);
  }, [record]);

  const quiz = useMemo(() => {
    if (!record) return null;
    return buildWordQuizQuestion({
      targetWord: record.word,
      sentence: record.examples[0] ?? record.meaningEn,
      words350,
      oxford,
      myWords,
    });
  }, [record, words350, oxford, myWords]);

  if (!record) {
    return (
      <div className="dh-simple-card mx-auto max-w-md space-y-4 p-6 text-center">
        <h1 className="text-2xl font-extrabold text-[#f4f1f0]">Word not found</h1>
        <p className="text-xs text-[#a8a2a3]">
          Pick words in Step 3 of a stage to practice and review them here.
        </p>
        <Link
          to="/words"
          dir={lang === "ar" ? "rtl" : "ltr"}
          className="dh-simple-btn dh-simple-btn-primary"
        >
          {pickUi(UI_STRINGS.words.backToAllWords, lang)}
        </Link>
      </div>
    );
  }

  const status = deriveWordStatus(record);
  const typingEval = evaluateTypingInput(record.word, typed);

  const handleStartSayIt = async () => {
    setDrill("say");
    setSayMatch(null);
    audioManager.stop();
    await speech.start({ continuous: false });
  };

  const handleRestartDrill = () => {
    audioManager.stop();
    speech.stop();
    setConfirmRestartOpen(false);
    setDrill("listen");
    setTyped("");
    setSayMatch(null);
    setQuizChoice(null);
    speech.setTranscript("");
  };

  return (
    <div className="dh-fade-up space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/words"
          dir={lang === "ar" ? "rtl" : "ltr"}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#a8a2a3] hover:text-[#f4f1f0]"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>{pickUi(UI_STRINGS.words.backToAllWords, lang)}</span>
        </Link>

        <button
          type="button"
          dir={lang === "ar" ? "rtl" : "ltr"}
          onClick={() => setConfirmRestartOpen(true)}
          className="dh-simple-btn dh-simple-btn-surface h-10 px-3.5 text-xs"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          <span>{pickUi(UI_STRINGS.session.restart, lang)}</span>
        </button>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr] lg:items-start">
        <div className="space-y-4">
          <span className="inline-flex items-center rounded-full border border-[#2b2728] bg-[#1b1819] px-3.5 py-1.5 text-xs font-semibold text-[#2fd37a]">
            {formatWordSourceTag(record.source)}
          </span>

          <div className="flex flex-wrap items-center gap-4">
            <h1 className="text-4xl font-extrabold tracking-tight text-[#f4f1f0] sm:text-5xl">
              {record.word}
            </h1>
            <button
              type="button"
              onClick={() => audioManager.speakText(record.word, settings.audioSpeed)}
              aria-label={`Listen to ${record.word}`}
              className="flex size-11 items-center justify-center rounded-full border border-[#2b2728] bg-[#1b1819] text-[#2fd37a] hover:bg-[#231f21]"
            >
              <Volume2 className="size-5" aria-hidden="true" />
            </button>
          </div>

          <p className="text-sm text-[#a8a2a3]">
            {record.pos} · {status} · next review {nextReviewLabel} ·{" "}
            {splitSyllablesHint(record.word)}
          </p>

          {settings.showVerifiedArabic && record.meaningAr && (
            <p dir="rtl" className="dh-ar text-lg font-bold text-[#2fd37a]">
              {record.meaningAr}
            </p>
          )}

          {/* 4 Practice Action Tabs */}
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              dir={lang === "ar" ? "rtl" : "ltr"}
              onClick={() => {
                speech.stop();
                setDrill("listen");
                audioManager.speakText(record.word, settings.audioSpeed);
              }}
              className={`dh-simple-btn h-11 px-4 text-xs ${
                drill === "listen" ? "dh-simple-btn-primary" : "dh-simple-btn-surface"
              }`}
            >
              {pickUi(UI_STRINGS.words.listen, lang)}
            </button>
            <button
              type="button"
              dir={lang === "ar" ? "rtl" : "ltr"}
              onClick={() => {
                if (speech.listening) {
                  speech.stop();
                } else {
                  void handleStartSayIt();
                }
              }}
              aria-pressed={speech.listening}
              className={`dh-simple-btn h-11 px-4 text-xs ${
                drill === "say" ? "dh-simple-btn-primary" : "dh-simple-btn-surface"
              } ${speech.listening ? "dh-mic-pulse" : ""}`}
            >
              <Mic className="size-3.5" aria-hidden="true" />
              <span>{speech.listening ? "..." : pickUi(UI_STRINGS.words.sayIt, lang)}</span>
            </button>
            <button
              type="button"
              dir={lang === "ar" ? "rtl" : "ltr"}
              onClick={() => {
                speech.stop();
                setDrill("type");
              }}
              className={`dh-simple-btn h-11 px-4 text-xs ${
                drill === "type" ? "dh-simple-btn-primary" : "dh-simple-btn-surface"
              }`}
            >
              {pickUi(UI_STRINGS.words.typeIt, lang)}
            </button>
            <button
              type="button"
              dir={lang === "ar" ? "rtl" : "ltr"}
              onClick={() => {
                speech.stop();
                setQuizChoice(null);
                setDrill("quiz");
              }}
              className={`dh-simple-btn h-11 px-4 text-xs ${
                drill === "quiz" ? "dh-simple-btn-primary" : "dh-simple-btn-surface"
              }`}
            >
              {pickUi(UI_STRINGS.words.quizMe, lang)}
            </button>
          </div>

          {/* Drill Workspace */}
          {drill === "say" && (
            <div className="dh-simple-card space-y-2.5 p-4 text-xs">
              {sayMatch !== null ? (
                <p className="font-semibold text-[#2fd37a]">Pronunciation match: {sayMatch}%</p>
              ) : (
                <p className="text-[#a8a2a3]">
                  {speech.listening
                    ? "Listening... speak the word clearly."
                    : "Tap Say it above and speak the word aloud."}
                </p>
              )}

              {(speech.errorMessage || speech.permissionGuidance) && (
                <div className="space-y-2 rounded-[12px] border border-[#ffb454]/40 bg-[#ffb454]/10 p-3 text-[#ffb454]">
                  <p>{speech.errorMessage ?? speech.permissionGuidance}</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void speech.retryPermission()}
                      className="dh-simple-btn dh-simple-btn-surface h-9 px-3 text-xs"
                    >
                      Try again
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrill("type")}
                      className="dh-simple-btn dh-simple-btn-surface h-9 px-3 text-xs"
                    >
                      {pickUi(UI_STRINGS.words.typeIt, lang)}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {drill === "type" && (
            <div className="dh-simple-card space-y-2 p-4">
              <label htmlFor="detail-type-word" className="block text-xs text-[#a8a2a3]">
                Type the word accurately
              </label>
              <input
                id="detail-type-word"
                type="text"
                value={typed}
                onChange={(e) => {
                  const v = e.target.value;
                  setTyped(v);
                  if (evaluateTypingInput(record.word, v).isComplete) {
                    void upsertWord(rateMyWordWithFsrs(record, "Good"));
                  }
                }}
                placeholder={record.word}
                className={`min-h-[44px] w-full rounded-[12px] border bg-[#0f0d0e] px-3 text-sm font-semibold text-[#f4f1f0] outline-none ${
                  typingEval.isComplete
                    ? "border-[#2fd37a]"
                    : typingEval.hadWrongChar
                      ? "border-[#ff5d5d]"
                      : "border-[#2b2728]"
                }`}
              />
              {typingEval.isComplete && (
                <p className="text-xs font-semibold text-[#2fd37a]">Matched &amp; updated FSRS!</p>
              )}
            </div>
          )}

          {drill === "quiz" && quiz && (
            <div className="dh-simple-card space-y-3 p-4">
              <p className="text-sm font-bold text-[#f4f1f0]">{quiz.prompt}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {quiz.options.map((opt, idx) => {
                  const right = idx === quiz.correctIndex;
                  const picked = quizChoice === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setQuizChoice(idx);
                        void upsertWord(rateMyWordWithFsrs(record, right ? "Good" : "Again"));
                      }}
                      className={`flex min-h-[44px] items-center justify-between rounded-[12px] border px-3 text-left text-xs font-semibold ${
                        quizChoice !== null && right
                          ? "dh-correct-anim border-[#2fd37a] bg-[#2fd37a] text-[#072213]"
                          : picked && !right
                            ? "dh-wrong-shake border-[#ff5d5d] bg-[#ff5d5d]/15 text-[#ff5d5d]"
                            : "border-[#2b2728] bg-[#0f0d0e] text-[#f4f1f0]"
                      }`}
                    >
                      <span>{opt}</span>
                      {quizChoice !== null && right && (
                        <Check className="size-4" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Examples & Jump Back to Stage */}
        <div className="space-y-3">
          {record.examples.slice(0, 3).map((ex, i) => (
            <div
              key={i}
              className="dh-simple-card flex items-center justify-between gap-4 p-4 sm:p-5"
            >
              <p className="text-base font-bold text-[#f4f1f0]">{ex}</p>
              <button
                type="button"
                onClick={() => audioManager.speakText(ex, settings.audioSpeed)}
                aria-label={`Play example ${i + 1}`}
                className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#2b2728] bg-[#0f0d0e] text-[#2fd37a]"
              >
                <Volume2 className="size-4" aria-hidden="true" />
              </button>
            </div>
          ))}

          <Link
            to="/learn/session/$stageId"
            params={{ stageId: record.source.stageId }}
            className="dh-simple-card flex items-center justify-between gap-4 p-4 sm:p-5 hover:border-[#2fd37a]"
          >
            <div>
              <p className="text-base font-bold text-[#f4f1f0]">
                Open story: Stage {record.source.stageId}, Part {record.source.part}
              </p>
              {record.source.sentenceText && (
                <p className="mt-1 text-xs text-[#a8a2a3]">{record.source.sentenceText}</p>
              )}
            </div>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#2b2728] bg-[#0f0d0e] text-[#2fd37a]">
              <Volume2 className="size-4" aria-hidden="true" />
            </span>
          </Link>
        </div>
      </div>

      <SimpleConfirmDialog
        open={confirmRestartOpen}
        title={pickUi(UI_STRINGS.session.restartConfirmTitle, lang)}
        description={pickUi(UI_STRINGS.session.restartSimpleConfirmBody, lang)}
        dir={lang === "ar" ? "rtl" : "ltr"}
        onClose={() => setConfirmRestartOpen(false)}
        actions={[
          {
            label: pickUi(UI_STRINGS.settings.cancel, lang),
            onClick: () => setConfirmRestartOpen(false),
            variant: "surface",
          },
          {
            label: pickUi(UI_STRINGS.session.yesRestart, lang),
            onClick: handleRestartDrill,
            variant: "danger",
          },
        ]}
      />
    </div>
  );
}
