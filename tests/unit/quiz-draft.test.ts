import { expect, test } from "vitest";
import { editableValues, quizDraft } from "@/lib/quizDraft";

test("custom text preserves multi-select choices without duplicates", () => {
  const draft = quizDraft(undefined, ["Delivery", "Pickup"], " Courier ", "", false);
  expect(draft).toEqual({ values: ["Delivery", "Pickup", "Courier"], dirty: true, tooLong: false });
  expect(quizDraft(undefined, ["Pickup"], "Pickup", "", false).values).toEqual(["Pickup"]);
  expect(quizDraft(undefined, ["Pickup"], "x".repeat(2000), "", false).tooLong).toBe(true);
});

test("saving unchanged choices does not create another answer, but note and confidence edits do", () => {
  const saved = { questionId: "q", answerValue: ["Other", "Pickup"], answerConfidence: "guess" as const };
  expect(quizDraft(saved, ["Pickup"], "Other", "", true).dirty).toBe(false);
  expect(quizDraft(saved, ["Pickup"], "Other", "Today", true).dirty).toBe(true);
  expect(quizDraft(saved, ["Pickup"], "Other", "", false).dirty).toBe(true);
});

test("uncertain and skipped labels never become definite answers on edit", () => {
  for (const answerConfidence of ["skipped", "not_sure"] as const) {
    const saved = { questionId: "q", answerValue: "Not sure", answerConfidence };
    expect(editableValues(saved)).toEqual([]);
    expect(quizDraft(saved, [], "", "", false).dirty).toBe(false);
  }
});
