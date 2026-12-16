import { FirstSteps } from "@/components/SetupNudge";
import ReturnAfterSignIn from "@/components/ReturnAfterSignIn";
import WideScreen from "@/components/WideScreen";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Routes, Route, useLocation } from "react-router-dom";
import { ThemeProvider } from "@/hooks/useTheme";
import { AuthProvider } from "@/hooks/useAuth";
import BackendStatusBanner from "@/components/BackendStatusBanner";
import { lazy, Suspense, useEffect, type ReactNode } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";
import { trackPageView } from "@/lib/monitoring";
import { isNativeApp } from "@/lib/native";
import { lazyPage } from "@/lib/staleBuild";
import { preloadPages } from "@/lib/preloadPages";
import Landing from "./pages/Landing";
import NativeAppBridge from "@/components/native/NativeAppBridge";
import InviteRedeemer from "@/components/InviteRedeemer";
import CookieBanner from "@/components/CookieBanner";
const Index = lazyPage(() => import("./pages/Index"));
// The second kind of message box (sonner), used only by citizen reports and the admin page; loaded
// after the page is up so its code isn't part of the first view
const Sonner = lazy(() => import("@/components/ui/sonner").then((m) => ({ default: m.Toaster })));

// Lazy load non-critical routes for better initial load
const Analysis = lazyPage(() => import("./pages/Analysis"));
const Alerts = lazyPage(() => import("./pages/Alerts"));
const Prisplan = lazyPage(() => import("./pages/Prisplan"));
const Installningar = lazyPage(() => import("./pages/Installningar"));
const Auth = lazyPage(() => import("./pages/Auth"));
const Cookies = lazyPage(() => import("./pages/Cookies"));
const Sekretesspolicy = lazyPage(() => import("./pages/Sekretesspolicy"));
const Villkor = lazyPage(() => import("./pages/Villkor"));
const Avregistrerad = lazyPage(() => import("./pages/Avregistrerad"));
const Avregistrera = lazyPage(() => import("./pages/Avregistrera"));
const AppLink = lazyPage(() => import("./pages/AppLink"));
const ResetPassword = lazyPage(() => import("./pages/ResetPassword"));
const Admin = lazyPage(() => import("./pages/Admin"));
const DebugPush = lazyPage(() => import("./pages/DebugPush"));
const OmOss = lazyPage(() => import("./pages/OmOss"));
const ForKommuner = lazyPage(() => import("./pages/ForKommuner"));
const Statistik = lazyPage(() => import("./pages/Statistik"));
const Feed = lazyPage(() => import("./pages/Feed"));
const Kommun = lazyPage(() => import("./pages/Kommun"));
const KommunRapport = lazyPage(() => import("./pages/KommunRapport"));
const Guider = lazyPage(() => import("./pages/Guider"));
const Guide = lazyPage(() => import("./pages/Guide"));
const Kommuner = lazyPage(() => import("./pages/Kommuner"));
const Handelse = lazyPage(() => import("./pages/Handelse"));
const NotFound = lazyPage(() => import("./pages/NotFound"));
const AppLogin = lazyPage(() => import("./pages/AppLogin"));
const Inbjudan = lazyPage(() => import("./pages/Inbjudan"));
// The iPhone app's own frame and Pro page (src/native), loaded only there
const AppShell = lazy(() => import("@/native/AppShell"));
const AppPro = lazyPage(() => import("@/native/AppPro"));
const NativeFeed = lazyPage(() => import("@/native/NativeFeed"));
const NativeAlerts = lazyPage(() => import("@/native/NativeAlerts"));
const NativeProfile = lazyPage(() => import("@/native/NativeProfile"));
const NativeStats = lazyPage(() => import("@/native/NativeStats"));
const NativeInvite = lazyPage(() => import("@/native/NativeInvite"));
const NativeReport = lazyPage(() => import("@/native/NativeReport"));
const NativeChats = lazyPage(() => import("@/native/NativeChats"));
const NativeChatRoom = lazyPage(() => import("@/native/NativeChatRoom"));
const Brottsatlas = lazyPage(() => import("@/pages/Brottsatlas"));
const WebChatList = lazyPage(() => import("@/pages/WebChats").then((m) => ({ default: m.WebChatList })));
const WebChatRoom = lazyPage(() => import("@/pages/WebChats").then((m) => ({ default: m.WebChatRoom })));
const Rapportera = lazyPage(() => import("./pages/Rapportera"));
const Fraga = lazyPage(() => import("./pages/Fraga"));

// The pages most visits go on to, fetched in the background once the first page is up
preloadPages(isNativeApp()
  ? [NativeFeed, Index, NativeAlerts, NativeProfile, Handelse, NativeStats, AppPro, NativeChats, Kommun, Fraga]
  : [Index, Feed, Handelse, Analysis, Alerts, Prisplan, Auth, Kommun, Statistik, Brottsatlas, Fraga, Installningar]);

/** The app's atlas is Statistik → Atlas; a kommun named in the link (?kommun=) goes along */
const AtlasInApp = () => {
  const kommun = new URLSearchParams(useLocation().search).get('kommun');
  return <Navigate to={`/analysis?vy=atlas${kommun ? `&kommun=${encodeURIComponent(kommun)}` : ''}`} replace />;
};

