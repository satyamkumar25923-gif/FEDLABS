"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowSquareOut, ShieldCheck, X } from "@phosphor-icons/react";

import type { PlatformId } from "@/types/connections";
import { PLATFORMS } from "@/lib/connections/platforms";
import { PlatformLogo } from "./PlatformLogo";

/**
 * Pre-flight explainer, shown BEFORE we hand the user to the real provider.
 *
 * This is not a consent screen and must never look like one. Consent happens
 * on the provider's own domain, under their own branding, where the user can
 * verify the URL. Imitating that screen would train people to type passwords
 * into whatever looks the part - the exact habit phishing relies on.
 *
 * What this screen is for: telling the user what we are about to request and
 * why, and letting them drop optional permissions before they leave. The real
 * grant/deny decision belongs to the provider.
 */
export function ConnectPreflightModal({
  platform,
  mode,
  initialScopes,
  startUrl,
  buildUrl,
  onCancel,
}: {
  platform: PlatformId;
  mode: "connect" | "reconnect";
  initialScopes?: string[];
  startUrl: string;
  /** Rebuilds the start URL when the user changes optional scopes. */
  buildUrl: (scopes: string[]) => string;
  onCancel: () => void;
}) {
  const definition = PLATFORMS[platform];
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  // Scopes needing app review cannot be requested yet - asking for them makes
  // the provider reject the whole authorization.
  const requestable = useMemo(
    () => definition.scopes.filter((s) => !s.needsAppReview),
    [definition.scopes]
  );
  const blocked = useMemo(
    () => definition.scopes.filter((s) => s.needsAppReview),
    [definition.scopes]
  );

  const [selected, setSelected] = useState<string[]>(() => {
    // Default to required scopes only. Optional ones are opt-in, so the
    // consent screen the user sees asks for the minimum that actually works.
    // On reconnect we carry over what was previously granted instead.
    const base = initialScopes?.length
      ? initialScopes.filter((s) => requestable.some((r) => r.scope === s))
      : requestable.filter((s) => s.required).map((s) => s.scope);
    const required = requestable.filter((s) => s.required).map((s) => s.scope);
    return [...new Set([...base, ...required])];
  });

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const toggle = (scope: string, required: boolean) => {
    if (required) return;
    setSelected((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const href = selected.length ? buildUrl(selected) : startUrl;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-lenis-prevent
        className="dash-scroll max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-white/10 bg-[#121212] outline-none sm:rounded-2xl"
      >
        <div className="flex items-start gap-3 border-b border-white/[0.07] p-5 sm:p-6">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-white/[0.08] bg-white/[0.04]">
            <PlatformLogo platform={platform} size={24} />
          </span>
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="font-display text-lg font-semibold text-white"
            >
              {mode === "reconnect" ? "Reconnect" : "Connect"} {definition.name}
            </h2>
            <p className="text-sm leading-snug text-white/55">
              You&rsquo;ll be sent to {definition.name} to approve this. Nothing
              is connected until you do.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel"
            className="shrink-0 rounded-md p-1 text-white/40 transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          <fieldset>
            <legend className="dash-label mb-2">
              What we&rsquo;ll ask {definition.name} for
            </legend>
            <div className="flex flex-col gap-1.5">
              {requestable.map((scopeDef) => {
                const checked = selected.includes(scopeDef.scope);
                return (
                  <label
                    key={scopeDef.scope}
                    className={`flex gap-3 rounded-lg border p-3 transition-colors ${
                      checked
                        ? "border-[var(--unify-primary)]/35 bg-[var(--unify-primary)]/[0.06]"
                        : "border-white/[0.07] bg-white/[0.015] hover:bg-white/[0.035]"
                    } ${scopeDef.required ? "cursor-default" : "cursor-pointer"}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={scopeDef.required}
                      onChange={() => toggle(scopeDef.scope, scopeDef.required)}
                      className="mt-0.5 size-4 shrink-0 accent-[var(--unify-primary)]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-medium text-white">
                          {scopeDef.label}
                        </span>
                        {scopeDef.required && (
                          <span className="rounded border border-white/12 bg-white/[0.06] px-1.5 py-px text-[10px] uppercase tracking-wide text-white/50">
                            Required
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block text-xs leading-snug text-white/50">
                        {scopeDef.reason}
                      </span>
                      <code className="mt-1 block font-mono text-[10px] text-[var(--unify-primary)]/70">
                        {scopeDef.scope}
                      </code>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {blocked.length > 0 && (
            <div className="mt-3 rounded-lg border border-white/[0.07] bg-white/[0.02] p-3">
              <p className="dash-label mb-1.5">
                Unavailable until our app is reviewed
              </p>
              <ul className="flex flex-col gap-1">
                {blocked.map((s) => (
                  <li key={s.scope} className="text-xs text-white/40">
                    {s.label}{" "}
                    <code className="font-mono text-[10px] text-white/30">
                      {s.scope}
                    </code>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 text-[11px] leading-snug text-white/35">
                These are not requested, because asking for an unapproved
                permission makes {definition.name} reject the whole
                authorization.
              </p>
            </div>
          )}

          <p className="mt-4 flex gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] p-3 text-xs leading-relaxed text-white/50">
            <ShieldCheck
              weight="fill"
              size={15}
              className="mt-px shrink-0 text-[var(--status-ok)]"
              aria-hidden="true"
            />
            <span>
              We never see your {definition.name} password — you sign in on
              their site. Unify never posts without your approval, and you can
              revoke access at any time from here or from {definition.name}.
            </span>
          </p>

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onCancel}
              className="dash-btn-ghost justify-center"
            >
              Cancel
            </button>
            {/*
              A real link, not an onClick handler: middle-click and
              right-click behave correctly, and there is no JS navigation
              to get wrong.
            */}
            <a href={href} className="dash-btn-primary justify-center">
              Continue to {definition.name}
              <ArrowSquareOut size={14} aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
