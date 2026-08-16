import { instrument as loadSoundfont, type Player } from "soundfont-player";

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

// Per-instrument gain multipliers — tuned so perceived loudness matches Synth
const SOUNDFONT_GAIN: Record<SampleInstrument, number> = {
  piano: 1.5,
  guitar: 1.1,
};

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

// Measured output was around -14 dBFS peak / -30 dBFS RMS, which is what users report as
// too quiet. 2.5x puts a single synth note at roughly -6 dBFS; the worst case is a minor
// second in harmony mode, where the two sines line up closely enough to reach ~0.86 —
// still short of full scale.
const MASTER_GAIN = 2.5;

// Below the threshold the curve is exactly linear, so ordinary playback passes through
// untouched and only a genuine overload gets rounded off. A WaveShaper with oversample
// "none" is memoryless and adds no latency, unlike DynamicsCompressorNode, which carries
// a 6 ms lookahead — audio has to stay in step with the interval being played.
const SOFT_CLIP_THRESHOLD = 0.7;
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
export function createMasterChain(context: AudioContext): GainNode {
  const masterGain = context.createGain();
  masterGain.gain.value = MASTER_GAIN;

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
        player.play(midiToNoteName(midi), now, { duration: durationSeconds, gain: volume * sfGain });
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
    gain.gain.exponentialRampToValueAtTime(0.20 * volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSeconds);

    oscillator.connect(gain);
    gain.connect(this.getMasterGain());

    oscillator.start(now);
    oscillator.stop(now + durationSeconds);
  }
}
