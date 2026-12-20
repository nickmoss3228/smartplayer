// components/PenguinGuide/useGuide.ts
//
// When a page's penguin guide shows: by itself the first time on this device
// (once the page is ready to be shown round), and again whenever the learner
// asks for it (the penguin button, GuideButton). Once the tour is closed, the
// page's penguin button goes away for good on this device.

import { useCallback, useEffect, useState } from 'react';
import { guideSeen, markGuideSeen } from './guideModel';

export function useGuide(id: string, ready = true) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(() => guideSeen(id));
  useEffect(() => {
    if (ready && !guideSeen(id)) setOpen(true);
  }, [id, ready]);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => {
    markGuideSeen(id);
    setSeen(true);
    setOpen(false);
  }, [id]);
  return { open, show, close, seen };
}
