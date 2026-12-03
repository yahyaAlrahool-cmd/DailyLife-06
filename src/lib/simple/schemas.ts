import { z } from "zod";
import { fsrsCardRecordSchema } from "@/services/learningPath.schemas";

/* ---------------- External JSON Data Schemas (public/data/*.json) ---------------- */

export const word350PosSchema = z.enum(["core", "noun", "verb", "adjective"]);
export type Word350Pos = z.infer<typeof word350PosSchema>;

export const word350EntrySchema = z.object({
  id: z.string().min(1),
  word: z.string().min(1),
  pos: word350PosSchema,
  arMeaning: z.string().nullable(),
  exampleEn: z.string().nullable(),
  exampleAr: z.string().nullable(),
  needsReview: z.boolean(),
});
export type Word350Entry = z.infer<typeof word350EntrySchema>;
export const words350FileSchema = z.array(word350EntrySchema).min(1);

export const oxfordWordSchema = z.object({
  word: z.string().min(1),
  pos: z.string().min(1),
  cefr: z.enum(["A1", "A2", "B1", "B2", "C1"]),
});
export type OxfordWord = z.infer<typeof oxfordWordSchema>;
export const oxfordLevelsFileSchema = z.array(oxfordWordSchema).min(1);

export const grammarExampleSchema = z.object({
  en: z.string().min(1),
  ar: z.string().nullable(),
});
export type GrammarExample = z.infer<typeof grammarExampleSchema>;

export const grammarRuleSchema = z.object({
  id: z.number().int().min(1).max(17),
  titleEn: z.string().min(1),
  titleAr: z.string().nullable(),
  formula: z.string().min(1),
  usage: z.string().min(1),
  examples: z.array(grammarExampleSchema).min(1),
});
export type GrammarRule = z.infer<typeof grammarRuleSchema>;
export const grammarRulesFileSchema = z.array(grammarRuleSchema).length(17);

export const weeklyPlanDaySchema = z.object({
  week: z.number().int().min(1).max(4),
  day: z.number().int().min(1).max(7),
  words: z.string().min(1),
  grammar: z.string().min(1),
  practice: z.string().min(1),
  minutes: z.number().int().positive(),
});
export type WeeklyPlanDay = z.infer<typeof weeklyPlanDaySchema>;

export const weeklyPlanFileSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().min(1),
  days: z.array(weeklyPlanDaySchema).min(7),
});
export type WeeklyPlanData = z.infer<typeof weeklyPlanFileSchema>;

export const catalogTypeSchema = z.enum(["story", "book", "podcast", "grammar", "other"]);
export type CatalogType = z.infer<typeof catalogTypeSchema>;

export const catalogItemSchema = z.object({
  id: z.string().min(1),
  type: catalogTypeSchema,
  title: z.string().min(1),
  level: z.enum(["A1", "A2", "B1", "B2"]).nullable(),
  series: z.string().nullable(),
  parts: z.array(z.string().min(1)),
  audioUrl: z.string().nullable(),
  coverUrl: z.string().nullable(),
  chapters: z
    .array(
      z.object({
        title: z.string().min(1),
        partIds: z.array(z.string().min(1)),
      }),
    )
    .optional(),
});
export type CatalogItem = z.infer<typeof catalogItemSchema>;
export const catalogFileSchema = z.array(catalogItemSchema).min(1);

export const storySentenceSchema = z.object({
  text: z.string().min(1),
  startMs: z.number().nonnegative().nullable().default(null),
  endMs: z.number().nonnegative().nullable().default(null),
  newWords: z.array(z.string()).default([]),
  arabic: z.string().nullable().default(null),
});
export type StorySentence = z.infer<typeof storySentenceSchema>;

export const storyPageSchema = z.object({
  pageNumber: z.number().int().positive(),
  text: z.string().min(1),
  imageUrl: z.string().nullable().default(null),
  phrases: z.array(z.string().min(1)).default([]),
});
export type StoryPage = z.infer<typeof storyPageSchema>;

