import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";
import { UnifyLogo } from "@/components/brand/UnifyLogo";
import { ApprovalWorkflowStudio } from "@/components/sections/ApprovalWorkflowStudio";

export const metadata: Metadata = {
  title: "Approval Workflows | Unify · FED Labs",
  description:
    "Review, edit, approve, or reject AI-generated content and scheduled posts with solo checkpoints or role-based team guardrails.",
};

export default function ApprovalsPage() {
  return (
    <div className="min-h-screen bg-surface text-text-primary">
      <header className="sticky top-0 z-40 border-b border-border-glass bg-[#0b0d12]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <Link
              href="/#capabilities"
              className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-text-muted transition-colors hover:border-[#ff8a00]/45 hover:text-white"
            >
              <ArrowLeft weight="bold" size={14} />
              Back to features
            </Link>
            <div className="hidden h-5 w-px bg-white/10 sm:block" />
            <div className="hidden items-center gap-2.5 sm:flex">
              <UnifyLogo size={26} showWordmark />
              <span className="text-xs font-medium text-white/45">
                / Approval workflows
              </span>
            </div>
          </div>

          <span className="rounded-full border border-[#ff8a00]/30 bg-[#ff8a00]/10 px-3 py-1 text-[11px] font-semibold text-[#ffae43]">
            Standalone preview
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <ApprovalWorkflowStudio className="mt-0" />
      </main>
    </div>
  );
}
