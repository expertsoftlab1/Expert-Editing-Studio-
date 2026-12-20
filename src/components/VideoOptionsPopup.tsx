import React, { useEffect } from "react";
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  AudioLines,
  Loader2,
  Scissors,
  Trash2,
  X,
} from "lucide-react";

interface VideoOptionsPopupProps {
  isOpen: boolean;
  fileName: string;
  isExtracting: boolean;
  error: string | null;
  canSplit: boolean;
  canTrimStart: boolean;
  canTrimEnd: boolean;
  canDelete: boolean;
  onClose: () => void;
  onSplit: () => void;
  onTrimStart: () => void;
  onTrimEnd: () => void;
  onDelete: () => void;
  onExtractAudio: () => void;
}

export default function VideoOptionsPopup({
  isOpen,
  fileName,
  isExtracting,
  error,
  canSplit,
  canTrimStart,
  canTrimEnd,
  canDelete,
  onClose,
  onSplit,
  onTrimStart,
  onTrimEnd,
  onDelete,
  onExtractAudio,
}: VideoOptionsPopupProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isExtracting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isExtracting, onClose]);

  if (!isOpen) return null;

  const actionBtn =
    "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[#1D232E] hover:bg-[#242C3A] border border-[#2A3342] hover:border-[#3A475C] text-left transition-colors cursor-pointer disabled:opacity-45 disabled:hover:bg-[#1D232E] disabled:hover:border-[#2A3342] disabled:cursor-not-allowed";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Video options"
      onClick={() => {
        if (!isExtracting) onClose();
      }}
      className="absolute inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[340px] max-h-[88%] rounded-xl bg-[#161A22] border border-[#2C3443] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Popup Header */}
        <div className="flex items-center justify-between gap-3 px-3.5 py-2 border-b border-[#242B37] bg-[#12151B] shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-xs sm:text-sm font-semibold text-[#F1F5F9]">
              Video Options
            </h2>
            {fileName && (
              <p className="text-[10px] sm:text-[11px] text-[#94A3B8] truncate">
                {fileName}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isExtracting}
            aria-label="Close popup"
            className="p-1 rounded-md text-[#94A3B8] hover:text-white hover:bg-[#222834] disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Popup Actions */}
        <div className="p-2.5 flex flex-col gap-1.5 overflow-y-auto">
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => {
                onSplit();
                onClose();
              }}
              disabled={!canSplit || isExtracting}
              className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-lg bg-[#1D232E] hover:bg-[#242C3A] border border-[#2A3342] text-[#E2E8F0] text-[10px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Scissors className="w-3.5 h-3.5 text-[#FDBA74]" />
              <span>Split</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onTrimStart();
                onClose();
              }}
              disabled={!canTrimStart || isExtracting}
              className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-lg bg-[#1D232E] hover:bg-[#242C3A] border border-[#2A3342] text-[#E2E8F0] text-[10px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ArrowLeftToLine className="w-3.5 h-3.5 text-[#7DD3FC]" />
              <span>Trim In</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onTrimEnd();
                onClose();
              }}
              disabled={!canTrimEnd || isExtracting}
              className="flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-lg bg-[#1D232E] hover:bg-[#242C3A] border border-[#2A3342] text-[#E2E8F0] text-[10px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ArrowRightToLine className="w-3.5 h-3.5 text-[#7DD3FC]" />
              <span>Trim Out</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onExtractAudio}
            disabled={isExtracting}
            className={`${actionBtn} hover:border-[#10B981]/60`}
          >
            <div className="w-7 h-7 rounded-lg bg-[#122620] border border-[#1E5643] flex items-center justify-center shrink-0">
              {isExtracting ? (
                <Loader2 className="w-3.5 h-3.5 text-[#6EE7B7] animate-spin" />
              ) : (
                <AudioLines className="w-3.5 h-3.5 text-[#6EE7B7]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-[#F1F5F9]">
                {isExtracting ? "Extracting audio..." : "Extract Audio"}
              </div>
              <div className="text-[10px] text-[#94A3B8]">
                Send video sound to Audio (A1) track
              </div>
            </div>
          </button>

          {canDelete && (
            <button
              type="button"
              onClick={() => {
                onDelete();
                onClose();
              }}
              disabled={isExtracting}
              className={`${actionBtn} hover:border-[#EF4444]/60`}
            >
              <div className="w-7 h-7 rounded-lg bg-[#35171A] border border-[#6E272C] flex items-center justify-center shrink-0">
                <Trash2 className="w-3.5 h-3.5 text-[#FCA5A5]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-[#FCA5A5]">
                  Delete Clip
                </div>
                <div className="text-[10px] text-[#94A3B8]">
                  Remove selected segment from timeline
                </div>
              </div>
            </button>
          )}

          {error && (
            <p className="px-2.5 py-1.5 rounded-md bg-[#3B181B] border border-[#6E272C] text-[11px] text-[#FCA5A5]">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
