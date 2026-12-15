import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import multer from 'multer';
import {
  countRecipientsWithStatuses,
  createCampaignWithRecipients,
  deleteCampaignFiles,
  deleteCampaignRecord,
  deleteRecipientRecord,
  deleteStoredFile,
  getCampaignById,
  getCampaignDetail,
  getOAuthToken,
  getRecipientById,
  isSupabaseConfigured,
  listCampaignsWithCounts,
  listEmployeeLetterHistory,
  logAudit,
  readStoredFile,
  reconcileAmbiguousRecipient,
  requeueFailedRecipients,
  saveCampaignFile,
  updateCampaignFields,
  updateRecipientFields,
} from './db.js';
import { validateCampaignSpreadsheet } from './validator.js';
import {
  buildOfferSubject,
  DEFAULT_APPOINTMENT_EMAIL_TEMPLATE_HTML,
  DEFAULT_APPOINTMENT_LETTER_TEMPLATE_HTML,
  DEFAULT_EMAIL_TEMPLATE_HTML,
  DEFAULT_OFFER_LETTER_TEMPLATE_HTML,
  detectCampaignLetterType,
  getTemplatesForLetterType,
  type LetterType,
  renderOfferEmailHtml,
  renderOfferLetterHtml,
  resolveApiAssetPath,
  resolveBannerUrl,
  SUPPORTED_PLACEHOLDERS,
} from './template.js';
import {
  deleteEmployeeFromDynamo,
  describeEmployeeTable,
  type EmployeeRecord,
  ensureProductionEmployeeTable,
  isDynamoConfigured,
  listEmployeesFromDynamo,
  upsertEmployeeInDynamo,
} from './dynamodb.js';
import { generateOfferPdfBuffers } from './pdf.js';
import {
  buildZohoAuthUrl,
  exchangeCodeForTokens,
  isZohoSmtpConfigured,
  sendSingleOfferEmail,
  ZohoAmbiguousError,
  ZohoRateLimitError,
} from './zoho.js';
import { sendNextCampaignRecipient } from './queue.js';

const RUNTIME_DIR =
  typeof __dirname !== 'undefined' ? __dirname : path.resolve(process.cwd(), 'src');
const ENV_FILE_PATH = path.resolve(RUNTIME_DIR, '../.env');
if (fs.existsSync(ENV_FILE_PATH)) {
  dotenv.config({ path: ENV_FILE_PATH });
}
dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 4000;
const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
const HR_ADMIN_PASSWORD = process.env.HR_ADMIN_PASSWORD || 'change-this-admin-password';

const ALLOWED_ORIGINS = new Set([
  FRONTEND_URL,
  'http://localhost:5173',
  'https://hr.synergycloudai.com',
]);

app.use(
  cors({
    origin: (origin, callback) => {
      if (
        !origin ||
        ALLOWED_ORIGINS.has(origin) ||
        /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)
      ) {
        callback(null, true);
        return;
      }
      callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
  })
);
app.use(express.json());

// Signed stateless session tokens & OAuth state (serverless-safe across Vercel invocations)
const revokedAdminTokens = new Set<string>();
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

function getTokenSecret(): string {
  return process.env.SESSION_SECRET || HR_ADMIN_PASSWORD;
}

function createSignedToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'HR_ADMIN',
      nonce: crypto.randomBytes(12).toString('hex'),
      exp: Date.now() + SESSION_TTL_MS,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getTokenSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function isValidAdminToken(token: string): boolean {
  if (!token || revokedAdminTokens.has(token)) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getTokenSecret()).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'HR_ADMIN' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function createSignedOAuthState(): string {
  const payload = Buffer.from(
    JSON.stringify({
      purpose: 'ZOHO_OAUTH',
      nonce: crypto.randomBytes(12).toString('hex'),
      exp: Date.now() + OAUTH_STATE_TTL_MS,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getTokenSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function isValidOAuthState(state: string): boolean {
  const parts = state.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getTokenSecret()).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      purpose?: string;
      exp?: number;
    };
    return parsed.purpose === 'ZOHO_OAUTH' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : queryToken;

  if (!token || !isValidAdminToken(token)) {
    res.status(401).json({ error: 'Unauthorized: HR Administrator login required.' });
    return;
  }
  next();
}

// Multer in-memory upload
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 105,
  },
});

