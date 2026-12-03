import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  BookOpen,
  CalendarDays,
  Flame,
  GraduationCap,
  Home,
  Layers,
  MoreHorizontal,
  Settings,
  TrendingUp,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { UI_STRINGS, pickUi } from "@/content/simple/ui-strings";
import { isUsingMockData, subscribeMockDataFlag } from "@/lib/simple/data";
import { audioManager } from "@/lib/simple/audio/audio-manager";
import { useSimpleStore } from "@/lib/simple/store/useSimpleStore";
import { startSmoothViewTransition } from "@/lib/simple/usePageNavigator";

type NavEntry = {
  to: string;
  labelKey: keyof typeof UI_STRINGS.nav;
  icon: typeof Home;
  matchPrefixes: readonly string[];
};

const DESKTOP_NAV: readonly NavEntry[] = [
  { to: "/learn", labelKey: "learn", icon: Home, matchPrefixes: ["/learn"] },
  { to: "/words", labelKey: "words", icon: BookOpen, matchPrefixes: ["/words"] },
  { to: "/grammar", labelKey: "grammar", icon: GraduationCap, matchPrefixes: ["/grammar"] },
  { to: "/library", labelKey: "library", icon: Layers, matchPrefixes: ["/library"] },
  { to: "/progress", labelKey: "progress", icon: TrendingUp, matchPrefixes: ["/progress"] },
  { to: "/plan", labelKey: "plan", icon: CalendarDays, matchPrefixes: ["/plan"] },
  { to: "/settings", labelKey: "settings", icon: Settings, matchPrefixes: ["/settings"] },
];

const MOBILE_TABS: readonly NavEntry[] = DESKTOP_NAV.slice(0, 5);

const ROUTE_PRELOAD_MAP: Record<string, () => Promise<unknown>> = {
  "/learn": () => import("@/components/simple/HomePage"),
  "/words": () => import("@/components/simple/WordsHubPage"),
  "/grammar": () => import("@/components/simple/GrammarLabPage"),
  "/library": () => import("@/components/simple/LibraryPage"),
  "/progress": () => import("@/components/simple/ProgressPage"),
  "/plan": () => import("@/components/simple/PlanPage"),
  "/settings": () => import("@/components/simple/SettingsPage"),
};

function preloadRouteChunk(to: string): void {
  const loader = ROUTE_PRELOAD_MAP[to];
  if (loader) {
    void loader().catch(() => {});
  }
}

