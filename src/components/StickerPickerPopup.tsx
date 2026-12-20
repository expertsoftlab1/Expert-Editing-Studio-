import React, { useEffect } from "react";
import { X } from "lucide-react";

const STICKER_LIST = [
  "🔥",
  "⭐",
  "❤️",
  "😂",
  "👍",
  "✨",
  "🎯",
  "📌",
  "🎬",
  "⚡",
  "💡",
  "✅",
  "❌",
  "👉",
  "👇",
  "🎉",
  "🚀",
  "💯",
  "🎵",
  "🎙️",
  "👀",
  "🙏",
  "💥",
  "🔔",
];

interface StickerPickerPopupProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectSticker: (emoji: string) => void;
}

export default function StickerPickerPopup({
  isOpen,
  onClose,
  onSelectSticker,
}: StickerPickerPopupProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose sticker"
      onClick={onClose}
      className="absolute inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[340px] max-h-[85%] rounded-xl bg-[#161A22] border border-[#2C3443] shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-3.5 py-2 border-b border-[#242B37] bg-[#12151B] shrink-0">
          <h2 className="font-display text-xs sm:text-sm font-semibold text-[#F1F5F9]">
            Add Sticker
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sticker picker"
            className="p-1 rounded-md text-[#94A3B8] hover:text-white hover:bg-[#222834] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-2.5 grid grid-cols-6 gap-1.5 overflow-y-auto">
          {STICKER_LIST.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onSelectSticker(emoji);
                onClose();
              }}
              aria-label={`Add sticker ${emoji}`}
              className="aspect-square rounded-lg bg-[#1D232E] hover:bg-[#283141] border border-[#2A3342] hover:border-[#E05A33] text-xl flex items-center justify-center transition-colors cursor-pointer select-none"
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
