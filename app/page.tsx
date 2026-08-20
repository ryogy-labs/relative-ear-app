"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import {
  AudioEngine,
  createMasterChain,
  resumeAudioContext,
  SFX_MASTER_GAIN,
  type InstrumentKey,
  type SampleStatus,
} from "./lib/audioEngine";
import { getIsPro, setIsPro as persistIsPro } from "./lib/entitlements";
import {
  buildQuestionKey,
  runQuestionIdentityLightweightChecks,
  shouldRerollConsecutiveFixedQuestion,
} from "./lib/questionIdentity";
import { useProUpsell } from "./lib/useProUpsell";
import {
  getProPurchaseState,
  initializeProPurchase,
  purchasePro,
  restoreProPurchases,
  subscribeToProPurchaseState,
} from "./lib/proPurchase";
import {
  aggregateDailyRange,
  createEmptyStatsStore,
  incrementStatsForAnswer,
  loadStats,
  saveStats,
  type StatsStore,
} from "./lib/statsStore";
import {
  DEFAULT_APP_SETTINGS,
  loadAppSettings,
  saveAppSettings,
  type ButtonSizeKey,
  type DirectionSetting,
  type Language,
  type NoteLengthKey,
  type RootMode,
  type TrainingMode,
} from "./lib/settingsStore";
import {
  formatDateKey,
  getTodayDate,
  getTodayKey,
  getVirtualTodayState,
  setVirtualTodayDateKey,
  setVirtualTodayEnabled,
} from "./lib/today";

type Interval = {
  id: string;
  semitones: number;
};

type ResolvedDirection = "ascending" | "descending";
type PresetKey = "beginner" | "basic" | "jazzIntro";
type AppTab = "practice" | "stats" | "settings";
type HistoryRange = "day" | "week" | "month";

type Round = {
  answerId: string;
  distance: number;
  direction: ResolvedDirection;
  note1Midi: number;
  note2Midi: number;
};

type UiText = {
  title: string;
  settings: string;
  systemSettings: string;
  practiceSettings: string;
  language: string;
  presets: string;
  beginner: string;
  basic: string;
  jazzIntro: string;
  maxRange: string;
  oneOctave: string;
  twoOctaves: string;
  rangeHelp: string;
  mode: string;
  melodic: string;
  harmony: string;
  modeHelp: string;
  direction: string;
  directionHelp: string;
  ascending: string;
  descending: string;
  random: string;
  noteLength: string;
  rootMode: string;
  fixedC: string;
  rootModeHelp: string;
  instrument: string;
  synth: string;
  piano: string;
  guitar: string;
  buttonSize: string;
  large: string;
  small: string;
  short: string;
  medium: string;
  long: string;
  intervalPool: string;
  minOneIntervalAlert: string;
  practice: string;
  practiceHelp: string;
  play: string;
  currentDirection: string;
  selectOne: string;
  nextInterval: string;
  stats: string;
  allTime: string;
  history: string;
  day: string;
  week: string;
  month: string;
  today: string;
  historyLockedDescription: string;
  upgradeToPro: string;
  total: string;
  correct: string;
  accuracy: string;
  correctFeedback: string;
  incorrectFeedback: string;
  correctAnswer: string;
  octaveLabel: string;
  keyboard: string;
  keyboardHelp: string;
  showKeyboard: string;
  closeKeyboard: string;
  intervalBreakdown: string;
  resetStats: string;
  soundEffects: string;
  forceProDev: string;
  plan: string;
  currentPlan: string;
  freePlan: string;
  proPlan: string;
  proActive: string;
  data: string;
  proOnlyInstruments: string;
  intervalPoolLockedDescription: string;
  on: string;
  off: string;
  loading: string;
  downloading: string;
  sampleReady: string;
  resetStatsInSettings: string;
  resetStatsConfirm: string;
  devTools: string;
  virtualToday: string;
  virtualDate: string;
  apply: string;
  invalidDate: string;
  minusOneDay: string;
  plusOneDay: string;
  upsellTitle: string;
  upsellBenefitCustomPool: string;
  upsellBenefitHistory: string;
  upsellBenefitInstruments: string;
  upsellOneTimePurchase: string;
  upsellContinue: string;
  upsellNotNow: string;
  restorePurchases: string;
  purchasing: string;
  purchaseSuccess: string;
  purchaseAlreadyOwned: string;
  purchaseCancelled: string;
  purchaseFailed: string;
  restoreSuccess: string;
  restoreNothing: string;
  restoreFailed: string;
  purchaseUnavailable: string;
};

const I18N: Record<Language, UiText> = {
  en: {
    title: "Interval Ear Trainer",
    settings: "Settings",
    systemSettings: "System Settings",
    practiceSettings: "Practice Settings",
    language: "Language",
    presets: "Presets",
    beginner: "Easy",
    basic: "Normal",
    jazzIntro: "Hard",
    maxRange: "Max Interval Range",
    oneOctave: "1 Oct",
    twoOctaves: "2 Oct",
    rangeHelp: "Choose the maximum distance between the two notes.",
    mode: "Mode",
    melodic: "Melodic",
    harmony: "Harmony",
    modeHelp:
      "Melodic:\nTwo notes play one after another.\nThe first note is the reference.\n\nHarmony:\nTwo notes play together.\nThe lower note is the reference.",
    direction: "Melodic Direction",
    directionHelp:
      "Ascending plays upward from the first note, Descending plays downward, and Random chooses either each time. This setting applies only in Melodic mode.",
    ascending: "Ascending",
    descending: "Descending",
    random: "Random",
    noteLength: "Note Length",
    rootMode: "Root Mode",
    fixedC: "C Fixed",
    rootModeHelp:
      "Random changes the reference note each question. C Fixed always uses C as the reference note.",
    instrument: "Instrument",
    synth: "Synth",
    piano: "Piano",
    guitar: "Guitar",
    buttonSize: "Button Size",
    large: "Large",
    small: "Small",
    short: "Short",
    medium: "Medium",
    long: "Long",
    intervalPool: "Interval Pool",
    minOneIntervalAlert: "Please select at least one interval.",
    practice: "Practice",
    practiceHelp: "Listen. Feel the distance. Choose the interval.",
    play: "Play",
    currentDirection: "Current direction",
    selectOne: "Select at least one interval to start.",
    nextInterval: "Next interval",
    stats: "Stats",
    allTime: "All Time",
    history: "History",
    day: "Day",
    week: "Week",
    month: "Month",
    today: "Today",
    historyLockedDescription: "Unlock detailed stats with Pro.",
    upgradeToPro: "Upgrade to Pro",
    total: "Total",
    correct: "Correct",
    accuracy: "Accuracy",
    correctFeedback: "Correct!",
    incorrectFeedback: "Incorrect.",
    correctAnswer: "Correct answer:",
    octaveLabel: "Octave",
    keyboard: "Keyboard",
    keyboardHelp: "Tap keys to verify the interval.",
    showKeyboard: "Show keyboard",
    closeKeyboard: "Close keyboard",
    intervalBreakdown: "Interval Breakdown",
    resetStats: "Reset Stats",
    soundEffects: "Sound Effects",
    forceProDev: "Force Pro (dev)",
    plan: "Plan",
    currentPlan: "Current Plan",
    freePlan: "Free",
    proPlan: "Pro",
    proActive: "Pro Active",
    data: "Data",
    proOnlyInstruments: "Piano and Guitar are Pro features.",
    intervalPoolLockedDescription: "Unlock Pro to practice specific intervals.",
    on: "ON",
    off: "OFF",
    loading: "Loading...",
    downloading: "Downloading...",
    sampleReady: "Ready",
    resetStatsInSettings: "Reset all stats",
    resetStatsConfirm: "Reset all stats? This cannot be undone.",
    devTools: "Dev Tools",
    virtualToday: "Virtual Today",
    virtualDate: "Virtual Date",
    apply: "Apply",
    invalidDate: "Enter a valid date (YYYY-MM-DD).",
    minusOneDay: "-1 day",
    plusOneDay: "+1 day",
    upsellTitle: "Upgrade to Pro",
    upsellBenefitCustomPool: "Practice specific intervals (custom pool)",
    upsellBenefitHistory: "Detailed history (Day / Week / Month)",
    upsellBenefitInstruments: "Premium piano & guitar sounds",
    upsellOneTimePurchase: "One-time purchase",
    upsellContinue: "Continue",
    upsellNotNow: "Not now",
    restorePurchases: "Restore purchase",
    purchasing: "Purchasing...",
    purchaseSuccess: "Pro unlocked.",
    purchaseAlreadyOwned: "Pro is already active on this device.",
    purchaseCancelled: "Purchase cancelled.",
    purchaseFailed: "Purchase failed. Please try again.",
    restoreSuccess: "Purchase restored.",
    restoreNothing: "No prior Pro purchase was found.",
    restoreFailed: "Restore failed. Please try again.",
    purchaseUnavailable: "In-app purchase is only available in the iOS app.",
  },
  ja: {
    title: "相対音感トレーナー",
    settings: "設定",
    systemSettings: "システム設定",
    practiceSettings: "練習設定",
    language: "言語",
    presets: "プリセット",
    beginner: "初級",
    basic: "中級",
    jazzIntro: "上級",
    maxRange: "最大音程範囲",
    oneOctave: "1オクターブ",
    twoOctaves: "2オクターブ",
    rangeHelp: "2音間の最大距離を選択します。",
    mode: "モード",
    melodic: "メロディック",
    harmony: "ハーモニー",
    modeHelp:
      "メロディック:\n2音を順番に鳴らします。\n最初の音が基準音です。\n\nハーモニー:\n2音を同時に鳴らします。\n低い音が基準音です。",
    direction: "音の向き",
    directionHelp: "上は1音目より高い音、下は1音目より低い音、ランダムは毎回どちらかで出題。",
    ascending: "上",
    descending: "下",
    random: "ランダム",
    noteLength: "音の長さ",
    rootMode: "ルートモード",
    fixedC: "C固定",
    rootModeHelp: "ランダムは毎回基準音が変わります。C固定は常にCを基準音にします。",
    instrument: "音色",
    synth: "シンセ",
    piano: "ピアノ",
    guitar: "ギター",
    buttonSize: "ボタンサイズ",
    large: "大",
    small: "小",
    short: "短",
    medium: "中",
    long: "長",
    intervalPool: "出題音程プール",
    minOneIntervalAlert: "最低1つは選択してください。",
    practice: "練習",
    practiceHelp: "音を聴いて、度数を選択。",
    play: "再生",
    currentDirection: "現在の方向",
    selectOne: "少なくとも1つの音程を選択してください。",
    nextInterval: "次の音程",
    stats: "統計",
    allTime: "全期間",
    history: "履歴",
    day: "日",
    week: "週",
    month: "月",
    today: "今日",
    historyLockedDescription: "Proで詳細な統計を利用できます。",
    upgradeToPro: "Proにアップグレード",
    total: "総数",
    correct: "正解",
    accuracy: "正答率",
    correctFeedback: "正解",
    incorrectFeedback: "不正解",
    correctAnswer: "正解の音程",
    octaveLabel: "オクターブ",
    keyboard: "キーボード",
    keyboardHelp: "鍵盤をタップして音程を確認できます。",
    showKeyboard: "キーボードを表示",
    closeKeyboard: "キーボードを閉じる",
    intervalBreakdown: "音程別成績",
    resetStats: "統計をリセット",
    soundEffects: "効果音",
    forceProDev: "Pro強制（開発）",
    plan: "プラン",
    currentPlan: "現在のプラン",
    freePlan: "Free",
    proPlan: "Pro",
    proActive: "Pro有効",
    data: "データ",
    proOnlyInstruments: "ピアノとギターはPro機能です。",
    intervalPoolLockedDescription: "Proにアップグレードすると特定の音程を練習できます。",
    on: "ON",
    off: "OFF",
    loading: "読み込み中...",
    downloading: "ダウンロード中...",
    sampleReady: "準備完了",
    resetStatsInSettings: "統計をすべてリセット",
    resetStatsConfirm: "統計をすべてリセットしますか？この操作は元に戻せません。",
    devTools: "開発ツール",
    virtualToday: "仮想今日",
    virtualDate: "仮想日付",
    apply: "適用",
    invalidDate: "有効な日付を入力してください（YYYY-MM-DD）。",
    minusOneDay: "-1日",
    plusOneDay: "+1日",
    upsellTitle: "Proにアップグレード",
    upsellBenefitCustomPool: "特定の音程を集中練習（カスタムプール）",
    upsellBenefitHistory: "詳細な履歴（Day / Week / Month）",
    upsellBenefitInstruments: "高品質なピアノ / ギター音色",
    upsellOneTimePurchase: "買い切りプラン",
    upsellContinue: "続ける",
    upsellNotNow: "今はしない",
    restorePurchases: "購入を復元",
    purchasing: "購入中...",
    purchaseSuccess: "Proが有効になりました。",
    purchaseAlreadyOwned: "この端末ではすでにProが有効です。",
    purchaseCancelled: "購入をキャンセルしました。",
    purchaseFailed: "購入に失敗しました。もう一度お試しください。",
    restoreSuccess: "購入を復元しました。",
    restoreNothing: "復元できるPro購入が見つかりませんでした。",
    restoreFailed: "復元に失敗しました。もう一度お試しください。",
    purchaseUnavailable: "アプリ内課金はiOSアプリ内でのみ利用できます。",
  },
};

