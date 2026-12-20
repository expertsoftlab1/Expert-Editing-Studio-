import React, { useEffect, useState } from "react";
import { Trash2, Type, X } from "lucide-react";
import type { TextAnimation, TextClip, TextFont } from "../utils/timeline";

const TEXT_COLORS = [
  { id: "white", hex: "#FFFFFF", label: "White" },
  { id: "yellow", hex: "#FDE047", label: "Yellow" },
  { id: "orange", hex: "#FB923C", label: "Orange" },
  { id: "mint", hex: "#6EE7B7", label: "Mint" },
  { id: "sky", hex: "#7DD3FC", label: "Sky" },
  { id: "pink", hex: "#F9A8D4", label: "Pink" },
];

const TEXT_SIZES: { id: TextClip["size"]; label: string }[] = [
  { id: "sm", label: "S" },
  { id: "md", label: "M" },
  { id: "lg", label: "L" },
];

const TEXT_ANIMATIONS: { id: TextAnimation; label: string }[] = [
  { id: "none", label: "None" },
  { id: "fade", label: "Fade" },
  { id: "pop", label: "Pop" },
  { id: "slide", label: "Slide" },
];

const TEXT_FONTS: { id: TextFont; label: string }[] = [
  { id: "sans", label: "Clean" },
  { id: "display", label: "Bold" },
  { id: "urdu", label: "Urdu" },
  { id: "mono", label: "Mono" },
];

