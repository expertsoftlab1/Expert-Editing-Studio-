export function computePeaksFromBuffer(
  audioBuffer: AudioBuffer,
  barCount = 120
): number[] {
  const channelData = audioBuffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(channelData.length / barCount));
  const rawPeaks: number[] = [];
  let maxPeak = 0;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(channelData.length, start + blockSize);
    let peak = 0;
    for (let j = start; j < end; j++) {
      const value = Math.abs(channelData[j]);
      if (value > peak) peak = value;
    }
    rawPeaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  if (maxPeak === 0) return [];
  return rawPeaks.map((p) => p / maxPeak);
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext ||
    null
  );
}

export async function decodeWaveformPeaks(
  file: File,
  barCount = 120
): Promise<number[]> {
  if (file.size > 35 * 1024 * 1024) return [];
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) return [];

  let ctx: AudioContext | null = null;
  try {
    const buffer = await file.arrayBuffer();
    ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(buffer);
    return computePeaksFromBuffer(audioBuffer, barCount);
  } catch {
    return [];
  } finally {
    if (ctx) {
      ctx.close().catch(() => {});
    }
  }
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function encodeMonoWav(audioBuffer: AudioBuffer, targetSampleRate = 24000): Blob {
  const numChannels = audioBuffer.numberOfChannels;
  const srcRate = audioBuffer.sampleRate;
  const srcLength = audioBuffer.length;
  const outRate = Math.min(srcRate, targetSampleRate);
  const ratio = srcRate / outRate;
  const outLength = Math.max(1, Math.floor(srcLength / ratio));

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(audioBuffer.getChannelData(c));
  }

  const dataSize = outLength * 2;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, outRate, true);
  view.setUint32(28, outRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const nextIdx = Math.min(srcLength - 1, idx + 1);

    let sample = 0;
    for (let c = 0; c < numChannels; c++) {
      const ch = channels[c];
      sample += ch[idx] + (ch[nextIdx] - ch[idx]) * frac;
    }
    sample /= numChannels;

    const clamped = Math.max(-1, Math.min(1, sample));
    const pcm = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(offset, pcm, true);
    offset += 2;
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

export interface ExtractedAudioResult {
  blob: Blob;
  duration: number;
  peaks: number[];
  fileName: string;
}

export async function extractAudioFromVideoFile(
  file: File
): Promise<ExtractedAudioResult> {
  if (file.size > 60 * 1024 * 1024) {
    throw new Error("Video is too large for browser audio extraction (max 60 MB).");
  }

  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) {
    throw new Error("This browser does not support audio extraction.");
  }

  let ctx: AudioContext | null = null;
  try {
    const buffer = await file.arrayBuffer();
    ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(buffer);

    if (!audioBuffer || audioBuffer.numberOfChannels === 0 || audioBuffer.length === 0) {
      throw new Error("No audio track found in this video.");
    }

    const peaks = computePeaksFromBuffer(audioBuffer, 120);
    const wavBlob = encodeMonoWav(audioBuffer, 24000);
    const baseName = file.name.replace(/\.[^.]+$/, "") || "video";

    return {
      blob: wavBlob,
      duration: Number.isFinite(audioBuffer.duration) ? audioBuffer.duration : 0,
      peaks,
      fileName: `${baseName} (audio).wav`,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes("No audio track")) {
      throw err;
    }
    throw new Error("Could not extract audio. Make sure the video contains an audio track.");
  } finally {
    if (ctx) {
      ctx.close().catch(() => {});
    }
  }
}

export interface CompactWavResult {
  audioBase64: string;
  mimeType: string;
  duration: number;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Failed to read encoded audio."));
    reader.readAsDataURL(blob);
  });
}

export async function prepareCompactWavBase64(
  file: File,
  targetSampleRate = 8000
): Promise<CompactWavResult> {
  if (file.size > 60 * 1024 * 1024) {
    throw new Error("Media file is too large for browser transcription (max 60 MB).");
  }

  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) {
    throw new Error("This browser does not support audio decoding.");
  }

  let ctx: AudioContext | null = null;
  try {
    const buffer = await file.arrayBuffer();
    ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(buffer);

    if (!audioBuffer || audioBuffer.numberOfChannels === 0 || audioBuffer.length === 0) {
      throw new Error("No audio track found in this file.");
    }

    const wavBlob = encodeMonoWav(audioBuffer, targetSampleRate);
    const audioBase64 = await blobToBase64(wavBlob);

    return {
      audioBase64,
      mimeType: "audio/wav",
      duration: Number.isFinite(audioBuffer.duration) ? audioBuffer.duration : 0,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes("No audio track")) {
      throw err;
    }
    throw new Error("Could not decode audio track for captions.");
  } finally {
    if (ctx) {
      ctx.close().catch(() => {});
    }
  }
}

