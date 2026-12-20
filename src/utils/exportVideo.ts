import {
  buildTimelineLayout,
  findLayoutAtTime,
  type ChromaKeySettings,
  type LogoOverlay,
  type StickerClip,
  type TextClip,
  type TransitionType,
  type VideoSegment,
} from "./timeline";
import { applyChromaKeyToCanvas } from "./chromaKey";
import { computeAudioFadeFactor } from "./audioFilters";

export interface ExportVideoParams {
  videoUrl: string | null;
  v2Url: string | null;
  audioUrl: string | null;
  audio2Url: string | null;
  videoSegments: VideoSegment[];
  stickers: StickerClip[];
  textClips: TextClip[];
  logoOverlay: LogoOverlay | null;
  chromaKey: ChromaKeySettings;
  transitionType: TransitionType;
  transitionDuration: number;
  videoFormat: "original" | "9:16" | "16:9";
  brightness: number;
  contrast: number;
  saturation: number;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  fadeIn: number;
  fadeOut: number;
  audioFadeIn: number;
  audioFadeOut: number;
  noiseReduce: boolean;
  v1Volume: number;
  v1Muted: boolean;
  v2Volume: number;
  v2Muted: boolean;
  a1Volume: number;
  a1Muted: boolean;
  a1Start: number;
  a1End: number;
  a2Volume: number;
  a2Muted: boolean;
  a2Start: number;
  a2End: number;
  totalDuration: number;
  sourceWidth: number;
  sourceHeight: number;
  onProgress: (percent: number) => void;
  signal: AbortSignal;
}

function pickSupportedMimeType(): string {
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return "";
}

function waitForEvent(el: HTMLMediaElement, eventName: string, timeoutMs = 4000): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      el.removeEventListener(eventName, done);
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(done, timeoutMs);
    el.addEventListener(eventName, done, { once: true });
  });
}

function computeCanvasSize(
  format: "original" | "9:16" | "16:9",
  srcW: number,
  srcH: number
): { width: number; height: number } {
  if (format === "9:16") return { width: 540, height: 960 };
  if (format === "16:9") return { width: 960, height: 540 };
  const safeW = srcW > 0 ? srcW : 960;
  const safeH = srcH > 0 ? srcH : 540;
  const scale = Math.min(1, 960 / Math.max(safeW, safeH));
  return {
    width: Math.max(2, Math.round((safeW * scale) / 2) * 2),
    height: Math.max(2, Math.round((safeH * scale) / 2) * 2),
  };
}

