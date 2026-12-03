import type { StorySentence } from "@/lib/simple/schemas";

export interface TimedSentence extends StorySentence {
  index: number;
  resolvedStartMs: number;
  resolvedEndMs: number;
}

/**
 * Resolves sentence timing using startMs/endMs when present;
 * otherwise splits audio duration proportionally by character count (plain code).
 */
export function resolveSentenceTimings(
  sentences: readonly StorySentence[],
  totalDurationSec = 180,
): TimedSentence[] {
  if (sentences.length === 0) return [];
  const totalMs = Math.max(1000, Math.round(totalDurationSec * 1000));
  const totalChars = sentences.reduce((acc, s) => acc + Math.max(1, s.text.length), 0);

  let cursorMs = 0;
  return sentences.map((s, index) => {
    if (s.startMs !== null && s.endMs !== null && s.endMs > s.startMs) {
      cursorMs = s.endMs;
      return {
        ...s,
        index,
        resolvedStartMs: s.startMs,
        resolvedEndMs: s.endMs,
      };
    }

    const weight = Math.max(1, s.text.length) / Math.max(1, totalChars);
    const sliceMs =
      index === sentences.length - 1
        ? totalMs - cursorMs
        : Math.max(800, Math.round(totalMs * weight));
    const start = cursorMs;
    const end = Math.min(totalMs, start + sliceMs);
    cursorMs = end;
    return {
      ...s,
      index,
      resolvedStartMs: start,
      resolvedEndMs: Math.max(start + 500, end),
    };
  });
}

export function findSentenceIndexAtMs(timed: readonly TimedSentence[], ms: number): number {
  if (timed.length === 0) return 0;
  for (let i = 0; i < timed.length; i++) {
    const row = timed[i]!;
    if (ms >= row.resolvedStartMs && ms < row.resolvedEndMs) return i;
  }
  return ms >= (timed.at(-1)?.resolvedEndMs ?? 0) ? timed.length - 1 : 0;
}
