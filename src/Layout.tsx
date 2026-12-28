import { Navigate, useLocation, useNavigationType } from "react-router-dom";
import Navbar from "./components/Navbar/Navbar";
import TabBar from "./components/TabBar/TabBar";
import { HUB_ENABLED, LANDING_TOPBAR, PHONE_TOPBAR } from "./config/features";
import { ReactNode, useEffect, useLayoutEffect } from "react";
import { useAuth } from "./context/AuthContext";
import { useBackNavRoot } from "./hooks/useBackNav";
import { useHeartbeat } from "./hooks/useHeartbeat";
import { readLastLevel } from "./services/lastLevel";
import { pausePreload } from "./services/preload";
import { warmUp } from "./services/warmup";
import { forwardedState } from "./auth/returnTo";
import Celebrations from "./components/Experience/Celebrations";
import RewardToast from "./components/Experience/RewardToast";
import PenguinVisits from "./components/Experience/PenguinVisits";
import { WELCOME_PATH, shouldRedirectToOnboarding } from "./modules/onboarding/gate";

/** Where the penguin may drop by with a kind word: calm pages he does not already stand on. */
const VISIT_PAGES = ["/levels", "/kopilka"];

/** Long enough for the page's own requests to go first. */
const WARM_UP_AFTER_MS = 1200;

// Matches /levels/:difficulty/:storySlug/:trackNumber (Player route)
// and the legacy /player route
const isPlayerPath = (pathname: string) =>
  /^\/levels\/[^/]+\/[^/]+\/[^/]+$/.test(pathname) || pathname === "/player";

export function Layout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const { user, loading: authLoading } = useAuth();
  useHeartbeat(!!user);
  useBackNavRoot();

  // iOS Safari keeps the previous page's scroll offset on a client-side route
  // change, so the new page would open scrolled down. Back/forward (POP) is
  // left alone so the browser can restore where the reader was.
  useEffect(() => {
    if (navigationType === "POP") return;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
  }, [location.pathname, navigationType]);

  // Get the next pages ready once this one has settled (services/warmup.ts):
  // for a student anywhere in the app, for a guest once they look at the levels.
  // Never while the player is open.
  const onPlayer = isPlayerPath(location.pathname);
  const warm = !authLoading && !onPlayer && (!!user || location.pathname.startsWith("/levels"));
  useEffect(() => pausePreload(onPlayer), [onPlayer]);
  useEffect(() => {
    if (!warm) return;
    const timer = window.setTimeout(() => void warmUp(user?.id, readLastLevel()), WARM_UP_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [warm, user?.id]);

  // A student's phone has no top bar: the tab bar is the navigation there. The
  // class takes the bar's height out of every page (App.css, --navbar-h).
  const noPhoneBar = HUB_ENABLED && !!user && !PHONE_TOPBAR;
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("no-topbar", noPhoneBar);
  }, [noPhoneBar]);

  // A new account goes through /welcome before anything else. Decided here,
  // before the navbar renders, so the page it was headed for never flashes.
  // Where it was headed rides along in the same state shape Login and SignUp
  // use (auth/returnTo.ts), so a sign-up that began at a paywall still ends
  // back at that paywall once the flow is done.
  if (shouldRedirectToOnboarding(user, location.pathname)) {
    return (
      <Navigate
        to={WELCOME_PATH}
        replace
        state={{
          ...forwardedState(location.state),
          returnTo: location.pathname + location.search,
        }}
      />
    );
  }

  const isPlayerRoute = onPlayer;

  // The auth screens are a full-bleed split of their own (auth/authKit.tsx);
  // the fixed navbar floated over their dark panel and repeated the brand.
  // /welcome is a flow with one way out, and a navbar would be a second.
  const isAuthRoute = ["/login", "/signup", "/forgot-password", WELCOME_PATH].includes(
    location.pathname,
  );

  // The penguin's house takes the whole screen, like the player: the way out is
  // the arrow in its top left corner (PenguinHouse.tsx).
  const isHouseRoute = location.pathname === "/house";

  // The landing has its own corners in place of the bar (LandingCorners.tsx).
  const isBareLanding = location.pathname === "/" && !LANDING_TOPBAR;

  // The hub's bottom bar: a signed-in student, wherever the navbar is, except
  // the admin panel (its own login, nothing to do with this account).
  const showTabBar =
    HUB_ENABLED && !!user && !isPlayerRoute && !isAuthRoute && !isHouseRoute && !location.pathname.startsWith("/admin");

  // XP windows belong to someone learning: not the landing, the sign-in screens
  // or the admin panel.
  const showExperience = !isAuthRoute && location.pathname !== "/" && !location.pathname.startsWith("/admin");

  return (
    <>
      {!isPlayerRoute && !isAuthRoute && !isHouseRoute && !isBareLanding && <Navbar desktopOnly={noPhoneBar && !location.pathname.startsWith("/admin")} />}
      {children}
      {showTabBar && <TabBar />}
      {showExperience && (
        <>
          <RewardToast />
          <Celebrations onPlayer={onPlayer} />
        </>
      )}
      {VISIT_PAGES.includes(location.pathname) && !!user && <PenguinVisits place="page" />}
    </>
  );
}