// --- Health, Assets & Auth ---
app.get('/api/assets/logo.png', (_req, res) => {
  const logoPath = resolveApiAssetPath('synergy-company-logo.png');
  if (!fs.existsSync(logoPath)) {
    res.status(404).end();
    return;
  }
  res.sendFile(logoPath);
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'Synergy HR Mail Automation API',
    storageMode: isSupabaseConfigured() ? 'supabase' : 'local-sqlite',
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/auth/login', async (req, res) => {
  const { password } = req.body as { password?: string };
  if (!password || password !== HR_ADMIN_PASSWORD) {
    res.status(401).json({ error: 'Invalid HR administrator password.' });
    return;
  }
  const token = createSignedToken();
  await logAudit(null, 'HR_LOGIN', 'hr-admin', {});
  res.json({ token, role: 'HR_ADMIN' });
});

app.post('/api/auth/logout', requireAdminAuth, (req, res) => {
  const token = req.headers.authorization?.slice(7);
  if (token) revokedAdminTokens.add(token);
  res.json({ ok: true });
});

// --- Synergy Learn Approver Single-Use Ticket Proxy ---
app.post('/api/approvals/ticket', requireAdminAuth, async (req, res) => {
  const approverApiKey = (process.env.SYNERGY_APPROVER_API_KEY || '').trim();
  if (!approverApiKey) {
    res.status(500).json({ error: 'SYNERGY_APPROVER_API_KEY is not configured in server environment variables.' });
    return;
  }

  const learnBaseUrl = (process.env.SYNERGY_LEARN_BASE_URL || 'https://learn.synergycloudai.com').replace(
    /\/+$/,
    ''
  );
  const body = (req.body || {}) as {
    reviewer_name?: string;
    target_tab?: string;
    embed?: boolean;
  };
  const reviewerName = (body.reviewer_name || 'HR Admin').trim() || 'HR Admin';
  const targetTab = body.target_tab === 'approvals' ? 'approvals' : 'permissions';
  const embed = body.embed !== false;

  try {
    const upstreamRes = await fetch(`${learnBaseUrl}/api/auth/approver-ticket`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Approver-Api-Key': approverApiKey,
      },
      body: JSON.stringify({
        reviewer_name: reviewerName,
        target_tab: targetTab,
        embed,
      }),
    });

    const rawText = await upstreamRes.text();
    let parsed: { launch_url?: string; detail?: string; error?: string } = {};
    try {
      parsed = JSON.parse(rawText) as { launch_url?: string; detail?: string; error?: string };
    } catch {
      parsed = {};
    }

    if (!upstreamRes.ok || !parsed.launch_url) {
      const upstreamReason = parsed.error || parsed.detail || rawText || upstreamRes.statusText;
      res.status(upstreamRes.status >= 400 ? upstreamRes.status : 502).json({
        error: `Approver ticket request failed (${upstreamRes.status}): ${upstreamReason}`,
      });
      return;
    }

    const launchUrl = /^https?:\/\//i.test(parsed.launch_url)
      ? parsed.launch_url
      : `${learnBaseUrl}${parsed.launch_url.startsWith('/') ? '' : '/'}${parsed.launch_url}`;

    await logAudit(null, 'APPROVER_TICKET_ISSUED', 'hr-admin', {
      reviewerName,
      targetTab,
      embed,
    });

    res.json({
      launchUrl,
      launch_url: parsed.launch_url,
      targetTab,
    });
  } catch (err) {
    res.status(502).json({
      error: `Failed to reach Synergy Learn approver endpoint: ${(err as Error).message}`,
    });
  }
});

// --- Zoho OAuth 2.0 (India Data Centre) ---
app.get('/api/zoho/status', requireAdminAuth, async (_req, res) => {
  const row = await getOAuthToken();
  const overrideSender = (process.env.ZOHO_SENDER_EMAIL || '').trim();
  const smtpConfigured = isZohoSmtpConfigured();
  res.json({
    connected: Boolean(row),
    senderEmail: overrideSender || row?.sender_email || null,
    accountId: row?.account_id || null,
    updatedAt: row?.updated_at || null,
    smtpConfigured,
  });
});

app.get('/api/zoho/connect', requireAdminAuth, (_req, res) => {
  if (!process.env.ZOHO_CLIENT_ID || process.env.ZOHO_CLIENT_ID === 'your_zoho_client_id_here') {
    res.status(400).json({ error: 'ZOHO_CLIENT_ID is not configured in environment variables yet.' });
    return;
  }
  const state = createSignedOAuthState();
  const authUrl = buildZohoAuthUrl(state);
  res.json({ authUrl });
});