export function SimpleShell({ children }: { children: ReactNode }) {
  const { settings, progress } = useSimpleStore();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const [moreOpen, setMoreOpen] = useState(false);
  const [mockBanner, setMockBanner] = useState(false);

  useEffect(() => {
    setMockBanner(isUsingMockData());
    return subscribeMockDataFlag(() => setMockBanner(true));
  }, []);

  // Stop any lingering audio on route change
  useEffect(() => {
    audioManager.stop();
  }, [pathname]);

  // Preload likely sibling chunks during browser idle time
  useEffect(() => {
    if (typeof window === "undefined") return;
    const schedule =
      "requestIdleCallback" in window
        ? window.requestIdleCallback
        : (cb: () => void) => window.setTimeout(cb, 250);
    const id = schedule(() => {
      Object.keys(ROUTE_PRELOAD_MAP).forEach(preloadRouteChunk);
    });
    return () => {
      if ("cancelIdleCallback" in window && typeof id === "number") {
        window.cancelIdleCallback(id);
      }
    };
  }, []);

  const lang = settings.uiLang;
  const isMenuRtl = lang === "ar";

  function handleNavClick(e: React.MouseEvent<HTMLAnchorElement>, to: string) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    audioManager.stop();
    setMoreOpen(false);
    startSmoothViewTransition(() => {
      void navigate({ to });
    });
  }

  return (
    <div
      className="dh-simple flex min-h-dvh flex-col lg:grid lg:grid-cols-[236px_1fr]"
      data-reduce-motion={settings.reduceMotion ? "true" : "false"}
    >
      {/* Desktop Left Sidebar */}
      <aside
        dir={isMenuRtl ? "rtl" : "ltr"}
        className="sticky top-0 hidden h-dvh flex-col border-r border-[#2b2728] bg-[#0f0d0e] px-4 py-6 lg:flex"
      >
        <div className="px-2 pb-6">
          <Link
            to="/learn"
            onClick={(e) => handleNavClick(e, "/learn")}
            className="inline-flex items-baseline gap-1.5 text-xl font-extrabold tracking-tight text-[#f4f1f0]"
          >
            <span>Daily</span>
            <span className="text-[#2fd37a]">Hour</span>
          </Link>
        </div>

        <nav aria-label="Primary" className="flex flex-1 flex-col gap-1.5">
          {DESKTOP_NAV.map((item) => {
            const active = item.matchPrefixes.some((p) => pathname.startsWith(p));
            const label = pickUi(UI_STRINGS.nav[item.labelKey], lang);
            return (
              <Link
                key={item.to}
                to={item.to}
                onMouseEnter={() => preloadRouteChunk(item.to)}
                onFocus={() => preloadRouteChunk(item.to)}
                onClick={(e) => handleNavClick(e, item.to)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[44px] items-center gap-3 rounded-[14px] px-3.5 text-sm font-semibold transition-colors ${
                  active
                    ? "border border-[#2b2728] bg-[#1b1819] text-[#f4f1f0]"
                    : "border border-transparent text-[#a8a2a3] hover:bg-[#1b1819]/60 hover:text-[#f4f1f0]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`size-2.5 shrink-0 rounded-[4px] ${
                    active ? "bg-[#2fd37a]" : "bg-[#5d5658]"
                  }`}
                />
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Streak footer */}
        <div className="mt-auto border-t border-[#2b2728] px-2 pt-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#a8a2a3]">
            <span className="inline-flex items-center gap-1.5">
              <Flame className="size-3.5 text-[#2fd37a]" aria-hidden="true" />
              {pickUi(UI_STRINGS.nav.streak, lang)}
            </span>
            <span className="dh-simple-tabular font-semibold text-[#f4f1f0]">
              {progress.streakDays} {pickUi(UI_STRINGS.nav.days, lang)}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <main className="min-w-0 flex-1 px-4 pb-24 pt-6 sm:px-8 lg:px-12 lg:pb-12 lg:pt-10">
        {import.meta.env.DEV && mockBanner && (
          <div
            role="status"
            className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#2b2728] bg-[#1b1819] px-3 py-1 text-xs font-medium text-[#ffb454]"
          >
            <span>using mock data</span>
          </div>
        )}
        <div key={pathname} className="dh-route-enter mx-auto max-w-[1600px]">
          {children}
        </div>
      </main>

      {/* Mobile Bottom Bar */}
      <nav
        dir={isMenuRtl ? "rtl" : "ltr"}
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#2b2728] bg-[#0f0d0e]/95 backdrop-blur-md lg:hidden"
      >
        <div className="grid grid-cols-5 items-center pb-[env(safe-area-inset-bottom)]">
          {MOBILE_TABS.map((item) => {
            const active = item.matchPrefixes.some((p) => pathname.startsWith(p));
            const label = pickUi(UI_STRINGS.nav[item.labelKey], lang);
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={(e) => handleNavClick(e, item.to)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[56px] min-w-0 flex-col items-center justify-center gap-1.5 px-1 text-[11px] font-semibold ${
                  active ? "text-[#2fd37a]" : "text-[#a8a2a3]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`size-2.5 rounded-[3px] ${active ? "bg-[#2fd37a]" : "bg-[#5d5658]"}`}
                />
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Mobile More sheet */}
      <div className="lg:hidden">
        <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetTrigger asChild>
            <button
              type="button"
              aria-label={pickUi(UI_STRINGS.nav.more, lang)}
              className="fixed right-3 top-3 z-40 flex size-11 items-center justify-center rounded-full border border-[#2b2728] bg-[#1b1819]/95 text-[#f4f1f0]"
            >
              <MoreHorizontal className="size-5" aria-hidden="true" />
            </button>
          </SheetTrigger>
          <SheetContent
            side="bottom"
            className="dh-simple border-t border-[#2b2728] bg-[#1b1819] text-[#f4f1f0]"
          >
            <SheetTitle className="text-[#f4f1f0]">{pickUi(UI_STRINGS.nav.more, lang)}</SheetTitle>
            <div className="mt-4 grid grid-cols-2 gap-2.5 pb-4">
              <Link
                to="/plan"
                onClick={(e) => handleNavClick(e, "/plan")}
                className="dh-simple-card flex min-h-[48px] items-center gap-3 px-4 text-sm font-semibold"
              >
                <CalendarDays className="size-4 text-[#2fd37a]" aria-hidden="true" />
                <span>{pickUi(UI_STRINGS.nav.plan, lang)}</span>
              </Link>
              <Link
                to="/settings"
                onClick={(e) => handleNavClick(e, "/settings")}
                className="dh-simple-card flex min-h-[48px] items-center gap-3 px-4 text-sm font-semibold"
              >
                <Settings className="size-4 text-[#2fd37a]" aria-hidden="true" />
                <span>{pickUi(UI_STRINGS.nav.settings, lang)}</span>
              </Link>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </div>
  );
}