export interface SpeechInterval {
  start: number;
  end: number;
}

/**
 * Analyzes audio PCM RMS levels in 50ms windows and returns kept speech/sound intervals.
 * Used by Auto Silence Cut to automatically trim silent pauses out of V1 clips.
 */
export async function detectActiveSpeechSegments(
  file: File,
  options?: {
    threshold?: number; // linear RMS 0.005..0.15, default 0.025
    minSilenceSec?: number; // default 0.45s
    paddingSec?: number; // keep small breath pad around speech, default 0.08s
  }
): Promise<{ intervals: SpeechInterval[]; duration: number }> {
  if (file.size > 60 * 1024 * 1024) {
    throw new Error("Media file is too large for silence detection (max 60 MB).");
  }
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) {
    throw new Error("This browser does not support audio analysis.");
  }

  const threshold = options?.threshold ?? 0.025;
  const minSilenceSec = options?.minSilenceSec ?? 0.45;
  const paddingSec = options?.paddingSec ?? 0.08;

  let ctx: AudioContext | null = null;
  try {
    const buffer = await file.arrayBuffer();
    ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(buffer);
    const duration = Number.isFinite(audioBuffer.duration) ? audioBuffer.duration : 0;
    if (duration <= 0 || audioBuffer.length === 0) {
      return { intervals: [], duration: 0 };
    }

    const sampleRate = audioBuffer.sampleRate;
    const windowSize = Math.max(128, Math.floor(sampleRate * 0.05)); // 50ms
    const channelData = audioBuffer.getChannelData(0);
    const numWindows = Math.ceil(channelData.length / windowSize);

    // Find peak RMS to scale relative threshold safely for quiet mics
    let peakRms = 0;
    const rmsValues = new Float32Array(numWindows);
    for (let w = 0; w < numWindows; w++) {
      const start = w * windowSize;
      const end = Math.min(channelData.length, start + windowSize);
      let sumSq = 0;
      for (let i = start; i < end; i++) {
        const s = channelData[i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, end - start));
      rmsValues[w] = rms;
      if (rms > peakRms) peakRms = rms;
    }

    if (peakRms < 0.002) {
      return { intervals: [], duration };
    }

    const effectiveThreshold = Math.min(threshold, peakRms * 0.14);
    const minSilenceWindows = Math.max(2, Math.round(minSilenceSec / 0.05));

    const intervals: SpeechInterval[] = [];
    let inSpeech = false;
    let segStart = 0;
    let silentCount = 0;

    for (let w = 0; w < numWindows; w++) {
      const isLoud = rmsValues[w] >= effectiveThreshold;
      const timeSec = (w * windowSize) / sampleRate;

      if (isLoud) {
        if (!inSpeech) {
          inSpeech = true;
          segStart = Math.max(0, timeSec - paddingSec);
        }
        silentCount = 0;
      } else if (inSpeech) {
        silentCount += 1;
        if (silentCount >= minSilenceWindows) {
          const segEnd = Math.min(
            duration,
            Math.max(segStart + 0.25, timeSec - silentCount * 0.05 + paddingSec)
          );
          if (segEnd - segStart >= 0.25) {
            intervals.push({ start: Number(segStart.toFixed(2)), end: Number(segEnd.toFixed(2)) });
          }
          inSpeech = false;
          silentCount = 0;
        }
      }
    }

    if (inSpeech) {
      intervals.push({
        start: Number(segStart.toFixed(2)),
        end: Number(duration.toFixed(2)),
      });
    }

    return { intervals, duration };
  } catch (err) {
    if (err instanceof Error && err.message.includes("too large")) {
      throw err;
    }
    throw new Error("Could not analyze audio for silence removal.");
  } finally {
    if (ctx) {
      ctx.close().catch(() => {});
    }
  }
}


