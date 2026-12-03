import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import type { GrammarProgressState, GrammarRule } from "@/lib/simple/schemas";
import {
  buildGrammarExercises,
  type GrammarExerciseItem,
  type GrammarExerciseType,
} from "@/lib/simple/grammar-exercises";
import { findGrammarRule, getGrammarStageNode, sampleMixRuleIds } from "@/lib/simple/grammar-path";
import { createPathFsrsCard, reviewPathFsrsCard } from "@/lib/path/fsrs";
import {
  useHasSessionFooter,
  useRegisterSessionFooter,
} from "@/components/simple/SessionWorkspaceContext";

interface StageStep6GrammarProps {
  grammarStageId: number;
  grammarRules: readonly GrammarRule[];
  grammarState: GrammarProgressState;
  overrideKind?: "intro" | "review" | "mix";
  allowedTypes?: readonly GrammarExerciseType[];
  exerciseCount?: number;
  initialShowingIntro?: boolean;
  initialItemIndex?: number;
  onSaveGrammarProgress: (next: Partial<GrammarProgressState>) => Promise<unknown>;
  onRecordCounts: (correct: number, total: number) => void;
  onProgressReport?: (showingIntro: boolean, itemIdx: number, totalItems: number) => void;
  onBackStep?: () => void;
  onCompleteStep: () => void;
}

