import {Suspense} from "react";
import type { Metadata } from "next";
import Walk from "@/components/Walk";
import "./globals.css";

export const metadata: Metadata = {
  title: "BriefReady — Client discovery and scope approval",
  description: "Turn a client message into targeted questions, a shared brief and a record of approved changes.",
};

export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) {
  return <html lang="en">
    <body className="min-h-screen antialiased">
      <Suspense fallback={<p role="status" className="p-6">Loading BriefReady…</p>}>{children}<Walk/></Suspense>
    </body>
  </html>;
}