function hasUrduScript(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

interface TextOverlayPopupProps {
  isOpen: boolean;
  editingClip: TextClip | null;
  onClose: () => void;
  onSave: (data: {
    text: string;
    color: string;
    size: TextClip["size"];
    hasBg: boolean;
    animation: TextAnimation;
    fontFamily: TextFont;
  }) => void;
  onDelete?: (id: string) => void;
}

export default function TextOverlayPopup({
  isOpen,
  editingClip,
  onClose,
  onSave,
  onDelete,
}: TextOverlayPopupProps) {
  const [text, setText] = useState("");
  const [color, setColor] = useState("#FFFFFF");
  const [size, setSize] = useState<TextClip["size"]>("md");
  const [hasBg, setHasBg] = useState(true);
  const [animation, setAnimation] = useState<TextAnimation>("none");
  const [fontFamily, setFontFamily] = useState<TextFont>("sans");

  useEffect(() => {
    if (!isOpen) return;
    if (editingClip) {
      setText(editingClip.text);
      setColor(editingClip.color);
      setSize(editingClip.size);
      setHasBg(editingClip.hasBg);
      setAnimation(editingClip.animation ?? "none");
      setFontFamily(editingClip.fontFamily ?? (hasUrduScript(editingClip.text) ? "urdu" : "sans"));
    } else {
      setText("");
      setColor("#FFFFFF");
      setSize("md");
      setHasBg(true);
      setAnimation("none");
      setFontFamily("sans");
    }
  }, [isOpen, editingClip]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isRtl = hasUrduScript(text);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    onSave({
      text: trimmed,
      color,
      size,
      hasBg,
      animation,
      fontFamily: isRtl && fontFamily === "sans" ? "urdu" : fontFamily,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={editingClip ? "Edit text overlay" : "Add text overlay"}
      onClick={onClose}
      className="absolute inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[360px] max-h-[88%] rounded-xl bg-[#161A22] border border-[#2C3443] shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-3.5 py-2 border-b border-[#242B37] bg-[#12151B] shrink-0">
          <div className="flex items-center gap-1.5">
            <Type className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="font-display text-xs sm:text-sm font-semibold text-[#F1F5F9]">
              {editingClip ? "Edit Text" : "Add Text"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close text editor"
            className="p-1 rounded-md text-[#94A3B8] hover:text-white hover:bg-[#222834] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 flex flex-col gap-2.5 overflow-y-auto">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 120))}
            dir={isRtl ? "rtl" : "ltr"}
            placeholder="Write Urdu or English text..."
            autoFocus
            className={`w-full rounded-lg bg-[#0B0D11] border border-[#242B37] focus:border-[#38BDF8] focus:outline-none px-3 py-2 text-xs sm:text-sm text-[#F1F5F9] placeholder-[#475569] ${
              isRtl ? "font-urdu text-base" : ""
            }`}
          />

          <div className="flex items-center justify-between gap-2 flex-wrap">
            {/* Colors */}
            <div className="flex items-center gap-1.5">
              {TEXT_COLORS.map((c) => {
                const active = color === c.hex;
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={c.label}
                    aria-pressed={active}
                    onClick={() => setColor(c.hex)}
                    style={{ backgroundColor: c.hex }}
                    className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                      active ? "ring-2 ring-offset-2 ring-offset-[#161A22] ring-[#38BDF8] scale-110" : "opacity-80 hover:opacity-100"
                    }`}
                  />
                );
              })}
            </div>

            {/* Sizes */}
            <div className="flex items-center bg-[#0B0D11] border border-[#242B37] rounded-md p-0.5">
              {TEXT_SIZES.map((s) => {
                const active = size === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSize(s.id)}
                    aria-pressed={active}
                    className={`px-2 py-0.5 text-[10px] font-medium rounded transition-colors cursor-pointer ${
                      active
                        ? "bg-[#38BDF8] text-[#082F49]"
                        : "text-[#94A3B8] hover:text-white"
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>

            {/* Background Toggle */}
            <button
              type="button"
              onClick={() => setHasBg((prev) => !prev)}
              aria-pressed={hasBg}
              className={`px-2 py-1 rounded-md border text-[10px] font-medium transition-colors cursor-pointer ${
                hasBg
                  ? "bg-[#1D2B38] border-[#38BDF8] text-[#7DD3FC]"
                  : "bg-[#0B0D11] border-[#242B37] text-[#94A3B8]"
              }`}
            >
              Box
            </button>
          </div>

          {/* Font & Animation */}
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <span className="text-[9px] uppercase tracking-wide text-[#94A3B8]">Font</span>
              <div className="flex items-center bg-[#0B0D11] border border-[#242B37] rounded-md p-0.5">
                {TEXT_FONTS.map((f) => {
                  const active = fontFamily === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFontFamily(f.id)}
                      className={`flex-1 py-0.5 text-[9px] font-medium rounded transition-colors cursor-pointer ${
                        active
                          ? "bg-[#38BDF8] text-[#082F49]"
                          : "text-[#94A3B8] hover:text-white"
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-[9px] uppercase tracking-wide text-[#94A3B8]">Animate</span>
              <div className="flex items-center bg-[#0B0D11] border border-[#242B37] rounded-md p-0.5">
                {TEXT_ANIMATIONS.map((a) => {
                  const active = animation === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setAnimation(a.id)}
                      className={`flex-1 py-0.5 text-[9px] font-medium rounded transition-colors cursor-pointer ${
                        active
                          ? "bg-[#E05A33] text-white"
                          : "text-[#94A3B8] hover:text-white"
                      }`}
                    >
                      {a.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-0.5">
            {editingClip && onDelete && (
              <button
                type="button"
                onClick={() => {
                  onDelete(editingClip.id);
                  onClose();
                }}
                aria-label="Delete text clip"
                className="px-2.5 py-2 rounded-lg bg-[#35171A] hover:bg-[#491F24] border border-[#6E272C] text-[#FCA5A5] text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            )}

            <button
              type="submit"
              disabled={!text.trim()}
              className="flex-1 py-2 rounded-lg bg-[#38BDF8] hover:bg-[#7DD3FC] disabled:bg-[#252B36] disabled:text-[#64748B] text-[#082F49] text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {editingClip ? "Update Text" : "Add to Timeline (T1)"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
