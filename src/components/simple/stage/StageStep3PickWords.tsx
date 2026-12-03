import { useEffect, useMemo } from "react";
import type { OxfordWord, StoryPart, Word350Entry } from "@/lib/simple/schemas";
import { findSuggestedWords, tokenizeSentenceWords } from "@/lib/simple/suggested-words";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { useRegisterSessionFooter } from "@/components/simple/SessionWorkspaceContext";

interface StageStep3PickWordsProps {
  story: StoryPart;
  words350: readonly Word350Entry[];
  oxford: readonly OxfordWord[];
  selectedWords: string[];
  onChangeSelectedWords: (nextWords: string[]) => void;
  onProgressReport?: (pickedCount: number, suggestedTotal: number) => void;
  onBackStep?: () => void;
  onPracticeWords: () => void;
}

export function StageStep3PickWords({
  story,
  words350,
  oxford,
  selectedWords,
  onChangeSelectedWords,
  onProgressReport,
  onBackStep,
  onPracticeWords,
}: StageStep3PickWordsProps) {
  const fullStoryText = useMemo(
    () => story.sentences.map((s) => s.text).join(" "),
    [story.sentences],
  );

  const selectedSet = useMemo(
    () => new Set(selectedWords.map((w) => w.toLowerCase())),
    [selectedWords],
  );

  const suggested = useMemo(
    () =>
      findSuggestedWords({
        text: fullStoryText,
        words350,
        oxford,
        alreadyKnownWords: selectedSet,
      }),
    [fullStoryText, words350, oxford, selectedSet],
  );

  const suggestedSet = useMemo(() => new Set(suggested.map((s) => s.normalized)), [suggested]);
  const tokens = useMemo(() => tokenizeSentenceWords(fullStoryText), [fullStoryText]);

  useEffect(() => {
    onProgressReport?.(selectedWords.length, Math.max(1, selectedWords.length + suggested.length));
  }, [selectedWords.length, suggested.length]);

  useEffect(() => {
    return () => {
      audioManager.stop();
    };
  }, []);

  const toggleWord = (word: string) => {
    const clean = word.toLowerCase();
    if (!clean) return;
    if (selectedSet.has(clean)) {
      onChangeSelectedWords(selectedWords.filter((w) => w.toLowerCase() !== clean));
    } else {
      audioManager.speakText(clean);
      onChangeSelectedWords([...selectedWords, clean]);
    }
  };

  const addAllSuggested = () => {
    const merged = new Set(selectedWords.map((w) => w.toLowerCase()));
    for (const s of suggested) merged.add(s.normalized);
    onChangeSelectedWords(Array.from(merged));
  };

  useRegisterSessionFooter(
    {
      backLabel: "Back",
      onBack: onBackStep ?? null,
      backDisabled: !onBackStep,
      primaryLabel:
        selectedWords.length > 0
          ? `Practice these words (${selectedWords.length})`
          : "Skip word picking",
      onPrimary: () => {
        audioManager.stop();
        onPracticeWords();
      },
      centerStat: `${selectedWords.length} selected`,
    },
    [selectedWords.length, onBackStep, onPracticeWords],
  );

  const selectionPanels = (
    <div className="space-y-4">
      <div className="dh-simple-card space-y-3 p-4">
        <h2 className="text-sm font-bold text-[#f4f1f0]">Selected {selectedWords.length} words</h2>
        {selectedWords.length === 0 ? (
          <p className="text-xs text-[#a8a2a3]">
            Tap any word in the story or pick from suggestions below.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {selectedWords.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => toggleWord(w)}
                aria-label={`Remove ${w}`}
                className="inline-flex min-h-[34px] items-center rounded-full bg-[#2fd37a] px-3.5 text-xs font-bold text-[#072213]"
              >
                {w}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="dh-simple-card space-y-3 p-4">
        <h2 className="text-sm font-bold text-[#f4f1f0]">Suggested for you</h2>
        {suggested.length === 0 ? (
          <p className="text-xs text-[#a8a2a3]">All matching story words added.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {suggested.slice(0, 12).map((s) => (
                <button
                  key={s.normalized}
                  type="button"
                  onClick={() => toggleWord(s.normalized)}
                  className="inline-flex min-h-[34px] items-center rounded-full border border-dashed border-[#ffb454] px-3.5 text-xs font-semibold text-[#f4f1f0] hover:bg-[#ffb454]/10"
                >
                  {s.token.toLowerCase()}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={addAllSuggested}
              className="dh-simple-btn dh-simple-btn-surface w-full text-xs"
            >
              Add all suggested
            </button>
          </>
        )}
      </div>

      {/* Legend */}
      <div className="space-y-2 px-1 text-xs text-[#a8a2a3]">
        <div className="flex items-center gap-2.5">
          <span className="h-4 w-6 rounded border border-[#2fd37a]" aria-hidden="true" />
          <span>Your picks</span>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="w-6 border-b-2 border-dashed border-[#ffb454]" aria-hidden="true" />
          <span>Suggested: your 350 or Oxford words</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="dh-fade-up dh-two-col">
      {/* Story clickable paragraph (75ch max, fluid 20..36px) */}
      <div className="space-y-5">
        <p className="dh-simple-reading font-bold text-[#f4f1f0]">
          {tokens.map((tok, idx) => {
            if (!tok.isWord) {
              return <span key={idx}>{tok.raw}</span>;
            }
            const isPicked = selectedSet.has(tok.clean);
            const isSuggested = !isPicked && suggestedSet.has(tok.clean);

            return (
              <button
                key={idx}
                type="button"
                onClick={() => toggleWord(tok.clean)}
                aria-pressed={isPicked}
                className={`inline rounded-[10px] px-1.5 py-0.5 align-baseline transition-colors focus-visible:outline-2 focus-visible:outline-[#2fd37a] ${
                  isPicked
                    ? "border border-[#2fd37a] bg-[#2fd37a]/15 text-[#f4f1f0]"
                    : isSuggested
                      ? "border-b-2 border-dashed border-[#ffb454] hover:bg-[#ffb454]/10"
                      : "hover:bg-[#231f21]"
                }`}
              >
                {tok.raw}
              </button>
            );
          })}
        </p>

        {/* Mobile/Tablet Collapsible Side Panel Summary */}
        <details className="dh-simple-card p-4 lg:hidden">
          <summary className="cursor-pointer text-sm font-bold text-[#f4f1f0]">
            Selected ({selectedWords.length}) &amp; Suggested ({suggested.length})
          </summary>
          <div className="pt-4">{selectionPanels}</div>
        </details>
      </div>

      {/* Desktop Sticky Side Panel */}
      <aside className="dh-two-col-aside hidden lg:block">{selectionPanels}</aside>
    </div>
  );
}