export const storyPartSchema = z.object({
  id: z.string().min(1),
  storyId: z.string().min(1),
  partNumber: z.number().int().positive(),
  title: z.string().min(1),
  level: z.enum(["A1", "A2", "B1", "B2"]),
  audioUrl: z.string().nullable().default(null),
  coverUrl: z.string().nullable().optional(),
  durationSec: z.number().positive().default(180),
  sentences: z.array(storySentenceSchema).min(1),
  pages: z.array(storyPageSchema).default([]),
  writingQuestions: z.array(z.string().min(1)).default([]),
  speakingPrompt: z
    .string()
    .default("Talk about what happened in this part and use the new words."),
  grammarStageId: z.number().int().min(1).max(116).default(1),
});
export type StoryPart = z.infer<typeof storyPartSchema>;

/* ---------------- SimpleStore Persistence Schemas ---------------- */

export const simpleSettingsSchema = z.object({
  dailyGoalMinutes: z.number().int().min(30).max(360).default(120),
  uiLang: z.enum(["en", "ar"]).default("en"),
  showVerifiedArabic: z.boolean().default(true),
  autoAdvance: z.boolean().default(true),
  fullscreenSessions: z.boolean().default(true),
  reduceMotion: z.boolean().default(false),
  audioSpeed: z.union([z.literal(0.75), z.literal(1), z.literal(1.25)]).default(1),
});
export type SimpleSettings = z.infer<typeof simpleSettingsSchema>;

export const wordStatusSchema = z.enum(["New", "Learning", "Strong", "Due"]);
export type WordStatus = z.infer<typeof wordStatusSchema>;

export const wordSourceTagSchema = z.object({
  stageId: z.string().min(1),
  part: z.number().int().positive(),
  stepName: z.string().min(1),
  sentenceText: z.string().optional(),
});
export type WordSourceTag = z.infer<typeof wordSourceTagSchema>;