const INTERVALS: Interval[] = [
  { id: "m2", semitones: 1 },
  { id: "M2", semitones: 2 },
  { id: "m3", semitones: 3 },
  { id: "M3", semitones: 4 },
  { id: "P4", semitones: 5 },
  { id: "b5", semitones: 6 },
  { id: "P5", semitones: 7 },
  { id: "#5", semitones: 8 },
  { id: "M6", semitones: 9 },
  { id: "m7", semitones: 10 },
  { id: "M7", semitones: 11 },
  { id: "P8", semitones: 12 },
];

const PRESETS: Record<PresetKey, string[]> = {
  beginner: ["M3", "P5", "P8"],
  basic: ["M2", "M3", "P4", "P5", "M6", "M7", "P8"],
  jazzIntro: ["m2", "M2", "m3", "M3", "P4", "b5", "P5", "#5", "M6", "m7", "M7", "P8"],
};

const NOTE_LENGTHS: Record<NoteLengthKey, number> = {
  short: 0.6,
  medium: 1.0,
  long: 2.0,
};

const KEYBOARD_MIN_MIDI = 60; // C4
const KEYBOARD_MAX_MIDI = 84; // C6
const WHITE_SEMITONES = new Set([0, 2, 4, 5, 7, 9, 11]);
const WHITE_KEY_WIDTH = 48;
const BLACK_KEY_WIDTH = Math.round(WHITE_KEY_WIDTH * 0.62);

function createInitialIntervalStats(): Record<string, { answered: number; correct: number }> {
  return Object.fromEntries(
    INTERVALS.map((interval) => [interval.id, { answered: 0, correct: 0 }]),
  ) as Record<string, { answered: number; correct: number }>;
}