export async function exportProjectVideo(params: ExportVideoParams): Promise<Blob> {
  if (typeof MediaRecorder === "undefined") {
    throw new Error("Video export is not supported in this browser.");
  }

  const totalDur = Math.max(0.5, params.totalDuration);
  const { width, height } = computeCanvasSize(
    params.videoFormat,
    params.sourceWidth,
    params.sourceHeight
  );

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not initialize video renderer.");

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  const audioCtx = AudioCtx ? new AudioCtx() : null;
  const audioDest = audioCtx ? audioCtx.createMediaStreamDestination() : null;

  const v1 = params.videoUrl ? document.createElement("video") : null;
  const v2 = params.v2Url ? document.createElement("video") : null;
  const a1 = params.audioUrl ? document.createElement("audio") : null;
  const a2 = params.audio2Url ? document.createElement("audio") : null;

  const mediaEls: HTMLMediaElement[] = [];
  const gainNodes: { el: HTMLMediaElement; gain: GainNode; baseVol: number; start: number; end: number }[] = [];

  const attachAudioNode = (
    el: HTMLMediaElement,
    gainValue: number,
    isVoiceOrAudioTrack: boolean,
    startBound: number,
    endBound: number
  ) => {
    if (!audioCtx || !audioDest) return;
    try {
      const source = audioCtx.createMediaElementSource(el);
      const gain = audioCtx.createGain();
      const baseVol = Math.max(0, Math.min(1, gainValue));
      gain.gain.value = baseVol;

      if (isVoiceOrAudioTrack && params.noiseReduce) {
        const hp = audioCtx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 110;
        const lp = audioCtx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 7200;
        const comp = audioCtx.createDynamicsCompressor();
        comp.threshold.value = -24;
        comp.ratio.value = 3;
        source.connect(hp);
        hp.connect(lp);
        lp.connect(comp);
        comp.connect(gain);
      } else {
        source.connect(gain);
      }

      gain.connect(audioDest);
      gainNodes.push({ el, gain, baseVol, start: startBound, end: endBound });
    } catch {
      // Ignore duplicate/unsupported media node errors
    }
  };

  let logoImg: HTMLImageElement | null = null;
  if (params.logoOverlay?.url) {
    logoImg = new Image();
    logoImg.crossOrigin = "anonymous";
    await new Promise<void>((resolve) => {
      if (!logoImg) return resolve();
      logoImg.onload = () => resolve();
      logoImg.onerror = () => {
        logoImg = null;
        resolve();
      };
      logoImg.src = params.logoOverlay!.url;
    });
  }

  const chromaCanvas = document.createElement("canvas");
  const chromaCtx = chromaCanvas.getContext("2d", { willReadFrequently: true });

  try {
    if (v1 && params.videoUrl) {
      v1.src = params.videoUrl;
      v1.playsInline = true;
      v1.muted = false;
      v1.crossOrigin = "anonymous";
      await waitForEvent(v1, "loadedmetadata");
      attachAudioNode(v1, params.v1Muted ? 0 : params.v1Volume, false, 0, totalDur);
      mediaEls.push(v1);
    }
    if (v2 && params.v2Url) {
      v2.src = params.v2Url;
      v2.playsInline = true;
      v2.muted = false;
      v2.crossOrigin = "anonymous";
      await waitForEvent(v2, "loadedmetadata");
      attachAudioNode(v2, params.v2Muted ? 0 : params.v2Volume, false, 0, v2.duration || totalDur);
      mediaEls.push(v2);
    }
    if (a1 && params.audioUrl) {
      a1.src = params.audioUrl;
      a1.crossOrigin = "anonymous";
      await waitForEvent(a1, "loadedmetadata");
      attachAudioNode(
        a1,
        params.a1Muted ? 0 : params.a1Volume,
        true,
        params.a1Start,
        params.a1End > params.a1Start ? params.a1End : a1.duration || totalDur
      );
      mediaEls.push(a1);
    }
    if (a2 && params.audio2Url) {
      a2.src = params.audio2Url;
      a2.crossOrigin = "anonymous";
      await waitForEvent(a2, "loadedmetadata");
      attachAudioNode(
        a2,
        params.a2Muted ? 0 : params.a2Volume,
        true,
        params.a2Start,
        params.a2End > params.a2Start ? params.a2End : a2.duration || totalDur
      );
      mediaEls.push(a2);
    }

    if (audioCtx && audioCtx.state === "suspended") {
      await audioCtx.resume().catch(() => {});
    }

    const canvasStream = canvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    if (audioDest) {
      tracks.push(...audioDest.stream.getAudioTracks());
    }
    const combinedStream = new MediaStream(tracks);

    const mimeType = pickSupportedMimeType();
    const recorder = mimeType
      ? new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 2_500_000 })
      : new MediaRecorder(combinedStream);

    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        if (params.signal.aborted) {
          reject(new Error("Export canceled."));
          return;
        }
        resolve(new Blob(chunks, { type: mimeType || "video/webm" }));
      };
      recorder.onerror = () => reject(new Error("Recording failed during export."));
    });

    const layout = buildTimelineLayout(params.videoSegments);
    const filterCss = `brightness(${params.brightness}%) contrast(${params.contrast}%) saturate(${params.saturation}%)`;

    if (v1 && layout.length > 0) {
      v1.currentTime = layout[0].segment.sourceStart;
      v1.playbackRate = layout[0].segment.speed || 1;
    }
    if (v2) v2.currentTime = 0;
    if (a1) a1.currentTime = params.a1Start;
    if (a2) a2.currentTime = params.a2Start;

    let activeSegId = layout[0]?.segment.id ?? null;

    recorder.start(250);
    const startWall = performance.now();

    const playPromises: Promise<void>[] = [];
    if (v1 && layout.length > 0) playPromises.push(v1.play().catch(() => {}));
    if (v2) playPromises.push(v2.play().catch(() => {}));
    if (a1) playPromises.push(a1.play().catch(() => {}));
    if (a2) playPromises.push(a2.play().catch(() => {}));
    await Promise.allSettled(playPromises);

    await new Promise<void>((resolve) => {
      const drawFrame = () => {
        if (params.signal.aborted) {
          resolve();
          return;
        }

        const elapsed = (performance.now() - startWall) / 1000;
        if (elapsed >= totalDur) {
          params.onProgress(100);
          resolve();
          return;
        }

        params.onProgress(Math.min(99, Math.round((elapsed / totalDur) * 100)));

        // Advance V1 segments
        let activeHit = layout.length > 0 ? findLayoutAtTime(layout, elapsed) : null;
        if (v1 && activeHit) {
          if (activeHit.item.segment.id !== activeSegId) {
            activeSegId = activeHit.item.segment.id;
            v1.playbackRate = activeHit.item.segment.speed || 1;
            v1.currentTime = activeHit.item.segment.sourceStart;
            if (v1.paused) v1.play().catch(() => {});
          } else if (v1.currentTime >= activeHit.item.segment.sourceEnd - 0.05) {
            const next = layout[activeHit.item.index + 1];
            if (next) {
              activeSegId = next.segment.id;
              v1.playbackRate = next.segment.speed || 1;
              v1.currentTime = next.segment.sourceStart;
            } else {
              v1.pause();
            }
          }
        }

        // Dynamic audio fade envelopes
        for (const node of gainNodes) {
          const factor = computeAudioFadeFactor(
            node.el.currentTime,
            node.start,
            node.end,
            params.audioFadeIn,
            params.audioFadeOut
          );
          node.gain.gain.value = node.baseVol * factor;
        }

        if (a1 && params.a1End > params.a1Start && a1.currentTime >= params.a1End) {
          a1.pause();
        }
        if (a2 && params.a2End > params.a2Start && a2.currentTime >= params.a2End) {
          a2.pause();
        }

        // Paint background
        ctx.save();
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, width, height);

        // Compute transition transform around split boundaries
        let transAlpha = 1;
        let transOffsetX = 0;
        let transScale = 1;
        if (
          params.transitionType !== "none" &&
          params.transitionDuration > 0 &&
          activeHit &&
          activeHit.item.index > 0
        ) {
          const intoSeg = elapsed - activeHit.item.start;
          if (intoSeg >= 0 && intoSeg < params.transitionDuration) {
            const p = Math.min(1, intoSeg / params.transitionDuration);
            const ease = 1 - Math.pow(1 - p, 2);
            if (params.transitionType === "crossfade") {
              transAlpha = ease;
            } else if (params.transitionType === "slide") {
              transOffsetX = (1 - ease) * width * 0.32;
              transAlpha = 0.4 + ease * 0.6;
            } else if (params.transitionType === "zoom") {
              transScale = 1.18 - ease * 0.18;
              transAlpha = 0.45 + ease * 0.55;
            }
          }
        }

        // Draw V1 with filter, transform & transition
        if (v1 && v1.readyState >= 2) {
          ctx.save();
          ctx.globalAlpha = transAlpha;
          ctx.filter = filterCss;
          ctx.translate(width / 2 + transOffsetX, height / 2);
          ctx.scale(transScale, transScale);
          ctx.rotate((params.rotation * Math.PI) / 180);
          ctx.scale(params.flipH ? -1 : 1, params.flipV ? -1 : 1);

          const isQuarterTurn = params.rotation % 180 !== 0;
          const targetW = isQuarterTurn ? height : width;
          const targetH = isQuarterTurn ? width : height;
          const srcW = v1.videoWidth || targetW;
          const srcH = v1.videoHeight || targetH;
          const scale =
            params.videoFormat === "original"
              ? Math.min(targetW / srcW, targetH / srcH)
              : Math.max(targetW / srcW, targetH / srcH);
          const drawW = srcW * scale;
          const drawH = srcH * scale;
          ctx.drawImage(v1, -drawW / 2, -drawH / 2, drawW, drawH);
          ctx.restore();
        }

        // Draw V2 PiP overlay (with optional Chroma Key)
        if (v2 && v2.readyState >= 2 && (v2.duration === 0 || elapsed <= v2.duration)) {
          ctx.save();
          ctx.filter = filterCss;
          const drawW = v1
            ? Math.round(width * 0.3)
            : Math.round(
                (v2.videoWidth || width) *
                  Math.min(width / (v2.videoWidth || width), height / (v2.videoHeight || height))
              );
          const drawH = v1
            ? Math.round(drawW * ((v2.videoHeight || 9) / (v2.videoWidth || 16)))
            : Math.round(
                (v2.videoHeight || height) *
                  Math.min(width / (v2.videoWidth || width), height / (v2.videoHeight || height))
              );
          const dx = v1 ? width - drawW - Math.round(Math.min(width, height) * 0.03) : (width - drawW) / 2;
          const dy = v1 ? height - drawH - Math.round(Math.min(width, height) * 0.03) : (height - drawH) / 2;

          if (params.chromaKey.enabled && chromaCtx && drawW > 0 && drawH > 0) {
            chromaCanvas.width = drawW;
            chromaCanvas.height = drawH;
            chromaCtx.clearRect(0, 0, drawW, drawH);
            chromaCtx.drawImage(v2, 0, 0, drawW, drawH);
            applyChromaKeyToCanvas(chromaCtx, drawW, drawH, params.chromaKey);
            ctx.drawImage(chromaCanvas, dx, dy, drawW, drawH);
          } else {
            ctx.drawImage(v2, dx, dy, drawW, drawH);
          }
          ctx.restore();
        }

        // Draw Logo / Watermark Overlay
        if (logoImg && params.logoOverlay) {
          const logoW = Math.round((params.logoOverlay.size / 100) * width);
          const aspect = logoImg.naturalHeight / Math.max(1, logoImg.naturalWidth);
          const logoH = Math.round(logoW * aspect);
          const lx = (params.logoOverlay.x / 100) * width - logoW / 2;
          const ly = (params.logoOverlay.y / 100) * height - logoH / 2;
          ctx.save();
          ctx.globalAlpha = Math.max(0.1, Math.min(1, params.logoOverlay.opacity));
          ctx.drawImage(logoImg, lx, ly, logoW, logoH);
          ctx.restore();
        }

        // Draw Text Overlays (T1) with Font & Animation
        for (const clip of params.textClips) {
          if (elapsed < clip.startTime || elapsed > clip.endTime) continue;
          const fontSize =
            clip.size === "sm"
              ? Math.round(width * 0.032)
              : clip.size === "lg"
              ? Math.round(width * 0.062)
              : Math.round(width * 0.044);
          const fontCss =
            clip.fontFamily === "mono"
              ? `"JetBrains Mono", monospace`
              : clip.fontFamily === "display"
              ? `"Plus Jakarta Sans", sans-serif`
              : clip.fontFamily === "urdu"
              ? `"Noto Nastaliq Urdu", "DM Sans", serif`
              : `"DM Sans", "Noto Nastaliq Urdu", sans-serif`;

          const anim = clip.animation ?? "none";
          const localT = elapsed - clip.startTime;
          const animDur = 0.45;
          let alpha = 1;
          let scale = 1;
          let offsetY = 0;
          if (anim !== "none" && localT < animDur) {
            const p = Math.min(1, Math.max(0, localT / animDur));
            const ease = 1 - Math.pow(1 - p, 3);
            if (anim === "fade") {
              alpha = ease;
            } else if (anim === "pop") {
              scale = 0.5 + ease * 0.5;
              alpha = ease;
            } else if (anim === "slide") {
              offsetY = (1 - ease) * fontSize * 1.1;
              alpha = ease;
            }
          }

          const cx = (clip.x / 100) * width;
          const cy = (clip.y / 100) * height + offsetY;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(cx, cy);
          ctx.scale(scale, scale);
          ctx.font = `700 ${fontSize}px ${fontCss}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const metrics = ctx.measureText(clip.text);
          const padX = Math.round(fontSize * 0.5);
          const padY = Math.round(fontSize * 0.28);
          if (clip.hasBg) {
            ctx.fillStyle = "rgba(0,0,0,0.68)";
            ctx.fillRect(
              -metrics.width / 2 - padX,
              -fontSize / 2 - padY,
              metrics.width + padX * 2,
              fontSize + padY * 2
            );
          }
          ctx.fillStyle = clip.color;
          ctx.fillText(clip.text, 0, 0);
          ctx.restore();
        }

        // Draw Stickers (S1)
        for (const sticker of params.stickers) {
          if (elapsed < sticker.startTime || elapsed > sticker.endTime) continue;
          const emojiSize = Math.round(Math.min(width, height) * 0.1 * (sticker.scale || 1));
          const cx = (sticker.x / 100) * width;
          const cy = (sticker.y / 100) * height;
          ctx.save();
          ctx.font = `${emojiSize}px sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(sticker.emoji, cx, cy);
          ctx.restore();
        }

        // Fade In / Fade Out overlay
        let fadeBlackAlpha = 0;
        if (params.fadeIn > 0 && elapsed < params.fadeIn) {
          fadeBlackAlpha = Math.max(fadeBlackAlpha, 1 - elapsed / params.fadeIn);
        }
        if (params.fadeOut > 0 && elapsed > totalDur - params.fadeOut) {
          fadeBlackAlpha = Math.max(
            fadeBlackAlpha,
            (elapsed - (totalDur - params.fadeOut)) / params.fadeOut
          );
        }
        if (fadeBlackAlpha > 0) {
          ctx.fillStyle = `rgba(0,0,0,${Math.min(1, Math.max(0, fadeBlackAlpha))})`;
          ctx.fillRect(0, 0, width, height);
        }

        ctx.restore();
        window.requestAnimationFrame(drawFrame);
      };

      window.requestAnimationFrame(drawFrame);
    });

    for (const el of mediaEls) el.pause();
    if (recorder.state !== "inactive") recorder.stop();
    return await donePromise;
  } finally {
    for (const el of mediaEls) {
      el.pause();
      el.src = "";
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
    }
  }
}
