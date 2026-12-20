import React, { useRef } from "react";

interface RotationSafeSliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  accentColor?: string;
  ariaLabel: string;
  onChange: (value: number) => void;
}

export default function RotationSafeSlider({
  value,
  min,
  max,
  step = 1,
  accentColor = "#E05A33",
  ariaLabel,
  onChange,
}: RotationSafeSliderProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const range = Math.max(0.0001, max - min);
  const percent = Math.min(100, Math.max(0, ((value - min) / range) * 100));

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = barRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const isForcedRotated = window.matchMedia("(orientation: portrait)").matches;
    const rawRatio = isForcedRotated
      ? (clientY - rect.top) / (rect.height || 1)
      : (clientX - rect.left) / (rect.width || 1);
    const ratio = Math.min(1, Math.max(0, rawRatio));
    const rawValue = min + ratio * range;
    const snapped = Math.round(rawValue / step) * step;
    const clamped = Math.min(max, Math.max(min, Number(snapped.toFixed(3))));
    onChange(clamped);
  };

  return (
    <div
      ref={barRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      onPointerDown={(e) => {
        e.stopPropagation();
        draggingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current) return;
        e.stopPropagation();
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (!draggingRef.current) return;
        e.stopPropagation();
        draggingRef.current = false;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") onChange(Math.min(max, value + step));
        if (e.key === "ArrowLeft") onChange(Math.max(min, value - step));
      }}
      className="relative flex-1 h-5 flex items-center cursor-pointer touch-none select-none"
    >
      <div className="w-full h-1.5 rounded-full bg-[#252B36] overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{ width: `${percent}%`, backgroundColor: accentColor }}
        />
      </div>
      <div
        className="absolute w-3 h-3 rounded-full bg-[#F1F5F9] border-2 border-[#12151B] -translate-x-1/2 pointer-events-none"
        style={{ left: `${percent}%` }}
      />
    </div>
  );
}
