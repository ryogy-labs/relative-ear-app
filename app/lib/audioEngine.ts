import { instrument as loadSoundfont, type Player } from "soundfont-player";

import { enableSilentModePlayback } from "./iosSilentModeAudio";

export type InstrumentKey = "synth" | "piano" | "guitar";
export type SampleStatus = "idle" | "downloading" | "ready" | "error";

type SampleInstrument = "piano" | "guitar";

type EngineStatus = {
  isLoading: boolean;
  fallbackMessage: string | null;
  activeInstrument: InstrumentKey;
  sampleStatus: Record<SampleInstrument, SampleStatus>;
};

type EngineListener = (status: EngineStatus) => void;

// Maps our instrument keys to MuseScore_General soundfont instrument names
const SOUNDFONT_NAMES = {
  piano: "acoustic_grand_piano",
  guitar: "acoustic_guitar_nylon",
} as const;

// Per-instrument gain, set by measurement rather than by ear. The raw MusyngKite samples
// peak near -30 dBFS (piano) and -22.5 dBFS (guitar), so the old 1.5 / 1.1 left both well
// below the synth instead of matching it. These are aimed at equal loudness over the first
// 300 ms — roughly the ear's integration window — which lands all three instruments within
// about 3 dB of each other rather than at matching peaks; a struck note carries far less
// energy than a held sine of the same height.
//
// Equal RMS still overstates the synth on a phone, though. A sine puts all of its energy
// on the fundamental, and a phone speaker rolls the low end off hard, while these samples
// carry harmonics that survive it — so on device the synth read as the quiet one despite
// measuring louder. These sit below what the meter would suggest to correct for that.
const SOUNDFONT_GAIN: Record<SampleInstrument, number> = {
  piano: 9,
  guitar: 3.8,
};

// The raw samples open with a transient far above their body, so peak-limited gain left
// them quiet. Easing the attack past soundfont-player's 10 ms default trims that spike
// and lets the note carry more level for the same headroom.
const SAMPLE_ATTACK_SECONDS = 0.03;

// Flat-notation note names matching gleitz soundfont file keys
const NOTE_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;

