export const runtime = 'edge';
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Sidebar } from "@/components/layout/sidebar";
import { ViewFiltersProvider } from "@/lib/view-filters";
import { ExtensionSeenReporter } from "@/components/layout/extension-seen-reporter";
import { ensureTenancy, removeGoogleMyBusiness } from "@/lib/tenancy";
import { isolateDmitri } from "@/lib/workspaces/empty-workspace";
import { seedValosWorkspace } from "@/lib/workspaces/seed-valos";
import { purgeValosFromGershonOnce } from "@/lib/workspaces/purge-valos-from-gershon";
import { ExtensionInstallBanner } from "@/components/layout/extension-install-banner";
import { CollectionHealthBanner } from "@/components/layout/collection-health-banner";
import { EXTENSION_LATEST, APP_VERSION as APP_RELEASE } from "@/lib/extension-version";
import { SocialMark } from "@/components/brand/social-mark";
import { ApiRetry } from "@/components/layout/api-retry";
import { GaDash } from "@/components/layout/ga-dash";

const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "dev";
const BUILD_DATE = process.env.NEXT_PUBLIC_BUILD_DATE || new Date().toISOString();
const BUILD_NUMBER = process.env.NEXT_PUBLIC_BUILD_NUMBER || "";

function formatBuildDate(raw: string): string {
  try {
    const d = new Date(raw);
    return d.toLocaleString("en-US", {
      year: "numeric", month: "short", day: "numeric",
      hour: "2-digit", minute: "2-digit", hour12: false,
      timeZone: "America/New_York",
      timeZoneName: "short",
    });
  } catch {
    return raw.replace("T", " ").replace(/:\\d{2}Z$/, " UTC").replace(/\\+.*$/, "");
  }
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Multi-user: require a signed-in session for the whole dashboard.
  const session = await getSession();
  if (!session?.user) {
    redirect("/login");
  }

  // One-time, idempotent: create the primary organization and adopt every
  // pre-tenancy row into it. Free after the first successful run, and it
  // swallows its own errors so it can never take the dashboard down.
  await ensureTenancy();
  // One-shot, marker-guarded: clears the dead Google My Business rows so the
  // enum value can be dropped in the next deploy. See lib/tenancy.ts.
  await removeGoogleMyBusiness();
  // One-shot, marker-guarded: Dmitri's workspace must be his own and empty —
  // none of Gershon's companies. See lib/workspaces/empty-workspace.ts.
  await isolateDmitri();
  // Then VALOS + its nine competitors, entered fresh in that workspace.
  await seedValosWorkspace();
  // v4.27.0: extendValosCoverage() is no longer called — it added VALOS's
  // competitors to the GERSHON workspace (cross-tenant leak). One-shot clean-up
  // of what it and Competitor Watch left there, plus every mirror link:
  await purgeValosFromGershonOnce();

  const shortVersion = APP_VERSION.length > 8 ? APP_VERSION.slice(0, 7) : APP_VERSION;
  const buildDate = formatBuildDate(BUILD_DATE);
  const buildLabel = BUILD_NUMBER ? `Build #${BUILD_NUMBER}` : "";

  return (
    // One filter state shared by the sidebar controls and the page content.
    <ViewFiltersProvider>
      {/* Invisible: reports the installed Chrome-extension version to the
          server so the daily progress report can warn about a stale build. */}
      <ExtensionSeenReporter />
      {/* Retries transient Cloudflare 5xx on GET /api/* (v4.33.0). */}
      <ApiRetry />
      <GaDash />
      <div className="flex h-screen overflow-hidden bg-[#FAFAFA]">
        <Sidebar />
        <main className="gx-main flex-1 min-w-0 overflow-y-auto">
          {/* v4.66.0 white top bar (Linalysis). On phones its left gutter holds
              the fixed ☰ menu button, so the button never sits on a title. */}
          <div className="gx-topbar sticky top-0 z-20 h-14 bg-white border-b border-gray-200 flex items-center gap-3 pl-[60px] pr-4 sm:pr-6 lg:px-9">
            <a href="/dashboard" className="lg:hidden flex items-center gap-2 min-w-0" aria-label="Social dashboard">
              <SocialMark size={26} className="flex-shrink-0" />
              <span className="text-[15px] font-bold tracking-tight text-gray-900">Social</span>
            </a>
            <span className="hidden lg:inline text-[13px] font-medium text-gray-500">Social by Gershon.AI</span>
            <span className="ml-auto text-[11px] font-mono text-gray-500 whitespace-nowrap">v{APP_RELEASE}</span>
          </div>
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-9 pt-6 lg:pt-7 pb-10">
            {/* Red strip when the extension is missing or out of date here. */}
            <ExtensionInstallBanner latest={EXTENSION_LATEST} />
            {/* Red strip when LinkedIn collection returns nothing for every company. */}
            <CollectionHealthBanner />
            {children}
            <footer className="mt-12 pt-4 border-t border-gray-200 text-[11px] text-gray-500 font-mono">
              {buildLabel && <>{buildLabel} &middot; </>}App v{APP_RELEASE} &middot; commit {shortVersion} &middot; {buildDate}
            </footer>
          </div>
        </main>
      </div>
    </ViewFiltersProvider>
  );
}
