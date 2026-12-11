import {
  countRecipientsWithStatuses,
  getCampaignById,
  getNextPendingRecipient,
  logAudit,
  updateCampaignFields,
  updateRecipientFields,
} from './db.js';
import {
  buildOfferSubject,
  detectCampaignLetterType,
  renderOfferEmailHtml,
  resolveBannerUrl,
} from './template.js';
import { sendSingleOfferEmail, ZohoAmbiguousError, ZohoRateLimitError } from './zoho.js';

export interface SendNextResult {
  status: string;
  processed: boolean;
  remaining: number;
  recipient?: {
    id: string;
    employeeId: string;
    email: string;
    status: string;
    errorReason?: string | null;
  };
}

/**
 * Serverless-safe single-recipient dispatcher: sends one pending email per request
 * so Vercel function invocations never time out on bulk batches.
 */
export async function sendNextCampaignRecipient(campaignId: string): Promise<SendNextResult> {
  const campaign = await getCampaignById(campaignId);
  if (!campaign) {
    throw new Error('Campaign not found.');
  }

  if (campaign.status !== 'SENDING') {
    const remaining = await countRecipientsWithStatuses(campaignId, ['PENDING', 'QUEUED']);
    return { status: campaign.status, processed: false, remaining };
  }

  if (!campaign.approved_at) {
    throw new Error('Security rule violation: Campaign has no approval timestamp.');
  }

  const recipient = await getNextPendingRecipient(campaignId);
  if (!recipient) {
    await updateCampaignFields(campaignId, {
      status: 'COMPLETED',
      updated_at: new Date().toISOString(),
    });
    await logAudit(campaignId, 'CAMPAIGN_COMPLETED', 'system-worker', {});
    return { status: 'COMPLETED', processed: false, remaining: 0 };
  }

  const letterType = detectCampaignLetterType(campaign.email_template_html, campaign.offer_template_html);
  const subject = buildOfferSubject(campaign.project, letterType, campaign.position);
  const bannerUrl = await resolveBannerUrl(campaign.banner_storage_path, campaign.banner_url);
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
    bannerUrl,
    emailTemplateHtml: campaign.email_template_html,
    letterType,
  });

  let recipientStatus = recipient.status;
  let errorReason: string | null = null;

  try {
    const result = await sendSingleOfferEmail({
      toAddress: recipient.email,
      subject,
      htmlContent,
      pdfPath: recipient.pdf_storage_path,
      pdfFilename: recipient.pdf_filename,
    });

    recipientStatus = 'ACCEPTED_BY_ZOHO';
    await updateRecipientFields(recipient.id, {
      status: recipientStatus,
      zoho_message_id: result.messageId,
      error_reason: null,
      attempt_count: recipient.attempt_count + 1,
      updated_at: new Date().toISOString(),
    });

    await logAudit(campaignId, 'EMAIL_ACCEPTED_BY_ZOHO', 'system-worker', {
      employeeId: recipient.employee_id,
      email: recipient.email,
      zohoMessageId: result.messageId,
    });
  } catch (err) {
    const error = err as Error;
    const now = new Date().toISOString();
    errorReason = error.message;

    if (err instanceof ZohoRateLimitError) {
      recipientStatus = 'PENDING';
      await updateRecipientFields(recipient.id, {
        status: 'PENDING',
        error_reason: error.message,
        updated_at: now,
      });

      await updateCampaignFields(campaignId, {
        status: 'PAUSED_PROVIDER_LIMIT',
        updated_at: now,
      });

      await logAudit(campaignId, 'CAMPAIGN_PAUSED_PROVIDER_LIMIT', 'system-worker', {
        employeeId: recipient.employee_id,
        reason: error.message,
      });

      const remaining = await countRecipientsWithStatuses(campaignId, ['PENDING', 'QUEUED']);
      return {
        status: 'PAUSED_PROVIDER_LIMIT',
        processed: true,
        remaining,
        recipient: {
          id: recipient.id,
          employeeId: recipient.employee_id,
          email: recipient.email,
          status: recipientStatus,
          errorReason,
        },
      };
    }

    if (err instanceof ZohoAmbiguousError) {
      recipientStatus = 'AMBIGUOUS';
      await updateRecipientFields(recipient.id, {
        status: 'AMBIGUOUS',
        error_reason: error.message,
        attempt_count: recipient.attempt_count + 1,
        updated_at: now,
      });

      await logAudit(campaignId, 'EMAIL_AMBIGUOUS', 'system-worker', {
        employeeId: recipient.employee_id,
        reason: error.message,
      });
    } else {
      recipientStatus = 'FAILED';
      await updateRecipientFields(recipient.id, {
        status: 'FAILED',
        error_reason: error.message,
        attempt_count: recipient.attempt_count + 1,
        updated_at: now,
      });

      await logAudit(campaignId, 'EMAIL_FAILED', 'system-worker', {
        employeeId: recipient.employee_id,
        email: recipient.email,
        reason: error.message,
      });
    }
  }

  const remaining = await countRecipientsWithStatuses(campaignId, ['PENDING', 'QUEUED']);
  const latest = await getCampaignById(campaignId);
  let finalStatus = latest?.status || campaign.status;

  if (remaining === 0 && finalStatus === 'SENDING') {
    finalStatus = 'COMPLETED';
    await updateCampaignFields(campaignId, {
      status: 'COMPLETED',
      updated_at: new Date().toISOString(),
    });
    await logAudit(campaignId, 'CAMPAIGN_COMPLETED', 'system-worker', {});
  }

  return {
    status: finalStatus,
    processed: true,
    remaining,
    recipient: {
      id: recipient.id,
      employeeId: recipient.employee_id,
      email: recipient.email,
      status: recipientStatus,
      errorReason,
    },
  };
}
