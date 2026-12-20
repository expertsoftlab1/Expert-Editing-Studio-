import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  AudioWaveform,
  FileDown,
  FolderOpen,
  Loader2,
  Music,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import TimelinePanel from "./components/TimelinePanel";
import VideoOptionsPopup from "./components/VideoOptionsPopup";
import StickerPickerPopup from "./components/StickerPickerPopup";
import TextOverlayPopup from "./components/TextOverlayPopup";
import PWAInstallButton from "./components/PWAInstallButton";
import SettingsPanel, {
  type FadeSettings,
  type FilterSettings,
  type TransformSettings,
} from "./components/SettingsPanel";
import TextToSpeechPage, {
  type TtsLanguage,
  type TtsVoice,
} from "./components/TextToSpeechPage";
import {
  decodeWaveformPeaks,
  detectActiveSpeechSegments,
  extractAudioFromVideoFile,
  prepareCompactWavBase64,
} from "./utils/audio";
import { computeAudioFadeFactor, ensureAudioEnhancer } from "./utils/audioFilters";
import { applyChromaKeyToCanvas } from "./utils/chromaKey";
import { exportProjectVideo } from "./utils/exportVideo";
import {
  buildTimelineLayout,
  createSegmentId,
  findLayoutAtTime,
  getNextSpeed,
  getTotalSegmentsDuration,
  MIN_SEGMENT_DURATION,
  type ChromaKeySettings,
  type LogoOverlay,
  type StickerClip,
  type TextAnimation,
  type TextClip,
  type TextFont,
  type TransitionType,
  type VideoSegment,
} from "./utils/timeline";

type VideoFormat = "original" | "9:16" | "16:9";
type ActivePage = "editor" | "tts";

const STORAGE_KEY = "sada_studio_project_v1";
const MAX_UNDO_STEPS = 20;

const FORMAT_OPTIONS: { id: VideoFormat; label: string }[] = [
  { id: "original", label: "Original" },
  { id: "9:16", label: "9:16" },
  { id: "16:9", label: "16:9" },
];

interface SavedProjectData {
  savedAt: string;
  videoFileName: string;
  v2FileName: string;
  audioFileName: string;
  audio2FileName: string;
  videoFormat: VideoFormat;
  isVideoMuted: boolean;
  isV2Muted: boolean;
  isAudioMuted: boolean;
  isAudio2Muted: boolean;
  timelineZoom: number;
  videoSegments: VideoSegment[];
  stickers: StickerClip[];
  textClips: TextClip[];
  ttsText: string;
  ttsLanguage: TtsLanguage;
  ttsVoice: TtsVoice;
  ttsStyle: string;
  v1Volume?: number;
  v2Volume?: number;
  a1Volume?: number;
  a2Volume?: number;
  filters?: FilterSettings;
  transform?: TransformSettings;
  fades?: FadeSettings;
  audioFadeIn?: number;
  audioFadeOut?: number;
  noiseReduce?: boolean;
  transitionType?: TransitionType;
  transitionDuration?: number;
  chromaKey?: ChromaKeySettings;
}

