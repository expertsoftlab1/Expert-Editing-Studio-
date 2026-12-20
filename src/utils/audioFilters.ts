export interface AudioEnhancerNodes {
  context: AudioContext;
  source: MediaElementAudioSourceNode;
  highPass: BiquadFilterNode;
  lowPass: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
  gain: GainNode;
}

const enhancerCache = new WeakMap<HTMLMediaElement, AudioEnhancerNodes>();

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext ||
    null
  );
}

/**
 * Connects a media element through a reusable Web Audio noise-reduction & gain graph.
 * Uses a WeakMap so React re-renders never reconnect the same HTMLMediaElement twice.
 */
export function ensureAudioEnhancer(
  el: HTMLMediaElement,
  enabled: boolean,
  volume: number
): AudioEnhancerNodes | null {
  let nodes = enhancerCache.get(el);
  if (!nodes) {
    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) return null;
    try {
      const context = new AudioCtx();
      const source = context.createMediaElementSource(el);
      const highPass = context.createBiquadFilter();
      highPass.type = "highpass";
      highPass.Q.value = 0.7;

      const lowPass = context.createBiquadFilter();
      lowPass.type = "lowpass";
      lowPass.Q.value = 0.7;

      const compressor = context.createDynamicsCompressor();
      const gain = context.createGain();

      source.connect(highPass);
      highPass.connect(lowPass);
      lowPass.connect(compressor);
      compressor.connect(gain);
      gain.connect(context.destination);

      nodes = { context, source, highPass, lowPass, compressor, gain };
      enhancerCache.set(el, nodes);
    } catch {
      return null;
    }
  }

  if (nodes.context.state === "suspended") {
    nodes.context.resume().catch(() => {});
  }

  if (enabled) {
    // Cut low rumble (<110Hz) and high hiss (>7.2kHz) + gentle vocal leveling
    nodes.highPass.frequency.value = 110;
    nodes.lowPass.frequency.value = 7200;
    nodes.compressor.threshold.value = -24;
    nodes.compressor.knee.value = 18;
    nodes.compressor.ratio.value = 3;
    nodes.compressor.attack.value = 0.005;
    nodes.compressor.release.value = 0.15;
  } else {
    nodes.highPass.frequency.value = 10;
    nodes.lowPass.frequency.value = 22000;
    nodes.compressor.threshold.value = 0;
    nodes.compressor.ratio.value = 1;
  }

  nodes.gain.gain.value = Math.max(0, Math.min(1, volume));
  return nodes;
}

export function computeAudioFadeFactor(
  currentTime: number,
  clipStart: number,
  clipEnd: number,
  fadeIn: number,
  fadeOut: number
): number {
  let factor = 1;
  const elapsed = currentTime - clipStart;
  const remaining = clipEnd - currentTime;

  if (fadeIn > 0 && elapsed < fadeIn) {
    factor = Math.min(factor, Math.max(0, elapsed / fadeIn));
  }
  if (fadeOut > 0 && clipEnd > clipStart && remaining < fadeOut) {
    factor = Math.min(factor, Math.max(0, remaining / fadeOut));
  }
  return factor;
}
