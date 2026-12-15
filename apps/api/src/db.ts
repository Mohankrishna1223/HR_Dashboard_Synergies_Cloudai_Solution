import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

const RUNTIME_DIR =
  typeof __dirname !== 'undefined' ? __dirname : path.resolve(process.cwd(), 'src');
const ENV_FILE_PATH = path.resolve(RUNTIME_DIR, '../.env');

function readRuntimeEnv(key: string): string {
  const fromProcess = (process.env[key] || '').trim();
  if (fromProcess) return fromProcess;
  if (fs.existsSync(ENV_FILE_PATH)) {
    const parsed = dotenv.parse(fs.readFileSync(ENV_FILE_PATH));
    return (parsed[key] || '').trim();
  }
  return '';
}

function readSupabaseAdminKey(): string {
  return readRuntimeEnv('SUPABASE_SECRET_KEY') || readRuntimeEnv('SUPABASE_SERVICE_ROLE_KEY');
}

export function isSupabaseConfigured(): boolean {
  return Boolean(readRuntimeEnv('SUPABASE_URL') && readSupabaseAdminKey());
}

function getStorageBucket(): string {
  return readRuntimeEnv('SUPABASE_STORAGE_BUCKET') || 'hr-offers';
}

let cachedSupabase: SupabaseClient | null = null;
function getSupabase(): SupabaseClient {
  if (cachedSupabase) return cachedSupabase;
  const url = readRuntimeEnv('SUPABASE_URL');
  const key = readSupabaseAdminKey();
  if (!url || !key) {
    throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) must be set.');
  }
  cachedSupabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedSupabase;
}

