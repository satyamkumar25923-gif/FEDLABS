import { SmoothScroll } from "@/components/layout/SmoothScroll";
import { AppSidebar } from "@/components/app/AppSidebar";
import { AppTopbar } from "@/components/app/AppTopbar";

/**
 * Shell for the authenticated product surface.
 *
 * Smooth scrolling was previously only on the marketing layout, which is why
 * the dashboard felt noticeably rougher than the landing page - the same
 * component, just never mounted here. It respects prefers-reduced-motion
 * internally, so wrapping the shell is safe.
 *
 * Marketing pages keep their own (site) layout; /chat will be folded in here
 * once this shell has settled.
 */
export default function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <SmoothScroll>
      <div className="dash-canvas flex min-h-screen flex-1 flex-col pb-20">
        <AppTopbar />
        <div className="mx-auto flex w-full max-w-7xl flex-1 gap-6 px-4 pt-6 sm:px-6 lg:gap-8">
          <aside className="hidden w-60 shrink-0 lg:block">
            <div className="sticky top-24">
              <AppSidebar />
            </div>
          </aside>
          {/* dash-stack gives every page the same vertical rhythm, so sections
              cannot drift apart from page to page. */}
          <main className="dash-stack min-w-0 flex-1">{children}</main>
        </div>
      </div>
    </SmoothScroll>
  );
}
