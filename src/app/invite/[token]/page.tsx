"use client";

import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import {
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  MailCheck,
  RotateCw,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { UnifyLogo } from "@/components/brand/UnifyLogo";
import { cn, getStatusColor } from "@/lib/utils";

interface InvitationData {
  id: string;
  email: string;
  maskedEmail: string;
  recipientName?: string | null;
  message?: string | null;
  role: string;
  permissions: Record<string, unknown>;
  permissionLabels?: string[];
  workspace: { id: string; name: string; slug: string };
  sender: { id: string; name: string | null; email: string; image: string | null };
  expiresAt: string;
  otpVerified: boolean;
  otpVerifiedAt?: string | null;
  otpExpiresAt?: string | null;
  resendAvailableAt?: string | null;
  otpRemainingAttempts?: number;
}

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function InvitePage() {
  const params = useParams();
  const router = useRouter();
  const token = params.token as string;
  const { data: session, status: sessionStatus } = useSession();

  const [invitation, setInvitation] = useState<InvitationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rejected, setRejected] = useState(false);
  const [actionLoading, setActionLoading] = useState<"accept" | "reject" | null>(null);

  // OTP state
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpSuccess, setOtpSuccess] = useState<string | null>(null);
  const [otpSecondsLeft, setOtpSecondsLeft] = useState<number>(0);
  const [cooldownSecondsLeft, setCooldownSecondsLeft] = useState<number>(0);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    async function fetchInvitation() {
      try {
        const res = await fetch(`/api/invitations/${token}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to fetch invitation");
        }
        setInvitation(data);
        if (data.otpVerified) {
          setOtpSuccess("Your email has been verified.");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load invitation");
      } finally {
        setLoading(false);
      }
    }
    fetchInvitation();
  }, [token]);

  // Live 1-second timer for OTP expiration & resend cooldown
  useEffect(() => {
    if (!invitation) return;

    const computeTimers = () => {
      const now = Date.now();
      if (invitation.otpExpiresAt) {
        const expMs = new Date(invitation.otpExpiresAt).getTime();
        setOtpSecondsLeft(Math.max(0, Math.ceil((expMs - now) / 1000)));
      } else {
        setOtpSecondsLeft(0);
      }
      if (invitation.resendAvailableAt) {
        const cdMs = new Date(invitation.resendAvailableAt).getTime();
        setCooldownSecondsLeft(Math.max(0, Math.ceil((cdMs - now) / 1000)));
      } else {
        setCooldownSecondsLeft(0);
      }
    };

    computeTimers();
    const timer = setInterval(computeTimers, 1000);
    return () => clearInterval(timer);
  }, [invitation]);

  const handleDigitChange = (index: number, rawValue: string) => {
    const cleaned = rawValue.replace(/\D/g, "");
    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      if (otpError) setOtpError(null);
      return;
    }

    if (cleaned.length > 1) {
      const slice = cleaned.slice(0, 6).split("");
      setDigits((prev) => {
        const next = [...prev];
        for (let i = 0; i < 6; i++) {
          next[i] = slice[i] || "";
        }
        return next;
      });
      const focusIdx = Math.min(slice.length, 5);
      inputRefs.current[focusIdx]?.focus();
      if (otpError) setOtpError(null);
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });
    if (otpError) setOtpError(null);

    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      e.preventDefault();
      setDigits((prev) => {
        const next = [...prev];
        next[index - 1] = "";
        return next;
      });
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < 5) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const chars = pasted.split("");
    setDigits(() => Array.from({ length: 6 }, (_, i) => chars[i] || ""));
    if (otpError) setOtpError(null);
    const focusIdx = Math.min(Math.max(chars.length - 1, 0), 5);
    inputRefs.current[focusIdx]?.focus();
  };

  const otpCode = digits.join("");
  const isOtpComplete = otpCode.length === 6 && /^\d{6}$/.test(otpCode);

  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!invitation || !isOtpComplete || verifyLoading) return;

    setOtpError(null);
    setOtpSuccess(null);
    setVerifyLoading(true);
    try {
      const res = await fetch("/api/invitations/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, otp: otpCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Invalid verification code");
      }

      setOtpSuccess(data.message || "Email verified! You can now sign in or join your team.");
      setInvitation((prev) =>
        prev
          ? {
              ...prev,
              otpVerified: true,
              otpVerifiedAt: new Date().toISOString(),
            }
          : prev
      );
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : "Failed to verify code");
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!invitation || resendLoading || cooldownSecondsLeft > 0) return;

    setOtpError(null);
    setOtpSuccess(null);
    setResendLoading(true);
    try {
      const res = await fetch("/api/invitations/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to resend verification code");
      }

      setDigits(["", "", "", "", "", ""]);
      setInvitation((prev) =>
        prev
          ? {
              ...prev,
              otpExpiresAt: data.otpExpiresAt,
              resendAvailableAt: data.resendAvailableAt,
            }
          : prev
      );
      setOtpSuccess(
        `A new 6-digit verification code has been emailed to ${data.maskedEmail || invitation.maskedEmail}.`
      );
      inputRefs.current[0]?.focus();
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : "Failed to resend code");
    } finally {
      setResendLoading(false);
    }
  };

  const handleAction = async (action: "accept" | "reject") => {
    if (!invitation) return;
    setError(null);
    setActionLoading(action);
    try {
      const res = await fetch(`/api/invitations/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.requiresOtp) {
          setInvitation((prev) => (prev ? { ...prev, otpVerified: false } : prev));
        }
        throw new Error(data.error || "Failed to process invitation");
      }
      if (data.success && action === "accept") {
        router.push(`/dashboard/${data.workspace.id}`);
        router.refresh();
      } else if (data.success && action === "reject") {
        setRejected(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process invitation");
    } finally {
      setActionLoading(null);
    }
  };

  if (loading) {
    return (
      <div className="prototype-canvas min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-accent-orange border-t-transparent" />
      </div>
    );
  }

  if (rejected) {
    return (
      <div className="prototype-canvas min-h-screen flex items-center justify-center px-4">
        <Card className="w-full max-w-md bg-surface border-white/10">
          <CardContent className="pt-6 text-center space-y-4">
            <UnifyLogo size={48} className="mx-auto" />
            <CardTitle className="font-display text-2xl">Invitation Declined</CardTitle>
            <CardDescription>
              You have declined the invitation to join{" "}
              <span className="text-white font-medium">{invitation?.workspace.name}</span>.
            </CardDescription>
            <Button variant="outline" className="w-full" onClick={() => router.push("/dashboard")}>
              Go to Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error && !invitation) {
    return (
      <div className="prototype-canvas min-h-screen flex items-center justify-center px-4">
        <Card className="w-full max-w-md bg-surface border-white/10">
          <CardContent className="pt-6">
            <div className="text-center space-y-3">
              <UnifyLogo size={48} className="mx-auto mb-2" />
              <CardTitle className="font-display text-2xl">Invitation Unavailable</CardTitle>
              <CardDescription>{error}</CardDescription>
              <Button
                variant="outline"
                className="mt-4 w-full"
                onClick={() => router.push("/auth/signin")}
              >
                Go to Sign In
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!invitation) return null;

  const isExpired = new Date(invitation.expiresAt) <= new Date();
  const callbackPath = `/invite/${token}`;
  const encodedCallback = encodeURIComponent(callbackPath);
  const encodedEmail = encodeURIComponent(invitation.email);
  const sessionEmail = session?.user?.email?.toLowerCase() || null;
  const targetEmail = invitation.email.toLowerCase();
  const isAuthenticated = sessionStatus === "authenticated" && !!sessionEmail;
  const isEmailMatch = isAuthenticated && sessionEmail === targetEmail;
  const isOtpExpired = !invitation.otpExpiresAt || otpSecondsLeft <= 0;

  // Dedicated Step 1: Email OTP Verification Screen
  if (!invitation.otpVerified) {
    return (
      <div className="prototype-canvas min-h-screen flex items-center justify-center px-4 py-10">
        <Card className="w-full max-w-md bg-surface border-white/10 shadow-2xl">
          <CardHeader className="text-center space-y-2">
            <UnifyLogo size={48} className="mx-auto mb-2" />
            <div className="inline-flex items-center justify-center gap-1.5 mx-auto rounded-full border border-accent-orange/30 bg-accent-orange/10 px-3 py-1 text-xs font-medium text-accent-orange">
              <MailCheck className="h-3.5 w-3.5" />
              <span>Team Invitation Security Check</span>
            </div>
            <CardTitle className="font-display text-2xl pt-1">Verify Your Email</CardTitle>
            <CardDescription className="text-white/65">
              We&apos;ve sent a 6-digit verification code to your registered email address.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 text-center space-y-1">
              <p className="text-xs text-white/50">Verification email sent to</p>
              <p className="font-mono text-sm font-semibold text-white">
                {invitation.maskedEmail || invitation.email}
              </p>
              <p className="text-xs text-white/50">
                Joining{" "}
                <span className="text-white/80 font-medium">{invitation.workspace.name}</span> as{" "}
                <span className="text-accent-orange font-medium">
                  {invitation.role.replace(/_/g, " ")}
                </span>
              </p>
            </div>

            {isExpired ? (
              <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/10 p-3.5 text-sm text-yellow-200 text-center">
                This invitation has expired. Ask a workspace admin to resend your invitation.
              </div>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-5">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/60 font-medium">Enter 6-digit code</span>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 font-mono",
                        isOtpExpired ? "text-red-400" : "text-white/70"
                      )}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      {isOtpExpired
                        ? "Code expired"
                        : `Expires in ${formatCountdown(otpSecondsLeft)}`}
                    </span>
                  </div>

                  <div
                    className="grid grid-cols-6 gap-2 sm:gap-2.5"
                    role="group"
                    aria-label="6-digit verification code"
                  >
                    {digits.map((digit, index) => (
                      <input
                        key={index}
                        ref={(el) => {
                          inputRefs.current[index] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        autoComplete={index === 0 ? "one-time-code" : "off"}
                        maxLength={6}
                        aria-label={`Digit ${index + 1}`}
                        value={digit}
                        disabled={verifyLoading || resendLoading}
                        onChange={(e) => handleDigitChange(index, e.target.value)}
                        onKeyDown={(e) => handleDigitKeyDown(index, e)}
                        onPaste={handleDigitPaste}
                        onFocus={(e) => e.target.select()}
                        className={cn(
                          "h-12 sm:h-14 w-full rounded-xl border bg-black/40 text-center font-mono text-xl sm:text-2xl font-bold text-white transition-all",
                          "focus:outline-none focus:ring-2 focus:ring-accent-orange focus:border-accent-orange",
                          "disabled:opacity-50",
                          otpError
                            ? "border-red-500/50"
                            : digit
                              ? "border-accent-orange/60"
                              : "border-white/15"
                        )}
                      />
                    ))}
                  </div>
                </div>

                {otpError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-red-300"
                  >
                    {otpError}
                  </div>
                )}

                {otpSuccess && (
                  <div
                    role="status"
                    className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-emerald-300"
                  >
                    {otpSuccess}
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  disabled={!isOtpComplete || verifyLoading || isOtpExpired}
                >
                  {verifyLoading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Verifying OTP...
                    </>
                  ) : (
                    "Verify OTP"
                  )}
                </Button>

                <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                  <span className="text-white/50">Didn&apos;t receive the code?</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleResendOtp}
                    disabled={resendLoading || cooldownSecondsLeft > 0 || verifyLoading}
                    className="h-auto px-2 py-1 text-accent-orange hover:text-accent-orange/80 hover:bg-accent-orange/10"
                  >
                    {resendLoading ? (
                      <>
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        Sending...
                      </>
                    ) : cooldownSecondsLeft > 0 ? (
                      `Resend OTP (${cooldownSecondsLeft}s)`
                    ) : (
                      <>
                        <RotateCw className="mr-1.5 h-3.5 w-3.5" />
                        Resend OTP
                      </>
                    )}
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // Step 2: Verified Email -> Sign In / Register -> Accept & Join Workspace
  return (
    <div className="prototype-canvas min-h-screen flex items-center justify-center px-4 py-12">
      <Card className="w-full max-w-lg bg-surface border-white/10 shadow-2xl">
        <CardHeader className="text-center">
          <UnifyLogo size={48} className="mx-auto mb-4" />
          <div className="inline-flex items-center justify-center gap-1.5 mx-auto mb-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Email Verified</span>
          </div>
          <CardTitle className="font-display text-2xl">Workspace Invitation</CardTitle>
          <CardDescription>
            {invitation.recipientName
              ? `Hi ${invitation.recipientName}, your email is verified and your invite is ready`
              : "Your email is verified and your team invitation is ready"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {otpSuccess && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-emerald-200">
              {otpSuccess}
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-black/25 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-white/50">Workspace</span>
              <span className="font-semibold text-white">{invitation.workspace.name}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-white/50">Invited by</span>
              <span className="font-medium text-white">
                {invitation.sender.name || invitation.sender.email}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-white/50">Verified email</span>
              <span className="text-sm text-white/80">{invitation.email}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-white/50">Assigned role</span>
              <Badge variant="outline" className={getStatusColor(invitation.role)}>
                {invitation.role.replace(/_/g, " ")}
              </Badge>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-white/50">Expires</span>
              <span className="text-sm text-white/80">
                {new Date(invitation.expiresAt).toLocaleString()}
              </span>
            </div>
          </div>

          {invitation.message && (
            <div className="rounded-xl border-l-2 border-accent-orange bg-white/[0.03] px-4 py-3 text-sm text-white/80 italic">
              &ldquo;{invitation.message}&rdquo;
            </div>
          )}

          {invitation.permissionLabels && invitation.permissionLabels.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/50">
                <ShieldCheck className="h-3.5 w-3.5 text-accent-orange" />
                Included Permissions
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-white/70">
                {invitation.permissionLabels.map((label) => (
                  <li key={label} className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-accent-orange shrink-0" />
                    <span>{label}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {isExpired && (
            <div className="text-sm text-yellow-300 bg-yellow-500/10 border border-yellow-500/20 p-3 rounded-lg">
              This invitation has expired. Ask a workspace admin to resend a fresh invitation link.
            </div>
          )}

          {error && (
            <div className="text-sm text-red-300 bg-red-500/10 border border-red-500/20 p-3 rounded-lg">
              {error}
            </div>
          )}

          {sessionStatus === "loading" ? (
            <div className="flex items-center justify-center py-3 text-sm text-white/60">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Checking your session...
            </div>
          ) : !isAuthenticated ? (
            <div className="space-y-3 pt-1">
              <div className="rounded-lg border border-white/10 bg-white/[0.03] p-3 text-xs text-white/70">
                Sign in or create an account with{" "}
                <span className="font-semibold text-white">{invitation.email}</span> to enter{" "}
                <span className="font-semibold text-white">{invitation.workspace.name}</span>.
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <Button asChild className="flex-1">
                  <Link href={`/auth/signin?callbackUrl=${encodedCallback}&email=${encodedEmail}`}>
                    Sign In to Join Team
                  </Link>
                </Button>
                <Button asChild variant="outline" className="flex-1">
                  <Link href={`/auth/signup?callbackUrl=${encodedCallback}&email=${encodedEmail}`}>
                    Create Account
                  </Link>
                </Button>
              </div>
            </div>
          ) : !isEmailMatch ? (
            <div className="space-y-3 pt-1">
              <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/10 p-3 text-xs text-yellow-200">
                You are signed in as <span className="font-semibold">{session?.user?.email}</span>,
                but this invitation is verified for{" "}
                <span className="font-semibold">{invitation.email}</span>.
              </div>
              <Button
                variant="outline"
                className="w-full"
                onClick={() =>
                  signOut({
                    callbackUrl: `/auth/signin?callbackUrl=${encodedCallback}&email=${encodedEmail}`,
                  })
                }
              >
                <LogOut className="mr-2 h-4 w-4" />
                Sign Out &amp; Switch Account
              </Button>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => handleAction("reject")}
                disabled={actionLoading !== null || isExpired}
              >
                {actionLoading === "reject" ? "Rejecting..." : "Reject"}
              </Button>
              <Button
                className="flex-1"
                onClick={() => handleAction("accept")}
                disabled={actionLoading !== null || isExpired}
              >
                {actionLoading === "accept" ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Joining Team...
                  </>
                ) : (
                  "Accept & Join Workspace"
                )}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