export const myWordRecordSchema = z.object({
  id: z.string().min(1),
  word: z.string().min(1),
  pos: z.string().default("word"),
  meaningEn: z.string().min(1),
  meaningAr: z.string().nullable().default(null),
  examples: z.array(z.string().min(1)).default([]),
  audioUrl: z.string().nullable().default(null),
  source: wordSourceTagSchema,
  status: wordStatusSchema.default("New"),
  fsrsCard: fsrsCardRecordSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type MyWordRecord = z.infer<typeof myWordRecordSchema>;

export const speakingReportSchema = z.object({
  transcript: z.string(),
  strengths: z.array(z.string()),
  needsWork: z.array(z.string()),
  doNext: z.array(z.string()),
  source: z.enum(["tutor", "local_fallback"]),
  createdAt: z.string(),
});
export type SpeakingReport = z.infer<typeof speakingReportSchema>;

export const stepStatSchema = z.object({
  step: z.number().int().min(1).max(9),
  name: z.string(),
  elapsedSec: z.number().nonnegative(),
  accuracyPct: z.number().min(0).max(100),
  completed: z.boolean(),
});
export type StepStat = z.infer<typeof stepStatSchema>;

export const skillAccuracySchema = z.object({
  listening: z.number().min(0).max(100),
  words: z.number().min(0).max(100),
  reading: z.number().min(0).max(100),
  grammar: z.number().min(0).max(100),
  writing: z.number().min(0).max(100),
  speaking: z.number().min(0).max(100),
});
export type SkillAccuracy = z.infer<typeof skillAccuracySchema>;

export const stageReportRecordSchema = z.object({
  sessionId: z.string().min(1),
  stageId: z.string().min(1),
  stageTitle: z.string().min(1),
  completedAt: z.string(),
  totalDurationSec: z.number().nonnegative(),
  overallAccuracyPct: z.number().min(0).max(100),
  typingAccuracyPct: z.number().min(0).max(100),
  typingWpm: z.number().nonnegative(),
  missedWords: z.array(z.string()),
  missedSentences: z.array(z.string()),
  grammarByRule: z.record(z.string(), z.number().min(0).max(100)),
  examBySkill: skillAccuracySchema,
  speakingReport: speakingReportSchema.nullable(),
  strengths: z.array(z.string()),
  weaknesses: z.array(z.string()),
  nearImprovements: z.array(z.string()),
  farImprovements: z.array(z.string()),
  stepStats: z.array(stepStatSchema),
});
export type StageReportRecord = z.infer<typeof stageReportRecordSchema>;

export const stageStepResumeSchema = z.object({
  listenElapsedMs: z.number().nonnegative().optional(),
  subtitleIndex: z.number().int().nonnegative().optional(),
  wordPracticeIndex: z.number().int().nonnegative().optional(),
  step5Mode: z.enum(["read", "type", "readAlong"]).optional(),
  step5PageIndex: z.number().int().nonnegative().optional(),
  typingSource: z.enum(["phrases", "sentences"]).optional(),
  typingPromptIndex: z.number().int().nonnegative().optional(),
  typingValue: z.string().optional(),
  completedTypingIndices: z.array(z.number().int().nonnegative()).optional(),
  grammarShowingIntro: z.boolean().optional(),
  grammarItemIndex: z.number().int().nonnegative().optional(),
  examQuestionIndex: z.number().int().nonnegative().optional(),
  examAnswers: z.record(z.string(), z.number().int().nonnegative()).optional(),
});
export type StageStepResume = z.infer<typeof stageStepResumeSchema>;

export const stageSessionStateSchema = z.object({
  stageId: z.string().min(1),
  currentStep: z.number().int().min(1).max(9).default(1),
  startedAt: z.string(),
  updatedAt: z.string(),
  activeElapsedSec: z.number().nonnegative().default(0),
  pickedWords: z.array(z.string()).default([]),
  practicedWords: z.array(z.string()).default([]),
  typingAccuracyPct: z.number().min(0).max(100).default(100),
  typingWpm: z.number().nonnegative().default(0),
  missedWords: z.array(z.string()).default([]),
  missedSentences: z.array(z.string()).default([]),
  grammarCorrectCount: z.number().int().nonnegative().default(0),
  grammarTotalCount: z.number().int().nonnegative().default(0),
  writingDrafts: z.array(z.string()).default([]),
  speakingTranscript: z.string().default(""),
  speakingElapsedSec: z.number().nonnegative().default(0),
  speakingReport: speakingReportSchema.nullable().default(null),
  stepStats: z.array(stepStatSchema).default([]),
  examResultBySkill: skillAccuracySchema.nullable().default(null),
  completed: z.boolean().default(false),
  currentItemIndex: z.number().int().nonnegative().optional(),
  currentItemTotal: z.number().int().nonnegative().optional(),
  stepState: stageStepResumeSchema.optional(),
});
export type StageSessionState = z.infer<typeof stageSessionStateSchema>;

export const grammarProgressStateSchema = z.object({
  completedGrammarStageIds: z.array(z.number().int().min(1).max(116)).default([]),
  ruleAccuracy: z.record(z.string(), z.number().min(0).max(100)).default({}),
  ruleAttempts: z.record(z.string(), z.number().int().nonnegative()).default({}),
  ruleFsrsCards: z.record(z.string(), fsrsCardRecordSchema).default({}),
});
export type GrammarProgressState = z.infer<typeof grammarProgressStateSchema>;

export const simpleProgressSchema = z.object({
  currentLevel: z.enum(["A1", "A2", "B1", "B2"]).default("A1"),
  currentStageNumber: z.number().int().positive().default(1),
  activeStageId: z.string().default("my-first-day-p1"),
  completedStageIds: z.array(z.string()).default([]),
  streakDays: z.number().int().nonnegative().default(0),
  lastStudyUtcDay: z.string().nullable().default(null),
  minutesByDay: z.record(z.string(), z.number().nonnegative()).default({}),
  completedPlanDays: z.array(z.string()).default([]),
  devUnlockAllStages: z.boolean().default(false),
  devFpsOverlay: z.boolean().default(false),
});
export type SimpleProgress = z.infer<typeof simpleProgressSchema>;

export const simpleStoreSnapshotSchema = z.object({
  version: z.literal(2).default(2),
  settings: simpleSettingsSchema,
  progress: simpleProgressSchema,
  myWords: z.array(myWordRecordSchema).default([]),
  stageStates: z.record(z.string(), stageSessionStateSchema).default({}),
  reports: z.array(stageReportRecordSchema).default([]),
  grammar: grammarProgressStateSchema,
});
export type SimpleStoreSnapshot = z.infer<typeof simpleStoreSnapshotSchema>;
