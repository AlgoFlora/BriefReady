import {
  VersionSnapshotSchema,
  type ContextConfig,
  type VersionSnapshot,
} from "../schema";
import { composeBrief } from "../compose/brief";
import {
  buildRequirementDependencies,
  discoverHiddenDecisions,
  generateAcceptanceCriteria,
} from "../rules/dependencies";
import { preprocessInput } from "./stage0";
import { runSignalScan } from "./stage1";
import { runExtraction } from "./stage2";
import { verifyItems } from "./stage3";
import { runCriticStage } from "./stage4";
import { buildDecisionMapAndGaps } from "./stage5";
import { runGapSimulatorStage } from "./stage6";
import { curateQuestions } from "./stage7";
import { computeReadiness } from "./stage9";

export interface PipelineProgressEvent {
  stage: string;
  label: string;
  detail?: string;
}

export async function runPipeline(
  rawText: string,
  context: ContextConfig = { role: "freelancer", projectType: "general", language: "auto" },
  onProgress?: (event: PipelineProgressEvent) => void
): Promise<VersionSnapshot> {
  onProgress?.({
    stage: "S0-S1",
    label: "Privacy Shield & Signal Scan",
    detail: "Masking PII, scanning for injection patterns and explicit signals",
  });
  const prep = preprocessInput(rawText, "request");
  const signals = runSignalScan(prep);

  onProgress?.({
    stage: "S2",
    label: "Understanding & Extraction",
    detail: "Extracting candidate deliverables, constraints, dates, and qualifiers",
  });
  const extraction = await runExtraction(prep, "request");

  onProgress?.({
    stage: "S3",
    label: "Evidence Verification (Evidence Lock)",
    detail: "Checking verbatim quotes and character offsets",
  });
  const verified = verifyItems(extraction.candidates, prep, signals, 1);

  onProgress?.({
    stage: "S4-S5",
    label: "Gap Detection & Conflict Analysis",
    detail: "Running Skeptic Critic, Tension Radar, and 14-dimension Decision Map",
  });
  const critic = await runCriticStage(verified.items, prep);
  const { dimensions, itemsWithMissing } = buildDecisionMapAndGaps(
    critic.items,
    critic.gapCategories
  );

  const dependencies = buildRequirementDependencies(itemsWithMissing);
  const hiddenDecisions = discoverHiddenDecisions(itemsWithMissing);

  onProgress?.({
    stage: "S6-S7",
    label: "Question Generation & Ambiguity Simulation",
    detail: "Discovering hidden decisions and drafting adaptive client questions",
  });
  const readings = await runGapSimulatorStage(itemsWithMissing);
  const questions = curateQuestions(
    itemsWithMissing,
    critic.tensions,
    readings,
    context,
    hiddenDecisions
  );

  onProgress?.({
    stage: "S8-S9",
    label: "Brief Preparation (Assumption Firewall)",
    detail: "Assembling 24-section brief, acceptance criteria, and readiness score",
  });
  const acceptanceCriteria = generateAcceptanceCriteria(itemsWithMissing);
  const { brief, checklist } = composeBrief(rawText, itemsWithMissing, questions, {
    dependencies,
    hiddenDecisions,
    tensions: critic.tensions,
    acceptanceCriteria,
    clientApproved: false,
  });
  const readiness = computeReadiness(dimensions, critic.tensions, false);

  const snapshot: VersionSnapshot = {
    n: 1,
    createdAt: new Date().toISOString(),
    requestText: rawText,
    spans: prep.spans,
    privacy: prep.privacy,
    items: itemsWithMissing,
    dimensions,
    tensions: critic.tensions,
    dependencies,
    hiddenDecisions,
    readings,
    brief,
    checklist,
    acceptanceCriteria,
    questions,
    verifyReport: {
      ...verified.report,
      downgraded: verified.report.downgraded + critic.downgradeCount,
    },
    readiness,
    mode: extraction.usedLlm ? "llm" : "deterministic-fallback",
  };

  return VersionSnapshotSchema.parse(snapshot);
}
