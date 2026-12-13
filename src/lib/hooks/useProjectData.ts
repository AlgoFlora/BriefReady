"use client";

import { useCallback, useEffect, useState } from "react";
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
    quizRevision?:number;
    token_preview: string;
    raw_token_encrypted: string | null;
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

export function useProjectData(projectId: string) {
  const [data, setData] = useState<ProjectDetailBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const r = await fetch(`/api/projects/${projectId}`);
      if (!r.ok) {
        const err = (await r.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error ?? "Failed to load project.");
      }
      setData((await r.json()) as ProjectDetailBundle);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load project.");
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void reload();
    const timer=setInterval(()=>{if(!document.hidden)void reload()},6000)
    return ()=>clearInterval(timer)
  }, [reload]);

  return { data, loading, error, reload };
}
