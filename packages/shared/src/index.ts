export interface RecipientRow {
  employeeId: string;
  name: string;
  email: string;
  pdfFilename: string;
}

export interface CampaignTemplateConfig {
  project: string;
  projectSubtitle: string;
  position: string;
  duration: string;
  dates: string;
  modeHours: string;
  reportingTo: string;
  logoUrl: string;
  bannerUrl: string;
}

export type CampaignStatus =
  | 'DRAFT'
  | 'VALIDATED'
  | 'APPROVED'
  | 'SENDING'
  | 'PAUSED_PROVIDER_LIMIT'
  | 'COMPLETED';

export type RecipientSendStatus =
  | 'PENDING'
  | 'QUEUED'
  | 'ACCEPTED_BY_ZOHO'
  | 'FAILED'
  | 'AMBIGUOUS';