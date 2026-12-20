import React, { useMemo, useRef, useState } from "react";
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  AudioLines,
  Film,
  Layers,
  Minus,
  Music2,
  Pause,
  Play,
  Plus,
  Redo2,
  Scissors,
  Smile,
  Trash2,
  Type,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  buildTimelineLayout,
  MIN_SEGMENT_DURATION,
  type StickerClip,
  type TextClip,
  type VideoSegment,
} from "../utils/timeline";

interface TimelinePanelProps {
  videoUrl: string | null;
  fileName: string;
  sourceVideoDuration: number;
  videoSegments: VideoSegment[];
  selectedSegmentId: string | null;
  v2Url: string | null;
  v2FileName: string;
  v2Duration: number;
  isV2Muted: boolean;
  stickers: StickerClip[];
  selectedStickerId: string | null;
  textClips: TextClip[];
  selectedTextId: string | null;
  audioUrl: string | null;
  audioFileName: string;
  audioDuration: number;
  audioPeaks: number[];
  isAudioMuted: boolean;
  audio2Url: string | null;
  audio2FileName: string;
  audio2Duration: number;
  audio2Peaks: number[];
  isAudio2Muted: boolean;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  isVideoMuted: boolean;
  zoom: number;
  canSplit: boolean;
  canTrimStart: boolean;
  canTrimEnd: boolean;
  canDelete: boolean;
  canUndo: boolean;
  canRedo: boolean;
  selectedSpeed: number;
  onSeek: (time: number) => void;
  onSelectSegment: (segmentId: string) => void;
  onTrimSegmentEdge: (
    segmentId: string,
    edge: "start" | "end",
    newSourceTime: number,
    commitUndo: boolean
  ) => void;
  onSplit: () => void;
  onTrimStart: () => void;
  onTrimEnd: () => void;
  onDeleteSegment: () => void;
  onCycleSpeed: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onTogglePlay: () => void;
  onToggleVideoMute: () => void;
  onToggleV2Mute: () => void;
  onToggleAudioMute: () => void;
  onToggleAudio2Mute: () => void;
  onUploadV2Click: () => void;
  onDropV2: (file: File) => void;
  onRemoveV2: () => void;
  onOpenStickerPicker: () => void;
  onSelectSticker: (id: string) => void;
  onTrimStickerEdge: (
    id: string,
    edge: "start" | "end",
    nextTime: number
  ) => void;
  onRemoveSticker: (id: string) => void;
  onOpenTextEditor: (clip?: TextClip) => void;
  onSelectText: (id: string) => void;
  onTrimTextEdge: (
    id: string,
    edge: "start" | "end",
    nextTime: number
  ) => void;
  onRemoveText: (id: string) => void;
  onUploadAudioClick: () => void;
  onDropAudio: (file: File) => void;
  onRemoveAudio: () => void;
  onUploadAudio2Click: () => void;
  onDropAudio2: (file: File) => void;
  onRemoveAudio2: () => void;
  onZoomChange: (zoom: number) => void;
  onVideoLongPress?: () => void;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getTickStep(totalSeconds: number, zoom: number): number {
  const effective = totalSeconds / Math.max(1, zoom);
  if (effective <= 10) return 2;
  if (effective <= 20) return 4;
  if (effective <= 35) return 5;
  if (effective <= 90) return 10;
  if (effective <= 180) return 15;
  if (effective <= 360) return 30;
  return 60;
}

function getVisualDelta(
  dxRaw: number,
  dyRaw: number,
  isForcedRotated: boolean
): { dx: number; dy: number } {
  if (isForcedRotated) {
    // 90deg clockwise: visual +X = +clientY, visual +Y = -clientX
    return { dx: dyRaw, dy: -dxRaw };
  }
  return { dx: dxRaw, dy: dyRaw };
}

const ROW_HEIGHT = "h-7 sm:h-9";

export default function TimelinePanel({
  videoUrl,
  fileName,
  sourceVideoDuration,
  videoSegments,
  selectedSegmentId,
  v2Url,
  v2FileName,
  v2Duration,
  isV2Muted,
  stickers,
  selectedStickerId,
  textClips,
  selectedTextId,
  audioUrl,
  audioFileName,
  audioDuration,
  audioPeaks,
  isAudioMuted,
  audio2Url,
  audio2FileName,
  audio2Duration,
  audio2Peaks,
  isAudio2Muted,
  duration,
  currentTime,
  isPlaying,
  isVideoMuted,
  zoom,
  canSplit,
  canTrimStart,
  canTrimEnd,
  canDelete,
  canUndo,
  canRedo,
  selectedSpeed,
  onSeek,
  onSelectSegment,
  onTrimSegmentEdge,
  onSplit,
  onTrimStart,
  onTrimEnd,
  onDeleteSegment,
  onCycleSpeed,
  onUndo,
  onRedo,
  onTogglePlay,
  onToggleVideoMute,
  onToggleV2Mute,
  onToggleAudioMute,
  onToggleAudio2Mute,
  onUploadV2Click,
  onDropV2,
  onRemoveV2,
  onOpenStickerPicker,
  onSelectSticker,
  onTrimStickerEdge,
  onRemoveSticker,
  onOpenTextEditor,
  onSelectText,
  onTrimTextEdge,
  onRemoveText,
  onUploadAudioClick,
  onDropAudio,
  onRemoveAudio,
  onUploadAudio2Click,
  onDropAudio2,
  onRemoveAudio2,
  onZoomChange,
  onVideoLongPress,
}: TimelinePanelProps) {
  const verticalScrollRef = useRef<HTMLDivElement>(null);
  const horizontalScrollRef = useRef<HTMLDivElement>(null);
  const trackContentRef = useRef<HTMLDivElement>(null);

  const isRulerScrubbingRef = useRef(false);
  const didPanScrollRef = useRef(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);

  const panStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startScrollTop: number;
    startScrollLeft: number;
    isForcedRotated: boolean;
    mode: "pending" | "scroll-y" | "scroll-x" | "scrub";
    source: "gutter" | "tracks";
  } | null>(null);

