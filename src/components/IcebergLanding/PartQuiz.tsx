import { lazy, Suspense, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { LeoPart1 } from '../Landing/leoPart1';
import QuizPenguin from '../Quiz/QuizPenguin';
import { TRY_IT_PATH, TRY_IT_STATE } from './tryIt';

const Quiz = lazy(() => import('../Quiz/Quiz'));

/** «Where does Leo work?», the part's third question. The landing grades it itself: a visitor has no progress to save. */
export const QUESTION = 2;
const RIGHT = 3;
const checkAnswer = async (_question: number, picked: number) => ({ correct: picked === RIGHT, correctOption: RIGHT });

/**
 * The app's own quiz with one question of the part, about the two sentences the
 * landing's player plays, then a word on how it went. It opens inside the player
 * (TryPlayer) and stands in a block of its own (QuizShow), where `autoPlay` is off.
 */
export default function PartQuiz({ leo, autoPlay = true, onBack }: { leo: LeoPart1 | null; autoPlay?: boolean; onBack: () => void }) {
  const { t } = useTranslation();
  const [won, setWon] = useState<boolean | null>(null);
  const question = useMemo(() => leo?.quiz.slice(QUESTION, QUESTION + 1) ?? [], [leo]);
  const story = useMemo(() => (leo ? { src: leo.audioUrl, markers: leo.allMarkers ?? leo.markers } : null), [leo]);
  const blank = <div className="flex-1 rounded-card bg-ink" />;

  if (won === null) {
    if (!question.length) return blank;
    return (
      <Suspense fallback={blank}>
        <Quiz
          questions={question}
          difficulty="easy"
          storyId="leo"
          partNumber={1}
          rewardAvailable={false}
          autoPlay={autoPlay}
          checkAnswer={checkAnswer}
          storyAudio={story}
          onClose={onBack}
          onQuizComplete={(r) => setWon(r.correctAnswers > 0)}
        />
      </Suspense>
    );
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-card bg-ink px-5 py-8 text-center text-panel-text shadow-xl dialog-panel-in" role="status">
      <QuizPenguin mood={won ? 'passed' : 'failed'} className="w-[120px]" />
      <p className="mb-3 max-w-[18em] text-balance text-[21px] font-extrabold leading-tight tracking-[-0.02em]">{t(won ? 'iceberg.two.quiz.right' : 'iceberg.two.quiz.wrong')}</p>
      {won && (
        <Link to={TRY_IT_PATH} state={TRY_IT_STATE} className="flex min-h-12 w-full max-w-[320px] items-center justify-center rounded-[3px] bg-white px-5 text-[15px] font-semibold text-ink transition-opacity hover:opacity-90">
          {t('iceberg.cast.cta')}
        </Link>
      )}
      <button type="button" onClick={() => { setWon(null); onBack(); }} className={`min-h-12 w-full max-w-[320px] cursor-pointer rounded-[3px] px-5 text-[15px] font-semibold transition ${won ? 'border border-panel-line text-panel-text hover:border-panel-dim' : 'bg-white text-ink hover:opacity-90'}`}>
        {t('quiz.end.backToPart')}
      </button>
    </div>
  );
}
