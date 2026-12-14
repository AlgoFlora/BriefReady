import {
  BookOpen,
  Camera,
  Car,
  ChartNoAxesCombined,
  Code2,
  Coffee,
  Dumbbell,
  FileText,
  Flower2,
  GraduationCap,
  House,
  Music,
  PartyPopper,
  PawPrint,
  Plane,
  Scale,
  Shirt,
  Sparkles,
} from "lucide-react";
import { styles } from "@/lib/topics";
const icons: Record<string, typeof Coffee> = {
  food: Coffee,
  travel: Plane,
  fitness: Dumbbell,
  education: GraduationCap,
  store: Shirt,
  home: House,
  beauty: Sparkles,
  tech: Code2,
  finance: ChartNoAxesCombined,
  photo: Camera,
  auto: Car,
  flowers: Flower2,
  pets: PawPrint,
  music: Music,
  event: PartyPopper,
  legal: Scale,
  document: FileText,
};
export function StylePreview({ topic, name, option }: { topic: string; name: string; option: string }) {
  const n = styles.indexOf(option);
  if (n < 0) return null;
  const image = topic === "bakery" ? "styles" : topic === "clinic" ? "clinic" : null;
  const Icon = icons[topic] || BookOpen;
  const [background, color, accent] = [
    ["#fff0da", "#773919", "#d17636"],
    ["#f4f8ff", "#172336", "#7699c3"],
    ["#0b332e", "#f1d89e", "#ccae62"],
    ["#ffd1dd", "#691654", "#fe6850"],
  ][n];
  return (
    <span
      aria-hidden
      className="block w-full aspect-square rounded-xl mb-2 overflow-hidden"
      style={
        image
          ? {
              backgroundImage: "url(/" + image + ".png)",
              backgroundSize: "200% 200%",
              backgroundPosition: (n % 2 ? "right" : "left") + " " + (n < 2 ? "top" : "bottom"),
            }
          : { background, color }
      }
    >
      {!image && (
        <span
          className="flex h-full flex-col justify-evenly p-[10%] text-left"
          style={{ fontFamily: n % 2 ? "system-ui" : "Georgia", fontWeight: n === 3 ? 900 : 500 }}
        >
          <span className="flex items-center justify-between">
            <Icon size={22} />
            <span className="h-1 w-1/3 rounded-full" style={{ background: accent }} />
          </span>
          <span className="text-lg leading-tight line-clamp-2 break-words">{name}</span>
          {topic === "document" ? (
            <span className="space-y-1">
              {[90, 70, 80, 50].map((w) => (
                <span
                  key={w}
                  style={{ background: color, width: w + "%" }}
                  className="block h-1 opacity-40"
                />
              ))}
            </span>
          ) : (
            <span className="flex items-center justify-between">
              <span style={{ background: accent }} className="h-4 w-2/5 rounded-full" />
              <Icon className="h-10 w-10" strokeWidth={n === 3 ? 3 : 1.3} />
            </span>
          )}
        </span>
      )}
    </span>
  );
}
export function Score({
  score,
}: {
  score: { start: number; ready: number; clear: number; total: number };
}) {
  const delta = score.ready - score.start;
  return (
    <section
      aria-live="polite"
      className="mb-4 rounded-2xl border border-indigo-100 bg-white px-5 py-4 shadow-xs"
    >
      <div className="flex items-center justify-between text-sm font-semibold text-slate-800">
        Project clarity <strong className="text-xl text-indigo-800">{score.ready}%</strong>
      </div>
      <div className="my-2 flex h-2 rounded-full bg-slate-100 overflow-hidden">
        <span className="bg-indigo-500" style={{ width: Math.min(score.ready, score.start) + "%" }} />
        <span className="bg-emerald-500" style={{ width: Math.max(0, delta) + "%" }} />
      </div>
      <div className="flex flex-wrap justify-between gap-1 text-xs text-slate-600">
        <span>
          Started at {score.start}% · {delta >= 0 ? "+" : ""}
          {delta} points
        </span>
        <span>
          Quiz · {score.clear} of {score.total} clear (
          {score.total ? Math.round((100 * score.clear) / score.total) : 0}%)
        </span>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        This shows how much we know. You can always say “Not sure”.
      </p>
    </section>
  );
}
