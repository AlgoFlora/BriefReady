"use client";

import { Brand } from "./Brand";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  Compass,
  FilePlus2,
  FlaskConical,
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  Menu,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";

export function AppShell({
  children,
  title,
  description,
  breadcrumbs,
}: {
  children: React.ReactNode;
  title?: string;
  description?: string;
  breadcrumbs?: Array<{ label: string; href?: string }>;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const toggle = useRef<HTMLButtonElement>(null);
  const firstLink = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (!sidebarOpen) return;
    firstLink.current?.focus();
    const wide = window.matchMedia?.("(min-width: 48rem)");
    function resetMenu() {
      if (wide?.matches) setSidebarOpen(false);
    }
    wide?.addEventListener("change", resetMenu);
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        setSidebarOpen(false);
        toggle.current?.focus();
      }
    }
    document.addEventListener("keydown", dismiss);
    return () => {
      wide?.removeEventListener("change", resetMenu);
      document.removeEventListener("keydown", dismiss);
    };
  }, [sidebarOpen]);
  const navItems = [
    { label: "Dashboard", href: "/dashboard", Icon: LayoutDashboard },
    { label: "Projects", href: "/projects", Icon: FolderKanban },
    { label: "Quiz sandbox", href: "/quick", Icon: Sparkles },
    { label: "How it works", href: "/learn", Icon: BookOpen },
    { label: "Settings", href: "/settings", Icon: Settings },
    { label: "Quality checks", href: "/proof", Icon: FlaskConical },
    { label: "Help", href: "/help", Icon: HelpCircle },
  ];

  return (
    <div className="workspace min-h-screen text-slate-900">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-white focus:p-3"
      >
        Skip to content
      </a>
      <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4">
        <button
          type="button"
          onClick={() => setSidebarOpen((v) => !v)}
          aria-label="Toggle navigation menu"
          ref={toggle}
          aria-controls="sidebar"
          aria-expanded={sidebarOpen}
          className="grid place-items-center rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100 md:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <Link href="/" aria-label="BriefReady home" className="flex shrink-0 items-center md:w-56">
          <Brand />
        </Link>
        <form
          className="relative mx-auto min-w-0 w-full max-w-md"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(
              searchQuery.trim() ? `/projects?q=${encodeURIComponent(searchQuery.trim())}` : "/projects",
            );
          }}
        >
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search…"
            aria-label="Search projects"
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm focus:border-indigo-500 focus:bg-white"
          />
        </form>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              window.dispatchEvent(new Event("restartWalk"));
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:inline-flex"
          >
            <Compass className="h-3.5 w-3.5 text-indigo-700" />
            Tour
          </button>
        </div>
      </header>

      <div className="flex">
        {sidebarOpen && (
          <button
            type="button"
            className="fixed inset-0 top-16 z-10 bg-slate-950/25 md:hidden"
            aria-label="Close navigation"
            onClick={() => {
              setSidebarOpen(false);
              toggle.current?.focus();
            }}
          />
        )}
        <aside
          id="sidebar"
          className={`workspace-nav no-print ${
            sidebarOpen ? "fixed top-16 bottom-0 left-0 z-20 block w-64 shadow-xl" : "hidden"
          } overflow-y-auto border-r border-slate-200 bg-white p-3 md:sticky md:top-14 md:block md:h-[calc(100vh-3.5rem)] md:w-60 md:shrink-0`}
        >
          <nav aria-label="Primary sidebar" className="space-y-1">
            <div className="mb-3 border-b border-slate-200 pb-3">
              <Link
                ref={firstLink}
                href="/analysis/new"
                onClick={() => setSidebarOpen(false)}
                aria-current={pathname === "/analysis/new" ? "page" : undefined}
                className="flex items-center gap-2.5 rounded-lg bg-[#095744] px-3 py-3 text-sm font-semibold text-white hover:bg-indigo-800"
              >
                <FilePlus2 size={18} /> New project
              </Link>
            </div>
            {navItems.map(({ label, href, Icon }) => {
              const active =
                pathname === href ||
                (href !== "/" && href !== "/dashboard" && pathname.startsWith(href + "/"));
              return (
                <Link
                  key={href}
                  aria-current={active ? "page" : undefined}
                  href={href}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors ${
                    active
                      ? "bg-indigo-50 font-semibold text-indigo-950"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        <main inert={sidebarOpen} id="content" tabIndex={-1} className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[1380px]">
            {breadcrumbs &&
              breadcrumbs.length > 0 &&
              !(breadcrumbs.length === 1 && breadcrumbs[0].label === title) && (
                <nav
                  aria-label="Breadcrumb"
                  className="no-print mb-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500"
                >
                  {breadcrumbs.map((b, i) => (
                    <span
                      key={i}
                      className={
                        b.label === title && !b.href
                          ? "hidden sm:inline-flex items-center gap-1.5"
                          : "inline-flex items-center gap-1.5"
                      }
                    >
                      {i > 0 && <span>/</span>}
                      {b.href ? (
                        <Link href={b.href} className="hover:text-indigo-700 hover:underline">
                          {b.label}
                        </Link>
                      ) : (
                        <span className="font-medium text-slate-700">{b.label}</span>
                      )}
                    </span>
                  ))}
                </nav>
              )}

            {(title || description) && (
              <div className="mb-6">
                {title && <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>}
                {description && <p className="mt-1 text-sm text-slate-600">{description}</p>}
              </div>
            )}

            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