app.get('/api/zoho/callback', async (req, res) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';

  if (!code || !state || !isValidOAuthState(state)) {
    res.status(400).send('Invalid or expired Zoho OAuth callback state.');
    return;
  }

  try {
    const info = await exchangeCodeForTokens(code);
    await logAudit(null, 'ZOHO_CONNECTED', 'hr-admin', info);
    res.redirect(`${FRONTEND_URL}/?zoho=connected`);
  } catch (err) {
    res.status(500).send(`Zoho OAuth connection failed: ${(err as Error).message}`);
  }
});

// --- Templates & Campaigns ---
app.get('/api/templates/defaults', requireAdminAuth, (_req, res) => {
  res.json({
    emailTemplateHtml: DEFAULT_EMAIL_TEMPLATE_HTML,
    offerTemplateHtml: DEFAULT_OFFER_LETTER_TEMPLATE_HTML,
    appointmentEmailTemplateHtml: DEFAULT_APPOINTMENT_EMAIL_TEMPLATE_HTML,
    appointmentLetterTemplateHtml: DEFAULT_APPOINTMENT_LETTER_TEMPLATE_HTML,
    placeholders: SUPPORTED_PLACEHOLDERS,
  });
});

app.get('/api/campaigns', requireAdminAuth, async (_req, res) => {
  const campaigns = (await listCampaignsWithCounts()).map((c) => ({
    ...c,
    letterType: detectCampaignLetterType(c.email_template_html, c.offer_template_html),
  }));
  res.json({ campaigns });
});

