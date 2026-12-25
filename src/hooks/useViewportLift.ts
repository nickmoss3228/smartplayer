// How far the visible area (visualViewport) ends above the layout viewport that
// `position: fixed` is measured from, as --vv-lift on <html>. 0 where the browser
// keeps them together; on iOS 26 Safari, whose toolbar floats over the page, it is
// what keeps a bar at the bottom in view (TabBar, the penguin's house).
// Returns true while the on-screen keyboard is up.

import { useEffect, useState } from 'react';

// A gap taller than this between the visible area and the layout viewport is
// the on-screen keyboard, not Safari's toolbar: the bar hides instead of riding
// on top of the keyboard.
const KEYBOARD_GAP = 120;

export const useViewportLift = () => {
  const [keyboard, setKeyboard] = useState(false);

  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    if (!vv) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Pinch zoom moves the visual viewport on purpose; leave the bar be.
        if (Math.abs(vv.scale - 1) > 0.01) return;
        const gap = Math.round(window.innerHeight - vv.height - vv.offsetTop);
        const isKeyboard = gap > KEYBOARD_GAP;
        root.style.setProperty('--vv-lift', `${isKeyboard || gap < 0 ? 0 : gap}px`);
        setKeyboard(isKeyboard);
      });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('orientationchange', update);
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('orientationchange', update);
      root.style.removeProperty('--vv-lift');
    };
  }, []);

  return keyboard;
};
