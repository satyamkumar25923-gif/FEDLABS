import { Suspense } from "react";
import { SignInContent } from "./SignInContent";

export default function SignInPage() {
  const oauthProviders = {
    google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    github: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
  };

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#101010]">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-accent-orange border-t-transparent" />
        </div>
      }
    >
      <SignInContent oauthProviders={oauthProviders} />
    </Suspense>
  );
}
