import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

let dbInstance: DatabaseSync | null = null;

function resolveDbPath(): string {
  if (process.env.BRIEFREADY_DB_PATH?.trim()) {
    return process.env.BRIEFREADY_DB_PATH.trim();
  }
  return path.join(process.cwd(), "data", "briefready.db");
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  const dbPath = resolveDbPath();
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");
  migrate(db);
  dbInstance = db;
  return db;
}

export function resetDbForTests(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore
    }
    dbInstance = null;
  }
}

function migrate(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      retention_days INTEGER NOT NULL DEFAULT 90,
      default_hourly_rate REAL NOT NULL DEFAULT 60,
      default_team_size INTEGER NOT NULL DEFAULT 1,
      default_hours_per_day REAL NOT NULL DEFAULT 6,
      default_complexity TEXT NOT NULL DEFAULT 'medium',
      audio_video_consent_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspace_members (
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      joined_at TEXT NOT NULL,
      PRIMARY KEY (workspace_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      client_name TEXT NOT NULL DEFAULT '',
      project_type TEXT NOT NULL DEFAULT 'general',
      language TEXT NOT NULL DEFAULT 'auto',
      status TEXT NOT NULL DEFAULT 'draft',
      original_text TEXT NOT NULL,
      latest_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      source_type TEXT NOT NULL,
      raw_text TEXT NOT NULL,
      masked_text TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS media_assets (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      kind TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      extracted_text TEXT NOT NULL DEFAULT '',
      extraction_status TEXT NOT NULL DEFAULT 'pending',
      consent_granted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS requirements (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL,
      category TEXT NOT NULL,
      statement TEXT NOT NULL,
      status TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'unset',
      quote TEXT,
      source TEXT NOT NULL,
      offsets_json TEXT,
      media_ref_json TEXT,
      vague_terms_json TEXT,
      reason TEXT NOT NULL,
      origin TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0,
      confidence REAL NOT NULL DEFAULT 0.9,
      user_edited INTEGER NOT NULL DEFAULT 0,
      owner_note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(project_id, item_id)
    );

    CREATE TABLE IF NOT EXISTS evidence_records (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      requirement_item_id TEXT NOT NULL,
      source_type TEXT NOT NULL,
      quote TEXT NOT NULL,
      start_offset INTEGER,
      end_offset INTEGER,
      media_asset_id TEXT,
      verified INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS requirement_dependencies (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      source_item_id TEXT NOT NULL,
      target_item_id TEXT NOT NULL,
      relationship TEXT NOT NULL,
      explanation TEXT NOT NULL,
      origin TEXT NOT NULL DEFAULT 'code'
    );

    CREATE TABLE IF NOT EXISTS questionnaire_sessions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      token_preview TEXT NOT NULL,
      raw_token_encrypted TEXT,
      status TEXT NOT NULL DEFAULT 'created',
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      opened_at TEXT,
      started_at TEXT,
      completed_at TEXT,
      approved_at TEXT,
      current_index INTEGER NOT NULL DEFAULT 0,
      question_order_json TEXT NOT NULL DEFAULT '[]',
      analytics_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS client_responses (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES questionnaire_sessions(id) ON DELETE CASCADE,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL,
      answer_value_json TEXT NOT NULL,
      answer_confidence TEXT NOT NULL DEFAULT 'definite',
      explanation TEXT NOT NULL DEFAULT '',
      attachment_asset_id TEXT,
      answered_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(session_id, question_id)
    );

    CREATE TABLE IF NOT EXISTS brief_versions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(project_id, version_number)
    );

    CREATE TABLE IF NOT EXISTS scope_baselines (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL,
      label TEXT NOT NULL,
      approved_by TEXT NOT NULL,
      brief_version_id TEXT NOT NULL,
      snapshot_items_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS change_requests (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      baseline_id TEXT NOT NULL REFERENCES scope_baselines(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      original_requirement TEXT NOT NULL DEFAULT '',
      new_request_text TEXT NOT NULL,
      classification TEXT NOT NULL,
      requested_by TEXT NOT NULL DEFAULT 'client',
      reason TEXT NOT NULL,
      evidence TEXT NOT NULL DEFAULT '',
      affected_item_ids_json TEXT NOT NULL DEFAULT '[]',
      affected_deps_json TEXT NOT NULL DEFAULT '[]',
      impact_summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'proposed',
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      decided_at TEXT
    );

    CREATE TABLE IF NOT EXISTS approvals (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      baseline_id TEXT,
      change_request_id TEXT,
      actor_type TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      decision TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      workspace_id TEXT,
      project_id TEXT,
      actor_id TEXT,
      actor_type TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT NOT NULL,
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
      project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      href TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS item_comments (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      item_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_role TEXT NOT NULL DEFAULT 'owner',
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS change_links (
      session_id TEXT PRIMARY KEY REFERENCES questionnaire_sessions(id) ON DELETE CASCADE,
      change_id TEXT NOT NULL REFERENCES change_requests(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS published_quizzes (
      session_id TEXT PRIMARY KEY REFERENCES questionnaire_sessions(id) ON DELETE CASCADE,
      snapshot TEXT NOT NULL,
      revision INTEGER NOT NULL
    );
  `);
}