app.post(
  '/api/campaigns',
  requireAdminAuth,
  upload.fields([
    { name: 'spreadsheet', maxCount: 1 },
    { name: 'bannerImage', maxCount: 1 },
  ]),
  async (req, res) => {
    const files = req.files as {
      spreadsheet?: Express.Multer.File[];
      bannerImage?: Express.Multer.File[];
    };

    const spreadsheetFile = files?.spreadsheet?.[0];
    const bannerImageFile = files?.bannerImage?.[0];

    if (!spreadsheetFile) {
      res.status(400).json({ error: 'Spreadsheet file (.xlsx or .csv) is required.' });
      return;
    }

    if (bannerImageFile && !/\.(png|jpe?g|webp|gif)$/i.test(bannerImageFile.originalname)) {
      res.status(400).json({ error: 'Banner image must be a .png, .jpg, .jpeg, .webp, or .gif file.' });
      return;
    }

    const body = req.body as Record<string, string>;
    const requiredFields = [
      'name',
      'project',
      'projectSubtitle',
      'position',
      'duration',
      'dates',
      'modeHours',
      'reportingTo',
    ];

    for (const field of requiredFields) {
      if (!body[field] || !body[field].trim()) {
        res.status(400).json({ error: `Campaign field "${field}" is required.` });
        return;
      }
    }

    const letterType: LetterType =
      body.letterType === 'appointment_letter' ? 'appointment_letter' : 'offer_letter';
    const report = validateCampaignSpreadsheet(spreadsheetFile.buffer, letterType);

    if (!report.valid) {
      res.status(422).json({
        error: 'Spreadsheet validation failed. Fix the reported issues and re-upload.',
        validation: report,
      });
      return;
    }

    const { emailTemplateHtml, offerTemplateHtml } = getTemplatesForLetterType(letterType);
    const logoUrl = body.logoUrl?.trim() || '';
    const bannerUrl = body.bannerUrl?.trim() || '';
    const campaignId = `cmp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    const pdfJobs = report.recipients.map((r) => {
      const recId = `rec_${crypto.randomBytes(6).toString('hex')}`;
      const offerHtml = renderOfferLetterHtml({
        candidateName: r.name,
        employeeId: r.employeeId,
        candidateEmail: r.email,
        project: body.project.trim(),
        projectSubtitle: body.projectSubtitle.trim(),
        position: body.position.trim(),
        duration: body.duration.trim(),
        dates: body.dates.trim(),
        modeHours: body.modeHours.trim(),
        reportingTo: body.reportingTo.trim(),
        logoUrl,
        bannerUrl,
        offerTemplateHtml,
        letterType,
      });
      return {
        recId,
        recipient: r,
        html: offerHtml,
      };
    });

    let bannerStoragePath = '';
    const recipientRows: Array<{
      id: string;
      campaign_id: string;
      employee_id: string;
      name: string;
      email: string;
      pdf_filename: string;
      pdf_storage_path: string;
      status: string;
      updated_at: string;
    }> = [];

    const now = new Date().toISOString();

    try {
      if (bannerImageFile) {
        const bannerExt = path.extname(bannerImageFile.originalname).toLowerCase() || '.png';
        bannerStoragePath = await saveCampaignFile(
          campaignId,
          `banner${bannerExt}`,
          bannerImageFile.buffer,
          bannerImageFile.mimetype || 'image/png'
        );
      }

      const pdfBuffers = await generateOfferPdfBuffers(
        pdfJobs.map((j) => ({ id: j.recId, html: j.html }))
      );

      for (const job of pdfJobs) {
        const pdfBuf = pdfBuffers.get(job.recId);
        if (!pdfBuf) {
          throw new Error(`Missing generated PDF buffer for ${job.recipient.employeeId}`);
        }
        const safeFilename = path.basename(job.recipient.pdfFilename);
        const pdfStoragePath = await saveCampaignFile(campaignId, safeFilename, pdfBuf, 'application/pdf');
        recipientRows.push({
          id: job.recId,
          campaign_id: campaignId,
          employee_id: job.recipient.employeeId,
          name: job.recipient.name,
          email: job.recipient.email,
          pdf_filename: safeFilename,
          pdf_storage_path: pdfStoragePath,
          status: 'PENDING',
          updated_at: now,
        });
      }

      await createCampaignWithRecipients(
        {
          id: campaignId,
          name: body.name.trim(),
          project: body.project.trim(),
          project_subtitle: body.projectSubtitle.trim(),
          position: body.position.trim(),
          duration: body.duration.trim(),
          dates: body.dates.trim(),
          mode_hours: body.modeHours.trim(),
          reporting_to: body.reportingTo.trim(),
          logo_url: logoUrl,
          banner_url: bannerUrl,
          banner_storage_path: bannerStoragePath,
          email_template_html: emailTemplateHtml,
          offer_template_html: offerTemplateHtml,
          status: 'VALIDATED',
          total_recipients: recipientRows.length,
          created_at: now,
        },
        recipientRows
      );
    } catch (err) {
      await deleteCampaignFiles(campaignId);
      res.status(500).json({
        error: `Failed to generate or store offer letter PDFs: ${(err as Error).message}`,
      });
      return;
    }

    await logAudit(campaignId, 'CAMPAIGN_GENERATED_AND_VALIDATED', 'hr-admin', {
      letterType,
      totalRecipients: report.recipients.length,
      warnings: report.warnings,
    });

    res.status(201).json({
      campaignId,
      letterType,
      validation: report,
    });
  }
);

app.get('/api/campaigns/:id', requireAdminAuth, async (req, res) => {
  const campaignId = String(req.params.id);
  const detail = await getCampaignDetail(campaignId);
  if (!detail) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }

  res.json({
    campaign: {
      ...detail.campaign,
      letterType: detectCampaignLetterType(detail.campaign.email_template_html, detail.campaign.offer_template_html),
    },
    recipients: detail.recipients.map((r) => ({
      id: r.id,
      employee_id: r.employee_id,
      name: r.name,
      email: r.email,
      pdf_filename: r.pdf_filename,
      status: r.status,
      zoho_message_id: r.zoho_message_id,
      error_reason: r.error_reason,
      attempt_count: r.attempt_count,
      updated_at: r.updated_at,
    })),
    logs: detail.logs,
    isProcessing: detail.campaign.status === 'SENDING',
  });
});

// --- Preview HTML Email & Private PDF ---
app.get('/api/campaigns/:id/recipients/:recipientId/preview', requireAdminAuth, async (req, res) => {
  const campaignId = String(req.params.id);
  const recipientId = String(req.params.recipientId);

  const campaign = await getCampaignById(campaignId);
  const recipient = await getRecipientById(campaignId, recipientId);

  if (!campaign || !recipient) {
    res.status(404).json({ error: 'Recipient or campaign not found.' });
    return;
  }

  const letterType = detectCampaignLetterType(campaign.email_template_html, campaign.offer_template_html);
  const subject = buildOfferSubject(campaign.project, letterType, campaign.position);
  const resolvedBanner = await resolveBannerUrl(campaign.banner_storage_path, campaign.banner_url);
  const html = renderOfferEmailHtml({
    candidateName: recipient.name,
    employeeId: recipient.employee_id,
    candidateEmail: recipient.email,
    project: campaign.project,
    projectSubtitle: campaign.project_subtitle,
    position: campaign.position,
    duration: campaign.duration,
    dates: campaign.dates,
    modeHours: campaign.mode_hours,
    reportingTo: campaign.reporting_to,
    logoUrl: campaign.logo_url,
    bannerUrl: resolvedBanner,
    emailTemplateHtml: campaign.email_template_html,
    letterType,
  });

  res.json({
    recipient: {
      id: recipient.id,
      employeeId: recipient.employee_id,
      name: recipient.name,
      email: recipient.email,
      pdfFilename: recipient.pdf_filename,
    },
    subject,
    html,
  });
});

app.get('/api/campaigns/:id/recipients/:recipientId/pdf', requireAdminAuth, async (req, res) => {
  const campaignId = String(req.params.id);
  const recipientId = String(req.params.recipientId);

  const recipient = await getRecipientById(campaignId, recipientId);
  if (!recipient) {
    res.status(404).json({ error: 'PDF file not found.' });
    return;
  }

  const pdfBuffer = await readStoredFile(recipient.pdf_storage_path);
  if (!pdfBuffer) {
    res.status(404).json({ error: 'PDF file not found.' });
    return;
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Disposition', `inline; filename="${recipient.pdf_filename}"`);
  res.send(pdfBuffer);
});

// --- Explicit HR Approval & Serverless Step Dispatch ---
app.post('/api/campaigns/:id/approve-and-send', requireAdminAuth, async (req, res) => {
  const zohoConnected = await getOAuthToken();
  if (!zohoConnected) {
    res.status(400).json({ error: 'Connect your Zoho Mail account before approving and sending.' });
    return;
  }

  const campaignId = String(req.params.id);
  const campaign = await getCampaignById(campaignId);
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }

  if (campaign.status !== 'VALIDATED' && campaign.status !== 'PAUSED_PROVIDER_LIMIT') {
    res.status(400).json({ error: `Cannot approve campaign in status "${campaign.status}".` });
    return;
  }

  const approvedAt = new Date().toISOString();
  await updateCampaignFields(campaign.id, {
    status: 'SENDING',
    approved_by: 'hr-admin',
    approved_at: approvedAt,
    updated_at: approvedAt,
  });

  await logAudit(campaign.id, 'CAMPAIGN_APPROVED_BY_HR', 'hr-admin', { approvedAt });

  res.json({ ok: true, status: 'SENDING', approvedAt });
});

app.post('/api/campaigns/:id/send-next', requireAdminAuth, async (req, res) => {
  const zohoConnected = await getOAuthToken();
  if (!zohoConnected) {
    res.status(400).json({ error: 'Connect your Zoho Mail account before sending.' });
    return;
  }

  const campaignId = String(req.params.id);
  try {
    const result = await sendNextCampaignRecipient(campaignId);
    res.json(result);
  } catch (err) {
    const message = (err as Error).message;
    const statusCode = message === 'Campaign not found.' ? 404 : 400;
    res.status(statusCode).json({ error: message });
  }
});

// --- Safe Retry (FAILED items only; never re-sends ACCEPTED_BY_ZOHO or AMBIGUOUS) ---
app.post('/api/campaigns/:id/retry-failed', requireAdminAuth, async (req, res) => {
  const campaignId = String(req.params.id);
  const campaign = await getCampaignById(campaignId);

  if (!campaign || !campaign.approved_at) {
    res.status(400).json({ error: 'Campaign must be approved before retrying failed items.' });
    return;
  }

  const requeuedCount = await requeueFailedRecipients(campaign.id);
  if (requeuedCount === 0) {
    res.status(400).json({ error: 'No FAILED recipients available to retry.' });
    return;
  }

  await updateCampaignFields(campaign.id, {
    status: 'SENDING',
    updated_at: new Date().toISOString(),
  });
  await logAudit(campaign.id, 'RETRY_FAILED_TRIGGERED', 'hr-admin', { requeuedCount });

  res.json({ ok: true, status: 'SENDING', requeuedCount });
});

// Reconcile an AMBIGUOUS recipient manually after checking Zoho Sent folder
app.post('/api/campaigns/:id/recipients/:recipientId/reconcile', requireAdminAuth, async (req, res) => {
  const { resolution } = req.body as { resolution?: 'ACCEPTED_BY_ZOHO' | 'FAILED' };
  if (resolution !== 'ACCEPTED_BY_ZOHO' && resolution !== 'FAILED') {
    res.status(400).json({ error: 'Resolution must be ACCEPTED_BY_ZOHO or FAILED.' });
    return;
  }

  const campaignId = String(req.params.id);
  const recipientId = String(req.params.recipientId);
  const updated = await reconcileAmbiguousRecipient(campaignId, recipientId, resolution);

  if (!updated) {
    res.status(404).json({ error: 'Ambiguous recipient not found.' });
    return;
  }

  await logAudit(campaignId, 'AMBIGUOUS_RECIPIENT_RECONCILED', 'hr-admin', {
    recipientId,
    resolution,
  });

  res.json({ ok: true });
});

// --- Delete Campaign Batch ---
app.delete('/api/campaigns/:id', requireAdminAuth, async (req, res) => {
  const campaignId = String(req.params.id);
  const campaign = await getCampaignById(campaignId);
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }

  if (campaign.status === 'SENDING') {
    res.status(409).json({ error: 'Cannot delete a campaign while it is actively sending.' });
    return;
  }

  await deleteCampaignRecord(campaignId);
  await deleteCampaignFiles(campaignId);

  res.json({ ok: true });
});

// --- Remove Specific Recipient from Batch ---
app.delete('/api/campaigns/:id/recipients/:recipientId', requireAdminAuth, async (req, res) => {
  const campaignId = String(req.params.id);
  const recipientId = String(req.params.recipientId);

  const campaign = await getCampaignById(campaignId);
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  if (campaign.status === 'SENDING') {
    res.status(409).json({ error: 'Cannot remove a recipient while the campaign is actively sending.' });
    return;
  }

  const removed = await deleteRecipientRecord(campaignId, recipientId);
  if (!removed) {
    res.status(404).json({ error: 'Recipient not found in this campaign.' });
    return;
  }

  await deleteStoredFile(removed.pdf_storage_path);
  await logAudit(campaignId, 'RECIPIENT_REMOVED', 'hr-admin', {
    employeeId: removed.employee_id,
    email: removed.email,
  });

  res.json({ ok: true });
});

// --- Resend to a Specific Recipient ---
app.post('/api/campaigns/:id/recipients/:recipientId/resend', requireAdminAuth, async (req, res) => {
  const campaignId = String(req.params.id);
  const recipientId = String(req.params.recipientId);

  const zohoConnected = await getOAuthToken();
  if (!zohoConnected) {
    res.status(400).json({ error: 'Connect your Zoho Mail account before resending.' });
    return;
  }

  const campaign = await getCampaignById(campaignId);
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }

  if (campaign.status === 'SENDING') {
    res.status(409).json({ error: 'Campaign is currently sending. Wait for the batch to finish first.' });
    return;
  }

  if (!campaign.approved_at) {
    res.status(400).json({ error: 'Approve and send the campaign first before resending an individual recipient.' });
    return;
  }

  const recipient = await getRecipientById(campaignId, recipientId);
  if (!recipient) {
    res.status(404).json({ error: 'Recipient not found in this campaign.' });
    return;
  }

  const letterType = detectCampaignLetterType(campaign.email_template_html, campaign.offer_template_html);
  const subject = buildOfferSubject(campaign.project, letterType, campaign.position);
  const resolvedBanner = await resolveBannerUrl(campaign.banner_storage_path, campaign.banner_url);
  const htmlContent = renderOfferEmailHtml({
    candidateName: recipient.name,
    employeeId: recipient.employee_id,
    candidateEmail: recipient.email,
    project: campaign.project,
    projectSubtitle: campaign.project_subtitle,
    position: campaign.position,
    duration: campaign.duration,
    dates: campaign.dates,
    modeHours: campaign.mode_hours,
    reportingTo: campaign.reporting_to,
    logoUrl: campaign.logo_url,
    bannerUrl: resolvedBanner,
    emailTemplateHtml: campaign.email_template_html,
    letterType,
  });

  try {
    const result = await sendSingleOfferEmail({
      toAddress: recipient.email,
      subject,
      htmlContent,
      pdfPath: recipient.pdf_storage_path,
      pdfFilename: recipient.pdf_filename,
    });

    const now = new Date().toISOString();
    await updateRecipientFields(recipient.id, {
      status: 'ACCEPTED_BY_ZOHO',
      zoho_message_id: result.messageId,
      error_reason: null,
      attempt_count: recipient.attempt_count + 1,
      updated_at: now,
    });

    const remaining = await countRecipientsWithStatuses(campaignId, [
      'PENDING',
      'QUEUED',
      'FAILED',
      'AMBIGUOUS',
    ]);
    if (remaining === 0) {
      await updateCampaignFields(campaignId, {
        status: 'COMPLETED',
        updated_at: now,
      });
    }

    await logAudit(campaignId, 'EMAIL_RESENT_INDIVIDUAL', 'hr-admin', {
      employeeId: recipient.employee_id,
      email: recipient.email,
      zohoMessageId: result.messageId,
    });

    res.json({ ok: true, messageId: result.messageId });
  } catch (err) {
    const error = err as Error;
    const now = new Date().toISOString();
    const nextStatus = err instanceof ZohoAmbiguousError ? 'AMBIGUOUS' : 'FAILED';

    await updateRecipientFields(recipient.id, {
      status: nextStatus,
      error_reason: error.message,
      attempt_count: recipient.attempt_count + 1,
      updated_at: now,
    });

    await logAudit(campaignId, 'EMAIL_RESEND_FAILED', 'hr-admin', {
      employeeId: recipient.employee_id,
      email: recipient.email,
      reason: error.message,
    });

    const statusCode = err instanceof ZohoRateLimitError ? 429 : 502;
    res.status(statusCode).json({ error: error.message });
  }
});

// --- Production DynamoDB Employee Table & Directory ---
app.get('/api/employees/table-status', requireAdminAuth, async (_req, res) => {
  try {
    const table = await describeEmployeeTable();
    res.json({ table });
  } catch (err) {
    res.status(502).json({ error: `Failed to inspect DynamoDB table: ${(err as Error).message}` });
  }
});

app.post('/api/employees/table/provision', requireAdminAuth, async (_req, res) => {
  if (!isDynamoConfigured()) {
    res.status(503).json({
      error:
        'AWS DynamoDB credentials are not configured. Set AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and DYNAMODB_EMPLOYEES_TABLE in server environment variables.',
    });
    return;
  }

  try {
    const table = await ensureProductionEmployeeTable();
    await logAudit(null, 'DYNAMODB_EMPLOYEE_TABLE_PROVISIONED', 'hr-admin', {
      tableName: table.tableName,
      region: table.region,
      tableStatus: table.tableStatus,
    });
    res.json({ ok: true, table });
  } catch (err) {
    res.status(502).json({ error: `DynamoDB table provisioning failed: ${(err as Error).message}` });
  }
});

app.get('/api/employees', requireAdminAuth, async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search : '';
  res.set('Cache-Control', 'private, no-store');
  try {
    const table = await describeEmployeeTable();
    if (!table.configured || !table.exists) {
      res.json({ employees: [], table });
      return;
    }
    const employees = await listEmployeesFromDynamo(search);
    const { recipients, campaigns } = await listEmployeeLetterHistory(employees.map((employee) => employee.employee_id));
    const letterBatches = new Map(campaigns.map((campaign) => [campaign.id, {
      campaignId: campaign.id,
      batchName: campaign.name,
      createdAt: campaign.created_at,
      letterType: detectCampaignLetterType(campaign.email_template_html, campaign.offer_template_html),
    }]));
    type IssuedLetter = NonNullable<ReturnType<typeof letterBatches.get>> & { recipientId: string };
    const history = new Map<string, IssuedLetter[]>();
    for (const recipient of recipients) {
      const batch = letterBatches.get(recipient.campaign_id);
      if (!batch) continue;
      const letters = history.get(recipient.employee_id) ?? [];
      letters.push({ ...batch, recipientId: recipient.id });
      history.set(recipient.employee_id, letters);
    }
    res.json({
      employees: employees.map((employee) => ({
        ...employee,
        issued_letters: (history.get(employee.employee_id) ?? []).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      })),
      table,
    });
  } catch (err) {
    res.status(502).json({ error: `Failed to load employee records: ${(err as Error).message}` });
  }
});

app.post('/api/employees', requireAdminAuth, async (req, res) => {
  if (!isDynamoConfigured()) {
    res.status(503).json({
      error:
        'AWS DynamoDB credentials are not configured. Set AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and DYNAMODB_EMPLOYEES_TABLE.',
    });
    return;
  }

  const body = (req.body || {}) as Partial<EmployeeRecord>;
  const employeeId = (body.employee_id || '').trim();
  const name = (body.name || '').trim();
  const email = (body.email || '').trim().toLowerCase();
  const designation = (body.designation || '').trim();

  if (!employeeId || !name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !designation) {
    res.status(400).json({
      error: 'Employee ID, full name, valid email address, and designation are required.',
    });
    return;
  }
  if (body.monthly_salary != null && typeof body.monthly_salary !== 'string') {
    res.status(400).json({ error: 'Enter monthly salary as an amount, including the currency.' });
    return;
  }

  const allowedTypes = ['Full-Time', 'Probation', 'Contract', 'Internship'] as const;
  const employmentType = allowedTypes.includes(body.employment_type as (typeof allowedTypes)[number])
    ? (body.employment_type as EmployeeRecord['employment_type'])
    : 'Full-Time';

  const allowedLetters = ['offer_letter', 'appointment_letter', 'none'] as const;
  const letterType = allowedLetters.includes(body.letter_type as (typeof allowedLetters)[number])
    ? (body.letter_type as EmployeeRecord['letter_type'])
    : 'none';

  const allowedStatuses = ['ACTIVE', 'OFFER_ISSUED', 'APPOINTED', 'INACTIVE'] as const;
  const status = allowedStatuses.includes(body.status as (typeof allowedStatuses)[number])
    ? (body.status as EmployeeRecord['status'])
    : 'ACTIVE';

  try {
    const table = await describeEmployeeTable();
    if (!table.exists) {
      res.status(400).json({
        error: `DynamoDB table "${table.tableName}" does not exist yet. Click Provision table first.`,
      });
      return;
    }

    const employee = await upsertEmployeeInDynamo({
      employee_id: employeeId,
      name,
      email,
      department: (body.department || 'Engineering').trim() || 'Engineering',
      designation,
      employment_type: employmentType,
      letter_type: letterType,
      joining_date: (body.joining_date || '').trim(),
      compensation: (body.compensation || '').trim(),
      monthly_salary: body.monthly_salary === undefined ? undefined : body.monthly_salary?.trim() || null,
      work_location: (body.work_location || 'Hyderabad (Hybrid)').trim(),
      reporting_to: (body.reporting_to || 'HR & Engineering').trim(),
      status,
      source_campaign_id: body.source_campaign_id,
    });

    await logAudit(null, 'EMPLOYEE_UPSERTED', 'hr-admin', {
      employee_id: employee.employee_id,
      email: employee.email,
      letter_type: employee.letter_type,
      status: employee.status,
    });

    res.status(201).json({ employee });
  } catch (err) {
    res.status(502).json({ error: `Failed to save employee in DynamoDB: ${(err as Error).message}` });
  }
});

app.delete('/api/employees/:employeeId', requireAdminAuth, async (req, res) => {
  if (!isDynamoConfigured()) {
    res.status(503).json({ error: 'AWS DynamoDB credentials are not configured.' });
    return;
  }

  const employeeId = String(req.params.employeeId || '').trim();
  if (!employeeId) {
    res.status(400).json({ error: 'Employee ID is required.' });
    return;
  }

  try {
    await deleteEmployeeFromDynamo(employeeId);
    await logAudit(null, 'EMPLOYEE_DELETED', 'hr-admin', { employee_id: employeeId });
    res.json({ ok: true });
  } catch (err) {
    res.status(502).json({ error: `Failed to delete employee from DynamoDB: ${(err as Error).message}` });
  }
});

app.post('/api/employees/sync-campaign/:campaignId', requireAdminAuth, async (req, res) => {
  if (!isDynamoConfigured()) {
    res.status(503).json({
      error:
        'AWS DynamoDB credentials are not configured. Set AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and DYNAMODB_EMPLOYEES_TABLE.',
    });
    return;
  }

  const campaignId = String(req.params.campaignId || '').trim();
  const detail = await getCampaignDetail(campaignId);
  if (!detail) {
    res.status(404).json({ error: 'Campaign batch not found.' });
    return;
  }

  try {
    const table = await ensureProductionEmployeeTable();
    const letterType = detectCampaignLetterType(
      detail.campaign.email_template_html,
      detail.campaign.offer_template_html
    );
    const employeeStatus: EmployeeRecord['status'] =
      letterType === 'appointment_letter' ? 'APPOINTED' : 'OFFER_ISSUED';

    for (const r of detail.recipients) {
      await upsertEmployeeInDynamo({
        employee_id: r.employee_id,
        name: r.name,
        email: r.email,
        department: detail.campaign.project,
        designation: detail.campaign.position,
        employment_type: 'Full-Time',
        letter_type: letterType,
        joining_date: detail.campaign.dates,
        compensation: detail.campaign.project_subtitle,
        work_location: detail.campaign.mode_hours,
        reporting_to: detail.campaign.reporting_to,
        status: employeeStatus,
        source_campaign_id: detail.campaign.id,
      });
    }

    await logAudit(campaignId, 'EMPLOYEES_SYNCED_TO_DYNAMODB', 'hr-admin', {
      tableName: table.tableName,
      syncedCount: detail.recipients.length,
      letterType,
    });

    res.json({ ok: true, syncedCount: detail.recipients.length, table });
  } catch (err) {
    res.status(502).json({ error: `Failed to sync batch to DynamoDB: ${(err as Error).message}` });
  }
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled API error:', err);
  res.status(500).json({ error: err instanceof Error ? err.message : 'Internal server error' });
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Synergy HR Backend running at http://localhost:${PORT}`);
  });
}

export default app;
