import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { RotateCcw } from "lucide-react";
import type { GrammarRule } from "@/lib/simple/schemas";
import { loadGrammarRules } from "@/lib/simple/data";
import { useSimpleStore } from "@/lib/simple/store/useSimpleStore";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import type { GrammarExerciseType } from "@/lib/simple/grammar-exercises";
import { StageStep6Grammar } from "@/components/simple/stage/StageStep6Grammar";
import { SimpleConfirmDialog } from "@/components/simple/SimpleConfirmDialog";
import { UI_STRINGS, pickUi } from "@/content/simple/ui-strings";

const EXERCISE_TYPE_CARDS: Array<{
  key: GrammarExerciseType;
  title: string;
  subtitle: string;
}> = [
  { key: "fill_gap", title: "Fill the gap", subtitle: "choose the word" },
  { key: "word_order", title: "Word order", subtitle: "arrange the words" },
  { key: "scramble", title: "Scramble", subtitle: "letters or words" },
  { key: "fix_error", title: "Fix the error", subtitle: "find the mistake" },
];

export function GrammarLabPage() {
  const { settings, grammar, updateGrammar } = useSimpleStore();
  const lang = settings.uiLang;
  const [rules, setRules] = useState<GrammarRule[]>([]);
  const [selectedRuleIds, setSelectedRuleIds] = useState<number[]>([9, 10]);
  const [selectedTypes, setSelectedTypes] = useState<GrammarExerciseType[]>([
    "fill_gap",
    "word_order",
    "fix_error",
  ]);
  const [lengthMinutes, setLengthMinutes] = useState<10 | 20 | 30>(20);
  const [practicing, setPracticing] = useState(false);
  const [resetSeed, setResetSeed] = useState(0);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void loadGrammarRules().then((list) => {
      if (active) setRules(list);
    });
    return () => {
      active = false;
      audioManager.stop();
    };
  }, []);

  const toggleRule = (id: number) => {
    setSelectedRuleIds((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id],
    );
  };

  const toggleType = (key: GrammarExerciseType) => {
    setSelectedTypes((prev) =>
      prev.includes(key)
        ? prev.length > 1
          ? prev.filter((x) => x !== key)
          : prev
        : [...prev, key],
    );
  };

  const sortedSelected = selectedRuleIds.slice().sort((a, b) => a - b);

  if (practicing && rules.length > 0) {
    const pickedRules = rules.filter((r) => selectedRuleIds.includes(r.id));
    const itemTarget = lengthMinutes === 10 ? 6 : lengthMinutes === 20 ? 10 : 14;

    return (
      <div className="dh-fade-up space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#2fd37a]">
              {pickUi(UI_STRINGS.grammar.labTitle, lang)} · {lengthMinutes} min intensive
            </p>
            <h1 className="text-3xl font-extrabold text-[#f4f1f0]">
              Rules {sortedSelected.join(", ")}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              dir={lang === "ar" ? "rtl" : "ltr"}
              onClick={() => setConfirmRestartOpen(true)}
              className="dh-simple-btn dh-simple-btn-surface h-10 px-3.5 text-xs"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>{pickUi(UI_STRINGS.session.restart, lang)}</span>
            </button>
            <button
              type="button"
              dir={lang === "ar" ? "rtl" : "ltr"}
              onClick={() => {
                audioManager.stop();
                setPracticing(false);
              }}
              className="dh-simple-btn dh-simple-btn-surface h-10 px-3.5 text-xs"
            >
              {pickUi(UI_STRINGS.grammar.backToLab, lang)}
            </button>
          </div>
        </div>

        <StageStep6Grammar
          key={`grammar-lab-${resetSeed}`}
          grammarStageId={selectedRuleIds[0] === 1 ? 1 : 9}
          grammarRules={pickedRules}
          grammarState={grammar}
          overrideKind="mix"
          allowedTypes={selectedTypes}
          exerciseCount={itemTarget}
          onSaveGrammarProgress={updateGrammar}
          onRecordCounts={() => {}}
          onCompleteStep={() => {
            audioManager.stop();
            setPracticing(false);
          }}
        />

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
              onClick: () => {
                audioManager.stop();
                setConfirmRestartOpen(false);
                setResetSeed((n) => n + 1);
              },
              variant: "danger",
            },
          ]}
        />
      </div>
    );
  }

  return (
    <div className="dh-fade-up space-y-7">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div dir={lang === "ar" ? "rtl" : "ltr"}>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#f4f1f0] sm:text-4xl">
            {pickUi(UI_STRINGS.grammar.labTitle, lang)}
          </h1>
          <p className="mt-1 text-sm text-[#a8a2a3]">
            {pickUi(UI_STRINGS.grammar.labSubtitle, lang)}
          </p>
        </div>

        <Link
          to="/grammar/path"
          dir={lang === "ar" ? "rtl" : "ltr"}
          className="dh-simple-btn dh-simple-btn-surface"
        >
          {pickUi(UI_STRINGS.grammar.pathTitle, lang)}
        </Link>
      </header>

      {/* Pick Rules (1..17) */}
      <section className="space-y-3">
        <p dir={lang === "ar" ? "rtl" : "ltr"} className="text-sm font-semibold text-[#a8a2a3]">
          {pickUi(UI_STRINGS.grammar.pickRulesPrompt, lang)}
        </p>
        <div className="flex flex-wrap gap-2.5">
          {Array.from({ length: 17 }, (_, i) => i + 1).map((ruleId) => {
            const isSelected = selectedRuleIds.includes(ruleId);
            const acc = grammar.ruleAccuracy[String(ruleId)];
            const practiced = acc !== undefined;
            const ruleObj = rules.find((r) => r.id === ruleId);

            return (
              <button
                key={ruleId}
                type="button"
                aria-pressed={isSelected}
                title={ruleObj?.titleEn ?? `Rule ${ruleId}`}
                onClick={() => toggleRule(ruleId)}
                className={`dh-simple-tabular flex size-12 items-center justify-center rounded-[14px] border text-sm font-extrabold transition-colors ${
                  isSelected
                    ? "border-[#2fd37a] bg-[#2fd37a] text-[#072213]"
                    : practiced
                      ? "border-[#2fd37a]/60 bg-[#1b1819] text-[#f4f1f0] hover:bg-[#231f21]"
                      : "border-[#2b2728] bg-[#1b1819] text-[#a8a2a3] hover:bg-[#231f21]"
                }`}
              >
                {ruleId}
              </button>
            );
          })}
        </div>

        {sortedSelected.length > 0 && rules.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {sortedSelected.map((id) => {
              const title = rules.find((r) => r.id === id)?.titleEn ?? `Rule ${id}`;
              return (
                <Link
                  key={id}
                  to="/grammar/rule/$id"
                  params={{ id: String(id) }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#2b2728] bg-[#1b1819] px-3 py-1 text-xs font-semibold text-[#2fd37a] hover:border-[#2fd37a]"
                >
                  <span>
                    {id}. {title}
                  </span>
                  <span className="text-[11px] text-[#a8a2a3]">
                    · {pickUi(UI_STRINGS.grammar.ruleViewTitle, lang)}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Exercise Types */}
      <section className="space-y-3">
        <p dir={lang === "ar" ? "rtl" : "ltr"} className="text-sm font-semibold text-[#a8a2a3]">
          {pickUi(UI_STRINGS.grammar.exerciseType, lang)}
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {EXERCISE_TYPE_CARDS.map((card) => {
            const active = selectedTypes.includes(card.key);
            return (
              <button
                key={card.key}
                type="button"
                aria-pressed={active}
                onClick={() => toggleType(card.key)}
                className={`dh-simple-card flex flex-col items-start gap-1 p-4 text-left transition-colors ${
                  active ? "border-[#2fd37a] bg-[#2fd37a]/10" : "hover:bg-[#231f21]"
                }`}
              >
                <span className="text-base font-extrabold text-[#f4f1f0]">{card.title}</span>
                <span className="text-xs text-[#a8a2a3]">{card.subtitle}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Length Pills */}
      <section className="flex flex-wrap items-center gap-3">
        <span dir={lang === "ar" ? "rtl" : "ltr"} className="text-sm font-semibold text-[#a8a2a3]">
          {pickUi(UI_STRINGS.grammar.lengthLabel, lang)}
        </span>
        {([10, 20, 30] as const).map((mins) => (
          <button
            key={mins}
            type="button"
            data-active={lengthMinutes === mins}
            onClick={() => setLengthMinutes(mins)}
            className="dh-simple-pill min-h-[40px] px-4 text-xs"
          >
            {mins} min
          </button>
        ))}
      </section>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="button"
          dir={lang === "ar" ? "rtl" : "ltr"}
          onClick={() => {
            setResetSeed((n) => n + 1);
            setPracticing(true);
          }}
          className="dh-simple-btn dh-simple-btn-primary px-7"
        >
          {pickUi(UI_STRINGS.grammar.startLab, lang)}
        </button>
        <Link
          to="/grammar/path"
          dir={lang === "ar" ? "rtl" : "ltr"}
          className="dh-simple-btn dh-simple-btn-surface"
        >
          {pickUi(UI_STRINGS.grammar.pathTitle, lang)}
        </Link>
        <Link
          to="/grammar/rule/$id"
          params={{ id: String(sortedSelected[0] ?? 1) }}
          dir={lang === "ar" ? "rtl" : "ltr"}
          className="dh-simple-btn dh-simple-btn-surface"
        >
          {pickUi(UI_STRINGS.grammar.rulesTitle, lang)}
        </Link>
      </div>
    </div>
  );
}