function readSavedProject(): Partial<SavedProjectData> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function App() {
  const saved = useRef(readSavedProject()).current;

  const videoInputRef = useRef<HTMLInputElement>(null);
  const v2InputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const audio2InputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const previewFrameRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const v2Ref = useRef<HTMLVideoElement>(null);
  const v2ChromaCanvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const audio2Ref = useRef<HTMLAudioElement>(null);

  const toastTimerRef = useRef<number | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const activeSegmentIdRef = useRef<string | null>(null);
  const stickerDragRef = useRef<string | null>(null);
  const textDragRef = useRef<string | null>(null);
  const logoDragRef = useRef(false);

  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const didLongPressRef = useRef(false);

  const [activePage, setActivePage] = useState<ActivePage>("editor");
  const [toast, setToast] = useState<string | null>(null);

  // V1 (main video)
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [sourceVideoDuration, setSourceVideoDuration] = useState(0);
  const [videoSegments, setVideoSegments] = useState<VideoSegment[]>([]);
  const [selectedSegmentId, setSelectedSegmentId] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<VideoSegment[][]>([]);
  const [redoStack, setRedoStack] = useState<VideoSegment[][]>([]);
  const [videoFormat, setVideoFormat] = useState<VideoFormat>(
    saved.videoFormat === "9:16" || saved.videoFormat === "16:9"
      ? saved.videoFormat
      : "original"
  );

  // V2 (overlay video)
  const [v2Url, setV2Url] = useState<string | null>(null);
  const [v2FileName, setV2FileName] = useState("");
  const [v2Duration, setV2Duration] = useState(0);
  const [isV2Muted, setIsV2Muted] = useState(Boolean(saved.isV2Muted));

  // S1 (stickers)
  const [stickers, setStickers] = useState<StickerClip[]>(
    Array.isArray(saved.stickers) ? saved.stickers : []
  );
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null);
  const [isStickerPickerOpen, setIsStickerPickerOpen] = useState(false);

  // T1 (text overlays)
  const [textClips, setTextClips] = useState<TextClip[]>(
    Array.isArray(saved.textClips) ? saved.textClips : []
  );
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [isTextPopupOpen, setIsTextPopupOpen] = useState(false);
  const [editingTextClip, setEditingTextClip] = useState<TextClip | null>(null);

  // A1 (main audio)
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioFileName, setAudioFileName] = useState("");
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioPeaks, setAudioPeaks] = useState<number[]>([]);
  const [isAudioMuted, setIsAudioMuted] = useState(Boolean(saved.isAudioMuted));

  // A2 (secondary audio / music / SFX)
  const [audio2Url, setAudio2Url] = useState<string | null>(null);
  const [audio2FileName, setAudio2FileName] = useState("");
  const [audio2Duration, setAudio2Duration] = useState(0);
  const [audio2Peaks, setAudio2Peaks] = useState<number[]>([]);
  const [isAudio2Muted, setIsAudio2Muted] = useState(Boolean(saved.isAudio2Muted));

  // Track volumes & audio trims
  const [v1Volume, setV1Volume] = useState(
    typeof saved.v1Volume === "number" ? Math.max(0, Math.min(1, saved.v1Volume)) : 1
  );
  const [v2Volume, setV2Volume] = useState(
    typeof saved.v2Volume === "number" ? Math.max(0, Math.min(1, saved.v2Volume)) : 1
  );
  const [a1Volume, setA1Volume] = useState(
    typeof saved.a1Volume === "number" ? Math.max(0, Math.min(1, saved.a1Volume)) : 1
  );
  const [a2Volume, setA2Volume] = useState(
    typeof saved.a2Volume === "number" ? Math.max(0, Math.min(1, saved.a2Volume)) : 1
  );
  const [a1TrimStart, setA1TrimStart] = useState(0);
  const [a1TrimEnd, setA1TrimEnd] = useState(0);
  const [a2TrimStart, setA2TrimStart] = useState(0);
  const [a2TrimEnd, setA2TrimEnd] = useState(0);

  // Filters, transform, fades, freeze frame
  const [filters, setFilters] = useState<FilterSettings>(
    saved.filters &&
      typeof saved.filters.brightness === "number" &&
      typeof saved.filters.contrast === "number" &&
      typeof saved.filters.saturation === "number"
      ? saved.filters
      : { brightness: 100, contrast: 100, saturation: 100 }
  );
  const [transform, setTransform] = useState<TransformSettings>(
    saved.transform && typeof saved.transform.rotation === "number"
      ? {
          rotation: saved.transform.rotation,
          flipH: Boolean(saved.transform.flipH),
          flipV: Boolean(saved.transform.flipV),
        }
      : { rotation: 0, flipH: false, flipV: false }
  );
  const [fades, setFades] = useState<FadeSettings>(
    saved.fades &&
      typeof saved.fades.fadeIn === "number" &&
      typeof saved.fades.fadeOut === "number"
      ? saved.fades
      : { fadeIn: 0, fadeOut: 0 }
  );
  const [isFrozen, setIsFrozen] = useState(false);
  const [frozenFrameUrl, setFrozenFrameUrl] = useState<string | null>(null);

  // Export, Auto Captions & new pro effects
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isGeneratingCaptions, setIsGeneratingCaptions] = useState(false);
  const [captionsError, setCaptionsError] = useState<string | null>(null);
  const [isCuttingSilence, setIsCuttingSilence] = useState(false);
  const [audioFadeIn, setAudioFadeIn] = useState(
    typeof saved.audioFadeIn === "number" ? saved.audioFadeIn : 0
  );
  const [audioFadeOut, setAudioFadeOut] = useState(
    typeof saved.audioFadeOut === "number" ? saved.audioFadeOut : 0
  );
  const [noiseReduce, setNoiseReduce] = useState(Boolean(saved.noiseReduce));
  const [transitionType, setTransitionType] = useState<TransitionType>(
    saved.transitionType === "crossfade" ||
      saved.transitionType === "slide" ||
      saved.transitionType === "zoom"
      ? saved.transitionType
      : "none"
  );
  const [transitionDuration, setTransitionDuration] = useState(
    typeof saved.transitionDuration === "number" &&
      saved.transitionDuration >= 0.3 &&
      saved.transitionDuration <= 1.2
      ? saved.transitionDuration
      : 0.5
  );
  const [chromaKey, setChromaKey] = useState<ChromaKeySettings>(
    saved.chromaKey && typeof saved.chromaKey.enabled === "boolean"
      ? {
          enabled: saved.chromaKey.enabled,
          color: saved.chromaKey.color === "blue" ? "blue" : "green",
          tolerance:
            typeof saved.chromaKey.tolerance === "number"
              ? saved.chromaKey.tolerance
              : 65,
        }
      : { enabled: false, color: "green", tolerance: 65 }
  );
  const [logoOverlay, setLogoOverlay] = useState<LogoOverlay | null>(null);

  // Transport & UI state
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isVideoMuted, setIsVideoMuted] = useState(Boolean(saved.isVideoMuted));
  const [isDragging, setIsDragging] = useState(false);
  const [timelineZoom, setTimelineZoom] = useState(
    typeof saved.timelineZoom === "number" && saved.timelineZoom >= 1 && saved.timelineZoom <= 4
      ? saved.timelineZoom
      : 1
  );

  const [ttsDraft, setTtsDraft] = useState<{
    text: string;
    language: TtsLanguage;
    voice: TtsVoice;
    style: string;
  }>({
    text: typeof saved.ttsText === "string" ? saved.ttsText : "",
    language: saved.ttsLanguage === "en-US" ? "en-US" : "ur-PK",
    voice:
      saved.ttsVoice === "Kore" ||
      saved.ttsVoice === "Charon" ||
      saved.ttsVoice === "Fenrir" ||
      saved.ttsVoice === "Zephyr"
        ? saved.ttsVoice
        : "Puck",
    style: typeof saved.ttsStyle === "string" ? saved.ttsStyle : "",
  });

  const [isVideoPopupOpen, setIsVideoPopupOpen] = useState(false);
  const [isExtractingAudio, setIsExtractingAudio] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  const timelineLayout = useMemo(
    () => buildTimelineLayout(videoSegments),
    [videoSegments]
  );

  const editedVideoDuration = useMemo(
    () =>
      videoSegments.length > 0
        ? getTotalSegmentsDuration(videoSegments)
        : sourceVideoDuration,
    [videoSegments, sourceVideoDuration]
  );

  const maxStickerEnd = useMemo(
    () => stickers.reduce((max, s) => Math.max(max, s.endTime), 0),
    [stickers]
  );

  const maxTextEnd = useMemo(
    () => textClips.reduce((max, t) => Math.max(max, t.endTime), 0),
    [textClips]
  );

  const totalDuration = Math.max(
    editedVideoDuration,
    v2Duration,
    audioDuration,
    audio2Duration,
    maxStickerEnd,
    maxTextEnd
  );

  const playheadHit = useMemo(
    () => findLayoutAtTime(timelineLayout, currentTime),
    [timelineLayout, currentTime]
  );

  const selectedSegment = useMemo(() => {
    if (videoSegments.length === 0) return null;
    return (
      videoSegments.find((s) => s.id === selectedSegmentId) ||
      playheadHit?.item.segment ||
      videoSegments[0]
    );
  }, [videoSegments, selectedSegmentId, playheadHit]);

  const activeStickers = useMemo(
    () => stickers.filter((s) => currentTime >= s.startTime && currentTime <= s.endTime),
    [stickers, currentTime]
  );

  const activeTextClips = useMemo(
    () => textClips.filter((t) => currentTime >= t.startTime && currentTime <= t.endTime),
    [textClips, currentTime]
  );

  const canSplit = useMemo(() => {
    if (!videoUrl || !playheadHit) return false;
    const { item, sourceTime } = playheadHit;
    return (
      sourceTime > item.segment.sourceStart + MIN_SEGMENT_DURATION &&
      sourceTime < item.segment.sourceEnd - MIN_SEGMENT_DURATION
    );
  }, [videoUrl, playheadHit]);

  const canTrimStart = useMemo(() => {
    if (!videoUrl || !playheadHit) return false;
    const { item, sourceTime } = playheadHit;
    return (
      sourceTime > item.segment.sourceStart + 0.05 &&
      sourceTime < item.segment.sourceEnd - MIN_SEGMENT_DURATION
    );
  }, [videoUrl, playheadHit]);

  const canTrimEnd = useMemo(() => {
    if (!videoUrl || !playheadHit) return false;
    const { item, sourceTime } = playheadHit;
    return (
      sourceTime > item.segment.sourceStart + MIN_SEGMENT_DURATION &&
      sourceTime < item.segment.sourceEnd - 0.05
    );
  }, [videoUrl, playheadHit]);

  const canDelete = Boolean(videoUrl && videoSegments.length > 1 && selectedSegment);
  const canUndo = undoStack.length > 0;
  const canRedo = redoStack.length > 0;
  const selectedSpeed = selectedSegment?.speed ?? 1;

  const pushUndo = useCallback((snapshot: VideoSegment[]) => {
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), snapshot]);
    setRedoStack([]);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  useEffect(() => {
    return () => {
      if (v2Url) URL.revokeObjectURL(v2Url);
    };
  }, [v2Url]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  useEffect(() => {
    return () => {
      if (audio2Url) URL.revokeObjectURL(audio2Url);
    };
  }, [audio2Url]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.volume = v1Volume;
  }, [v1Volume, videoUrl]);

  useEffect(() => {
    if (v2Ref.current) v2Ref.current.volume = v2Volume;
  }, [v2Volume, v2Url]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = a1Volume;
  }, [a1Volume, audioUrl]);

  useEffect(() => {
    if (audio2Ref.current) audio2Ref.current.volume = a2Volume;
  }, [a2Volume, audio2Url]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (exportAbortRef.current) {
        exportAbortRef.current.abort();
      }
    };
  }, []);

  const pauseAll = () => {
    if (videoRef.current) videoRef.current.pause();
    if (v2Ref.current) v2Ref.current.pause();
    if (audioRef.current) audioRef.current.pause();
    if (audio2Ref.current) audio2Ref.current.pause();
    setIsPlaying(false);
  };

  const syncVideoToTimelineTime = useCallback(
    (timelineTime: number, layout = timelineLayout) => {
      const video = videoRef.current;
      if (!video || !videoUrl) return;
      const hit = findLayoutAtTime(layout, timelineTime);
      if (!hit) return;
      activeSegmentIdRef.current = hit.item.segment.id;
      video.playbackRate = hit.item.segment.speed || 1;
      video.currentTime = hit.sourceTime;
    },
    [timelineLayout, videoUrl]
  );

  const openVideoPopup = () => {
    if (!videoUrl) return;
    setExtractError(null);
    setIsVideoPopupOpen(true);
  };

  const cancelPreviewLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  const handleVideoPointerDown = (e: React.PointerEvent<HTMLVideoElement>) => {
    if (!videoUrl || e.button === 2) return;
    didLongPressRef.current = false;
    cancelPreviewLongPress();
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      didLongPressRef.current = true;
      openVideoPopup();
    }, 500);
  };

  const handleVideoPointerMove = (e: React.PointerEvent<HTMLVideoElement>) => {
    if (!longPressStartRef.current) return;
    const dx = Math.abs(e.clientX - longPressStartRef.current.x);
    const dy = Math.abs(e.clientY - longPressStartRef.current.y);
    if (dx > 10 || dy > 10) {
      cancelPreviewLongPress();
    }
  };

  // Loaders
  const loadVideoFile = (file: File) => {
    if (!file.type.startsWith("video/")) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    pauseAll();
    const nextUrl = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoUrl(nextUrl);
    setFileName(file.name);
    setSourceVideoDuration(0);
    setVideoSegments([]);
    setSelectedSegmentId(null);
    activeSegmentIdRef.current = null;
    setUndoStack([]);
    setRedoStack([]);
    setCurrentTime(0);
    setTimelineZoom(1);
    setIsVideoPopupOpen(false);
    setExtractError(null);
    setIsFrozen(false);
    setFrozenFrameUrl(null);
    setExportError(null);
    setCaptionsError(null);
    if (v2Ref.current) v2Ref.current.currentTime = 0;
    if (audioRef.current) audioRef.current.currentTime = 0;
    if (audio2Ref.current) audio2Ref.current.currentTime = 0;
  };

  const loadV2File = (file: File) => {
    if (!file.type.startsWith("video/")) return;
    if (v2Url) URL.revokeObjectURL(v2Url);
    pauseAll();
    const nextUrl = URL.createObjectURL(file);
    setV2Url(nextUrl);
    setV2FileName(file.name);
    setV2Duration(0);
    showToast("Overlay video added to V2");
  };

  const loadAudioFile = (file: File) => {
    if (!file.type.startsWith("audio/")) return;
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    pauseAll();
    const nextUrl = URL.createObjectURL(file);
    setAudioFile(file);
    setAudioUrl(nextUrl);
    setAudioFileName(file.name);
    setAudioDuration(0);
    setAudioPeaks([]);
    setA1TrimStart(0);
    setA1TrimEnd(0);
    setCaptionsError(null);
    if (!videoUrl && !v2Url && !audio2Url) {
      setCurrentTime(0);
    }
    decodeWaveformPeaks(file).then((peaks) => {
      setAudioPeaks(peaks);
    });
  };

  const loadAudio2File = (file: File) => {
    if (!file.type.startsWith("audio/")) return;
    if (audio2Url) URL.revokeObjectURL(audio2Url);
    pauseAll();
    const nextUrl = URL.createObjectURL(file);
    setAudio2Url(nextUrl);
    setAudio2FileName(file.name);
    setAudio2Duration(0);
    setAudio2Peaks([]);
    setA2TrimStart(0);
    setA2TrimEnd(0);
    if (!videoUrl && !v2Url && !audioUrl) {
      setCurrentTime(0);
    }
    decodeWaveformPeaks(file).then((peaks) => {
      setAudio2Peaks(peaks);
    });
    showToast("Audio added to A2");
  };

  // Sticker handlers
  const handleAddSticker = (emoji: string) => {
    const start = Math.max(0, currentTime);
    const defaultSpan = totalDuration > 0 ? Math.min(3, Math.max(1, totalDuration - start)) : 3;
    const end = start + defaultSpan;
    const clip: StickerClip = {
      id: `stk_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      emoji,
      startTime: start,
      endTime: end,
      x: 50,
      y: 35,
      scale: 1,
    };
    setStickers((prev) => [...prev, clip]);
    setSelectedStickerId(clip.id);
    showToast(`Added ${emoji} to S1`);
  };

  const handleTrimStickerEdge = (
    id: string,
    edge: "start" | "end",
    nextTime: number
  ) => {
    setStickers((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        if (edge === "start") {
          return { ...s, startTime: Math.max(0, Math.min(s.endTime - 0.3, nextTime)) };
        }
        return { ...s, endTime: Math.max(s.startTime + 0.3, nextTime) };
      })
    );
  };

  const handleRemoveSticker = (id: string) => {
    setStickers((prev) => prev.filter((s) => s.id !== id));
    if (selectedStickerId === id) setSelectedStickerId(null);
  };

  const handleStickerStageDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const id = stickerDragRef.current;
    const frame = previewFrameRef.current;
    if (!id || !frame) return;

    const rect = frame.getBoundingClientRect();
    const isForcedRotated = window.matchMedia("(orientation: portrait)").matches;
    const rawX = isForcedRotated
      ? (e.clientY - rect.top) / (rect.height || 1)
      : (e.clientX - rect.left) / (rect.width || 1);
    const rawY = isForcedRotated
      ? 1 - (e.clientX - rect.left) / (rect.width || 1)
      : (e.clientY - rect.top) / (rect.height || 1);

    const x = Math.min(92, Math.max(8, rawX * 100));
    const y = Math.min(92, Math.max(8, rawY * 100));

    setStickers((prev) => prev.map((s) => (s.id === id ? { ...s, x, y } : s)));
  };

  // Text overlay handlers (T1)
  const openTextEditor = (clip?: TextClip) => {
    setEditingTextClip(clip ?? null);
    setIsTextPopupOpen(true);
  };

  const handleSaveTextClip = (data: {
    text: string;
    color: string;
    size: TextClip["size"];
    hasBg: boolean;
    animation: TextAnimation;
    fontFamily: TextFont;
  }) => {
    if (editingTextClip) {
      setTextClips((prev) =>
        prev.map((t) => (t.id === editingTextClip.id ? { ...t, ...data } : t))
      );
      setSelectedTextId(editingTextClip.id);
      showToast("Updated text");
    } else {
      const start = Math.max(0, currentTime);
      const defaultSpan = totalDuration > 0 ? Math.min(4, Math.max(1.5, totalDuration - start)) : 4;
      const clip: TextClip = {
        id: `txt_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        text: data.text,
        startTime: start,
        endTime: start + defaultSpan,
        x: 50,
        y: 80,
        color: data.color,
        size: data.size,
        hasBg: data.hasBg,
        animation: data.animation,
        fontFamily: data.fontFamily,
      };
      setTextClips((prev) => [...prev, clip]);
      setSelectedTextId(clip.id);
      showToast("Added text to T1");
    }
    setEditingTextClip(null);
  };

  const handleTrimTextEdge = (
    id: string,
    edge: "start" | "end",
    nextTime: number
  ) => {
    setTextClips((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        if (edge === "start") {
          return { ...t, startTime: Math.max(0, Math.min(t.endTime - 0.3, nextTime)) };
        }
        return { ...t, endTime: Math.max(t.startTime + 0.3, nextTime) };
      })
    );
  };

  const handleRemoveText = (id: string) => {
    setTextClips((prev) => prev.filter((t) => t.id !== id));
    if (selectedTextId === id) setSelectedTextId(null);
  };

  const handleTextStageDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const id = textDragRef.current;
    const frame = previewFrameRef.current;
    if (!id || !frame) return;

    const rect = frame.getBoundingClientRect();
    const isForcedRotated = window.matchMedia("(orientation: portrait)").matches;
    const rawX = isForcedRotated
      ? (e.clientY - rect.top) / (rect.height || 1)
      : (e.clientX - rect.left) / (rect.width || 1);
    const rawY = isForcedRotated
      ? 1 - (e.clientX - rect.left) / (rect.width || 1)
      : (e.clientY - rect.top) / (rect.height || 1);

    const x = Math.min(92, Math.max(8, rawX * 100));
    const y = Math.min(92, Math.max(8, rawY * 100));

    setTextClips((prev) => prev.map((t) => (t.id === id ? { ...t, x, y } : t)));
  };

  // V1 editing handlers
  const handleSplitAtPlayhead = () => {
    if (!playheadHit || !canSplit) return;
    const { item, sourceTime } = playheadHit;
    const firstPart: VideoSegment = {
      id: item.segment.id,
      sourceStart: item.segment.sourceStart,
      sourceEnd: sourceTime,
      speed: item.segment.speed,
    };
    const secondPart: VideoSegment = {
      id: createSegmentId(),
      sourceStart: sourceTime,
      sourceEnd: item.segment.sourceEnd,
      speed: item.segment.speed,
    };

    pushUndo(videoSegments);
    const next = [...videoSegments];
    next.splice(item.index, 1, firstPart, secondPart);
    setVideoSegments(next);
    setSelectedSegmentId(secondPart.id);
    activeSegmentIdRef.current = secondPart.id;
    showToast("Clip split");
  };

  const handleTrimStartToPlayhead = () => {
    if (!playheadHit || !canTrimStart) return;
    const { item, sourceTime } = playheadHit;
    pushUndo(videoSegments);
    const next = videoSegments.map((seg) =>
      seg.id === item.segment.id ? { ...seg, sourceStart: sourceTime } : seg
    );
    const nextLayout = buildTimelineLayout(next);
    const targetTime = nextLayout[item.index]?.start ?? 0;
    setVideoSegments(next);
    setSelectedSegmentId(item.segment.id);
    setCurrentTime(targetTime);
    syncVideoToTimelineTime(targetTime, nextLayout);
    if (audioRef.current && audioUrl) {
      audioRef.current.currentTime = Math.min(audioDuration || targetTime, targetTime);
    }
    showToast("Trimmed start");
  };

  const handleTrimEndToPlayhead = () => {
    if (!playheadHit || !canTrimEnd) return;
    const { item, sourceTime } = playheadHit;
    pushUndo(videoSegments);
    const next = videoSegments.map((seg) =>
      seg.id === item.segment.id ? { ...seg, sourceEnd: sourceTime } : seg
    );
    const nextLayout = buildTimelineLayout(next);
    const targetTime = Math.max(0, (nextLayout[item.index]?.end ?? 0) - 0.01);
    setVideoSegments(next);
    setSelectedSegmentId(item.segment.id);
    setCurrentTime(targetTime);
    syncVideoToTimelineTime(targetTime, nextLayout);
    showToast("Trimmed end");
  };

  const handleTrimSegmentEdge = (
    segmentId: string,
    edge: "start" | "end",
    newSourceTime: number,
    commitUndo: boolean
  ) => {
    if (commitUndo) {
      pushUndo(videoSegments);
      return;
    }

    const next = videoSegments.map((seg) => {
      if (seg.id !== segmentId) return seg;
      if (edge === "start") {
        const clamped = Math.max(
          0,
          Math.min(seg.sourceEnd - MIN_SEGMENT_DURATION, newSourceTime)
        );
        return { ...seg, sourceStart: clamped };
      }
      const maxEnd = sourceVideoDuration > 0 ? sourceVideoDuration : seg.sourceEnd;
      const clamped = Math.min(
        maxEnd,
        Math.max(seg.sourceStart + MIN_SEGMENT_DURATION, newSourceTime)
      );
      return { ...seg, sourceEnd: clamped };
    });

    setVideoSegments(next);
    const nextTotal = getTotalSegmentsDuration(next);
    if (currentTime > nextTotal) {
      setCurrentTime(nextTotal);
    }
    if (videoRef.current && videoUrl) {
      videoRef.current.currentTime = newSourceTime;
    }
  };

  const handleDeleteSelectedSegment = () => {
    if (!canDelete || !selectedSegment) return;
    pauseAll();
    pushUndo(videoSegments);
    const removeIdx = videoSegments.findIndex((s) => s.id === selectedSegment.id);
    const next = videoSegments.filter((s) => s.id !== selectedSegment.id);
    const nextLayout = buildTimelineLayout(next);
    const fallbackItem = nextLayout[Math.min(removeIdx, nextLayout.length - 1)];
    const targetTime = fallbackItem?.start ?? 0;

    setVideoSegments(next);
    setSelectedSegmentId(fallbackItem?.segment.id ?? null);
    setCurrentTime(targetTime);
    syncVideoToTimelineTime(targetTime, nextLayout);
    showToast("Clip deleted");
  };

  const handleCycleSpeed = () => {
    if (!selectedSegment) return;
    pushUndo(videoSegments);
    const nextSpeed = getNextSpeed(selectedSegment.speed);
    const next = videoSegments.map((seg) =>
      seg.id === selectedSegment.id ? { ...seg, speed: nextSpeed } : seg
    );
    setVideoSegments(next);
    if (videoRef.current && activeSegmentIdRef.current === selectedSegment.id) {
      videoRef.current.playbackRate = nextSpeed;
    }
    showToast(`Speed ${nextSpeed}×`);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    pauseAll();
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), videoSegments]);
    setVideoSegments(previous);
    const nextLayout = buildTimelineLayout(previous);
    const nextTotal = getTotalSegmentsDuration(previous);
    const clampedTime = Math.min(nextTotal, currentTime);
    setCurrentTime(clampedTime);
    if (previous.length > 0) {
      setSelectedSegmentId((prevId) =>
        previous.some((s) => s.id === prevId) ? prevId : previous[0].id
      );
      syncVideoToTimelineTime(clampedTime, nextLayout);
    }
    showToast("Undone");
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    pauseAll();
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO_STEPS - 1)), videoSegments]);
    setVideoSegments(next);
    const nextLayout = buildTimelineLayout(next);
    const nextTotal = getTotalSegmentsDuration(next);
    const clampedTime = Math.min(nextTotal, currentTime);
    setCurrentTime(clampedTime);
    if (next.length > 0) {
      setSelectedSegmentId((prevId) =>
        next.some((s) => s.id === prevId) ? prevId : next[0].id
      );
      syncVideoToTimelineTime(clampedTime, nextLayout);
    }
    showToast("Redone");
  };

  const handleExtractAudio = async () => {
    if (!videoFile || isExtractingAudio) return;
    setIsExtractingAudio(true);
    setExtractError(null);
    try {
      const result = await extractAudioFromVideoFile(videoFile);
      pauseAll();
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      const nextAudioUrl = URL.createObjectURL(result.blob);
      setAudioFile(new File([result.blob], result.fileName, { type: "audio/wav" }));
      setAudioUrl(nextAudioUrl);
      setAudioFileName(result.fileName);
      setAudioDuration(result.duration);
      setAudioPeaks(result.peaks);
      setA1TrimStart(0);
      setA1TrimEnd(0);
      setIsAudioMuted(false);

      setIsVideoMuted(true);
      if (videoRef.current) videoRef.current.muted = true;

      setIsVideoPopupOpen(false);
      showToast("Audio extracted to A1");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not extract audio from this video.";
      setExtractError(msg);
      if (!isVideoPopupOpen) showToast(msg);
    } finally {
      setIsExtractingAudio(false);
    }
  };

  // Settings panel handlers
  const handleVolumeChange = (track: "v1" | "v2" | "a1" | "a2", volume: number) => {
    const clamped = Math.max(0, Math.min(1, volume));
    if (track === "v1") {
      setV1Volume(clamped);
      if (videoRef.current) videoRef.current.volume = clamped;
    } else if (track === "v2") {
      setV2Volume(clamped);
      if (v2Ref.current) v2Ref.current.volume = clamped;
    } else if (track === "a1") {
      setA1Volume(clamped);
      if (audioRef.current) audioRef.current.volume = clamped;
    } else {
      setA2Volume(clamped);
      if (audio2Ref.current) audio2Ref.current.volume = clamped;
    }
  };

  const handleTrimAudioAtPlayhead = (track: "a1" | "a2", edge: "start" | "end") => {
    const dur = track === "a1" ? audioDuration : audio2Duration;
    if (dur <= 0) return;
    const t = Math.max(0, Math.min(dur, currentTime));
    if (track === "a1") {
      const endBound = a1TrimEnd > 0 ? a1TrimEnd : dur;
      if (edge === "start") {
        setA1TrimStart(Math.min(endBound - 0.2, t));
        showToast("A1 In set");
      } else {
        setA1TrimEnd(Math.max(a1TrimStart + 0.2, t));
        showToast("A1 Out set");
      }
    } else {
      const endBound = a2TrimEnd > 0 ? a2TrimEnd : dur;
      if (edge === "start") {
        setA2TrimStart(Math.min(endBound - 0.2, t));
        showToast("A2 In set");
      } else {
        setA2TrimEnd(Math.max(a2TrimStart + 0.2, t));
        showToast("A2 Out set");
      }
    }
  };

  const handleResetAudioTrim = (track: "a1" | "a2") => {
    if (track === "a1") {
      setA1TrimStart(0);
      setA1TrimEnd(0);
      showToast("A1 trim reset");
    } else {
      setA2TrimStart(0);
      setA2TrimEnd(0);
      showToast("A2 trim reset");
    }
  };

  const handleRotate90 = () => {
    setTransform((prev) => ({ ...prev, rotation: (prev.rotation + 90) % 360 }));
  };

  const handleToggleFlipH = () => {
    setTransform((prev) => ({ ...prev, flipH: !prev.flipH }));
  };

  const handleToggleFlipV = () => {
    setTransform((prev) => ({ ...prev, flipV: !prev.flipV }));
  };

  const captureCurrentVideoFrame = (withEffects: boolean): string | null => {
    const vid = videoRef.current;
    if (!vid || vid.readyState < 2) return null;
    const srcW = vid.videoWidth || 640;
    const srcH = vid.videoHeight || 360;
    const isQuarterTurn = withEffects && transform.rotation % 180 !== 0;
    const canvas = document.createElement("canvas");
    canvas.width = isQuarterTurn ? srcH : srcW;
    canvas.height = isQuarterTurn ? srcW : srcH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.save();
    if (withEffects) {
      ctx.filter = `brightness(${filters.brightness}%) contrast(${filters.contrast}%) saturate(${filters.saturation}%)`;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((transform.rotation * Math.PI) / 180);
      ctx.scale(transform.flipH ? -1 : 1, transform.flipV ? -1 : 1);
      ctx.drawImage(vid, -srcW / 2, -srcH / 2, srcW, srcH);
    } else {
      ctx.drawImage(vid, 0, 0, srcW, srcH);
    }
    ctx.restore();
    return canvas.toDataURL("image/png");
  };

  const handleToggleFreezeFrame = () => {
    if (isFrozen) {
      setIsFrozen(false);
      setFrozenFrameUrl(null);
      showToast("Frame unfrozen");
      return;
    }
    const dataUrl = captureCurrentVideoFrame(false);
    if (!dataUrl) {
      showToast("Load a video frame first");
      return;
    }
    pauseAll();
    setFrozenFrameUrl(dataUrl);
    setIsFrozen(true);
    showToast("Frame frozen");
  };

  const handleCaptureFramePng = () => {
    const dataUrl = captureCurrentVideoFrame(true);
    if (!dataUrl) {
      showToast("Load a video frame first");
      return;
    }
    const base = (fileName ? fileName.replace(/\.[^.]+$/, "") : "frame")
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .slice(0, 32);
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${base || "frame"}-${Math.round(currentTime)}s.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast("Frame saved as PNG");
  };

  const handleCancelExport = () => {
    if (exportAbortRef.current) {
      exportAbortRef.current.abort();
      exportAbortRef.current = null;
    }
    setIsExporting(false);
    setExportProgress(0);
  };

  const handleExportVideo = async () => {
    if (isExporting) return;
    if (!videoUrl && !v2Url && !audioUrl && !audio2Url) return;

    pauseAll();
    setIsExporting(true);
    setExportProgress(0);
    setExportError(null);
    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const blob = await exportProjectVideo({
        videoUrl,
        v2Url,
        audioUrl,
        audio2Url,
        videoSegments,
        stickers,
        textClips,
        logoOverlay,
        chromaKey,
        transitionType,
        transitionDuration,
        videoFormat,
        brightness: filters.brightness,
        contrast: filters.contrast,
        saturation: filters.saturation,
        rotation: transform.rotation,
        flipH: transform.flipH,
        flipV: transform.flipV,
        fadeIn: fades.fadeIn,
        fadeOut: fades.fadeOut,
        audioFadeIn,
        audioFadeOut,
        noiseReduce,
        v1Volume,
        v1Muted: isVideoMuted,
        v2Volume,
        v2Muted: isV2Muted,
        a1Volume,
        a1Muted: isAudioMuted,
        a1Start: a1TrimStart,
        a1End: a1TrimEnd > 0 ? a1TrimEnd : audioDuration,
        a2Volume,
        a2Muted: isAudio2Muted,
        a2Start: a2TrimStart,
        a2End: a2TrimEnd > 0 ? a2TrimEnd : audio2Duration,
        totalDuration,
        sourceWidth: videoRef.current?.videoWidth || v2Ref.current?.videoWidth || 960,
        sourceHeight: videoRef.current?.videoHeight || v2Ref.current?.videoHeight || 540,
        onProgress: setExportProgress,
        signal: controller.signal,
      });

      const base = (fileName ? fileName.replace(/\.[^.]+$/, "") : "expert-editing-export")
        .replace(/[^a-zA-Z0-9_-]+/g, "-")
        .slice(0, 40);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${base || "expert-editing-export"}.webm`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast("Video exported (.webm)");
    } catch (err) {
      if (!controller.signal.aborted) {
        const msg = err instanceof Error ? err.message : "Could not export video.";
        setExportError(msg);
      }
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
      }
      setIsExporting(false);
    }
  };

  const handleGenerateCaptions = async (language: "ur-PK" | "en-US") => {
    const sourceFile = audioFile || videoFile;
    if (!sourceFile || isGeneratingCaptions) return;

    setIsGeneratingCaptions(true);
    setCaptionsError(null);

    try {
      const compact = await prepareCompactWavBase64(sourceFile, 8000);
      const res = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64: compact.audioBase64,
          mimeType: compact.mimeType,
          language,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof data?.error === "string"
            ? data.error
            : "Could not generate captions right now."
        );
      }

      const transcript = typeof data?.transcript === "string" ? data.transcript.trim() : "";
      if (!transcript) {
        throw new Error("No speech detected in the audio.");
      }

      const words = transcript.split(/\s+/).filter(Boolean);
      const chunkSize = 6;
      const chunks: string[] = [];
      for (let i = 0; i < words.length; i += chunkSize) {
        chunks.push(words.slice(i, i + chunkSize).join(" "));
      }

      const span = Math.max(compact.duration, totalDuration || 4);
      const segDur = span / Math.max(1, chunks.length);
      const stamp = Date.now();
      const newClips: TextClip[] = chunks.map((text, idx) => ({
        id: `cap_${stamp}_${idx}`,
        text,
        startTime: Number((idx * segDur).toFixed(2)),
        endTime: Number(((idx + 1) * segDur).toFixed(2)),
        x: 50,
        y: 84,
        color: "#FFFFFF",
        size: "md",
        hasBg: true,
      }));

      setTextClips((prev) => [...prev, ...newClips]);
      setSelectedTextId(newClips[0]?.id ?? null);
      showToast(`Added ${newClips.length} captions to T1`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not generate captions.";
      setCaptionsError(msg);
    } finally {
      setIsGeneratingCaptions(false);
    }
  };

  const handleAutoSilenceCut = async () => {
    const sourceFile = videoFile || audioFile;
    if (!sourceFile || isCuttingSilence) return;
    setIsCuttingSilence(true);
    try {
      const { intervals } = await detectActiveSpeechSegments(sourceFile);
      if (intervals.length === 0) {
        showToast("No clear pauses found to remove");
        return;
      }
      if (videoSegments.length > 0) pushUndo(videoSegments);
      const nextSegs: VideoSegment[] = intervals.map((iv) => ({
        id: createSegmentId(),
        sourceStart: iv.start,
        sourceEnd: iv.end,
        speed: 1,
      }));
      setVideoSegments(nextSegs);
      setSelectedSegmentId(nextSegs[0]?.id ?? null);
      setCurrentTime(0);
      syncVideoToTimelineTime(0, buildTimelineLayout(nextSegs));
      showToast(`Removed silences — kept ${nextSegs.length} clips`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not detect silence.";
      showToast(msg);
    } finally {
      setIsCuttingSilence(false);
    }
  };

  const handleLoadLogoFile = (file: File) => {
    if (!file.type.startsWith("image/")) return;
    if (logoOverlay?.url) URL.revokeObjectURL(logoOverlay.url);
    const url = URL.createObjectURL(file);
    setLogoOverlay({
      url,
      fileName: file.name,
      x: 16,
      y: 16,
      size: 16,
      opacity: 0.9,
    });
    showToast("Logo watermark added");
  };

  const handleLogoStageDragMove = (e: React.PointerEvent<HTMLImageElement>) => {
    if (!logoDragRef.current || !previewFrameRef.current) return;
    const rect = previewFrameRef.current.getBoundingClientRect();
    const isForcedRotated = window.matchMedia("(orientation: portrait)").matches;
    const rawX = isForcedRotated
      ? (e.clientY - rect.top) / (rect.height || 1)
      : (e.clientX - rect.left) / (rect.width || 1);
    const rawY = isForcedRotated
      ? 1 - (e.clientX - rect.left) / (rect.width || 1)
      : (e.clientY - rect.top) / (rect.height || 1);
    const x = Math.min(92, Math.max(8, rawX * 100));
    const y = Math.min(92, Math.max(8, rawY * 100));
    setLogoOverlay((prev) => (prev ? { ...prev, x, y } : null));
  };

  const handleImportProjectFile = async (file: File) => {
    try {
      const text = await file.text();
      const data = JSON.parse(text) as Partial<SavedProjectData>;
      if (!data || typeof data !== "object") {
        throw new Error("Invalid project file.");
      }
      if (data.videoFormat === "original" || data.videoFormat === "9:16" || data.videoFormat === "16:9") {
        setVideoFormat(data.videoFormat);
      }
      if (Array.isArray(data.videoSegments)) setVideoSegments(data.videoSegments);
      if (Array.isArray(data.stickers)) setStickers(data.stickers);
      if (Array.isArray(data.textClips)) setTextClips(data.textClips);
      if (typeof data.isVideoMuted === "boolean") setIsVideoMuted(data.isVideoMuted);
      if (typeof data.isV2Muted === "boolean") setIsV2Muted(data.isV2Muted);
      if (typeof data.isAudioMuted === "boolean") setIsAudioMuted(data.isAudioMuted);
      if (typeof data.isAudio2Muted === "boolean") setIsAudio2Muted(data.isAudio2Muted);
      if (typeof data.v1Volume === "number") setV1Volume(Math.max(0, Math.min(1, data.v1Volume)));
      if (typeof data.v2Volume === "number") setV2Volume(Math.max(0, Math.min(1, data.v2Volume)));
      if (typeof data.a1Volume === "number") setA1Volume(Math.max(0, Math.min(1, data.a1Volume)));
      if (typeof data.a2Volume === "number") setA2Volume(Math.max(0, Math.min(1, data.a2Volume)));
      if (data.filters) setFilters(data.filters);
      if (data.transform) setTransform(data.transform);
      if (data.fades) setFades(data.fades);
      if (typeof data.audioFadeIn === "number") setAudioFadeIn(data.audioFadeIn);
      if (typeof data.audioFadeOut === "number") setAudioFadeOut(data.audioFadeOut);
      if (typeof data.noiseReduce === "boolean") setNoiseReduce(data.noiseReduce);
      if (
        data.transitionType === "none" ||
        data.transitionType === "crossfade" ||
        data.transitionType === "slide" ||
        data.transitionType === "zoom"
      ) {
        setTransitionType(data.transitionType);
      }
      if (typeof data.transitionDuration === "number") setTransitionDuration(data.transitionDuration);
      if (data.chromaKey) setChromaKey(data.chromaKey);
      if (typeof data.timelineZoom === "number") setTimelineZoom(data.timelineZoom);
      if (typeof data.ttsText === "string") {
        setTtsDraft({
          text: data.ttsText,
          language: data.ttsLanguage === "en-US" ? "en-US" : "ur-PK",
          voice: data.ttsVoice || "Puck",
          style: typeof data.ttsStyle === "string" ? data.ttsStyle : "",
        });
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      showToast("Project loaded — re-select media files if needed");
    } catch {
      showToast("Could not open project file");
    }
  };

  // Offline / online status listener + logo cleanup
  useEffect(() => {
    const onOffline = () => showToast("Offline mode — local editing active");
    const onOnline = () => showToast("Back online");
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [showToast]);

  useEffect(() => {
    return () => {
      if (logoOverlay?.url) URL.revokeObjectURL(logoOverlay.url);
    };
  }, [logoOverlay?.url]);

  // Apply live noise-reduction Web Audio graph when toggled
  useEffect(() => {
    if (audioRef.current && audioUrl && (noiseReduce || audioFadeIn > 0 || audioFadeOut > 0)) {
      ensureAudioEnhancer(audioRef.current, noiseReduce, isAudioMuted ? 0 : a1Volume);
      audioRef.current.volume = 1;
    }
  }, [noiseReduce, audioFadeIn, audioFadeOut, a1Volume, isAudioMuted, audioUrl]);

  useEffect(() => {
    if (audio2Ref.current && audio2Url && (noiseReduce || audioFadeIn > 0 || audioFadeOut > 0)) {
      ensureAudioEnhancer(audio2Ref.current, noiseReduce, isAudio2Muted ? 0 : a2Volume);
      audio2Ref.current.volume = 1;
    }
  }, [noiseReduce, audioFadeIn, audioFadeOut, a2Volume, isAudio2Muted, audio2Url]);

  // Live Chroma Key canvas rendering for V2 preview
  useEffect(() => {
    if (!chromaKey.enabled || !v2Url) return;
    let rafId = 0;
    const renderLoop = () => {
      const vid = v2Ref.current;
      const canvas = v2ChromaCanvasRef.current;
      if (vid && canvas && vid.readyState >= 2) {
        const w = Math.min(360, vid.videoWidth || 320);
        const h = Math.max(2, Math.round(w * ((vid.videoHeight || 180) / Math.max(1, vid.videoWidth || 320))));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(vid, 0, 0, w, h);
          applyChromaKeyToCanvas(ctx, w, h, chromaKey);
        }
      }
      rafId = window.requestAnimationFrame(renderLoop);
    };
    rafId = window.requestAnimationFrame(renderLoop);
    return () => window.cancelAnimationFrame(rafId);
  }, [chromaKey, v2Url]);

  const buildProjectSnapshot = (): SavedProjectData => ({
    savedAt: new Date().toISOString(),
    videoFileName: fileName,
    v2FileName,
    audioFileName,
    audio2FileName,
    videoFormat,
    isVideoMuted,
    isV2Muted,
    isAudioMuted,
    isAudio2Muted,
    timelineZoom,
    videoSegments,
    stickers,
    textClips,
    ttsText: ttsDraft.text,
    ttsLanguage: ttsDraft.language,
    ttsVoice: ttsDraft.voice,
    ttsStyle: ttsDraft.style,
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
  });

  const handleSaveProject = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(buildProjectSnapshot()));
      showToast("Project saved");
    } catch {
      showToast("Could not save project");
    }
  };

  const handleSaveProjectAs = () => {
    const snapshot = buildProjectSnapshot();
    const base = (fileName ? fileName.replace(/\.[^.]+$/, "") : "expert-editing-project")
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .slice(0, 40);
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${base || "expert-editing-project"}.expertstudio.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("Saved project file");
  };

  const handleNewProject = () => {
    pauseAll();
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    if (v2Url) URL.revokeObjectURL(v2Url);
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    if (audio2Url) URL.revokeObjectURL(audio2Url);
    if (logoOverlay?.url) URL.revokeObjectURL(logoOverlay.url);
    setVideoFile(null);
    setVideoUrl(null);
    setFileName("");
    setSourceVideoDuration(0);
    setVideoSegments([]);
    setSelectedSegmentId(null);
    activeSegmentIdRef.current = null;
    setUndoStack([]);
    setRedoStack([]);
    setVideoFormat("original");
    setV2Url(null);
    setV2FileName("");
    setV2Duration(0);
    setIsV2Muted(false);
    setStickers([]);
    setSelectedStickerId(null);
    setTextClips([]);
    setSelectedTextId(null);
    setAudioFile(null);
    setAudioUrl(null);
    setAudioFileName("");
    setAudioDuration(0);
    setAudioPeaks([]);
    setA1TrimStart(0);
    setA1TrimEnd(0);
    setAudio2Url(null);
    setAudio2FileName("");
    setAudio2Duration(0);
    setAudio2Peaks([]);
    setA2TrimStart(0);
    setA2TrimEnd(0);
    setV1Volume(1);
    setV2Volume(1);
    setA1Volume(1);
    setA2Volume(1);
    setFilters({ brightness: 100, contrast: 100, saturation: 100 });
    setTransform({ rotation: 0, flipH: false, flipV: false });
    setFades({ fadeIn: 0, fadeOut: 0 });
    setAudioFadeIn(0);
    setAudioFadeOut(0);
    setNoiseReduce(false);
    setTransitionType("none");
    setTransitionDuration(0.5);
    setChromaKey({ enabled: false, color: "green", tolerance: 65 });
    setLogoOverlay(null);
    setIsFrozen(false);
    setFrozenFrameUrl(null);
    setExportError(null);
    setCaptionsError(null);
    setCurrentTime(0);
    setIsVideoMuted(false);
    setIsAudioMuted(false);
    setIsAudio2Muted(false);
    setTimelineZoom(1);
    setIsVideoPopupOpen(false);
    setExtractError(null);
    showToast("Cleared workspace");
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.type.startsWith("video/")) {
      loadVideoFile(file);
    } else if (file.type.startsWith("audio/")) {
      loadAudioFile(file);
    }
  };

  const togglePlay = () => {
    if (!videoUrl && !v2Url && !audioUrl && !audio2Url) return;

    if (isPlaying) {
      pauseAll();
      return;
    }

    const startTime =
      totalDuration > 0 && currentTime >= totalDuration - 0.1 ? 0 : currentTime;

    const promises: Promise<void>[] = [];
    setIsFrozen(false);
    setFrozenFrameUrl(null);
    if (videoRef.current && videoUrl) {
      videoRef.current.muted = isVideoMuted;
      videoRef.current.volume = v1Volume;
      if (startTime < editedVideoDuration || editedVideoDuration === 0) {
        syncVideoToTimelineTime(startTime);
        promises.push(videoRef.current.play());
      }
    }
    if (v2Ref.current && v2Url) {
      v2Ref.current.muted = isV2Muted;
      v2Ref.current.volume = v2Volume;
      if (startTime < v2Duration || v2Duration === 0) {
        v2Ref.current.currentTime = startTime;
        promises.push(v2Ref.current.play());
      }
    }
    if (audioRef.current && audioUrl) {
      audioRef.current.muted = isAudioMuted;
      audioRef.current.volume = a1Volume;
      const effA1End = a1TrimEnd > 0 ? a1TrimEnd : audioDuration;
      if (startTime < effA1End || effA1End === 0) {
        audioRef.current.currentTime = Math.max(a1TrimStart, startTime);
        promises.push(audioRef.current.play());
      }
    }
    if (audio2Ref.current && audio2Url) {
      audio2Ref.current.muted = isAudio2Muted;
      audio2Ref.current.volume = a2Volume;
      const effA2End = a2TrimEnd > 0 ? a2TrimEnd : audio2Duration;
      if (startTime < effA2End || effA2End === 0) {
        audio2Ref.current.currentTime = Math.max(a2TrimStart, startTime);
        promises.push(audio2Ref.current.play());
      }
    }

    setCurrentTime(startTime);
    setIsPlaying(true);
    Promise.allSettled(promises).then((results) => {
      const anyPlaying = results.some((r) => r.status === "fulfilled");
      if (!anyPlaying) setIsPlaying(false);
    });
  };

  const handleSeek = (nextTime: number) => {
    const clamped = Math.min(totalDuration || 0, Math.max(0, nextTime));
    if (videoUrl) {
      const hit = findLayoutAtTime(timelineLayout, clamped);
      if (hit && videoRef.current) {
        activeSegmentIdRef.current = hit.item.segment.id;
        setSelectedSegmentId(hit.item.segment.id);
        videoRef.current.playbackRate = hit.item.segment.speed || 1;
        videoRef.current.currentTime = hit.sourceTime;
      }
    }
    if (v2Ref.current && v2Url) {
      v2Ref.current.currentTime = Math.min(v2Duration || clamped, clamped);
    }
    if (audioRef.current && audioUrl) {
      const effA1End = a1TrimEnd > 0 ? a1TrimEnd : audioDuration || clamped;
      audioRef.current.currentTime = Math.max(a1TrimStart, Math.min(effA1End, clamped));
    }
    if (audio2Ref.current && audio2Url) {
      const effA2End = a2TrimEnd > 0 ? a2TrimEnd : audio2Duration || clamped;
      audio2Ref.current.currentTime = Math.max(a2TrimStart, Math.min(effA2End, clamped));
    }
    setCurrentTime(clamped);
  };

  const anySiblingStillPlaying = () => {
    const checks = [
      videoUrl && videoRef.current && !videoRef.current.paused && !videoRef.current.ended,
      v2Url && v2Ref.current && !v2Ref.current.paused && !v2Ref.current.ended,
      audioUrl && audioRef.current && !audioRef.current.paused && !audioRef.current.ended,
      audio2Url && audio2Ref.current && !audio2Ref.current.paused && !audio2Ref.current.ended,
    ];
    return checks.some(Boolean);
  };

  const handleVideoTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const vid = e.currentTarget;
    if (timelineLayout.length === 0) {
      setCurrentTime(vid.currentTime);
      return;
    }

    const activeIdx = timelineLayout.findIndex(
      (item) => item.segment.id === activeSegmentIdRef.current
    );
    const currentItem =
      activeIdx >= 0 ? timelineLayout[activeIdx] : timelineLayout[0];
    if (!currentItem) return;

    const { segment, start, index } = currentItem;
    const srcTime = vid.currentTime;

    if (srcTime >= segment.sourceEnd - 0.04) {
      const nextItem = timelineLayout[index + 1];
      if (nextItem && !vid.paused) {
        activeSegmentIdRef.current = nextItem.segment.id;
        vid.playbackRate = nextItem.segment.speed || 1;
        vid.currentTime = nextItem.segment.sourceStart;
        setCurrentTime(nextItem.start);
        return;
      }

      if (!vid.paused) {
        vid.pause();
        setCurrentTime(currentItem.end);
        if (!anySiblingStillPlaying()) {
          setIsPlaying(false);
        }
        return;
      }
    }

    const localOffset = Math.max(0, srcTime - segment.sourceStart) / (segment.speed || 1);
    setCurrentTime(Math.min(currentItem.end, start + localOffset));
  };

  const handleClearVideo = () => {
    pauseAll();
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoFile(null);
    setVideoUrl(null);
    setFileName("");
    setSourceVideoDuration(0);
    setVideoSegments([]);
    setSelectedSegmentId(null);
    activeSegmentIdRef.current = null;
    setUndoStack([]);
    setRedoStack([]);
    setCurrentTime(0);
    setIsVideoPopupOpen(false);
    setExtractError(null);
    setIsFrozen(false);
    setFrozenFrameUrl(null);
  };

  const handleClearV2 = () => {
    if (v2Ref.current) v2Ref.current.pause();
    if (v2Url) URL.revokeObjectURL(v2Url);
    setV2Url(null);
    setV2FileName("");
    setV2Duration(0);
    if (!anySiblingStillPlaying()) setIsPlaying(false);
  };

  const handleClearAudio = () => {
    if (audioRef.current) audioRef.current.pause();
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioFile(null);
    setAudioUrl(null);
    setAudioFileName("");
    setAudioDuration(0);
    setAudioPeaks([]);
    setA1TrimStart(0);
    setA1TrimEnd(0);
    if (!anySiblingStillPlaying()) setIsPlaying(false);
  };

  const handleClearAudio2 = () => {
    if (audio2Ref.current) audio2Ref.current.pause();
    if (audio2Url) URL.revokeObjectURL(audio2Url);
    setAudio2Url(null);
    setAudio2FileName("");
    setAudio2Duration(0);
    setAudio2Peaks([]);
    setA2TrimStart(0);
    setA2TrimEnd(0);
    if (!anySiblingStillPlaying()) setIsPlaying(false);
  };

  const handleTtsDraftChange = useCallback(
    (draft: { text: string; language: TtsLanguage; voice: TtsVoice; style: string }) => {
      setTtsDraft(draft);
    },
    []
  );

  const handleSendTtsToTimeline = (file: File) => {
    loadAudioFile(file);
    setActivePage("editor");
    showToast("TTS audio added to A1");
  };

  const frameClass =
    videoFormat === "9:16"
      ? "h-full aspect-[9/16] max-w-full rounded-sm overflow-hidden border border-[#2A3241] bg-black"
      : videoFormat === "16:9"
      ? "aspect-video max-w-full max-h-full w-auto h-full rounded-sm overflow-hidden border border-[#2A3241] bg-black"
      : "w-full h-full";

  const videoFitClass =
    videoFormat === "original" ? "w-full h-full object-contain" : "w-full h-full object-cover";

  const railBtnClass =
    "w-full flex flex-col items-center justify-center gap-0.5 py-1 px-1 rounded-lg text-[9px] sm:text-[10px] font-medium leading-tight text-[#CBD5E1] hover:text-white hover:bg-[#1C222D] disabled:text-[#475569] disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-not-allowed text-center";

  const showV2Overlay = Boolean(v2Url && (v2Duration === 0 || currentTime <= v2Duration));
  const videoFilterCss = `brightness(${filters.brightness}%) contrast(${filters.contrast}%) saturate(${filters.saturation}%)`;

  // Compute live split transition styling on V1
  let v1TransitionAlpha = 1;
  let v1TransitionExtra = "";
  if (
    transitionType !== "none" &&
    transitionDuration > 0 &&
    playheadHit &&
    playheadHit.item.index > 0
  ) {
    const intoSeg = currentTime - playheadHit.item.start;
    if (intoSeg >= 0 && intoSeg < transitionDuration) {
      const p = Math.min(1, intoSeg / transitionDuration);
      const ease = 1 - Math.pow(1 - p, 2);
      if (transitionType === "crossfade") {
        v1TransitionAlpha = ease;
      } else if (transitionType === "slide") {
        v1TransitionExtra = `translateX(${((1 - ease) * 32).toFixed(1)}%) `;
        v1TransitionAlpha = 0.4 + ease * 0.6;
      } else if (transitionType === "zoom") {
        v1TransitionExtra = `scale(${(1.18 - ease * 0.18).toFixed(3)}) `;
        v1TransitionAlpha = 0.45 + ease * 0.55;
      }
    }
  }

  const videoTransformCss = `${v1TransitionExtra}rotate(${transform.rotation}deg) scaleX(${
    transform.flipH ? -1 : 1
  }) scaleY(${transform.flipV ? -1 : 1})`;

  let fadeBlackAlpha = 0;
  if (totalDuration > 0) {
    if (fades.fadeIn > 0 && currentTime < fades.fadeIn) {
      fadeBlackAlpha = Math.max(fadeBlackAlpha, 1 - currentTime / fades.fadeIn);
    }
    if (fades.fadeOut > 0 && currentTime > totalDuration - fades.fadeOut) {
      fadeBlackAlpha = Math.max(
        fadeBlackAlpha,
        (currentTime - (totalDuration - fades.fadeOut)) / fades.fadeOut
      );
    }
  }
  fadeBlackAlpha = Math.min(1, Math.max(0, fadeBlackAlpha));

  return (
    <div className="landscape-shell bg-[#0E1014] text-[#F1F5F9] flex flex-col">
      <input
        ref={videoInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) loadVideoFile(f);
          e.target.value = "";
        }}
      />
      <input
        ref={v2InputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) loadV2File(f);
          e.target.value = "";
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/mpeg,audio/wav,audio/mp4,audio/ogg,audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) loadAudioFile(f);
          e.target.value = "";
        }}
      />
      <input
        ref={audio2InputRef}
        type="file"
        accept="audio/mpeg,audio/wav,audio/mp4,audio/ogg,audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) loadAudio2File(f);
          e.target.value = "";
        }}
      />

      <input
        ref={projectInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportProjectFile(f);
          e.target.value = "";
        }}
      />
      <input
        ref={logoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadLogoFile(f);
          e.target.value = "";
        }}
      />

      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            setAudioDuration(Number.isFinite(el.duration) ? el.duration : 0);
            el.muted = isAudioMuted;
            el.volume = a1Volume;
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            const effEnd = a1TrimEnd > 0 ? a1TrimEnd : el.duration || audioDuration;
            if (noiseReduce || audioFadeIn > 0 || audioFadeOut > 0) {
              const factor = computeAudioFadeFactor(
                el.currentTime,
                a1TrimStart,
                effEnd,
                audioFadeIn,
                audioFadeOut
              );
              const node = ensureAudioEnhancer(
                el,
                noiseReduce,
                (isAudioMuted ? 0 : a1Volume) * factor
              );
              if (node) el.volume = 1;
            }
            if (a1TrimEnd > 0 && el.currentTime >= a1TrimEnd && !el.paused) {
              el.pause();
              if (!anySiblingStillPlaying()) setIsPlaying(false);
            }
            if (!videoUrl || videoRef.current?.paused || videoRef.current?.ended) {
              setCurrentTime(el.currentTime);
            }
          }}
          onEnded={() => {
            if (!anySiblingStillPlaying()) setIsPlaying(false);
          }}
          className="hidden"
        />
      )}

      {audio2Url && (
        <audio
          ref={audio2Ref}
          src={audio2Url}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            setAudio2Duration(Number.isFinite(el.duration) ? el.duration : 0);
            el.muted = isAudio2Muted;
            el.volume = a2Volume;
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            const effEnd = a2TrimEnd > 0 ? a2TrimEnd : el.duration || audio2Duration;
            if (noiseReduce || audioFadeIn > 0 || audioFadeOut > 0) {
              const factor = computeAudioFadeFactor(
                el.currentTime,
                a2TrimStart,
                effEnd,
                audioFadeIn,
                audioFadeOut
              );
              const node = ensureAudioEnhancer(
                el,
                noiseReduce,
                (isAudio2Muted ? 0 : a2Volume) * factor
              );
              if (node) el.volume = 1;
            }
            if (a2TrimEnd > 0 && el.currentTime >= a2TrimEnd && !el.paused) {
              el.pause();
              if (!anySiblingStillPlaying()) setIsPlaying(false);
            }
            if (
              (!videoUrl || videoRef.current?.paused || videoRef.current?.ended) &&
              (!audioUrl || audioRef.current?.paused || audioRef.current?.ended)
            ) {
              setCurrentTime(el.currentTime);
            }
          }}
          onEnded={() => {
            if (!anySiblingStillPlaying()) setIsPlaying(false);
          }}
          className="hidden"
        />
      )}

      {activePage === "tts" ? (
        <TextToSpeechPage
          initialText={ttsDraft.text}
          initialLanguage={ttsDraft.language}
          initialVoice={ttsDraft.voice}
          initialStyle={ttsDraft.style}
          onDraftChange={handleTtsDraftChange}
          onBack={() => setActivePage("editor")}
          onSendToTimeline={handleSendTtsToTimeline}
        />
      ) : (
        <>
          {/* Minimal Landscape Header */}
          <header className="h-10 sm:h-12 px-3 sm:px-5 border-b border-[#202630] bg-[#11141A] flex items-center justify-between gap-3 shrink-0">
            <span className="font-display text-sm sm:text-base font-bold tracking-tight text-[#F1F5F9] whitespace-nowrap shrink-0">
              Expert Editing Studio
            </span>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-1 sm:py-1.5 text-xs font-medium text-white bg-[#E05A33] hover:bg-[#EB6B46] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {videoUrl ? "Change Video" : "Upload Video"}
              </button>
            </div>
          </header>

          {/* Landscape Workspace: Narrow Left Tool Rail (1) + Video Preview (2) & Multi-Track Timeline */}
          <div className="flex-1 min-h-0 flex flex-row overflow-hidden">
            {/* Panel 1 — Narrow vertical tool rail */}
            <aside
              aria-label="Tools panel"
              className="h-full w-[72px] sm:w-[88px] bg-[#12151B] border-r border-[#242B37] shrink-0 flex flex-col gap-1 p-1.5 overflow-y-auto"
            >
              <button
                type="button"
                onClick={() => {
                  pauseAll();
                  setActivePage("tts");
                }}
                aria-label="Open Text to Speech"
                className="w-full flex flex-col items-center justify-center gap-0.5 py-2 px-1 rounded-lg text-[9px] sm:text-[10px] font-medium leading-tight text-[#FDBA74] bg-[#E05A33]/12 hover:bg-[#E05A33]/22 border border-[#E05A33]/40 transition-colors cursor-pointer text-center"
              >
                <AudioLines className="w-4 h-4 text-[#E05A33]" />
                <span>TTS</span>
              </button>

              <div className="h-px bg-[#202630] my-0.5 shrink-0" />

              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                aria-label="Import Video"
                className={railBtnClass}
              >
                <Upload className="w-3.5 h-3.5 text-[#7DD3FC]" />
                <span>Video</span>
              </button>

              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                aria-label="Add Audio"
                className={railBtnClass}
              >
                <Music className="w-3.5 h-3.5 text-[#6EE7B7]" />
                <span>Audio</span>
              </button>

              <button
                type="button"
                onClick={handleExtractAudio}
                disabled={!videoFile || isExtractingAudio}
                aria-label="Extract Audio"
                className={railBtnClass}
              >
                {isExtractingAudio ? (
                  <Loader2 className="w-3.5 h-3.5 text-[#6EE7B7] animate-spin" />
                ) : (
                  <AudioWaveform className="w-3.5 h-3.5 text-[#6EE7B7]" />
                )}
                <span>Extract</span>
              </button>

              <div className="h-px bg-[#202630] my-0.5 shrink-0" />

              <button
                type="button"
                onClick={handleSaveProject}
                aria-label="Save project"
                className={railBtnClass}
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>

              <button
                type="button"
                onClick={handleSaveProjectAs}
                aria-label="Save project as file"
                className={railBtnClass}
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Save As</span>
              </button>

              <button
                type="button"
                onClick={() => projectInputRef.current?.click()}
                aria-label="Open saved project file"
                className={railBtnClass}
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#FDE047]" />
                <span>Open</span>
              </button>

              <button
                type="button"
                onClick={handleNewProject}
                aria-label="New project"
                className={`${railBtnClass} mt-auto`}
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#94A3B8]" />
                <span>New</span>
              </button>
            </aside>

            {/* Right Workspace: Video Preview docked near Left Panel + Multi-Track Timeline */}
            <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
              {/* Panel 2 Area — Video Preview + Scrollable Settings Panel */}
              <main className="flex-1 min-w-0 min-h-0 flex flex-row items-stretch gap-1.5 sm:gap-2 p-1.5 sm:p-2 overflow-hidden bg-[#0E1014]">
                <section className="h-full aspect-video max-w-[58%] min-w-[200px] shrink-0 lg:max-w-none lg:flex-1 lg:aspect-auto rounded-xl bg-[#14171D] border border-[#242B37] overflow-hidden flex flex-col">
                  {/* Panel Header */}
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1 sm:px-3.5 sm:py-1.5 border-b border-[#202630] bg-[#12151B] shrink-0">
                    <div className="flex items-center gap-1.5 min-w-0 text-[10px] sm:text-xs text-[#94A3B8]">
                      <span className="font-medium text-[#E2E8F0] whitespace-nowrap">
                        Preview
                      </span>
                      {fileName && (
                        <>
                          <span aria-hidden="true" className="hidden sm:inline">·</span>
                          <span className="hidden sm:inline truncate max-w-[200px]">
                            {fileName}
                          </span>
                        </>
                      )}
                      {totalDuration > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular whitespace-nowrap">
                            {formatTime(totalDuration)}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div
                        role="group"
                        aria-label="Video format size"
                        className="flex items-center bg-[#0B0D11] border border-[#242B37] rounded-md p-0.5"
                      >
                        {FORMAT_OPTIONS.map((option) => {
                          const active = videoFormat === option.id;
                          return (
                            <button
                              key={option.id}
                              type="button"
                              onClick={() => setVideoFormat(option.id)}
                              aria-pressed={active}
                              className={`px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                                active
                                  ? "bg-[#E05A33] text-white"
                                  : "text-[#94A3B8] hover:text-[#F1F5F9]"
                              }`}
                            >
                              {option.label}
                            </button>
                          );
                        })}
                      </div>

                      {videoUrl && (
                        <button
                          type="button"
                          onClick={handleClearVideo}
                          aria-label="Remove video"
                          className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] sm:text-xs font-medium text-[#94A3B8] hover:text-[#FCA5A5] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                          <span className="hidden sm:inline">Remove</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Landscape Video Preview Stage with V2 PiP + Live Draggable Stickers */}
                  <div
                    className={`relative flex-1 min-h-0 w-full bg-[#080A0D] flex items-center justify-center overflow-hidden p-1 transition-colors ${
                      isDragging ? "ring-2 ring-inset ring-[#E05A33] bg-[#E05A33]/10" : ""
                    }`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                  >
                    <div
                      ref={previewFrameRef}
                      className={`relative flex items-center justify-center ${
                        videoUrl || v2Url || activeStickers.length > 0 || activeTextClips.length > 0
                          ? frameClass
                          : "w-full h-full"
                      }`}
                    >
                      {videoUrl ? (
                        <video
                          ref={videoRef}
                          src={videoUrl}
                          playsInline
                          onPointerDown={handleVideoPointerDown}
                          onPointerMove={handleVideoPointerMove}
                          onPointerUp={cancelPreviewLongPress}
                          onPointerCancel={cancelPreviewLongPress}
                          onPointerLeave={cancelPreviewLongPress}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            cancelPreviewLongPress();
                            openVideoPopup();
                          }}
                          onClick={() => {
                            if (didLongPressRef.current) {
                              didLongPressRef.current = false;
                              return;
                            }
                            togglePlay();
                          }}
                          onLoadedMetadata={(e) => {
                            const vid = e.currentTarget;
                            const dur = Number.isFinite(vid.duration) ? vid.duration : 0;
                            setSourceVideoDuration(dur);
                            vid.muted = isVideoMuted;
                            vid.volume = v1Volume;
                            if (dur > 0) {
                              const initialSeg: VideoSegment = {
                                id: createSegmentId(),
                                sourceStart: 0,
                                sourceEnd: dur,
                                speed: 1,
                              };
                              setVideoSegments([initialSeg]);
                              setSelectedSegmentId(initialSeg.id);
                              activeSegmentIdRef.current = initialSeg.id;
                            }
                          }}
                          onTimeUpdate={handleVideoTimeUpdate}
                          onEnded={() => {
                            if (!anySiblingStillPlaying()) setIsPlaying(false);
                          }}
                          style={{
                            filter: videoFilterCss,
                            transform: videoTransformCss,
                            opacity: v1TransitionAlpha,
                          }}
                          className={`${videoFitClass} cursor-pointer select-none`}
                        />
                      ) : !v2Url ? (
                        <button
                          type="button"
                          onClick={() => videoInputRef.current?.click()}
                          className="flex flex-col items-center justify-center text-center px-4 py-2 cursor-pointer group"
                        >
                          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#1A1F28] border border-[#2A3241] group-hover:border-[#E05A33] flex items-center justify-center mb-2 transition-colors">
                            <Upload className="w-4 h-4 sm:w-5 sm:h-5 text-[#E05A33]" />
                          </div>
                          <p className="font-display text-xs sm:text-sm font-semibold text-[#F1F5F9] mb-0.5">
                            Video Preview Panel
                          </p>
                          <p className="text-[10px] sm:text-xs text-[#94A3B8]">
                            Click or drop an MP4, WebM, or MOV video here
                          </p>
                        </button>
                      ) : null}

                      {/* V2 Overlay Video (Picture-in-Picture) */}
                      {v2Url && (
                        <video
                          ref={v2Ref}
                          src={v2Url}
                          playsInline
                          onLoadedMetadata={(e) => {
                            const vid = e.currentTarget;
                            setV2Duration(Number.isFinite(vid.duration) ? vid.duration : 0);
                            vid.muted = isV2Muted;
                            vid.volume = v2Volume;
                          }}
                          onTimeUpdate={(e) => {
                            if (!videoUrl || videoRef.current?.paused || videoRef.current?.ended) {
                              setCurrentTime(e.currentTarget.currentTime);
                            }
                          }}
                          onEnded={() => {
                            if (!anySiblingStillPlaying()) setIsPlaying(false);
                          }}
                          style={{ filter: videoFilterCss }}
                          className={`absolute ${
                            videoUrl
                              ? "bottom-2 right-2 w-[30%] max-w-[156px] rounded-md border border-white/25 shadow-lg bg-black object-cover"
                              : "inset-0 w-full h-full object-contain"
                          } ${
                            showV2Overlay && !chromaKey.enabled
                              ? "opacity-100"
                              : "opacity-0 pointer-events-none"
                          } z-10`}
                        />
                      )}

                      {/* V2 Live Chroma Key Canvas Overlay */}
                      {v2Url && chromaKey.enabled && (
                        <canvas
                          ref={v2ChromaCanvasRef}
                          style={{ filter: videoFilterCss }}
                          className={`absolute pointer-events-none ${
                            videoUrl
                              ? "bottom-2 right-2 w-[30%] max-w-[156px] object-contain"
                              : "inset-0 w-full h-full object-contain"
                          } ${showV2Overlay ? "opacity-100" : "opacity-0"} z-10`}
                        />
                      )}

                      {/* Draggable Logo / Watermark Overlay */}
                      {logoOverlay && (
                        <img
                          src={logoOverlay.url}
                          alt="Logo watermark"
                          draggable={false}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            logoDragRef.current = true;
                            e.currentTarget.setPointerCapture(e.pointerId);
                          }}
                          onPointerMove={handleLogoStageDragMove}
                          onPointerUp={(e) => {
                            logoDragRef.current = false;
                            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                              e.currentTarget.releasePointerCapture(e.pointerId);
                            }
                          }}
                          onPointerCancel={() => {
                            logoDragRef.current = false;
                          }}
                          style={{
                            left: `${logoOverlay.x}%`,
                            top: `${logoOverlay.y}%`,
                            width: `${logoOverlay.size}%`,
                            opacity: logoOverlay.opacity,
                            transform: "translate(-50%, -50%)",
                          }}
                          className="absolute z-25 cursor-grab active:cursor-grabbing touch-none select-none"
                        />
                      )}

                      {/* Frozen Frame Overlay */}
                      {isFrozen && frozenFrameUrl && (
                        <img
                          src={frozenFrameUrl}
                          alt="Frozen video frame"
                          style={{
                            filter: videoFilterCss,
                            transform: videoTransformCss,
                          }}
                          className={`absolute inset-0 ${videoFitClass} pointer-events-none z-[5]`}
                        />
                      )}

                      {/* Live Draggable Text Overlays (T1) */}
                      {activeTextClips.map((clip) => {
                        const isSelected = clip.id === selectedTextId;
                        const isRtl = /[\u0600-\u06FF]/.test(clip.text);
                        const sizeClass =
                          clip.size === "sm"
                            ? "text-xs sm:text-sm"
                            : clip.size === "lg"
                            ? "text-lg sm:text-2xl"
                            : "text-sm sm:text-lg";
                        const fontClass =
                          clip.fontFamily === "mono"
                            ? "font-mono"
                            : clip.fontFamily === "display"
                            ? "font-display"
                            : clip.fontFamily === "urdu" || isRtl
                            ? "font-urdu"
                            : "";

                        const anim = clip.animation ?? "none";
                        const localT = currentTime - clip.startTime;
                        const animDur = 0.45;
                        let animOpacity = 1;
                        let animScale = 1;
                        let animY = 0;
                        if (anim !== "none" && localT >= 0 && localT < animDur) {
                          const p = Math.min(1, localT / animDur);
                          const ease = 1 - Math.pow(1 - p, 3);
                          if (anim === "fade") {
                            animOpacity = ease;
                          } else if (anim === "pop") {
                            animScale = 0.5 + ease * 0.5;
                            animOpacity = ease;
                          } else if (anim === "slide") {
                            animY = (1 - ease) * 28;
                            animOpacity = ease;
                          }
                        }

                        return (
                          <div
                            key={clip.id}
                            role="button"
                            tabIndex={0}
                            dir={isRtl ? "rtl" : "ltr"}
                            aria-label={`Move text ${clip.text}`}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelectedTextId(clip.id);
                              textDragRef.current = clip.id;
                              e.currentTarget.setPointerCapture(e.pointerId);
                            }}
                            onPointerMove={handleTextStageDragMove}
                            onPointerUp={(e) => {
                              textDragRef.current = null;
                              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                                e.currentTarget.releasePointerCapture(e.pointerId);
                              }
                            }}
                            onPointerCancel={() => {
                              textDragRef.current = null;
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              openTextEditor(clip);
                            }}
                            style={{
                              left: `${clip.x}%`,
                              top: `${clip.y}%`,
                              color: clip.color,
                              opacity: animOpacity,
                              transform: `translate(-50%, calc(-50% + ${animY}px)) scale(${animScale})`,
                            }}
                            className={`absolute z-30 max-w-[88%] px-2.5 py-1 rounded-md font-semibold text-center leading-snug cursor-grab active:cursor-grabbing touch-none select-none break-words ${sizeClass} ${fontClass} ${
                              clip.hasBg
                                ? "bg-black/65 backdrop-blur-[1px]"
                                : "drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
                            } ${isSelected ? "ring-2 ring-[#38BDF8]" : ""}`}
                          >
                            {clip.text}
                          </div>
                        );
                      })}

                      {/* Live Draggable Stickers (S1) */}
                      {activeStickers.map((sticker) => {
                        const isSelected = sticker.id === selectedStickerId;
                        return (
                          <div
                            key={sticker.id}
                            role="button"
                            tabIndex={0}
                            aria-label={`Move sticker ${sticker.emoji}`}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelectedStickerId(sticker.id);
                              stickerDragRef.current = sticker.id;
                              e.currentTarget.setPointerCapture(e.pointerId);
                            }}
                            onPointerMove={handleStickerStageDragMove}
                            onPointerUp={(e) => {
                              stickerDragRef.current = null;
                              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                                e.currentTarget.releasePointerCapture(e.pointerId);
                              }
                            }}
                            onPointerCancel={() => {
                              stickerDragRef.current = null;
                            }}
                            style={{
                              left: `${sticker.x}%`,
                              top: `${sticker.y}%`,
                              transform: `translate(-50%, -50%) scale(${sticker.scale})`,
                            }}
                            className={`absolute z-20 text-3xl sm:text-4xl leading-none cursor-grab active:cursor-grabbing touch-none select-none rounded-lg px-1 ${
                              isSelected ? "ring-2 ring-[#FACC15] bg-black/20" : ""
                            }`}
                          >
                            {sticker.emoji}
                          </div>
                        );
                      })}
                      {/* Fade In / Fade Out Overlay */}
                      {fadeBlackAlpha > 0 && (
                        <div
                          aria-hidden="true"
                          style={{ opacity: fadeBlackAlpha }}
                          className="absolute inset-0 bg-black pointer-events-none z-40"
                        />
                      )}
                    </div>
                  </div>
                </section>

                {/* Scrollable Settings Panel docked beside Video Preview */}
                <SettingsPanel
                  hasAnyMedia={Boolean(videoUrl || v2Url || audioUrl || audio2Url)}
                  hasVideo={Boolean(videoUrl)}
                  hasV2={Boolean(v2Url)}
                  hasA1={Boolean(audioUrl)}
                  hasA2={Boolean(audio2Url)}
                  currentTime={currentTime}
                  a1Duration={audioDuration}
                  a2Duration={audio2Duration}
                  a1TrimStart={a1TrimStart}
                  a1TrimEnd={a1TrimEnd}
                  a2TrimStart={a2TrimStart}
                  a2TrimEnd={a2TrimEnd}
                  v1Volume={v1Volume}
                  v2Volume={v2Volume}
                  a1Volume={a1Volume}
                  a2Volume={a2Volume}
                  filters={filters}
                  transform={transform}
                  fades={fades}
                  audioFadeIn={audioFadeIn}
                  audioFadeOut={audioFadeOut}
                  noiseReduce={noiseReduce}
                  transitionType={transitionType}
                  transitionDuration={transitionDuration}
                  chromaKey={chromaKey}
                  logoOverlay={logoOverlay}
                  isFrozen={isFrozen}
                  isExporting={isExporting}
                  exportProgress={exportProgress}
                  exportError={exportError}
                  isGeneratingCaptions={isGeneratingCaptions}
                  captionsError={captionsError}
                  isCuttingSilence={isCuttingSilence}
                  onVolumeChange={handleVolumeChange}
                  onTrimAudioAtPlayhead={handleTrimAudioAtPlayhead}
                  onResetAudioTrim={handleResetAudioTrim}
                  onAudioFadeChange={(next) => {
                    setAudioFadeIn(next.fadeIn);
                    setAudioFadeOut(next.fadeOut);
                  }}
                  onToggleNoiseReduce={() => setNoiseReduce((prev) => !prev)}
                  onFiltersChange={setFilters}
                  onRotate90={handleRotate90}
                  onToggleFlipH={handleToggleFlipH}
                  onToggleFlipV={handleToggleFlipV}
                  onToggleFreezeFrame={handleToggleFreezeFrame}
                  onCaptureFramePng={handleCaptureFramePng}
                  onFadesChange={setFades}
                  onTransitionChange={(type, dur) => {
                    setTransitionType(type);
                    setTransitionDuration(dur);
                  }}
                  onChromaKeyChange={setChromaKey}
                  onUploadLogoClick={() => logoInputRef.current?.click()}
                  onLogoChange={setLogoOverlay}
                  onAutoSilenceCut={handleAutoSilenceCut}
                  onExportVideo={handleExportVideo}
                  onCancelExport={handleCancelExport}
                  onGenerateCaptions={handleGenerateCaptions}
                />
              </main>

              {/* Multi-Track Timeline Panel (V2, V1, S1, A1, A2) */}
              <TimelinePanel
                videoUrl={videoUrl}
                fileName={fileName}
                sourceVideoDuration={sourceVideoDuration}
                videoSegments={videoSegments}
                selectedSegmentId={selectedSegmentId}
                v2Url={v2Url}
                v2FileName={v2FileName}
                v2Duration={v2Duration}
                isV2Muted={isV2Muted}
                stickers={stickers}
                selectedStickerId={selectedStickerId}
                textClips={textClips}
                selectedTextId={selectedTextId}
                audioUrl={audioUrl}
                audioFileName={audioFileName}
                audioDuration={audioDuration}
                audioPeaks={audioPeaks}
                isAudioMuted={isAudioMuted}
                audio2Url={audio2Url}
                audio2FileName={audio2FileName}
                audio2Duration={audio2Duration}
                audio2Peaks={audio2Peaks}
                isAudio2Muted={isAudio2Muted}
                duration={totalDuration}
                currentTime={currentTime}
                isPlaying={isPlaying}
                isVideoMuted={isVideoMuted}
                zoom={timelineZoom}
                canSplit={canSplit}
                canTrimStart={canTrimStart}
                canTrimEnd={canTrimEnd}
                canDelete={canDelete}
                canUndo={canUndo}
                canRedo={canRedo}
                selectedSpeed={selectedSpeed}
                onSeek={handleSeek}
                onSelectSegment={setSelectedSegmentId}
                onTrimSegmentEdge={handleTrimSegmentEdge}
                onSplit={handleSplitAtPlayhead}
                onTrimStart={handleTrimStartToPlayhead}
                onTrimEnd={handleTrimEndToPlayhead}
                onDeleteSegment={handleDeleteSelectedSegment}
                onCycleSpeed={handleCycleSpeed}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onTogglePlay={togglePlay}
                onToggleVideoMute={() => {
                  const next = !isVideoMuted;
                  if (videoRef.current) videoRef.current.muted = next;
                  setIsVideoMuted(next);
                }}
                onToggleV2Mute={() => {
                  const next = !isV2Muted;
                  if (v2Ref.current) v2Ref.current.muted = next;
                  setIsV2Muted(next);
                }}
                onToggleAudioMute={() => {
                  const next = !isAudioMuted;
                  if (audioRef.current) audioRef.current.muted = next;
                  setIsAudioMuted(next);
                }}
                onToggleAudio2Mute={() => {
                  const next = !isAudio2Muted;
                  if (audio2Ref.current) audio2Ref.current.muted = next;
                  setIsAudio2Muted(next);
                }}
                onUploadV2Click={() => v2InputRef.current?.click()}
                onDropV2={loadV2File}
                onRemoveV2={handleClearV2}
                onOpenStickerPicker={() => setIsStickerPickerOpen(true)}
                onSelectSticker={setSelectedStickerId}
                onTrimStickerEdge={handleTrimStickerEdge}
                onRemoveSticker={handleRemoveSticker}
                onOpenTextEditor={openTextEditor}
                onSelectText={setSelectedTextId}
                onTrimTextEdge={handleTrimTextEdge}
                onRemoveText={handleRemoveText}
                onUploadAudioClick={() => audioInputRef.current?.click()}
                onDropAudio={loadAudioFile}
                onRemoveAudio={handleClearAudio}
                onUploadAudio2Click={() => audio2InputRef.current?.click()}
                onDropAudio2={loadAudio2File}
                onRemoveAudio2={handleClearAudio2}
                onZoomChange={setTimelineZoom}
                onVideoLongPress={openVideoPopup}
              />
            </div>
          </div>

          {/* Long-Press Video Options Popup */}
          <VideoOptionsPopup
            isOpen={isVideoPopupOpen}
            fileName={fileName}
            isExtracting={isExtractingAudio}
            error={extractError}
            canSplit={canSplit}
            canTrimStart={canTrimStart}
            canTrimEnd={canTrimEnd}
            canDelete={canDelete}
            onClose={() => setIsVideoPopupOpen(false)}
            onSplit={handleSplitAtPlayhead}
            onTrimStart={handleTrimStartToPlayhead}
            onTrimEnd={handleTrimEndToPlayhead}
            onDelete={handleDeleteSelectedSegment}
            onExtractAudio={handleExtractAudio}
          />

          {/* Sticker Picker Popup */}
          <StickerPickerPopup
            isOpen={isStickerPickerOpen}
            onClose={() => setIsStickerPickerOpen(false)}
            onSelectSticker={handleAddSticker}
          />

          {/* Text Overlay Editor Popup */}
          <TextOverlayPopup
            isOpen={isTextPopupOpen}
            editingClip={editingTextClip}
            onClose={() => {
              setIsTextPopupOpen(false);
              setEditingTextClip(null);
            }}
            onSave={handleSaveTextClip}
            onDelete={handleRemoveText}
          />
        </>
      )}

      {/* Subtle Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-lg bg-[#1A1F28] border border-[#2F3847] text-[11px] font-medium text-[#F1F5F9] shadow-lg pointer-events-none whitespace-nowrap"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
