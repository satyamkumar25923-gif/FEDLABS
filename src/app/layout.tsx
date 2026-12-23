import type { Metadata } from "next";
import { SessionProviderWrapper } from "@/components/providers/SessionProviderWrapper";
import "./globals.css";
export const metadata: Metadata = {
  title: "FED Labs | Unify - AI Marketing Agents for Founders",
  description:
    "Unify by FED Labs - unified AI agents for founder marketing. Connect Reddit, X, and team accounts. Built by FED Engineering.",
  keywords: [
    "FED Labs",
    "FED Society",
    "startup intelligence",
    "founder operating system",
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full">
      <body className="flex min-h-full flex-col bg-page-bg text-text-primary font-sans antialiased">
        <SessionProviderWrapper>{children}</SessionProviderWrapper>
      </body>
    </html>
  );
}
