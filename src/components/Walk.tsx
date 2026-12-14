"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { tourPlacement } from "@/lib/tourPlacement";
import { ArrowRight, Compass } from "lucide-react";

const preference = "briefready.walk.v2";
const total = 5;
type Tip = {
  step: number;
  title: string;
  help: string;
  label: string;
  target: HTMLElement;
};

// Follow the live controls, so clicking them directly and using the guide
// always run the same handlers, including validation and loading states.
function currentTip(path: string): Tip | null {
  const find = (key: string) => document.querySelector<HTMLElement>(`[data-walk="${key}"]`);
  const tip = (target: HTMLElement | null, step: number, title: string, help: string, label: string) =>
    target ? { target, step, title, help, label } : null;

  if (path === "/" || path === "/dashboard") {
    return tip(
      find("new"),
      1,
      "Start a project",
      "Turn a client message into a quiz and a brief.",
      "New project",
    );
  }
  if (path === "/analysis/new") {
    if (find("create"))
      return tip(
        find("create"),
        4,
        "Review the preview",
        "Check the masked details, then save the project in this browser’s workspace.",
        "Create now",
      );
    const name = find("name") as HTMLInputElement | null;
    const message = document.querySelector("textarea");
    if (!name || !message) return null;
    if (!name.value && !message.value)
      return tip(
        find("samples"),
        2,
        "Choose a sample",
        "Pick either example, or enter your own project name and message below.",
        "Use bakery",
      );
    if (name.value.trim().length < 2)
      return tip(name, 2, "Name your project", "Enter at least two characters.", "Edit name");
    const length = message.value.trim().length;
    if (length < 15 || length > 10000)
      return tip(
        message,
        2,
        "Add the request",
        "Paste 15 to 10,000 characters or upload a text file.",
        "Edit message",
      );
    return tip(
      find("privacy"),
      3,
      "Check personal details",
      "Preview what will be masked before you save.",
      "Check privacy",
    );
  }
  if (/^\/projects\/[^/]+$/.test(path)) {
    if (find("launch"))
      return tip(
        find("launch"),
        5,
        "Try the quiz",
        "Practice answers are saved. For a real project, send the link to your client instead.",
        "Open quiz",
      );
    return tip(
      find("progress")?.querySelector("a") ?? null,
      5,
      "Review the plan",
      "Explore the open questions or project map.",
      "Review",
    );
  }
  return null;
}

export default function Walk() {
  const path = usePathname();
  const router = useRouter();
  const [tip, setTip] = useState<Tip | null>(null);
  const [revision, refresh] = useState(0);
  const spotlight = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);

  function stop() {
    localStorage.setItem(preference, "off");
    setTip(null);
    refresh((n) => n + 1);
  }

  useEffect(() => {
    function restart() {
      localStorage.removeItem(preference);
      refresh((n) => n + 1);
      router.push("/dashboard");
    }
    window.addEventListener("restartWalk", restart);
    return () => window.removeEventListener("restartWalk", restart);
  }, [router]);

  useEffect(() => {
    setTip(null);
    if (localStorage.getItem(preference) === "off") return;
    if (path === "/dashboard" && new URLSearchParams(location.search).has("recent")) return;
    if (!["/", "/dashboard", "/analysis/new"].includes(path) && !/^\/projects\/[^/]+$/.test(path)) return;
    let previous: Tip | null = null;
    function update() {
      const next = currentTip(path);
      if (next?.target === previous?.target && next?.title === previous?.title) return;
      previous = next;
      setTip(next);
    }
    const observer = new MutationObserver(update);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-walk", "value"],
    });
    document.addEventListener("input", update);
    update();
    return () => {
      observer.disconnect();
      document.removeEventListener("input", update);
    };
  }, [path, revision]);

  useEffect(() => {
    if (!tip) return;
    const { target, step } = tip;
    function position() {
      if (!spotlight.current || !card.current) return;
      const r = target.getBoundingClientRect();
      const hidden = r.bottom <= 0 || r.top >= innerHeight || !r.width;
      Object.assign(spotlight.current.style, {
        display: hidden ? "none" : "block",
        left: r.left - 7 + "px",
        top: r.top - 7 + "px",
        width: r.width + 14 + "px",
        height: r.height + 14 + "px",
      });
      const panel = card.current;
      const bounds = panel.getBoundingClientRect();
      const separate = r.right + 12 < bounds.left || r.left > bounds.right + 12;
      Object.assign(
        panel.style,
        hidden || separate
          ? { top: "auto", bottom: "16px", maxHeight: "65dvh" }
          : tourPlacement(innerHeight, r.top, r.bottom, panel.scrollHeight + 4),
      );
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") stop();
    }
    target.classList.add("walk-focus");
    const rect = target.getBoundingClientRect();
    if (
      target !== document.activeElement &&
      !document.activeElement?.matches("input,textarea") &&
      (rect.top < 75 || rect.bottom > innerHeight - 200) &&
      !(step === 1 && rect.top >= 75 && rect.bottom < innerHeight - 35)
    )
      target.scrollIntoView({ block: "center" });
    position();
    const resize = new ResizeObserver(position);
    resize.observe(target);
    resize.observe(document.body);
    if (card.current) resize.observe(card.current);
    if (step === total) target.addEventListener("click", stop);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    window.addEventListener("keydown", escape);
    return () => {
      resize.disconnect();
      target.classList.remove("walk-focus");
      target.removeEventListener("click", stop);
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      window.removeEventListener("keydown", escape);
    };
  }, [tip]);

  if (!tip) return null;
  function advance(target: HTMLElement) {
    if (target.matches("input,textarea")) target.focus();
    else if (target.dataset.walk === "samples") target.querySelector("button")?.click();
    else target.click();
  }
  return (
    <>
      {tip.step !== 1 && <div aria-hidden className="h-48 print:hidden" />}
      <div ref={spotlight} aria-hidden className="walk-spotlight print:hidden" />
      <aside
        ref={card}
        aria-label="Project tour"
        aria-live="polite"
        className="fixed max-h-[65dvh] overflow-y-auto bottom-4 right-3 z-[90] w-[min(340px,calc(100vw-24px))] rounded-2xl border border-indigo-100 bg-white p-4 text-slate-900 shadow-2xl sm:right-6 print:hidden"
      >
        <div className="flex items-center gap-2 text-xs font-bold text-indigo-700">
          <Compass size={16} />
          Step {tip.step} of {total}
          <progress
            aria-label="Tour progress"
            className="ml-auto w-24 accent-indigo-600"
            value={tip.step}
            max={total}
          />
        </div>
        <h2 className="mt-2 font-bold">{tip.title}</h2>
        <p className="mt-1 text-sm leading-5 text-slate-600">{tip.help}</p>
        <div className="mt-3 flex items-center justify-between text-sm">
          <button className="p-1 text-slate-600" onClick={stop}>
            {tip.step === total ? "Finish" : "Skip tour"}
          </button>
          <button
            onClick={() => advance(tip.target)}
            className="flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white"
          >
            {tip.label}
            <ArrowRight size={15} />
          </button>
        </div>
      </aside>
    </>
  );
}
