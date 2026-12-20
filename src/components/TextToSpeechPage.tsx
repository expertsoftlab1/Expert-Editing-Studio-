import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  AudioLines,
  Download,
  Loader2,
  Pause,
  Play,
  Send,
  Sparkles,
} from "lucide-react";

export type TtsLanguage = "ur-PK" | "en-US";
export type TtsVoice = "Puck" | "Kore" | "Charon" | "Fenrir" | "Zephyr";

const VOICES: TtsVoice[] = ["Puck", "Kore", "Charon", "Fenrir", "Zephyr"];

interface TextToSpeechPageProps {
  initialText: string;
  initialLanguage: TtsLanguage;
  initialVoice: TtsVoice;
  initialStyle: string;
  onDraftChange: (draft: {
    text: string;
    language: TtsLanguage;
    voice: TtsVoice;
    style: string;
  }) => void;
  onBack: () => void;
  onSendToTimeline: (file: File) => void;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const byteChars = atob(base64);
  const byteNumbers = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteNumbers[i] = byteChars.charCodeAt(i);
  }
  return new Blob([byteNumbers], { type: mimeType });
}

function hasUrduScript(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

export default function TextToSpeechPage({
  initialText,
  initialLanguage,
  initialVoice,
  initialStyle,
  onDraftChange,
  onBack,
  onSendToTimeline,
}: TextToSpeechPageProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const seekBarRef = useRef<HTMLDivElement>(null);
  const isSeekingRef = useRef(false);

  const [text, setText] = useState(initialText);
  const [language, setLanguage] = useState<TtsLanguage>(initialLanguage);
  const [voice, setVoice] = useState<TtsVoice>(initialVoice);
  const [style, setStyle] = useState(initialStyle);

  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [generatedBlob, setGeneratedBlob] = useState<Blob | null>(null);
  const [generatedMeta, setGeneratedMeta] = useState<{
    voice: string;
    language: string;
    fileName: string;
  } | null>(null);

  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    onDraftChange({ text, language, voice, style });
  }, [text, language, voice, style, onDraftChange]);

  useEffect(() => {
    return () => {
      if (generatedUrl) URL.revokeObjectURL(generatedUrl);
    };
  }, [generatedUrl]);

  const handleGenerate = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setError("Please enter some text first.");
      return;
    }

    setIsGenerating(true);
    setError(null);

    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: trimmed,
          language,
          voice,
          style: style.trim(),
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.audioBase64) {
        throw new Error(data?.error || "Failed to generate speech.");
      }

      if (audioRef.current) audioRef.current.pause();
      if (generatedUrl) URL.revokeObjectURL(generatedUrl);

      const mimeType = typeof data.mimeType === "string" ? data.mimeType : "audio/wav";
      const blob = base64ToBlob(data.audioBase64, mimeType);
      const nextUrl = URL.createObjectURL(blob);
      const safeVoice = (data.voice || voice).toLowerCase();
      const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, "");

      setGeneratedBlob(blob);
      setGeneratedUrl(nextUrl);
      setGeneratedMeta({
        voice: data.voice || voice,
        language: data.language || language,
        fileName: `tts_${safeVoice}_${stamp}.wav`,
      });
      setCurrentTime(0);
      setDuration(0);
      setIsPlaying(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate speech.");
    } finally {
      setIsGenerating(false);
    }
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !generatedUrl) return;
    if (el.paused) {
      el.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const seekFromPoint = (clientX: number, clientY: number) => {
    const bar = seekBarRef.current;
    const el = audioRef.current;
    if (!bar || !el || duration <= 0) return;

    const rect = bar.getBoundingClientRect();
    const isForcedRotated = window.matchMedia("(orientation: portrait)").matches;
    const rawRatio = isForcedRotated
      ? (clientY - rect.top) / (rect.height || 1)
      : (clientX - rect.left) / (rect.width || 1);
    const ratio = Math.min(1, Math.max(0, rawRatio));
    const nextTime = ratio * duration;
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleDownload = () => {
    if (!generatedUrl || !generatedMeta) return;
    const a = document.createElement("a");
    a.href = generatedUrl;
    a.download = generatedMeta.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleSendToTimeline = () => {
    if (!generatedBlob || !generatedMeta) return;
    const file = new File([generatedBlob], generatedMeta.fileName, {
      type: generatedBlob.type || "audio/wav",
    });
    onSendToTimeline(file);
  };

  const progressPercent =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const isRtlInput = hasUrduScript(text);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#0E1014]">
      {/* Header */}
      <header className="h-11 sm:h-13 px-3 sm:px-5 border-b border-[#202630] bg-[#11141A] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#CBD5E1] hover:text-white bg-[#1A1F28] hover:bg-[#232A36] border border-[#2A3241] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>
          <span className="h-4 w-px bg-[#252B36] shrink-0" aria-hidden="true" />
          <div className="flex items-center gap-1.5 min-w-0">
            <AudioLines className="w-4 h-4 text-[#E05A33] shrink-0" />
            <h1 className="font-display text-sm sm:text-base font-bold tracking-tight text-[#F1F5F9] whitespace-nowrap truncate">
              Text to Speech
            </h1>
          </div>
        </div>

        {/* Language Toggle */}
        <div
          role="group"
          aria-label="Speech language"
          className="flex items-center bg-[#0B0D11] border border-[#242B37] rounded-lg p-0.5 shrink-0"
        >
          <button
            type="button"
            onClick={() => setLanguage("ur-PK")}
            aria-pressed={language === "ur-PK"}
            className={`px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              language === "ur-PK"
                ? "bg-[#E05A33] text-white"
                : "text-[#94A3B8] hover:text-[#F1F5F9]"
            }`}
          >
            Urdu · اردو
          </button>
          <button
            type="button"
            onClick={() => setLanguage("en-US")}
            aria-pressed={language === "en-US"}
            className={`px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              language === "en-US"
                ? "bg-[#E05A33] text-white"
                : "text-[#94A3B8] hover:text-[#F1F5F9]"
            }`}
          >
            English
          </button>
        </div>
      </header>

      {/* Landscape 2-Column Body */}
      <div className="flex-1 min-h-0 flex flex-row gap-2.5 sm:gap-4 p-2.5 sm:p-4 overflow-hidden">
        {/* Left Column: Script & Voice Controls */}
        <section className="flex-[1.5] min-w-0 min-h-0 rounded-xl bg-[#14171D] border border-[#242B37] flex flex-col overflow-hidden">
          <div className="px-3 py-1.5 sm:px-4 sm:py-2 border-b border-[#202630] bg-[#12151B] flex items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] sm:text-xs font-medium text-[#E2E8F0]">
              Script
            </span>
            <span className="font-mono-tabular text-[10px] sm:text-[11px] text-[#64748B]">
              {text.length} / 4000
            </span>
          </div>

          <div className="flex-1 min-h-0 p-2.5 sm:p-3 flex flex-col gap-2 overflow-y-auto">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, 4000))}
              dir={isRtlInput ? "rtl" : "ltr"}
              placeholder={
                language === "ur-PK"
                  ? "Yahan apna Urdu ya Roman Urdu text likhein..."
                  : "Enter your English script here..."
              }
              className={`flex-1 min-h-[76px] w-full resize-none rounded-lg bg-[#0B0D11] border border-[#242B37] focus:border-[#E05A33] focus:outline-none px-3 py-2 text-xs sm:text-sm text-[#F1F5F9] placeholder-[#475569] ${
                isRtlInput ? "font-urdu text-base leading-loose" : "leading-relaxed"
              }`}
            />

            {/* Voice & Style Row */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-[10px] sm:text-[11px] text-[#94A3B8] mr-1">
                  Voice
                </span>
                {VOICES.map((v) => {
                  const active = voice === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setVoice(v)}
                      aria-pressed={active}
                      className={`px-2 py-0.5 text-[10px] sm:text-[11px] font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? "bg-[#E05A33]/15 border-[#E05A33] text-[#FDBA74]"
                          : "bg-[#0F1217] border-[#252B36] text-[#94A3B8] hover:text-[#F1F5F9]"
                      }`}
                    >
                      {v}
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                value={style}
                onChange={(e) => setStyle(e.target.value.slice(0, 160))}
                placeholder="Tone (e.g. Clear narrator)"
                className="flex-1 min-w-[130px] rounded-md bg-[#0B0D11] border border-[#242B37] focus:border-[#E05A33] focus:outline-none px-2.5 py-1 text-[11px] text-[#F1F5F9] placeholder-[#475569]"
              />
            </div>

            {error && (
              <p className="px-2.5 py-1.5 rounded-md bg-[#3B181B] border border-[#6E272C] text-[11px] text-[#FCA5A5] shrink-0">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating || !text.trim()}
              className="w-full py-2 rounded-lg bg-[#E05A33] hover:bg-[#EB6B46] disabled:bg-[#252B36] disabled:text-[#64748B] text-white text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating Speech...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Generate Speech
                </>
              )}
            </button>
          </div>
        </section>

        {/* Right Column: Generated Audio Preview & Actions */}
        <section className="flex-1 min-w-[210px] min-h-0 rounded-xl bg-[#14171D] border border-[#242B37] flex flex-col overflow-hidden">
          <div className="px-3 py-1.5 sm:px-4 sm:py-2 border-b border-[#202630] bg-[#12151B] flex items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] sm:text-xs font-medium text-[#E2E8F0]">
              Generated Audio
            </span>
            {generatedMeta && (
              <span className="text-[10px] sm:text-[11px] text-[#6EE7B7] whitespace-nowrap">
                {generatedMeta.voice}
              </span>
            )}
          </div>

          <div className="flex-1 min-h-0 p-3 flex flex-col items-center justify-center gap-3 overflow-y-auto">
            {generatedUrl && (
              <audio
                ref={audioRef}
                src={generatedUrl}
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  setDuration(Number.isFinite(d) ? d : 0);
                }}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onEnded={() => setIsPlaying(false)}
                className="hidden"
              />
            )}

            {generatedUrl && generatedMeta ? (
              <div className="w-full flex flex-col gap-3">
                <div className="rounded-lg bg-[#0B0D11] border border-[#242B37] p-3 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className="text-[11px] font-medium text-[#E2E8F0] truncate">
                      {generatedMeta.fileName}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#94A3B8] shrink-0">
                      {formatTime(duration)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={togglePlay}
                      aria-label={isPlaying ? "Pause speech" : "Play speech"}
                      className="w-8 h-8 rounded-lg bg-[#10B981] hover:bg-[#34D399] text-[#052E16] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    >
                      {isPlaying ? (
                        <Pause className="w-4 h-4" />
                      ) : (
                        <Play className="w-4 h-4 ml-0.5" />
                      )}
                    </button>

                    <span className="font-mono-tabular text-[10px] text-[#CBD5E1] w-9 shrink-0">
                      {formatTime(currentTime)}
                    </span>

                    <div
                      ref={seekBarRef}
                      role="slider"
                      tabIndex={0}
                      aria-label="Generated audio progress"
                      aria-valuemin={0}
                      aria-valuemax={Math.round(duration)}
                      aria-valuenow={Math.round(currentTime)}
                      onPointerDown={(e) => {
                        isSeekingRef.current = true;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        seekFromPoint(e.clientX, e.clientY);
                      }}
                      onPointerMove={(e) => {
                        if (!isSeekingRef.current) return;
                        seekFromPoint(e.clientX, e.clientY);
                      }}
                      onPointerUp={(e) => {
                        if (!isSeekingRef.current) return;
                        isSeekingRef.current = false;
                        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        }
                      }}
                      onPointerCancel={() => {
                        isSeekingRef.current = false;
                      }}
                      className="relative flex-1 h-6 flex items-center cursor-pointer touch-none select-none"
                    >
                      <div className="w-full h-1.5 rounded-full bg-[#252B36] overflow-hidden">
                        <div
                          className="h-full bg-[#10B981] rounded-full"
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                      <div
                        className="absolute w-3 h-3 rounded-full bg-[#F1F5F9] border-2 border-[#0B0D11] -translate-x-1/2 pointer-events-none"
                        style={{ left: `${progressPercent}%` }}
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSendToTimeline}
                  className="w-full py-2 px-3 rounded-lg bg-[#122620] hover:bg-[#19352D] border border-[#1E5643] text-[#6EE7B7] text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send to Timeline (A1)
                </button>

                <button
                  type="button"
                  onClick={handleDownload}
                  className="w-full py-2 px-3 rounded-lg bg-[#1A1F28] hover:bg-[#232A36] border border-[#2A3241] text-[#E2E8F0] text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download WAV
                </button>
              </div>
            ) : (
              <div className="text-center px-3">
                <div className="w-10 h-10 rounded-xl bg-[#1A1F28] border border-[#2A3241] flex items-center justify-center mx-auto mb-2.5">
                  <AudioLines className="w-5 h-5 text-[#64748B]" />
                </div>
                <p className="text-xs font-medium text-[#CBD5E1] mb-1">
                  Ready to generate
                </p>
                <p className="text-[10px] sm:text-[11px] text-[#64748B]">
                  {language === "ur-PK" ? "Urdu" : "English"} · Voice: {voice}
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
