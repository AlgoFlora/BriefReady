"use client";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock3,
  FileCheck2,
  GitBranch,
  MessageSquareText,
  MoveUpRight,
  LockKeyhole,
  RotateCcw,
} from "lucide-react";
import { Brand } from "@/components/Brand";
import { SAMPLE_REQUESTS } from "@/lib/samples";

function SampleBrief() {
  const [step, setStep] = useState(0);
  const [choice, pick] = useState("");
  return (
    <section className="sample-folder" aria-label="Interactive bakery example">
      <span className="folder-tab">Sample project</span>
      <div className="brief-sheet">
        <div className="sheet-header">
          <span className="bakery-stamp" aria-hidden="true">
            <svg
              width="34"
              height="34"
              viewBox="0 0 36 36"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 16v14h24V16M4 30h28M5 13l3-7h20l3 7M4 13h28v1a3.5 3.5 0 0 1-7 0 3.5 3.5 0 0 1-7 0 3.5 3.5 0 0 1-7 0 3.5 3.5 0 0 1-7 0zM11 13l1.5-7M18 6v7M25 13l-1.5-7M10 30V21h6v9M20 21h6v5h-6z" />
            </svg>
          </span>
          <div>
            <h2>Artisan Bakery</h2>
            <p>Website brief</p>
          </div>
          <span className="folio">0{step + 1} / 03</span>
        </div>
        <blockquote>“{SAMPLE_REQUESTS[0].text}”</blockquote>
        <div aria-live="polite" className="sample-body">
          {step === 0 ? (
            <>
              <h3>What the client said</h3>
              {["Bakery website", "Delivery and booking", "“Modern” and “ASAP”"].map((line, i) => (
                <div className="decision" key={line}>
                  {i === 2 ? <Clock3 /> : <Check />}
                  {line}
                  <span>{i === 2 ? "Clarify" : "Confirmed"}</span>
                </div>
              ))}
            </>
          ) : step === 1 ? (
            <>
              <h3>What does “ASAP” mean for launch?</h3>
              {["Within two weeks", "Next month", "No fixed deadline"].map((value) => (
                <button
                  className="answer-line"
                  aria-pressed={choice === value}
                  key={value}
                  onClick={() => pick(value)}
                >
                  <span />
                  {value}
                </button>
              ))}
            </>
          ) : (
            <>
              <h3>Your draft brief</h3>
              <p>Bakery website with delivery and booking.</p>
              <p>
                <strong>Launch · {choice}</strong>
              </p>
              <p>Still open · Style, budget and delivery rules</p>
            </>
          )}
        </div>
        <button
          className="cta sample-advance"
          disabled={step === 1 && !choice}
          onClick={() => {
            setStep((step + 1) % 3);
            if (step === 2) pick("");
          }}
        >
          {["Try a client question", "See updated brief", "Restart example"][step]}
          {step === 2 ? <RotateCcw /> : <ArrowRight />}
        </button>
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <div className="landing">
      <header>
        <Brand />
        <nav aria-label="Main">
          <Link href="/learn">How it works</Link>
          <Link href="/dashboard" className="dash-link">
            Dashboard <ArrowUpRight />
          </Link>
        </nav>
      </header>
      <main>
        <div className="landing-intro">
          <div className="eyebrow">
            <span />
            Client discovery
          </div>
          <h1>
            Understand the project <em>before you build.</em>
          </h1>
          <p>Turn a client’s message into a short quiz and a project brief you can both approve.</p>
          <div className="hero-actions">
            <Link data-walk="new" href="/analysis/new" className="cta">
              New project <ArrowRight />
            </Link>
            <Link href="/quick">
              Quiz sandbox <MoveUpRight />
            </Link>
          </div>
          <small>
            <LockKeyhole />
            Your projects stay linked to this browser.
          </small>
        </div>
        <SampleBrief />
      </main>
      <footer>
        {(
          [
            [
              MessageSquareText,
              "Trace each requirement",
              "See the client’s exact words behind each decision.",
            ],
            [GitBranch, "Ask better follow-ups", "Questions adapt as the client answers."],
            [FileCheck2, "Protect the agreed scope", "Check new requests against the approved brief."],
          ] as const
        ).map(([Icon, title, copy]) => {
          return (
            <section key={title}>
              <Icon />
              <div>
                <h2>{title}</h2>
                <p>{copy}</p>
              </div>
            </section>
          );
        })}
      </footer>
    </div>
  );
}
