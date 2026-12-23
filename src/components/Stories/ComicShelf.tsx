import { planShelf, type Slot } from './comicPage';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import type { StoryGroup } from '../../types/storyGroups';

/** Written out whole, because Tailwind only finds class names it can read. */
const SPAN: Record<Slot['span'], string> = {
  2: 'md:col-span-2',
  3: 'md:col-span-3',
  4: 'md:col-span-4',
  6: 'md:col-span-6',
};
const GRID = 'grid grid-cols-1 gap-3 md:grid-cols-6';

interface Props {
  stories: StoryGroup[];
  children: (story: StoryGroup, slot: Slot, index: number) => React.ReactNode;
}

/** Lays story cards out by how long each story is (see planShelf). */
export const ComicShelf = ({ stories, children }: Props) => {
  const wide = useMediaQuery('(min-width: 768px)');
  const slots = planShelf(stories.map((story) => story.totalTracks));
  return (
    <div className={GRID}>
      {stories.map((story, i) => (
        <div key={story.slug} className={`grid min-w-0 ${SPAN[slots[i].span]}`}>
          {children(story, wide ? slots[i] : { form: 'phone', span: 6 }, i)}
        </div>
      ))}
    </div>
  );
};

/** The shelf before the server has said what is on it: a long story and a short one. */
export const ComicShelfSkeleton = () => (
  <div className={`${GRID} animate-pulse`} aria-hidden="true">
    {(['md:col-span-4', 'md:col-span-2'] as const).map((span) => (
      <div key={span} className={`rounded-card border border-line bg-white p-1.5 ${span}`}>
        <div className="h-[420px] rounded-tile bg-gray-200" />
        <div className="px-3 pt-4 pb-3">
          <div className="h-6 w-1/2 rounded-[3px] bg-gray-200" />
          <div className="mt-2 h-3 w-1/3 rounded-[3px] bg-gray-200" />
        </div>
      </div>
    ))}
  </div>
);

export default ComicShelf;
