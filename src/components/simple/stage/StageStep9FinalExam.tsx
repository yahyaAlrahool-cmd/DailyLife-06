import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Volume2 } from "lucide-react";
import type { GrammarRule, SkillAccuracy, StoryPart, Word350Entry } from "@/lib/simple/schemas";
import { buildStageFinalExam, gradeFinalExam, type ExamSkillKey } from "@/lib/simple/exam-builder";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { UI_STRINGS, pickUi, type UiLang } from "@/content/simple/ui-strings";
import { useRegisterSessionFooter } from "@/components/simple/SessionWorkspaceContext";

interface StageStep9FinalExamProps {
  story: StoryPart;
  pickedWords: readonly string[];
  words350: readonly Word350Entry[];
  grammarRule: GrammarRule;
  uiLang?: UiLang;
  hasNextPart?: boolean;
  initialQuestionIndex?: number;
  initialAnswers?: Record<string, number>;
  onProgressReport?: (idx: number, total: number, answers: Record<string, number>) => void;
  onBackStep?: () => void;
  onFinishExam: (
    result: { overallPct: number; bySkill: SkillAccuracy },
    afterAction?: "report" | "next",
  ) => void;
}

const SKILL_TABS: Array<{ key: ExamSkillKey; label: string }> = [
  { key: "listening", label: "Listening" },
  { key: "words", label: "Words" },
  { key: "reading", label: "Reading" },
  { key: "grammar", label: "Grammar" },
  { key: "writing", label: "Writing" },
  { key: "speaking", label: "Speaking" },
];

