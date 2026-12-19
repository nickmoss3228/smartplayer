// components/TabBar/TabBar.tsx
//
// The signed-in student's bottom bar on phones and tablets: Главная, Уровни,
// Слова, Тесты, Дом. From lg up the same five sit in the navbar instead (Navbar.tsx),
// so this is lg:hidden.
//
// A floating glass pill, lifted off the bottom edge (`.tabbar-glass` in App.css).
// It used to be a white strip glued to `bottom: 0`, and Safari on iOS 26 broke
// that: its toolbar now floats over the page, and a `bottom: 0` element can end
// up behind it, or drift up off the edge after the keyboard closes. Floating
// above the edge keeps clear of the toolbar, and useViewportLift below moves the
// bar up by however far the visible area ends above the layout viewport.
//
// While it is on screen it puts `has-tabbar` on <html>. App.css turns that into
// --tabbar-h (the space the bar takes, 0 wherever the bar is not drawn) and adds
// a spacer that tall after the page, so ordinary pages scroll clear of the bar;
// fixed screens, like the school, stand on it with `bottom-(--tabbar-h)`.
//
// Behind HUB_ENABLED; Layout decides where it shows.

import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { HUB_TABS } from './hubTabs';

// A gap taller than this between the visible area and the layout viewport is
// the on-screen keyboard, not Safari's toolbar: the bar hides instead of riding
// on top of the keyboard.
const KEYBOARD_GAP = 120;

/**
 * Sets --vv-lift on <html>: how far the visible area (visualViewport) ends
 * above the layout viewport that `position: fixed` is measured from. 0 where
 * the browser keeps them together; on iOS 26 Safari it is what puts the bar
 * back in view. Returns true while the keyboard is up.
 */
const useViewportLift = () => {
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

const TabBar = () => {
  const { pathname } = useLocation();
  const { t } = useTranslation();
  const { user } = useAuth();
  const keyboard = useViewportLift();

  useEffect(() => {
    document.documentElement.classList.add('has-tabbar');
    return () => document.documentElement.classList.remove('has-tabbar');
  }, []);

  return (
    <nav
      aria-label={t('tabs.label')}
      className={`tabbar-float lg:hidden fixed inset-x-0 z-40 px-3 pointer-events-none transition-[opacity,translate] duration-200
        ${keyboard ? 'opacity-0 translate-y-4' : ''}`}
      aria-hidden={keyboard || undefined}
    >
      <ul className="tabbar-glass pointer-events-auto m-0 mx-auto grid h-16 max-w-md list-none grid-cols-5 gap-0.5 rounded-full p-1.5">
        {HUB_TABS.map((tab) => {
          const active = tab.isActive(pathname);
          const Icon = tab.icon;
          return (
            <li key={tab.id} className="h-full min-w-0">
              <Link
                to={tab.to(user?.englishLevel)}
                aria-current={active ? 'page' : undefined}
                tabIndex={keyboard ? -1 : undefined}
                className={`relative flex h-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-full
                  text-[10.5px] font-semibold leading-none no-underline transition-colors
                  focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-signal
                  ${active ? 'tabbar-lens text-ink' : 'text-ink/60 hover:text-ink'}`}
              >
                <Icon size={21} className={active ? 'text-signal' : undefined} />
                <span className="max-w-full truncate px-0.5">{t(tab.labelKey)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

export default TabBar;
