"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FileText,
  Gauge,
  GitCompare,
  HelpCircle,
  Lock,
  Network,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const sections = [
  {
    path: "",
    label: "Requirements",
    Icon: ShieldCheck,
    hint: "Check the message and add any files.",
    next: "questions",
  },
  {
    path: "readiness",
    label: "Clarity score",
    Icon: Gauge,
    hint: "See which details still need an answer.",
    next: "questions",
  },
  {
    path: "intelligence",
    label: "Project map",
    Icon: Network,
    hint: "See what depends on each choice.",
    next: "questions",
  },
  {
    path: "questions",
    label: "Quiz & Client Link",
    Icon: HelpCircle,
    hint: "Pick questions, then share the link or QR code.",
    next: "brief",
  },
  {
    path: "brief",
    label: "Project brief",
    Icon: FileText,
    hint: "Check the answers and download the brief.",
    next: "scope",
  },
  {
    path: "versions",
    label: "Replies & history",
    Icon: GitCompare,
    hint: "Add a reply and see what changed.",
    next: "brief",
  },
  {
    path: "scope",
    label: "Scope Guard",
    Icon: Lock,
    hint: "Review new requests after approval.",
    next: "passport",
  },
  {
    path: "passport",
    label: "Summary",
    Icon: Sparkles,
    hint: "Share a one-page summary.",
    next: "brief",
  },
] as const;

export function ProjectTabs({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const root = `/projects/${encodeURIComponent(projectId)}`;
  const tabs = sections.map((section) => ({
    ...section,
    href: section.path ? `${root}/${section.path}` : root,
  }));
  const current = tabs.find((tab) => tab.href === pathname);
  const next = tabs.find((tab) => tab.path === current?.next);
  return (
    <>
      {current && next && (
        <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-50 px-4 py-3 text-sm text-indigo-950">
          <span>{current.hint}</span>
          <Link className="font-semibold underline" href={next.href}>
            Next · {next.label} →
          </Link>
        </div>
      )}
      <nav
        aria-label="Project sections"
        className="no-print mb-6 flex gap-1 overflow-x-auto border-b border-slate-200 pb-px"
      >
        {tabs.map(({ label, href, Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                active
                  ? "border-[#095744] text-[#095744]"
                  : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
