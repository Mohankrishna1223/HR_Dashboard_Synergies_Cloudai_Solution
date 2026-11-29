import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';
import {
  getOAuthToken,
  readStoredFile,
  updateOAuthAccessToken,
  upsertOAuthToken,
} from './db.js';

interface OAuthRow {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  account_id: string;
  sender_email: string;
}

export class ZohoRateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ZohoRateLimitError';
  }
}

export class ZohoAmbiguousError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ZohoAmbiguousError';
  }
}

const RUNTIME_DIR =
  typeof __dirname !== 'undefined' ? __dirname : path.resolve(process.cwd(), 'src');
const ENV_FILE_PATH = path.resolve(RUNTIME_DIR, '../.env');

function getEnvConfig() {
  const fileEnv = fs.existsSync(ENV_FILE_PATH)
    ? dotenv.parse(fs.readFileSync(ENV_FILE_PATH))
    : {};
  const readEnv = (key: string): string => (fileEnv[key] ?? process.env[key] ?? '').trim();

  return {
    clientId: readEnv('ZOHO_CLIENT_ID'),
    clientSecret: readEnv('ZOHO_CLIENT_SECRET'),
    redirectUri: readEnv('ZOHO_REDIRECT_URI') || 'http://localhost:4000/api/zoho/callback',
    accountsDomain: readEnv('ZOHO_ACCOUNTS_DOMAIN') || 'https://accounts.zoho.in',
    mailApiBase: readEnv('ZOHO_MAIL_API_BASE') || 'https://mail.zoho.in/api',
    senderEmailOverride: readEnv('ZOHO_SENDER_EMAIL'),
    smtpHost: readEnv('ZOHO_SMTP_HOST') || 'smtppro.zoho.in',
    smtpPort: Number(readEnv('ZOHO_SMTP_PORT')) || 465,
    smtpUser: readEnv('ZOHO_SMTP_USER'),
    smtpPassword: readEnv('ZOHO_SMTP_PASSWORD'),
  };
}

export function isZohoSmtpConfigured(): boolean {
  return Boolean(getEnvConfig().smtpPassword);
}

export function buildZohoAuthUrl(state: string): string {
  const { clientId, redirectUri, accountsDomain } = getEnvConfig();
  const scopes = [
    'ZohoMail.accounts.READ',
    'ZohoMail.messages.CREATE',
    'ZohoMail.messages.READ',
  ].join(',');

  const params = new URLSearchParams({
    scope: scopes,
    client_id: clientId,
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    redirect_uri: redirectUri,
    state,
  });

  return `${accountsDomain}/oauth/v2/auth?${params.toString()}`;
}

export async function exchangeCodeForTokens(code: string): Promise<{ senderEmail: string; accountId: string }> {
  const { clientId, clientSecret, redirectUri, accountsDomain, mailApiBase, senderEmailOverride } = getEnvConfig();

  const tokenParams = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });

  const tokenRes = await fetch(`${accountsDomain}/oauth/v2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: tokenParams.toString(),
  });

  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
  };

  if (!tokenRes.ok || !tokenData.access_token || !tokenData.refresh_token) {
    throw new Error(`Zoho token exchange failed: ${tokenData.error || tokenRes.statusText}`);
  }

  // Fetch the user's Zoho Mail accountId and primary email address
  const acctRes = await fetch(`${mailApiBase}/accounts`, {
    headers: { Authorization: `Zoho-oauthtoken ${tokenData.access_token}` },
  });

  const acctJson = (await acctRes.json()) as {
    data?: Array<{
      accountId: string;
      primaryEmailAddress: string;
      emailAddress?: Array<{ mailId: string; isConfirmed?: boolean; isPrimary?: boolean }>;
      sendMailDetails?: Array<{
        fromAddress: string;
        validated?: boolean;
        validationRequired?: boolean;
        status?: boolean;
      }>;
    }>;
  };

  const primaryAccount = acctJson.data?.[0];
  if (!acctRes.ok || !primaryAccount?.accountId) {
    throw new Error('Failed to retrieve Zoho Mail account details.');
  }

  const validatedSendDetail = primaryAccount.sendMailDetails?.find(
    (d) => d.status !== false && (!d.validationRequired || d.validated)
  );
  const confirmedDomainAddress = primaryAccount.emailAddress?.find(
    (e) => e.isConfirmed !== false && !e.mailId.endsWith('@gmail.com') && !e.isPrimary
  );

  const senderEmail =
    senderEmailOverride ||
    validatedSendDetail?.fromAddress ||
    confirmedDomainAddress?.mailId ||
    primaryAccount.sendMailDetails?.[0]?.fromAddress ||
    primaryAccount.primaryEmailAddress;
  const expiresAt = Date.now() + (tokenData.expires_in ?? 3600) * 1000 - 60_000;

  await upsertOAuthToken({
    provider: 'zoho',
    access_token: tokenData.access_token,
    refresh_token: tokenData.refresh_token,
    expires_at: expiresAt,
    account_id: primaryAccount.accountId,
    sender_email: senderEmail,
    updated_at: new Date().toISOString(),
  });

  return { senderEmail, accountId: primaryAccount.accountId };
}

export async function getValidZohoSession(): Promise<OAuthRow> {
  const row = await getOAuthToken();
  if (!row) {
    throw new Error('Zoho Mail account is not connected. Complete OAuth authorization first.');
  }

  const { clientId, clientSecret, accountsDomain, senderEmailOverride } = getEnvConfig();
  const effectiveSenderEmail = senderEmailOverride || row.sender_email;

  if (Date.now() < row.expires_at) {
    return { ...row, sender_email: effectiveSenderEmail };
  }

  const refreshParams = new URLSearchParams({
    refresh_token: row.refresh_token,
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'refresh_token',
  });

  const res = await fetch(`${accountsDomain}/oauth/v2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: refreshParams.toString(),
  });

  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
  };

  if (!res.ok || !data.access_token) {
    throw new Error(`Zoho token refresh failed: ${data.error || res.statusText}`);
  }

  const newExpiresAt = Date.now() + (data.expires_in ?? 3600) * 1000 - 60_000;
  await updateOAuthAccessToken(data.access_token, newExpiresAt);

  return {
    ...row,
    sender_email: effectiveSenderEmail,
    access_token: data.access_token,
    expires_at: newExpiresAt,
  };
}