function matchesPresetSelection(selectedIds: string[], presetIds: string[]): boolean {
  if (selectedIds.length !== presetIds.length) {
    return false;
  }

  const selectedSet = new Set(selectedIds);
  return presetIds.every((id) => selectedSet.has(id));
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function pickRandomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function resolveDirection(setting: DirectionSetting): ResolvedDirection {
  if (setting === "random") {
    return Math.random() < 0.5 ? "ascending" : "descending";
  }

  return setting;
}

function resolveRootMidi(
  rootMode: RootMode,
  mode: TrainingMode,
  direction: ResolvedDirection,
): number | null {
  if (rootMode === "random") {
    return null;
  }
  // Keep C as the root pitch class while staying in visible keyboard range.
  return mode === "melodic" && direction === "descending" ? 72 : 60;
}

function playedBaseDistance(
  answerSemitones: number,
  mode: TrainingMode,
  direction: ResolvedDirection,
): number {
  if (mode === "melodic" && direction === "descending") {
    if (answerSemitones === 12) {
      return 12;
    }

    const downwardDistance = (12 - answerSemitones) % 12;
    return downwardDistance === 0 ? 12 : downwardDistance;
  }

  return answerSemitones;
}

function distanceOptions(baseSemitones: number, maxRange: 12 | 24): number[] {
  if (baseSemitones === 12) {
    return maxRange === 24 ? [12, 24] : [12];
  }

  if (maxRange === 24 && baseSemitones + 12 <= 24) {
    return [baseSemitones, baseSemitones + 12];
  }

  return [baseSemitones];
}

function intervalDisplayLabel(intervalId: string, language: Language): string {
  if (intervalId === "m2") {
    return "b2";
  }

  if (intervalId === "m7") {
    return "b7";
  }

  if (intervalId === "P8") {
    return I18N[language].octaveLabel;
  }

  return intervalId;
}

function degreeLabelFromRoot(rootMidi: number, targetMidi: number): string {
  const diff = ((targetMidi - rootMidi) % 12 + 12) % 12;
  const labels = ["R", "b2", "2", "b3", "3", "4", "b5", "5", "#5", "6", "b7", "7"];
  return labels[diff];
}

function startOfDay(date: Date): Date {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function addMonths(date: Date, months: number): Date {
  const next = new Date(date);
  next.setMonth(next.getMonth() + months);
  return next;
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function formatIsoDay(date: Date): string {
  return formatDateKey(date);
}

function formatIsoMonth(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function getHistoryRangeBounds(range: HistoryRange, anchor: Date): { startDate: Date; endDate: Date; label: string } {
  if (range === "day") {
    const dayStart = startOfDay(anchor);
    return { startDate: dayStart, endDate: dayStart, label: formatIsoDay(dayStart) };
  }

  if (range === "week") {
    const weekEndDate = startOfDay(anchor);
    const weekStart = addDays(weekEndDate, -6);
    return {
      startDate: weekStart,
      endDate: weekEndDate,
      label: `${formatIsoDay(weekStart)} – ${formatIsoDay(weekEndDate)}`,
    };
  }

  const monthStart = startOfMonth(anchor);
  return {
    startDate: monthStart,
    endDate: new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0),
    label: formatIsoMonth(monthStart),
  };
}

const IS_DEV_BUILD = process.env.NODE_ENV !== "production";
const SHOW_DEV_TOOLS = typeof window === "undefined" ? true : Capacitor.getPlatform() !== "ios";
const FIXED_ROOT_REROLL_MAX_TRIES = 10;

function useSfx(enabled: boolean) {
  const audioContextRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);

  const ensureContext = useCallback(async (): Promise<AudioContext | null> => {
    if (!enabled || typeof window === "undefined") {
      return null;
    }

    if (!audioContextRef.current) {
      audioContextRef.current = new window.AudioContext();
      masterGainRef.current = createMasterChain(audioContextRef.current, SFX_MASTER_GAIN);
    }

    await resumeAudioContext(audioContextRef.current);

    return audioContextRef.current;
  }, [enabled]);

  const playTone = useCallback(
    (
      audioContext: AudioContext,
      frequency: number,
      startTime: number,
      duration: number,
      type: OscillatorType = "sine",
      volume = 0.35,
    ) => {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();

      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      oscillator.connect(gain);
      gain.connect(masterGainRef.current ?? audioContext.destination);

      oscillator.start(startTime);
      oscillator.stop(startTime + duration);
    },
    [],
  );

  const playCorrect = useCallback(async () => {
    try {
      const audioContext = await ensureContext();
      if (!audioContext) {
        return;
      }

      const now = audioContext.currentTime;
      playTone(audioContext, 880, now, 0.09, "sine", 0.22);
      playTone(audioContext, 1174.66, now + 0.1, 0.12, "sine", 0.25);
    } catch {
      // Avoid UI-breaking errors on unsupported/restricted audio contexts.
    }
  }, [ensureContext, playTone]);

  const playWrong = useCallback(async () => {
    try {
      const audioContext = await ensureContext();
      if (!audioContext) {
        return;
      }

      const now = audioContext.currentTime;
      // Quieter than the correct sound, and quieter again than its amplitude suggests it
      // needs to be: the square wave's harmonics make it read as louder than a sine at the
      // same level.
      playTone(audioContext, 220, now, 0.14, "square", 0.095);
      playTone(audioContext, 180, now + 0.11, 0.16, "sine", 0.08);
    } catch {
      // Avoid UI-breaking errors on unsupported/restricted audio contexts.
    }
  }, [ensureContext, playTone]);

  return { ensureContext, playCorrect, playWrong };
}

export default function Home() {
  const [language, setLanguage] = useState<Language>(DEFAULT_APP_SETTINGS.language);
  const [selectedIntervalIds, setSelectedIntervalIds] = useState<string[]>(DEFAULT_APP_SETTINGS.selectedIntervalIds);
  const [maxRange, setMaxRange] = useState<12 | 24>(DEFAULT_APP_SETTINGS.maxRange);
  const [mode, setMode] = useState<TrainingMode>(DEFAULT_APP_SETTINGS.mode);
  const [directionSetting, setDirectionSetting] = useState<DirectionSetting>(DEFAULT_APP_SETTINGS.directionSetting);
  const [noteLength, setNoteLength] = useState<NoteLengthKey>(DEFAULT_APP_SETTINGS.noteLength);
  const [rootMode, setRootMode] = useState<RootMode>(DEFAULT_APP_SETTINGS.rootMode);
  const [instrument, setInstrument] = useState<InstrumentKey>(DEFAULT_APP_SETTINGS.instrument);
  const [buttonSize, setButtonSize] = useState<ButtonSizeKey>(DEFAULT_APP_SETTINGS.buttonSize);
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(DEFAULT_APP_SETTINGS.sfxEnabled);
  const [activeTab, setActiveTab] = useState<AppTab>("practice");
  const [keyboardVisible, setKeyboardVisible] = useState<boolean>(true);
  const [isPro, setIsProState] = useState<boolean>(false);
  const [historyRange, setHistoryRange] = useState<HistoryRange>("day");
  const [historyAnchor, setHistoryAnchor] = useState<Date>(() => startOfDay(getTodayDate()));
  const [virtualTodayEnabled, setVirtualTodayEnabledState] = useState<boolean>(() => {
    if (!IS_DEV_BUILD) {
      return false;
    }
    return getVirtualTodayState().enabled;
  });
  const [virtualDateInput, setVirtualDateInput] = useState<string>(() => {
    if (!IS_DEV_BUILD) {
      return formatDateKey(getTodayDate());
    }
    return getVirtualTodayState().dateKey;
  });
  const [virtualDateError, setVirtualDateError] = useState<string>("");

  const [currentRound, setCurrentRound] = useState<Round | null>(null);
  const [resultStatus, setResultStatus] = useState<"idle" | "correct" | "incorrect">("idle");
  const [resultAnswerLabel, setResultAnswerLabel] = useState<string>("");
  const [answered, setAnswered] = useState<boolean>(false);
  const [submittedChoiceId, setSubmittedChoiceId] = useState<string | null>(null);
  const [intervalPoolAlert, setIntervalPoolAlert] = useState<boolean>(false);
  const [statsStore, setStatsStore] = useState<StatsStore>(createEmptyStatsStore);
  const keyboardScrollRef = useRef<HTMLDivElement | null>(null);
  const previousQuestionKeyRef = useRef<string | null>(null);
  const scheduledPlaybackRef = useRef<number[]>([]);
  const audioEngineRef = useRef<AudioEngine>(new AudioEngine());
  const [instrumentFallbackMessage, setInstrumentFallbackMessage] = useState<string | null>(null);
  const [sampleStatus, setSampleStatus] = useState<Record<"piano" | "guitar", SampleStatus>>({
    piano: "idle",
    guitar: "idle",
  });
  const [isPurchaseBusy, setIsPurchaseBusy] = useState<boolean>(false);
  const [canRestorePurchase, setCanRestorePurchase] = useState<boolean>(false);
  const [settingsLoaded, setSettingsLoaded] = useState<boolean>(false);

  const t = I18N[language];
  const { ensureContext, playCorrect, playWrong } = useSfx(sfxEnabled);

  const questionPool = useMemo(
    () => INTERVALS.filter((interval) => selectedIntervalIds.includes(interval.id)),
    [selectedIntervalIds],
  );

  const keyboardWhiteKeys = useMemo(
    () =>
      Array.from({ length: KEYBOARD_MAX_MIDI - KEYBOARD_MIN_MIDI + 1 }, (_, index) => KEYBOARD_MIN_MIDI + index)
        .filter((midi) => WHITE_SEMITONES.has(midi % 12)),
    [],
  );

  const keyboardBlackKeys = useMemo(
    () =>
      Array.from({ length: KEYBOARD_MAX_MIDI - KEYBOARD_MIN_MIDI + 1 }, (_, index) => KEYBOARD_MIN_MIDI + index)
        .filter((midi) => !WHITE_SEMITONES.has(midi % 12))
        .map((midi) => ({
          midi,
          whiteCountBefore: keyboardWhiteKeys.filter((whiteMidi) => whiteMidi < midi).length,
        })),
    [keyboardWhiteKeys],
  );

  const total = statsStore.allTime.totalAnswered;
  const correct = statsStore.allTime.totalCorrect;
  const accuracy = total > 0 ? ((correct / total) * 100).toFixed(1) : "0.0";
  const historyBounds = useMemo(
    () => getHistoryRangeBounds(historyRange, historyAnchor),
    [historyRange, historyAnchor],
  );
  const allTimeIntervalStats = useMemo(() => {
    const nextAllTime = createInitialIntervalStats();
    Object.entries(statsStore.allTime.byInterval).forEach(([intervalId, counter]) => {
      if (!nextAllTime[intervalId]) {
        nextAllTime[intervalId] = { answered: 0, correct: 0 };
      }
      nextAllTime[intervalId] = {
        answered: counter.answered,
        correct: counter.correct,
      };
    });
    return nextAllTime;
  }, [statsStore.allTime.byInterval]);
  const historyStats = useMemo(() => {
    const aggregated = aggregateDailyRange(statsStore, historyBounds.startDate, historyBounds.endDate);
    const intervalBreakdown = Object.fromEntries(
      INTERVALS.map((interval) => [
        interval.id,
        {
          answered: aggregated.byInterval[interval.id]?.answered ?? 0,
          correct: aggregated.byInterval[interval.id]?.correct ?? 0,
        },
      ]),
    ) as Record<string, { answered: number; correct: number }>;
    return {
      total: aggregated.totalAnswered,
      correct: aggregated.totalCorrect,
      accuracy:
        aggregated.totalAnswered > 0 ? ((aggregated.totalCorrect / aggregated.totalAnswered) * 100).toFixed(1) : "0.0",
      intervalBreakdown,
    };
  }, [historyBounds.endDate, historyBounds.startDate, statsStore]);

  useEffect(() => {
    let active = true;
    const hydrateSettings = async () => {
      const loaded = await loadAppSettings();
      if (!active) {
        return;
      }

      setLanguage(loaded.language);
      setSelectedIntervalIds(loaded.selectedIntervalIds);
      setMaxRange(loaded.maxRange);
      setMode(loaded.mode);
      setDirectionSetting(loaded.directionSetting);
      setNoteLength(loaded.noteLength);
      setRootMode(loaded.rootMode);
      setInstrument(loaded.instrument);
      setButtonSize(loaded.buttonSize);
      setSfxEnabled(loaded.sfxEnabled);
      setSettingsLoaded(true);
    };
    void hydrateSettings();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!settingsLoaded) {
      return;
    }

    void saveAppSettings({
      language,
      selectedIntervalIds,
      maxRange,
      mode,
      directionSetting,
      noteLength,
      rootMode,
      instrument,
      buttonSize,
      sfxEnabled,
    });
  }, [
    buttonSize,
    directionSetting,
    instrument,
    language,
    maxRange,
    mode,
    noteLength,
    rootMode,
    selectedIntervalIds,
    settingsLoaded,
    sfxEnabled,
  ]);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    let active = true;
    const hydrateStats = async () => {
      const loaded = await loadStats();
      if (!active) {
        return;
      }
      setStatsStore(loaded);
    };
    void hydrateStats();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadEntitlements = async () => {
      const nextIsPro = await getIsPro();
      if (active) {
        setIsProState(nextIsPro);
      }
    };
    void loadEntitlements();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToProPurchaseState((purchaseState) => {
      setIsPurchaseBusy(purchaseState.isBusy);
      setCanRestorePurchase(purchaseState.canRestore);
      setIsProState(purchaseState.isPro);
    });

    void initializeProPurchase().then(() => {
      const purchaseState = getProPurchaseState();
      setIsPurchaseBusy(purchaseState.isBusy);
      setCanRestorePurchase(purchaseState.canRestore);
      setIsProState(purchaseState.isPro);
    });

    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!IS_DEV_BUILD) {
      return;
    }
    runQuestionIdentityLightweightChecks();
  }, []);

  useEffect(() => {
    const unsubscribe = audioEngineRef.current.subscribe((status) => {
      setInstrumentFallbackMessage(status.fallbackMessage);
      setSampleStatus(status.sampleStatus);
    });
    return unsubscribe;
  }, []);

  // Pro status and instrument are applied together, and on changes to either: the
  // engine silently substitutes synth for a sample instrument while it still believes
  // the user is on the free plan, so a Pro user whose saved instrument loaded before
  // their entitlement did would otherwise stay on synth until they re-picked it.
  useEffect(() => {
    let cancelled = false;
    const applyInstrument = async () => {
      audioEngineRef.current.setProStatus(isPro);
      if (cancelled) {
        return;
      }
      await audioEngineRef.current.setInstrument(instrument);
    };
    void applyInstrument();
    return () => {
      cancelled = true;
    };
  }, [instrument, isPro]);

  const handlePurchaseContinue = useCallback(async (): Promise<string | null> => {
    const outcome = await purchasePro();
    switch (outcome.status) {
      case "success":
        return t.purchaseSuccess;
      case "already-owned":
        return t.purchaseAlreadyOwned;
      case "cancelled":
        return t.purchaseCancelled;
      case "unsupported":
        return t.purchaseUnavailable;
      case "failed":
        return outcome.detail ? `${t.purchaseFailed} ${outcome.detail}` : t.purchaseFailed;
      default:
        return t.purchaseFailed;
    }
  }, [t.purchaseAlreadyOwned, t.purchaseCancelled, t.purchaseFailed, t.purchaseSuccess, t.purchaseUnavailable]);

  const handleRestoreContinue = useCallback(async (): Promise<string | null> => {
    const outcome = await restoreProPurchases();
    switch (outcome.status) {
      case "restored":
      case "already-owned":
        return t.restoreSuccess;
      case "nothing-to-restore":
        return t.restoreNothing;
      case "unsupported":
        return t.purchaseUnavailable;
      case "failed":
        return outcome.detail ? `${t.restoreFailed} ${outcome.detail}` : t.restoreFailed;
      default:
        return t.restoreFailed;
    }
  }, [t.purchaseUnavailable, t.restoreFailed, t.restoreNothing, t.restoreSuccess]);

  const { openProUpsell, ProUpsellModalNode } = useProUpsell(
    {
      title: t.upsellTitle,
      benefits: [t.upsellBenefitCustomPool, t.upsellBenefitHistory, t.upsellBenefitInstruments],
      pricingNote: t.upsellOneTimePurchase,
      continueLabel: isPurchaseBusy ? t.purchasing : t.upsellContinue,
      notNowLabel: t.upsellNotNow,
      restoreLabel: t.restorePurchases,
    },
    {
      onContinue: handlePurchaseContinue,
      onRestore: handleRestoreContinue,
      showRestore: canRestorePurchase,
      isBusy: isPurchaseBusy,
    },
  );

  const clearScheduledPlayback = useCallback(() => {
    scheduledPlaybackRef.current.forEach((timeoutId) => {
      window.clearTimeout(timeoutId);
    });
    scheduledPlaybackRef.current = [];
  }, []);

  useEffect(
    () => () => {
      clearScheduledPlayback();
    },
    [clearScheduledPlayback],
  );

  const playSingleNote = useCallback(
    async (midi: number) => {
      const duration = NOTE_LENGTHS[noteLength];
      await ensureContext();
      await audioEngineRef.current.playNote(midi, duration);
    },
    [ensureContext, noteLength],
  );

  const createRound = (): Round | null => {
    if (questionPool.length === 0) {
      setCurrentRound(null);
      previousQuestionKeyRef.current = null;
      return null;
    }

    let fixedModeRerollAttempts = 0;
    for (let i = 0; i < 40; i += 1) {
      const nextAnswer = pickRandom(questionPool);
      const nextDirection = resolveDirection(directionSetting);
      const rootMidi = resolveRootMidi(rootMode, mode, nextDirection);
      const baseDistance = playedBaseDistance(nextAnswer.semitones, mode, nextDirection);
      const maxFixedDistance =
        rootMidi == null
          ? KEYBOARD_MAX_MIDI - KEYBOARD_MIN_MIDI
          :
        mode === "melodic" && nextDirection === "descending"
          ? rootMidi - KEYBOARD_MIN_MIDI
          : KEYBOARD_MAX_MIDI - rootMidi;

      const possibleDistances = distanceOptions(baseDistance, maxRange).filter((distance) => {
        if (distance > KEYBOARD_MAX_MIDI - KEYBOARD_MIN_MIDI) {
          return false;
        }
        if (rootMidi != null) {
          return distance <= maxFixedDistance;
        }
        return true;
      });

      if (possibleDistances.length === 0) {
        continue;
      }

      const nextDistance = pickRandom(possibleDistances);

      let note1 = 60;
      if (rootMidi != null) {
        note1 = rootMidi;
      } else {
        let note1Min = KEYBOARD_MIN_MIDI;
        let note1Max = KEYBOARD_MAX_MIDI;

        if (mode === "melodic" && nextDirection === "descending") {
          note1Min = KEYBOARD_MIN_MIDI + nextDistance;
          note1Max = KEYBOARD_MAX_MIDI;
        } else {
          note1Min = KEYBOARD_MIN_MIDI;
          note1Max = KEYBOARD_MAX_MIDI - nextDistance;
        }

        if (note1Min > note1Max) {
          continue;
        }

        note1 = pickRandomInt(note1Min, note1Max);
      }

      const note2 =
        mode === "melodic"
          ? nextDirection === "ascending"
            ? note1 + nextDistance
            : note1 - nextDistance
          : note1 + nextDistance;

      if (note2 < KEYBOARD_MIN_MIDI || note2 > KEYBOARD_MAX_MIDI) {
        continue;
      }

      const round: Round = {
        answerId: nextAnswer.id,
        distance: nextDistance,
        direction: nextDirection,
        note1Midi: note1,
        note2Midi: note2,
      };
      const candidateKey = buildQuestionKey({
        rootMidi: round.note1Midi,
        intervalId: round.answerId,
        mode,
        direction: round.direction,
        note1Midi: round.note1Midi,
        note2Midi: round.note2Midi,
      });

      if (
        shouldRerollConsecutiveFixedQuestion({
          rootMode,
          previousKey: previousQuestionKeyRef.current,
          candidateKey,
          intervalPoolSize: questionPool.length,
          rerollAttempts: fixedModeRerollAttempts,
          maxRerolls: FIXED_ROOT_REROLL_MAX_TRIES,
        })
      ) {
        fixedModeRerollAttempts += 1;
        continue;
      }

      setCurrentRound(round);
      previousQuestionKeyRef.current = candidateKey;
      setResultStatus("idle");
      setResultAnswerLabel("");
      setAnswered(false);
      setSubmittedChoiceId(null);

      return round;
    }

    setCurrentRound(null);
    return null;
  };

  const getRound = (): Round | null => {
    if (!currentRound || !questionPool.some((interval) => interval.id === currentRound.answerId)) {
      return createRound();
    }

    return currentRound;
  };

  const playInterval = async () => {
    await ensureContext();
    clearScheduledPlayback();

    const round = getRound();
    if (!round) {
      return;
    }

    const noteDuration = NOTE_LENGTHS[noteLength];
    const gap = 0.15;

    if (mode === "harmony") {
      await Promise.all([
        audioEngineRef.current.playNote(round.note1Midi, noteDuration),
        audioEngineRef.current.playNote(round.note2Midi, noteDuration),
      ]);
      return;
    }

    await audioEngineRef.current.playNote(round.note1Midi, noteDuration);
    const timeoutId = window.setTimeout(() => {
      void audioEngineRef.current.playNote(round.note2Midi, noteDuration);
    }, (noteDuration + gap) * 1000);
    scheduledPlaybackRef.current.push(timeoutId);
  };

  const checkAnswer = (selected: Interval) => {
    if (answered) {
      return;
    }

    const round = getRound();
    if (!round) {
      return;
    }

    const isCorrect = selected.id === round.answerId;
    const answerLabel = intervalDisplayLabel(round.answerId, language);
    const dateKey = getTodayKey();

    setSubmittedChoiceId(selected.id);
    setStatsStore((prev) => {
      const next = incrementStatsForAnswer(prev, round.answerId, isCorrect, dateKey);
      void saveStats(next);
      return next;
    });

    if (isCorrect) {
      setResultStatus("correct");
      setResultAnswerLabel("");
      void playCorrect();
    } else {
      setResultStatus("incorrect");
      setResultAnswerLabel(answerLabel);
      void playWrong();
    }

    setAnswered(true);
  };

  const nextRound = () => {
    void createRound();
  };

  const toggleInterval = (intervalId: string) => {
    setSelectedIntervalIds((prev) => {
      if (prev.includes(intervalId)) {
        if (prev.length <= 1) {
          setIntervalPoolAlert(true);
          return prev;
        }
        setIntervalPoolAlert(false);
        return prev.filter((id) => id !== intervalId);
      }

      setIntervalPoolAlert(false);
      return [...prev, intervalId];
    });

    setResultStatus("idle");
    setResultAnswerLabel("");
    setAnswered(false);
    setSubmittedChoiceId(null);
  };

  const applyPreset = (preset: PresetKey) => {
    setSelectedIntervalIds(PRESETS[preset]);
    setIntervalPoolAlert(false);
    setResultStatus("idle");
    setResultAnswerLabel("");
    setAnswered(false);
    setSubmittedChoiceId(null);
  };

  const updateRange = (range: 12 | 24) => {
    setMaxRange(range);
    setResultStatus("idle");
    setResultAnswerLabel("");
    setAnswered(false);
    setSubmittedChoiceId(null);
  };

  const buttonClass = (intervalId: string): string => {
    const sizeClass =
      buttonSize === "large"
        ? "px-4 py-3 text-sm"
        : buttonSize === "medium"
          ? "px-3 py-2.5 text-sm"
          : "px-3 py-2 text-sm";
    const base =
      `rounded-md border border-[var(--border)] font-medium transition disabled:cursor-not-allowed disabled:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--card)] ${sizeClass}`;

    if (!answered || !currentRound) {
      return `${base} hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]`;
    }

    if (intervalId === currentRound.answerId) {
      return `${base} border-[var(--correct-border)] bg-[var(--correct-bg)] text-[var(--correct-text)]`;
    }

    if (submittedChoiceId === intervalId) {
      return `${base} border-[var(--incorrect-border)] bg-[var(--incorrect)] text-[var(--text)]`;
    }

    return `${base} bg-[var(--card)] text-[var(--text)]`;
  };

  const activePreset = useMemo<PresetKey | null>(() => {
    if (matchesPresetSelection(selectedIntervalIds, PRESETS.beginner)) {
      return "beginner";
    }

    if (matchesPresetSelection(selectedIntervalIds, PRESETS.basic)) {
      return "basic";
    }

    if (matchesPresetSelection(selectedIntervalIds, PRESETS.jazzIntro)) {
      return "jazzIntro";
    }

    return null;
  }, [selectedIntervalIds]);

  const presetButtonClass = (preset: PresetKey): string => {
    if (activePreset === preset) {
      return "rounded-md border border-[var(--accent)] bg-[var(--accent)] px-3 py-2 text-sm font-medium text-[var(--bg)]";
    }

    return "rounded-md border border-[var(--border)] px-3 py-2 text-sm font-medium hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]";
  };

  const keyboardWidth = keyboardWhiteKeys.length * WHITE_KEY_WIDTH;
  const keyStartOffsetByMidi = useMemo(() => {
    const offsets = new Map<number, number>();

    keyboardWhiteKeys.forEach((midi, index) => {
      offsets.set(midi, index * WHITE_KEY_WIDTH);
    });

    keyboardBlackKeys.forEach((key) => {
      offsets.set(key.midi, key.whiteCountBefore * WHITE_KEY_WIDTH - BLACK_KEY_WIDTH / 2);
    });

    return offsets;
  }, [keyboardBlackKeys, keyboardWhiteKeys]);

  useEffect(() => {
    if (activeTab !== "practice" || !answered || !currentRound || !keyboardVisible) {
      return;
    }

    const scrollContainer = keyboardScrollRef.current;
    if (!scrollContainer) {
      return;
    }

    const anchorMidi = Math.min(currentRound.note1Midi, currentRound.note2Midi);
    const anchorOffset = keyStartOffsetByMidi.get(anchorMidi);
    if (anchorOffset === undefined) {
      return;
    }

    const targetLeft = Math.max(0, anchorOffset - 12);
    const maxScrollLeft = Math.max(0, scrollContainer.scrollWidth - scrollContainer.clientWidth);

    scrollContainer.scrollTo({
      left: Math.min(targetLeft, maxScrollLeft),
      behavior: "smooth",
    });
  }, [
    activeTab,
    answered,
    currentRound,
    keyboardVisible,
    keyStartOffsetByMidi,
  ]);

  const breakdownCardClass = (answeredCount: number, accuracyValue: number): string => {
    if (answeredCount === 0) {
      return "border-[var(--border)] bg-[color-mix(in_oklab,var(--text)_6%,transparent)] text-[var(--text)]";
    }

    if (accuracyValue >= 80) {
      return "border-[var(--correct-border)] bg-[var(--correct-bg)] text-[var(--correct-text)]";
    }

    if (accuracyValue >= 50) {
      return "border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]";
    }

    return "border-[var(--incorrect-border)] bg-[var(--incorrect)] text-[var(--text)]";
  };

  const resetStats = useCallback(async () => {
    const emptyStore = createEmptyStatsStore();
    setStatsStore(emptyStore);
    await saveStats(emptyStore);
  }, []);

  const tabButtonClass = (tab: AppTab): string => {
    if (activeTab === tab) {
      return "flex-1 rounded-md border border-[var(--accent)] bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--bg)]";
    }

    return "flex-1 rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm font-semibold text-[var(--text)]";
  };

  const answerGridColumnsClass =
    buttonSize === "large" ? "grid-cols-2" : buttonSize === "medium" ? "grid-cols-3" : "grid-cols-4";
  const practiceControlButtonBase =
    "rounded-md px-5 py-3 text-sm font-semibold leading-5 transition disabled:cursor-not-allowed disabled:opacity-40";
  const primaryCardTopPaddingClass = "pt-3";
  const primaryCardHeaderClass = "space-y-px";
  const primaryCardTitleClass = "text-xl font-semibold leading-tight";
  const primaryCardHelpClass = "text-xs leading-tight text-[var(--muted)]";
  const bottomNavShellClass =
    "fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border)] bg-[color-mix(in_oklab,var(--card)_96%,transparent)] backdrop-blur";
  const bottomNavCardClass =
    "mx-auto flex max-w-5xl gap-2 px-5 pb-[calc(env(safe-area-inset-bottom,0px)+4px)] pt-1.5 sm:px-6";
  const moveHistory = (direction: -1 | 1) => {
    setHistoryAnchor((prev) => {
      if (historyRange === "day") {
        return startOfDay(addDays(prev, direction));
      }
      if (historyRange === "week") {
        const shiftedEndDate = startOfDay(addDays(prev, direction * 7));
        if (direction > 0) {
          const today = startOfDay(getTodayDate());
          return shiftedEndDate > today ? today : shiftedEndDate;
        }
        return shiftedEndDate;
      }
      return startOfMonth(addMonths(prev, direction));
    });
  };
  const jumpHistoryToday = () => {
    setHistoryAnchor(startOfDay(getTodayDate()));
  };
  const isHistoryToday = isSameDay(historyAnchor, getTodayDate());
  const openUpsellIfNeeded = useCallback(() => {
    if (isPro) {
      return;
    }
    openProUpsell();
  }, [isPro, openProUpsell]);
  const applyVirtualDate = useCallback((candidate: string) => {
    if (!IS_DEV_BUILD) {
      return;
    }
    const ok = setVirtualTodayDateKey(candidate);
    if (!ok) {
      setVirtualDateError(t.invalidDate);
      return;
    }
    setVirtualDateError("");
    const state = getVirtualTodayState();
    setVirtualDateInput(state.dateKey);
    if (state.enabled) {
      setHistoryAnchor(startOfDay(getTodayDate()));
    }
  }, [t.invalidDate]);
  const toggleVirtualToday = useCallback((enabled: boolean) => {
    if (!IS_DEV_BUILD) {
      return;
    }
    setVirtualTodayEnabled(enabled);
    setVirtualTodayEnabledState(enabled);
    setVirtualDateError("");
    if (enabled) {
      applyVirtualDate(virtualDateInput);
      setHistoryAnchor(startOfDay(getTodayDate()));
      return;
    }
    setHistoryAnchor(startOfDay(getTodayDate()));
  }, [applyVirtualDate, virtualDateInput]);
  const shiftVirtualDate = useCallback((deltaDays: number) => {
    if (!IS_DEV_BUILD) {
      return;
    }
    const baseState = getVirtualTodayState();
    const baseDate = baseState.enabled ? getTodayDate() : startOfDay(getTodayDate());
    const shifted = addDays(startOfDay(baseDate), deltaDays);
    const shiftedKey = formatDateKey(shifted);
    setVirtualDateInput(shiftedKey);
    applyVirtualDate(shiftedKey);
  }, [applyVirtualDate]);
  const handleResetStats = useCallback(() => {
    if (typeof window !== "undefined") {
      const ok = window.confirm(t.resetStatsConfirm);
      if (!ok) {
        return;
      }
    }
    void resetStats();
  }, [resetStats, t.resetStatsConfirm]);
  const toggleProDev = async (value: boolean) => {
    setIsProState(value);
    if (!value) {
      setInstrument("synth");
    }
    await persistIsPro(value);
  };

  return (
    <main className="app-shell mx-auto flex min-h-screen w-full max-w-5xl flex-col px-6 pb-[calc(env(safe-area-inset-bottom,0px)+96px)] text-[var(--text)] max-[480px]:px-4 max-[480px]:pb-[calc(env(safe-area-inset-bottom,0px)+92px)]">
      <h1 className="text-center text-3xl font-bold leading-tight">{t.title}</h1>

      <div className="mt-4 flex flex-1 flex-col gap-8 max-[480px]:mt-2 max-[480px]:gap-4">
        {activeTab === "settings" && (
          <>
            <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm max-[480px]:p-4">
              <h2 className="text-xl font-semibold">{t.systemSettings}</h2>

              <div className="mt-4 grid items-start gap-x-6 gap-y-6 md:grid-cols-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--muted)]">{t.language}</h3>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setLanguage("en")}
                      className={`rounded-md border px-3 py-2 text-sm font-medium ${
                        language === "en"
                          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                          : "border-[var(--border)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                      }`}
                    >
                      EN
                    </button>
                    <button
                      type="button"
                      onClick={() => setLanguage("ja")}
                      className={`rounded-md border px-3 py-2 text-sm font-medium ${
                        language === "ja"
                          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                          : "border-[var(--border)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                      }`}
                    >
                      JA
                    </button>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-[var(--muted)]">{t.soundEffects}</h3>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSfxEnabled(true)}
                      className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                        sfxEnabled
                          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                          : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                      }`}
                    >
                      {t.on}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSfxEnabled(false)}
                      className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                        !sfxEnabled
                          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                          : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                      }`}
                    >
                      {t.off}
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm max-[480px]:p-4">
              <h2 className="text-xl font-semibold">{t.plan}</h2>
              <div className="mt-3 flex items-center gap-2 text-sm">
                <span className="text-[var(--muted)]">{t.currentPlan}:</span>
                <span className="font-semibold">{isPro ? t.proPlan : t.freePlan}</span>
                {isPro && (
                  <span className="rounded-full border border-[var(--correct-border)] bg-[var(--correct-bg)] px-2 py-0.5 text-xs font-medium text-[var(--correct-text)]">
                    {t.proActive}
                  </span>
                )}
              </div>
              {!isPro ? (
                <button
                  type="button"
                  onClick={openUpsellIfNeeded}
                  className="mt-4 rounded-md border border-[var(--accent)] bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--bg)]"
                >
                  {t.upgradeToPro}
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="mt-4 rounded-md border border-[var(--border)] px-4 py-2 text-sm font-medium text-[var(--muted)] disabled:cursor-not-allowed"
                >
                  {t.proActive}
                </button>
              )}
            </section>

            <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm max-[480px]:p-4">
        <h2 className="text-xl font-semibold">{t.practiceSettings}</h2>

        <div className="mt-4 grid items-start gap-x-6 gap-y-6 md:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--muted)]">{t.noteLength}</h3>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setNoteLength("short")}
                className={`rounded-md border px-3 py-2 text-sm font-medium ${
                  noteLength === "short"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                }`}
              >
                {t.short}
              </button>
              <button
                type="button"
                onClick={() => setNoteLength("medium")}
                className={`rounded-md border px-3 py-2 text-sm font-medium ${
                  noteLength === "medium"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                }`}
              >
                {t.medium}
              </button>
              <button
                type="button"
                onClick={() => setNoteLength("long")}
                className={`rounded-md border px-3 py-2 text-sm font-medium ${
                  noteLength === "long"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                }`}
              >
                {t.long}
              </button>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[var(--muted)]">{t.instrument}</h3>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setInstrument("synth")}
                className={`rounded-md border px-3 py-2 text-sm font-medium ${
                  instrument === "synth"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                }`}
              >
                {t.synth}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isPro) {
                    openUpsellIfNeeded();
                    return;
                  }
                  setInstrument("piano");
                }}
                className={`rounded-md border px-3 py-2 text-sm font-medium ${
                  instrument === "piano"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                } ${!isPro ? "opacity-75" : ""}`}
              >
                {t.piano}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isPro) {
                    openUpsellIfNeeded();
                    return;
                  }
                  setInstrument("guitar");
                }}
                className={`rounded-md border px-3 py-2 text-sm font-medium ${
                  instrument === "guitar"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                } ${!isPro ? "opacity-75" : ""}`}
              >
                {t.guitar}
              </button>
            </div>
            {!isPro && (
              <div className="mt-2 rounded-md border border-[var(--border)] bg-[color-mix(in_oklab,var(--text)_4%,transparent)] p-3">
                <p className="text-xs text-[var(--muted)]">{t.proOnlyInstruments}</p>
                <button
                  type="button"
                  onClick={openUpsellIfNeeded}
                  className="mt-2 rounded-md border border-[var(--accent)] bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--bg)]"
                >
                  {t.upgradeToPro}
                </button>
              </div>
            )}
            {(instrument === "piano" || instrument === "guitar") && (
              <p className="mt-2 text-xs text-[var(--muted)]">
                {sampleStatus[instrument] === "downloading" && t.downloading}
                {sampleStatus[instrument] === "ready" && t.sampleReady}
              </p>
            )}
            {instrumentFallbackMessage && (
              <p className="mt-2 text-xs text-[var(--muted)]">{instrumentFallbackMessage}</p>
            )}
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[var(--muted)]">{t.maxRange}</h3>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => updateRange(12)}
                className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  maxRange === 12
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                }`}
              >
                {t.oneOctave}
              </button>
              <button
                type="button"
                onClick={() => updateRange(24)}
                className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  maxRange === 24
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                }`}
              >
                {t.twoOctaves}
              </button>
            </div>
            <p className="mt-2 text-xs text-[var(--muted)]">{t.rangeHelp}</p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[var(--muted)]">{t.rootMode}</h3>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setRootMode("random")}
                className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  rootMode === "random"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                }`}
              >
                {t.random}
              </button>
              <button
                type="button"
                onClick={() => setRootMode("fixedC")}
                className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  rootMode === "fixedC"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                }`}
              >
                {t.fixedC}
              </button>
            </div>
            <p className="mt-2 text-xs text-[var(--muted)]">{t.rootModeHelp}</p>
          </div>

          <div className="md:col-span-2">
            <h3 className="text-sm font-semibold text-[var(--muted)]">{t.mode}</h3>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setMode("melodic")}
                className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  mode === "melodic"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                }`}
              >
                {t.melodic}
              </button>
              <button
                type="button"
                onClick={() => setMode("harmony")}
                className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  mode === "harmony"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                }`}
              >
                {t.harmony}
              </button>
            </div>
            <p className="mt-2 whitespace-pre-line text-xs text-[var(--muted)]">{t.modeHelp}</p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[var(--muted)]">{t.direction}</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setDirectionSetting("ascending")}
                disabled={mode === "harmony"}
                className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  directionSetting === "ascending"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                {t.ascending}
              </button>
              <button
                type="button"
                onClick={() => setDirectionSetting("descending")}
                disabled={mode === "harmony"}
                className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  directionSetting === "descending"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                {t.descending}
              </button>
              <button
                type="button"
                onClick={() => setDirectionSetting("random")}
                disabled={mode === "harmony"}
                className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                  directionSetting === "random"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                {t.random}
              </button>
            </div>
            <p className="mt-2 text-xs text-[var(--muted)]">{t.directionHelp}</p>
          </div>
        </div>

        <div className="mt-6">
          <h3 className="text-sm font-semibold text-[var(--muted)]">{t.presets}</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => applyPreset("beginner")}
              className={presetButtonClass("beginner")}
            >
              {t.beginner}
            </button>
            <button
              type="button"
              onClick={() => applyPreset("basic")}
              className={presetButtonClass("basic")}
            >
              {t.basic}
            </button>
            <button
              type="button"
              onClick={() => applyPreset("jazzIntro")}
              className={presetButtonClass("jazzIntro")}
            >
              {t.jazzIntro}
            </button>
          </div>
        </div>

        <div className="mt-6">
          <h3 className="text-sm font-semibold text-[var(--muted)]">{t.intervalPool}</h3>
          {isPro ? (
            <div className={`mt-2 grid ${answerGridColumnsClass} gap-2`}>
              {INTERVALS.map((interval) => {
                const isSelected = selectedIntervalIds.includes(interval.id);

                return (
                  <button
                    key={interval.id}
                    type="button"
                    onClick={() => toggleInterval(interval.id)}
                    aria-pressed={isSelected}
                    className={`rounded-md border px-3 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--card)] ${
                      isSelected
                        ? "border-[var(--ref-border)] bg-[var(--ref-bg)] text-[var(--ref-text)]"
                        : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                    }`}
                  >
                    {intervalDisplayLabel(interval.id, language)}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="mt-2 rounded-md border border-[var(--border)] bg-[color-mix(in_oklab,var(--text)_4%,transparent)] p-3">
              <p className="text-sm text-[var(--muted)]">{t.intervalPoolLockedDescription}</p>
              <button
                type="button"
                onClick={openUpsellIfNeeded}
                className="mt-2 rounded-md border border-[var(--accent)] bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--bg)]"
              >
                {t.upgradeToPro}
              </button>
              <div className={`mt-3 grid ${answerGridColumnsClass} gap-2`}>
                {INTERVALS.map((interval) => {
                  const isSelected = selectedIntervalIds.includes(interval.id);

                  return (
                    <button
                      key={`locked-${interval.id}`}
                      type="button"
                      disabled
                      className={`rounded-md border px-3 py-2 text-sm font-medium opacity-80 ${
                        isSelected
                          ? "border-[var(--ref-border)] bg-[var(--ref-bg)] text-[var(--ref-text)]"
                          : "border-[var(--border)] bg-[var(--card)] text-[var(--muted)]"
                      }`}
                    >
                      {intervalDisplayLabel(interval.id, language)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {intervalPoolAlert && isPro && (
            <p className="mt-2 rounded-md border border-[var(--incorrect-border)] bg-[color-mix(in_oklab,var(--incorrect)_30%,transparent)] p-2 text-sm text-[var(--text)]">
              {t.minOneIntervalAlert}
            </p>
          )}
        </div>

        <div className="mt-6">
          <h3 className="text-sm font-semibold text-[var(--muted)]">{t.buttonSize}</h3>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setButtonSize("large");
              }}
              className={`rounded-md border px-3 py-2 text-sm font-medium ${
                buttonSize === "large"
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                  : "border-[var(--border)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
              }`}
            >
              {t.large}
            </button>
            <button
              type="button"
              onClick={() => {
                setButtonSize("medium");
              }}
              className={`rounded-md border px-3 py-2 text-sm font-medium ${
                buttonSize === "medium"
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                  : "border-[var(--border)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
              }`}
            >
              {t.medium}
            </button>
            <button
              type="button"
              onClick={() => {
                setButtonSize("small");
              }}
              className={`rounded-md border px-3 py-2 text-sm font-medium ${
                buttonSize === "small"
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                  : "border-[var(--border)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
              }`}
            >
              {t.small}
            </button>
          </div>
        </div>
            </section>

            {SHOW_DEV_TOOLS && (
              <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm max-[480px]:p-4">
                <h2 className="text-xl font-semibold">{t.devTools}</h2>
                <div className="mt-4 grid items-start gap-x-6 gap-y-6 md:grid-cols-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--muted)]">{t.forceProDev}</h3>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => void toggleProDev(true)}
                        className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                          isPro
                            ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                            : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                        }`}
                      >
                        {t.on}
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleProDev(false)}
                        className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                          !isPro
                            ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                            : "border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                        }`}
                      >
                        {t.off}
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-2">
                    <h3 className="text-sm font-semibold text-[var(--muted)]">{t.virtualToday}</h3>
                    <div className="mt-2 rounded-md border border-[var(--border)] bg-[color-mix(in_oklab,var(--text)_4%,transparent)] p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleVirtualToday(true)}
                          className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
                            virtualTodayEnabled
                              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                              : "border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                          }`}
                        >
                          {t.on}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleVirtualToday(false)}
                          className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
                            !virtualTodayEnabled
                              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                              : "border-[var(--border)] bg-[var(--card)] text-[var(--text)]"
                          }`}
                        >
                          {t.off}
                        </button>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <label className="text-sm text-[var(--muted)]" htmlFor="virtual-today-input">
                          {t.virtualDate}
                        </label>
                        <input
                          id="virtual-today-input"
                          value={virtualDateInput}
                          onChange={(event) => {
                            setVirtualDateInput(event.target.value);
                            setVirtualDateError("");
                          }}
                          placeholder="YYYY-MM-DD"
                          className="min-w-[160px] rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => applyVirtualDate(virtualDateInput)}
                          className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm font-medium hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                        >
                          {t.apply}
                        </button>
                        <button
                          type="button"
                          onClick={() => shiftVirtualDate(-1)}
                          className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm font-medium hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                        >
                          {t.minusOneDay}
                        </button>
                        <button
                          type="button"
                          onClick={() => shiftVirtualDate(1)}
                          className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm font-medium hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                        >
                          {t.plusOneDay}
                        </button>
                      </div>
                      {virtualDateError && <p className="mt-2 text-xs text-[#dc2626]">{virtualDateError}</p>}
                    </div>
                  </div>
                </div>
              </section>
            )}

            <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm max-[480px]:p-4">
              <h2 className="text-xl font-semibold">{t.data}</h2>
              <div className="mt-3">
                <h3 className="text-sm font-semibold text-[var(--muted)]">{t.resetStatsInSettings}</h3>
                <button
                  type="button"
                  onClick={handleResetStats}
                  className="mt-2 rounded-md border border-[var(--border)] px-3 py-2 text-sm font-medium hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                >
                  {t.resetStats}
                </button>
              </div>
            </section>

          </>
        )}

        {activeTab === "practice" && (
          <>
            <section className={`rounded-xl border border-[var(--border)] bg-[var(--card)] px-5 pb-5 ${primaryCardTopPaddingClass} shadow-sm max-[480px]:px-3 max-[480px]:pb-3`}>
        <div className={primaryCardHeaderClass}>
          <h2 className={primaryCardTitleClass}>{t.practice}</h2>
          <p className={primaryCardHelpClass}>{t.practiceHelp}</p>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          <button
            type="button"
            onClick={playInterval}
            disabled={questionPool.length === 0}
            className={`${practiceControlButtonBase} bg-[var(--accent)] text-[var(--bg)] hover:opacity-90`}
          >
            {t.play}
          </button>
          {answered && (
            <button
              type="button"
              onClick={nextRound}
              className={`${practiceControlButtonBase} border border-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--bg)]`}
            >
              {t.nextInterval}
            </button>
          )}
        </div>

        {resultStatus !== "idle" && (
          <div className="mt-1">
            {resultStatus === "correct" && (
              <p className="text-xl font-semibold text-[var(--correct-text)]">✓ {t.correctFeedback}</p>
            )}
            {resultStatus === "incorrect" && (
              <div className="space-y-0.5">
                <p className="text-[1.1rem] font-semibold text-[#dc2626]">✗ {t.incorrectFeedback}</p>
                <p className="text-sm font-medium">
                  <span className="text-[var(--muted)]">{t.correctAnswer}: </span>
                  <span className="font-semibold text-[var(--correct-text)]">{resultAnswerLabel}</span>
                </p>
              </div>
            )}
          </div>
        )}

        {questionPool.length === 0 ? (
          <p className="mt-3 rounded-md bg-[color-mix(in_oklab,var(--text)_6%,transparent)] p-3 text-sm">{t.selectOne}</p>
        ) : (
          <div className={`${resultStatus !== "idle" ? "mt-1" : "mt-3"} grid ${answerGridColumnsClass} gap-3`}>
            {questionPool.map((interval) => (
              <button
                key={interval.id}
                type="button"
                disabled={answered}
                onClick={() => checkAnswer(interval)}
                className={buttonClass(interval.id)}
              >
                {intervalDisplayLabel(interval.id, language)}
              </button>
            ))}
          </div>
        )}

        {answered && currentRound && !keyboardVisible && (
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-2">
            <button
              type="button"
              onClick={() => setKeyboardVisible(true)}
              className="rounded-md border border-[var(--accent)] px-4 py-2 text-sm font-semibold transition hover:bg-[var(--accent)] hover:text-[var(--bg)]"
            >
              {t.showKeyboard}
            </button>
          </div>
        )}
            </section>

        {answered && currentRound && keyboardVisible && (
          <section className={`relative left-1/2 mt-1 w-[calc(100vw-16px)] max-w-[calc(100vw-16px)] -translate-x-1/2 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] px-2 pb-3 ${primaryCardTopPaddingClass} shadow-sm max-[480px]:mt-0.5 max-[480px]:pb-2.5 sm:left-0 sm:w-auto sm:max-w-none sm:translate-x-0 sm:px-3 sm:pb-3`}>
            <div className="flex items-start justify-between gap-3">
              <div className={primaryCardHeaderClass}>
            <h2 className={primaryCardTitleClass}>{t.keyboard}</h2>
            <p className={primaryCardHelpClass}>{t.keyboardHelp}</p>
              </div>
              <button
                type="button"
                onClick={() => setKeyboardVisible(false)}
                className="rounded-md border border-[var(--border)] px-2 py-1 text-lg leading-none text-[var(--muted)] transition hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                aria-label={t.closeKeyboard}
              >
                ×
              </button>
            </div>

            <div ref={keyboardScrollRef} className="mt-3 w-full overflow-x-auto">
                <div
                  className="relative h-[220px] overflow-hidden rounded-md bg-[color-mix(in_oklab,var(--text)_3%,transparent)]"
                  style={{
                    width: `${keyboardWidth}px`,
                    minWidth: `${keyboardWidth}px`,
                    border: "1px solid var(--keyboard-border)",
                  }}
                >
                <div className="absolute inset-0 flex">
                  {keyboardWhiteKeys.map((midi, index) => {
                    const isNote1 = midi === currentRound.note1Midi;
                    const isNote2 = midi === currentRound.note2Midi;
                    const keyStateClass = isNote1
                      ? "bg-[var(--ref-bg)]"
                      : isNote2
                        ? "bg-[var(--correct-bg)]"
                        : "bg-white";
                    const degreeLabel = degreeLabelFromRoot(currentRound.note1Midi, midi);
                    const labelClass = isNote1
                      ? "text-[var(--ref-text)]"
                      : isNote2
                        ? "text-[var(--correct-text)]"
                        : "text-zinc-800";

                    return (
                      <button
                        key={midi}
                        type="button"
                        onClick={() => void playSingleNote(midi)}
                        className={`relative h-full flex-1 ${keyStateClass}`}
                        style={{
                          width: `${WHITE_KEY_WIDTH}px`,
                          minWidth: `${WHITE_KEY_WIDTH}px`,
                          boxShadow:
                            index < keyboardWhiteKeys.length - 1
                              ? "inset -1px 0 0 var(--keyboard-border)"
                              : "none",
                        }}
                        aria-label={`key-${midi}`}
                      >
                        <span
                          className={`pointer-events-none absolute left-1/2 top-[75%] -translate-x-1/2 -translate-y-1/2 text-[16px] font-medium leading-none ${labelClass}`}
                        >
                          {degreeLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {keyboardBlackKeys.map((key) => {
                  const isNote1 = key.midi === currentRound.note1Midi;
                  const isNote2 = key.midi === currentRound.note2Midi;
                  const keyStateClass = isNote1
                    ? "bg-[var(--ref-bg)]"
                    : isNote2
                      ? "bg-[var(--correct-bg)]"
                      : "bg-black";
                  const degreeLabel = degreeLabelFromRoot(currentRound.note1Midi, key.midi);
                  const labelClass = isNote1
                    ? "text-[var(--ref-text)]"
                    : isNote2
                      ? "text-[var(--correct-text)]"
                      : "text-white";

                  return (
                    <button
                      key={key.midi}
                      type="button"
                      onClick={() => void playSingleNote(key.midi)}
                      className={`absolute top-0 z-10 h-[58%] -translate-x-1/2 rounded-b ${keyStateClass}`}
                      style={{
                        left: `${key.whiteCountBefore * WHITE_KEY_WIDTH}px`,
                        width: `${BLACK_KEY_WIDTH}px`,
                        boxShadow:
                          "0 0 0 1px var(--keyboard-border), inset 0 -1px 0 rgba(0, 0, 0, 0.15)",
                      }}
                      aria-label={`key-${key.midi}`}
                    >
                      <span
                        className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-[16px] font-medium leading-none ${labelClass}`}
                      >
                        {degreeLabel}
                      </span>
                    </button>
                  );
                })}

                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 z-10 h-[58%] -translate-x-1/2 rounded-b bg-black"
                  style={{
                    left: `${keyboardWidth}px`,
                    width: `${BLACK_KEY_WIDTH}px`,
                    boxShadow:
                      "0 0 0 1px var(--keyboard-border), inset 0 -1px 0 rgba(0, 0, 0, 0.15)",
                  }}
                />
                </div>
            </div>
          </section>
        )}
          </>
        )}

        {activeTab === "stats" && (
          <div className="space-y-4">
            <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm max-[480px]:p-4">
              <h2 className="text-xl font-semibold">{t.allTime}</h2>
              <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                <div className="rounded-md bg-[color-mix(in_oklab,var(--text)_6%,transparent)] p-3">
                  <div className="text-xs text-[var(--muted)]">{t.total}</div>
                  <div className="text-2xl font-bold">{total}</div>
                </div>
                <div className="rounded-md bg-[color-mix(in_oklab,var(--text)_6%,transparent)] p-3">
                  <div className="text-xs text-[var(--muted)]">{t.correct}</div>
                  <div className="text-2xl font-bold">{correct}</div>
                </div>
                <div className="rounded-md bg-[color-mix(in_oklab,var(--text)_6%,transparent)] p-3">
                  <div className="text-xs text-[var(--muted)]">{t.accuracy}</div>
                  <div className="text-2xl font-bold">{accuracy}%</div>
                </div>
              </div>

              <h3 className="mt-6 text-base font-semibold">{t.intervalBreakdown}</h3>

              <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                {INTERVALS.map((interval) => {
                  const stat = allTimeIntervalStats[interval.id] ?? { answered: 0, correct: 0 };
                  const intervalAccuracy = stat.answered > 0 ? (stat.correct / stat.answered) * 100 : 0;
                  const accuracyLabel = stat.answered > 0 ? `${intervalAccuracy.toFixed(1)}%` : "—";

                  return (
                    <div
                      key={interval.id}
                      className={`rounded-md border p-3 ${breakdownCardClass(stat.answered, intervalAccuracy)}`}
                    >
                      <div className="text-sm font-semibold">{intervalDisplayLabel(interval.id, language)}</div>
                      <div className="mt-2 text-xs opacity-80">
                        {t.total}: {stat.answered}
                      </div>
                      <div className="text-xs opacity-80">
                        {t.correct}: {stat.correct}
                      </div>
                      <div className="mt-1 text-sm font-semibold">
                        {t.accuracy}: {accuracyLabel}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 shadow-sm max-[480px]:p-4">
              <h2 className="text-xl font-semibold">{t.history}</h2>
              {!isPro ? (
                <div className="mt-3 rounded-md border border-[var(--border)] bg-[color-mix(in_oklab,var(--text)_4%,transparent)] p-4">
                  <p className="text-sm text-[var(--muted)]">{t.historyLockedDescription}</p>
                  <button
                    type="button"
                    onClick={openUpsellIfNeeded}
                    className="mt-3 rounded-md border border-[var(--accent)] bg-[var(--accent)] px-3 py-2 text-sm font-medium text-[var(--bg)]"
                  >
                    {t.upgradeToPro}
                  </button>
                </div>
              ) : (
                <>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setHistoryRange("day")}
                      className={`rounded-md border px-3 py-2 text-sm font-medium ${
                        historyRange === "day"
                          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                          : "border-[var(--border)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                      }`}
                    >
                      {t.day}
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryRange("week")}
                      className={`rounded-md border px-3 py-2 text-sm font-medium ${
                        historyRange === "week"
                          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                          : "border-[var(--border)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                      }`}
                    >
                      {t.week}
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryRange("month")}
                      className={`rounded-md border px-3 py-2 text-sm font-medium ${
                        historyRange === "month"
                          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--bg)]"
                          : "border-[var(--border)] hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                      }`}
                    >
                      {t.month}
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => moveHistory(-1)}
                      className="rounded-md border border-[var(--border)] px-3 py-2 text-sm font-medium hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                      aria-label="Previous range"
                    >
                      {"<"}
                    </button>
                    <p className="min-w-0 flex-1 text-sm font-medium">{historyBounds.label}</p>
                    <button
                      type="button"
                      onClick={() => moveHistory(1)}
                      className="rounded-md border border-[var(--border)] px-3 py-2 text-sm font-medium hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)]"
                      aria-label="Next range"
                    >
                      {">"}
                    </button>
                    {historyRange === "day" && (
                      <button
                        type="button"
                        onClick={jumpHistoryToday}
                        disabled={isHistoryToday}
                        className="rounded-md border border-[var(--border)] px-3 py-2 text-sm font-medium hover:bg-[color-mix(in_oklab,var(--text)_6%,transparent)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {t.today}
                      </button>
                    )}
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-md bg-[color-mix(in_oklab,var(--text)_6%,transparent)] p-3">
                      <div className="text-xs text-[var(--muted)]">{t.total}</div>
                      <div className="text-2xl font-bold">{historyStats.total}</div>
                    </div>
                    <div className="rounded-md bg-[color-mix(in_oklab,var(--text)_6%,transparent)] p-3">
                      <div className="text-xs text-[var(--muted)]">{t.correct}</div>
                      <div className="text-2xl font-bold">{historyStats.correct}</div>
                    </div>
                    <div className="rounded-md bg-[color-mix(in_oklab,var(--text)_6%,transparent)] p-3">
                      <div className="text-xs text-[var(--muted)]">{t.accuracy}</div>
                      <div className="text-2xl font-bold">{historyStats.accuracy}%</div>
                    </div>
                  </div>

                  <div className="mt-6">
                    <h3 className="text-base font-semibold">{t.intervalBreakdown}</h3>
                    <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
                      {INTERVALS.map((interval) => {
                        const stat = historyStats.intervalBreakdown[interval.id] ?? { answered: 0, correct: 0 };
                        const intervalAccuracy = stat.answered > 0 ? (stat.correct / stat.answered) * 100 : 0;
                        const accuracyLabel = stat.answered > 0 ? `${intervalAccuracy.toFixed(1)}%` : "—";

                        return (
                          <div
                            key={`history-${interval.id}`}
                            className={`rounded-md border p-3 ${breakdownCardClass(stat.answered, intervalAccuracy)}`}
                          >
                            <div className="text-sm font-semibold">{intervalDisplayLabel(interval.id, language)}</div>
                            <div className="mt-2 text-xs opacity-80">
                              {t.total}: {stat.answered}
                            </div>
                            <div className="text-xs opacity-80">
                              {t.correct}: {stat.correct}
                            </div>
                            <div className="mt-1 text-sm font-semibold">
                              {t.accuracy}: {accuracyLabel}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </section>
          </div>
        )}

        <nav className={bottomNavShellClass}>
          <div className={bottomNavCardClass}>
            <button type="button" className={tabButtonClass("practice")} onClick={() => setActiveTab("practice")}>
              {t.practice}
            </button>
            <button type="button" className={tabButtonClass("stats")} onClick={() => setActiveTab("stats")}>
              {t.stats}
            </button>
            <button type="button" className={tabButtonClass("settings")} onClick={() => setActiveTab("settings")}>
              {t.settings}
            </button>
          </div>
        </nav>
      </div>
      {ProUpsellModalNode}
    </main>
  );
}
