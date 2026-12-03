import { useState } from "react";
import { Volume2, Mic, CheckCircle2, Plus, BookmarkCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { speak } from "@/lib/app";
import { useSpeechRecognition } from "@/hooks/use-speech-recognition";
import { evaluateShadowingAttempt, type ShadowingEvaluation } from "@/lib/path/shadowing";
import {
  addPersonalWord,
  getLearningPathState,
  queueWordForPractice,
} from "@/services/learningPath";
import { getAiQuotaSnapshot, requestSpeakingFeedback } from "@/services/tutor";
import type { AiQuotaState, StageUnit, TapWordEntry } from "@/services/learningPath.schemas";
import { MediaPlayer } from "@/components/listening/MediaPlayer";
import { WhiteboardDeck } from "./WhiteboardDeck";

type UnitDoneFn = (scorePct?: number) => void;

/* ---------------- 1. Grammar Unit ---------------- */

export function GrammarUnitView({
  unit,
  showArabicHints,
  stageCode,
  currentUnitText,
  onComplete,
}: {
  unit: StageUnit;
  showArabicHints: boolean;
  stageCode?: string;
  currentUnitText?: string;
  onComplete: UnitDoneFn;
}) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  if (unit.payload.kind !== "grammar_rule") return null;
  const payload = unit.payload;

  const correctCount = payload.quizItems.filter((q) => answers[q.id] === q.correctAnswer).length;
  const scorePct = Math.round((correctCount / payload.quizItems.length) * 100);

  return (
    <div className="space-y-6">
      <WhiteboardDeck
        cards={payload.boardCards}
        showArabicHints={showArabicHints}
        stageCode={stageCode ?? unit.stageId}
        currentUnitText={currentUnitText ?? payload.grammarTopic}
      />

      <section className="surface-card space-y-4 p-5">
        <p className="eyebrow">Prepared Grammar Quiz (0 AI calls)</p>
        <h3 className="text-lg font-semibold">{payload.grammarTopic}</h3>

        <div className="space-y-5">
          {payload.quizItems.map((q, idx) => (
            <div key={q.id} className="space-y-2 border-t pt-4">
              <p className="font-medium">
                {idx + 1}. {q.prompt}
              </p>
              <div className="grid gap-2">
                {q.options.map((opt) => (
                  <Button
                    key={opt}
                    variant="unstyled"
                    size="content"
                    onClick={() => setAnswers((cur) => ({ ...cur, [q.id]: opt }))}
                    className={`min-h-10 justify-start rounded-md border px-3 py-2 text-left text-sm ${
                      answers[q.id] === opt
                        ? "border-primary bg-primary-soft font-semibold"
                        : "hover:bg-surface"
                    }`}
                  >
                    {opt}
                  </Button>
                ))}
              </div>
              {submitted && (
                <p className="text-xs text-muted-foreground">
                  {answers[q.id] === q.correctAnswer ? "Correct: " : "Answer: "}
                  {q.explanation}
                </p>
              )}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button
            variant="unstyled"
            size="content"
            onClick={() => setSubmitted(true)}
            className="btn btn-secondary min-h-10 px-4 text-sm"
          >
            Check answers
          </Button>
          {submitted && (
            <Button
              variant="unstyled"
              size="content"
              onClick={() => onComplete(scorePct)}
              className="btn btn-primary min-h-10 px-5 text-sm"
            >
              Complete unit ({scorePct}%)
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}

/* ---------------- 2. Personal Words Unit (max 3 + 5 steps) ---------------- */

export function WordsUnitView({
  unit,
  showArabicHints,
  onComplete,
}: {
  unit: StageUnit;
  showArabicHints: boolean;
  onComplete: UnitDoneFn;
}) {
  const [state, setState] = useState(() => getLearningPathState());
  const [activeIdx, setActiveIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [spellInput, setSpellInput] = useState("");
  const [spellFeedback, setSpellFeedback] = useState<string | null>(null);
  const [spokenMatch, setSpokenMatch] = useState<string | null>(null);
  const [testChoice, setTestChoice] = useState<string | null>(null);
  const [limitNotice, setLimitNotice] = useState<string | null>(null);
  const speech = useSpeechRecognition("en-US");
  if (unit.payload.kind !== "personal_words") return null;
  const payload = unit.payload;

  const chosenWords = payload.coreStageWords.filter((w) => state.personalWordIds.includes(w.id));
  const activeWord = chosenWords[activeIdx] ?? chosenWords[0] ?? payload.coreStageWords[0];
  const currentStep = activeWord?.practiceSteps[stepIdx] ?? "listen";

  function handleToggleWord(wordId: string) {
    setLimitNotice(null);
    const res = addPersonalWord(wordId, true);
    if (!res.ok) {
      setLimitNotice(
        `You already selected the maximum ${payload.maxWords} personal words for this stage.`,
      );
    } else {
      setState(res.state);
    }
  }

  return (
    <div className="space-y-6">
      <section className="surface-card space-y-4 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="eyebrow">Stage Vocabulary · Max {payload.maxWords} Personal Words</p>
            <h3 className="text-lg font-semibold">
              Selected: {state.personalWordIds.length} / {payload.maxWords}
            </h3>
          </div>
          {limitNotice && <p className="text-xs text-brand-text">{limitNotice}</p>}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {payload.coreStageWords.map((w) => {
            const added = state.personalWordIds.includes(w.id);
            return (
              <div
                key={w.id}
                className={`flex flex-col justify-between gap-2 rounded-lg border p-3 ${
                  added ? "border-primary bg-primary-soft/50" : ""
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold">{w.word}</span>
                    <Button
                      variant="unstyled"
                      size="content"
                      onClick={() => speak(w.word)}
                      aria-label={`Hear ${w.word}`}
                      className="btn btn-ghost size-8 p-0"
                    >
                      <Volume2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{w.definition}</p>
                </div>
                <Button
                  variant="unstyled"
                  size="content"
                  onClick={() => handleToggleWord(w.id)}
                  disabled={added}
                  className="btn btn-secondary min-h-8 px-2.5 text-xs"
                >
                  {added ? "Added to personal 3" : "Add (max 3)"}
                </Button>
              </div>
            );
          })}
        </div>
      </section>

      {activeWord && (
        <section className="surface-card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="eyebrow">
                5-Step Word Practice · Word {activeIdx + 1} of {Math.max(1, chosenWords.length)}
              </p>
              <h3 className="text-2xl font-semibold">{activeWord.word}</h3>
              <p className="text-xs text-muted-foreground">
                {activeWord.partOfSpeech} · Similar: {activeWord.synonyms.join(", ") || "—"}
              </p>
            </div>
            {chosenWords.length > 1 && (
              <div className="flex gap-1.5">
                {chosenWords.map((cw, idx) => (
                  <Button
                    key={cw.id}
                    variant="unstyled"
                    size="content"
                    onClick={() => {
                      setActiveIdx(idx);
                      setStepIdx(0);
                      setSpellInput("");
                      setSpellFeedback(null);
                      setTestChoice(null);
                    }}
                    className={`min-h-9 rounded-md border px-3 text-xs font-semibold ${
                      idx === activeIdx ? "border-primary bg-primary-soft" : ""
                    }`}
                  >
                    {cw.word}
                  </Button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {activeWord.practiceSteps.map((s, idx) => (
              <Button
                key={s}
                variant="unstyled"
                size="content"
                onClick={() => setStepIdx(idx)}
                className={`min-h-9 rounded-md border px-3 text-xs font-semibold capitalize ${
                  idx === stepIdx ? "border-primary bg-primary-soft" : "text-muted-foreground"
                }`}
              >
                {idx + 1}. {s}
              </Button>
            ))}
          </div>

          {currentStep === "listen" && (
            <div className="space-y-3 border-t pt-4">
              <p className="text-sm">{activeWord.definition}</p>
              {showArabicHints && activeWord.arabicHint && (
                <p dir="rtl" lang="ar" className="text-sm text-muted-foreground">
                  {activeWord.arabicHint}
                </p>
              )}
              <Button
                variant="unstyled"
                size="content"
                onClick={() => speak(activeWord.word, 0.85)}
                className="btn btn-primary min-h-10 px-4 text-sm"
              >
                <Volume2 className="size-4" aria-hidden="true" />
                Play word pronunciation
              </Button>
            </div>
          )}

          {currentStep === "spell" && (
            <div className="space-y-3 border-t pt-4">
              <p className="text-sm text-muted-foreground">
                Listen and type the spelling of <strong>{activeWord.definition}</strong>
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={spellInput}
                  onChange={(e) => setSpellInput(e.target.value)}
                  placeholder="Type the word..."
                  aria-label="Spell the word"
                  className="field"
                />
                <Button
                  variant="unstyled"
                  size="content"
                  onClick={() =>
                    setSpellFeedback(
                      spellInput.trim().toLowerCase() === activeWord.word.toLowerCase()
                        ? "Exact spelling!"
                        : `Target spelling: ${activeWord.word}`,
                    )
                  }
                  className="btn btn-secondary min-h-11 px-4"
                >
                  Check
                </Button>
              </div>
              {spellFeedback && <p className="text-sm font-medium">{spellFeedback}</p>}
            </div>
          )}

          {currentStep === "speak" && (
            <div className="space-y-3 border-t pt-4">
              <p className="text-sm text-muted-foreground">
                Say "{activeWord.word}" clearly aloud.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="unstyled"
                  size="content"
                  onClick={() => speak(activeWord.word, 0.85)}
                  className="btn btn-secondary min-h-10 px-4 text-sm"
                >
                  <Volume2 className="size-4" aria-hidden="true" />
                  Hear model
                </Button>
                {speech.supported && (
                  <Button
                    variant="unstyled"
                    size="content"
                    onClick={() => {
                      if (speech.status === "listening") {
                        void speech
                          .stopAndWait()
                          .then((txt) => setSpokenMatch(txt || "(no speech detected)"));
                      } else {
                        speech.setText("");
                        speech.start();
                      }
                    }}
                    className="btn btn-primary min-h-10 px-4 text-sm"
                  >
                    <Mic className="size-4" aria-hidden="true" />
                    {speech.status === "listening" ? "Stop mic" : "Speak word"}
                  </Button>
                )}
              </div>
              {spokenMatch && (
                <p className="text-sm">
                  Heard: <strong>{spokenMatch}</strong>
                </p>
              )}
            </div>
          )}

          {currentStep === "sentences" && (
            <ul className="space-y-2 border-t pt-4">
              {activeWord.exampleSentences.map((s, i) => (
                <li key={i} className="flex items-center justify-between gap-3 text-sm">
                  <span>{s}</span>
                  <Button
                    variant="unstyled"
                    size="content"
                    onClick={() => speak(s)}
                    aria-label={`Play sentence: ${s}`}
                    className="btn btn-ghost size-9 shrink-0 p-0"
                  >
                    <Volume2 className="size-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {currentStep === "test" && (
            <div className="space-y-3 border-t pt-4">
              <p className="text-sm font-medium">
                Which definition matches <strong>{activeWord.word}</strong>?
              </p>
              <div className="grid gap-2">
                {[
                  activeWord.definition,
                  "A musical instrument with strings.",
                  "To sleep late on weekends.",
                ].map((opt) => (
                  <Button
                    key={opt}
                    variant="unstyled"
                    size="content"
                    onClick={() => setTestChoice(opt)}
                    className={`min-h-10 justify-start rounded-md border px-3 py-2 text-left text-sm ${
                      testChoice === opt ? "border-primary bg-primary-soft font-semibold" : ""
                    }`}
                  >
                    {opt}
                  </Button>
                ))}
              </div>
              {testChoice && (
                <p className="text-xs font-medium">
                  {testChoice === activeWord.definition
                    ? "Correct!"
                    : "Try again — check the definition above."}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap justify-between gap-3 border-t pt-4">
            <Button
              variant="unstyled"
              size="content"
              onClick={() => setStepIdx((s) => Math.min(4, s + 1))}
              disabled={stepIdx >= 4}
              className="btn btn-secondary min-h-10 px-4 text-sm"
            >
              Next step
            </Button>
            <Button
              variant="unstyled"
              size="content"
              onClick={() => onComplete(100)}
              className="btn btn-primary min-h-10 px-5 text-sm"
            >
              Save words & complete unit
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

/* ---------------- 3. Listening Guided Unit (No subtitles -> Subtitles + Tap-a-word) ---------------- */

export function ListeningUnitView({
  unit,
  showArabicHints,
  onComplete,
}: {
  unit: StageUnit;
  showArabicHints: boolean;
  onComplete: UnitDoneFn;
}) {
  const [pass, setPass] = useState<1 | 2>(1);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [activeTapWord, setActiveTapWord] = useState<TapWordEntry | null>(null);
  const [state, setState] = useState(() => getLearningPathState());
  const [notice, setNotice] = useState<string | null>(null);
  const [dictationInput, setDictationInput] = useState("");
  const [dictationChecked, setDictationChecked] = useState(false);
  const [ttsSpeed, setTtsSpeed] = useState<0.75 | 1 | 1.25>(1);
  if (unit.payload.kind !== "listening_guided") return null;
  const payload = unit.payload;

  const fullText = payload.segments.map((s) => s.text).join(" ");
  const durationSeconds = Math.max(
    1,
    Math.ceil((payload.segments[payload.segments.length - 1]?.end_ms ?? 15000) / 1000),
  );
  const glossaryMap = new Map<string, TapWordEntry>();
  for (const g of payload.glossary) {
    glossaryMap.set(g.normalized, g);
    for (const part of g.normalized.split(/\s+/)) {
      if (!glossaryMap.has(part)) glossaryMap.set(part, g);
    }
  }

  function handleWordTap(rawToken: string) {
    const clean = rawToken.toLowerCase().replace(/[^a-z]/g, "");
    const found = glossaryMap.get(clean) ?? {
      word: clean || rawToken,
      normalized: clean || rawToken,
      englishDefinition: "Stage story word — add to your practice list if unfamiliar.",
      synonyms: [],
      arabicHint: null,
      sentence: fullText.split(/[.!?]/)[0] ?? rawToken,
      wordAudioRef: null,
      sentenceAudioRef: null,
    };
    setActiveTapWord(found);
    setNotice(null);
  }

  const allAnswered = payload.comprehensionQuestions.every((q) => Boolean(answers[q.id]));
  const correctCount = payload.comprehensionQuestions.filter(
    (q) => answers[q.id] === q.correctAnswer,
  ).length;

  return (
    <div className="space-y-6">
      <section className="surface-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="eyebrow">
              Source: {payload.source} ·{" "}
              {payload.isMockTiming ? "Mock segment timings" : "Aligned story"}
            </p>
            <h3 className="text-lg font-semibold">{payload.storyTitle}</h3>
          </div>
          <div className="flex gap-1.5">
            <Button
              variant="unstyled"
              size="content"
              onClick={() => setPass(1)}
              className={`min-h-9 rounded-md border px-3 text-xs font-semibold ${
                pass === 1 ? "border-primary bg-primary-soft" : ""
              }`}
            >
              Pass 1 · No subtitles
            </Button>
            <Button
              variant="unstyled"
              size="content"
              onClick={() => setPass(2)}
              className={`min-h-9 rounded-md border px-3 text-xs font-semibold ${
                pass === 2 ? "border-primary bg-primary-soft" : ""
              }`}
            >
              Pass 2 · Subtitles + Tap-a-word
            </Button>
          </div>
        </div>

        {payload.audioRef ? (
          <MediaPlayer
            clip={{
              id: payload.storyId,
              title: payload.storyTitle,
              topic: "Stage Story",
              description: "Aligned stage story audio",
              media_type: "audio",
              media_url: payload.audioRef,
              thumbnail_url: null,
              duration_seconds: durationSeconds,
              difficulty_level: "A1",
              transcript: fullText,
              source: "Daily Hour Stories",
              is_sample: false,
              vocabulary_references: payload.glossary.map((g) => g.word),
            }}
            position={0}
            {...(pass === 2 ? { segments: payload.segments } : {})}
            glossary={payload.glossary}
            onTapWord={(word) => handleWordTap(word)}
            onProgress={() => {}}
            onEnded={() => {}}
            onPersistence={() => {}}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="unstyled"
              size="content"
              onClick={() => speak(fullText, ttsSpeed)}
              className="btn btn-primary min-h-10 px-4 text-sm"
            >
              <Volume2 className="size-4" aria-hidden="true" />
              Play full story audio ({ttsSpeed}×)
            </Button>
            <div className="flex gap-1" role="group" aria-label="Story playback speed">
              {([0.75, 1, 1.25] as const).map((sp) => (
                <Button
                  key={sp}
                  variant="unstyled"
                  size="content"
                  onClick={() => setTtsSpeed(sp)}
                  className={`min-h-9 rounded-md border px-2.5 text-xs font-semibold tabular-nums ${
                    ttsSpeed === sp ? "border-primary bg-primary-soft" : ""
                  }`}
                >
                  {sp}×
                </Button>
              ))}
            </div>
          </div>
        )}

        {pass === 1 ? (
          <div className="space-y-4 border-t pt-4">
            <p className="text-sm text-muted-foreground">
              Listen without reading first, then answer the comprehension questions below.
            </p>
            {payload.comprehensionQuestions.map((q, i) => (
              <div key={q.id} className="space-y-2 border-t pt-3">
                <p className="text-sm font-medium">
                  {i + 1}. {q.prompt}
                </p>
                <div className="grid gap-1.5">
                  {q.options.map((opt) => (
                    <Button
                      key={opt}
                      variant="unstyled"
                      size="content"
                      onClick={() => setAnswers((cur) => ({ ...cur, [q.id]: opt }))}
                      className={`min-h-10 justify-start rounded-md border px-3 py-2 text-left text-sm ${
                        answers[q.id] === opt ? "border-primary bg-primary-soft font-semibold" : ""
                      }`}
                    >
                      {opt}
                    </Button>
                  ))}
                </div>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs tabular-nums text-muted-foreground">
                Answered: {Object.keys(answers).length} / {payload.comprehensionQuestions.length}
                {allAnswered
                  ? ` · Score: ${correctCount}/${payload.comprehensionQuestions.length}`
                  : ""}
              </p>
              <Button
                variant="unstyled"
                size="content"
                onClick={() => setPass(2)}
                className="btn btn-secondary min-h-10 px-4 text-sm"
              >
                Unlock Pass 2 (Subtitles)
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 border-t pt-4">
            <p className="text-xs text-muted-foreground">
              Tap any word to open its card (definition, synonyms, pronunciation, Add / Practice),
              or play an individual segment.
            </p>
            <div className="space-y-2.5">
              {payload.segments.map((seg) => (
                <div
                  key={seg.id}
                  className="flex items-start justify-between gap-3 rounded-lg border p-3"
                >
                  <div className="flex flex-wrap gap-x-1.5 gap-y-1 text-base leading-relaxed">
                    {seg.text.split(/\s+/).map((tok, ti) => (
                      <Button
                        key={`${seg.id}-${ti}`}
                        variant="unstyled"
                        size="content"
                        onClick={() => handleWordTap(tok)}
                        className="rounded px-0.5 text-left hover:bg-primary-soft hover:text-brand-text"
                      >
                        {tok}
                      </Button>
                    ))}
                    <span className="w-full font-mono text-[11px] tabular-nums text-muted-foreground">
                      {seg.start_ms}–{seg.end_ms} ms · confidence {Math.round(seg.confidence * 100)}
                      %
                    </span>
                  </div>
                  <Button
                    variant="unstyled"
                    size="content"
                    onClick={() => speak(seg.text)}
                    aria-label={`Play segment: ${seg.text}`}
                    className="btn btn-ghost size-9 shrink-0 p-0"
                  >
                    <Volume2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>

            {activeTapWord && (
              <div className="rounded-lg border bg-surface p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="eyebrow">Tap-a-word Card</p>
                    <h4 className="text-xl font-semibold">{activeTapWord.word}</h4>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="unstyled"
                      size="content"
                      onClick={() => speak(activeTapWord.word, 0.85)}
                      className="btn btn-ghost min-h-9 px-3 text-xs"
                    >
                      <Volume2 className="size-3.5" aria-hidden="true" />
                      Word
                    </Button>
                    <Button
                      variant="unstyled"
                      size="content"
                      onClick={() => speak(activeTapWord.sentence)}
                      className="btn btn-ghost min-h-9 px-3 text-xs"
                    >
                      <Volume2 className="size-3.5" aria-hidden="true" />
                      Sentence
                    </Button>
                  </div>
                </div>
                <p className="text-sm">{activeTapWord.englishDefinition}</p>
                {activeTapWord.synonyms.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Synonyms: {activeTapWord.synonyms.join(", ")}
                  </p>
                )}
                <p className="text-xs italic text-muted-foreground">"{activeTapWord.sentence}"</p>
                {showArabicHints && activeTapWord.arabicHint && (
                  <p dir="rtl" lang="ar" className="text-sm text-muted-foreground">
                    {activeTapWord.arabicHint}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    variant="unstyled"
                    size="content"
                    onClick={() => {
                      const wid = `w-${activeTapWord.normalized.replace(/\s+/g, "-")}`;
                      const res = addPersonalWord(wid, false);
                      setState(res.state);
                      setNotice(
                        res.ok
                          ? `Added "${activeTapWord.word}" (${res.state.personalWordIds.length}/3 personal words).`
                          : "Max 3 personal words reached for this stage.",
                      );
                    }}
                    className="btn btn-secondary min-h-9 px-3 text-xs"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    Add ({state.personalWordIds.length}/3)
                  </Button>
                  <Button
                    variant="unstyled"
                    size="content"
                    onClick={() => {
                      const wid = `w-${activeTapWord.normalized.replace(/\s+/g, "-")}`;
                      setState(queueWordForPractice(wid));
                      setNotice(`Added "${activeTapWord.word}" to Practice queue.`);
                    }}
                    className="btn btn-secondary min-h-9 px-3 text-xs"
                  >
                    <BookmarkCheck className="size-3.5" aria-hidden="true" />
                    Practice
                  </Button>
                  <Button
                    variant="unstyled"
                    size="content"
                    onClick={() => {
                      const wid = `w-${activeTapWord.normalized.replace(/\s+/g, "-")}`;
                      const res = addPersonalWord(wid, true);
                      setState(res.state);
                      setNotice(
                        res.ok
                          ? `Added "${activeTapWord.word}" and queued for Practice.`
                          : "Personal word cap (3) reached — queued for Practice only.",
                      );
                      if (!res.ok) setState(queueWordForPractice(wid));
                    }}
                    className="btn btn-primary min-h-9 px-3 text-xs"
                  >
                    Add & Practice
                  </Button>
                </div>
                {notice && <p className="text-xs font-medium text-brand-text">{notice}</p>}
              </div>
            )}

            {payload.dictationSentences.length > 0 && (
              <div className="space-y-2 border-t pt-4">
                <p className="eyebrow">Optional Short Dictation</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="unstyled"
                    size="content"
                    onClick={() => speak(payload.dictationSentences[0] ?? "", 0.8)}
                    className="btn btn-secondary min-h-9 px-3 text-xs"
                  >
                    <Volume2 className="size-3.5" aria-hidden="true" />
                    Hear dictation line
                  </Button>
                  <input
                    type="text"
                    value={dictationInput}
                    onChange={(e) => {
                      setDictationInput(e.target.value);
                      setDictationChecked(false);
                    }}
                    placeholder="Type what you hear..."
                    aria-label="Dictation sentence"
                    className="field max-w-md"
                  />
                  <Button
                    variant="unstyled"
                    size="content"
                    onClick={() => setDictationChecked(true)}
                    className="btn btn-ghost min-h-9 px-3 text-xs"
                  >
                    Check
                  </Button>
                </div>
                {dictationChecked && (
                  <p className="text-xs text-muted-foreground">
                    Target: "{payload.dictationSentences[0]}"
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end border-t pt-4">
          <Button
            variant="unstyled"
            size="content"
            onClick={() =>
              onComplete(Math.round((correctCount / payload.comprehensionQuestions.length) * 100))
            }
            className="btn btn-primary min-h-10 px-5 text-sm"
          >
            Complete listening & continue to shadowing
          </Button>
        </div>
      </section>
    </div>
  );
}

/* ---------------- 4. Shadowing Unit ---------------- */

export function ShadowingUnitView({
  unit,
  stageCode,
  currentUnitText,
  onComplete,
}: {
  unit: StageUnit;
  stageCode?: string;
  currentUnitText?: string;
  onComplete: UnitDoneFn;
}) {
  const [idx, setIdx] = useState(0);
  const [attempt, setAttempt] = useState(1);
  const [spoken, setSpoken] = useState("");
  const [evalRes, setEvalRes] = useState<ShadowingEvaluation | null>(null);
  const [speakingTips, setSpeakingTips] = useState<string[]>([]);
  const [tutorNote, setTutorNote] = useState<string | null>(null);
  const [quota, setQuota] = useState<AiQuotaState>(() => getAiQuotaSnapshot());
  const speech = useSpeechRecognition("en-US");
  if (unit.payload.kind !== "shadowing") return null;
  const payload = unit.payload;

  const current = payload.sentences[idx] ?? payload.sentences[0];
  if (!current) return null;

  function runCheck(transcript: string) {
    if (!current) return;
    const evaluation = evaluateShadowingAttempt({
      targetSentence: current.text,
      spokenTranscript: transcript,
      attemptNumber: attempt,
      maxAttempts: payload.maxAttempts,
      passThresholdPct: payload.passThresholdPct,
    });
    setEvalRes(evaluation);
    setTutorNote(null);

    void requestSpeakingFeedback({
      targetSentence: current.text,
      spokenTranscript: transcript,
      attemptNumber: attempt,
      maxAttempts: payload.maxAttempts,
      passThresholdPct: payload.passThresholdPct,
      stageCode: stageCode ?? unit.stageId,
      currentUnitText: currentUnitText ?? current.text,
    }).then((res) => {
      setQuota(res.quota);
      setSpeakingTips(res.data.tips);
      if (res.status === "resting" && res.fallbackMessage) {
        setTutorNote(res.fallbackMessage);
      } else if (!res.usedMock) {
        setEvalRes((prev) =>
          prev
            ? {
                ...prev,
                similarityPct: Math.round(res.data.score),
                passed: res.data.score >= payload.passThresholdPct,
                wordDiffs: res.data.wordDiffs,
              }
            : prev,
        );
      }
    });
  }

  return (
    <section className="surface-card space-y-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="eyebrow">
          Shadowing · Sentence {idx + 1} of {payload.sentences.length}
        </p>
        <p className="text-xs tabular-nums text-muted-foreground">
          Attempt {attempt} / {payload.maxAttempts} · Target {payload.passThresholdPct}%+ · AI{" "}
          {quota.callsUsed}/{quota.dailyLimit}
        </p>
      </div>

      <h3 className="text-xl font-semibold leading-snug">{current.text}</h3>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="unstyled"
          size="content"
          onClick={() => speak(current.text, 0.85)}
          className="btn btn-secondary min-h-10 px-4 text-sm"
        >
          <Volume2 className="size-4" aria-hidden="true" />
          Listen
        </Button>
        {speech.supported && (
          <Button
            variant="unstyled"
            size="content"
            onClick={() => {
              if (speech.status === "listening") {
                void speech.stopAndWait().then((txt) => {
                  setSpoken(txt);
                  runCheck(txt);
                });
              } else {
                speech.setText("");
                speech.start();
              }
            }}
            className="btn btn-primary min-h-10 px-4 text-sm"
          >
            <Mic className="size-4" aria-hidden="true" />
            {speech.status === "listening" ? "Stop & compare" : "Repeat aloud"}
          </Button>
        )}
      </div>

      <div className="space-y-2">
        <input
          type="text"
          value={
            speech.status === "listening" ? `${speech.finalText} ${speech.interim}`.trim() : spoken
          }
          onChange={(e) => setSpoken(e.target.value)}
          placeholder="Transcript appears here (or type what you said)..."
          aria-label="Shadowing spoken text"
          className="field"
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="unstyled"
            size="content"
            onClick={() => runCheck(spoken)}
            disabled={!spoken.trim()}
            className="btn btn-secondary min-h-9 px-4 text-xs"
          >
            Compare transcript
          </Button>
          {evalRes && !evalRes.passed && evalRes.attemptsRemaining > 0 && (
            <Button
              variant="unstyled"
              size="content"
              onClick={() => {
                setAttempt((a) => a + 1);
                setSpoken("");
                setEvalRes(null);
                setSpeakingTips([]);
                setTutorNote(null);
              }}
              className="btn btn-ghost min-h-9 px-3 text-xs"
            >
              Try again ({evalRes.attemptsRemaining} left)
            </Button>
          )}
        </div>
      </div>

      {evalRes && (
        <div className="space-y-2 rounded-lg border bg-surface p-4">
          <p className="text-sm font-semibold tabular-nums">
            Match: {evalRes.similarityPct}% — {evalRes.passed ? "Passed" : "Needs another pass"}
          </p>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {evalRes.wordDiffs.map((d, di) => (
              <span
                key={di}
                className={`rounded border px-2 py-0.5 ${
                  d.status === "matched"
                    ? "border-border bg-background"
                    : "border-primary/50 bg-primary-soft"
                }`}
              >
                {d.expected ?? d.spoken} ({d.status})
              </span>
            ))}
          </div>
          {speakingTips.length > 0 && (
            <ul className="space-y-1 border-t pt-2 text-xs text-muted-foreground">
              {speakingTips.map((tip, ti) => (
                <li key={ti}>• {tip}</li>
              ))}
            </ul>
          )}
          {tutorNote && <p className="text-xs text-muted-foreground">{tutorNote}</p>}
        </div>
      )}

      <div className="flex justify-between border-t pt-4">
        {idx < payload.sentences.length - 1 ? (
          <Button
            variant="unstyled"
            size="content"
            onClick={() => {
              setIdx((i) => i + 1);
              setAttempt(1);
              setSpoken("");
              setEvalRes(null);
              setSpeakingTips([]);
              setTutorNote(null);
            }}
            className="btn btn-secondary min-h-10 px-4 text-sm"
          >
            Next sentence
          </Button>
        ) : (
          <span />
        )}
        <Button
          variant="unstyled"
          size="content"
          onClick={() => onComplete(evalRes?.similarityPct ?? 85)}
          className="btn btn-primary min-h-10 px-5 text-sm"
        >
          <CheckCircle2 className="size-4" aria-hidden="true" />
          Complete shadowing
        </Button>
      </div>
    </section>
  );
}

/* ---------------- 5. Final Listening Unit ---------------- */

export function ListeningFinalUnitView({
  unit,
  onComplete,
}: {
  unit: StageUnit;
  onComplete: UnitDoneFn;
}) {
  const [answer, setAnswer] = useState<string | null>(null);
  if (unit.payload.kind !== "listening_final") return null;
  const payload = unit.payload;
  const fullText = payload.segments.map((s) => s.text).join(" ");

  return (
    <section className="surface-card space-y-4 p-5">
      <p className="eyebrow">Final Listen · {payload.source}</p>
      <h3 className="text-lg font-semibold">{payload.storyTitle}</h3>
      <p className="text-sm text-muted-foreground">{payload.summaryPrompt}</p>
      <Button
        variant="unstyled"
        size="content"
        onClick={() => speak(fullText, 0.95)}
        className="btn btn-primary min-h-10 px-4 text-sm"
      >
        <Volume2 className="size-4" aria-hidden="true" />
        Play full story once more
      </Button>

      <div className="space-y-2 border-t pt-4">
        <p className="font-medium">{payload.checkQuestion.prompt}</p>
        <div className="grid gap-2">
          {payload.checkQuestion.options.map((opt) => (
            <Button
              key={opt}
              variant="unstyled"
              size="content"
              onClick={() => setAnswer(opt)}
              className={`min-h-10 justify-start rounded-md border px-3 py-2 text-left text-sm ${
                answer === opt ? "border-primary bg-primary-soft font-semibold" : ""
              }`}
            >
              {opt}
            </Button>
          ))}
        </div>
        {answer && (
          <p className="text-xs text-muted-foreground">{payload.checkQuestion.explanation}</p>
        )}
      </div>

      <div className="flex justify-end">
        <Button
          variant="unstyled"
          size="content"
          disabled={!answer}
          onClick={() => onComplete(answer === payload.checkQuestion.correctAnswer ? 100 : 75)}
          className="btn btn-primary min-h-10 px-5 text-sm"
        >
          Complete final listen
        </Button>
      </div>
    </section>
  );
}