export function StageStep6Grammar({
  grammarStageId,
  grammarRules,
  grammarState,
  overrideKind,
  allowedTypes,
  exerciseCount,
  initialShowingIntro,
  initialItemIndex = 0,
  onSaveGrammarProgress,
  onRecordCounts,
  onProgressReport,
  onBackStep,
  onCompleteStep,
}: StageStep6GrammarProps) {
  const node = getGrammarStageNode(grammarStageId);
  const kind = overrideKind ?? node.kind;
  const primaryRule = findGrammarRule(grammarRules, node.primaryRuleId);
  const hasSessionFooter = useHasSessionFooter();

  const selectedMixRules = useMemo(() => {
    if (kind !== "mix") return [primaryRule];
    const sampledIds = sampleMixRuleIds({
      allowedRuleIds: node.includedRuleIds,
      count: 3,
      grammarState,
      seed: grammarStageId * 17 + 5,
    });
    return sampledIds.map((id) => findGrammarRule(grammarRules, id));
  }, [kind, primaryRule, node.includedRuleIds, grammarState, grammarStageId]);

  const exercises = useMemo(
    () =>
      buildGrammarExercises({
        rules: selectedMixRules,
        ...(allowedTypes ? { allowedTypes } : {}),
        count: exerciseCount ?? (kind === "mix" ? 8 : 5),
      }),
    [selectedMixRules, allowedTypes, exerciseCount, kind],
  );

  const [showingIntroCard, setShowingIntroCard] = useState(
    initialShowingIntro !== undefined ? initialShowingIntro : kind === "intro",
  );
  const [itemIdx, setItemIdx] = useState(() =>
    Math.max(0, Math.min(Math.max(0, exercises.length - 1), initialItemIndex)),
  );
  const [correctCount, setCorrectCount] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [wordOrderPicked, setWordOrderPicked] = useState<string[]>([]);
  const [scrambleInput, setScrambleInput] = useState("");
  const [checked, setChecked] = useState(false);
  const [isRight, setIsRight] = useState(false);

  const currentItem: GrammarExerciseItem | undefined = exercises[itemIdx];

  useEffect(() => {
    onProgressReport?.(showingIntroCard, itemIdx + 1, exercises.length);
  }, [showingIntroCard, itemIdx, exercises.length]);

  const handleCheckAnswer = async (isCorrectAnswer: boolean) => {
    if (!currentItem || checked) return;
    setChecked(true);
    setIsRight(isCorrectAnswer);

    const nextCorrect = isCorrectAnswer ? correctCount + 1 : correctCount;
    if (isCorrectAnswer) {
      setCorrectCount(nextCorrect);
    }
    const answeredSoFar = itemIdx + 1;
    onRecordCounts(nextCorrect, answeredSoFar);

    const key = String(currentItem.ruleId);
    const prevAttempts = grammarState.ruleAttempts[key] ?? 0;
    const prevAcc = grammarState.ruleAccuracy[key] ?? 100;
    const itemScore = isCorrectAnswer ? 100 : 0;
    const nextAcc = Math.round((prevAcc * prevAttempts + itemScore) / (prevAttempts + 1));

    const existingCard =
      grammarState.ruleFsrsCards[key] ??
      createPathFsrsCard({
        id: `grammar-rule-${key}`,
        itemType: "block",
        itemId: key,
        label: currentItem.ruleTitle,
      });
    const nextCard = reviewPathFsrsCard(existingCard, isCorrectAnswer ? "Good" : "Again");

    await onSaveGrammarProgress({
      ruleAccuracy: { ...grammarState.ruleAccuracy, [key]: nextAcc },
      ruleAttempts: { ...grammarState.ruleAttempts, [key]: prevAttempts + 1 },
      ruleFsrsCards: { ...grammarState.ruleFsrsCards, [key]: nextCard },
    });
  };

  const goNextItem = async () => {
    setChecked(false);
    setIsRight(false);
    setSelectedChoice(null);
    setWordOrderPicked([]);
    setScrambleInput("");

    if (itemIdx < exercises.length - 1) {
      setItemIdx((i) => i + 1);
    } else {
      const completedIds = grammarState.completedGrammarStageIds.includes(node.stageId)
        ? grammarState.completedGrammarStageIds
        : [...grammarState.completedGrammarStageIds, node.stageId];
      await onSaveGrammarProgress({
        completedGrammarStageIds: completedIds,
      });
      onCompleteStep();
    }
  };

  useRegisterSessionFooter(
    showingIntroCard
      ? {
          backLabel: "Back",
          onBack: onBackStep ?? null,
          backDisabled: !onBackStep,
          primaryLabel: `Start ${exercises.length} practice items`,
          onPrimary: () => setShowingIntroCard(false),
          centerStat: `Rule ${primaryRule.id}`,
        }
      : {
          backLabel: "Back",
          onBack: () => {
            if (itemIdx > 0) {
              setChecked(false);
              setIsRight(false);
              setSelectedChoice(null);
              setWordOrderPicked([]);
              setScrambleInput("");
              setItemIdx((i) => i - 1);
            } else if (kind === "intro") {
              setShowingIntroCard(true);
            } else {
              onBackStep?.();
            }
          },
          backDisabled: itemIdx === 0 && kind !== "intro" && !onBackStep,
          primaryLabel: itemIdx < exercises.length - 1 ? "Next question" : "Next: Free writing",
          primaryDisabled: !checked,
          onPrimary: () => {
            if (checked) {
              void goNextItem();
            }
          },
          pageIndex: itemIdx,
          totalPages: exercises.length,
          typingInProgress:
            currentItem?.type === "scramble" && scrambleInput.length > 0 && !checked,
          centerStat: `${itemIdx + 1} of ${exercises.length}`,
        },
    [
      showingIntroCard,
      exercises.length,
      primaryRule.id,
      itemIdx,
      kind,
      checked,
      currentItem?.type,
      scrambleInput,
      onBackStep,
    ],
  );

  /* ---------------- INTRO RULE EXPLANATION CARD ---------------- */
  if (showingIntroCard) {
    return (
      <div className="dh-fade-up dh-two-col">
        <div className="space-y-4">
          <p className="text-xs font-semibold text-[#2fd37a]">
            Rule {primaryRule.id} of 17 · Grammar Stage {node.stageId}
          </p>
          <h2 className="text-3xl font-extrabold text-[#f4f1f0] sm:text-4xl">
            {primaryRule.titleEn}
          </h2>
          {primaryRule.titleAr && (
            <p dir="rtl" className="dh-ar text-xl font-bold text-[#a8a2a3]">
              {primaryRule.titleAr}
            </p>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {primaryRule.formula.split("·").map((chunk, i) => (
              <span
                key={i}
                className={`rounded-[12px] px-4 py-2 text-xs font-bold ${
                  i === 0
                    ? "bg-[#2fd37a] text-[#072213]"
                    : "border border-[#2b2728] bg-[#1b1819] text-[#f4f1f0]"
                }`}
              >
                {chunk.trim()}
              </span>
            ))}
          </div>

          <p className="text-sm leading-relaxed text-[#a8a2a3] sm:text-base">{primaryRule.usage}</p>

          {!hasSessionFooter && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setShowingIntroCard(false)}
                className="dh-simple-btn dh-simple-btn-primary"
              >
                Start {exercises.length} practice items
              </button>
            </div>
          )}
        </div>

        <aside className="dh-two-col-aside dh-simple-card space-y-3 p-5">
          <p className="text-xs font-semibold text-[#a8a2a3]">Examples</p>
          {primaryRule.examples.map((ex, i) => (
            <div
              key={i}
              className="rounded-[12px] border border-[#2b2728] bg-[#0f0d0e] px-4 py-3 text-sm font-bold text-[#f4f1f0]"
            >
              {ex.en}
            </div>
          ))}
        </aside>
      </div>
    );
  }

  if (!currentItem) return null;

  const activeRule = findGrammarRule(grammarRules, currentItem.ruleId);

  const ruleReminderCard = (
    <div className="dh-simple-card space-y-2 p-4">
      <p className="text-xs font-bold text-[#f4f1f0]">Rule reminder</p>
      <p className="text-xs font-semibold text-[#2fd37a]">{activeRule.formula}</p>
      <p className="text-xs leading-relaxed text-[#a8a2a3]">{activeRule.usage}</p>
      {kind === "intro" && (
        <button
          type="button"
          onClick={() => setShowingIntroCard(true)}
          className="pt-1 text-xs font-semibold text-[#a8a2a3] underline hover:text-[#f4f1f0]"
        >
          Review rule explanation
        </button>
      )}
    </div>
  );

  /* ---------------- PRACTICE EXERCISES ---------------- */
  return (
    <div className="dh-fade-up dh-two-col">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          {selectedMixRules.map((r) => (
            <span
              key={r.id}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${
                r.id === currentItem.ruleId
                  ? "bg-[#2fd37a] text-[#072213]"
                  : "border border-[#2b2728] bg-[#1b1819] text-[#f4f1f0]"
              }`}
            >
              Rule {r.id} · {r.titleEn}
            </span>
          ))}
        </div>

        <p className="text-sm font-semibold text-[#a8a2a3] sm:text-base">
          {currentItem.prompt} · {itemIdx + 1} of {exercises.length}
        </p>

        {/* Fill Gap or Fix Error */}
        {(currentItem.type === "fill_gap" || currentItem.type === "fix_error") && (
          <div className="space-y-2.5">
            {currentItem.options.map((opt) => {
              const isPicked = selectedChoice === opt;
              const isCorrect =
                opt.toLowerCase().trim() === currentItem.correctAnswer.toLowerCase().trim();
              const showRight = checked && isCorrect;
              const showWrong = checked && isPicked && !isCorrect;

              return (
                <button
                  key={opt}
                  type="button"
                  disabled={checked}
                  onClick={() => {
                    setSelectedChoice(opt);
                    void handleCheckAnswer(isCorrect);
                  }}
                  className={`flex min-h-[52px] w-full items-center justify-between rounded-[14px] border px-4 text-left text-base font-bold transition-colors ${
                    showRight
                      ? "dh-correct-anim border-[#2fd37a] bg-[#2fd37a]/15 text-[#2fd37a]"
                      : showWrong
                        ? "dh-wrong-shake border-[#ff5d5d] bg-[#ff5d5d]/15 text-[#ff5d5d]"
                        : "border-[#2b2728] bg-[#1b1819] text-[#f4f1f0] hover:bg-[#231f21]"
                  }`}
                >
                  <span>{opt}</span>
                  {showRight && <Check className="size-4" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}

        {/* Word Order Builder */}
        {currentItem.type === "word_order" && (
          <div className="space-y-4">
            <div className="dh-simple-card flex min-h-[60px] flex-wrap items-center gap-2 p-3">
              {wordOrderPicked.length === 0 ? (
                <span className="text-xs text-[#5d5658]">Tap words in the right order...</span>
              ) : (
                wordOrderPicked.map((w, i) => (
                  <button
                    key={`${w}-${i}`}
                    type="button"
                    disabled={checked}
                    onClick={() => setWordOrderPicked((prev) => prev.filter((_, idx) => idx !== i))}
                    className="rounded-full bg-[#2fd37a] px-3 py-1.5 text-xs font-bold text-[#072213]"
                  >
                    {w}
                  </button>
                ))
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {currentItem.options.map((w, i) => {
                const usedCount = wordOrderPicked.filter((x) => x === w).length;
                const totalCount = currentItem.options.filter((x) => x === w).length;
                const disabled = usedCount >= totalCount || checked;
                return (
                  <button
                    key={`${w}-${i}`}
                    type="button"
                    disabled={disabled}
                    onClick={() => setWordOrderPicked((prev) => [...prev, w])}
                    className="dh-simple-pill min-h-[38px] px-3.5 text-xs disabled:opacity-35"
                  >
                    {w}
                  </button>
                );
              })}
            </div>

            {!checked && wordOrderPicked.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  void handleCheckAnswer(
                    wordOrderPicked.join(" ").toLowerCase() ===
                      currentItem.correctAnswer.toLowerCase(),
                  )
                }
                className="dh-simple-btn dh-simple-btn-primary"
              >
                Check order
              </button>
            )}
          </div>
        )}

        {/* Scramble */}
        {currentItem.type === "scramble" && (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-[#2fd37a]">{currentItem.hint}</p>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                disabled={checked}
                value={scrambleInput}
                onChange={(e) => setScrambleInput(e.target.value)}
                placeholder="Type the unscrambled word..."
                className="min-h-[44px] flex-1 rounded-[12px] border border-[#2b2728] bg-[#1b1819] px-3.5 text-sm font-semibold text-[#f4f1f0] focus:border-[#2fd37a] focus:outline-none"
              />
              {!checked && (
                <button
                  type="button"
                  onClick={() =>
                    void handleCheckAnswer(
                      scrambleInput.trim().toLowerCase() ===
                        currentItem.correctAnswer.toLowerCase(),
                    )
                  }
                  className="dh-simple-btn dh-simple-btn-primary"
                >
                  Check word
                </button>
              )}
            </div>
          </div>
        )}

        {checked && (
          <div className="dh-simple-card dh-fade-up flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className={`text-sm font-bold ${isRight ? "text-[#2fd37a]" : "text-[#ff5d5d]"}`}>
                {isRight ? "Correct!" : `Answer: ${currentItem.correctAnswer}`}
              </p>
              <p className="mt-1 text-xs text-[#a8a2a3]">{currentItem.explanation}</p>
            </div>
            {!hasSessionFooter && (
              <button
                type="button"
                onClick={() => void goNextItem()}
                className="dh-simple-btn dh-simple-btn-primary"
              >
                {itemIdx < exercises.length - 1 ? "Next question" : "Continue"}
              </button>
            )}
          </div>
        )}

        {/* Mobile Collapsible Rule Reminder */}
        <details className="dh-simple-card p-4 lg:hidden">
          <summary className="cursor-pointer text-xs font-bold text-[#f4f1f0]">
            Rule reminder · {activeRule.titleEn}
          </summary>
          <div className="pt-3">{ruleReminderCard}</div>
        </details>
      </div>

      {/* Desktop Sticky Rule Reminder */}
      <aside className="dh-two-col-aside hidden lg:block">{ruleReminderCard}</aside>
    </div>
  );
}
