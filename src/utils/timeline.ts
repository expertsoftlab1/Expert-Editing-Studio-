export interface VideoSegment {
  id: string;
  sourceStart: number;
  sourceEnd: number;
  speed: number;
}

export interface TimelineSegmentLayout {
  segment: VideoSegment;
  index: number;
  start: number;
  end: number;
  duration: number;
}

export interface StickerClip {
  id: string;
  emoji: string;
  startTime: number;
  endTime: number;
  x: number; // 0..100 percent across preview stage
  y: number; // 0..100 percent down preview stage
  scale: number;
}

export type TextAnimation = "none" | "fade" | "pop" | "slide";
export type TextFont = "sans" | "display" | "urdu" | "mono";
export type TransitionType = "none" | "crossfade" | "slide" | "zoom";

export interface LogoOverlay {
  url: string;
  fileName: string;
  x: number; // 0..100 percent
  y: number; // 0..100 percent
  size: number; // 8..35 percent of frame width
  opacity: number; // 0.2..1
}

export interface ChromaKeySettings {
  enabled: boolean;
  color: "green" | "blue";
  tolerance: number; // 15..110
}

export interface TextClip {
  id: string;
  text: string;
  startTime: number;
  endTime: number;
  x: number; // 0..100 percent
  y: number; // 0..100 percent
  color: string;
  size: "sm" | "md" | "lg";
  hasBg: boolean;
  animation?: TextAnimation;
  fontFamily?: TextFont;
}

export const MIN_SEGMENT_DURATION = 0.25;
export const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

let segmentCounter = 0;

export function createSegmentId(): string {
  segmentCounter += 1;
  return `seg_${Date.now()}_${segmentCounter}`;
}

export function getSegmentDuration(segment: VideoSegment): number {
  const safeSpeed = segment.speed > 0 ? segment.speed : 1;
  return Math.max(0, (segment.sourceEnd - segment.sourceStart) / safeSpeed);
}

export function buildTimelineLayout(segments: VideoSegment[]): TimelineSegmentLayout[] {
  let cursor = 0;
  return segments.map((segment, index) => {
    const duration = getSegmentDuration(segment);
    const start = cursor;
    const end = cursor + duration;
    cursor = end;
    return { segment, index, start, end, duration };
  });
}

export function getTotalSegmentsDuration(segments: VideoSegment[]): number {
  return segments.reduce((sum, seg) => sum + getSegmentDuration(seg), 0);
}

export function findLayoutAtTime(
  layout: TimelineSegmentLayout[],
  timelineTime: number
): { item: TimelineSegmentLayout; sourceTime: number } | null {
  if (layout.length === 0) return null;
  const clamped = Math.max(0, timelineTime);

  for (let i = 0; i < layout.length; i++) {
    const item = layout[i];
    const isLast = i === layout.length - 1;
    if (clamped < item.end || isLast) {
      const localOffset = Math.max(0, Math.min(item.duration, clamped - item.start));
      const sourceTime = Math.min(
        item.segment.sourceEnd,
        Math.max(
          item.segment.sourceStart,
          item.segment.sourceStart + localOffset * item.segment.speed
        )
      );
      return { item, sourceTime };
    }
  }

  return null;
}

export function getNextSpeed(current: number): number {
  const idx = SPEED_OPTIONS.findIndex((s) => Math.abs(s - current) < 0.01);
  if (idx === -1) return 1;
  return SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
}
