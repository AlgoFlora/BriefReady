"use client";
import { useState, useEffect } from "react";
import { QRCodeSVG } from "qrcode.react";
export function useSharing() {
  const [origin, set] = useState("");
  useEffect(() => {
    let alive = true;
    async function update() {
      try {
        const res = await fetch("/api/sharing", { cache: "no-store" });
        const data = await res.json();
        if (alive) set(data.url || location.origin);
      } catch {
        if (alive) set(location.origin);
      }
    }
    void update();
    const timer = setInterval(update, 12000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  return origin;
}
export function PhoneCard({ url }: { url: string }) {
  if (!url) return null;
  if (/localhost|127\.0\.0\.1/.test(url))
    return (
      <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
        Preview on this computer only. Start phone sharing before sending this link.
      </p>
    );
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-indigo-100 bg-white p-4">
      <a href={url} target="_blank" rel="noreferrer" aria-label="Open phone link">
        <QRCodeSVG value={url} size={152} marginSize={3} level="M" />
      </a>
      <div className="max-w-[210px] text-sm text-slate-800">
        <strong>Scan to answer</strong>
        <p className="mt-1 text-xs">
          {url.startsWith("http:") ? "Use the same Wi-Fi. " : ""}Open the phone camera and point it at the
          code. {process.env.BRIEFREADY_HOSTED !== "true" && "Keep this computer online. "}Share only with your client.
        </p>
        {url.includes("trycloudflare.com") && (
          <p className="mt-1 text-xs">The web address changes if sharing restarts.</p>
        )}
        <button
          type="button"
          className="mt-2 rounded-lg bg-indigo-700 px-3 py-2 text-xs font-semibold text-white"
          onClick={async () => {
            try {
              if (navigator.share) await navigator.share({ title: "Your project questions", url });
              else {
                await navigator.clipboard.writeText(url);
                alert("Link copied");
              }
            } catch (e) {
              if ((e as Error).name !== "AbortError") prompt("Copy your link", url);
            }
          }}
        >
          Share link
        </button>
      </div>
    </div>
  );
}
