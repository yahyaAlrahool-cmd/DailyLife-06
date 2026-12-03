import type {
  GrammarProgressState,
  MyWordRecord,
  SimpleProgress,
  SimpleSettings,
  SimpleStoreSnapshot,
  StageReportRecord,
  StageSessionState,
} from "@/lib/simple/schemas";

export interface SimpleStore {
  getSettings(): Promise<SimpleSettings>;
  saveSettings(settings: SimpleSettings): Promise<SimpleSettings>;

  getProgress(): Promise<SimpleProgress>;
  saveProgress(progress: SimpleProgress): Promise<SimpleProgress>;

  listMyWords(): Promise<MyWordRecord[]>;
  upsertMyWord(word: MyWordRecord): Promise<MyWordRecord>;
  removeMyWord(id: string): Promise<void>;

  getStageState(stageId: string): Promise<StageSessionState | null>;
  saveStageState(state: StageSessionState): Promise<StageSessionState>;

  saveReport(report: StageReportRecord): Promise<StageReportRecord>;
  getReport(sessionId: string): Promise<StageReportRecord | null>;
  listReports(): Promise<StageReportRecord[]>;

  getGrammarState(): Promise<GrammarProgressState>;
  saveGrammarState(state: GrammarProgressState): Promise<GrammarProgressState>;

  getSnapshot(): Promise<SimpleStoreSnapshot>;
  resetAll(): Promise<SimpleStoreSnapshot>;
  subscribe(listener: () => void): () => void;
}
