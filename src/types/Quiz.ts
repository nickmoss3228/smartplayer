// No `correctAnswer` field — the client never holds the answer key. Grading
// happens on the backend (see services/quizServices.ts): per-question via
// checkQuizAnswer for immediate feedback, and authoritatively via
// /api/progress/complete when the quiz is submitted.
// Not the contract's QuizQuestion (backend/src/api/progress.ts): a story built in
// the DB can send a null referenceTime and null clips, which Quiz.tsx does not
// handle yet. Narrower than what the server sends; see the contract.
export interface QuizQuestion {
  question: string;
  options: string[];
  referenceTime: number;
  audio?: {
    fast: string;
    slow: string;
  };
}

export interface QuizProps {
  onTimeJump?: (time: number) => void;
  questions: QuizQuestion[];
  difficulty: string;
  storyId: string;
  partNumber: number;
  /** The part a pass opens; null on the story's last part. */
  nextPart?: number | null;
  /** Back to the part the quiz is about. */
  onClose: () => void;
  /** Go to the part a pass opened. */
  onNextPart?: () => void;
  onQuizComplete?: (results: { correctAnswers: number; totalQuestions: number; answers: number[] }) => void;
  /** Fired once per answered question, ahead of the aggregate onQuizComplete result. */
  onAnswerResult?: (isCorrect: boolean, questionIndex: number) => void;
  isSubmitting?: boolean;
  /**
   * Whether passing would pay the BitAward. The server pays only a part's first
   * pass, so the end screen shows the reward chip only when this is true.
   * Defaults to true (a caller that does not know shows it, as before).
   */
  rewardAvailable?: boolean;
  /**
   * Play each question by itself as it appears (the default: the quiz is opened
   * by a tap). Off where the quiz just sits on a page, so the first question
   * waits for its button instead of starting while someone scrolls past.
   */
  autoPlay?: boolean;
  /** Private admin draft preview; regular student quizzes are checked by the server. */
  checkAnswer?: (questionIndex: number, selectedOption: number) => Promise<{ correct: boolean; correctOption?: number }>;
  /**
   * The part's own audio and phrase markers. After a miss, the phrase where
   * the answer was said (the question's referenceTime to the next marker)
   * plays once, and can be played again. Without it, or without a
   * referenceTime, the quiz behaves as before.
   */
  storyAudio?: { src: string; markers: number[] } | null;
}
