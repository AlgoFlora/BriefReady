"use client";

import { useLiveRead } from "./useLiveRead";
import type { VersionSnapshot } from "@/lib/schema";

export interface ProjectDetailBundle {
  project: {
    id: string;
    name: string;
    client_name: string;
    project_type: string;
    language: string;
    status: string;
    original_text: string;
    latest_version: number;
    created_at: string;
    updated_at: string;
  };
  latest: VersionSnapshot | null;
  versions: VersionSnapshot[];
  baselines: Array<{
    id: string;
    version_number: number;
    label: string;
    approved_by: string;
    created_at: string;
    snapshot_items_json: string;
  }>;
  latestBaseline: {
    id: string;
    version_number: number;
    label: string;
    approved_by: string;
    created_at: string;
    snapshot_items_json: string;
  } | null;
  changeRequests: Array<{
    id: string;
    title: string;
    new_request_text: string;
    reviewPath?: string;
    classification: string;
    requested_by: string;
    reason: string;
    evidence: string;
    affected_item_ids_json: string;
    affected_deps_json: string;
    impact_summary: string;
    status: string;
    version: number;
    created_at: string;
    decided_at: string | null;
  }>;
  links: Array<{
    id: string;
    quizRevision?: number;
    token_preview: string;
    clientToken: string | null;
    status: string;
    expires_at: string;
    revoked_at: string | null;
    created_at: string;
    responses: Array<{
      id: string;
      question_id: string;
      answer_value_json: string;
      answer_confidence: string;
      explanation: string;
    }>;
  }>;
  mediaAssets: Array<{
    id: string;
    filename: string;
    mime_type: string;
    size_bytes: number;
    kind: string;
    extracted_text: string;
    extraction_status: string;
    consent_granted: number;
    created_at: string;
  }>;
  comments: Array<{
    id: string;
    item_id: string;
    author_name: string;
    body: string;
    created_at: string;
  }>;
  auditLogs: Array<{
    id: string;
    actor_type: string;
    action: string;
    detail: string;
    created_at: string;
  }>;
}

export function useProjectData(projectId: string, history=false) {
 return useLiveRead<ProjectDetailBundle>(`/api/projects/${encodeURIComponent(projectId)}${history?"":"?history=latest"}`, "Could not load the project. Refresh to retry.");
}
