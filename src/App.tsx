import './i18n';
import { ReactNode, Suspense, lazy, useEffect } from 'react';
import { usePrefs } from './modules/settings/preferences';
import { MotionConfig } from 'framer-motion';
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import Homepage from "./pages/Homepage";
// Eager, unlike the routes below. It is a handful of elements, and a 404 that
// has to fetch its own chunk before it can tell you it is a 404 spends a
// network round-trip to display an error.
import NotFound from "./pages/NotFound";
import RouteMeta from "./seo/RouteMeta";
import { Provider } from "react-redux";
import { store } from "./store/store";
import "./App.css";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ProgressProvider } from "./context/ProgressContext";
import { ProfileProvider } from './context/ProfileContext';
import { WalletProvider } from './context/WalletContext';
import { CatalogProvider } from './context/CatalogContext';
import { HUB_ENABLED, SHOP_ENABLED } from './config/features';
import { EntitlementsProvider } from './context/EntitlementsContext';
import { CartProvider } from './context/CartContext';
import { CharacterProvider } from './context/CharacterContext';
import { PenguinProvider } from './context/PenguinContext';
import { ExperienceProvider } from './context/ExperienceContext';
import { Layout } from "./Layout"
import PageLoader from "./components/PageLoader/PageLoader";
import HouseLoading from "./components/Room/HouseLoading";

// Lazy-loaded — each becomes its own chunk, fetched only when its route is
// actually visited, instead of shipping in the single main bundle everyone
// downloads on first load (Room alone pulls in all of three.js/@react-three).
const Player = lazy(() => import("./pages/Player"));
const Levels = lazy(() => import("./pages/Levels"));
const HowToUse = lazy(() => import("./pages/HowToUse"));
// The previous landing (the short guide), kept for comparison in dev only.
const OldLanding = lazy(() => import("./components/Landing/Landing"));
const LandingDemo = lazy(() => import("./components/IcebergLanding/IcebergLandingDemo"));
const Login = lazy(() => import("./auth/Login/Login"));
const SignUp = lazy(() => import("./auth/SignUp/SignUp"));
const Dashboard = lazy(() => import("./auth/Dashboard/Dashboard"));
const Settings = lazy(() => import("./pages/Settings"));
// The "new badge" window: lazy, because it brings the 3D penguin along.
const BadgePop = lazy(() => import("./components/BadgePop/BadgePop"));
const ForgotPassword = lazy(() => import("./auth/ForgetPassword/ForgetPassword"));
const List = lazy(() => import('./pages/List'));
const DifficultyDetail = lazy(() => import('./modules/levelprogress/DifficultyDetail'));
const AdminPanel = lazy(() => import("./components/Admin/AdminPanel"));
const Players = lazy(() => import("./pages/Players"));
const PenguinHouse = lazy(() => import("./pages/PenguinHouse"));
const Kopilka = lazy(() => import("./pages/Kopilka"));
const Review = lazy(() => import("./pages/Review"));
const Testing = lazy(() => import("./pages/Testing"));
const TestAttempt = lazy(() => import("./pages/TestAttempt"));
const CertificatePage = lazy(() => import("./pages/Certificate"));
const Onboarding = lazy(() => import("./modules/onboarding/OnboardingPage"));
// The signed-in hub, behind HUB_ENABLED (config/features.ts).
const Home = lazy(() => import("./pages/Home"));
const Shop = lazy(() => import("./pages/Shop"));

const Stories = lazy(() => import("./pages/Stories"));
// Dev-only playground for the penguin mascot.
// dev-only playground: not even bundled in production
const MascotPreview = import.meta.env.DEV ? lazy(() => import("./pages/MascotPreview")) : null;
const ShopPictures = import.meta.env.DEV ? lazy(() => import("./pages/ShopPictures")) : null;
const RoomPreview = import.meta.env.DEV ? lazy(() => import("./pages/RoomPreview")) : null;
const Room2DPreview = import.meta.env.DEV ? lazy(() => import("./pages/Room2DPreview")) : null;
const HousePreview = import.meta.env.DEV ? lazy(() => import("./pages/HousePreview")) : null;
// Public and unauthenticated on purpose — see the note in Legal.tsx.
const Legal = lazy(() => import("./pages/Legal"));
// A student's shared «Послушай себя» recording; opened by people without an account.
const ListenShared = lazy(() => import("./pages/ListenShared"));
const CheckoutReturn = lazy(() => import("./pages/CheckoutReturn"));
const FakeCheckout = lazy(() =>
  import("./pages/CheckoutReturn").then((m) => ({ default: m.FakeCheckout })),
);

