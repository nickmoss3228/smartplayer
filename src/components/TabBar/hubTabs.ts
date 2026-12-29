// components/TabBar/hubTabs.ts
//
// The places a signed-in student goes. HUB_TABS are the desktop navbar's links
// (Navbar.tsx); PHONE_TABS, the phone's bottom bar (TabBar.tsx), are the same ones
// except the last: with no top bar the profile needs a tab, and the penguin's
// house gives up its own. The house fills the whole screen with no tab bar, so it
// is a place you go into (from its card on Home, or the milk beside the greeting).
//
// Behind HUB_ENABLED (config/features.ts).

import type { ComponentType } from 'react';
import { IoHeadsetOutline, IoHomeOutline, IoPersonOutline, IoRibbonOutline, IoSnowOutline } from 'react-icons/io5';
import { PHONE_TOPBAR } from '../../config/features';
import { JarIcon } from '../../modules/vocab/JarIcon';

type TabIcon = ComponentType<{ size?: number; className?: string }>;

export interface HubTab {
  id: 'home' | 'levels' | 'words' | 'testing' | 'house' | 'profile';
  /** A key under `tabs`. */
  labelKey: string;
  /** Outline in every state (design manifest §7): ink colour and the signal
   *  marker say which tab is current, not a filled icon. */
  icon: TabIcon;
  /** Draw the learner's own penguin in place of the icon. */
  portrait?: boolean;
  /** Where the tab leads. Takes the level the student gave in /welcome,
   *  for a tab that wants it; none does today. */
  to: (englishLevel?: string | null) => string;
  isActive: (pathname: string) => boolean;
}

const startsWith = (pathname: string, ...prefixes: string[]) =>
  prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export const HUB_TABS: HubTab[] = [
  {
    id: 'home',
    labelKey: 'tabs.home',
    icon: IoHomeOutline,
    to: () => '/home',
    isActive: (p) => startsWith(p, '/home'),
  },
  {
    id: 'levels',
    labelKey: 'tabs.levels',
    icon: IoHeadsetOutline,
    // The full-screen level picker. It used to open the shelf of the last
    // level, which made the tab and the hub's levels card two ways into the
    // same shelf and left the picker reachable only through a link on the
    // hub. The picker remembers and lifts the last level itself.
    to: () => '/levels',
    isActive: (p) => startsWith(p, '/levels', '/stories', '/shop', '/library'),
  },
  {
    id: 'words',
    labelKey: 'tabs.words',
    icon: JarIcon,
    to: () => '/kopilka',
    isActive: (p) => startsWith(p, '/kopilka'),
  },
  {
    id: 'testing',
    labelKey: 'tabs.testing',
    icon: IoRibbonOutline,
    to: () => '/testing',
    isActive: (p) => startsWith(p, '/testing'),
  },
  {
    id: 'house',
    labelKey: 'tabs.house',
    icon: IoSnowOutline,
    to: () => '/house',
    isActive: (p) => startsWith(p, '/house'),
  },
];

const PROFILE_TAB: HubTab = {
  id: 'profile',
  labelKey: 'tabs.profile',
  icon: IoPersonOutline,
  portrait: true,
  to: () => '/dashboard',
  isActive: (p) => startsWith(p, '/dashboard', '/settings'),
};

export const PHONE_TABS: HubTab[] = PHONE_TOPBAR
  ? HUB_TABS
  : HUB_TABS.map((tab) => {
      if (tab.id === 'house') return PROFILE_TAB;
      // five even tabs: «Копилка слов» does not fit in a fifth of a small phone
      return tab.id === 'words' ? { ...tab, labelKey: 'tabs.wordsShort' } : tab;
    });
