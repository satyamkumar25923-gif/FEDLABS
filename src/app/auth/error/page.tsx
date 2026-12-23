"use client";

import { useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { signOut } from "next-auth/react";

function AuthErrorContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const error = searchParams.get("error");

  useEffect(() => {
    // Clear session and redirect to signin
    signOut({ callbackUrl: "/auth/signin" });
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#101010] text-white">
      <div className="text-center">
        <h1 className="text-2xl font-bold mb-4">Authentication Error</h1>
        <p className="text-white/50 mb-6">
          {error ? `Error: ${error}` : "An authentication error occurred. Redirecting..."}
        </p>
      </div>
    </div>
  );
}

export default function AuthErrorPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#101010] text-white">Loading...</div>}>
      <AuthErrorContent />
    </Suspense>
  );
}