/**
 * Extracts data:image/*;base64,... URIs from HTML and turns them into RFC-2822 cid: inline attachments.
 */
export function extractInlineCidImages(htmlContent: string): {
  html: string;
  inlineAttachments: Array<{
    filename: string;
    content: Buffer;
    contentType: string;
    cid: string;
    contentDisposition: 'inline';
  }>;
} {
  const inlineAttachments: Array<{
    filename: string;
    content: Buffer;
    contentType: string;
    cid: string;
    contentDisposition: 'inline';
  }> = [];

  const cidByDataUri = new Map<string, string>();
  let idx = 0;

  const html = htmlContent.replace(
    /src=(["'])(data:(image\/(?:png|jpeg|jpg|gif|webp));base64,([^"']+))\1/gi,
    (fullMatch, quote: string, fullUri: string, mimeType: string, base64Data: string) => {
      let cid = cidByDataUri.get(fullUri);
      if (!cid) {
        idx++;
        const ext = mimeType.toLowerCase().includes('png')
          ? 'png'
          : mimeType.toLowerCase().includes('webp')
            ? 'webp'
            : mimeType.toLowerCase().includes('gif')
              ? 'gif'
              : 'jpg';
        cid = `inline-asset-${idx}@synergycloudai.com`;
        cidByDataUri.set(fullUri, cid);
        inlineAttachments.push({
          filename: `inline-${idx}.${ext}`,
          content: Buffer.from(base64Data, 'base64'),
          contentType: mimeType.toLowerCase(),
          cid,
          contentDisposition: 'inline',
        });
      }
      return `src=${quote}cid:${cid}${quote}`;
    }
  );

  return { html, inlineAttachments };
}

async function sendViaZohoSmtp(params: {
  fromAddress: string;
  toAddress: string;
  subject: string;
  htmlContent: string;
  pdfBuffer: Buffer;
  pdfFilename: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPassword: string;
}): Promise<{ messageId: string }> {
  const { html, inlineAttachments } = extractInlineCidImages(params.htmlContent);

  const transporter = nodemailer.createTransport({
    host: params.smtpHost,
    port: params.smtpPort,
    secure: params.smtpPort === 465,
    auth: {
      user: params.smtpUser || params.fromAddress,
      pass: params.smtpPassword,
    },
  });

  try {
    const info = await transporter.sendMail({
      from: `"Synergy Cloud AI HR" <${params.fromAddress}>`,
      to: params.toAddress,
      subject: params.subject,
      html,
      attachments: [
        ...inlineAttachments,
        {
          filename: params.pdfFilename,
          content: params.pdfBuffer,
          contentType: 'application/pdf',
          contentDisposition: 'attachment',
        },
      ],
    });
    return { messageId: info.messageId || 'SMTP_ACCEPTED' };
  } catch (err) {
    const smtpErr = err as Error & { responseCode?: number; code?: string };
    const msg = smtpErr.message || 'Zoho SMTP error';
    if (
      smtpErr.responseCode === 421 ||
      smtpErr.responseCode === 450 ||
      smtpErr.responseCode === 451 ||
      smtpErr.responseCode === 452 ||
      /limit|blocked|spam|throttle|quota/i.test(msg)
    ) {
      throw new ZohoRateLimitError(`Zoho SMTP rate limit: ${msg}`);
    }
    if (smtpErr.code === 'ETIMEDOUT' || smtpErr.code === 'ECONNRESET') {
      throw new ZohoAmbiguousError(`Network error during Zoho SMTP dispatch: ${msg}`);
    }
    throw new Error(`Zoho SMTP send rejected: ${msg}`);
  }
}

export async function sendSingleOfferEmail(params: {
  toAddress: string;
  subject: string;
  htmlContent: string;
  pdfPath: string;
  pdfFilename: string;
}): Promise<{ messageId: string }> {
  const session = await getValidZohoSession();
  const { mailApiBase, smtpHost, smtpPort, smtpUser, smtpPassword } = getEnvConfig();

  const pdfBuffer = await readStoredFile(params.pdfPath);
  if (!pdfBuffer) {
    throw new Error(`Offer PDF not found in storage: ${params.pdfPath}`);
  }

  if (smtpPassword) {
    return sendViaZohoSmtp({
      fromAddress: session.sender_email,
      toAddress: params.toAddress,
      subject: params.subject,
      htmlContent: params.htmlContent,
      pdfBuffer,
      pdfFilename: params.pdfFilename,
      smtpHost,
      smtpPort,
      smtpUser,
      smtpPassword,
    });
  }

  // Step 1: Upload PDF attachment to Zoho Mail
  const uploadUrl = `${mailApiBase}/accounts/${session.account_id}/messages/attachments?fileName=${encodeURIComponent(
    params.pdfFilename
  )}`;

  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Zoho-oauthtoken ${session.access_token}`,
      'Content-Type': 'application/octet-stream',
    },
    body: new Uint8Array(pdfBuffer),
  });

  if (uploadRes.status === 429) {
    throw new ZohoRateLimitError('Zoho API rate limit hit during attachment upload.');
  }

  const uploadJson = (await uploadRes.json()) as {
    status?: { code?: number; description?: string };
    data?: { storeName: string; attachmentPath: string; attachmentName: string };
  };

  if (!uploadRes.ok || !uploadJson.data?.attachmentPath) {
    throw new Error(
      `Attachment upload failed (${uploadRes.status}): ${uploadJson.status?.description || uploadRes.statusText}`
    );
  }

  // Step 2: Send individual HTML email with uploaded attachment reference (strictly no CC/BCC)
  const sendUrl = `${mailApiBase}/accounts/${session.account_id}/messages`;
  const payload = {
    fromAddress: session.sender_email,
    toAddress: params.toAddress,
    subject: params.subject,
    content: params.htmlContent,
    mailFormat: 'html',
    attachments: [
      {
        storeName: uploadJson.data.storeName,
        attachmentPath: uploadJson.data.attachmentPath,
        attachmentName: uploadJson.data.attachmentName,
      },
    ],
  };

  let sendRes: Response;
  try {
    sendRes = await fetch(sendUrl, {
      method: 'POST',
      headers: {
        Authorization: `Zoho-oauthtoken ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  } catch (networkErr) {
    // Network interruption after request dispatch creates an ambiguous delivery state
    throw new ZohoAmbiguousError(
      `Network error during Zoho send dispatch: ${(networkErr as Error).message}`
    );
  }

  if (sendRes.status === 429) {
    throw new ZohoRateLimitError('Zoho API rate limit (429) hit during email send.');
  }

  const sendJson = (await sendRes.json()) as {
    status?: { code?: number; description?: string };
    data?: { messageId?: string; moreInfo?: string; errorCode?: string };
  };

  if (!sendRes.ok) {
    const desc =
      sendJson.data?.moreInfo ||
      sendJson.status?.description ||
      sendRes.statusText;
    if (/limit|blocked|spam|throttle|quota/i.test(desc)) {
      throw new ZohoRateLimitError(`Zoho provider restriction: ${desc}`);
    }
    throw new Error(`Zoho send rejected (${sendRes.status}): ${desc}`);
  }

  return { messageId: sendJson.data?.messageId || 'ACCEPTED' };
}
