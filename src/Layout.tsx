import { Navigate, useLocation, useNavigationType } from "react-router-dom";
import Navbar from "./components/Navbar/Navbar";
import TabBar from "./components/TabBar/TabBar";
import { HUB_ENABLED } from "./config/features";
import { ReactNode, useEffect } from "react";
import { useAuth } from "./context/AuthContext";
import { useHeartbeat } from "./hooks/useHeartbeat";
import { forwardedState } from "./auth/returnTo";
import { WELCOME_PATH, shouldRedirectToOnboarding } from "./modules/onboarding/gate";

export function Layout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const { user } = useAuth();
  useHeartbeat(!!user);

  // iOS Safari keeps the previous page's scroll offset on a client-side route
  // change, so the new page would open scrolled down. Back/forward (POP) is
  // left alone so the browser can restore where the reader was.
  useEffect(() => {
    if (navigationType === "POP") return;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
  }, [location.pathname, navigationType]);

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

  // Matches /levels/:difficulty/:storySlug/:trackNumber (Player route)
  // and the legacy /player route
  const isPlayerRoute =
    /^\/levels\/[^/]+\/[^/]+\/[^/]+$/.test(location.pathname) ||
    location.pathname === "/player";

  // The auth screens are a full-bleed split of their own (auth/authKit.tsx);
  // the fixed navbar floated over their dark panel and repeated the brand.
  // /welcome is a flow with one way out, and a navbar would be a second.
  const isAuthRoute = ["/login", "/signup", "/forgot-password", WELCOME_PATH].includes(
    location.pathname,
  );

  // The hub's bottom bar: a signed-in student, wherever the navbar is, except
  // the admin panel (its own login, nothing to do with this account).
  const showTabBar =
    HUB_ENABLED && !!user && !isPlayerRoute && !isAuthRoute && !location.pathname.startsWith("/admin");

  return (
    <>
      {!isPlayerRoute && !isAuthRoute && <Navbar />}
      {children}
      {showTabBar && <TabBar />}
    </>
  );
}
