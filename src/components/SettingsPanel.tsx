import React, { useRef, useState } from "react";
import {
  AudioWaveform,
  Camera,
  Download,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  Layers,
  Loader2,
  RotateCcw,
  RotateCw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Trash2,
  Volume2,
  Wand2,
  X,
} from "lucide-react";
import RotationSafeSlider from "./RotationSafeSlider";
import PWAInstallButton from "./PWAInstallButton";
import type { ChromaKeySettings, LogoOverlay, TransitionType } from "../utils/timeline";

export interface FilterSettings {
  brightness: number;
  contrast: number;
  saturation: number;
}

export interface TransformSettings {
  rotation: number;
  flipH: boolean;
  flipV: boolean;
}

export interface FadeSettings {
  fadeIn: number;
  fadeOut: number;
}

const FILTER_PRESETS: { id: string; label: string; values: FilterSettings }[] = [
  { id: "normal", label: "Normal", values: { brightness: 100, contrast: 100, saturation: 100 } },
  { id: "bw", label: "B&W", values: { brightness: 105, contrast: 115, saturation: 0 } },
  { id: "vivid", label: "Vivid", values: { brightness: 104, contrast: 112, saturation: 145 } },
  { id: "warm", label: "Warm", values: { brightness: 106, contrast: 104, saturation: 120 } },
  { id: "cool", label: "Cool", values: { brightness: 98, contrast: 108, saturation: 82 } },
];

function formatSec(s: number): string {
  const safe = Math.max(0, Number.isFinite(s) ? s : 0);
  return `${safe.toFixed(1)}s`;
}

interface SettingsPanelProps {
  hasAnyMedia: boolean;
  hasVideo: boolean;
  hasV2: boolean;
  hasA1: boolean;
  hasA2: boolean;
  currentTime: number;
  a1Duration: number;
  a2Duration: number;
  a1TrimStart: number;
  a1TrimEnd: number;
  a2TrimStart: number;
  a2TrimEnd: number;
  v1Volume: number;
  v2Volume: number;
  a1Volume: number;
  a2Volume: number;
  filters: FilterSettings;
  transform: TransformSettings;
  fades: FadeSettings;
  audioFadeIn: number;
  audioFadeOut: number;
  noiseReduce: boolean;
  transitionType: TransitionType;
  transitionDuration: number;
  chromaKey: ChromaKeySettings;
  logoOverlay: LogoOverlay | null;
  isFrozen: boolean;
  isExporting: boolean;
  exportProgress: number;
  exportError: string | null;
  isGeneratingCaptions: boolean;
  captionsError: string | null;
  isCuttingSilence: boolean;
  onVolumeChange: (track: "v1" | "v2" | "a1" | "a2", volume: number) => void;
  onTrimAudioAtPlayhead: (track: "a1" | "a2", edge: "start" | "end") => void;
  onResetAudioTrim: (track: "a1" | "a2") => void;
  onAudioFadeChange: (next: { fadeIn: number; fadeOut: number }) => void;
  onToggleNoiseReduce: () => void;
  onFiltersChange: (next: FilterSettings) => void;
  onRotate90: () => void;
  onToggleFlipH: () => void;
  onToggleFlipV: () => void;
  onToggleFreezeFrame: () => void;
  onCaptureFramePng: () => void;
  onFadesChange: (next: FadeSettings) => void;
  onTransitionChange: (type: TransitionType, duration: number) => void;
  onChromaKeyChange: (next: ChromaKeySettings) => void;
  onUploadLogoClick: () => void;
  onLogoChange: (next: LogoOverlay | null) => void;
  onAutoSilenceCut: () => void;
  onExportVideo: () => void;
  onCancelExport: () => void;
  onGenerateCaptions: (language: "ur-PK" | "en-US") => void;
}

