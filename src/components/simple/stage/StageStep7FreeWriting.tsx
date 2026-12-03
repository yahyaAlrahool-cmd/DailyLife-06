import { useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import type { StoryPart } from "@/lib/simple/schemas";
import { requestWritingCorrection } from "@/services/tutor";
import type { TutorWritingCorrectionResponse } from "@/services/tutor.schemas";
import { useRegisterSessionFooter } from "@/components/simple/SessionWorkspaceContext";

interface StageStep7FreeWritingProps {
  story: StoryPart;
  targetWords: readonly string[];
  initialDrafts: readonly string[];
  onSaveDrafts: (drafts: string[]) => void;
  onBackStep?: () => void;
  onCompleteStep: () => void;
}

export function StageStep7FreeWriting({
  story,
  targetWords,
  initialDrafts,
  onSaveDrafts,
  onBackStep,
  onCompleteStep,
}: StageStep7FreeWritingProps) {
  const questions = useMemo(
    () =>
      story.writingQuestions.length > 0
        ? story.writingQuestions
        : [
            `Who is in "${story.title}", and what happens first?`,
            "Where does the scene happen?",
            "What do you remember most from this part?",
          ],
    [story.writingQuestions, story.title],
  );

  const [answers, setAnswers] = useState<string[]>(() =>
    questions.map((_, i) => initialDrafts[i] ?? ""),
  );
  const [rewriteText, setRewriteText] = useState("");
  const [checking, setChecking] = useState(false);
  const [tutorNotice, setTutorNotice] = useState<string | null>(null);
  const [correction, setCorrection] = useState<TutorWritingCorrectionResponse | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const combinedText = answers.join(" ").toLowerCase();
  const tryWords = useMemo(
    () =>
      (targetWords.length > 0 ? targetWords : story.sentences.flatMap((s) => s.newWords)).slice(
        0,
        8,
      ),
    [targetWords, story.sentences],
  );

  const updateAnswer = (idx: number, val: string) => {
    const next = [...answers];
    next[idx] = val;
    setAnswers(next);
    onSaveDrafts(next);
  };

  const handleCheckAnswers = async () => {
    const draft = answers
      .map((a, i) => `Q${i + 1}: ${a.trim()}`)
      .filter((l) => l.length > 4)
      .join("\n");

    if (!draft.trim()) {
      setTutorNotice("Write a short answer to at least one question before checking.");
      return;
    }

    setChecking(true);
    setTutorNotice(null);
    try {
      const res = await requestWritingCorrection({
        draft,
        targetBlocks: tryWords,
        minWords: 8,
        stageCode: story.id,
        currentUnitText: story.sentences.map((s) => s.text).join(" "),
      });
      if (!mountedRef.current) return;
      if (res.status === "resting") {
        setTutorNotice(res.fallbackMessage ?? "Tutor resting, continue with prepared exercises");
      }
      setCorrection(res.data);
    } catch {
      if (mountedRef.current) {
        setTutorNotice("Tutor resting, continue with prepared exercises");
      }
    } finally {
      if (mountedRef.current) {
        setChecking(false);
      }
    }
  };

  useRegisterSessionFooter(
    {
      backLabel: "Back",
      onBack: onBackStep ?? null,
      backDisabled: !onBackStep,
      primaryLabel: "Next: Free speaking",
      onPrimary: onCompleteStep,
      centerStat: `${answers.filter((a) => a.trim().length > 0).length} of ${questions.length} answered`,
    },
    [answers, questions.length, onBackStep, onCompleteStep],
  );

  const tryToUsePanel = (
    <div className="dh-simple-card space-y-3 p-4">
      <p className="text-sm font-bold text-[#f4f1f0]">Try to use</p>
      <div className="flex flex-wrap gap-2">
        {tryWords.map((w) => {
          const used = new RegExp(`\\b${w.toLowerCase()}\\b`, "i").test(combinedText);
          return (
            <span
              key={w}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                used
                  ? "border-[#2fd37a] bg-[#2fd37a]/15 text-[#2fd37a]"
                  : "border-[#2b2728] bg-[#0f0d0e] text-[#f4f1f0]"
              }`}
            >
              {used && <Check className="size-3" aria-hidden="true" />}
              <span>{w}</span>
            </span>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="dh-fade-up dh-two-col">
      <div className="space-y-4">
        {questions.map((q, idx) => (
          <div key={idx} className="dh-simple-card space-y-2.5 p-4">
            <label htmlFor={`writing-q-${idx}`} className="block text-sm font-bold text-[#f4f1f0]">
              {idx + 1}. {q}
            </label>
            <textarea
              id={`writing-q-${idx}`}
              rows={2}
              value={answers[idx] ?? ""}
              onChange={(e) => updateAnswer(idx, e.target.value)}
              placeholder="Write 1–2 simple sentences..."
              className="w-full rounded-[12px] border border-[#2b2728] bg-[#0f0d0e] p-3 text-sm text-[#f4f1f0] placeholder:text-[#5d5658] focus:border-[#2fd37a] focus:outline-none"
            />
          </div>
        ))}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheckAnswers()}
            className="dh-simple-btn dh-simple-btn-primary"
          >
            {checking ? "Checking..." : "Check my answers"}
          </button>
        </div>

        {tutorNotice && (
          <div className="dh-simple-card border-[#ffb454]/60 p-3 text-xs text-[#ffb454]">
            {tutorNotice}
          </div>
        )}

        {correction && (
          <div className="dh-simple-card dh-fade-up space-y-3 border-[#2fd37a]/50 p-4">
            <p className="text-sm font-bold text-[#2fd37a]">{correction.praise}</p>
            <div className="rounded-[12px] border border-[#2b2728] bg-[#0f0d0e] p-3">
              <p className="text-xs font-semibold text-[#a8a2a3]">Suggested clean version</p>
              <p className="mt-1 whitespace-pre-line text-sm text-[#f4f1f0]">
                {correction.correctedText}
              </p>
            </div>
            {correction.errors.length > 0 && (
              <ul className="space-y-1 text-xs text-[#a8a2a3]">
                {correction.errors.map((err, i) => (
                  <li key={i}>
                    <span className="text-[#ff5d5d]">{err.original}</span> {"->"}{" "}
                    <span className="text-[#2fd37a]">{err.fixed}</span> ({err.reason})
                  </li>
                ))}
              </ul>
            )}
            <div className="space-y-1.5 pt-1">
              <label
                htmlFor="writing-rewrite"
                className="block text-xs font-semibold text-[#a8a2a3]"
              >
                {correction.rewriteTask}
              </label>
              <textarea
                id="writing-rewrite"
                rows={2}
                value={rewriteText}
                onChange={(e) => setRewriteText(e.target.value)}
                placeholder="Write your improved sentence here..."
                className="w-full rounded-[12px] border border-[#2b2728] bg-[#0f0d0e] p-3 text-sm text-[#f4f1f0] focus:border-[#2fd37a] focus:outline-none"
              />
            </div>
          </div>
        )}

        <details className="dh-simple-card p-4 lg:hidden">
          <summary className="cursor-pointer text-xs font-bold text-[#f4f1f0]">
            Try to use ({tryWords.length} words)
          </summary>
          <div className="pt-3">{tryToUsePanel}</div>
        </details>
      </div>

      {/* Right Sticky Word Reminder Sidebar */}
      <aside className="dh-two-col-aside hidden lg:block">{tryToUsePanel}</aside>
    </div>
  );
}
