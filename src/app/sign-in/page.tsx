"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, ShieldCheck } from "lucide-react";

export default function SignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Sign in failed.");
        return;
      }
      router.push(new URLSearchParams(location.search).get("next")==="/analysis/new"?"/analysis/new":"/dashboard");
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      if (res.ok) {
        router.push(new URLSearchParams(location.search).get("next")==="/analysis/new"?"/analysis/new":"/dashboard");
      } else {
        setError("Could not start demo session.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-[#f8fafc] px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 font-bold text-[#1e3a5f]">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#1e3a5f] text-white">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <span>BriefReady Owner Sign In</span>
        </div>
        <p className="mt-2 text-xs text-slate-600">
          Sign in or create a workspace to save projects and share quizzes.
        </p>

        {error && (
          <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <label className="block text-xs font-medium text-slate-700">
            Email
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              placeholder="you@studio.com"
            />
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Password
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
              placeholder="Minimum 8 characters"
            />
          </label>
          <button
            type="submit"
            disabled={loading}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#1e3a5f] text-sm font-semibold text-white hover:bg-[#162d4b] disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign in
          </button>
        </form>

        {process.env.NODE_ENV!=="production" && <><div className="my-4 flex items-center gap-3 text-xs text-slate-400">
          <div className="h-px flex-1 bg-slate-200" />
          or
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <button
          type="button"
          onClick={handleDemo}
          disabled={loading}
          className="flex h-10 w-full items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-950 hover:bg-indigo-100"
        >
          Continue as Demo Studio Owner (shared, samples only)
        </button>

        </>}<div className="mt-5 flex items-center justify-between text-xs text-slate-600">
          <Link href="/sign-up" className="font-medium text-indigo-700 hover:underline">
            Create owner account
          </Link>
          <Link href="/quick" className="hover:underline">
            Use anonymous local trial
          </Link>
        </div>
      </div>
    </div>
  );
}

