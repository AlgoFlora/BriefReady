// @vitest-environment jsdom
import { act, createElement as h, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import Home from "@/app/page";
import ClientQuizPage from "@/app/c/[token]/page";
import { AppShell } from "@/components/AppShell";
import { api } from "@/components/http";

// Exercise React state and event handlers in memory. No browser, layout or network.
vi.mock("@/components/http", () => ({ api: vi.fn() }));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard", useRouter: () => ({ push }) }));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("framer-motion", () => ({
  AnimatePresence: ({ children }: { children: ReactNode }) => children,
  MotionConfig: ({ children }: { children: ReactNode }) => children,
  motion: { div: ({ children }: { children: ReactNode }) => h("div", null, children) },
}));

let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.body.innerHTML = '<div id="app"></div>';
  root = createRoot(document.getElementById("app")!);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
function button(name: string) {
  const item = Array.from(document.querySelectorAll("button")).find(
    (b) => b.textContent?.trim() === name || b.getAttribute("aria-label") === name,
  );
  if (!item) throw Error("Missing button " + name + " in " + document.body.textContent);
  return item;
}
const click = async (name: string) => act(async () => button(name).click());
const showQuiz = async () => {
  const params = Promise.resolve({ token: "synthetic" });
  await act(async () => root.render(h(ClientQuizPage, { params })));
};
const quiz = {
  projectName: "Bakery",
  sessionStatus: "in_progress",
  estimatedMinutes: 1,
  confirmedSummary: [],
  pendingSummary: [],
  responses: [],
  questions: [
    {
      id: "q1",
      text: "How do clients order?",
      options: ["Delivery", "Pickup"],
      type: "multi_choice",
      mandatory: true,
    },
  ],
};

test("landing example needs a choice and resets after the draft", async () => {
  await act(async () => root.render(h(Home)));
  await click("Try a client question");
  expect(button("See updated brief").disabled).toBe(true);
  await click("Next month");
  await click("See updated brief");
  expect(document.body.textContent).toContain("Launch · Next month");
  await click("Restart example");
  await click("Try a client question");
  expect(button("See updated brief").disabled).toBe(true);
});

test("workspace menu opens at New project and Escape restores focus", async () => {
  await act(async () => root.render(h(AppShell, { children: "Projects" })));
  const toggle = button("Toggle navigation menu");
  await click("Toggle navigation menu");
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement?.getAttribute("href")).toBe("/analysis/new");
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(toggle);
});

test("a failed initial quiz request can retry", async () => {
  vi.mocked(api).mockRejectedValueOnce(Error("Offline")).mockResolvedValueOnce(quiz);
  await showQuiz();
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("Offline");
  await click("Retry");
  expect(button("Let’s start")).toBeDefined();
});

test("save failure preserves the draft, retry saves both selections, Continue opens review", async () => {
  const answer = { questionId: "q1", answerConfidence: "definite", answerValue: ["Pickup", "Delivery"] };
  vi.mocked(api)
    .mockResolvedValueOnce(quiz)
    .mockRejectedValueOnce(Error("Offline"))
    .mockResolvedValueOnce({ ...quiz, responses: [answer] });
  await showQuiz();
  await click("Let’s start");
  expect(button("Next →").disabled).toBe(true);
  await click("Pickup");
  await click("Delivery");
  await click("Save & exit");
  expect(button("Pickup").getAttribute("aria-pressed")).toBe("true");
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("Offline");
  await click("Save & exit");
  expect(api).toHaveBeenLastCalledWith("client/synthetic", { action: "answer", answer, currentIndex: 1 });
  await click("Continue");
  expect(document.body.textContent).toContain("Pickup, Delivery");
});

test("pausing an untouched question sends no invented answer", async () => {
  vi.mocked(api).mockResolvedValueOnce(quiz).mockResolvedValueOnce({ saved: true });
  await showQuiz();
  await click("Let’s start");
  await click("Save & exit");
  expect(api).toHaveBeenLastCalledWith("client/synthetic", { action: "save_progress", currentIndex: 0 });
});

test("approval refresh retries only the read after a successful decision", async () => {
  const completed = {
    ...quiz,
    sessionStatus: "completed",
    clientName: "Maya",
    revision: 3,
    responses: [{ questionId: "q1", answerValue: "Delivery", answerConfidence: "definite" }],
  };
  vi.stubGlobal("confirm", () => true);
  vi.mocked(api)
    .mockResolvedValueOnce(completed)
    .mockResolvedValueOnce({ approved: true })
    .mockRejectedValueOnce(Error("Offline"))
    .mockResolvedValueOnce({ ...completed, sessionStatus: "approved" });
  await showQuiz();
  await click("Approve scope");
  expect(document.body.textContent).toContain("Decision recorded.");
  expect(document.body.textContent).not.toContain("Approve scope");
  await click("Retry");
  expect(document.querySelector("h1")?.textContent).toBe("Scope approved");
  expect(vi.mocked(api).mock.calls.filter((call) => call.length > 1)).toEqual([
    ["client/synthetic", { action: "approve", approverName: "Maya", revision: 3 }],
  ]);
});

test("a corrupted optional owner shortcut does not block a client", async () => {
  sessionStorage.setItem("ownerQuiz", "broken");
  try {
    vi.mocked(api).mockResolvedValueOnce(quiz);
    await showQuiz();
    expect(button("Let’s start")).toBeDefined();
    expect(document.querySelector("[data-walk=exit]")).toBeNull();
  } finally {
    sessionStorage.clear();
  }
});