function midiToNoteName(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[midi % 12]}${octave}`;
}

function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function isMidiValue(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 127;
}

function freqToMidi(freq: number): number {
  return Math.round(69 + 12 * Math.log2(freq / 440));
}

// Every source is normalised to a common level before this, so the master is a plain
// output trim.
const MASTER_GAIN = 1;

// The answer sound effects sit just under the notes. The gap is deliberately small in
// peak terms — under a decibel — because these are short blips, and a short sound already
// reads as quieter than a sustained note of the same height. Opening a wider gap made them
// disappear.
export const SFX_MASTER_GAIN = MASTER_GAIN * 1.3;

// Peak of a single synth note before the master trim.
//
// The decaying envelope below only touches this peak for an instant, so loudness has to
// come from the peak itself. Holding the note instead would buy roughly 11 dB for free,
// but it changes the timbre enough that existing users would notice, so the original
// shape stays and the level is bought with headroom.
const SYNTH_PEAK = 0.45;
const SYNTH_ATTACK_SECONDS = 0.02;

// Below the threshold the curve is exactly linear, so ordinary playback passes through
// untouched and only a genuine overload gets rounded off. The threshold has to clear two
// synth notes in harmony: a sine is the one signal here whose timbre visibly changes when
// it is shaped, since the added harmonics have nothing to hide behind. A WaveShaper with oversample
// "none" is memoryless and adds no latency, unlike DynamicsCompressorNode, which carries
// a 6 ms lookahead — audio has to stay in step with the interval being played.
const SOFT_CLIP_THRESHOLD = 0.85;
const SOFT_CLIP_CURVE_SIZE = 4096;

// The buffer is allocated explicitly so the curve types as Float32Array<ArrayBuffer>,
// which is what WaveShaperNode.curve requires.
function createSoftClipCurve() {
  const curve = new Float32Array(new ArrayBuffer(SOFT_CLIP_CURVE_SIZE * Float32Array.BYTES_PER_ELEMENT));

  for (let i = 0; i < SOFT_CLIP_CURVE_SIZE; i += 1) {
    const sample = (i / (SOFT_CLIP_CURVE_SIZE - 1)) * 2 - 1;
    const magnitude = Math.abs(sample);
    const shaped =
      magnitude <= SOFT_CLIP_THRESHOLD
        ? magnitude
        : SOFT_CLIP_THRESHOLD +
          (1 - SOFT_CLIP_THRESHOLD) * Math.tanh((magnitude - SOFT_CLIP_THRESHOLD) / (1 - SOFT_CLIP_THRESHOLD));
    curve[i] = Math.sign(sample) * shaped;
  }

  return curve;
}

/**
 * Builds `gain -> soft clip -> speakers` and hands back the gain node, which every sound
 * should connect to instead of `context.destination`. Both the engine and the sound
 * effects keep their own context, so each one needs its own chain.
 */
export function createMasterChain(context: AudioContext, gain: number = MASTER_GAIN): GainNode {
  const masterGain = context.createGain();
  masterGain.gain.value = gain;

  const softClip = context.createWaveShaper();
  softClip.curve = createSoftClipCurve();
  softClip.oversample = "none";

  masterGain.connect(softClip);
  softClip.connect(context.destination);

  return masterGain;
}

/**
 * Resumes a context that iOS has parked.
 *
 * WebKit parks the context in a non-standard "interrupted" state whenever the audio
 * session is taken away — another app starting playback, a call, Siri, an alarm — and
 * it never leaves that state on its own. Checking only for "suspended" therefore
 * leaves the app permanently silent once the user comes back from another app.
 * "interrupted" is absent from the AudioContextState union, so the check is written
 * as "anything that is not already running".
 */
export async function resumeAudioContext(context: AudioContext): Promise<void> {
  if (context.state === "running" || context.state === "closed") {
    return;
  }

  try {
    await context.resume();
  } catch {
    // resume() rejects when it lands outside a user gesture; every playback path runs
    // from a tap, so the next one retries.
  }
}

export class AudioEngine {
  private audioContext: AudioContext | null = null;

  private masterGain: GainNode | null = null;

  private selectedInstrument: InstrumentKey = "synth";

  private activeInstrument: InstrumentKey = "synth";

  private loading = false;

  private fallbackMessage: string | null = null;

  // TODO: Replace with actual IAP check when integrating Pro tier purchases
  private isPro = false;

  private readonly sfPlayers = new Map<SampleInstrument, Player>();

  private readonly sampleStatuses: Record<SampleInstrument, SampleStatus> = {
    piano: "idle",
    guitar: "idle",
  };

  private readonly listeners = new Set<EngineListener>();

  subscribe(listener: EngineListener): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.listeners.delete(listener);
    };
  }

  async init(): Promise<void> {
    // Runs from a tap, which is the only place iOS lets media playback start.
    enableSilentModePlayback();
    await resumeAudioContext(this.getAudioContext());
  }

  getStatus(): EngineStatus {
    return {
      isLoading: this.loading,
      fallbackMessage: this.fallbackMessage,
      activeInstrument: this.activeInstrument,
      sampleStatus: { ...this.sampleStatuses },
    };
  }

  private emit(): void {
    const status = this.getStatus();
    this.listeners.forEach((listener) => listener(status));
  }

  private getAudioContext(): AudioContext {
    if (!this.audioContext) {
      this.audioContext = new window.AudioContext();
    }
    return this.audioContext;
  }

  private getMasterGain(): GainNode {
    if (!this.masterGain) {
      this.masterGain = createMasterChain(this.getAudioContext());
    }
    return this.masterGain;
  }

  /** Call this whenever the user's Pro status changes (e.g. after IAP restore). */
  setProStatus(isPro: boolean): void {
    this.isPro = isPro;
  }

  async setInstrument(instrument: InstrumentKey): Promise<void> {
    this.selectedInstrument = instrument;

    if (instrument === "synth") {
      this.activeInstrument = "synth";
      this.fallbackMessage = null;
      this.emit();
      return;
    }

    // Non-Pro users cannot download or use sample instruments
    if (!this.isPro) {
      this.activeInstrument = "synth";
      this.fallbackMessage = null;
      this.emit();
      return;
    }

    // Already loaded — activate immediately
    if (this.sfPlayers.has(instrument)) {
      this.activeInstrument = instrument;
      this.fallbackMessage = null;
      this.emit();
      return;
    }

    this.loading = true;
    this.fallbackMessage = null;
    this.sampleStatuses[instrument] = "downloading";
    this.emit();

    try {
      const context = this.getAudioContext();
      const player = await loadSoundfont(context, SOUNDFONT_NAMES[instrument], {
        soundfont: "MuseScore_General",
        format: "mp3",
        destination: this.getMasterGain(),
      });
      this.sfPlayers.set(instrument, player);
      this.sampleStatuses[instrument] = "ready";
      // Only switch active instrument if the user hasn't changed their mind
      if (this.selectedInstrument === instrument) {
        this.activeInstrument = instrument;
        this.fallbackMessage = null;
      }
    } catch {
      this.sampleStatuses[instrument] = "error";
      if (this.selectedInstrument === instrument) {
        this.activeInstrument = "synth";
        this.fallbackMessage = "Instrument audio failed to load. Falling back to Synth.";
      }
    } finally {
      this.loading = false;
      this.emit();
    }
  }

  async playNote(midiOrFreq: number, durationSeconds: number, volume = 1): Promise<void> {
    await this.init();
    const context = this.getAudioContext();
    const now = context.currentTime;

    if (this.activeInstrument !== "synth") {
      const player = this.sfPlayers.get(this.activeInstrument as SampleInstrument);
      if (player) {
        const midi = isMidiValue(midiOrFreq) ? midiOrFreq : freqToMidi(midiOrFreq);
        const sfGain = SOUNDFONT_GAIN[this.activeInstrument as SampleInstrument];
        player.play(midiToNoteName(midi), now, {
          duration: durationSeconds,
          gain: volume * sfGain,
          attack: SAMPLE_ATTACK_SECONDS,
        });
        return;
      }
      // Player missing — fall through to synth
      this.activeInstrument = "synth";
      this.emit();
    }

    // Synth: simple sine wave with exponential envelope
    const frequency = isMidiValue(midiOrFreq) ? midiToFrequency(midiOrFreq) : midiOrFreq;
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(SYNTH_PEAK * volume, now + SYNTH_ATTACK_SECONDS);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSeconds);

    oscillator.connect(gain);
    gain.connect(this.getMasterGain());

    oscillator.start(now);
    oscillator.stop(now + durationSeconds);
  }
}