interface ProtectedRouteProps {
  children: ReactNode;
}

/** Hard gate — user must be authenticated. */
const ProtectedRoute = ({ children }: ProtectedRouteProps) => {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  return user ? <>{children}</> : <Navigate to="/login" replace />;
};

const hasStoredToken = (): boolean => {
  try {
    return Boolean(localStorage.getItem("token"));
  } catch {
    return false;
  }
};

/**
 * `/` while the hub is on: the landing for a visitor, the hub for a student.
 * A stored token means "probably a student", so the check waits for it rather
 * than flashing the landing first and then jumping away.
 */
const LandingOrHub = () => {
  const { user, loading } = useAuth();
  if (user) return <Navigate to="/home" replace />;
  if (loading && hasStoredToken()) return <PageLoader />;
  return <Homepage />;
};

/**
 * Settings → «Меньше движения»: mirrors the saved choice onto <html> (see
 * App.css) and turns framer-motion's movement off too. Without the setting,
 * framer-motion follows the phone's own "reduce motion".
 */
const MotionPrefs = ({ children }: { children: ReactNode }) => {
  const { reduceMotion } = usePrefs();
  useEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", reduceMotion);
  }, [reduceMotion]);
  return <MotionConfig reducedMotion={reduceMotion ? "always" : "user"}>{children}</MotionConfig>;
};

