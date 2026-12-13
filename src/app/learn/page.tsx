"use client";

import { useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  GitBranch,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";

const USPS = [
  {
    id: "firewall",
    plainTitle: "AI can't add things your client never asked for",
    techName: "Assumption Firewall",
    what: "A deterministic code composer that builds the project brief ONLY from verified client quotes or client quiz answers.",
    why: "Normal AI chatbots silently invent login screens, admin dashboards, and payment gateways from industry templates, creating unpriced scope.",
    does: "Every emitted brief line must carry a valid sourceItemId. Unconfirmed fields print 'To be confirmed'.",
  },
  {
    id: "evidence",
    plainTitle: "Every confirmed item has verbatim proof",
    techName: "Evidence Lock",
    what: "A code verifier that checks every extracted claim against character offsets (or >= 0.92 fuzzy match) in the client's words.",
    why: "Proves what the client actually asked for during sign-off or disputes, rather than trusting AI memory.",
    does: "Drops fabricated quotes automatically and downgrades any 'Confirmed' item containing vague words like 'modern' or 'ASAP' to Unclear.",
  },
  {
    id: "quiz",
    plainTitle: "Adaptive quiz instead of a wall of generic forms",
    techName: "Decision-Driven Quiz Engine",
    what: "Generates up to 8 plain-language questions linked directly to missing or unclear decisions, with dynamic follow-up branching.",
    why: "Clients abandon 30-field intake forms. Asking only about real decisions keeps completion ~2 minutes.",
    does: "Branches on choices (e.g., UPI -> checkout vs after-order -> verification proof) and keeps 'Not sure' or skipped items open.",
  },
  {
    id: "hidden",
    plainTitle: "Spots hidden decisions inside simple words",
    techName: "Hidden Dependency Discovery",
    what: "Detects operational clusters behind phrases like 'delivery' or 'booking' and turns them into decisions to ask about.",
    why: "'Delivery' implies radius, fees, time slots, and partner vs in-house riders—never assume them silently.",
    does: "Surfaces hidden decision prompts strictly as open questions, never as assumed features.",
  },
  {
    id: "tension",
    plainTitle: "Catches contradictions before you quote",
    techName: "Tension Radar & Skeptic Critic",
    what: "Flags conflicting statements like 'simple MVP' paired with 6 enterprise features, or 'ASAP' paired with 'photos ready in 6 months'.",
    why: "Catching contradictions early prevents fixed-price builds from imploding mid-sprint.",
    does: "Critic can only downgrade confidence or raise tensions—never promote unverified claims.",
  },
  {
    id: "tripwire",
    plainTitle: "Protects your agreed scope after approval",
    techName: "Scope Guard & Tripwire",
    what: "Locks an immutable Approved Scope Baseline on client sign-off and classifies later client messages against it.",
    why: "Turns casual mid-project 'can you also add...' messages into polite, evidence-backed Change Requests.",
    does: "Shows affected dependencies and never silently overwrites the approved baseline.",
  },
];

export default function LearningCentrePage() {
  const [demoMode, setDemoMode] = useState<"briefready" | "normal">("briefready");
  const [deliveryBranch, setDeliveryBranch] = useState<"upi_after" | "upi_checkout" | "cod">("upi_after");

  return (
    <AppShell
      title="How it works"
      description="From the first message to a clear plan."
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "How it works" }]}
    >
      <section data-walk="learn" className="mb-6 grid gap-3 sm:grid-cols-2">{["Add the client’s message","Ask about missing details","Check the answers and map","Share the brief"].map((t,i)=><div className="rounded-xl border border-slate-200 bg-white p-5" key={t}><strong>{i+1}. {t}</strong><p className="mt-1 text-sm text-slate-600">{["Start a project and type or upload the request.","Copy the quiz link and send it to your client.","See what is clear and what to build first.","Review the plan together before starting work."][i]}</p></div>)}</section>
      <details><summary className="mb-4 cursor-pointer font-semibold text-indigo-800">See examples</summary>
      {/* Interactive Teaching Demo 1: Assumption Firewall */}
      <section className="mb-8 rounded-2xl border border-indigo-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-900">
              <BookOpen className="h-3 w-3" />
              Teaching Example (Not Live Analysis)
            </span>
            <h2 className="mt-1 text-lg font-bold text-slate-900">
              Normal AI vs BriefReady Assumption Firewall
            </h2>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setDemoMode("briefready")}
              className={`rounded-md px-3 py-1.5 ${
                demoMode === "briefready" ? "bg-white text-emerald-900 shadow-xs" : "text-slate-600"
              }`}
            >
              BriefReady Output
            </button>
            <button
              type="button"
              onClick={() => setDemoMode("normal")}
              className={`rounded-md px-3 py-1.5 ${
                demoMode === "normal" ? "bg-white text-rose-900 shadow-xs" : "text-slate-600"
              }`}
            >
              Normal AI Output
            </button>
          </div>
        </div>

        <p className="mt-3 text-xs text-slate-600">
          Prompt tested: <em>&ldquo;I need a modern website for my bakery. It should have delivery and booking. ASAP.&rdquo;</em>
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
            <div className="font-bold text-slate-900">
              {demoMode === "briefready"
                ? "Verified Scope (Only what client stated)"
                : "Hallucinated Scope (Guessed from bakery templates)"}
            </div>
            {demoMode === "briefready" ? (
              <ul className="mt-2 space-y-1.5 text-emerald-950">
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                  Bakery website [quote: &ldquo;website for my bakery&rdquo;]
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                  Delivery feature [quote: &ldquo;delivery&rdquo;]
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                  Booking feature [quote: &ldquo;booking&rdquo;]
                </li>
              </ul>
            ) : (
              <ul className="mt-2 space-y-1.5 text-rose-950">
                <li className="flex items-center gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-700" />
                  Customer account login &amp; order history (INVENTED)
                </li>
                <li className="flex items-center gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-700" />
                  Admin inventory &amp; baker dashboard (INVENTED)
                </li>
                <li className="flex items-center gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-700" />
                  Stripe card checkout + promo coupons (INVENTED)
                </li>
              </ul>
            )}
          </div>

          {/* Interactive Teaching Demo 2: Quiz Branching Simulator */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2.5">
            <div className="flex items-center gap-1.5 font-bold text-slate-900">
              <GitBranch className="h-3.5 w-3.5 text-indigo-700" />
              Interactive Quiz Branching Preview
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                ["upi_after", "UPI (Pay after order)"],
                ["upi_checkout", "Automatic Checkout"],
                ["cod", "Cash on Delivery (COD)"],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setDeliveryBranch(k as typeof deliveryBranch)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    deliveryBranch === k
                      ? "bg-[#1e3a5f] text-white"
                      : "border border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <p className="rounded-lg border border-slate-200 bg-white p-2.5 text-slate-700">
              {deliveryBranch === "upi_after" &&
                "Spawns: 'How will you verify UPI payment proof (screenshot upload, WhatsApp, or bank app check)?'"}
              {deliveryBranch === "upi_checkout" &&
                "Automatically SKIPS manual payment-proof questions because gateway webhooks verify checkout payments."}
              {deliveryBranch === "cod" &&
                "Spawns: 'Is Cash on Delivery available for all orders or only specific areas / order value caps?'"}
            </p>
          </div>
        </div>
      </section>

      {/* USP Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {USPS.map((u) => (
          <article key={u.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-2.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-indigo-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              {u.techName}
            </div>
            <h3 className="text-base font-bold text-slate-900">{u.plainTitle}</h3>
            <p className="text-xs text-slate-700">
              <strong>What it is:</strong> {u.what}
            </p>
            <p className="text-xs text-slate-600">
              <strong>Why you need it:</strong> {u.why}
            </p>
            <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-800">
              <strong>What BriefReady does:</strong> {u.does}
            </p>
          </article>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="text-sm font-semibold text-slate-900">
          Ready to see real benchmark numbers?
        </div>
        <div className="flex gap-2">
          <Link
            href="/proof"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
            Open Proof Center
          </Link>
          <Link
            href="/analysis/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1e3a5f] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162d4b]"
          >
            <Lock className="h-3.5 w-3.5" />
            Start Live Analysis
          </Link>
        </div>
      </div>
    </details></AppShell>
  );
}
