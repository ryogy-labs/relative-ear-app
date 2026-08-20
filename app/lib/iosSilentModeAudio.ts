import { Capacitor } from "@capacitor/core";

/**
 * Makes WebAudio survive the iOS ring/silent switch.
 *
 * Setting the app's AVAudioSession to `.playback` is not enough on its own. WKWebView
 * plays audio from its own process, and WebKit picks that process's session category from
 * what the page is doing: playback of an `<audio>` or `<video>` element counts as media
 * and ignores the switch, while a bare AudioContext is treated as ambient and gets muted.
 * This app synthesises every note through an AudioContext, so it lands on the wrong side.
 *
 * Keeping one near-silent `<audio>` element looping puts the page on the media-playback
 * side for as long as it runs, and the notes ride along. The AudioContext graph itself is
 * untouched, so nothing about the timing or the sound changes.
 */

const SAMPLE_RATE = 8000;
const DURATION_SECONDS = 1;
// About -80 dBFS at 16-bit: far below anything audible through a phone speaker, but not
// digital silence, which WebKit may discount when deciding whether audio is playing.
const AMPLITUDE = 3;

let keepAliveElement: HTMLAudioElement | null = null;

function createInaudibleWavDataUri(): string {
  const sampleCount = SAMPLE_RATE * DURATION_SECONDS;
  const bytesPerSample = 2;
  const dataSize = sampleCount * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * bytesPerSample, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);

  // A slow sine rather than alternating samples, so nothing lands in the range where a
  // quiet high tone could become audible on headphones.
  for (let i = 0; i < sampleCount; i += 1) {
    const value = Math.round(Math.sin((i / SAMPLE_RATE) * 2 * Math.PI * 60) * AMPLITUDE);
    view.setInt16(44 + i * bytesPerSample, value, true);
  }

  let binary = "";
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }

  return `data:audio/wav;base64,${btoa(binary)}`;
}

/**
 * Call from a user gesture — iOS refuses to start media playback outside one. Safe to call
 * repeatedly; it only starts the element once, and a rejected play() clears the handle so
 * the next tap can retry.
 */
export function enableSilentModePlayback(): void {
  if (typeof window === "undefined" || keepAliveElement) {
    return;
  }

  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "ios") {
    return;
  }

  const element = new Audio(createInaudibleWavDataUri());
  element.loop = true;
  element.setAttribute("playsinline", "");
  keepAliveElement = element;

  void element.play().catch(() => {
    keepAliveElement = null;
  });
}
