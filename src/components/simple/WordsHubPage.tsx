import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, RotateCcw, Volume2 } from "lucide-react";
import { loadOxfordLevels, loadWords350 } from "@/lib/simple/data";
import type {
  MyWordRecord,
  OxfordWord,
  Word350Entry,
  Word350Pos,
  WordStatus,
} from "@/lib/simple/schemas";
import { useSimpleStore } from "@/lib/simple/store/useSimpleStore";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import {
  buildWordQuizQuestion,
  createMyWordRecord,
  deriveWordStatus,
  filterMyWordsByStatus,
  rateMyWordWithFsrs,
} from "@/lib/simple/word-bank";
import { PageNavigator } from "@/components/simple/PageNavigator";
import { SimpleConfirmDialog } from "@/components/simple/SimpleConfirmDialog";
import { UI_STRINGS, pickUi } from "@/content/simple/ui-strings";

type WordsTab = "my_words" | "list_350" | "oxford";
type StatusFilter = "All" | WordStatus;

const POS_SECTIONS: Array<{ key: Word350Pos; label: string }> = [
  { key: "core", label: "Core 100" },
  { key: "noun", label: "Nouns 100" },
  { key: "verb", label: "Verbs 100" },
  { key: "adjective", label: "Adjectives 50" },
];

