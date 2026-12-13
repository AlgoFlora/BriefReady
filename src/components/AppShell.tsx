"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  BookOpen,
  Compass,
  FilePlus2,
  FlaskConical,
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";

interface UserInfo {
  userId: string;
  email: string;
  name: string;
  workspaceId: string;
}

interface NotificationItem {
  id: string;
  title: string;
  href: string;
  created_at: string;
}

export function AppShell({
  children,
  title,
  description,
  breadcrumbs,
  requireAuth = false,
}: {
  children: React.ReactNode;
  title?: string;
  description?: string;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  requireAuth?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<UserInfo | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (r) => {
        if (r.ok) {
          const data = (await r.json()) as { user: UserInfo | null };
          setUser(data.user);
        } else {
          setUser(null);
          if (requireAuth) {
            router.replace(`/sign-in?next=${encodeURIComponent(pathname)}`);
          }
        }
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => setAuthChecked(true));
  }, [pathname, requireAuth, router]);

  useEffect(() => {
    if (!user) return;
    fetch("/api/projects")
      .then(async (r) => {
        if (r.ok) {
          const d = (await r.json()) as { notifications?: NotificationItem[] };
          setNotifications(d.notifications ?? []);
        }
      })
      .catch(() => {});
  }, [user, pathname]);

  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/");
  };

  const navItems = [
    { label: "Dashboard", href: "/dashboard", Icon: LayoutDashboard },
    { label: "New project", href: "/analysis/new", Icon: FilePlus2 },
    { label: "Projects", href: "/projects", Icon: FolderKanban },
    { label: "Try a sample", href: "/quick", Icon: Sparkles },
    { label: "How it works", href: "/learn", Icon: BookOpen },
    { label: "Test results", href: "/proof", Icon: FlaskConical },
    { label: "Settings", href: "/settings", Icon: Settings },
    { label: "Help", href: "/help", Icon: HelpCircle },
  ];

  if (requireAuth && !authChecked) {
    return (
      <div className="grid min-h-screen place-items-center bg-slate-50 text-sm text-slate-600">
        Loading workspace...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <header className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4">
        <button
          type="button"
          onClick={() => setSidebarOpen((v) => !v)}
          aria-label="Toggle navigation menu"
          className="rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100 md:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <Link href={user ? "/dashboard" : "/"} className="flex items-center gap-2 font-semibold text-[#1e3a5f]">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#1e3a5f] text-white">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <span className="tracking-tight">BriefReady</span>
        </Link>

        <form
          className="relative mx-auto hidden w-full max-w-md md:block"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(
              searchQuery.trim()
                ? `/projects?q=${encodeURIComponent(searchQuery.trim())}`
                : "/projects"
            );
          }}
        >
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search projects..."
            aria-label="Search projects"
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm focus:border-indigo-500 focus:bg-white"
          />
        </form>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("restartWalk"))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:inline-flex"
          >
            <Compass className="h-3.5 w-3.5 text-indigo-700" />
            Tour
          </button>

          {user ? (
            <>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setBellOpen((v) => !v)}
                  aria-label="Notifications"
                  className="relative rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-50"
                >
                  <Bell className="h-4 w-4" />
                  {notifications.length > 0 && (
                    <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-amber-500" />
                  )}
                </button>
                {bellOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                    <div className="border-b border-slate-100 px-2 py-1.5 text-xs font-semibold text-slate-600">
                      Notifications
                    </div>
                    {notifications.length === 0 ? (
                      <p className="p-3 text-xs text-slate-500">No recent alerts.</p>
                    ) : (
                      <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
                        {notifications.map((n) => (
                          <li key={n.id}>
                            <Link
                              href={n.href}
                              onClick={() => setBellOpen(false)}
                              className="block px-2 py-2 text-xs text-slate-700 hover:bg-slate-50"
                            >
                              {n.title}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-indigo-100 text-[10px] font-bold text-indigo-900">
                  {user.name[0]?.toUpperCase() ?? "O"}
                </span>
                <span className="hidden sm:inline">{user.name}</span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  title="Sign out"
                  aria-label="Sign out"
                  className="ml-1 text-slate-500 hover:text-rose-700"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          ) : (
            <Link
              href="/sign-in"
              className="rounded-lg bg-[#1e3a5f] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#162d4b]"
            >
              Owner Sign In
            </Link>
          )}
        </div>
      </header>

      <div className="flex">
        <aside
          className={`no-print ${
            sidebarOpen ? "fixed inset-y-14 left-0 z-20 block w-64 shadow-xl" : "hidden"
          } border-r border-slate-200 bg-white p-3 md:sticky md:top-14 md:block md:h-[calc(100vh-3.5rem)] md:w-60 md:shrink-0`}
        >
          <nav aria-label="Primary sidebar" className="space-y-1">
            {navItems.map(({ label, href, Icon }) => {
              const active =
                pathname === href ||
                (href !== "/" && href !== "/dashboard" && pathname.startsWith(href + "/"));
              return (
                <Link
                  key={href}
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

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            <div className="font-semibold text-slate-900">Trust Principle</div>
            <p className="mt-1 leading-relaxed">
              No quote, no Confirmed. Every brief line traces back to client words or client quiz answers.
            </p>
          </div>
        </aside>

        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[1380px]">
            {breadcrumbs && breadcrumbs.length > 0 && (
              <nav aria-label="Breadcrumb" className="no-print mb-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                {breadcrumbs.map((b, i) => (
                  <span key={i} className="inline-flex items-center gap-1.5">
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
                {title && (
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                    {title}
                  </h1>
                )}
                {description && (
                  <p className="mt-1 text-sm text-slate-600">{description}</p>
                )}
              </div>
            )}

            {children}
          </div>
        </main>
      </div>

    </div>
  );
}
