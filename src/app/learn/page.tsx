import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AppShell } from "@/components/AppShell";

const steps = [
  [
    "Start with the client’s words",
    "Choose New project and paste the request. Check privacy shows which details will be masked. Review them before creating the project.",
  ],
  [
    "Ask about the gaps",
    "Open Quiz & Client Link. Choose the questions you need and send the link. Clients can answer on their phone or leave a decision open.",
  ],
  [
    "Check what changed",
    "Open the project to see how answers affect the clarity score. The project map shows what depends on each decision.",
  ],
  [
    "Agree on the brief",
    "Review the brief together and download the PDF. Once the client approves the scope, compare new requests with that agreement in Scope Guard.",
  ],
];

export default function HowItWorks() {
  return (
    <AppShell
      title="How it works"
      description="Follow a bakery request from the first message to an agreed plan."
    >
      <div className="grid max-w-5xl items-start gap-8 lg:grid-cols-[1.2fr_1fr]">
        <ol className="space-y-7">
          {steps.map(([title, detail], index) => (
            <li key={title} className="flex gap-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-100 font-bold text-indigo-900">
                {index + 1}
              </span>
              <div>
                <h2 className="text-lg font-semibold">{title}</h2>
                <p className="mt-1 leading-7 text-slate-600">{detail}</p>
              </div>
            </li>
          ))}
        </ol>
        <section className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-sm">
          <h2 className="font-semibold text-indigo-800">A bakery owner writes</h2>
          <blockquote className="my-5 border-l-4 border-indigo-300 pl-4 text-xl leading-8">
            “I need a modern website for my bakery. It should have delivery and booking. ASAP.”
          </blockquote>
          <dl className="space-y-4 text-sm leading-6">
            <div>
              <dt className="font-bold text-teal-800">Confirmed</dt>
              <dd>A bakery website with delivery and booking.</dd>
            </div>
            <div>
              <dt className="font-bold text-amber-800">Still open</dt>
              <dd>What does “modern” look like? When is “ASAP”? How far will the bakery deliver?</dd>
            </div>
            <div>
              <dt className="font-bold">If the client answers “within 5 km”</dt>
              <dd>
                The delivery area now has a source. Fees and delivery times stay open until the client
                confirms them.
              </dd>
            </div>
          </dl>
          <Link
            href="/analysis/new?sample=bakery-worked"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#095744] px-4 py-3 text-sm font-semibold text-white"
          >
            Try the bakery example <ArrowRight size={16} />
          </Link>
        </section>
      </div>
    </AppShell>
  );
}
