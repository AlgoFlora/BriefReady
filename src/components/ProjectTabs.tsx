"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FileText,
  Gauge,
  GitBranch,
  GitCompare,
  HelpCircle,
  Lock,
  Network,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

export function ProjectTabs({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const tabs = [
    { label: "Requirements", href: `/projects/${projectId}`, Icon: ShieldCheck },
    { label: "Clarity score", href: `/projects/${projectId}/readiness`, Icon: Gauge },
    { label: "Project map", href: `/projects/${projectId}/intelligence`, Icon: Network },
    { label: "Quiz & Client Link", href: `/projects/${projectId}/questions`, Icon: HelpCircle },
    { label: "Project brief", href: `/projects/${projectId}/brief`, Icon: FileText },
    { label: "Replies & history", href: `/projects/${projectId}/versions`, Icon: GitCompare },
    { label: "Scope Guard", href: `/projects/${projectId}/scope`, Icon: Lock },
    { label: "Summary", href: `/projects/${projectId}/passport`, Icon: Sparkles },
  ];

  return (
    <>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-50 px-4 py-3 text-sm text-indigo-950">{["1 · Check the message and add any files.","See which details still need an answer.","See what depends on each choice.","2 · Pick questions, then send the link or QR code.","3 · Check the answers and download the brief.","Add a reply and see what changed.","4 · Review new requests after approval.","Share a one-page summary."][tabs.findIndex(t=>t.href===pathname)]}<Link className="font-semibold underline" href={tabs[[3,3,3,4,6,4,7,4][tabs.findIndex(t=>t.href===pathname)]??0].href}>Next step →</Link></div>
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
                ? "border-[#1e3a5f] text-[#1e3a5f]"
                : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900"
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav></>
  );
}