/** The iPhone app shows the pages in its own frame, with tabs; the website shows them as they are */
const InApp = ({ children }: { children: ReactNode }) => (isNativeApp() ? <AppShell>{children}</AppShell> : <>{children}</>);

const queryClient = new QueryClient();

/** Counts page views as the visitor moves around the app. */
const PageViews = () => {
  const { pathname } = useLocation();
  useEffect(() => trackPageView(pathname), [pathname]);
  return null;
};

const LazyFallback = () => (
  <div className="flex items-center justify-center min-h-screen bg-background">
    <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
  </div>
);

/** A page that moved: the same query (?kommun=Lund) on the new address */
const KeepQueryRedirect = ({ to }: { to: string }) => {
  const { search } = useLocation();
  return <Navigate to={{ pathname: to, search }} replace />;
};

const App = () => (
  <ThemeProvider>
  <AuthProvider>
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Suspense fallback={null}><Sonner /></Suspense>
      {/* Moving to another page keeps this one on screen until the next is ready, instead of a spinner */}
      <BrowserRouter future={{ v7_startTransition: true }}>
        <PageViews />
        <InviteRedeemer />
        <ReturnAfterSignIn />
        {!isNativeApp() && <FirstSteps />}
        {!isNativeApp() && <WideScreen />}
        {isNativeApp() && <NativeAppBridge />}
        <ErrorBoundary>
        <Suspense fallback={<LazyFallback />}>
        <InApp>
        <Routes>
          <Route path="/" element={isNativeApp() ? <Navigate to="/karta" replace /> : <Landing />} />
          <Route path="/karta" element={<Index />} />
          <Route path="/flode" element={isNativeApp() ? <NativeFeed /> : <Feed />} />
          <Route path="/kommun" element={<Kommuner />} />
          <Route path="/kommun/:slug" element={<Kommun />} />
          <Route path="/kommun/:slug/:month" element={<KommunRapport />} />
          <Route path="/guider" element={<Guider />} />
          <Route path="/guider/:slug" element={<Guide />} />
          <Route path="/handelse/:id" element={<Handelse />} />
          <Route path="/analysis" element={isNativeApp() ? <NativeStats /> : <Analysis />} />
          <Route path="/anmalda-brott" element={isNativeApp() ? <Navigate to="/analysis" replace /> : <Analysis reported />} />
          {/* The old name of the page; links from before keep their ?kommun= */}
          <Route path="/djupanalys" element={<KeepQueryRedirect to={isNativeApp() ? '/analysis' : '/anmalda-brott'} />} />
          <Route path="/alerts" element={isNativeApp() ? <NativeAlerts /> : <Alerts />} />
          <Route path="/prisplan" element={isNativeApp() ? <AppPro /> : <Prisplan />} />
          {/* Stripe sends people back here after checkout (create-checkout), and older links point here */}
          <Route path="/account" element={isNativeApp() ? <AppPro /> : <Prisplan />} />
          <Route path="/installningar" element={isNativeApp() ? <NativeProfile /> : <Installningar />} />
          <Route path="/auth" element={<Auth />} />
          {/* The iPhone app signs in with Google or Apple here, in its sign-in sheet (lib/appLogin) */}
          <Route path="/app-login" element={<AppLogin />} />
          <Route path="/inbjudan/:code" element={<Inbjudan />} />
          <Route path="/chatt/:slug" element={isNativeApp() ? <NativeChatRoom /> : <WebChatRoom />} />
          <Route path="/brottsatlas" element={isNativeApp() ? <AtlasInApp /> : <Brottsatlas />} />
          <Route path="/chattar" element={isNativeApp() ? <NativeChats /> : <WebChatList />} />
          <Route path="/rapportera" element={isNativeApp() ? <NativeReport /> : <Rapportera />} />
          <Route path="/fraga" element={<Fraga />} />
          <Route path="/bjud-in" element={isNativeApp() ? <NativeInvite /> : <Navigate to="/installningar#bjud-in" replace />} />
          <Route path="/cookies" element={<Cookies />} />
          <Route path="/sekretesspolicy" element={<Sekretesspolicy />} />
          <Route path="/privacy" element={<Sekretesspolicy />} />
          <Route path="/villkor" element={<Villkor />} />
          <Route path="/avregistrerad" element={<Avregistrerad />} />
          {/* The e-mails' links: unsubscribing, and the App Store through crimealert.se */}
          <Route path="/avregistrera" element={<Avregistrera />} />
          <Route path="/app" element={<AppLink />} />
          <Route path="/app/betyg" element={<AppLink />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/debug-push" element={<DebugPush />} />
          <Route path="/om-oss" element={<OmOss />} />
          <Route path="/for-kommuner" element={isNativeApp() ? <Navigate to="/karta" replace /> : <ForKommuner />} />
          <Route path="/statistik" element={<Statistik />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </InApp>
        </Suspense>
        </ErrorBoundary>
        <BackendStatusBanner />
        <CookieBanner />

      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
  </AuthProvider>
  </ThemeProvider>
);

export default App;
