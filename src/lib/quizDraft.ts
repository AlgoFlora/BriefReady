import type { ClientAnswerInput } from "./schema";

// A skipped question has a stored label, but no selection to prefill.
export function editableValues(previous?: ClientAnswerInput): string[] {
  if (!previous || previous.answerConfidence === "skipped" || previous.answerConfidence === "not_sure")
    return [];
  return [previous.answerValue].flat();
}

export function quizDraft(
  previous: ClientAnswerInput | undefined,
  selected: string[],
  custom: string,
  note: string,
  guess: boolean,
) {
  const initial = editableValues(previous);
  const values = [...new Set([...selected, custom.trim()].filter(Boolean))];
  const dirty =
    initial.length !== values.length ||
    initial.some((v) => !values.includes(v)) ||
    note.trim() !== (previous?.explanation ?? "") ||
    guess !== (previous?.answerConfidence === "guess");
  return { values, dirty, tooLong: values.join(", ").length > 2000 };
}