  const trimDragRef = useRef<{
    segmentId: string;
    edge: "start" | "end";
    startX: number;
    startY: number;
    initialSourceStart: number;
    initialSourceEnd: number;
    speed: number;
    trackPixels: number;
    displayDuration: number;
  } | null>(null);

  const stickerTrimDragRef = useRef<{
    id: string;
    edge: "start" | "end";
    startX: number;
    startY: number;
    initialStart: number;
    initialEnd: number;
    trackPixels: number;
    displayDuration: number;
  } | null>(null);

  const textTrimDragRef = useRef<{
    id: string;
    edge: "start" | "end";
    startX: number;
    startY: number;
    initialStart: number;
    initialEnd: number;
    trackPixels: number;
    displayDuration: number;
  } | null>(null);

  const [dragLane, setDragLane] = useState<"v2" | "a1" | "a2" | null>(null);

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  const hasMedia = Boolean(
    videoUrl || v2Url || audioUrl || audio2Url || stickers.length > 0 || textClips.length > 0
  );
  const displayDuration = duration > 0 ? duration : 30;
  const playheadPercent =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const layout = useMemo(
    () => buildTimelineLayout(videoSegments),
    [videoSegments]
  );

  const v2ClipWidth =
    v2Url && v2Duration > 0 && displayDuration > 0
      ? Math.min(100, Math.max(2, (v2Duration / displayDuration) * 100))
      : 100;

  const audioClipWidth =
    audioUrl && audioDuration > 0 && displayDuration > 0
      ? Math.min(100, Math.max(2, (audioDuration / displayDuration) * 100))
      : 100;

  const audio2ClipWidth =
    audio2Url && audio2Duration > 0 && displayDuration > 0
      ? Math.min(100, Math.max(2, (audio2Duration / displayDuration) * 100))
      : 100;

  const ticks = useMemo(() => {
    const step = getTickStep(displayDuration, zoom);
    const items: number[] = [];
    for (let t = 0; t <= displayDuration; t += step) {
      items.push(t);
    }
    const last = items[items.length - 1] ?? 0;
    const gapPct = ((displayDuration - last) / displayDuration) * 100;
    if (gapPct > 12) {
      items.push(displayDuration);
    }
    return items;
  }, [displayDuration, zoom]);

  const scrubFromClientPoint = (clientX: number, clientY: number) => {
    const content = trackContentRef.current;
    if (!content || !hasMedia || duration <= 0) return;

    const rect = content.getBoundingClientRect();
    const isForcedRotated = window.matchMedia("(orientation: portrait)").matches;
    const rawRatio = isForcedRotated
      ? (clientY - rect.top) / (rect.height || 1)
      : (clientX - rect.left) / (rect.width || 1);
    const ratio = Math.min(1, Math.max(0, rawRatio));
    onSeek(ratio * duration);
  };

