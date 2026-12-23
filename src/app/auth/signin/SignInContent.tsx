"use client";

import { useEffect, useRef, useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { UnifyLogo } from "@/components/brand/UnifyLogo";
import { cn } from "@/lib/utils";
import { KeyRound, Loader2, Mail, ArrowLeft, CheckCircle2 } from "lucide-react";

interface SignInContentProps {
  oauthProviders?: {
    google: boolean;
    github: boolean;
  };
}

export function SignInContent({ oauthProviders }: SignInContentProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawCallback = searchParams.get("callbackUrl") || "/dashboard";
  const callbackUrl = rawCallback.startsWith("/") ? rawCallback : "/dashboard";
  const urlError = searchParams.get("error");
  const urlEmail = searchParams.get("email") || "";
  const urlToken = searchParams.get("token") || "";
  const initialMode = searchParams.get("mode") === "code" || Boolean(urlToken) ? "code" : "password";

  const [mode, setMode] = useState<"password" | "code">(initialMode);
  const [email, setEmail] = useState(urlEmail);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [infoMessage, setInfoMessage] = useState("");

  // Guard single-use magic-link consumption under React Strict Mode.
  const tokenHandledRef = useRef(false);

  useEffect(() => {
    if (!urlToken || !urlEmail || tokenHandledRef.current) return;
    tokenHandledRef.current = true;
    setIsLoading(true);
    setInfoMessage(`Verifying sign-in link for ${urlEmail}...`);

    signIn("email-otp", {
      email: urlEmail,
      token: urlToken,
      redirect: false,
      callbackUrl,
    })
      .then((result) => {
        if (result?.error) {
          setInfoMessage("");
          setErrorMessage(result.error);
          setIsLoading(false);
        } else if (result?.ok) {
          router.push(callbackUrl);
          router.refresh();
        }
      })
      .catch(() => {
        setInfoMessage("");
        setErrorMessage("Could not verify sign-in link. Request a new code below.");
        setIsLoading(false);
      });
  }, [urlEmail, urlToken, callbackUrl, router]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage("");
    setInfoMessage("");

    const result = await signIn("credentials", {
      email: email.trim().toLowerCase(),
      password,
      redirect: false,
      callbackUrl,
    });

    if (result?.error) {
      setErrorMessage(
        result.error === "CredentialsSignin" ? "Invalid email or password" : result.error
      );
      setIsLoading(false);
    } else if (result?.ok) {
      router.push(callbackUrl);
      router.refresh();
    }
  };

  const handleSendCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setErrorMessage("Please enter your email address");
      return;
    }

    setIsLoading(true);
    setErrorMessage("");
    setInfoMessage("");
    try {
      const res = await fetch("/api/auth/email-signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed, callbackUrl }),
      });
      const data = await res.json();
      if (!res.ok || !data.sent) {
        throw new Error(data.error || "Failed to send sign-in code");
      }
      setEmail(trimmed);
      setCodeSent(true);
      setInfoMessage(`We sent a 6-digit verification code and sign-in link to ${trimmed}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to send sign-in code");
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage("");

    const result = await signIn("email-otp", {
      email: email.trim().toLowerCase(),
      code: code.trim(),
      redirect: false,
      callbackUrl,
    });

    if (result?.error) {
      setErrorMessage(result.error);
      setIsLoading(false);
    } else if (result?.ok) {
      router.push(callbackUrl);
      router.refresh();
    }
  };

  const signupHref =
    callbackUrl && callbackUrl !== "/dashboard"
      ? `/auth/signup?callbackUrl=${encodeURIComponent(callbackUrl)}`
      : "/auth/signup";

  const hasOAuth = Boolean(oauthProviders?.google || oauthProviders?.github);

  return (
    <div className="min-h-screen flex items-center justify-center prototype-canvas px-4 py-8">
      <Card className="w-full max-w-md bg-surface border-border-glass shadow-2xl">
        <CardHeader className="text-center">
          <UnifyLogo size={48} className="mx-auto mb-4" />
          <CardTitle className="text-2xl">Welcome to Unify</CardTitle>
          <CardDescription>Sign in with your email address to access your workspace</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Method Tabs */}
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface-elevated p-1 border border-border-glass">
            <button
              type="button"
              onClick={() => {
                setMode("password");
                setErrorMessage("");
              }}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-md py-2 text-xs sm:text-sm font-medium transition-colors",
                mode === "password"
                  ? "bg-white/10 text-white"
                  : "text-white/50 hover:text-white"
              )}
            >
              <KeyRound className="h-3.5 w-3.5" />
              Password
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("code");
                setErrorMessage("");
              }}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-md py-2 text-xs sm:text-sm font-medium transition-colors",
                mode === "code"
                  ? "bg-white/10 text-white"
                  : "text-white/50 hover:text-white"
              )}
            >
              <Mail className="h-3.5 w-3.5" />
              Email Code
            </button>
          </div>

          {urlError && (
            <div className="p-3 rounded-lg bg-red-500/20 border border-red-500/30 text-red-400 text-sm">
              {urlError === "CredentialsSignin" ? "Invalid email or password" : urlError}
            </div>
          )}
          {errorMessage && (
            <div className="p-3 rounded-lg bg-red-500/20 border border-red-500/30 text-red-400 text-sm">
              {errorMessage}
            </div>
          )}
          {infoMessage && (
            <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-sm flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{infoMessage}</span>
            </div>
          )}

          {mode === "password" ? (
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <Label htmlFor="email">Email address</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@yourdomain.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={isLoading}
                  className="mt-1"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    href="/auth/forgot-password"
                    className="text-sm text-accent-orange hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={isLoading}
                  className="mt-1"
                />
              </div>
              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  "Sign in"
                )}
              </Button>
            </form>
          ) : !codeSent ? (
            <form onSubmit={handleSendCode} className="space-y-4">
              <div>
                <Label htmlFor="code-email">Email address</Label>
                <Input
                  id="code-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@yourdomain.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={isLoading}
                  className="mt-1"
                />
                <p className="text-xs text-white/45 mt-1.5">
                  We&apos;ll send a 6-digit code and one-click sign-in link to your inbox—no password needed.
                </p>
              </div>
              <Button type="submit" className="w-full" disabled={isLoading || !email.trim()}>
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Sending code...
                  </>
                ) : (
                  <>
                    <Mail className="mr-2 h-4 w-4" />
                    Send Sign-In Code
                  </>
                )}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerifyCode} className="space-y-4">
              <div>
                <Label htmlFor="otp-code">6-digit verification code</Label>
                <Input
                  id="otp-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  required
                  disabled={isLoading}
                  className="mt-1 text-center text-lg tracking-[0.4em] font-mono"
                />
              </div>
              <Button type="submit" className="w-full" disabled={isLoading || code.length !== 6}>
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  "Verify & Sign in"
                )}
              </Button>
              <div className="flex items-center justify-between text-xs text-white/50 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setCodeSent(false);
                    setCode("");
                    setInfoMessage("");
                    setErrorMessage("");
                  }}
                  className="inline-flex items-center gap-1 hover:text-white"
                >
                  <ArrowLeft className="h-3 w-3" />
                  Use another email
                </button>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleSendCode()}
                  className="text-accent-orange hover:underline"
                >
                  Resend code
                </button>
              </div>
            </form>
          )}

          {hasOAuth && (
            <div className="space-y-3 pt-2">
              <div className="relative flex items-center justify-center">
                <span className="border-t border-white/10 w-full" />
                <span className="bg-[#181818] px-3 text-xs uppercase text-white/40 shrink-0">
                  Or continue with
                </span>
                <span className="border-t border-white/10 w-full" />
              </div>
              <div className="grid gap-2">
                {oauthProviders?.google && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={isLoading}
                    onClick={() => signIn("google", { callbackUrl })}
                  >
                    Continue with Google
                  </Button>
                )}
                {oauthProviders?.github && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={isLoading}
                    onClick={() => signIn("github", { callbackUrl })}
                  >
                    Continue with GitHub
                  </Button>
                )}
              </div>
            </div>
          )}
        </CardContent>
        <CardFooter className="flex flex-col items-center gap-3">
          <p className="text-white/50 text-sm">
            Don&apos;t have an account?{" "}
            <Link href={signupHref} className="text-accent-orange hover:underline">
              Create account with email
            </Link>
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}