// Local SQLite fallback (used only when SUPABASE_URL is not configured)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cachedSqlite: any = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getSqlite(): any {
  if (cachedSqlite) return cachedSqlite;
  // Lazy-require so Vercel Linux functions using Supabase never load native better-sqlite3
  if (typeof require === 'undefined') {
    throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must be set in serverless environments.');
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Database = require('better-sqlite3');
  const dataDir = path.resolve(RUNTIME_DIR, '../../../data');
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, 'synergy-hr.db');
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS oauth_tokens (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      provider TEXT NOT NULL,
      access_token TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      account_id TEXT NOT NULL,
      sender_email TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      approved_by TEXT,
      approved_at TEXT,
      project TEXT NOT NULL,
      project_subtitle TEXT NOT NULL DEFAULT '',
      position TEXT NOT NULL,
      duration TEXT NOT NULL,
      dates TEXT NOT NULL,
      mode_hours TEXT NOT NULL,
      reporting_to TEXT NOT NULL,
      logo_url TEXT NOT NULL DEFAULT '',
      banner_url TEXT NOT NULL DEFAULT '',
      banner_storage_path TEXT NOT NULL DEFAULT '',
      email_template_html TEXT NOT NULL DEFAULT '',
      offer_template_html TEXT NOT NULL DEFAULT '',
      total_recipients INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS campaign_recipients (
      id TEXT PRIMARY KEY,
      campaign_id TEXT NOT NULL,
      employee_id TEXT NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      pdf_filename TEXT NOT NULL,
      pdf_storage_path TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      zoho_message_id TEXT,
      error_reason TEXT,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      campaign_id TEXT,
      action TEXT NOT NULL,
      actor TEXT NOT NULL,
      details_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const campaignColumns = new Set(
    (db.prepare('PRAGMA table_info(campaigns)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  if (!campaignColumns.has('name')) db.exec(`ALTER TABLE campaigns ADD COLUMN name TEXT NOT NULL DEFAULT ''`);
  if (!campaignColumns.has('approved_by')) db.exec(`ALTER TABLE campaigns ADD COLUMN approved_by TEXT`);
  if (!campaignColumns.has('total_recipients')) {
    db.exec(`ALTER TABLE campaigns ADD COLUMN total_recipients INTEGER NOT NULL DEFAULT 0`);
  }
  if (!campaignColumns.has('email_template_html')) {
    db.exec(`ALTER TABLE campaigns ADD COLUMN email_template_html TEXT NOT NULL DEFAULT ''`);
  }
  if (!campaignColumns.has('offer_template_html')) {
    db.exec(`ALTER TABLE campaigns ADD COLUMN offer_template_html TEXT NOT NULL DEFAULT ''`);
  }
  if (!campaignColumns.has('banner_storage_path')) {
    db.exec(`ALTER TABLE campaigns ADD COLUMN banner_storage_path TEXT NOT NULL DEFAULT ''`);
  }

  const auditColumns = new Set(
    (db.prepare('PRAGMA table_info(audit_logs)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  if (auditColumns.has('event') && !auditColumns.has('action')) {
    db.exec(`ALTER TABLE audit_logs RENAME COLUMN event TO action`);
  }
  if (auditColumns.has('details') && !auditColumns.has('details_json')) {
    db.exec(`ALTER TABLE audit_logs RENAME COLUMN details TO details_json`);
  }

  cachedSqlite = db;
  return db;
}

export interface OAuthTokenRow {
  id: number;
  provider: string;
  access_token: string;
  refresh_token: string;
  expires_at: number;
  account_id: string;
  sender_email: string;
  updated_at: string;
}

export interface CampaignRow {
  id: string;
  name: string;
  status: string;
  approved_by: string | null;
  approved_at: string | null;
  project: string;
  project_subtitle: string;
  position: string;
  duration: string;
  dates: string;
  mode_hours: string;
  reporting_to: string;
  logo_url: string;
  banner_url: string;
  banner_storage_path: string;
  email_template_html: string;
  offer_template_html: string;
  total_recipients: number;
  created_at: string;
  updated_at: string;
}

export interface RecipientRow {
  id: string;
  campaign_id: string;
  employee_id: string;
  name: string;
  email: string;
  pdf_filename: string;
  pdf_storage_path: string;
  status: string;
  zoho_message_id: string | null;
  error_reason: string | null;
  attempt_count: number;
  updated_at: string;
}

export interface AuditLogRow {
  id: number;
  campaign_id: string | null;
  action: string;
  actor: string;
  details_json: string;
  created_at: string;
}

// --- Audit Logs ---
export async function logAudit(
  campaignId: string | null,
  action: string,
  actor: string,
  details: Record<string, unknown> = {}
): Promise<void> {
  const createdAt = new Date().toISOString();
  const detailsJson = JSON.stringify(details);

  if (isSupabaseConfigured()) {
    const { error } = await getSupabase().from('audit_logs').insert({
      campaign_id: campaignId,
      action,
      actor,
      details_json: detailsJson,
      created_at: createdAt,
    });
    if (error) throw new Error(`Supabase audit log failed: ${error.message}`);
    return;
  }

  getSqlite()
    .prepare(
      `INSERT INTO audit_logs (campaign_id, action, actor, details_json, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(campaignId, action, actor, detailsJson, createdAt);
}

// --- OAuth Tokens ---
export async function getOAuthToken(): Promise<OAuthTokenRow | null> {
  if (isSupabaseConfigured()) {
    const { data, error } = await getSupabase().from('oauth_tokens').select('*').eq('id', 1).maybeSingle();
    if (error) throw new Error(`Supabase oauth_tokens read failed: ${error.message}`);
    return (data as OAuthTokenRow | null) || null;
  }
  const row = getSqlite().prepare('SELECT * FROM oauth_tokens WHERE id = 1').get() as OAuthTokenRow | undefined;
  return row || null;
}

export async function upsertOAuthToken(token: Omit<OAuthTokenRow, 'id'>): Promise<void> {
  if (isSupabaseConfigured()) {
    const { error } = await getSupabase()
      .from('oauth_tokens')
      .upsert({ id: 1, ...token }, { onConflict: 'id' });
    if (error) throw new Error(`Supabase oauth_tokens upsert failed: ${error.message}`);
    return;
  }

  getSqlite()
    .prepare(`
      INSERT INTO oauth_tokens (id, provider, access_token, refresh_token, expires_at, account_id, sender_email, updated_at)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        access_token = excluded.access_token,
        refresh_token = excluded.refresh_token,
        expires_at = excluded.expires_at,
        account_id = excluded.account_id,
        sender_email = excluded.sender_email,
        updated_at = excluded.updated_at
    `)
    .run(
      token.provider,
      token.access_token,
      token.refresh_token,
      token.expires_at,
      token.account_id,
      token.sender_email,
      token.updated_at
    );
}

export async function updateOAuthAccessToken(accessToken: string, expiresAt: number): Promise<void> {
  const updatedAt = new Date().toISOString();
  if (isSupabaseConfigured()) {
    const { error } = await getSupabase()
      .from('oauth_tokens')
      .update({ access_token: accessToken, expires_at: expiresAt, updated_at: updatedAt })
      .eq('id', 1);
    if (error) throw new Error(`Supabase oauth_tokens update failed: ${error.message}`);
    return;
  }

  getSqlite()
    .prepare('UPDATE oauth_tokens SET access_token = ?, expires_at = ?, updated_at = ? WHERE id = 1')
    .run(accessToken, expiresAt, updatedAt);
}

// --- Campaigns & Recipients ---
export async function listCampaignsWithCounts(): Promise<
  Array<
    CampaignRow & {
      sent_count: number;
      failed_count: number;
      ambiguous_count: number;
      pending_count: number;
    }
  >
> {
  if (isSupabaseConfigured()) {
    const sb = getSupabase();
    const { data: campaigns, error: cmpErr } = await sb
      .from('campaigns')
      .select('*')
      .order('created_at', { ascending: false });
    if (cmpErr) throw new Error(`Supabase list campaigns failed: ${cmpErr.message}`);

    const { data: recipients, error: recErr } = await sb
      .from('campaign_recipients')
      .select('campaign_id, status');
    if (recErr) throw new Error(`Supabase list recipients failed: ${recErr.message}`);

    const counts = new Map<string, { sent: number; failed: number; ambiguous: number; pending: number }>();
    for (const r of (recipients || []) as Array<{ campaign_id: string; status: string }>) {
      const entry = counts.get(r.campaign_id) || { sent: 0, failed: 0, ambiguous: 0, pending: 0 };
      if (r.status === 'ACCEPTED_BY_ZOHO') entry.sent++;
      else if (r.status === 'FAILED') entry.failed++;
      else if (r.status === 'AMBIGUOUS') entry.ambiguous++;
      else if (r.status === 'PENDING' || r.status === 'QUEUED') entry.pending++;
      counts.set(r.campaign_id, entry);
    }

    return ((campaigns || []) as CampaignRow[]).map((c) => {
      const cnt = counts.get(c.id) || { sent: 0, failed: 0, ambiguous: 0, pending: 0 };
      return {
        ...c,
        sent_count: cnt.sent,
        failed_count: cnt.failed,
        ambiguous_count: cnt.ambiguous,
        pending_count: cnt.pending,
      };
    });
  }

  return getSqlite()
    .prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM campaign_recipients r WHERE r.campaign_id = c.id AND r.status = 'ACCEPTED_BY_ZOHO') AS sent_count,
        (SELECT COUNT(*) FROM campaign_recipients r WHERE r.campaign_id = c.id AND r.status = 'FAILED') AS failed_count,
        (SELECT COUNT(*) FROM campaign_recipients r WHERE r.campaign_id = c.id AND r.status = 'AMBIGUOUS') AS ambiguous_count,
        (SELECT COUNT(*) FROM campaign_recipients r WHERE r.campaign_id = c.id AND r.status IN ('PENDING', 'QUEUED')) AS pending_count
       FROM campaigns c
       ORDER BY c.created_at DESC`
    )
    .all();
}

type LetterCampaign = Pick<CampaignRow, 'id' | 'name' | 'created_at' | 'email_template_html' | 'offer_template_html'>;
type LetterRecipient = Pick<RecipientRow, 'id' | 'employee_id' | 'campaign_id' | 'status' | 'zoho_message_id'>;

export async function listEmployeeLetterHistory(employeeIds: string[]): Promise<{
  campaigns: LetterCampaign[];
  recipients: LetterRecipient[];
}> {
  const campaigns: LetterCampaign[] = [];
  const recipients: LetterRecipient[] = [];
  if (employeeIds.length === 0) return { campaigns, recipients };
  const batchSize = 50;

  if (isSupabaseConfigured()) {
    const sb = getSupabase();
    for (let offset = 0; offset < employeeIds.length; offset += batchSize) {
      const ids = employeeIds.slice(offset, offset + batchSize);
      let cursor = '';
      while (true) {
        const { data, error } = await sb.from('campaign_recipients')
          .select('id,employee_id,campaign_id,status,zoho_message_id')
          .in('employee_id', ids)
          .or('status.eq.ACCEPTED_BY_ZOHO,zoho_message_id.not.is.null,attempt_count.gt.1')
          .gt('id', cursor).order('id').limit(200);
        if (error) throw new Error(`Supabase employee letter history failed: ${error.message}`);
        if (!data.length) break;
        recipients.push(...data);
        cursor = data[data.length - 1].id;
      }
    }

    const confirmed = new Set(recipients.filter((row) => row.status === 'ACCEPTED_BY_ZOHO' || row.zoho_message_id).map(({ id }) => id));
    const reconciledCampaignIds = [...new Set(recipients.filter(({ id }) => !confirmed.has(id)).map(({ campaign_id }) => campaign_id))];
    for (let offset = 0; offset < reconciledCampaignIds.length; offset += batchSize) {
      let cursor = 0;
      while (true) {
        const { data, error } = await sb.from('audit_logs')
          .select('id,details_json')
          .eq('action', 'AMBIGUOUS_RECIPIENT_RECONCILED')
          .in('campaign_id', reconciledCampaignIds.slice(offset, offset + batchSize))
          .gt('id', cursor).order('id').limit(200);
        if (error) throw new Error(`Supabase letter reconciliation history failed: ${error.message}`);
        if (!data.length) break;
        for (const { details_json } of data) {
          try {
            const details = JSON.parse(details_json);
            if (details?.resolution === 'ACCEPTED_BY_ZOHO' && typeof details.recipientId === 'string') {
              confirmed.add(details.recipientId);
            }
          } catch (err) {
            if (!(err instanceof SyntaxError)) throw err;
            // An older or malformed audit payload cannot confirm a dispatch.
          }
        }
        cursor = data[data.length - 1].id;
      }
    }

    const issued = recipients.filter(({ id }) => confirmed.has(id));
    const campaignIds = [...new Set(issued.map(({ campaign_id }) => campaign_id))];
    for (let offset = 0; offset < campaignIds.length; offset += batchSize) {
      const { data, error } = await sb.from('campaigns')
        .select('id,name,created_at,email_template_html,offer_template_html')
        .in('id', campaignIds.slice(offset, offset + batchSize));
      if (error) throw new Error(`Supabase issued letter batches failed: ${error.message}`);
      campaigns.push(...data);
    }
    return { campaigns, recipients: issued };
  }

  const db = getSqlite();
  for (let offset = 0; offset < employeeIds.length; offset += batchSize) {
    const ids = employeeIds.slice(offset, offset + batchSize);
    const issued = db.prepare(
      `SELECT r.id, r.employee_id, r.campaign_id, r.status, r.zoho_message_id
       FROM campaign_recipients r
       WHERE r.employee_id IN (${ids.map(() => '?').join(', ')})
         AND (r.status = 'ACCEPTED_BY_ZOHO' OR NULLIF(r.zoho_message_id, '') IS NOT NULL OR (
           r.attempt_count > 1 AND EXISTS (
             SELECT 1 FROM audit_logs a
             WHERE a.campaign_id = r.campaign_id AND a.action = 'AMBIGUOUS_RECIPIENT_RECONCILED'
               AND CASE WHEN json_valid(a.details_json) THEN
                 json_extract(a.details_json, '$.recipientId') = r.id
                 AND json_extract(a.details_json, '$.resolution') = 'ACCEPTED_BY_ZOHO'
               ELSE 0 END
           )
         ))`
    ).all(...ids) as LetterRecipient[];
    recipients.push(...issued);
  }
  const campaignIds = [...new Set(recipients.map(({ campaign_id }) => campaign_id))];
  for (let offset = 0; offset < campaignIds.length; offset += batchSize) {
    const ids = campaignIds.slice(offset, offset + batchSize);
    campaigns.push(...db.prepare(
      `SELECT id, name, created_at, email_template_html, offer_template_html
       FROM campaigns WHERE id IN (${ids.map(() => '?').join(', ')})`
    ).all(...ids) as LetterCampaign[]);
  }
  return { campaigns, recipients };
}

export async function createCampaignWithRecipients(
  campaign: Omit<CampaignRow, 'approved_by' | 'approved_at' | 'updated_at'>,
  recipients: Array<Omit<RecipientRow, 'zoho_message_id' | 'error_reason' | 'attempt_count'>>
): Promise<void> {
  if (isSupabaseConfigured()) {
    const sb = getSupabase();
    const { error: cmpErr } = await sb.from('campaigns').insert({
      ...campaign,
      approved_by: null,
      approved_at: null,
      updated_at: campaign.created_at,
    });
    if (cmpErr) throw new Error(`Supabase insert campaign failed: ${cmpErr.message}`);

    if (recipients.length > 0) {
      const { error: recErr } = await sb.from('campaign_recipients').insert(
        recipients.map((r) => ({
          ...r,
          zoho_message_id: null,
          error_reason: null,
          attempt_count: 0,
        }))
      );
      if (recErr) {
        await sb.from('campaigns').delete().eq('id', campaign.id);
        throw new Error(`Supabase insert recipients failed: ${recErr.message}`);
      }
    }
    return;
  }

  const db = getSqlite();
  const insertCampaign = db.prepare(`
    INSERT INTO campaigns (
      id, name, project, project_subtitle, position, duration, dates, mode_hours, reporting_to,
      logo_url, banner_url, banner_storage_path, email_template_html, offer_template_html,
      status, total_recipients, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertRecipient = db.prepare(`
    INSERT INTO campaign_recipients (
      id, campaign_id, employee_id, name, email, pdf_filename, pdf_storage_path, status, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    insertCampaign.run(
      campaign.id,
      campaign.name,
      campaign.project,
      campaign.project_subtitle,
      campaign.position,
      campaign.duration,
      campaign.dates,
      campaign.mode_hours,
      campaign.reporting_to,
      campaign.logo_url,
      campaign.banner_url,
      campaign.banner_storage_path,
      campaign.email_template_html,
      campaign.offer_template_html,
      campaign.status,
      campaign.total_recipients,
      campaign.created_at
    );
    for (const r of recipients) {
      insertRecipient.run(
        r.id,
        r.campaign_id,
        r.employee_id,
        r.name,
        r.email,
        r.pdf_filename,
        r.pdf_storage_path,
        r.status,
        r.updated_at
      );
    }
  });
  tx();
}

export async function getCampaignById(id: string): Promise<CampaignRow | null> {
  if (isSupabaseConfigured()) {
    const { data, error } = await getSupabase().from('campaigns').select('*').eq('id', id).maybeSingle();
    if (error) throw new Error(`Supabase get campaign failed: ${error.message}`);
    return (data as CampaignRow | null) || null;
  }
  const row = getSqlite().prepare('SELECT * FROM campaigns WHERE id = ?').get(id) as CampaignRow | undefined;
  return row || null;
}

export async function getCampaignDetail(id: string): Promise<{
  campaign: CampaignRow;
  recipients: RecipientRow[];
  logs: AuditLogRow[];
} | null> {
  const campaign = await getCampaignById(id);
  if (!campaign) return null;

  if (isSupabaseConfigured()) {
    const sb = getSupabase();
    const [{ data: recipients, error: recErr }, { data: logs, error: logErr }] = await Promise.all([
      sb
        .from('campaign_recipients')
        .select('*')
        .eq('campaign_id', id)
        .order('employee_id', { ascending: true }),
      sb
        .from('audit_logs')
        .select('*')
        .eq('campaign_id', id)
        .order('id', { ascending: false })
        .limit(100),
    ]);
    if (recErr) throw new Error(`Supabase get recipients failed: ${recErr.message}`);
    if (logErr) throw new Error(`Supabase get logs failed: ${logErr.message}`);
    return {
      campaign,
      recipients: (recipients || []) as RecipientRow[],
      logs: (logs || []) as AuditLogRow[],
    };
  }

  const db = getSqlite();
  const recipients = db
    .prepare(
      `SELECT * FROM campaign_recipients
       WHERE campaign_id = ?
       ORDER BY rowid ASC`
    )
    .all(id) as RecipientRow[];
  const logs = db
    .prepare('SELECT * FROM audit_logs WHERE campaign_id = ? ORDER BY id DESC LIMIT 100')
    .all(id) as AuditLogRow[];

  return { campaign, recipients, logs };
}

export async function getRecipientById(campaignId: string, recipientId: string): Promise<RecipientRow | null> {
  if (isSupabaseConfigured()) {
    const { data, error } = await getSupabase()
      .from('campaign_recipients')
      .select('*')
      .eq('id', recipientId)
      .eq('campaign_id', campaignId)
      .maybeSingle();
    if (error) throw new Error(`Supabase get recipient failed: ${error.message}`);
    return (data as RecipientRow | null) || null;
  }
  const row = getSqlite()
    .prepare('SELECT * FROM campaign_recipients WHERE id = ? AND campaign_id = ?')
    .get(recipientId, campaignId) as RecipientRow | undefined;
  return row || null;
}

export async function getNextPendingRecipient(campaignId: string): Promise<RecipientRow | null> {
  if (isSupabaseConfigured()) {
    const { data, error } = await getSupabase()
      .from('campaign_recipients')
      .select('*')
      .eq('campaign_id', campaignId)
      .in('status', ['PENDING', 'QUEUED'])
      .order('employee_id', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(`Supabase get pending recipient failed: ${error.message}`);
    return (data as RecipientRow | null) || null;
  }
  const row = getSqlite()
    .prepare(
      `SELECT * FROM campaign_recipients
       WHERE campaign_id = ? AND status IN ('PENDING', 'QUEUED')
       ORDER BY rowid ASC LIMIT 1`
    )
    .get(campaignId) as RecipientRow | undefined;
  return row || null;
}

export async function updateCampaignFields(
  campaignId: string,
  fields: Partial<Pick<CampaignRow, 'status' | 'approved_by' | 'approved_at' | 'total_recipients' | 'updated_at'>>
): Promise<void> {
  if (isSupabaseConfigured()) {
    const { error } = await getSupabase().from('campaigns').update(fields).eq('id', campaignId);
    if (error) throw new Error(`Supabase update campaign failed: ${error.message}`);
    return;
  }
  const entries = Object.entries(fields).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return;
  const setSql = entries.map(([k]) => `${k} = ?`).join(', ');
  getSqlite()
    .prepare(`UPDATE campaigns SET ${setSql} WHERE id = ?`)
    .run(...entries.map(([, v]) => v), campaignId);
}

export async function updateRecipientFields(
  recipientId: string,
  fields: Partial<Pick<RecipientRow, 'status' | 'zoho_message_id' | 'error_reason' | 'attempt_count' | 'updated_at'>>
): Promise<void> {
  if (isSupabaseConfigured()) {
    const { error } = await getSupabase().from('campaign_recipients').update(fields).eq('id', recipientId);
    if (error) throw new Error(`Supabase update recipient failed: ${error.message}`);
    return;
  }
  const entries = Object.entries(fields).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return;
  const setSql = entries.map(([k]) => `${k} = ?`).join(', ');
  getSqlite()
    .prepare(`UPDATE campaign_recipients SET ${setSql} WHERE id = ?`)
    .run(...entries.map(([, v]) => v), recipientId);
}

export async function requeueFailedRecipients(campaignId: string): Promise<number> {
  const now = new Date().toISOString();
  if (isSupabaseConfigured()) {
    const { data, error } = await getSupabase()
      .from('campaign_recipients')
      .update({ status: 'PENDING', updated_at: now })
      .eq('campaign_id', campaignId)
      .eq('status', 'FAILED')
      .select('id');
    if (error) throw new Error(`Supabase requeue failed: ${error.message}`);
    return (data || []).length;
  }
  const res = getSqlite()
    .prepare(`UPDATE campaign_recipients SET status = 'PENDING', updated_at = ? WHERE campaign_id = ? AND status = 'FAILED'`)
    .run(now, campaignId);
  return res.changes;
}

export async function reconcileAmbiguousRecipient(
  campaignId: string,
  recipientId: string,
  resolution: 'ACCEPTED_BY_ZOHO' | 'FAILED'
): Promise<boolean> {
  const now = new Date().toISOString();
  if (isSupabaseConfigured()) {
    const { data, error } = await getSupabase()
      .from('campaign_recipients')
      .update({ status: resolution, error_reason: 'Manually reconciled by HR', updated_at: now })
      .eq('id', recipientId)
      .eq('campaign_id', campaignId)
      .eq('status', 'AMBIGUOUS')
      .select('id');
    if (error) throw new Error(`Supabase reconcile failed: ${error.message}`);
    return (data || []).length > 0;
  }
  const res = getSqlite()
    .prepare(
      `UPDATE campaign_recipients
       SET status = ?, error_reason = 'Manually reconciled by HR', updated_at = ?
       WHERE id = ? AND campaign_id = ? AND status = 'AMBIGUOUS'`
    )
    .run(resolution, now, recipientId, campaignId);
  return res.changes > 0;
}

export async function countRecipientsWithStatuses(campaignId: string, statuses: string[]): Promise<number> {
  if (isSupabaseConfigured()) {
    const { count, error } = await getSupabase()
      .from('campaign_recipients')
      .select('id', { count: 'exact', head: true })
      .eq('campaign_id', campaignId)
      .in('status', statuses);
    if (error) throw new Error(`Supabase count recipients failed: ${error.message}`);
    return count || 0;
  }
  const placeholders = statuses.map(() => '?').join(', ');
  const row = getSqlite()
    .prepare(`SELECT COUNT(*) AS cnt FROM campaign_recipients WHERE campaign_id = ? AND status IN (${placeholders})`)
    .get(campaignId, ...statuses) as { cnt: number };
  return row.cnt;
}

export async function deleteRecipientRecord(campaignId: string, recipientId: string): Promise<RecipientRow | null> {
  const existing = await getRecipientById(campaignId, recipientId);
  if (!existing) return null;

  if (isSupabaseConfigured()) {
    const sb = getSupabase();
    const { error } = await sb
      .from('campaign_recipients')
      .delete()
      .eq('id', recipientId)
      .eq('campaign_id', campaignId);
    if (error) throw new Error(`Supabase delete recipient failed: ${error.message}`);
    const { count } = await sb
      .from('campaign_recipients')
      .select('id', { count: 'exact', head: true })
      .eq('campaign_id', campaignId);
    await sb.from('campaigns').update({ total_recipients: count || 0 }).eq('id', campaignId);
    return existing;
  }

  const db = getSqlite();
  db.prepare('DELETE FROM campaign_recipients WHERE id = ? AND campaign_id = ?').run(recipientId, campaignId);
  const cnt = (
    db.prepare('SELECT COUNT(*) AS cnt FROM campaign_recipients WHERE campaign_id = ?').get(campaignId) as { cnt: number }
  ).cnt;
  db.prepare('UPDATE campaigns SET total_recipients = ? WHERE id = ?').run(cnt, campaignId);
  return existing;
}

export async function deleteCampaignRecord(campaignId: string): Promise<boolean> {
  const existing = await getCampaignById(campaignId);
  if (!existing) return false;

  if (isSupabaseConfigured()) {
    const sb = getSupabase();
    await sb.from('audit_logs').delete().eq('campaign_id', campaignId);
    const { error } = await sb.from('campaigns').delete().eq('id', campaignId);
    if (error) throw new Error(`Supabase delete campaign failed: ${error.message}`);
    return true;
  }

  const db = getSqlite();
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM audit_logs WHERE campaign_id = ?').run(campaignId);
    db.prepare('DELETE FROM campaigns WHERE id = ?').run(campaignId);
  });
  tx();
  return true;
}

// --- Private Binary File Storage (Supabase Storage or local storage/campaigns) ---
const LOCAL_STORAGE_ROOT = path.resolve(RUNTIME_DIR, '../../../storage/campaigns');

export async function saveCampaignFile(
  campaignId: string,
  filename: string,
  buffer: Buffer,
  contentType: string
): Promise<string> {
  const safeName = path.basename(filename);
  if (isSupabaseConfigured()) {
    const objectKey = `${path.basename(campaignId)}/${safeName}`;
    const { error } = await getSupabase()
      .storage.from(getStorageBucket())
      .upload(objectKey, buffer, { contentType, upsert: true });
    if (error) throw new Error(`Supabase Storage upload failed (${objectKey}): ${error.message}`);
    return objectKey;
  }

  const campaignDir = path.join(LOCAL_STORAGE_ROOT, path.basename(campaignId));
  fs.mkdirSync(campaignDir, { recursive: true });
  const dest = path.join(campaignDir, safeName);
  fs.writeFileSync(dest, buffer);
  return dest;
}

export async function readStoredFile(storagePath: string): Promise<Buffer | null> {
  if (!storagePath) return null;
  if (isSupabaseConfigured()) {
    const { data, error } = await getSupabase().storage.from(getStorageBucket()).download(storagePath);
    if (error || !data) return null;
    return Buffer.from(await data.arrayBuffer());
  }

  if (!fs.existsSync(storagePath)) return null;
  return fs.readFileSync(storagePath);
}

export async function deleteStoredFile(storagePath: string): Promise<void> {
  if (!storagePath) return;
  if (isSupabaseConfigured()) {
    await getSupabase().storage.from(getStorageBucket()).remove([storagePath]);
    return;
  }
  if (fs.existsSync(storagePath)) {
    fs.rmSync(storagePath, { force: true });
  }
}

export async function deleteCampaignFiles(campaignId: string): Promise<void> {
  const folder = path.basename(campaignId);
  if (isSupabaseConfigured()) {
    const sb = getSupabase();
    const bucket = getStorageBucket();
    const { data: items } = await sb.storage.from(bucket).list(folder, { limit: 1000 });
    if (items && items.length > 0) {
      await sb.storage.from(bucket).remove(items.map((item) => `${folder}/${item.name}`));
    }
    return;
  }

  const campaignDir = path.join(LOCAL_STORAGE_ROOT, folder);
  if (fs.existsSync(campaignDir)) {
    fs.rmSync(campaignDir, { recursive: true, force: true });
  }
}