  // Dedicated Time Ruler scrubbing
  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!hasMedia || duration <= 0) return;
    isRulerScrubbingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubFromClientPoint(e.clientX, e.clientY);
  };

  const handleRulerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isRulerScrubbingRef.current) return;
    e.stopPropagation();
    scrubFromClientPoint(e.clientX, e.clientY);
  };

  const handleRulerPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isRulerScrubbingRef.current) return;
    e.stopPropagation();
    isRulerScrubbingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // Rotation-safe pan/scroll on gutter & tracks
  const startPan = (
    e: React.PointerEvent<HTMLDivElement>,
    source: "gutter" | "tracks"
  ) => {
    if (
      trimDragRef.current ||
      stickerTrimDragRef.current ||
      textTrimDragRef.current ||
      isRulerScrubbingRef.current
    ) {
      return;
    }
    const vEl = verticalScrollRef.current;
    const hEl = horizontalScrollRef.current;
    didPanScrollRef.current = false;
    panStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startScrollTop: vEl ? vEl.scrollTop : 0,
      startScrollLeft: hEl ? hEl.scrollLeft : 0,
      isForcedRotated: window.matchMedia("(orientation: portrait)").matches,
      mode: source === "gutter" ? "scroll-y" : "pending",
      source,
    };
    if (source === "gutter") {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures
      }
    }
  };

  const movePan = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panStateRef.current;
    if (longPressStartRef.current) {
      const dxRaw = Math.abs(e.clientX - longPressStartRef.current.x);
      const dyRaw = Math.abs(e.clientY - longPressStartRef.current.y);
      if (dxRaw > 8 || dyRaw > 8) {
        cancelLongPress();
      }
    }

    if (
      !pan ||
      trimDragRef.current ||
      stickerTrimDragRef.current ||
      textTrimDragRef.current ||
      isRulerScrubbingRef.current
    ) {
      return;
    }

    const { dx, dy } = getVisualDelta(
      e.clientX - pan.startX,
      e.clientY - pan.startY,
      pan.isForcedRotated
    );

    if (pan.mode === "pending") {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      cancelLongPress();

      if (Math.abs(dy) >= Math.abs(dx)) {
        pan.mode = "scroll-y";
      } else if (zoom > 1) {
        pan.mode = "scroll-x";
      } else if (hasMedia && duration > 0) {
        pan.mode = "scrub";
      } else {
        pan.mode = "scroll-y";
      }

      if (trackContentRef.current && pan.source === "tracks") {
        try {
          trackContentRef.current.setPointerCapture(pan.pointerId);
        } catch {
          // Ignore capture failures on synthetic events
        }
      }
    }

    if (pan.mode === "scroll-y" && verticalScrollRef.current) {
      didPanScrollRef.current = true;
      verticalScrollRef.current.scrollTop = pan.startScrollTop - dy;
    } else if (pan.mode === "scroll-x" && horizontalScrollRef.current) {
      didPanScrollRef.current = true;
      horizontalScrollRef.current.scrollLeft = pan.startScrollLeft - dx;
    } else if (pan.mode === "scrub") {
      didPanScrollRef.current = true;
      scrubFromClientPoint(e.clientX, e.clientY);
    }
  };

  const endPan = (e: React.PointerEvent<HTMLDivElement>) => {
    cancelLongPress();
    const pan = panStateRef.current;
    if (!pan) return;

    // Short tap on track area seeks the playhead
    if (pan.source === "tracks" && pan.mode === "pending" && hasMedia && duration > 0) {
      scrubFromClientPoint(e.clientX, e.clientY);
    }

    if (e.currentTarget.hasPointerCapture(pan.pointerId)) {
      e.currentTarget.releasePointerCapture(pan.pointerId);
    }
    panStateRef.current = null;
  };

  const startTrimDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    segment: VideoSegment,
    edge: "start" | "end"
  ) => {
    e.stopPropagation();
    cancelLongPress();
    panStateRef.current = null;
    const content = trackContentRef.current;
    if (!content || displayDuration <= 0) return;

    const rect = content.getBoundingClientRect();
    const isForcedRotated = window.matchMedia("(orientation: portrait)").matches;
    const trackPixels = Math.max(1, isForcedRotated ? rect.height : rect.width);

    trimDragRef.current = {
      segmentId: segment.id,
      edge,
      startX: e.clientX,
      startY: e.clientY,
      initialSourceStart: segment.sourceStart,
      initialSourceEnd: segment.sourceEnd,
      speed: segment.speed || 1,
      trackPixels,
      displayDuration,
    };

    onSelectSegment(segment.id);
    e.currentTarget.setPointerCapture(e.pointerId);
    onTrimSegmentEdge(
      segment.id,
      edge,
      edge === "start" ? segment.sourceStart : segment.sourceEnd,
      true
    );
  };

  const moveTrimDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = trimDragRef.current;
    if (!drag) return;
    e.stopPropagation();

    const isForcedRotated = window.matchMedia("(orientation: portrait)").matches;
    const deltaPx = isForcedRotated
      ? e.clientY - drag.startY
      : e.clientX - drag.startX;
    const deltaTimelineSec = (deltaPx / drag.trackPixels) * drag.displayDuration;
    const deltaSourceSec = deltaTimelineSec * drag.speed;

    if (drag.edge === "start") {
      const nextStart = Math.max(
        0,
        Math.min(
          drag.initialSourceEnd - MIN_SEGMENT_DURATION,
          drag.initialSourceStart + deltaSourceSec
        )
      );
      onTrimSegmentEdge(drag.segmentId, "start", nextStart, false);
    } else {
      const maxEnd =
        sourceVideoDuration > 0 ? sourceVideoDuration : drag.initialSourceEnd;
      const nextEnd = Math.min(
        maxEnd,
        Math.max(
          drag.initialSourceStart + MIN_SEGMENT_DURATION,
          drag.initialSourceEnd + deltaSourceSec
        )
      );
      onTrimSegmentEdge(drag.segmentId, "end", nextEnd, false);
    }
  };

  const endTrimDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!trimDragRef.current) return;
    e.stopPropagation();
    trimDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const startStickerTrimDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    sticker: StickerClip,
    edge: "start" | "end"
  ) => {
    e.stopPropagation();
    panStateRef.current = null;
    const content = trackContentRef.current;
    if (!content || displayDuration <= 0) return;

    const rect = content.getBoundingClientRect();
    const isForcedRotated = window.matchMedia("(orientation: portrait)").matches;
    const trackPixels = Math.max(1, isForcedRotated ? rect.height : rect.width);

    stickerTrimDragRef.current = {
      id: sticker.id,
      edge,
      startX: e.clientX,
      startY: e.clientY,
      initialStart: sticker.startTime,
      initialEnd: sticker.endTime,
      trackPixels,
      displayDuration,
    };
    onSelectSticker(sticker.id);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveStickerTrimDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = stickerTrimDragRef.current;
    if (!drag) return;
    e.stopPropagation();

    const isForcedRotated = window.matchMedia("(orientation: portrait)").matches;
    const deltaPx = isForcedRotated
      ? e.clientY - drag.startY
      : e.clientX - drag.startX;
    const deltaSec = (deltaPx / drag.trackPixels) * drag.displayDuration;

    if (drag.edge === "start") {
      const next = Math.max(0, Math.min(drag.initialEnd - 0.3, drag.initialStart + deltaSec));
      onTrimStickerEdge(drag.id, "start", next);
    } else {
      const next = Math.max(drag.initialStart + 0.3, drag.initialEnd + deltaSec);
      onTrimStickerEdge(drag.id, "end", next);
    }
  };

  const endStickerTrimDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!stickerTrimDragRef.current) return;
    e.stopPropagation();
    stickerTrimDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const startTextTrimDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    clip: TextClip,
    edge: "start" | "end"
  ) => {
    e.stopPropagation();
    panStateRef.current = null;
    const content = trackContentRef.current;
    if (!content || displayDuration <= 0) return;

    const rect = content.getBoundingClientRect();
    const isForcedRotated = window.matchMedia("(orientation: portrait)").matches;
    const trackPixels = Math.max(1, isForcedRotated ? rect.height : rect.width);

    textTrimDragRef.current = {
      id: clip.id,
      edge,
      startX: e.clientX,
      startY: e.clientY,
      initialStart: clip.startTime,
      initialEnd: clip.endTime,
      trackPixels,
      displayDuration,
    };
    onSelectText(clip.id);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveTextTrimDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = textTrimDragRef.current;
    if (!drag) return;
    e.stopPropagation();

    const isForcedRotated = window.matchMedia("(orientation: portrait)").matches;
    const deltaPx = isForcedRotated
      ? e.clientY - drag.startY
      : e.clientX - drag.startX;
    const deltaSec = (deltaPx / drag.trackPixels) * drag.displayDuration;

    if (drag.edge === "start") {
      const next = Math.max(0, Math.min(drag.initialEnd - 0.3, drag.initialStart + deltaSec));
      onTrimTextEdge(drag.id, "start", next);
    } else {
      const next = Math.max(drag.initialStart + 0.3, drag.initialEnd + deltaSec);
      onTrimTextEdge(drag.id, "end", next);
    }
  };

  const endTextTrimDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!textTrimDragRef.current) return;
    e.stopPropagation();
    textTrimDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!hasMedia || duration <= 0) return;
    if (e.key === "ArrowRight") {
      onSeek(Math.min(duration, currentTime + 5));
    } else if (e.key === "ArrowLeft") {
      onSeek(Math.max(0, currentTime - 5));
    } else if (e.key === " ") {
      e.preventDefault();
      onTogglePlay();
    }
  };

  const trackWidthStyle = zoom > 1 ? { width: `${zoom * 100}%` } : { width: "100%" };
  const toolBtnClass =
    "flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-md text-[10px] sm:text-[11px] font-medium text-[#CBD5E1] hover:text-white hover:bg-[#1E2532] disabled:text-[#3E4756] disabled:hover:bg-transparent transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap";

  return (
    <section
      aria-label="Timeline"
      className="h-[152px] sm:h-[192px] w-full shrink-0 border-t border-[#242B37] bg-[#12151B] flex flex-col overflow-hidden"
    >
      {/* Timeline & Editing Toolbar */}
      <div className="h-8 sm:h-9 px-2.5 sm:px-3.5 border-b border-[#202630] flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!hasMedia}
            aria-label={isPlaying ? "Pause" : "Play"}
            className="w-6 h-6 rounded-md bg-[#E05A33] hover:bg-[#EB6B46] disabled:bg-[#252B36] disabled:text-[#64748B] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {isPlaying ? (
              <Pause className="w-3 h-3" />
            ) : (
              <Play className="w-3 h-3 ml-0.5" />
            )}
          </button>

          <span className="font-mono-tabular text-[10px] sm:text-xs text-[#94A3B8] whitespace-nowrap px-1">
            {formatTime(currentTime)}
            <span className="text-[#475569] mx-0.5">/</span>
            {formatTime(duration)}
          </span>

          <span className="h-3.5 w-px bg-[#252B36] mx-0.5 shrink-0" aria-hidden="true" />

          <button
            type="button"
            onClick={onSplit}
            disabled={!canSplit}
            title="Split clip at playhead"
            aria-label="Split clip at playhead"
            className={toolBtnClass}
          >
            <Scissors className="w-3.5 h-3.5 text-[#FDBA74]" />
            <span className="hidden md:inline">Split</span>
          </button>

          <button
            type="button"
            onClick={onTrimStart}
            disabled={!canTrimStart}
            title="Trim start to playhead"
            aria-label="Trim start to playhead"
            className={toolBtnClass}
          >
            <ArrowLeftToLine className="w-3.5 h-3.5 text-[#7DD3FC]" />
            <span className="hidden md:inline">Trim In</span>
          </button>

          <button
            type="button"
            onClick={onTrimEnd}
            disabled={!canTrimEnd}
            title="Trim end to playhead"
            aria-label="Trim end to playhead"
            className={toolBtnClass}
          >
            <ArrowRightToLine className="w-3.5 h-3.5 text-[#7DD3FC]" />
            <span className="hidden md:inline">Trim Out</span>
          </button>

          <button
            type="button"
            onClick={onDeleteSegment}
            disabled={!canDelete}
            title="Delete selected clip"
            aria-label="Delete selected clip"
            className={toolBtnClass}
          >
            <Trash2 className="w-3.5 h-3.5 text-[#FCA5A5]" />
            <span className="hidden lg:inline">Delete</span>
          </button>

          <button
            type="button"
            onClick={onCycleSpeed}
            disabled={!videoUrl || videoSegments.length === 0}
            title="Change clip speed"
            aria-label={`Clip speed ${selectedSpeed}x`}
            className="px-1.5 py-0.5 rounded-md border border-[#252B36] hover:border-[#3A4356] font-mono-tabular text-[10px] sm:text-[11px] font-medium text-[#CBD5E1] hover:text-white disabled:text-[#3E4756] disabled:border-[#1E232C] transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            {selectedSpeed}×
          </button>

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo last edit"
            aria-label="Undo last edit"
            className={toolBtnClass}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo edit"
            aria-label="Redo edit"
            className={toolBtnClass}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onOpenTextEditor()}
            title="Add text"
            aria-label="Add text"
            className={toolBtnClass}
          >
            <Type className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span className="hidden sm:inline">Text</span>
          </button>

          <button
            type="button"
            onClick={onOpenStickerPicker}
            title="Add sticker"
            aria-label="Add sticker"
            className={toolBtnClass}
          >
            <Smile className="w-3.5 h-3.5 text-[#FDE047]" />
            <span className="hidden sm:inline">Sticker</span>
          </button>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => onZoomChange(Math.max(1, Number((zoom - 0.5).toFixed(1))))}
            disabled={zoom <= 1}
            aria-label="Zoom out timeline"
            className="p-1 text-[#94A3B8] hover:text-white disabled:text-[#3E4756] rounded transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono-tabular text-[10px] sm:text-[11px] text-[#94A3B8] w-7 text-center">
            {zoom.toFixed(1).replace(/\.0$/, "")}×
          </span>
          <button
            type="button"
            onClick={() => onZoomChange(Math.min(4, Number((zoom + 0.5).toFixed(1))))}
            disabled={zoom >= 4}
            aria-label="Zoom in timeline"
            className="p-1 text-[#94A3B8] hover:text-white disabled:text-[#3E4756] rounded transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Vertically Scrollable Multi-Track Body (V2, V1, S1, A1, A2) */}
      <div
        ref={verticalScrollRef}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-row items-stretch"
      >
        {/* Track Label Gutter — also swipeable vertically */}
        <div
          onPointerDown={(e) => startPan(e, "gutter")}
          onPointerMove={movePan}
          onPointerUp={endPan}
          onPointerCancel={endPan}
          className="w-[58px] sm:w-[76px] shrink-0 border-r border-[#202630] bg-[#101318] flex flex-col self-start touch-none select-none"
        >
          <div className="h-5 sm:h-6 border-b border-[#1D222C] shrink-0" />

          {/* V2 */}
          <div className={`${ROW_HEIGHT} px-1.5 sm:px-2 flex items-center justify-between gap-1 border-b border-[#1D222C] shrink-0`}>
            <div className="flex items-center gap-1 text-[#A78BFA]">
              <Layers className="w-3 h-3 shrink-0" />
              <span className="text-[10px] font-medium uppercase tracking-wide text-[#94A3B8]">
                V2
              </span>
            </div>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onToggleV2Mute}
              disabled={!v2Url}
              aria-label={isV2Muted ? "Unmute overlay video" : "Mute overlay video"}
              className="p-0.5 text-[#94A3B8] hover:text-white disabled:text-[#3E4756] transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {isV2Muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            </button>
          </div>

          {/* V1 */}
          <div className={`${ROW_HEIGHT} px-1.5 sm:px-2 flex items-center justify-between gap-1 border-b border-[#1D222C] shrink-0`}>
            <div className="flex items-center gap-1 text-[#7DD3FC]">
              <Film className="w-3 h-3 shrink-0" />
              <span className="text-[10px] font-medium uppercase tracking-wide text-[#94A3B8]">
                V1
              </span>
            </div>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onToggleVideoMute}
              disabled={!videoUrl}
              aria-label={isVideoMuted ? "Unmute video audio" : "Mute video audio"}
              className="p-0.5 text-[#94A3B8] hover:text-white disabled:text-[#3E4756] transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {isVideoMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            </button>
          </div>

          {/* T1 (Text) */}
          <div className={`${ROW_HEIGHT} px-1.5 sm:px-2 flex items-center justify-between gap-1 border-b border-[#1D222C] shrink-0`}>
            <div className="flex items-center gap-1 text-[#38BDF8]">
              <Type className="w-3 h-3 shrink-0" />
              <span className="text-[10px] font-medium uppercase tracking-wide text-[#94A3B8]">
                T1
              </span>
            </div>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onOpenTextEditor()}
              aria-label="Add text to T1"
              className="p-0.5 text-[#94A3B8] hover:text-[#38BDF8] transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {/* S1 (Stickers) */}
          <div className={`${ROW_HEIGHT} px-1.5 sm:px-2 flex items-center justify-between gap-1 border-b border-[#1D222C] shrink-0`}>
            <div className="flex items-center gap-1 text-[#FDE047]">
              <Smile className="w-3 h-3 shrink-0" />
              <span className="text-[10px] font-medium uppercase tracking-wide text-[#94A3B8]">
                S1
              </span>
            </div>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onOpenStickerPicker}
              aria-label="Add sticker to S1"
              className="p-0.5 text-[#94A3B8] hover:text-[#FDE047] transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {/* A1 */}
          <div className={`${ROW_HEIGHT} px-1.5 sm:px-2 flex items-center justify-between gap-1 border-b border-[#1D222C] shrink-0`}>
            <div className="flex items-center gap-1 text-[#6EE7B7]">
              <AudioLines className="w-3 h-3 shrink-0" />
              <span className="text-[10px] font-medium uppercase tracking-wide text-[#94A3B8]">
                A1
              </span>
            </div>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onToggleAudioMute}
              disabled={!audioUrl}
              aria-label={isAudioMuted ? "Unmute audio 1" : "Mute audio 1"}
              className="p-0.5 text-[#94A3B8] hover:text-white disabled:text-[#3E4756] transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {isAudioMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            </button>
          </div>

          {/* A2 */}
          <div className={`${ROW_HEIGHT} px-1.5 sm:px-2 flex items-center justify-between gap-1 shrink-0`}>
            <div className="flex items-center gap-1 text-[#FBBF24]">
              <Music2 className="w-3 h-3 shrink-0" />
              <span className="text-[10px] font-medium uppercase tracking-wide text-[#94A3B8]">
                A2
              </span>
            </div>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onToggleAudio2Mute}
              disabled={!audio2Url}
              aria-label={isAudio2Muted ? "Unmute audio 2" : "Mute audio 2"}
              className="p-0.5 text-[#94A3B8] hover:text-white disabled:text-[#3E4756] transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {isAudio2Muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            </button>
          </div>
        </div>

        {/* Horizontally Scrollable Track Lanes */}
        <div
          ref={horizontalScrollRef}
          className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden bg-[#0B0D11] self-start"
        >
          <div
            ref={trackContentRef}
            role="slider"
            tabIndex={0}
            aria-label="Timeline playhead"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            onPointerDown={(e) => startPan(e, "tracks")}
            onPointerMove={movePan}
            onPointerUp={endPan}
            onPointerCancel={endPan}
            onKeyDown={handleKeyDown}
            style={trackWidthStyle}
            className={`relative min-w-full flex flex-col select-none touch-none ${
              hasMedia ? "cursor-pointer" : "cursor-default"
            }`}
          >
            {/* Time Ruler — always scrubs playhead directly */}
            <div
              onPointerDown={handleRulerPointerDown}
              onPointerMove={handleRulerPointerMove}
              onPointerUp={handleRulerPointerUp}
              onPointerCancel={handleRulerPointerUp}
              className="relative h-5 sm:h-6 border-b border-[#1D222C] bg-[#0F1217] shrink-0 overflow-hidden touch-none cursor-ew-resize"
            >
              {ticks.map((t, index) => {
                const percent = (t / displayDuration) * 100;
                const isFirst = index === 0;
                const isLast = index === ticks.length - 1;
                return (
                  <div
                    key={t}
                    style={{ left: `${percent}%` }}
                    className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                  >
                    <span
                      className={`font-mono-tabular text-[9px] sm:text-[10px] leading-none text-[#64748B] pt-0.5 whitespace-nowrap ${
                        isFirst
                          ? "pl-1"
                          : isLast
                          ? "-translate-x-full pr-1"
                          : "-translate-x-1/2"
                      }`}
                    >
                      {formatTime(t)}
                    </span>
                    <span className="w-px h-1.5 bg-[#2A3241]" />
                  </div>
                );
              })}
            </div>

            {/* V2 Overlay Video Track Lane */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDragLane("v2");
              }}
              onDragLeave={(e) => {
                e.stopPropagation();
                setDragLane(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDragLane(null);
                const file = e.dataTransfer.files?.[0];
                if (file && file.type.startsWith("video/")) onDropV2(file);
              }}
              className={`relative ${ROW_HEIGHT} py-0.5 border-b border-[#1D222C] flex items-center shrink-0 transition-colors ${
                dragLane === "v2" ? "bg-[#A78BFA]/10" : ""
              }`}
            >
              {v2Url ? (
                <div
                  style={{ width: `${v2ClipWidth}%` }}
                  className={`h-full rounded-md bg-[#231D3B] border border-[#5B4B8A] overflow-hidden flex items-center px-2 gap-1.5 ${
                    isV2Muted ? "opacity-60" : ""
                  }`}
                >
                  <Layers className="w-3 h-3 text-[#C4B5FD] shrink-0" />
                  <span className="text-[10px] font-medium text-[#EDE9FE] truncate">
                    {v2FileName || "Overlay video"}
                  </span>
                  {v2Duration > 0 && (
                    <span className="ml-auto font-mono-tabular text-[9px] text-[#C4B5FD] whitespace-nowrap shrink-0">
                      {formatTime(v2Duration)}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label="Remove overlay video"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveV2();
                    }}
                    className="p-0.5 rounded text-[#C4B5FD] hover:text-white hover:bg-black/25 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (didPanScrollRef.current) return;
                    onUploadV2Click();
                  }}
                  className={`w-full h-full mx-1.5 rounded-md border border-dashed flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                    dragLane === "v2"
                      ? "border-[#A78BFA] text-[#C4B5FD] bg-[#A78BFA]/10"
                      : "border-[#242B37] hover:border-[#5B4B8A] text-[#475569] hover:text-[#C4B5FD]"
                  }`}
                >
                  <Layers className="w-3 h-3 shrink-0" />
                  <span className="text-[10px]">Add overlay video (V2)</span>
                </button>
              )}
            </div>

            {/* V1 Main Video Track Lane */}
            <div className={`relative ${ROW_HEIGHT} py-0.5 border-b border-[#1D222C] shrink-0`}>
              {videoUrl && layout.length > 0 ? (
                <div className="relative w-full h-full">
                  {layout.map(({ segment, start, duration: segDur }) => {
                    const leftPct = (start / displayDuration) * 100;
                    const widthPct = Math.max(0.8, (segDur / displayDuration) * 100);
                    const isSelected = segment.id === selectedSegmentId;

                    return (
                      <div
                        key={segment.id}
                        style={{
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                        }}
                        onPointerDown={(e) => {
                          onSelectSegment(segment.id);
                          if (!onVideoLongPress || e.button === 2) return;
                          cancelLongPress();
                          longPressStartRef.current = { x: e.clientX, y: e.clientY };
                          longPressTimerRef.current = window.setTimeout(() => {
                            longPressTimerRef.current = null;
                            panStateRef.current = null;
                            onVideoLongPress();
                          }, 500);
                        }}
                        onContextMenu={(e) => {
                          if (!onVideoLongPress) return;
                          e.preventDefault();
                          e.stopPropagation();
                          onSelectSegment(segment.id);
                          cancelLongPress();
                          onVideoLongPress();
                        }}
                        className={`absolute top-0 bottom-0 rounded-md overflow-hidden flex items-center px-2.5 gap-1 select-none border transition-colors ${
                          isSelected
                            ? "bg-[#223247] border-[#E05A33] z-[5]"
                            : "bg-[#1C2736] border-[#2F4663] hover:border-[#4A6B91]"
                        }`}
                      >
                        {isSelected && (
                          <div
                            aria-label="Trim clip start"
                            onPointerDown={(e) => startTrimDrag(e, segment, "start")}
                            onPointerMove={moveTrimDrag}
                            onPointerUp={endTrimDrag}
                            onPointerCancel={endTrimDrag}
                            className="absolute left-0 top-0 bottom-0 w-2.5 bg-[#E05A33] flex items-center justify-center cursor-ew-resize z-10 touch-none"
                          >
                            <span className="w-0.5 h-3 rounded-full bg-white/90" />
                          </div>
                        )}

                        <Film className="w-3 h-3 text-[#7DD3FC] shrink-0" />
                        <span className="text-[10px] font-medium text-[#E2E8F0] truncate">
                          {layout.length > 1
                            ? `Clip ${layout.findIndex((i) => i.segment.id === segment.id) + 1}`
                            : fileName || "Video clip"}
                        </span>

                        {segment.speed !== 1 && (
                          <span className="font-mono-tabular text-[9px] text-[#FDBA74] shrink-0">
                            {segment.speed}×
                          </span>
                        )}

                        <span className="ml-auto font-mono-tabular text-[9px] text-[#94A3B8] whitespace-nowrap shrink-0">
                          {formatTime(segDur)}
                        </span>

                        {isSelected && (
                          <div
                            aria-label="Trim clip end"
                            onPointerDown={(e) => startTrimDrag(e, segment, "end")}
                            onPointerMove={moveTrimDrag}
                            onPointerUp={endTrimDrag}
                            onPointerCancel={endTrimDrag}
                            className="absolute right-0 top-0 bottom-0 w-2.5 bg-[#E05A33] flex items-center justify-center cursor-ew-resize z-10 touch-none"
                          >
                            <span className="w-0.5 h-3 rounded-full bg-white/90" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="h-full mx-1.5 rounded-md border border-dashed border-[#242B37] flex items-center justify-center">
                  <span className="text-[10px] text-[#475569]">No video loaded</span>
                </div>
              )}
            </div>

            {/* T1 Text Track Lane */}
            <div className={`relative ${ROW_HEIGHT} py-0.5 border-b border-[#1D222C] shrink-0`}>
              {textClips.length > 0 ? (
                <div className="relative w-full h-full">
                  {textClips.map((clip) => {
                    const leftPct = (clip.startTime / displayDuration) * 100;
                    const widthPct = Math.max(
                      2,
                      ((clip.endTime - clip.startTime) / displayDuration) * 100
                    );
                    const isSelected = clip.id === selectedTextId;

                    return (
                      <div
                        key={clip.id}
                        style={{
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                        }}
                        onPointerDown={(e) => {
                          onSelectText(clip.id);
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onOpenTextEditor(clip);
                        }}
                        className={`absolute top-0 bottom-0 rounded-md overflow-hidden flex items-center justify-between px-2 gap-1 select-none border transition-colors ${
                          isSelected
                            ? "bg-[#122D40] border-[#38BDF8] z-[6]"
                            : "bg-[#102330] border-[#1E4B68] hover:border-[#38BDF8]/70"
                        }`}
                      >
                        {isSelected && (
                          <div
                            aria-label="Trim text start"
                            onPointerDown={(e) => startTextTrimDrag(e, clip, "start")}
                            onPointerMove={moveTextTrimDrag}
                            onPointerUp={endTextTrimDrag}
                            onPointerCancel={endTextTrimDrag}
                            className="absolute left-0 top-0 bottom-0 w-2 bg-[#38BDF8] cursor-ew-resize z-10 touch-none"
                          />
                        )}

                        <Type className="w-3 h-3 text-[#7DD3FC] shrink-0 pl-0.5" />
                        <span className="text-[10px] font-medium text-[#E0F2FE] truncate flex-1">
                          {clip.text}
                        </span>
                        <button
                          type="button"
                          aria-label="Remove text"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveText(clip.id);
                          }}
                          className="p-0.5 rounded text-[#BAE6FD] hover:text-white hover:bg-black/30 cursor-pointer shrink-0 pr-0.5"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>

                        {isSelected && (
                          <div
                            aria-label="Trim text end"
                            onPointerDown={(e) => startTextTrimDrag(e, clip, "end")}
                            onPointerMove={moveTextTrimDrag}
                            onPointerUp={endTextTrimDrag}
                            onPointerCancel={endTextTrimDrag}
                            className="absolute right-0 top-0 bottom-0 w-2 bg-[#38BDF8] cursor-ew-resize z-10 touch-none"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (didPanScrollRef.current) return;
                    onOpenTextEditor();
                  }}
                  className="w-[calc(100%-12px)] h-full mx-1.5 rounded-md border border-dashed border-[#242B37] hover:border-[#1E4B68] text-[#475569] hover:text-[#7DD3FC] flex items-center justify-center gap-1 transition-colors cursor-pointer"
                >
                  <Type className="w-3 h-3 shrink-0" />
                  <span className="text-[10px]">Add text (T1)</span>
                </button>
              )}
            </div>

            {/* S1 Sticker Track Lane */}
            <div className={`relative ${ROW_HEIGHT} py-0.5 border-b border-[#1D222C] shrink-0`}>
              {stickers.length > 0 ? (
                <div className="relative w-full h-full">
                  {stickers.map((sticker) => {
                    const leftPct = (sticker.startTime / displayDuration) * 100;
                    const widthPct = Math.max(
                      1.5,
                      ((sticker.endTime - sticker.startTime) / displayDuration) * 100
                    );
                    const isSelected = sticker.id === selectedStickerId;

                    return (
                      <div
                        key={sticker.id}
                        style={{
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                        }}
                        onPointerDown={(e) => {
                          onSelectSticker(sticker.id);
                        }}
                        className={`absolute top-0 bottom-0 rounded-md overflow-hidden flex items-center justify-between px-2 gap-1 select-none border transition-colors ${
                          isSelected
                            ? "bg-[#3A3214] border-[#FACC15] z-[6]"
                            : "bg-[#2A2411] border-[#66561E] hover:border-[#A1872D]"
                        }`}
                      >
                        {isSelected && (
                          <div
                            aria-label="Trim sticker start"
                            onPointerDown={(e) => startStickerTrimDrag(e, sticker, "start")}
                            onPointerMove={moveStickerTrimDrag}
                            onPointerUp={endStickerTrimDrag}
                            onPointerCancel={endStickerTrimDrag}
                            className="absolute left-0 top-0 bottom-0 w-2 bg-[#FACC15] cursor-ew-resize z-10 touch-none"
                          />
                        )}

                        <span className="text-xs leading-none shrink-0 pl-0.5">
                          {sticker.emoji}
                        </span>
                        <span className="font-mono-tabular text-[9px] text-[#FEF08A] truncate">
                          {formatTime(sticker.endTime - sticker.startTime)}
                        </span>
                        <button
                          type="button"
                          aria-label="Remove sticker"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveSticker(sticker.id);
                          }}
                          className="p-0.5 rounded text-[#FEF08A] hover:text-white hover:bg-black/30 cursor-pointer shrink-0 pr-0.5"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>

                        {isSelected && (
                          <div
                            aria-label="Trim sticker end"
                            onPointerDown={(e) => startStickerTrimDrag(e, sticker, "end")}
                            onPointerMove={moveStickerTrimDrag}
                            onPointerUp={endStickerTrimDrag}
                            onPointerCancel={endStickerTrimDrag}
                            className="absolute right-0 top-0 bottom-0 w-2 bg-[#FACC15] cursor-ew-resize z-10 touch-none"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (didPanScrollRef.current) return;
                    onOpenStickerPicker();
                  }}
                  className="w-[calc(100%-12px)] h-full mx-1.5 rounded-md border border-dashed border-[#242B37] hover:border-[#66561E] text-[#475569] hover:text-[#FDE047] flex items-center justify-center gap-1 transition-colors cursor-pointer"
                >
                  <Smile className="w-3 h-3 shrink-0" />
                  <span className="text-[10px]">Add sticker</span>
                </button>
              )}
            </div>

            {/* A1 Main Audio Track Lane */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDragLane("a1");
              }}
              onDragLeave={(e) => {
                e.stopPropagation();
                setDragLane(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDragLane(null);
                const file = e.dataTransfer.files?.[0];
                if (file && file.type.startsWith("audio/")) onDropAudio(file);
              }}
              className={`relative ${ROW_HEIGHT} py-0.5 border-b border-[#1D222C] flex items-center shrink-0 transition-colors ${
                dragLane === "a1" ? "bg-[#10B981]/10" : ""
              }`}
            >
              {audioUrl ? (
                <div
                  style={{ width: `${audioClipWidth}%` }}
                  className={`relative h-full rounded-md bg-[#122620] border border-[#1E5643] overflow-hidden flex items-center px-2 gap-1.5 ${
                    isAudioMuted ? "opacity-55" : ""
                  }`}
                >
                  {audioPeaks.length > 0 && (
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 flex items-center gap-px px-1 opacity-40 pointer-events-none"
                    >
                      {audioPeaks.map((peak, i) => (
                        <span
                          key={i}
                          className="flex-1 bg-[#34D399] rounded-full min-w-[1px]"
                          style={{ height: `${Math.max(10, Math.round(peak * 86))}%` }}
                        />
                      ))}
                    </div>
                  )}

                  <AudioLines className="relative z-10 w-3 h-3 text-[#6EE7B7] shrink-0" />
                  <span className="relative z-10 text-[10px] font-medium text-[#ECFDF5] truncate">
                    {audioFileName || "Audio 1"}
                  </span>
                  {audioDuration > 0 && (
                    <span className="relative z-10 ml-auto font-mono-tabular text-[9px] text-[#A7F3D0] whitespace-nowrap shrink-0">
                      {formatTime(audioDuration)}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label="Remove audio 1"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveAudio();
                    }}
                    className="relative z-10 p-0.5 rounded text-[#A7F3D0] hover:text-white hover:bg-black/25 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (didPanScrollRef.current) return;
                    onUploadAudioClick();
                  }}
                  className={`w-full h-full mx-1.5 rounded-md border border-dashed flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                    dragLane === "a1"
                      ? "border-[#10B981] text-[#6EE7B7] bg-[#10B981]/10"
                      : "border-[#242B37] hover:border-[#2F6853] text-[#475569] hover:text-[#6EE7B7]"
                  }`}
                >
                  <AudioLines className="w-3 h-3 shrink-0" />
                  <span className="text-[10px]">Add audio (A1)</span>
                </button>
              )}
            </div>

            {/* A2 Secondary Audio Track Lane */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDragLane("a2");
              }}
              onDragLeave={(e) => {
                e.stopPropagation();
                setDragLane(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDragLane(null);
                const file = e.dataTransfer.files?.[0];
                if (file && file.type.startsWith("audio/")) onDropAudio2(file);
              }}
              className={`relative ${ROW_HEIGHT} py-0.5 flex items-center shrink-0 transition-colors ${
                dragLane === "a2" ? "bg-[#F59E0B]/10" : ""
              }`}
            >
              {audio2Url ? (
                <div
                  style={{ width: `${audio2ClipWidth}%` }}
                  className={`relative h-full rounded-md bg-[#2A200E] border border-[#6B4E1A] overflow-hidden flex items-center px-2 gap-1.5 ${
                    isAudio2Muted ? "opacity-55" : ""
                  }`}
                >
                  {audio2Peaks.length > 0 && (
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 flex items-center gap-px px-1 opacity-40 pointer-events-none"
                    >
                      {audio2Peaks.map((peak, i) => (
                        <span
                          key={i}
                          className="flex-1 bg-[#FBBF24] rounded-full min-w-[1px]"
                          style={{ height: `${Math.max(10, Math.round(peak * 86))}%` }}
                        />
                      ))}
                    </div>
                  )}

                  <Music2 className="relative z-10 w-3 h-3 text-[#FCD34D] shrink-0" />
                  <span className="relative z-10 text-[10px] font-medium text-[#FEF3C7] truncate">
                    {audio2FileName || "Audio 2"}
                  </span>
                  {audio2Duration > 0 && (
                    <span className="relative z-10 ml-auto font-mono-tabular text-[9px] text-[#FDE68A] whitespace-nowrap shrink-0">
                      {formatTime(audio2Duration)}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label="Remove audio 2"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveAudio2();
                    }}
                    className="relative z-10 p-0.5 rounded text-[#FDE68A] hover:text-white hover:bg-black/25 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (didPanScrollRef.current) return;
                    onUploadAudio2Click();
                  }}
                  className={`w-full h-full mx-1.5 rounded-md border border-dashed flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                    dragLane === "a2"
                      ? "border-[#F59E0B] text-[#FCD34D] bg-[#F59E0B]/10"
                      : "border-[#242B37] hover:border-[#6B4E1A] text-[#475569] hover:text-[#FCD34D]"
                  }`}
                >
                  <Music2 className="w-3 h-3 shrink-0" />
                  <span className="text-[10px]">Add music / SFX (A2)</span>
                </button>
              )}
            </div>

            {/* Playhead across Ruler + All 5 Tracks */}
            {hasMedia && duration > 0 && (
              <div
                style={{ left: `${playheadPercent}%` }}
                className="absolute top-0 bottom-0 w-px bg-[#E05A33] pointer-events-none z-20"
              >
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-2.5 h-2.5 bg-[#E05A33] rounded-b-sm" />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
