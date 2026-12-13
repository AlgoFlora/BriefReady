import Walk from "@/components/Walk"
import {Suspense} from "react";import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BriefReady — Evidence-Locked Client Discovery & Scope Protection",
  description:
    "From messy client conversations to a verified, client-approved project brief, without inventing a single requirement.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased"><Suspense fallback={<p>Loading BriefReady…</p>}>{children}<Walk/></Suspense></body>
    </html>
  );
}