export default function SettingsPanel({
  hasAnyMedia,
  hasVideo,
  hasV2,
  hasA1,
  hasA2,
  currentTime,
  a1Duration,
  a2Duration,
  a1TrimStart,
  a1TrimEnd,
  a2TrimStart,
  a2TrimEnd,
  v1Volume,
  v2Volume,
  a1Volume,
  a2Volume,
  filters,
  transform,
  fades,
  audioFadeIn,
  audioFadeOut,
  noiseReduce,
  transitionType,
  transitionDuration,
  chromaKey,
  logoOverlay,
  isFrozen,
  isExporting,
  exportProgress,
  exportError,
  isGeneratingCaptions,
  captionsError,
  isCuttingSilence,
  onVolumeChange,
  onTrimAudioAtPlayhead,
  onResetAudioTrim,
  onAudioFadeChange,
  onToggleNoiseReduce,
  onFiltersChange,
  onRotate90,
  onToggleFlipH,
  onToggleFlipV,
  onToggleFreezeFrame,
  onCaptureFramePng,
  onFadesChange,
  onTransitionChange,
  onChromaKeyChange,
  onUploadLogoClick,
  onLogoChange,
  onAutoSilenceCut,
  onExportVideo,
  onCancelExport,
  onGenerateCaptions,
}: SettingsPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const didScrollRef = useRef(false);
  const clearDidScrollTimerRef = useRef<number | null>(null);
  const panRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startScrollTop: number;
    isForcedRotated: boolean;
    moved: boolean;
  } | null>(null);

  const [captionLang, setCaptionLang] = useState<"ur-PK" | "en-US">("ur-PK");

  const startScroll = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("[role='slider'], input")) return;
    const el = scrollRef.current;
    if (!el) return;

    if (clearDidScrollTimerRef.current !== null) {
      window.clearTimeout(clearDidScrollTimerRef.current);
      clearDidScrollTimerRef.current = null;
    }
    didScrollRef.current = false;

    panRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startScrollTop: el.scrollTop,
      isForcedRotated: window.matchMedia("(orientation: portrait)").matches,
      moved: false,
    };
  };

  const moveScroll = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    const el = scrollRef.current;
    if (!pan || !el || e.pointerId !== pan.pointerId) return;

    const dxRaw = e.clientX - pan.startX;
    const dyRaw = e.clientY - pan.startY;
    // Rotate(90deg) clockwise: visual +Y = -clientX
    const dyVisual = pan.isForcedRotated ? -dxRaw : dyRaw;

    if (!pan.moved && Math.abs(dyVisual) < 6) return;
    if (!pan.moved) {
      pan.moved = true;
      didScrollRef.current = true;
      try {
        el.setPointerCapture(pan.pointerId);
      } catch {
        // Ignore synthetic capture error
      }
    }

    el.scrollTop = pan.startScrollTop - dyVisual;
  };

  const endScroll = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (!pan || e.pointerId !== pan.pointerId) return;
    if (e.currentTarget.hasPointerCapture(pan.pointerId)) {
      e.currentTarget.releasePointerCapture(pan.pointerId);
    }
    if (pan.moved) {
      didScrollRef.current = true;
      clearDidScrollTimerRef.current = window.setTimeout(() => {
        didScrollRef.current = false;
        clearDidScrollTimerRef.current = null;
      }, 120);
    }
    panRef.current = null;
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (didScrollRef.current) {
      e.preventDefault();
      e.stopPropagation();
      didScrollRef.current = false;
      if (clearDidScrollTimerRef.current !== null) {
        window.clearTimeout(clearDidScrollTimerRef.current);
        clearDidScrollTimerRef.current = null;
      }
    }
  };

  const sectionCard =
    "rounded-lg bg-[#101319] border border-[#222936] p-2.5 flex flex-col gap-2 shrink-0";
  const sectionTitle =
    "text-[10px] font-semibold uppercase tracking-wide text-[#94A3B8] flex items-center gap-1.5";
  const smallBtn =
    "flex items-center justify-center gap-1 px-2 py-1.5 rounded-md bg-[#191F29] hover:bg-[#232B38] border border-[#283141] text-[10px] font-medium text-[#E2E8F0] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed";

  return (
    <aside
      aria-label="Settings panel"
      className="flex-1 min-w-[175px] max-w-[400px] h-full rounded-xl bg-[#14171D] border border-[#242B37] overflow-hidden flex flex-col"
    >
      {/* Header */}
      <div className="h-7 sm:h-8 px-3 border-b border-[#202630] bg-[#12151B] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#E05A33] shrink-0" />
          <span className="text-[11px] sm:text-xs font-semibold text-[#E2E8F0] whitespace-nowrap">
            Settings
          </span>
        </div>
        <PWAInstallButton compact />
      </div>

      {/* Rotation-safe vertically scrollable content */}
      <div
        ref={scrollRef}
        onPointerDown={startScroll}
        onPointerMove={moveScroll}
        onPointerUp={endScroll}
        onPointerCancel={endScroll}
        onClickCapture={handleClickCapture}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-2 pb-4 flex flex-col gap-2 select-none touch-none"
      >
        {/* 1. Export Final Video */}
        <div className={sectionCard}>
          <span className={sectionTitle}>
            <Download className="w-3 h-3 text-[#E05A33]" />
            Export Video
          </span>

          {isExporting ? (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] text-[#CBD5E1]">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="w-3 h-3 animate-spin text-[#E05A33]" />
                  Rendering...
                </span>
                <span className="font-mono-tabular">{exportProgress}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#252B36] overflow-hidden">
                <div
                  className="h-full bg-[#E05A33] transition-all duration-150"
                  style={{ width: `${exportProgress}%` }}
                />
              </div>
              <button
                type="button"
                onClick={onCancelExport}
                className="w-full py-1 rounded-md bg-[#2A1B1D] hover:bg-[#3A2225] border border-[#6E272C] text-[10px] font-medium text-[#FCA5A5] flex items-center justify-center gap-1 cursor-pointer"
              >
                <X className="w-3 h-3" />
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onExportVideo}
              disabled={!hasAnyMedia}
              className="w-full py-1.5 px-2.5 rounded-lg bg-[#E05A33] hover:bg-[#EB6B46] disabled:bg-[#252B36] disabled:text-[#64748B] text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5" />
              Export & Download (.webm)
            </button>
          )}

          {exportError && (
            <p className="text-[10px] text-[#FCA5A5] bg-[#35171A] border border-[#6E272C] rounded px-2 py-1">
              {exportError}
            </p>
          )}
        </div>

        {/* 2. Track Volume Sliders */}
        <div className={sectionCard}>
          <span className={sectionTitle}>
            <Volume2 className="w-3 h-3 text-[#6EE7B7]" />
            Volume
          </span>

          {(
            [
              { id: "v1", label: "V1", val: v1Volume, color: "#7DD3FC", enabled: hasVideo },
              { id: "v2", label: "V2", val: v2Volume, color: "#A78BFA", enabled: hasV2 },
              { id: "a1", label: "A1", val: a1Volume, color: "#34D399", enabled: hasA1 },
              { id: "a2", label: "A2", val: a2Volume, color: "#FBBF24", enabled: hasA2 },
            ] as const
          ).map((row) => (
            <div
              key={row.id}
              className={`flex items-center gap-2 ${row.enabled ? "" : "opacity-45"}`}
            >
              <span className="w-6 font-mono-tabular text-[10px] font-medium text-[#CBD5E1] shrink-0">
                {row.label}
              </span>
              <RotationSafeSlider
                value={Math.round(row.val * 100)}
                min={0}
                max={100}
                step={1}
                accentColor={row.color}
                ariaLabel={`${row.label} volume`}
                onChange={(pct) => onVolumeChange(row.id, pct / 100)}
              />
              <span className="w-8 text-right font-mono-tabular text-[10px] text-[#94A3B8] shrink-0">
                {Math.round(row.val * 100)}%
              </span>
            </div>
          ))}
        </div>

        {/* 3. Audio Trim (A1 & A2) */}
        <div className={sectionCard}>
          <span className={sectionTitle}>
            <Scissors className="w-3 h-3 text-[#FBBF24]" />
            Audio Trim
          </span>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[10px] text-[#94A3B8]">
              <span className="text-[#6EE7B7] font-medium">A1</span>
              <span className="font-mono-tabular">
                {formatSec(a1TrimStart)} – {formatSec(a1TrimEnd || a1Duration)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                disabled={!hasA1}
                onClick={() => onTrimAudioAtPlayhead("a1", "start")}
                className={smallBtn}
              >
                In {formatSec(currentTime)}
              </button>
              <button
                type="button"
                disabled={!hasA1}
                onClick={() => onTrimAudioAtPlayhead("a1", "end")}
                className={smallBtn}
              >
                Out
              </button>
              <button
                type="button"
                disabled={!hasA1}
                onClick={() => onResetAudioTrim("a1")}
                className={smallBtn}
              >
                Reset
              </button>
            </div>
          </div>

          <div className="h-px bg-[#1E2532]" />

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[10px] text-[#94A3B8]">
              <span className="text-[#FBBF24] font-medium">A2</span>
              <span className="font-mono-tabular">
                {formatSec(a2TrimStart)} – {formatSec(a2TrimEnd || a2Duration)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                disabled={!hasA2}
                onClick={() => onTrimAudioAtPlayhead("a2", "start")}
                className={smallBtn}
              >
                In {formatSec(currentTime)}
              </button>
              <button
                type="button"
                disabled={!hasA2}
                onClick={() => onTrimAudioAtPlayhead("a2", "end")}
                className={smallBtn}
              >
                Out
              </button>
              <button
                type="button"
                disabled={!hasA2}
                onClick={() => onResetAudioTrim("a2")}
                className={smallBtn}
              >
                Reset
              </button>
            </div>
          </div>
        </div>

        {/* 4. Filters & Adjustments */}
        <div className={sectionCard}>
          <div className="flex items-center justify-between">
            <span className={sectionTitle}>
              <Sparkles className="w-3 h-3 text-[#FDE047]" />
              Filters
            </span>
            <button
              type="button"
              onClick={() =>
                onFiltersChange({ brightness: 100, contrast: 100, saturation: 100 })
              }
              className="text-[10px] text-[#94A3B8] hover:text-white flex items-center gap-0.5 cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Reset
            </button>
          </div>

          <div className="flex flex-wrap gap-1">
            {FILTER_PRESETS.map((preset) => {
              const isActive =
                filters.brightness === preset.values.brightness &&
                filters.contrast === preset.values.contrast &&
                filters.saturation === preset.values.saturation;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onFiltersChange(preset.values)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[#E05A33]/20 border-[#E05A33] text-[#FDBA74]"
                      : "bg-[#191F29] border-[#283141] text-[#CBD5E1] hover:text-white"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <span className="w-14 text-[10px] text-[#CBD5E1] shrink-0">Brightness</span>
            <RotationSafeSlider
              value={filters.brightness}
              min={50}
              max={150}
              step={1}
              accentColor="#FDE047"
              ariaLabel="Brightness"
              onChange={(brightness) => onFiltersChange({ ...filters, brightness })}
            />
            <span className="w-8 text-right font-mono-tabular text-[10px] text-[#94A3B8] shrink-0">
              {filters.brightness}%
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="w-14 text-[10px] text-[#CBD5E1] shrink-0">Contrast</span>
            <RotationSafeSlider
              value={filters.contrast}
              min={50}
              max={150}
              step={1}
              accentColor="#38BDF8"
              ariaLabel="Contrast"
              onChange={(contrast) => onFiltersChange({ ...filters, contrast })}
            />
            <span className="w-8 text-right font-mono-tabular text-[10px] text-[#94A3B8] shrink-0">
              {filters.contrast}%
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="w-14 text-[10px] text-[#CBD5E1] shrink-0">Saturation</span>
            <RotationSafeSlider
              value={filters.saturation}
              min={0}
              max={200}
              step={1}
              accentColor="#F472B6"
              ariaLabel="Saturation"
              onChange={(saturation) => onFiltersChange({ ...filters, saturation })}
            />
            <span className="w-8 text-right font-mono-tabular text-[10px] text-[#94A3B8] shrink-0">
              {filters.saturation}%
            </span>
          </div>
        </div>

        {/* 5. Rotate / Flip & Freeze Frame */}
        <div className={sectionCard}>
          <span className={sectionTitle}>
            <RotateCw className="w-3 h-3 text-[#7DD3FC]" />
            Transform & Freeze
          </span>

          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={onRotate90}
              disabled={!hasVideo}
              className={smallBtn}
            >
              <RotateCw className="w-3 h-3" />
              {transform.rotation}°
            </button>
            <button
              type="button"
              onClick={onToggleFlipH}
              disabled={!hasVideo}
              className={`${smallBtn} ${
                transform.flipH ? "border-[#38BDF8] text-[#7DD3FC]" : ""
              }`}
            >
              <FlipHorizontal2 className="w-3 h-3" />
              Flip H
            </button>
            <button
              type="button"
              onClick={onToggleFlipV}
              disabled={!hasVideo}
              className={`${smallBtn} ${
                transform.flipV ? "border-[#38BDF8] text-[#7DD3FC]" : ""
              }`}
            >
              <FlipVertical2 className="w-3 h-3" />
              Flip V
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={onToggleFreezeFrame}
              disabled={!hasVideo}
              className={`${smallBtn} ${
                isFrozen ? "border-[#E05A33] text-[#FDBA74] bg-[#E05A33]/15" : ""
              }`}
            >
              {isFrozen ? "Unfreeze" : "Freeze Frame"}
            </button>
            <button
              type="button"
              onClick={onCaptureFramePng}
              disabled={!hasVideo}
              className={smallBtn}
            >
              <Camera className="w-3 h-3" />
              Save Frame
            </button>
          </div>
        </div>

        {/* 6. Fade In / Fade Out */}
        <div className={sectionCard}>
          <span className={sectionTitle}>Fade In / Out</span>

          <div className="flex items-center gap-2">
            <span className="w-14 text-[10px] text-[#CBD5E1] shrink-0">Fade In</span>
            <RotationSafeSlider
              value={fades.fadeIn}
              min={0}
              max={3}
              step={0.1}
              accentColor="#E05A33"
              ariaLabel="Fade in duration"
              onChange={(fadeIn) => onFadesChange({ ...fades, fadeIn })}
            />
            <span className="w-8 text-right font-mono-tabular text-[10px] text-[#94A3B8] shrink-0">
              {fades.fadeIn.toFixed(1)}s
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="w-14 text-[10px] text-[#CBD5E1] shrink-0">Fade Out</span>
            <RotationSafeSlider
              value={fades.fadeOut}
              min={0}
              max={3}
              step={0.1}
              accentColor="#E05A33"
              ariaLabel="Fade out duration"
              onChange={(fadeOut) => onFadesChange({ ...fades, fadeOut })}
            />
            <span className="w-8 text-right font-mono-tabular text-[10px] text-[#94A3B8] shrink-0">
              {fades.fadeOut.toFixed(1)}s
            </span>
          </div>
        </div>

        {/* 7. Auto Captions (Voice -> T1) */}
        <div className={sectionCard}>
          <span className={sectionTitle}>
            <Subtitles className="w-3 h-3 text-[#38BDF8]" />
            Auto Captions (T1)
          </span>

          <div className="flex items-center gap-1 bg-[#0B0D11] border border-[#242B37] rounded-md p-0.5">
            <button
              type="button"
              onClick={() => setCaptionLang("ur-PK")}
              className={`flex-1 py-1 text-[10px] font-medium rounded transition-colors cursor-pointer ${
                captionLang === "ur-PK"
                  ? "bg-[#38BDF8] text-[#082F49]"
                  : "text-[#94A3B8] hover:text-white"
              }`}
            >
              Urdu · اردو
            </button>
            <button
              type="button"
              onClick={() => setCaptionLang("en-US")}
              className={`flex-1 py-1 text-[10px] font-medium rounded transition-colors cursor-pointer ${
                captionLang === "en-US"
                  ? "bg-[#38BDF8] text-[#082F49]"
                  : "text-[#94A3B8] hover:text-white"
              }`}
            >
              English
            </button>
          </div>

          <button
            type="button"
            onClick={() => onGenerateCaptions(captionLang)}
            disabled={isGeneratingCaptions || (!hasA1 && !hasVideo)}
            className="w-full py-1.5 px-2.5 rounded-lg bg-[#122D40] hover:bg-[#193B54] border border-[#1E4B68] text-[#7DD3FC] disabled:opacity-45 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {isGeneratingCaptions ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Creating Captions...
              </>
            ) : (
              <>
                <Subtitles className="w-3.5 h-3.5" />
                Generate Captions
              </>
            )}
          </button>

          {captionsError && (
            <p className="text-[10px] text-[#FCA5A5] bg-[#35171A] border border-[#6E272C] rounded px-2 py-1">
              {captionsError}
            </p>
          )}
        </div>

        {/* 8. Auto Silence Cut */}
        <div className={sectionCard}>
          <span className={sectionTitle}>
            <Wand2 className="w-3 h-3 text-[#C4B5FD]" />
            Auto Silence Cut
          </span>
          <button
            type="button"
            onClick={onAutoSilenceCut}
            disabled={!hasVideo || isCuttingSilence}
            className="w-full py-1.5 px-2.5 rounded-lg bg-[#231B36] hover:bg-[#2F2449] border border-[#4C3A75] text-[#DDD6FE] disabled:opacity-45 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {isCuttingSilence ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Cutting Silence...
              </>
            ) : (
              <>
                <Scissors className="w-3.5 h-3.5" />
                Remove Silent Pauses
              </>
            )}
          </button>
        </div>

        {/* 9. Clip Transitions (V1 splits) */}
        <div className={sectionCard}>
          <span className={sectionTitle}>
            <Layers className="w-3 h-3 text-[#FB923C]" />
            Clip Transitions
          </span>
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                { id: "none", label: "None" },
                { id: "crossfade", label: "Fade" },
                { id: "slide", label: "Slide" },
                { id: "zoom", label: "Zoom" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onTransitionChange(t.id, transitionDuration)}
                className={`py-1 rounded-md text-[10px] font-medium border transition-colors cursor-pointer ${
                  transitionType === t.id
                    ? "bg-[#E05A33]/20 border-[#E05A33] text-[#FDBA74]"
                    : "bg-[#191F29] border-[#283141] text-[#CBD5E1] hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {transitionType !== "none" && (
            <div className="flex items-center gap-2">
              <span className="w-12 text-[10px] text-[#CBD5E1] shrink-0">Speed</span>
              <RotationSafeSlider
                value={transitionDuration}
                min={0.3}
                max={1.2}
                step={0.1}
                accentColor="#FB923C"
                ariaLabel="Transition duration"
                onChange={(dur) => onTransitionChange(transitionType, dur)}
              />
              <span className="w-8 text-right font-mono-tabular text-[10px] text-[#94A3B8] shrink-0">
                {transitionDuration.toFixed(1)}s
              </span>
            </div>
          )}
        </div>

        {/* 10. Audio Fade & Noise Reduce */}
        <div className={sectionCard}>
          <div className="flex items-center justify-between gap-2">
            <span className={sectionTitle}>
              <AudioWaveform className="w-3 h-3 text-[#34D399]" />
              Audio Effects
            </span>
            <button
              type="button"
              onClick={onToggleNoiseReduce}
              aria-pressed={noiseReduce}
              className={`px-2 py-0.5 rounded-md border text-[9px] font-semibold transition-colors cursor-pointer ${
                noiseReduce
                  ? "bg-[#0F2F28] border-[#34D399] text-[#6EE7B7]"
                  : "bg-[#191F29] border-[#283141] text-[#94A3B8]"
              }`}
            >
              {noiseReduce ? "Noise Reduce ON" : "Noise Reduce"}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-14 text-[10px] text-[#CBD5E1] shrink-0">Fade In</span>
            <RotationSafeSlider
              value={audioFadeIn}
              min={0}
              max={3}
              step={0.1}
              accentColor="#34D399"
              ariaLabel="Audio fade in"
              onChange={(fadeIn) => onAudioFadeChange({ fadeIn, fadeOut: audioFadeOut })}
            />
            <span className="w-8 text-right font-mono-tabular text-[10px] text-[#94A3B8] shrink-0">
              {audioFadeIn.toFixed(1)}s
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-14 text-[10px] text-[#CBD5E1] shrink-0">Fade Out</span>
            <RotationSafeSlider
              value={audioFadeOut}
              min={0}
              max={3}
              step={0.1}
              accentColor="#34D399"
              ariaLabel="Audio fade out"
              onChange={(fadeOut) => onAudioFadeChange({ fadeIn: audioFadeIn, fadeOut })}
            />
            <span className="w-8 text-right font-mono-tabular text-[10px] text-[#94A3B8] shrink-0">
              {audioFadeOut.toFixed(1)}s
            </span>
          </div>
        </div>

        {/* 11. Logo / Watermark Overlay */}
        <div className={sectionCard}>
          <span className={sectionTitle}>
            <ImagePlus className="w-3 h-3 text-[#FDE047]" />
            Logo / Watermark
          </span>
          {logoOverlay ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-[#CBD5E1] truncate">{logoOverlay.fileName}</span>
                <button
                  type="button"
                  onClick={() => onLogoChange(null)}
                  className="px-2 py-0.5 rounded bg-[#35171A] border border-[#6E272C] text-[9px] text-[#FCA5A5] flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-2.5 h-2.5" />
                  Remove
                </button>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-12 text-[10px] text-[#CBD5E1] shrink-0">Size</span>
                <RotationSafeSlider
                  value={logoOverlay.size}
                  min={8}
                  max={35}
                  step={1}
                  accentColor="#FDE047"
                  ariaLabel="Logo size"
                  onChange={(size) => onLogoChange({ ...logoOverlay, size })}
                />
                <span className="w-8 text-right font-mono-tabular text-[10px] text-[#94A3B8] shrink-0">
                  {logoOverlay.size}%
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-12 text-[10px] text-[#CBD5E1] shrink-0">Opacity</span>
                <RotationSafeSlider
                  value={Math.round(logoOverlay.opacity * 100)}
                  min={20}
                  max={100}
                  step={1}
                  accentColor="#FDE047"
                  ariaLabel="Logo opacity"
                  onChange={(pct) => onLogoChange({ ...logoOverlay, opacity: pct / 100 })}
                />
                <span className="w-8 text-right font-mono-tabular text-[10px] text-[#94A3B8] shrink-0">
                  {Math.round(logoOverlay.opacity * 100)}%
                </span>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={onUploadLogoClick}
              className="w-full py-1.5 px-2.5 rounded-lg bg-[#191F29] hover:bg-[#232B38] border border-[#283141] text-[11px] font-medium text-[#E2E8F0] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[#FDE047]" />
              Add Logo Image (PNG)
            </button>
          )}
        </div>

        {/* 12. Green Screen (Chroma Key on V2) */}
        <div className={sectionCard}>
          <div className="flex items-center justify-between gap-2">
            <span className={sectionTitle}>Green Screen (V2)</span>
            <button
              type="button"
              disabled={!hasV2}
              onClick={() => onChromaKeyChange({ ...chromaKey, enabled: !chromaKey.enabled })}
              aria-pressed={chromaKey.enabled}
              className={`px-2 py-0.5 rounded-md border text-[9px] font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                chromaKey.enabled
                  ? "bg-[#123320] border-[#22C55E] text-[#86EFAC]"
                  : "bg-[#191F29] border-[#283141] text-[#94A3B8]"
              }`}
            >
              {chromaKey.enabled ? "ON" : "OFF"}
            </button>
          </div>
          {chromaKey.enabled && (
            <>
              <div className="grid grid-cols-2 gap-1">
                {(["green", "blue"] as const).map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => onChromaKeyChange({ ...chromaKey, color: col })}
                    className={`py-1 rounded-md border text-[10px] font-medium capitalize cursor-pointer ${
                      chromaKey.color === col
                        ? col === "green"
                          ? "bg-[#123320] border-[#22C55E] text-[#86EFAC]"
                          : "bg-[#10263F] border-[#3B82F6] text-[#93C5FD]"
                        : "bg-[#191F29] border-[#283141] text-[#CBD5E1]"
                    }`}
                  >
                    {col} Screen
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <span className="w-12 text-[10px] text-[#CBD5E1] shrink-0">Strength</span>
                <RotationSafeSlider
                  value={chromaKey.tolerance}
                  min={15}
                  max={110}
                  step={1}
                  accentColor={chromaKey.color === "green" ? "#22C55E" : "#3B82F6"}
                  ariaLabel="Chroma key strength"
                  onChange={(tolerance) => onChromaKeyChange({ ...chromaKey, tolerance })}
                />
                <span className="w-8 text-right font-mono-tabular text-[10px] text-[#94A3B8] shrink-0">
                  {chromaKey.tolerance}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