export function WordsHubPage() {
  const { myWords, settings, upsertWord, progress } = useSimpleStore();
  const lang = settings.uiLang;

  const [tab, setTab] = useState<WordsTab>("my_words");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [posSection, setPosSection] = useState<Word350Pos>("core");
  const [cefrFilter, setCefrFilter] = useState<"All" | "A1" | "A2" | "B1" | "B2">("All");
  const [myWordsLimit, setMyWordsLimit] = useState(80);
  const [list350Limit, setList350Limit] = useState(80);
  const [oxfordLimit, setOxfordLimit] = useState(80);
  const [reviewingDue, setReviewingDue] = useState(false);
  const [quizzing350, setQuizzing350] = useState(false);
  const [deckResetSeed, setDeckResetSeed] = useState(0);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);

  const [words350, setWords350] = useState<Word350Entry[]>([]);
  const [oxford, setOxford] = useState<OxfordWord[]>([]);

  useEffect(() => {
    let active = true;
    void Promise.all([loadWords350(), loadOxfordLevels()]).then(([w350, ox]) => {
      if (!active) return;
      setWords350(w350);
      setOxford(ox);
    });
    return () => {
      active = false;
      audioManager.stop();
    };
  }, []);

  const enrichedMyWords = useMemo(
    () =>
      myWords.map((w) => ({
        ...w,
        computedStatus: deriveWordStatus(w),
      })),
    [myWords],
  );

  const dueWords = useMemo(
    () => enrichedMyWords.filter((w) => w.computedStatus === "Due" || w.computedStatus === "New"),
    [enrichedMyWords],
  );

  const filteredMyWords = useMemo(
    () => filterMyWordsByStatus(myWords, statusFilter),
    [myWords, statusFilter],
  );

  const sectionWords350 = useMemo(
    () => words350.filter((w) => w.pos === posSection),
    [words350, posSection],
  );

  const todayNew350 = useMemo(() => {
    const savedSet = new Set(myWords.map((m) => m.word.toLowerCase()));
    const unlearned = sectionWords350.filter((w) => !savedSet.has(w.word.toLowerCase()));
    const pool = unlearned.length > 0 ? unlearned : sectionWords350;
    return pool.slice(0, 10);
  }, [sectionWords350, myWords]);

  const learned350Count = useMemo(() => {
    const savedSet = new Set(myWords.map((m) => m.word.toLowerCase()));
    return words350.filter((w) => savedSet.has(w.word.toLowerCase())).length;
  }, [words350, myWords]);

  const studyDayCount = Math.max(1, Object.keys(progress.minutesByDay).length);

  const filteredOxfordAll = useMemo(
    () => (cefrFilter === "All" ? oxford : oxford.filter((o) => o.cefr === cefrFilter)),
    [oxford, cefrFilter],
  );

  const visibleOxford = useMemo(
    () => filteredOxfordAll.slice(0, oxfordLimit),
    [filteredOxfordAll, oxfordLimit],
  );

  const statusFilterLabel = (s: StatusFilter) => {
    switch (s) {
      case "All":
        return pickUi(UI_STRINGS.words.all, lang);
      case "New":
        return pickUi(UI_STRINGS.words.newStatus, lang);
      case "Learning":
        return pickUi(UI_STRINGS.words.learningStatus, lang);
      case "Strong":
        return pickUi(UI_STRINGS.words.strongStatus, lang);
      case "Due":
        return pickUi(UI_STRINGS.words.dueStatus, lang);
    }
  };

  if (quizzing350 && todayNew350.length > 0) {
    return (
      <div className="dh-fade-up space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#2fd37a]">
              {pickUi(UI_STRINGS.words.list350Tab, lang)}
            </p>
            <h1 className="text-3xl font-extrabold text-[#f4f1f0]">
              {pickUi(UI_STRINGS.words.todayNewWords, lang)}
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
                setQuizzing350(false);
              }}
              className="dh-simple-btn dh-simple-btn-surface h-10 px-3.5 text-xs"
            >
              {pickUi(UI_STRINGS.session.back, lang)}
            </button>
          </div>
        </div>

        <div className="min-h-[340px]">
          <PageNavigator
            key={`quiz350-${deckResetSeed}`}
            totalPages={todayNew350.length}
            autoAdvanceEnabled={settings.autoAdvance}
            reduceMotion={settings.reduceMotion}
            showDevMetrics={progress.devFpsOverlay}
            nextLabel={pickUi(UI_STRINGS.session.next, lang)}
            onCompleteStageRequest={() => {
              audioManager.stop();
              setQuizzing350(false);
            }}
            renderPage={(idx, controls) => {
              const entry = todayNew350[idx] ?? todayNew350[0]!;
              const existing = myWords.find(
                (m) => m.word.toLowerCase() === entry.word.toLowerCase(),
              );
              const record =
                existing ??
                createMyWordRecord({
                  word: entry.word,
                  pos: entry.pos,
                  meaningAr: entry.arMeaning ?? null,
                  examples: entry.exampleEn ? [entry.exampleEn] : [],
                  source: {
                    stageId: "350-list",
                    part: 1,
                    stepName: "350 List",
                    sentenceText: entry.exampleEn ?? undefined,
                  },
                });
              return (
                <DueReviewCard
                  wordRecord={record}
                  words350={words350}
                  oxford={oxford}
                  myWords={myWords}
                  showVerifiedArabic={settings.showVerifiedArabic}
                  onMarkAnswered={() => controls.markCompleted()}
                  onRate={async (rating) => {
                    await upsertWord(rateMyWordWithFsrs(record, rating));
                    if (idx < todayNew350.length - 1) {
                      controls.goNext();
                    } else {
                      audioManager.stop();
                      setQuizzing350(false);
                    }
                  }}
                />
              );
            }}
          />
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
              onClick: () => {
                audioManager.stop();
                setConfirmRestartOpen(false);
                setDeckResetSeed((n) => n + 1);
              },
              variant: "danger",
            },
          ]}
        />
      </div>
    );
  }

  if (reviewingDue && dueWords.length > 0) {
    return (
      <div className="dh-fade-up space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#2fd37a]">FSRS Vocabulary Review</p>
            <h1 className="text-3xl font-extrabold text-[#f4f1f0]">
              {pickUi(UI_STRINGS.words.reviewDue, lang)} ({dueWords.length})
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
                setReviewingDue(false);
              }}
              className="dh-simple-btn dh-simple-btn-surface h-10 px-3.5 text-xs"
            >
              {pickUi(UI_STRINGS.words.backToAllWords, lang)}
            </button>
          </div>
        </div>

        <div className="min-h-[340px]">
          <PageNavigator
            key={`due-${deckResetSeed}`}
            totalPages={dueWords.length}
            autoAdvanceEnabled={settings.autoAdvance}
            reduceMotion={settings.reduceMotion}
            showDevMetrics={progress.devFpsOverlay}
            nextLabel={pickUi(UI_STRINGS.session.next, lang)}
            onCompleteStageRequest={() => {
              audioManager.stop();
              setReviewingDue(false);
            }}
            renderPage={(idx, controls) => {
              const target = dueWords[idx] ?? dueWords[0]!;
              return (
                <DueReviewCard
                  wordRecord={target}
                  words350={words350}
                  oxford={oxford}
                  myWords={myWords}
                  showVerifiedArabic={settings.showVerifiedArabic}
                  onMarkAnswered={() => controls.markCompleted()}
                  onRate={async (rating) => {
                    await upsertWord(rateMyWordWithFsrs(target, rating));
                    if (idx < dueWords.length - 1) {
                      controls.goNext();
                    } else {
                      audioManager.stop();
                      setReviewingDue(false);
                    }
                  }}
                />
              );
            }}
          />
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
              onClick: () => {
                audioManager.stop();
                setConfirmRestartOpen(false);
                setDeckResetSeed((n) => n + 1);
              },
              variant: "danger",
            },
          ]}
        />
      </div>
    );
  }

  return (
    <div className="dh-fade-up space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div dir={lang === "ar" ? "rtl" : "ltr"}>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#f4f1f0] sm:text-4xl">
            {pickUi(UI_STRINGS.words.myWordsTab, lang)}
          </h1>
          <p className="mt-1 text-sm text-[#a8a2a3]">{pickUi(UI_STRINGS.words.subtitle, lang)}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            dir={lang === "ar" ? "rtl" : "ltr"}
            data-active={tab === "my_words"}
            onClick={() => {
              audioManager.stop();
              setTab("my_words");
            }}
            className="dh-simple-pill min-h-[40px] px-4 text-xs"
          >
            {pickUi(UI_STRINGS.words.myWordsTab, lang)} ({myWords.length})
          </button>
          <button
            type="button"
            dir={lang === "ar" ? "rtl" : "ltr"}
            data-active={tab === "list_350"}
            onClick={() => {
              audioManager.stop();
              setTab("list_350");
            }}
            className="dh-simple-pill min-h-[40px] px-4 text-xs"
          >
            {pickUi(UI_STRINGS.words.list350Tab, lang)}
          </button>
          <button
            type="button"
            dir={lang === "ar" ? "rtl" : "ltr"}
            data-active={tab === "oxford"}
            onClick={() => {
              audioManager.stop();
              setTab("oxford");
            }}
            className="dh-simple-pill min-h-[40px] px-4 text-xs"
          >
            {pickUi(UI_STRINGS.words.oxfordTab, lang)}
          </button>
        </div>
      </header>

      {tab === "my_words" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(["All", "New", "Learning", "Strong", "Due"] as const).map((status) => {
                const count = filterMyWordsByStatus(myWords, status).length;
                return (
                  <button
                    key={status}
                    type="button"
                    dir={lang === "ar" ? "rtl" : "ltr"}
                    data-active={statusFilter === status}
                    onClick={() => {
                      setStatusFilter(status);
                      setMyWordsLimit(80);
                    }}
                    className="dh-simple-pill min-h-[38px] px-3.5 text-xs"
                  >
                    {statusFilterLabel(status)} {count > 0 ? count : ""}
                  </button>
                );
              })}
            </div>

            {dueWords.length > 0 && (
              <button
                type="button"
                dir={lang === "ar" ? "rtl" : "ltr"}
                onClick={() => {
                  audioManager.stop();
                  setDeckResetSeed((n) => n + 1);
                  setReviewingDue(true);
                }}
                className="dh-simple-btn dh-simple-btn-primary"
              >
                {pickUi(UI_STRINGS.words.reviewDue, lang)} ({dueWords.length})
              </button>
            )}
          </div>

          {filteredMyWords.length === 0 ? (
            <div className="dh-simple-card space-y-3 p-6 text-center">
              <p className="text-base font-bold text-[#f4f1f0]">
                {myWords.length === 0
                  ? "No saved words yet"
                  : `No words in "${statusFilter}" right now`}
              </p>
              <p className="text-xs text-[#a8a2a3]">
                Pick words during Step 3 of any stage to save them here with their story sentence.
              </p>
              <Link to="/learn/level" className="dh-simple-btn dh-simple-btn-primary">
                {pickUi(UI_STRINGS.level.title, lang)}
              </Link>
            </div>
          ) : (
            <>
              <div className="grid gap-3 md:grid-cols-2">
                {filteredMyWords.slice(0, myWordsLimit).map((item) => {
                  const computedStatus = deriveWordStatus(item);
                  return (
                    <div
                      key={item.id}
                      className="dh-simple-card dh-simple-cv-auto flex items-center justify-between gap-4 p-4"
                    >
                      <Link
                        to="/words/my/$wordId"
                        params={{ wordId: item.id }}
                        className="min-w-0 flex-1 space-y-1 focus:outline-none"
                      >
                        <p className="truncate text-lg font-extrabold text-[#f4f1f0] hover:text-[#2fd37a]">
                          {item.word}
                        </p>
                        <p className="truncate text-xs text-[#a8a2a3]">
                          Stage {item.source.stageId} · Part {item.source.part} ·{" "}
                          {item.source.stepName}
                        </p>
                      </Link>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="rounded-full border border-[#2b2728] bg-[#0f0d0e] px-3 py-1 text-xs font-semibold text-[#f4f1f0]">
                          {statusFilterLabel(computedStatus)}
                        </span>
                        <button
                          type="button"
                          onClick={() => audioManager.speakText(item.word, settings.audioSpeed)}
                          aria-label={`Play pronunciation for ${item.word}`}
                          className="flex size-10 items-center justify-center rounded-full border border-[#2b2728] bg-[#0f0d0e] text-[#2fd37a] hover:bg-[#231f21]"
                        >
                          <Volume2 className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredMyWords.length > myWordsLimit && (
                <button
                  type="button"
                  dir={lang === "ar" ? "rtl" : "ltr"}
                  onClick={() => setMyWordsLimit((v) => v + 80)}
                  className="dh-simple-btn dh-simple-btn-surface"
                >
                  {pickUi(UI_STRINGS.words.loadMore, lang)} ({filteredMyWords.length - myWordsLimit}
                  )
                </button>
              )}
            </>
          )}
        </div>
      )}

      {tab === "list_350" && (
        <div className="space-y-5">
          <div className="dh-simple-card flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="space-y-1">
              <p
                dir={lang === "ar" ? "rtl" : "ltr"}
                className="text-sm font-extrabold text-[#f4f1f0]"
              >
                {pickUi(UI_STRINGS.words.todayNewWords, lang)}
              </p>
              <p className="dh-simple-tabular text-xs text-[#a8a2a3]">
                {learned350Count} of {words350.length || 350} learned · Day {studyDayCount}
              </p>
            </div>
            {todayNew350.length > 0 && (
              <button
                type="button"
                dir={lang === "ar" ? "rtl" : "ltr"}
                onClick={() => {
                  audioManager.stop();
                  setDeckResetSeed((n) => n + 1);
                  setQuizzing350(true);
                }}
                className="dh-simple-btn dh-simple-btn-primary h-10 px-4 text-xs"
              >
                {pickUi(UI_STRINGS.words.quizTheseWords, lang)}
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {POS_SECTIONS.map((sec) => (
              <button
                key={sec.key}
                type="button"
                data-active={posSection === sec.key}
                onClick={() => {
                  setPosSection(sec.key);
                  setList350Limit(80);
                }}
                className="dh-simple-pill min-h-[40px] px-4 text-xs"
              >
                {sec.label}
              </button>
            ))}
          </div>

          <p className="text-xs text-[#a8a2a3]">
            Arabic meanings appear only when verified in your dataset (duplicates across POS
            sections are preserved).
          </p>

          <div className="grid gap-3 md:grid-cols-2">
            {sectionWords350.slice(0, list350Limit).map((entry, idx) => (
              <div
                key={entry.id}
                className="dh-simple-card dh-simple-cv-auto flex items-start justify-between gap-4 p-4"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  {settings.showVerifiedArabic && entry.arMeaning && (
                    <p dir="rtl" className="dh-ar text-base font-bold text-[#f4f1f0]">
                      {entry.arMeaning}
                    </p>
                  )}
                  <p className="text-xs text-[#a8a2a3]">
                    {entry.exampleEn ?? `Part of speech: ${entry.pos}`}
                  </p>
                  {entry.needsReview && (
                    <span className="inline-block rounded-full border border-[#ffb454]/50 px-2 py-0.5 text-[10px] font-semibold text-[#ffb454]">
                      {pickUi(UI_STRINGS.words.needsReview, lang)}
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-base font-extrabold text-[#2fd37a]">{entry.word}</span>
                  <span className="dh-simple-tabular flex size-6 items-center justify-center rounded-full bg-[#231f21] text-[11px] font-bold text-[#a8a2a3]">
                    {idx + 1}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {sectionWords350.length > list350Limit && (
            <button
              type="button"
              dir={lang === "ar" ? "rtl" : "ltr"}
              onClick={() => setList350Limit((v) => v + 80)}
              className="dh-simple-btn dh-simple-btn-surface"
            >
              {pickUi(UI_STRINGS.words.loadMore, lang)} ({sectionWords350.length - list350Limit})
            </button>
          )}
        </div>
      )}

      {tab === "oxford" && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {(["All", "A1", "A2", "B1", "B2"] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                data-active={cefrFilter === lvl}
                onClick={() => {
                  setCefrFilter(lvl);
                  setOxfordLimit(80);
                }}
                className="dh-simple-pill min-h-[38px] px-4 text-xs"
              >
                {lvl === "All" ? pickUi(UI_STRINGS.words.all, lang) : lvl}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleOxford.map((ox, i) => (
              <div
                key={`${ox.word}-${ox.pos}-${i}`}
                className="dh-simple-card dh-simple-cv-auto flex items-center justify-between gap-3 p-4"
              >
                <div>
                  <p className="text-base font-extrabold text-[#f4f1f0]">{ox.word}</p>
                  <p className="text-xs text-[#a8a2a3]">{ox.pos}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-[#2b2728] bg-[#0f0d0e] px-2.5 py-0.5 text-xs font-semibold text-[#2fd37a]">
                    {ox.cefr}
                  </span>
                  <button
                    type="button"
                    onClick={() => audioManager.speakText(ox.word, settings.audioSpeed)}
                    aria-label={`Listen to ${ox.word}`}
                    className="flex size-9 items-center justify-center rounded-full border border-[#2b2728] bg-[#0f0d0e] text-[#2fd37a]"
                  >
                    <Volume2 className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {filteredOxfordAll.length > oxfordLimit && (
            <button
              type="button"
              dir={lang === "ar" ? "rtl" : "ltr"}
              onClick={() => setOxfordLimit((v) => v + 80)}
              className="dh-simple-btn dh-simple-btn-surface"
            >
              {pickUi(UI_STRINGS.words.loadMore, lang)} ({filteredOxfordAll.length - oxfordLimit})
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function DueReviewCard({
  wordRecord,
  words350,
  oxford,
  myWords,
  showVerifiedArabic,
  onMarkAnswered,
  onRate,
}: {
  wordRecord: MyWordRecord;
  words350: readonly Word350Entry[];
  oxford: readonly OxfordWord[];
  myWords: readonly MyWordRecord[];
  showVerifiedArabic: boolean;
  onMarkAnswered: () => void;
  onRate: (rating: "Again" | "Hard" | "Good" | "Easy") => Promise<void>;
}) {
  const [chosenIdx, setChosenIdx] = useState<number | null>(null);
  const quiz = useMemo(
    () =>
      buildWordQuizQuestion({
        targetWord: wordRecord.word,
        sentence: wordRecord.examples[0] ?? wordRecord.meaningEn,
        words350,
        oxford,
        myWords,
      }),
    [wordRecord, words350, oxford, myWords],
  );

  return (
    <div className="dh-simple-card space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-xs font-semibold text-[#2fd37a]">{wordRecord.pos}</span>
          <h2 className="text-3xl font-extrabold text-[#f4f1f0]">{wordRecord.word}</h2>
          {showVerifiedArabic && wordRecord.meaningAr && (
            <p dir="rtl" className="dh-ar mt-1 text-base text-[#2fd37a]">
              {wordRecord.meaningAr}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => audioManager.speakText(wordRecord.word)}
          aria-label={`Play ${wordRecord.word}`}
          className="flex size-11 items-center justify-center rounded-full border border-[#2b2728] bg-[#0f0d0e] text-[#2fd37a]"
        >
          <Volume2 className="size-5" aria-hidden="true" />
        </button>
      </div>

      <p className="text-sm text-[#f4f1f0]">{quiz.prompt}</p>

      <div className="grid gap-2 sm:grid-cols-2">
        {quiz.options.map((opt, idx) => {
          const isCorrect = idx === quiz.correctIndex;
          const isPicked = chosenIdx === idx;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setChosenIdx(idx);
                onMarkAnswered();
              }}
              className={`flex min-h-[44px] items-center justify-between rounded-[12px] border px-4 text-left text-sm font-semibold ${
                chosenIdx !== null && isCorrect
                  ? "dh-correct-anim border-[#2fd37a] bg-[#2fd37a] text-[#072213]"
                  : isPicked && !isCorrect
                    ? "dh-wrong-shake border-[#ff5d5d] bg-[#ff5d5d]/15 text-[#ff5d5d]"
                    : "border-[#2b2728] bg-[#0f0d0e] text-[#f4f1f0]"
              }`}
            >
              <span>{opt}</span>
              {chosenIdx !== null && isCorrect && <Check className="size-4" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2 pt-2">
        {(["Again", "Hard", "Good", "Easy"] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => {
              onMarkAnswered();
              void onRate(r);
            }}
            className={`dh-simple-btn flex-1 text-xs ${
              r === "Good" ? "dh-simple-btn-primary" : "dh-simple-btn-surface"
            }`}
          >
            {r}
          </button>
        ))}
      </div>
    </div>
  );
}
