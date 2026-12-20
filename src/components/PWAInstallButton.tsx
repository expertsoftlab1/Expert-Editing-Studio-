import React, { useState } from "react";
import { Download, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface PWAInstallButtonProps {
  compact?: boolean;
}

export default function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex items-center gap-1.5 rounded-lg bg-[#192230] hover:bg-[#223044] border border-[#2C3A4E] text-[#E2E8F0] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? "px-2 py-1 text-[10px]" : "px-2.5 py-1 text-xs"
        }`}
      >
        <Download className="w-3 h-3 text-[#6EE7B7]" />
        <span>Install</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center gap-1.5 rounded-lg bg-[#192230] hover:bg-[#223044] border border-[#2C3A4E] text-[#E2E8F0] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            compact ? "px-2 py-1 text-[10px]" : "px-2.5 py-1 text-xs"
          }`}
        >
          <Download className="w-3 h-3 text-[#6EE7B7]" />
          <span>Install</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install app on iPhone or iPad"
            onClick={() => setShowIOSGuide(false)}
            className="absolute inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-3"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[300px] rounded-xl bg-[#161A22] border border-[#2C3443] p-4 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">
                  Install Expert Editing Studio
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install guide"
                  className="p-1 rounded-md text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-[#CBD5E1] leading-relaxed mb-3">
                1. Tap the <strong>Share</strong> button in Safari.
                <br />
                2. Tap <strong>Add to Home Screen</strong> to install for offline editing.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-1.5 rounded-lg bg-[#E05A33] hover:bg-[#EB6B46] text-white text-xs font-semibold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
