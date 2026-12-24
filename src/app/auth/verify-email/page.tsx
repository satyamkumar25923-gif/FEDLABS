"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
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

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [status, setStatus] = useState<"idle" | "verifying" | "verified" | "error">(
    token ? "verifying" : "idle"
  );
  const [message, setMessage] = useState("");
  const [resendEmail, setResendEmail] = useState("");
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (res.ok && data.verified) {
          setStatus("verified");
          setMessage(`Email ${data.email} has been verified.`);
        } else {
          setStatus("error");
          setMessage(data.error || "Verification link is invalid or expired.");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatus("error");
          setMessage("Failed to verify email. Please try again.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    setResending(true);
    setMessage("");
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: resendEmail }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to resend verification email");
      setMessage(data.message || "Verification email sent.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to resend");
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#101010] px-4">
      <Card className="w-full max-w-md bg-[#181818] border-white/10">
        <CardHeader className="text-center">
          <UnifyLogo size={48} className="mx-auto mb-4" />
          <CardTitle className="text-2xl">Email Verification</CardTitle>
          <CardDescription>
            {status === "verifying"
              ? "Verifying your email address..."
              : status === "verified"
                ? "Your email is verified"
                : "Confirm or resend your verification email"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {status === "verified" && (
            <div className="p-3 rounded-lg bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-sm">
              {message}
            </div>
          )}
          {status === "error" && (
            <div className="p-3 rounded-lg bg-red-500/20 border border-red-500/30 text-red-400 text-sm">
              {message}
            </div>
          )}
          {status === "idle" && message && (
            <div className="p-3 rounded-lg bg-white/10 border border-white/10 text-white/80 text-sm">
              {message}
            </div>
          )}

          {status !== "verified" && (
            <form onSubmit={handleResend} className="space-y-3 pt-2">
              <div>
                <Label htmlFor="resend-email">Resend verification link</Label>
                <Input
                  id="resend-email"
                  type="email"
                  placeholder="you@example.com"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                  required
                  disabled={resending}
                  className="mt-1"
                />
              </div>
              <Button type="submit" variant="outline" className="w-full" disabled={resending}>
                {resending ? "Sending..." : "Send Verification Email"}
              </Button>
            </form>
          )}
        </CardContent>
        <CardFooter className="flex justify-center">
          <Button asChild className="w-full">
            <Link href="/auth/signin">Continue to Sign In</Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#101010]" />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
