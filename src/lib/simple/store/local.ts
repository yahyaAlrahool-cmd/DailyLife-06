import {
  simpleStoreSnapshotSchema,
  type GrammarProgressState,
  type MyWordRecord,
  type SimpleProgress,
  type SimpleSettings,
  type SimpleStoreSnapshot,
  type StageReportRecord,
  type StageSessionState,
} from "@/lib/simple/schemas";
import type { SimpleStore } from "@/lib/simple/store/types";

export const SIMPLE_STORE_KEY = "dh-simple-mode-v2";

export function createDefaultSnapshot(): SimpleStoreSnapshot {
  return simpleStoreSnapshotSchema.parse({
    version: 2,
    settings: {
      dailyGoalMinutes: 120,
      uiLang: "en",
      showVerifiedArabic: true,
      autoAdvance: true,
      fullscreenSessions: true,
      reduceMotion: false,
      audioSpeed: 1,
    },
    progress: {
      currentLevel: "A1",
      currentStageNumber: 1,
      activeStageId: "my-first-day-p1",
      completedStageIds: [],
      streakDays: 0,
      lastStudyUtcDay: null,
      minutesByDay: {},
      completedPlanDays: [],
      devUnlockAllStages: false,
      devFpsOverlay: false,
    },
    myWords: [],
    stageStates: {},
    reports: [],
    grammar: {
      completedGrammarStageIds: [],
      ruleAccuracy: {},
      ruleAttempts: {},
      ruleFsrsCards: {},
    },
  });
}

let memorySnapshot: SimpleStoreSnapshot | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((cb) => cb());
}

function writeSnapshotToStorageNow(snapshot: SimpleStoreSnapshot): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SIMPLE_STORE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota or security errors cleanly
  }
}

export function readSnapshotSync(): SimpleStoreSnapshot {
  if (memorySnapshot) return memorySnapshot;
  if (typeof window === "undefined") {
    memorySnapshot = createDefaultSnapshot();
    return memorySnapshot;
  }
  try {
    const raw = window.localStorage.getItem(SIMPLE_STORE_KEY);
    if (!raw) {
      memorySnapshot = createDefaultSnapshot();
      return memorySnapshot;
    }
    const parsed = simpleStoreSnapshotSchema.safeParse(JSON.parse(raw));
    if (parsed.success) {
      memorySnapshot = parsed.data;
      return memorySnapshot;
    }
  } catch {
    // Corrupted or unavailable localStorage; fall back safely
  }
  memorySnapshot = createDefaultSnapshot();
  return memorySnapshot;
}

function commitSnapshot(next: SimpleStoreSnapshot, immediate = false): SimpleStoreSnapshot {
  const validated = simpleStoreSnapshotSchema.parse(next);
  memorySnapshot = validated;
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (immediate || typeof window === "undefined") {
    writeSnapshotToStorageNow(validated);
  } else {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      if (memorySnapshot) writeSnapshotToStorageNow(memorySnapshot);
    }, 300);
  }
  notifyListeners();
  return validated;
}

export function flushSimpleStoreNow(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (memorySnapshot) {
    writeSnapshotToStorageNow(memorySnapshot);
  }
}

export const localSimpleStore: SimpleStore = {
  async getSettings(): Promise<SimpleSettings> {
    return readSnapshotSync().settings;
  },

  async saveSettings(settings: SimpleSettings): Promise<SimpleSettings> {
    const cur = readSnapshotSync();
    const updated = commitSnapshot({ ...cur, settings }, true);
    return updated.settings;
  },

  async getProgress(): Promise<SimpleProgress> {
    return readSnapshotSync().progress;
  },

  async saveProgress(progress: SimpleProgress): Promise<SimpleProgress> {
    const cur = readSnapshotSync();
    const updated = commitSnapshot({ ...cur, progress }, false);
    return updated.progress;
  },

  async listMyWords(): Promise<MyWordRecord[]> {
    return readSnapshotSync().myWords;
  },

  async upsertMyWord(word: MyWordRecord): Promise<MyWordRecord> {
    const cur = readSnapshotSync();
    const idx = cur.myWords.findIndex(
      (w) => w.id === word.id || w.word.toLowerCase() === word.word.toLowerCase(),
    );
    const nextWords =
      idx >= 0 ? cur.myWords.map((w, i) => (i === idx ? word : w)) : [word, ...cur.myWords];
    commitSnapshot({ ...cur, myWords: nextWords }, false);
    return word;
  },

  async removeMyWord(id: string): Promise<void> {
    const cur = readSnapshotSync();
    const nextWords = cur.myWords.filter((w) => w.id !== id);
    commitSnapshot({ ...cur, myWords: nextWords }, true);
  },

  async getStageState(stageId: string): Promise<StageSessionState | null> {
    return readSnapshotSync().stageStates[stageId] ?? null;
  },

  async saveStageState(state: StageSessionState): Promise<StageSessionState> {
    const cur = readSnapshotSync();
    commitSnapshot(
      {
        ...cur,
        stageStates: {
          ...cur.stageStates,
          [state.stageId]: state,
        },
      },
      false,
    );
    return state;
  },

  async saveReport(report: StageReportRecord): Promise<StageReportRecord> {
    const cur = readSnapshotSync();
    const filtered = cur.reports.filter((r) => r.sessionId !== report.sessionId);
    commitSnapshot({ ...cur, reports: [report, ...filtered].slice(0, 50) }, true);
    return report;
  },

  async getReport(sessionId: string): Promise<StageReportRecord | null> {
    return readSnapshotSync().reports.find((r) => r.sessionId === sessionId) ?? null;
  },

  async listReports(): Promise<StageReportRecord[]> {
    return readSnapshotSync().reports;
  },

  async getGrammarState(): Promise<GrammarProgressState> {
    return readSnapshotSync().grammar;
  },

  async saveGrammarState(grammar: GrammarProgressState): Promise<GrammarProgressState> {
    const cur = readSnapshotSync();
    const updated = commitSnapshot({ ...cur, grammar }, false);
    return updated.grammar;
  },

  async getSnapshot(): Promise<SimpleStoreSnapshot> {
    return readSnapshotSync();
  },

  async resetAll(): Promise<SimpleStoreSnapshot> {
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    const fresh = createDefaultSnapshot();
    memorySnapshot = fresh;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(SIMPLE_STORE_KEY);
      } catch {
        // ignore
      }
    }
    notifyListeners();
    return fresh;
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