export function StageStep9FinalExam({
  story,
  pickedWords,
  words350,
  grammarRule,
  uiLang = "en",
  hasNextPart = false,
  initialQuestionIndex = 0,
  initialAnswers = {},
  onProgressReport,
  onBackStep,
  onFinishExam,
}: StageStep9FinalExamProps) {
  const questions = useMemo(
    () =>
      buildStageFinalExam({
        story,
        pickedWords,
        words350,
        grammarRule,
      }),
    [story, pickedWords, words350, grammarRule],
  );

  const [currentIdx, setCurrentIdx] = useState(() =>
    Math.max(0, Math.min(Math.max(0, questions.length - 1), initialQuestionIndex)),
  );
  const [answers, setAnswers] = useState<Record<string, number>>(initialAnswers);
  const [submittedResult, setSubmittedResult] = useState<{
    overallPct: number;
    bySkill: SkillAccuracy;
  } | null>(null);

  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      audioManager.stop();
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
    };
  }, []);

  useEffect(() => {
    onProgressReport?.(currentIdx + 1, questions.length, answers);
  }, [currentIdx, questions.length, answers]);

  const currentQ = questions[currentIdx] ?? questions[0]!;

  const selectOption = (optIdx: number) => {
    const nextAnswers = { ...answers, [currentQ.id]: optIdx };
    setAnswers(nextAnswers);

    if (currentIdx < questions.length - 1) {
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
      }, 160);
    }
  };

  const submitExam = () => {
    audioManager.stop();
    const graded = gradeFinalExam(questions, answers);
    setSubmittedResult(graded);
  };

  const answeredCount = Object.keys(answers).length;

  useRegisterSessionFooter(
    submittedResult
      ? {
          backLabel: pickUi(UI_STRINGS.session.back, uiLang),
          onBack: () => setSubmittedResult(null),
          primaryLabel: hasNextPart
            ? pickUi(UI_STRINGS.session.startNextPart, uiLang)
            : pickUi(UI_STRINGS.session.viewReport, uiLang),
          onPrimary: () => onFinishExam(submittedResult, hasNextPart ? "next" : "report"),
          centerStat: `Score ${submittedResult.overallPct}%`,
        }
      : {
          backLabel: "Back",
          backDisabled: currentIdx === 0 && !onBackStep,
          onBack: () => {
            audioManager.stop();
            if (currentIdx > 0) {
              setCurrentIdx((i) => Math.max(0, i - 1));
            } else {
              onBackStep?.();
            }
          },
          primaryLabel: currentIdx < questions.length - 1 ? "Next" : "Finish exam",
          onPrimary: () => {
            audioManager.stop();
            if (currentIdx < questions.length - 1) {
              setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
            } else {
              submitExam();
            }
          },
          pageIndex: currentIdx,
          totalPages: questions.length,
          onJumpPage: (idx) => setCurrentIdx(idx),
          centerStat: `${currentIdx + 1} of ${questions.length} · ${answeredCount} answered`,
        },
    [submittedResult, hasNextPart, uiLang, currentIdx, questions.length, answeredCount, onBackStep],
  );

  /* ---------------- EXAM RESULT SCREEN ---------------- */
  if (submittedResult) {
    const rows: Array<{ label: string; pct: number }> = [
      { label: "Listening", pct: submittedResult.bySkill.listening },
      { label: "Words", pct: submittedResult.bySkill.words },
      { label: "Reading", pct: submittedResult.bySkill.reading },
      { label: "Grammar", pct: submittedResult.bySkill.grammar },
      { label: "Writing", pct: submittedResult.bySkill.writing },
      { label: "Speaking", pct: submittedResult.bySkill.speaking },
    ];

    const weakSkills = rows.filter((r) => r.pct < 75).map((r) => r.label);

    return (
      <div className="dh-fade-up space-y-6 py-2">
        <div>
          <p className="text-xs font-semibold text-[#2fd37a]">{story.title} complete</p>
          <h2 className="mt-1 text-3xl font-extrabold text-[#f4f1f0] sm:text-4xl">
            Exam result: {submittedResult.overallPct}%
          </h2>
        </div>

        <div className="dh-two-col">
          <div className="dh-simple-card space-y-3.5 p-5">
            {rows.map((r) => {
              const high = r.pct >= 75;
              return (
                <div key={r.label} className="grid grid-cols-[90px_1fr_44px] items-center gap-3">
                  <span className="text-xs font-semibold text-[#a8a2a3]">{r.label}</span>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#231f21]">
                    <div
                      className="dh-progress-fill h-full w-full rounded-full"
                      style={{
                        transform: `scaleX(${Math.max(0.05, r.pct / 100)})`,
                        backgroundColor: high ? "var(--dh-green)" : "var(--dh-warm)",
                      }}
                    />
                  </div>
                  <span className="dh-simple-tabular text-right text-xs font-bold text-[#f4f1f0]">
                    {r.pct}%
                  </span>
                </div>
              );
            })}
          </div>

          <aside className="dh-two-col-aside dh-simple-card space-y-3 p-5">
            <p className="text-sm font-bold text-[#ffb454]">Focus next</p>
            <p className="text-xs leading-relaxed text-[#a8a2a3]">
              {weakSkills.length > 0
                ? `Practice ${weakSkills.join(" and ")} plus Rule ${grammarRule.id} (${grammarRule.titleEn}). Review your saved words in My Words.`
                : `Strong score across all 6 skills! Keep reviewing saved words in My Words and continue to the next part.`}
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              <Link
                to="/words"
                dir={uiLang === "ar" ? "rtl" : "ltr"}
                className="dh-simple-btn dh-simple-btn-surface h-10 px-4 text-xs"
              >
                {pickUi(UI_STRINGS.report.reviewWords, uiLang)}
              </Link>
              <button
                type="button"
                dir={uiLang === "ar" ? "rtl" : "ltr"}
                onClick={() => onFinishExam(submittedResult, "report")}
                className="dh-simple-btn dh-simple-btn-surface h-10 px-4 text-xs"
              >
                {pickUi(UI_STRINGS.session.viewReport, uiLang)}
              </button>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  /* ---------------- ACTIVE EXAM QUESTION ---------------- */
  const chosenForCurrent = answers[currentQ.id];

  return (
    <div className="dh-fade-up space-y-6 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {SKILL_TABS.map((tab) => {
            const isCurrentSkill = currentQ.skill === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                data-active={isCurrentSkill}
                onClick={() => {
                  const firstForSkill = questions.findIndex((q) => q.skill === tab.key);
                  if (firstForSkill >= 0) setCurrentIdx(firstForSkill);
                }}
                className="dh-simple-pill min-h-[38px] px-4 text-xs"
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={submitExam}
          className="dh-simple-btn dh-simple-btn-surface h-10 px-4 text-xs text-[#2fd37a]"
        >
          Finish exam ({answeredCount}/{questions.length})
        </button>
      </div>

      <div className="flex items-start gap-3">
        {currentQ.audioText && (
          <button
            type="button"
            onClick={() => audioManager.speakText(currentQ.audioText!)}
            aria-label="Play audio prompt"
            className="mt-1 flex size-11 shrink-0 items-center justify-center rounded-full border border-[#2b2728] bg-[#1b1819] text-[#2fd37a] hover:bg-[#231f21]"
          >
            <Volume2 className="size-5" aria-hidden="true" />
          </button>
        )}
        <h2 className="text-2xl font-extrabold leading-snug text-[#f4f1f0] sm:text-3xl">
          {currentQ.prompt}
        </h2>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {currentQ.options.map((opt, idx) => {
          const selected = chosenForCurrent === idx;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => selectOption(idx)}
              className={`flex min-h-[58px] items-center gap-3.5 rounded-[14px] border px-4 py-3 text-left transition-colors ${
                selected
                  ? "border-[#2fd37a] bg-[#2fd37a]/10 text-[#f4f1f0]"
                  : "border-[#2b2728] bg-[#1b1819] text-[#f4f1f0] hover:bg-[#231f21]"
              }`}
            >
              <span
                className={`dh-simple-tabular flex size-7 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                  selected ? "bg-[#2fd37a] text-[#072213]" : "bg-[#231f21] text-[#a8a2a3]"
                }`}
              >
                {idx + 1}
              </span>
              <span className="text-sm font-bold sm:text-base">{opt}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
