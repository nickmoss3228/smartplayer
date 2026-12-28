// config/features.ts
//
// Switches for things that are built but deliberately not in front of users
// yet. Nothing here deletes code — each flag exists so a feature can be taken
// off the path and put back without a rewrite.

/**
 * Is the storefront reachable?
 *
 * OFF while the idea is being tested. The shop, the basket, the checkout and
 * the paywall modal are all still built and still work; they are simply not
 * linked from anywhere, and their routes redirect to the level picker.
 *
 * ── This flag does NOT decide access ─────────────────────────────────────────
 *
 * Whether content is locked is the SERVER's answer, `paywallEnabled` on
 * GET /api/catalog (backend: PAYWALL_ENABLED). That distinction matters: a
 * bundle built with SHOP_ENABLED=false talking to a server whose paywall is
 * still on would padlock people out of content with no way to buy it, which is
 * the worst of both. So this flag only hides CHROME — routes, the navbar
 * entry, the basket, the "add a story" tile — where being wrong costs a dead
 * link rather than a lockout.
 *
 * ── Turning the shop back on ─────────────────────────────────────────────────
 *
 *   1. backend/.env:  PAYWALL_ENABLED=true
 *                     PHONE_VERIFICATION_REQUIRED=true   (if SMS is ready)
 *                     PAYMENTS_ENABLED=true
 *   2. set SHOP_ENABLED below to true and rebuild
 *   3. restore the "+" tile and the library filter in pages/List.tsx — they
 *      were removed rather than flagged, since the page reads better without
 *      them and they are two small, well-described blocks in git history
 *   4. re-seed the placeholder stories if you want them back:
 *        node --import tsx src/scripts/seedExtensionPacks.js
 */
export const SHOP_ENABLED = false;

/**
 * The signed-in hub (/home, pages/Home.tsx) and the tab bar under it
 * (components/TabBar): Главная, Уровни, Слова, Школа. ON since 2026-11-19.
 * With it off, /home redirects to the level picker, sign-in lands on /levels
 * and the navbar is the one from before the hub.
 */
export const HUB_ENABLED = true;

/**
 * The old top bar on a signed-in student's phone: the logo, the avatar and the
 * flag with a menu under it. OFF since 2026-12-25: the tab bar does the
 * navigating, the profile is a tab of its own, and what was in the menu lives on
 * Home (the milk) and on the profile page (the guide, feedback, settings).
 *
 * To go back, set it to true: the bar returns, and the last tab is the penguin's
 * house again. Computers and visitors who are not signed in always have the bar.
 * The files as they were: backups/phone-navbar-2026-12-25/.
 */
export const PHONE_TOPBAR: boolean = false;

/**
 * The app's top bar on the landing (/).
 *
 * Off since 2026-12-28: the language and "Sign in" stand in the corners of the first
 * screen (LandingCorners) and scroll away with it, and sign-in and feedback are among
 * the links at the page's end. To go back, set it to true.
 */
export const LANDING_TOPBAR: boolean = false;

/**
 * How the landing (/) is laid out. The blocks, their order and their texts are the same.
 *
 *   'dive'    every block a full-width band of colour (since 2026-12-26)
 *   'classic' the page from before it, blocks in one column on light water
 *
 * To go back, set it to 'classic'. In dev both, and the two layouts that were not
 * picked, open side by side at /?layout=classic, dive, lesson and showcase.
 */
export const LANDING_LAYOUT: 'dive' | 'classic' = 'dive';

/**
 * The vocabulary tiles on the landing.
 *
 *   'english'     the English word breaks up into its waveform (AudioWords)
 *   'translation' the Russian word, then the waveform of the English one, which is
 *                 never spelled (AudioWordsTranslated); made and put away 2026-12-27
 */
export const LANDING_WORDS: 'english' | 'translation' = 'english';