function App() {
  return (
    <AuthProvider>
      <ProfileProvider>
        <WalletProvider>
        <ExperienceProvider>
        <CatalogProvider>
        <EntitlementsProvider>
        <CartProvider>
        <CharacterProvider>
        <PenguinProvider>
        <ProgressProvider>
          <Provider store={store}>
            <Router>
              {/* One switch for every framer-motion animation in the app:
                  with the phone's "reduce motion" on, movement is dropped
                  and only fades remain. The CSS side is handled by the
                  prefers-reduced-motion rule in App.css. */}
              <MotionPrefs>
              <Suspense fallback={null}><BadgePop /></Suspense>
              <Layout>
              {/* <Navbar /> */}
              <Suspense fallback={<PageLoader />}>
              <RouteMeta />
              <Routes>
                {/* ── Fully public ── */}
                <Route path="/"                element={HUB_ENABLED ? <LandingOrHub /> : <Homepage />} />
                <Route path="/how-to-use" element={<HowToUse />} />
                {import.meta.env.DEV && <Route path="/landing-old" element={<OldLanding />} />}
                {import.meta.env.DEV && MascotPreview && <Route path="/mascot-preview" element={<MascotPreview />} />}
                {import.meta.env.DEV && RoomPreview && <Route path="/room-preview" element={<RoomPreview />} />}
                {import.meta.env.DEV && ShopPictures && <Route path="/shop-pictures" element={<ShopPictures />} />}
                {import.meta.env.DEV && Room2DPreview && <Route path="/room2d-preview" element={<Room2DPreview />} />}
                {import.meta.env.DEV && HousePreview && <Route path="/house-archicad" element={<HousePreview />} />}
                {/* the cabin room /house showed before the ArchiCAD house, kept to look back at */}
                {import.meta.env.DEV && HousePreview && <Route path="/house-cabin" element={<HousePreview cabin />} />}
                {/* A reordered landing to compare: hidden, not linked, noindex (see the component) */}
                <Route path="/landing-demo" element={<LandingDemo />} />
                <Route path="/legal/:docId" element={<Legal />} />
                <Route path="/listen/:shareId" element={<ListenShared />} />
                {/* A certificate is checked by its code, by anyone: public on purpose. */}
                <Route path="/certificate" element={<CertificatePage />} />
                <Route path="/certificate/:code" element={<CertificatePage />} />
                {/* The storefront, switched off while the idea is being tested
                    (config/features.ts). The pages are untouched and still work;
                    they are simply unreachable, and every old link now lands on
                    the level picker rather than a 404. */}
                <Route
                  path="/stories"
                  element={SHOP_ENABLED ? <Stories /> : <Navigate to="/levels" replace />}
                />
                <Route
                  path="/shop"
                  element={SHOP_ENABLED ? <Stories /> : <Navigate to="/levels" replace />}
                />
                <Route
                  path="/library"
                  element={
                    SHOP_ENABLED ? <Stories initialFilter="mine" /> : <Navigate to="/levels" replace />
                  }
                />
                {/* Where the payment provider sends the buyer back to. Grants
                    nothing: it polls the server, and the WEBHOOK is what
                    actually settles the purchase. */}
                <Route
                  path="/checkout/return"
                  element={SHOP_ENABLED ? <CheckoutReturn /> : <Navigate to="/levels" replace />}
                />
                {/* The fake acquirer's page; every endpoint it calls 404s under a driver
                    that moves real money. */}
                <Route
                  path="/checkout/fake"
                  element={SHOP_ENABLED ? <FakeCheckout /> : <Navigate to="/levels" replace />}
                />
                <Route path="/admin" element={<AdminPanel />} />
                <Route path="/admin/studio" element={<AdminPanel initialTab="story-builder" />} />
                <Route path="/login"           element={<Login />} />
                <Route path="/signup"          element={<SignUp />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />

                {/* ── Auth-only ── */}
                {/* Where a new account goes first (Layout.tsx sends it). */}
                <Route
                  path="/welcome"
                  element={<ProtectedRoute><Onboarding /></ProtectedRoute>}
                />
                <Route
                  path="/home"
                  element={
                    HUB_ENABLED
                      ? <ProtectedRoute><Home /></ProtectedRoute>
                      : <Navigate to="/levels" replace />
                  }
                />
                {/* clothes and furniture for the penguin, for milk and cream */}
                <Route
                  path="/home/shop"
                  element={<ProtectedRoute><Shop /></ProtectedRoute>}
                />
                <Route
                  path="/dashboard"
                  element={<ProtectedRoute><Dashboard /></ProtectedRoute>}
                />
                <Route
                  path="/settings"
                  element={<ProtectedRoute><Settings /></ProtectedRoute>}
                />
                <Route
                  path="/house"
                  element={
                    <ProtectedRoute>
                      {/* the room's own loading screen while its code (three.js) downloads */}
                      <Suspense fallback={<HouseLoading className="fixed inset-0 z-[15]" />}>
                        <PenguinHouse />
                      </Suspense>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/room"
                  element={<Navigate to="/house" replace />}
                />
                <Route
                  path="/players"
                  element={<ProtectedRoute><Players /></ProtectedRoute>}
                />
                <Route
                  path="/players/:userId"
                  element={<Navigate to="/players" replace />}
                />
                <Route
                  path="/review"
                  element={<ProtectedRoute><Review /></ProtectedRoute>}
                />
                <Route
                  path="/testing"
                  element={<ProtectedRoute><Testing /></ProtectedRoute>}
                />
                <Route
                  path="/testing/:attemptId"
                  element={<ProtectedRoute><TestAttempt /></ProtectedRoute>}
                />


                {/* ── Trial-accessible (open to guests) ── */}
                <Route path="/kopilka"                       element={<Kopilka />} />
                <Route path="/levels"                        element={<Levels />} />
                <Route path="/levels/:difficulty"            element={<List />} />
                <Route path="/levels/:difficulty/:storySlug" element={<DifficultyDetail />} />

                {/* ── Player: open to everyone. Which parts play is decided
                    in Player.tsx and enforced by the server. While the shop is
                    off, signing in IS what opens the rest of a story. ── */}
                <Route
                  path="/levels/:difficulty/:storySlug/:trackNumber"
                  element={<Player />}
                />

                {/* ── Legacy player — fully protected ── */}
                <Route
                  path="/player"
                  element={<ProtectedRoute><Player /></ProtectedRoute>}
                />

                {/* ── Catch-all ──
                    A real 404 page, NOT `<Navigate to="/" />`. The redirect
                    that used to live here made every mistyped URL render the
                    homepage, which hid the error from users and — together
                    with nginx answering 200 for those paths — presented search
                    engines with an unbounded set of duplicate pages. nginx.conf
                    now returns a 404 status for anything outside the route list
                    above; this renders the body that goes with it. */}
                <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
                </Layout>
              </MotionPrefs>
            </Router>
          </Provider>
        </ProgressProvider>
        </PenguinProvider>
        </CharacterProvider>
        </CartProvider>
        </EntitlementsProvider>
        </CatalogProvider>
        </ExperienceProvider>
        </WalletProvider>
      </ProfileProvider>
    </AuthProvider>
  );
}

export default App;