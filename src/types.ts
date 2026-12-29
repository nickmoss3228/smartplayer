import type { SentenceProgress } from "./components/Player/WaveformDisplay";
import WaveSurfer from "wavesurfer.js";
import type { PanelQuiz, TextShape } from "./services/storyServices";
import type { PracticeKind } from "./components/Player/Practice/PracticeModal";

export interface Subtitle {
  startTime: number;
  endTime: number;
  text: string;
}

export interface AudioTrack {
  id: string;
  title: string;
  audio: string;
  subtitles: Subtitle[];
  timeMarkers: TimeMarker[];
  helpAudio?: string[];
  /**
   * Comic page for this track. Only DB-backed stories set it — static stories
   * resolve theirs from the comicManifest by difficulty, which cannot name a
   * second story on the same level.
   */
  comicUrl?: string | null;
  /** The comic-page game ("where did it happen?"); null when the part has none. */
  panelQuiz?: PanelQuiz | null;
  /** Pre-made slowed copies of `audio`, by speed ("0.65", "0.8"); empty when there are none. */
  slowCopies?: Record<string, string>;
  /** The word window's page of dots; null when the part has no transcript. */
  textShape?: TextShape | null;
}
export interface TimeMarker {
  time: number;
  label: string;
  color: string;
}

export interface PlayerXp {
  sentences: SentenceProgress;
  onSentence: (s: { index: number; repeats: number; duration: number }) => void;
  /** Hearing this sentence makes the listen complete, so playback stops after it. */
  endsListen: (index: number) => boolean;
  /** An order from a window over the player; a new `id` is a new order. */
  order: { id: number; kind: "restart" } | { id: number; kind: "only"; sentences: number[] } | null;
  sos: PlayerSos;
}

/** The rewards of the SOS window (HelpModal/SosProgress.tsx). */
export interface PlayerSos {
  /** Sentences whose SOS clip was heard to its end. */
  heard: readonly number[];
  /** The milk for hearing them all has been paid. */
  paid: boolean;
  /** What that milk is worth in this part. */
  milk: number;
  /** What the last clip paid; a new `id` is a new one. */
  last: { id: number; index: number; xp: number; milk: number } | null;
  onHeard: (index: number) => void;
}

export interface WaveformPlayerProps {
  audioUrl: string;
  /** Pre-made slowed copies of `audioUrl`, by speed; played instead of stretching (useSlowCopies). */
  slowCopies?: Record<string, string>;
  trackId: string;
  difficulty: string;
  storySlug: string;
  /** The story id the progress endpoints use (can differ from `storySlug`). */
  storyId?: string;
  /** Comic page for this track, resolved by modules/story/resolveStory.ts. */
  comicUrl?: string | null;
  /** The part's name, used as the comic page's title. */
  trackTitle?: string;
  /**
   * The track’s words, already resolved to a single source with their clip
   * URLs filled in. Passed down rather than looked up here, so the chips
   * cannot disagree with the Vocab Quiz about what this track contains.
   */
  vocabulary: { word: string; definition: string; audioKey: string; audioUrl: string }[];
  phrasalVerbs: { word: string; definition: string; audioKey: string; audioUrl: string }[];
  /** The part's transcript shape for the word window; null draws an invented page. */
  textShape?: TextShape | null;
  level: string; // "easy" | "medium" | "hard"
  onAudioComplete?: () => void;
  subtitles: {
    startTime: number;
    endTime: number;
    text: string;
  }[];
  timeMarkers: {
    time: number;
    label: string;
    color: string;
  }[];
  onWavesurferMount: (wavesurfer: WaveSurfer) => void;
  helpAudioUrls?: string[];
  hasListenedFully?: boolean;
  /** What this part offers once heard, quiz first — the icons on «Практика». */
  practices?: PracticeKind[];
  /** Opens the practice window. */
  onOpenPractice?: () => void;
  /** How many of `practices` are finished — shown as "2/3" on the button. */
  practicesDone?: number;
  /** Vocab word keys (lowercased audioKey ?? word) already answered correctly */
  learnedWords?: Set<string>;
  /** «Повтори за мной» is on: wait after each sentence until this resolves (useRepeatMode). */
  repeatGate?:
    | ((segmentSeconds: number, sentence: { index: number; start: number; end: number; repeats: number }) => Promise<boolean>)
    | null;
  /**
   * Counts what is heard, for XP (usePartListening). The waveform reports each
   * finished sentence and shows how well they have been listened to. Absent in
   * a preview, where nothing is counted.
   */
  xp?: PlayerXp;
  /** The student picked «Подряд» while «Повтори за мной» was on: turn it off. */
  onRepeatModeExit?: () => void;
}

export interface Meaning {
  meaning: string;
  example: string;
  translation: string;
}

export interface VerbData {
  verb: string;
  meanings: Meaning[];
}

export interface PhrasalData {
  mainMeaning?: string;
  verbs: VerbData[];
}

export type PhrasalVerbData = PhrasalData[];

export interface PhrasalsModelProps {
  isOpen: boolean;
  onClose: () => void;
  preposition: string;
  data: PhrasalVerbData | null;
}

export interface PhrasalVerbsType {
  [key: string]: PhrasalVerbData[];
}

export interface SelectedExamples {
  meanings: string[];
  examples: string[];
  translations: string[];
}

export type PlayerProps = Record<string, never>;

export type AudioRef = React.RefObject<HTMLAudioElement>;

export type AudioData = {
  url: string;
  title: string;
};

export type UnitData = {
  [key: string]: AudioData[];
};

export type AspectData = {
  [key: string]: UnitData;
};

export type LevelData = {
  [key: string]: Array<{ [key: string]: UnitData }>;
};

// Props interfaces
export interface LevelSelectorProps {
  onChange: (level: string) => void;
}

export interface AspectSelectorProps {
  onChange: (aspect: string) => void;
  level: string;
}

export interface UnitSelectorProps {
  onChange: (unit: string) => void;
  aspect: string;
  data: UnitData;
  level: string;
}

export interface AudioListProps {
  aspect: string;
  unit: string;
  level: string;
  data: UnitData;
}
