import { z } from "zod";
import {
  MOCK_CATALOG,
  MOCK_GRAMMAR_RULES,
  MOCK_OXFORD_WORDS,
  MOCK_STORY_PARTS,
  MOCK_WEEKLY_PLAN,
  MOCK_WORDS_350,
} from "@/content/simple/mock/data";
import {
  catalogFileSchema,
  grammarRulesFileSchema,
  oxfordLevelsFileSchema,
  storyPartSchema,
  weeklyPlanFileSchema,
  words350FileSchema,
  type CatalogItem,
  type GrammarRule,
  type OxfordWord,
  type StoryPart,
  type WeeklyPlanData,
  type Word350Entry,
} from "@/lib/simple/schemas";

type CacheEntry<T> = {
  data: T;
  isMock: boolean;
};

const cache = new Map<string, CacheEntry<unknown>>();
let anyMockUsed = false;
const mockListeners = new Set<() => void>();

function markMockUsed(isMock: boolean) {
  if (isMock && !anyMockUsed) {
    anyMockUsed = true;
    mockListeners.forEach((cb) => cb());
  }
}

export function isUsingMockData(): boolean {
  return anyMockUsed;
}

export function subscribeMockDataFlag(listener: () => void): () => void {
  mockListeners.add(listener);
  return () => {
    mockListeners.delete(listener);
  };
}

export function resolveMediaUrl(rawPath: string | null | undefined): string | null {
  if (!rawPath) return null;
  if (/^(https?:|data:|blob:|\/assets\/)/.test(rawPath)) return rawPath;
  const base =
    typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env["VITE_MEDIA_BASE_URL"] as string | undefined)
      : undefined;
  if (!base) {
    return rawPath.startsWith("/") ? rawPath : `/media/${rawPath}`;
  }
  const trimmedBase = base.replace(/\/+$/, "");
  const trimmedPath = rawPath.replace(/^\/+/, "");
  return `${trimmedBase}/${trimmedPath}`;
}

export async function loadValidatedJson<T>(
  key: string,
  url: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  fallback: T,
): Promise<{ data: T; isMock: boolean }> {
  const existing = cache.get(key) as CacheEntry<T> | undefined;
  if (existing) return existing;

  if (typeof window === "undefined" || typeof fetch !== "function") {
    const entry: CacheEntry<T> = { data: fallback, isMock: true };
    cache.set(key, entry);
    markMockUsed(true);
    return entry;
  }

  try {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("json") && !contentType.includes("text/plain")) {
      throw new Error("Non-JSON response");
    }
    const json: unknown = await res.json();
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new Error("Schema validation failed");
    }
    const entry: CacheEntry<T> = { data: parsed.data, isMock: false };
    cache.set(key, entry);
    return entry;
  } catch {
    const entry: CacheEntry<T> = { data: fallback, isMock: true };
    cache.set(key, entry);
    markMockUsed(true);
    return entry;
  }
}

function canFetchPublicJson(): boolean {
  if (typeof window === "undefined" || typeof fetch !== "function") return false;
  return (
    typeof import.meta !== "undefined" && import.meta.env?.["VITE_ENABLE_PUBLIC_JSON"] === "true"
  );
}

async function resolveSimpleResource<T>(
  key: string,
  url: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  fallback: T,
): Promise<T> {
  if (!canFetchPublicJson()) {
    const existing = cache.get(key) as CacheEntry<T> | undefined;
    if (existing) return existing.data;
    cache.set(key, { data: fallback, isMock: true });
    markMockUsed(true);
    return fallback;
  }
  const res = await loadValidatedJson(key, url, schema, fallback);
  return res.data;
}

export async function loadWords350(): Promise<Word350Entry[]> {
  return resolveSimpleResource(
    "words-350",
    "/data/words-350.json",
    words350FileSchema,
    MOCK_WORDS_350,
  );
}

export async function loadOxfordLevels(): Promise<OxfordWord[]> {
  return resolveSimpleResource(
    "oxford-levels",
    "/data/oxford-levels.json",
    oxfordLevelsFileSchema,
    MOCK_OXFORD_WORDS,
  );
}

export async function loadGrammarRules(): Promise<GrammarRule[]> {
  return resolveSimpleResource(
    "grammar-rules",
    "/data/grammar-rules.json",
    grammarRulesFileSchema,
    MOCK_GRAMMAR_RULES,
  );
}

export async function loadWeeklyPlan(): Promise<WeeklyPlanData> {
  return resolveSimpleResource(
    "weekly-plan",
    "/data/weekly-plan.json",
    weeklyPlanFileSchema,
    MOCK_WEEKLY_PLAN,
  );
}

export async function loadCatalog(): Promise<CatalogItem[]> {
  return resolveSimpleResource("catalog", "/data/catalog.json", catalogFileSchema, MOCK_CATALOG);
}

export async function loadStoryPart(partId: string): Promise<StoryPart> {
  const fallback = MOCK_STORY_PARTS.find((p) => p.id === partId) ?? MOCK_STORY_PARTS[0]!;
  const safeId = partId.replace(/[^a-zA-Z0-9_-]/g, "");
  return resolveSimpleResource(
    `story:${safeId}`,
    `/data/stories/${safeId}.json`,
    storyPartSchema,
    fallback,
  );
}

export function resetSimpleDataCache(): void {
  cache.clear();
  anyMockUsed = false;
}
