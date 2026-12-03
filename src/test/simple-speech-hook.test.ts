import { describe, expect, it } from "vitest";
import {
  buildSpeechErrorState,
  normalizeCombinedTranscript,
  resolvePermissionGuidance,
} from "@/lib/simple/useSpeechRecognition";

describe("useSpeechRecognition pure helpers", () => {
  it("resolves tailored guidance when speech is unsupported or microphone permission is denied", () => {
    expect(
      resolvePermissionGuidance({
        supported: false,
        permissionState: "unknown",
        isPreviewIframe: false,
      }),
    ).toContain("unavailable");

    const iframeMsg = resolvePermissionGuidance({
      supported: true,
      permissionState: "denied",
      isPreviewIframe: true,
    });
    expect(iframeMsg).toContain("new browser tab");

    const topWindowMsg = resolvePermissionGuidance({
      supported: true,
      permissionState: "denied",
      isPreviewIframe: false,
    });
    expect(topWindowMsg).toContain("Try again");

    expect(
      resolvePermissionGuidance({
        supported: true,
        permissionState: "granted",
        isPreviewIframe: true,
      }),
    ).toBeNull();
  });

  it("maps Web Speech error codes to typed fallback behavior accurately", () => {
    const notAllowedIframe = buildSpeechErrorState("not-allowed", true);
    expect(notAllowedIframe.fatal).toBe(true);
    expect(notAllowedIframe.shouldOpenTypedFallback).toBe(true);
    expect(notAllowedIframe.message).toContain("new browser tab");

    const noSpeech = buildSpeechErrorState("no-speech", false);
    expect(noSpeech.fatal).toBe(false);
    expect(noSpeech.shouldOpenTypedFallback).toBe(false);

    const networkErr = buildSpeechErrorState("network", false);
    expect(networkErr.shouldOpenTypedFallback).toBe(true);
  });

  it("normalizes final and interim transcript segments cleanly without duplicate whitespace", () => {
    expect(normalizeCombinedTranscript("  Hello   world ", "  today  ")).toBe("Hello world today");
    expect(normalizeCombinedTranscript("", " interim only ")).toBe("interim only");
    expect(normalizeCombinedTranscript("Done.", "")).toBe("Done.");
  });
});
