"use client";

import { AppShell } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";

export default function HelpPage() {
  return (
    <AppShell
      title="Help & Requirement Status Guide"
      description="Understand every requirement status, how Evidence Lock works, and how to run a smooth client confirmation workflow."
      breadcrumbs={[{ label: "Home", href: "/" }, { label: "Help" }]}
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <h2 className="text-base font-bold text-slate-900">Requirement Statuses</h2>
          <p className="text-xs text-slate-600">
            Every status uses an icon, text label, and color—never color alone. Click &ldquo;Why?&rdquo; anywhere in the app to inspect the reason.
          </p>
          <div className="space-y-3 text-xs">
            {(
              [
                ["confirmed", "Explicitly stated by the client or answered in the client quiz."],
                ["unclear", "Stated with a real quote, but uses subjective or ambiguous words."],
                ["missing", "Not provided yet. No fabricated quotes allowed."],
                ["inferred", "Possible interpretation only; never enters the approved brief."],
                ["conflict", "Contradicts another statement or answer; must be resolved by the client."],
                ["proposed", "Suggested by owner/AI and awaiting explicit approval."],
                ["approved", "Locked inside an immutable client-approved Scope Baseline."],
                ["rejected", "Explicitly declined or deferred out of v1."],
              ] as const
            ).map(([status, desc]) => (
              <div key={status} className="flex items-start justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3">
                <StatusBadge status={status} />
                <p className="flex-1 text-slate-700">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4 text-xs leading-relaxed text-slate-700">
          <h2 className="text-base font-bold text-slate-900">End-to-End Owner Workflow</h2>
          <ol className="list-decimal space-y-2.5 pl-4">
            <li>
              <strong>Create Analysis:</strong> Paste a client email/WhatsApp thread, inspect the Privacy Shield masked preview, and run the pipeline. Upload DOCX/TXT/PDF or consented media inside the project.
            </li>
            <li>
              <strong>Review &amp; Decision Map:</strong> Inspect highlighted quotes, check why the project isn&apos;t ready yet, and view hidden operational decisions (e.g. delivery zones or booking rules).
            </li>
            <li>
              <strong>Publish Client Quiz Link:</strong> Open <em>Quiz &amp; Client Link</em>, customize or select questions, and publish a unique `/c/token` link. Clients answer one question at a time on mobile and approve final scope.
            </li>
            <li>
              <strong>Export &amp; Protect Scope:</strong> Download Client-Friendly or Developer-Ready PDFs and Understanding Passports, and classify any later client message with the Scope-Creep Tripwire.
            </li>
          </ol>
        </section>
      </div>
    </AppShell>
  );
}
