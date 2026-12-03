import { useCallback, useEffect, useRef, useState } from "react";
import {
  appendTranscript,
  classifyRecognitionError,
  getRecognitionConstructor,
  isRestartStorm,
  STORM_ISSUE,
  type RecognitionIssue,
  type SpeechRecognitionLike,
} from "@/lib/speech";

export type MicPermissionState = "granted" | "prompt" | "denied" | "unknown";

export function detectPreviewIframe(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

const PREVIEW_BLOCKED_HINT =
  "If the microphone is blocked in the preview, open the app in a new browser tab (or run npm run dev and open http://localhost:PORT) and allow the microphone.";

export function resolvePermissionGuidance(input: {
  supported: boolean;
  permissionState: MicPermissionState;
  isPreviewIframe: boolean;
}): string | null {
  if (!input.supported) {
    return "Speech recognition is unavailable in this browser. Use Type it below instead.";
  }
  if (input.permissionState === "denied") {
    return input.isPreviewIframe
      ? `${PREVIEW_BLOCKED_HINT} Then tap Try again.`
      : "Microphone access is blocked. Allow microphone permission in your browser settings and tap Try again.";
  }
  return null;
}

export function buildSpeechErrorState(
  errorCode: string,
  isPreviewIframe: boolean,
): RecognitionIssue & { shouldOpenTypedFallback: boolean } {
  const base = classifyRecognitionError(errorCode);
  if (errorCode === "not-allowed" || errorCode === "service-not-allowed") {
    return {
      ...base,
      message: isPreviewIframe
        ? `${PREVIEW_BLOCKED_HINT} Or type below instead.`
        : "Microphone permission denied. Allow microphone access in browser settings, then tap Try again.",
      shouldOpenTypedFallback: true,
    };
  }
  if (errorCode === "audio-capture") {
    return {
      ...base,
      message: "No microphone detected. Connect a microphone or type instead.",
      shouldOpenTypedFallback: true,
    };
  }
  if (errorCode === "network") {
    return {
      ...base,
      message: "Speech service network error. Check your internet connection or type instead.",
      shouldOpenTypedFallback: true,
    };
  }
  if (errorCode === "no-speech") {
    return {
      ...base,
      message: "No speech heard yet — keep speaking clearly or type instead.",
      shouldOpenTypedFallback: false,
    };
  }
  return {
    ...base,
    shouldOpenTypedFallback: base.fatal,
  };
}

export function normalizeCombinedTranscript(finalText: string, interimText: string): string {
  const f = finalText.replace(/\s+/g, " ").trim();
  const i = interimText.replace(/\s+/g, " ").trim();
  if (!i) return f;
  return f ? `${f} ${i}` : i;
}

export interface UseSpeechRecognitionOptions {
  continuous?: boolean;
  interimResults?: boolean;
  lang?: string;
  initialTranscript?: string;
  paused?: boolean;
  onFinalSegment?: (segment: string, fullTranscript: string) => void;
}

export function useSpeechRecognition(options: UseSpeechRecognitionOptions = {}) {
  const {
    continuous = true,
    interimResults = true,
    lang = "en-US",
    initialTranscript = "",
    paused = false,
    onFinalSegment,
  } = options;

  const [supported, setSupported] = useState(false);
  const [permissionState, setPermissionState] = useState<MicPermissionState>("unknown");
  const [isPreviewIframe, setIsPreviewIframe] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState(initialTranscript);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shouldFallbackToText, setShouldFallbackToText] = useState(false);

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const wantListeningRef = useRef(false);
  const transcriptRef = useRef(transcript);
  transcriptRef.current = transcript;
  const onFinalRef = useRef(onFinalSegment);
  onFinalRef.current = onFinalSegment;
  const restartTimestampsRef = useRef<number[]>([]);
  const mountedRef = useRef(true);

  const refreshPermissionState = useCallback(async (): Promise<MicPermissionState> => {
    if (
      typeof navigator === "undefined" ||
      !navigator.permissions ||
      typeof navigator.permissions.query !== "function"
    ) {
      return "unknown";
    }
    try {
      const status = await navigator.permissions.query({ name: "microphone" as PermissionName });
      const mapped: MicPermissionState =
        status.state === "granted" || status.state === "denied" || status.state === "prompt"
          ? status.state
          : "unknown";
      if (mountedRef.current) {
        setPermissionState(mapped);
        status.onchange = () => {
          if (!mountedRef.current) return;
          setPermissionState(
            status.state === "granted" || status.state === "denied" || status.state === "prompt"
              ? status.state
              : "unknown",
          );
        };
      }
      return mapped;
    } catch {
      return "unknown";
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const hasCtor = getRecognitionConstructor() !== null;
    const inIframe = detectPreviewIframe();
    setSupported(hasCtor);
    setIsPreviewIframe(inIframe);
    void refreshPermissionState();
    return () => {
      mountedRef.current = false;
      wantListeningRef.current = false;
      try {
        recRef.current?.abort?.();
      } catch {
        // ignore
      }
      recRef.current = null;
    };
  }, [refreshPermissionState]);

  const stop = useCallback(() => {
    wantListeningRef.current = false;
    setListening(false);
    setInterimTranscript("");
    try {
      recRef.current?.stop();
    } catch {
      try {
        recRef.current?.abort?.();
      } catch {
        // ignore
      }
    }
    recRef.current = null;
  }, []);

  useEffect(() => {
    if (paused && listening) {
      stop();
    }
  }, [paused, listening, stop]);

  const startSession = useCallback(
    (overrideContinuous?: boolean) => {
      const Ctor = getRecognitionConstructor();
      if (!Ctor) {
        setErrorMessage(
          "Voice recognition is not supported in this browser. Type your response below instead.",
        );
        setShouldFallbackToText(true);
        return false;
      }

      const useContinuous = overrideContinuous ?? continuous;
      wantListeningRef.current = true;
      setErrorMessage(null);

      try {
        const rec = new Ctor();
        rec.lang = lang;
        rec.continuous = useContinuous;
        rec.interimResults = interimResults;

        rec.onstart = () => {
          if (!mountedRef.current) return;
          setListening(true);
          setErrorMessage(null);
        };

        rec.onresult = (evt) => {
          if (!mountedRef.current) return;
          let finalAdd = "";
          let interim = "";
          for (let i = evt.resultIndex; i < evt.results.length; i++) {
            const row = evt.results[i];
            const piece = row?.[0]?.transcript ?? "";
            if (!piece) continue;
            if (row?.isFinal) {
              finalAdd = appendTranscript(finalAdd, piece);
            } else {
              interim = appendTranscript(interim, piece);
            }
          }
          setInterimTranscript(interim);
          if (finalAdd) {
            const nextFull = appendTranscript(transcriptRef.current, finalAdd);
            transcriptRef.current = nextFull;
            setTranscript(nextFull);
            setInterimTranscript("");
            onFinalRef.current?.(finalAdd, nextFull);
            if (!useContinuous) {
              wantListeningRef.current = false;
              setListening(false);
            }
          }
        };

        rec.onerror = (evt) => {
          if (!mountedRef.current) return;
          const mapped = buildSpeechErrorState(evt.error, isPreviewIframe);
          if (mapped.message) {
            setErrorMessage(mapped.message);
          }
          if (mapped.shouldOpenTypedFallback) {
            setShouldFallbackToText(true);
          }
          if (mapped.fatal) {
            wantListeningRef.current = false;
            setListening(false);
            if (evt.error === "not-allowed" || evt.error === "service-not-allowed") {
              setPermissionState("denied");
            }
          }
        };

        rec.onend = () => {
          if (!mountedRef.current) return;
          setInterimTranscript("");
          if (!wantListeningRef.current || !useContinuous) {
            setListening(false);
            return;
          }
          const now = Date.now();
          restartTimestampsRef.current = [
            ...restartTimestampsRef.current.filter((t) => now - t <= 6000),
            now,
          ];
          if (isRestartStorm(restartTimestampsRef.current, now)) {
            wantListeningRef.current = false;
            setListening(false);
            setErrorMessage(STORM_ISSUE.message);
            setShouldFallbackToText(true);
            return;
          }
          try {
            rec.start();
          } catch {
            wantListeningRef.current = false;
            setListening(false);
          }
        };

        recRef.current = rec;
        rec.start();
        return true;
      } catch {
        wantListeningRef.current = false;
        setListening(false);
        setShouldFallbackToText(true);
        setErrorMessage("Could not start microphone. Type your response below instead.");
        return false;
      }
    },
    [continuous, interimResults, lang, isPreviewIframe],
  );

  const start = useCallback(
    async (opts?: { continuous?: boolean }) => {
      const perm = await refreshPermissionState();
      if (perm === "denied") {
        const msg = resolvePermissionGuidance({
          supported: getRecognitionConstructor() !== null,
          permissionState: "denied",
          isPreviewIframe,
        });
        setErrorMessage(msg);
        setShouldFallbackToText(true);
        return false;
      }
      return startSession(opts?.continuous);
    },
    [refreshPermissionState, isPreviewIframe, startSession],
  );

  const retryPermission = useCallback(async () => {
    setErrorMessage(null);
    if (
      typeof navigator !== "undefined" &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === "function"
    ) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        if (mountedRef.current) setPermissionState("granted");
      } catch {
        const perm = await refreshPermissionState();
        if (mountedRef.current) {
          setPermissionState(perm === "unknown" ? "denied" : perm);
          setErrorMessage(
            resolvePermissionGuidance({
              supported: getRecognitionConstructor() !== null,
              permissionState: "denied",
              isPreviewIframe,
            }),
          );
          setShouldFallbackToText(true);
        }
        return false;
      }
    }
    return startSession();
  }, [refreshPermissionState, isPreviewIframe, startSession]);

  const resetTranscript = useCallback((next = "") => {
    transcriptRef.current = next;
    setTranscript(next);
    setInterimTranscript("");
  }, []);

  return {
    supported,
    permissionState,
    isPreviewIframe,
    listening,
    transcript,
    interimTranscript,
    displayTranscript: normalizeCombinedTranscript(transcript, interimTranscript),
    errorMessage,
    permissionGuidance: resolvePermissionGuidance({
      supported,
      permissionState,
      isPreviewIframe,
    }),
    shouldFallbackToText,
    setShouldFallbackToText,
    setTranscript: resetTranscript,
    start,
    stop,
    retryPermission,
  };
}
