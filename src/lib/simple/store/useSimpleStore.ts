import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import type {
  GrammarProgressState,
  MyWordRecord,
  SimpleProgress,
  SimpleSettings,
  SimpleStoreSnapshot,
  StageReportRecord,
  StageSessionState,
} from "@/lib/simple/schemas";
import {
  createDefaultSnapshot,
  localSimpleStore,
  readSnapshotSync,
} from "@/lib/simple/store/local";
import type { SimpleStore } from "@/lib/simple/store/types";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function useSimpleStore(store: SimpleStore = localSimpleStore) {
  const [snapshot, setSnapshot] = useState<SimpleStoreSnapshot>(() => createDefaultSnapshot());

  useIsomorphicLayoutEffect(() => {
    setSnapshot(readSnapshotSync());
    return store.subscribe(() => {
      setSnapshot(readSnapshotSync());
    });
  }, [store]);

  const updateSettings = useCallback(
    (patch: Partial<SimpleSettings>) => {
      const next: SimpleSettings = { ...readSnapshotSync().settings, ...patch };
      return store.saveSettings(next);
    },
    [store],
  );

  const updateProgress = useCallback(
    (patch: Partial<SimpleProgress>) => {
      const next: SimpleProgress = { ...readSnapshotSync().progress, ...patch };
      return store.saveProgress(next);
    },
    [store],
  );

  const upsertWord = useCallback((word: MyWordRecord) => store.upsertMyWord(word), [store]);

  const removeWord = useCallback((id: string) => store.removeMyWord(id), [store]);

  const saveStageState = useCallback(
    (state: StageSessionState) => store.saveStageState(state),
    [store],
  );

  const saveReport = useCallback((report: StageReportRecord) => store.saveReport(report), [store]);

  const updateGrammar = useCallback(
    (patch: Partial<GrammarProgressState>) => {
      const next: GrammarProgressState = { ...readSnapshotSync().grammar, ...patch };
      return store.saveGrammarState(next);
    },
    [store],
  );

  const resetAll = useCallback(() => store.resetAll(), [store]);

  return {
    store,
    snapshot,
    settings: snapshot.settings,
    progress: snapshot.progress,
    myWords: snapshot.myWords,
    stageStates: snapshot.stageStates,
    reports: snapshot.reports,
    grammar: snapshot.grammar,
    updateSettings,
    updateProgress,
    upsertWord,
    removeWord,
    saveStageState,
    saveReport,
    updateGrammar,
    resetAll,
  };
}
