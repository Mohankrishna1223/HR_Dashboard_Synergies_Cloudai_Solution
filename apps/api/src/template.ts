import fs from 'fs';
import path from 'path';
import { readStoredFile } from './db.js';
import type { LetterType } from './validator.js';

export type { LetterType };

export interface OfferTemplateParams {
  candidateName: string;
  employeeId?: string;
  candidateEmail?: string;
  project: string;
  projectSubtitle: string;
  position: string;
  duration: string;
  dates: string;
  modeHours: string;
  reportingTo: string;
  logoUrl: string;
  bannerUrl: string;
  emailTemplateHtml?: string;
  offerTemplateHtml?: string;
  letterType?: LetterType;
}

export const SUPPORTED_PLACEHOLDERS = [
  '{{Name}}',
  '{{Employee_ID}}',
  '{{Email}}',
  '{{Project}}',
  '{{Project_Subtitle}}',
  '{{Position}}',
  '{{Duration}}',
  '{{Dates}}',
  '{{Start_Date}}',
  '{{End_Date}}',
  '{{Mode_Hours}}',
  '{{Working_Mode}}',
  '{{Working_Hours}}',
  '{{Reporting_To}}',
  '{{Date}}',
  '{{Logo_URL}}',
  '{{Banner_URL}}',
] as const;

const RUNTIME_DIR =
  typeof __dirname !== 'undefined' ? __dirname : path.resolve(process.cwd(), 'src');
const STATIC_LOGO_CANDIDATES = [
  path.resolve(RUNTIME_DIR, '../assets/synergy-company-logo.png'),
  path.resolve(process.cwd(), 'apps/api/assets/synergy-company-logo.png'),
  path.resolve(process.cwd(), 'assets/synergy-company-logo.png'),
];
const STATIC_SIGNATURE_CANDIDATES = [
  path.resolve(RUNTIME_DIR, '../assets/authorized-signature.png'),
  path.resolve(process.cwd(), 'apps/api/assets/authorized-signature.png'),
  path.resolve(process.cwd(), 'assets/authorized-signature.png'),
];

function firstExistingPath(candidates: string[]): string {
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
}

export function resolveApiAssetPath(filename: 'synergy-company-logo.png' | 'authorized-signature.png'): string {
  return firstExistingPath(
    filename === 'synergy-company-logo.png' ? STATIC_LOGO_CANDIDATES : STATIC_SIGNATURE_CANDIDATES
  );
}

const LOGO_FILE_PATH = firstExistingPath(STATIC_LOGO_CANDIDATES);
const COMPANY_LOGO_DATA_URI = fs.existsSync(LOGO_FILE_PATH)
  ? `data:image/png;base64,${fs.readFileSync(LOGO_FILE_PATH).toString('base64')}`
  : '';

const SIGNATURE_FILE_PATH = firstExistingPath(STATIC_SIGNATURE_CANDIDATES);
const AUTHORIZED_SIGNATURE_DATA_URI = fs.existsSync(SIGNATURE_FILE_PATH)
  ? `data:image/png;base64,${fs.readFileSync(SIGNATURE_FILE_PATH).toString('base64')}`
  : '';

function buildCorporateEmailHtml(config: {
  letterType: LetterType;
  eyebrow: string;
  headline: string;
  subheadline: string;
  introParagraph: string;
  snapshotTitle: string;
  nextStepText: string;
  closingParagraph: string;
  badgeText: string;
}): string {
  return `<!--LETTER_TYPE:${config.letterType}-->
<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>${config.headline}</title></head>
<body style="margin:0;padding:0;background:#f3f5f8;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f3f5f8;">
<tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="660" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:660px;background:#ffffff;border:1px solid #d9e0ea;border-radius:12px;overflow:hidden;">
  <tr><td style="padding:20px 28px;background:#0f2744;border-bottom:3px solid #b8862d;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
      <td width="64" valign="middle"><img src="{{Logo_URL}}" width="56" alt="Synergy Cloud AI Solutions" style="display:block;width:56px;height:auto;border:0;background:#ffffff;border-radius:8px;padding:4px;"></td>
      <td valign="middle" style="padding-left:14px;">
        <div style="font-size:16px;line-height:20px;font-weight:700;letter-spacing:0.6px;color:#ffffff;">SYNERGY CLOUD AI SOLUTIONS PVT. LTD.</div>
        <div style="font-size:11px;line-height:16px;color:#cbd5e1;margin-top:2px;">Human Resources &amp; Talent Operations &nbsp;|&nbsp; Hyderabad</div>
      </td>
      <td align="right" valign="middle"><span style="display:inline-block;padding:6px 10px;border:1px solid #355275;border-radius:6px;color:#e2e8f0;font-size:10px;font-weight:700;letter-spacing:0.8px;">${config.badgeText}</span></td>
    </tr></table>
  </td></tr>
  <tr><td style="background:#ffffff;padding:0;">
    <img src="{{Banner_URL}}" width="660" alt="Synergy Cloud AI Solutions corporate announcement" style="display:block;width:100%;max-width:660px;height:auto;border:0;">
  </td></tr>
  <tr><td style="padding:28px 32px 8px;background:#ffffff;">
    <div style="font-size:11px;letter-spacing:1.4px;font-weight:700;color:#b8862d;text-transform:uppercase;">${config.eyebrow}</div>
    <h1 style="margin:8px 0 6px;font-size:24px;line-height:32px;font-weight:700;color:#0f2744;">${config.headline}</h1>
    <div style="font-size:14px;line-height:22px;font-weight:600;color:#334155;">${config.subheadline}</div>
  </td></tr>
  <tr><td style="padding:14px 32px 12px;font-size:14px;line-height:22px;color:#334155;">
    <p style="margin:0 0 12px;">Dear {{Name}},</p>
    <p style="margin:0 0 12px;">${config.introParagraph}</p>
  </td></tr>
  <tr><td style="padding:4px 32px 20px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid #d9e0ea;border-radius:8px;overflow:hidden;">
      <tr><td colspan="2" style="padding:12px 16px;background:#0f2744;color:#ffffff;font-size:13px;font-weight:700;letter-spacing:0.4px;text-transform:uppercase;">${config.snapshotTitle}</td></tr>
      <tr style="background:#f8fafc;"><td width="38%" style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:12px;font-weight:700;">EMPLOYEE ID</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-weight:600;">{{Employee_ID}}</td></tr>
      <tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:12px;font-weight:700;">DESIGNATION</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-weight:600;">{{Position}}</td></tr>
      <tr style="background:#f8fafc;"><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:12px;font-weight:700;">DEPARTMENT / UNIT</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;">{{Project}}</td></tr>
      <tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:12px;font-weight:700;">COMPENSATION / CTC</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-weight:600;">{{Project_Subtitle}}</td></tr>
      <tr style="background:#f8fafc;"><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:12px;font-weight:700;">JOINING / EFFECTIVE DATE</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;">{{Dates}}</td></tr>
      <tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:12px;font-weight:700;">PROBATION / NOTICE</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;">{{Duration}}</td></tr>
      <tr style="background:#f8fafc;"><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:12px;font-weight:700;">WORK LOCATION &amp; HOURS</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;">{{Mode_Hours}}</td></tr>
      <tr><td style="padding:10px 14px;color:#475569;font-size:12px;font-weight:700;">REPORTING TO</td><td style="padding:10px 14px;color:#0f172a;font-size:13px;">{{Reporting_To}}</td></tr>
    </table>
  </td></tr>
  <tr><td style="padding:0 32px 24px;font-size:14px;line-height:22px;color:#334155;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f8fafc;border-left:4px solid #0f2744;border-radius:4px;">
      <tr><td style="padding:14px 16px;font-size:13px;line-height:20px;color:#1e293b;">
        <strong style="color:#0f2744;">ACTION REQUIRED</strong><br>${config.nextStepText}
      </td></tr>
    </table>
    <p style="margin:16px 0 0;">${config.closingParagraph}</p>
    <p style="margin:18px 0 0;">Sincerely,<br><strong style="color:#0f2744;">Human Resources Department</strong><br>Synergy Cloud AI Solutions Pvt. Ltd.</p>
  </td></tr>
  <tr><td style="padding:18px 28px;background:#0f2744;border-top:2px solid #b8862d;">
    <div style="font-size:12px;line-height:18px;color:#ffffff;font-weight:700;">Synergy Cloud AI Solutions Pvt. Ltd.</div>
    <div style="font-size:11px;line-height:18px;color:#cbd5e1;">202, Plot No. 526, Sarah Enclave, Gayatri Nagar, Madhapur, Hyderabad – 500018</div>
    <div style="font-size:11px;line-height:18px;color:#cbd5e1;"><a href="mailto:AskHR@synergycloudai.com" style="color:#f1d38a;text-decoration:none;">AskHR@synergycloudai.com</a> &nbsp;|&nbsp; <a href="https://www.synergycloudaisolutions.com/" style="color:#f1d38a;text-decoration:none;">www.synergycloudaisolutions.com</a></div>
    <div style="margin-top:10px;padding-top:10px;border-top:1px solid #244369;color:#94a3b8;font-size:10px;line-height:15px;">Confidential HR Communication. Intended solely for the named recipient ({{Email}}).</div>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
}

export const DEFAULT_OFFER_EMAIL_TEMPLATE_HTML = buildCorporateEmailHtml({
  letterType: 'offer_letter',
  eyebrow: 'Official Offer of Employment',
  headline: 'Offer of Employment — {{Position}}',
  subheadline: '{{Project}} | Synergy Cloud AI Solutions Pvt. Ltd.',
  introParagraph:
    'Further to our discussions and evaluation process, Synergy Cloud AI Solutions Pvt. Ltd. is pleased to extend an offer of employment for the position of <strong>{{Position}}</strong> in the <strong>{{Project}}</strong> division. Your formal Offer Letter is attached as a PDF document.',
  snapshotTitle: 'Employment Offer Summary',
  nextStepText:
    'Please review the attached Offer Letter carefully, execute the candidate acceptance section, and return the signed PDF copy to <a href="mailto:AskHR@synergycloudai.com" style="color:#0f2744;font-weight:700;text-decoration:none;">AskHR@synergycloudai.com</a> prior to your joining date.',
  closingParagraph:
    'We look forward to welcoming you to Synergy Cloud AI Solutions Pvt. Ltd. and building impactful technology together.',
  badgeText: 'OFFER LETTER',
});

export const DEFAULT_APPOINTMENT_EMAIL_TEMPLATE_HTML = buildCorporateEmailHtml({
  letterType: 'appointment_letter',
  eyebrow: 'Official Letter of Appointment',
  headline: 'Letter of Appointment — {{Position}}',
  subheadline: '{{Project}} | Synergy Cloud AI Solutions Pvt. Ltd.',
  introParagraph:
    'We are delighted to formally appoint you as <strong>{{Position}}</strong> in the <strong>{{Project}}</strong> division at Synergy Cloud AI Solutions Pvt. Ltd. Please find attached your official Letter of Appointment detailing your compensation, employment terms, probation, and company policies.',
  snapshotTitle: 'Appointment Summary',
  nextStepText:
    'Kindly read all clauses of the attached Letter of Appointment, sign the employee acknowledgment on Page 2, and email the countersigned PDF to <a href="mailto:AskHR@synergycloudai.com" style="color:#0f2744;font-weight:700;text-decoration:none;">AskHR@synergycloudai.com</a> along with your onboarding verification documents.',
  closingParagraph:
    'Congratulations on your appointment. We wish you a rewarding and successful career with Synergy Cloud AI Solutions Pvt. Ltd.',
  badgeText: 'APPOINTMENT LETTER',
});

export const DEFAULT_EMAIL_TEMPLATE_HTML = DEFAULT_OFFER_EMAIL_TEMPLATE_HTML;

const SHARED_LETTER_CSS = `
  @page {
    size: A4;
    margin: 8mm;
  }
  * {
    box-sizing: border-box;
  }
  body {
    margin: 0;
    padding: 0;
    font-family: Georgia, 'Times New Roman', serif;
    color: #1e293b;
    background: #ffffff;
    font-size: 11.2px;
    line-height: 1.48;
  }
  .page {
    position: relative;
    width: 100%;
    height: 277mm;
    border: 1.5px solid #0f2744;
    padding: 16px 22px 14px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
    page-break-after: always;
  }
  .page:last-child {
    page-break-after: auto;
  }
  .watermark {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    opacity: 0.05;
    pointer-events: none;
    z-index: 0;
  }
  .watermark img {
    width: 280px;
    height: auto;
    display: block;
  }
  .page-body {
    position: relative;
    z-index: 1;
  }
  .letterhead {
    display: flex;
    align-items: stretch;
    border: 1px solid #cbd5e1;
    border-top: 3px solid #0f2744;
    border-bottom: 2px solid #b8862d;
    background: #ffffff;
    margin-bottom: 14px;
  }
  .lh-logo {
    width: 148px;
    padding: 8px 12px;
    border-right: 1px solid #cbd5e1;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #ffffff;
  }
  .lh-logo img {
    max-width: 118px;
    max-height: 72px;
    width: auto;
    height: auto;
    display: block;
  }
  .lh-info {
    flex: 1;
    padding: 10px 16px;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .lh-company {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 14.5px;
    font-weight: 700;
    color: #0f2744;
    letter-spacing: 0.3px;
  }
  .lh-tags {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 8.5px;
    font-weight: 700;
    color: #475569;
    letter-spacing: 0.7px;
    margin-top: 3px;
    text-transform: uppercase;
  }
  .lh-comm {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 8px;
    font-weight: 700;
    color: #9a6d1f;
    letter-spacing: 0.6px;
    margin-top: 3px;
    text-transform: uppercase;
  }
  .doc-title {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 19px;
    font-weight: 700;
    color: #0f2744;
    margin: 0 0 2px;
  }
  .doc-sub {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.6px;
    color: #475569;
    text-transform: uppercase;
    margin-bottom: 10px;
  }
  .meta-bar {
    display: flex;
    border-top: 1px solid #cbd5e1;
    border-bottom: 1px solid #cbd5e1;
    background: #f8fafc;
    padding: 6px 10px;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 9.5px;
    margin-bottom: 12px;
  }
  .meta-col {
    flex: 1;
  }
  .meta-label {
    color: #475569;
    font-weight: 700;
    font-size: 8px;
    letter-spacing: 0.6px;
    margin-right: 6px;
  }
  .meta-val {
    color: #0f172a;
    font-weight: 700;
  }
  .issued-label {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 8px;
    font-weight: 700;
    color: #9a6d1f;
    letter-spacing: 0.7px;
    margin-bottom: 2px;
  }
  .candidate-name {
    font-size: 13.5px;
    font-weight: 700;
    color: #0f2744;
    margin-bottom: 1px;
  }
  .candidate-meta {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 10px;
    color: #475569;
    margin-bottom: 10px;
  }
  .subject-line {
    font-size: 11px;
    margin: 0 0 10px;
  }
  .subject-tag {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 9px;
    font-weight: 700;
    color: #0f2744;
    letter-spacing: 0.5px;
    margin-right: 6px;
  }
  .sec-title {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 10px;
    font-weight: 700;
    color: #0f2744;
    letter-spacing: 0.4px;
    margin: 11px 0 6px;
    text-transform: uppercase;
  }
  .sec-num {
    color: #9a6d1f;
    margin-right: 6px;
  }
  .details-grid {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 10px;
    font-family: Arial, Helvetica, sans-serif;
  }
  .details-grid td {
    width: 50%;
    border: 1px solid #cbd5e1;
    padding: 6px 10px;
    background: #f8fafc;
    vertical-align: top;
  }
  .grid-k {
    font-size: 8px;
    font-weight: 700;
    color: #475569;
    letter-spacing: 0.5px;
    text-transform: uppercase;
    margin-bottom: 2px;
  }
  .grid-v {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 10.8px;
    font-weight: 700;
    color: #0f172a;
  }
  p {
    margin: 0 0 8px;
  }
  ul {
    margin: 4px 0 8px 18px;
    padding: 0;
  }
  li {
    margin-bottom: 3.5px;
  }
  .sig-table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 12px;
  }
  .sig-table td {
    width: 50%;
    border: 1px solid #cbd5e1;
    background: #f8fafc;
    padding: 12px 14px;
    vertical-align: top;
    font-size: 10px;
  }
  .sig-hdr {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 8px;
    font-weight: 700;
    color: #9a6d1f;
    letter-spacing: 0.6px;
    margin-bottom: 4px;
  }
  .sig-title {
    font-size: 11.5px;
    font-weight: 700;
    color: #0f2744;
    margin-bottom: 4px;
  }
  .sig-line {
    margin-top: 10px;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 9.5px;
    color: #334155;
  }
  .footer {
    position: relative;
    z-index: 1;
    border-top: 1px solid #cbd5e1;
    padding-top: 6px;
    text-align: center;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 8.5px;
    color: #475569;
    line-height: 1.4;
  }
  .footer-page {
    position: absolute;
    right: 0;
    bottom: 0;
    font-size: 8.5px;
    font-weight: 700;
    color: #0f2744;
  }
`;

function renderLetterheadBlock(commLabel: string): string {
  return `<div class="letterhead">
    <div class="lh-logo">
      ${COMPANY_LOGO_DATA_URI ? `<img src="${COMPANY_LOGO_DATA_URI}" alt="Synergy Cloud AI Solutions" />` : '<strong>Synergy Cloud</strong>'}
    </div>
    <div class="lh-info">
      <div class="lh-company">SYNERGY CLOUD AI SOLUTIONS PVT. LTD.</div>
      <div class="lh-tags">Enterprise Cloud &nbsp;•&nbsp; Full-Stack Engineering &nbsp;•&nbsp; Applied AI</div>
      <div class="lh-comm">${commLabel}</div>
    </div>
  </div>`;
}

const FOOTER_HTML = (pageNumber: number) => `<div class="footer">
  202, Plot No. 526, Sarah Enclave, Gayatri Nagar, Madhapur, Hyderabad – 500018<br />
  +91 9866856453 &nbsp;|&nbsp; AskHR@synergycloudai.com &nbsp;|&nbsp; www.synergycloudaisolutions.com
  <span class="footer-page">PAGE ${pageNumber}</span>
</div>`;

const SIGNATURE_BLOCK = (acceptanceTitle: string, acceptanceBody: string) => `<table class="sig-table">
  <tr>
    <td>
      <div class="sig-hdr">FOR SYNERGY CLOUD AI SOLUTIONS PVT. LTD.</div>
      <div class="sig-title">Authorized Signatory</div>
      <div>Director — Human Resources &amp; Operations</div>
      <div><strong>Synergy Cloud AI Solutions Pvt. Ltd.</strong></div>
      ${
        AUTHORIZED_SIGNATURE_DATA_URI
          ? `<div style="margin:6px 0 4px;"><img src="${AUTHORIZED_SIGNATURE_DATA_URI}" alt="Authorized Signature" style="max-width:180px;max-height:66px;width:auto;height:auto;display:block;" /></div>`
          : '<div style="margin-top:34px;"></div>'
      }
      <div class="sig-line" style="margin-top:4px;">Date: {{Date}}</div>
    </td>
    <td>
      <div class="sig-hdr">${acceptanceTitle}</div>
      <div>${acceptanceBody}</div>
      <div class="sig-line">Full Name: ____________________________</div>
      <div class="sig-line">Signature: ____________________________</div>
      <div class="sig-line">Date: ________________________________</div>
    </td>
  </tr>
</table>`;

/**
 * Predefined 2-Page Corporate Offer Letter PDF Template.
 */
export const DEFAULT_OFFER_LETTER_TEMPLATE_HTML = `<!--LETTER_TYPE:offer_letter-->
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Offer of Employment - {{Name}}</title>
<style>${SHARED_LETTER_CSS}</style>
</head>
<body>

  <div class="page">
    <div class="watermark">${COMPANY_LOGO_DATA_URI ? `<img src="${COMPANY_LOGO_DATA_URI}" alt="" />` : ''}</div>
    <div class="page-body">
      ${renderLetterheadBlock('Human Resources Division &nbsp;|&nbsp; Offer of Employment')}

      <h1 class="doc-title">OFFER OF EMPLOYMENT</h1>
      <div class="doc-sub">{{Position}} &nbsp;|&nbsp; {{Project}}</div>

      <div class="meta-bar">
        <div class="meta-col"><span class="meta-label">ISSUE DATE</span><span class="meta-val">{{Date}}</span></div>
        <div class="meta-col"><span class="meta-label">OFFER REFERENCE</span><span class="meta-val">SCAI/HR/OFFER/{{Employee_ID}}</span></div>
      </div>

      <div class="issued-label">ISSUED TO</div>
      <div class="candidate-name">{{Name}}</div>
      <div class="candidate-meta">{{Email}} &nbsp;|&nbsp; Employee ID: {{Employee_ID}}</div>

      <p class="subject-line"><span class="subject-tag">SUBJECT</span><strong>Offer of Employment for the Position of {{Position}}</strong></p>
      <p><strong>Dear {{Name}},</strong></p>
      <p>
        With reference to your application and subsequent interviews with us, <strong>Synergy Cloud AI Solutions Pvt. Ltd.</strong>
        is pleased to offer you employment as <strong>{{Position}}</strong> in our <strong>{{Project}}</strong> business unit,
        subject to the terms and conditions set forth below.
      </p>

      <div class="sec-title"><span class="sec-num">01</span>EMPLOYMENT OFFER SUMMARY</div>
      <table class="details-grid">
        <tr>
          <td><div class="grid-k">Designation</div><div class="grid-v">{{Position}}</div></td>
          <td><div class="grid-k">Department / Business Unit</div><div class="grid-v">{{Project}}</div></td>
        </tr>
        <tr>
          <td><div class="grid-k">Annual Compensation (CTC)</div><div class="grid-v">{{Project_Subtitle}}</div></td>
          <td><div class="grid-k">Proposed Joining Date</div><div class="grid-v">{{Dates}}</div></td>
        </tr>
        <tr>
          <td><div class="grid-k">Probation &amp; Notice Terms</div><div class="grid-v">{{Duration}}</div></td>
          <td><div class="grid-k">Work Location &amp; Schedule</div><div class="grid-v">{{Mode_Hours}}</div></td>
        </tr>
        <tr>
          <td><div class="grid-k">Reporting Manager</div><div class="grid-v">{{Reporting_To}}</div></td>
          <td><div class="grid-k">Employee Reference ID</div><div class="grid-v">{{Employee_ID}}</div></td>
        </tr>
      </table>

      <div class="sec-title"><span class="sec-num">02</span>KEY RESPONSIBILITIES &amp; EXPECTATIONS</div>
      <ul>
        <li>Perform all duties associated with the role of <strong>{{Position}}</strong> within the <strong>{{Project}}</strong> practice with diligence and professionalism.</li>
        <li>Collaborate with engineering, architecture, product, and client delivery teams to meet project milestones and quality standards.</li>
        <li>Adhere strictly to company engineering practices, security policies, code-review workflows, and documentation standards.</li>
        <li>Report progress regularly to <strong>{{Reporting_To}}</strong> and uphold organizational values in all internal and client engagements.</li>
      </ul>

      <div class="sec-title"><span class="sec-num">03</span>COMPENSATION &amp; BENEFITS</div>
      <p>
        Your total annual Cost to Company (CTC) will be <strong>{{Project_Subtitle}}</strong>, subject to applicable statutory deductions
        including Income Tax (TDS), Provident Fund, and Professional Tax under prevailing Indian law. Detailed salary structure
        annexures and payroll bank registration will be finalized upon onboarding.
      </p>
    </div>

    ${FOOTER_HTML(1)}
  </div>

  <div class="page">
    <div class="watermark">${COMPANY_LOGO_DATA_URI ? `<img src="${COMPANY_LOGO_DATA_URI}" alt="" />` : ''}</div>
    <div class="page-body">
      ${renderLetterheadBlock('Human Resources Division &nbsp;|&nbsp; Terms of Offer')}

      <h1 class="doc-title">TERMS OF OFFER &amp; ACCEPTANCE</h1>
      <div class="doc-sub">{{Position}} &nbsp;|&nbsp; SYNERGY CLOUD AI SOLUTIONS PVT. LTD.</div>

      <div class="sec-title"><span class="sec-num">04</span>PROBATION, CONFIRMATION &amp; NOTICE PERIOD</div>
      <p>
        Your employment terms follow the schedule summarized as <strong>{{Duration}}</strong>. Confirmation of service is contingent
        upon satisfactory performance, conduct, and attendance during the probationary evaluation window. Either party may
        terminate employment by serving written notice or compensation in lieu thereof in accordance with HR policy.
      </p>

      <div class="sec-title"><span class="sec-num">05</span>CONFIDENTIALITY &amp; INTELLECTUAL PROPERTY</div>
      <p>
        During and after your employment with Synergy Cloud AI Solutions Pvt. Ltd., you shall maintain strict confidentiality
        over proprietary source code, client architectures, AI models, datasets, commercial proposals, credentials, and trade
        secrets. All inventions, software, designs, and deliverables authored during your service constitute exclusive intellectual
        property of the Company.
      </p>

      <div class="sec-title"><span class="sec-num">06</span>BACKGROUND VERIFICATION &amp; ONBOARDING DOCUMENTS</div>
      <p>
        This offer is contingent upon satisfactory verification of academic credentials, identity records (PAN, Aadhaar/Passport),
        and prior employment relieving documentation. Any material misrepresentation may render this offer void without liability.
      </p>

      <div class="sec-title"><span class="sec-num">07</span>ACCEPTANCE &amp; VALIDITY</div>
      <p>
        Kindly indicate your formal acceptance by signing below and emailing the scanned copy to
        <strong>AskHR@synergycloudai.com</strong>. Upon joining, a comprehensive Letter of Appointment and Employee Handbook
        acknowledgement will govern ongoing service.
      </p>

      ${SIGNATURE_BLOCK(
        'CANDIDATE ACCEPTANCE',
        'I, {{Name}}, accept this Offer of Employment on the terms, compensation, and conditions outlined above.'
      )}
    </div>

    ${FOOTER_HTML(2)}
  </div>

</body>
</html>`;

/**
 * Predefined 2-Page Corporate Appointment Letter PDF Template.
 */
export const DEFAULT_APPOINTMENT_LETTER_TEMPLATE_HTML = `<!--LETTER_TYPE:appointment_letter-->
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Letter of Appointment - {{Name}}</title>
<style>${SHARED_LETTER_CSS}</style>
</head>
<body>

  <div class="page">
    <div class="watermark">${COMPANY_LOGO_DATA_URI ? `<img src="${COMPANY_LOGO_DATA_URI}" alt="" />` : ''}</div>
    <div class="page-body">
      ${renderLetterheadBlock('Human Resources Division &nbsp;|&nbsp; Official Appointment Letter')}

      <h1 class="doc-title">LETTER OF APPOINTMENT</h1>
      <div class="doc-sub">{{Position}} &nbsp;|&nbsp; {{Project}}</div>

      <div class="meta-bar">
        <div class="meta-col"><span class="meta-label">APPOINTMENT DATE</span><span class="meta-val">{{Date}}</span></div>
        <div class="meta-col"><span class="meta-label">APPOINTMENT REF</span><span class="meta-val">SCAI/HR/APPT/{{Employee_ID}}</span></div>
      </div>

      <div class="issued-label">APPOINTEE DETAILS</div>
      <div class="candidate-name">{{Name}}</div>
      <div class="candidate-meta">{{Email}} &nbsp;|&nbsp; Employee ID: {{Employee_ID}}</div>

      <p class="subject-line"><span class="subject-tag">SUBJECT</span><strong>Formal Appointment as {{Position}} — {{Project}}</strong></p>
      <p><strong>Dear {{Name}},</strong></p>
      <p>
        Following your acceptance of our employment offer, <strong>Synergy Cloud AI Solutions Pvt. Ltd.</strong> is pleased to
        formally appoint you to the post of <strong>{{Position}}</strong> in the <strong>{{Project}}</strong> department with effect
        from <strong>{{Dates}}</strong>, governed by the service rules and terms stated herein.
      </p>

      <div class="sec-title"><span class="sec-num">01</span>APPOINTMENT &amp; REMUNERATION SCHEDULE</div>
      <table class="details-grid">
        <tr>
          <td><div class="grid-k">Appointed Designation</div><div class="grid-v">{{Position}}</div></td>
          <td><div class="grid-k">Department / Function</div><div class="grid-v">{{Project}}</div></td>
        </tr>
        <tr>
          <td><div class="grid-k">Annual Gross Compensation (CTC)</div><div class="grid-v">{{Project_Subtitle}}</div></td>
          <td><div class="grid-k">Date of Joining / Effective Date</div><div class="grid-v">{{Dates}}</div></td>
        </tr>
        <tr>
          <td><div class="grid-k">Probation &amp; Notice Period</div><div class="grid-v">{{Duration}}</div></td>
          <td><div class="grid-k">Base Location &amp; Working Hours</div><div class="grid-v">{{Mode_Hours}}</div></td>
        </tr>
        <tr>
          <td><div class="grid-k">Reporting Authority</div><div class="grid-v">{{Reporting_To}}</div></td>
          <td><div class="grid-k">Official Employee ID</div><div class="grid-v">{{Employee_ID}}</div></td>
        </tr>
      </table>

      <div class="sec-title"><span class="sec-num">02</span>DUTIES, CONDUCT &amp; WORK SCHEDULE</div>
      <ul>
        <li>You shall perform all responsibilities assigned under <strong>{{Project}}</strong> diligently and report to <strong>{{Reporting_To}}</strong>.</li>
        <li>Your standard work arrangement is <strong>{{Mode_Hours}}</strong>, with reasonable flexibility expected to support critical client deliverables.</li>
        <li>You will be eligible for annual earned leave, casual leave, and public holidays in accordance with Company HR Policy.</li>
        <li>The Company reserves the right to transfer or assign you to any division, subsidiary, or project location based on business needs.</li>
      </ul>

      <div class="sec-title"><span class="sec-num">03</span>REMUNERATION &amp; STATUTORY COMPLIANCE</div>
      <p>
        Your annual Cost to Company is fixed at <strong>{{Project_Subtitle}}</strong>, payable monthly in arrears after statutory
        deductions (TDS, EPF, Professional Tax, and applicable contributions). Compensation reviews are conducted annually based on
        individual performance and company results.
      </p>
    </div>

    ${FOOTER_HTML(1)}
  </div>

  <div class="page">
    <div class="watermark">${COMPANY_LOGO_DATA_URI ? `<img src="${COMPANY_LOGO_DATA_URI}" alt="" />` : ''}</div>
    <div class="page-body">
      ${renderLetterheadBlock('Human Resources Division &nbsp;|&nbsp; Conditions of Service')}

      <h1 class="doc-title">CONDITIONS OF SERVICE &amp; ACKNOWLEDGEMENT</h1>
      <div class="doc-sub">{{Position}} &nbsp;|&nbsp; SYNERGY CLOUD AI SOLUTIONS PVT. LTD.</div>

      <div class="sec-title"><span class="sec-num">04</span>PROBATION, CONFIRMATION &amp; SEPARATION</div>
      <p>
        Your service is governed by the probation and notice terms specified as <strong>{{Duration}}</strong>. Upon successful
        completion of probation, your appointment stands confirmed in writing. Post confirmation, separation requires formal written
        notice or salary in lieu thereof as defined in Company policy, and complete handover of all Company assets and records.
      </p>

      <div class="sec-title"><span class="sec-num">05</span>CONFIDENTIALITY, NON-DISCLOSURE &amp; IP ASSIGNMENT</div>
      <p>
        You shall treat all technical, financial, client, employee, and strategic data of Synergy Cloud AI Solutions Pvt. Ltd. as
        strictly confidential both during service and indefinitely thereafter. All software code, AI workflows, documentation, patents,
        and work product created during your appointment belong exclusively to the Company.
      </p>

      <div class="sec-title"><span class="sec-num">06</span>EXCLUSIVITY OF SERVICE &amp; CODE OF ETHICS</div>
      <p>
        During your employment, you shall devote your full working time and professional attention exclusively to the Company and
        shall not engage in any competing, advisory, or conflicting commercial employment without prior written consent from the Board.
      </p>

      <div class="sec-title"><span class="sec-num">07</span>GOVERNING LAW &amp; JURISDICTION</div>
      <p>
        This Letter of Appointment shall be construed and governed in accordance with the laws of India, with exclusive jurisdiction
        vested in the competent courts at <strong>Hyderabad, Telangana</strong>.
      </p>

      ${SIGNATURE_BLOCK(
        'EMPLOYEE ACKNOWLEDGEMENT',
        'I, {{Name}} (Employee ID: {{Employee_ID}}), acknowledge receipt of this Letter of Appointment and agree to abide by all terms and Company policies.'
      )}
    </div>

    ${FOOTER_HTML(2)}
  </div>

</body>
</html>`;

export function detectCampaignLetterType(emailTemplateHtml?: string, offerTemplateHtml?: string): LetterType {
  const combined = `${emailTemplateHtml || ''}\n${offerTemplateHtml || ''}`;
  if (combined.includes('<!--LETTER_TYPE:appointment_letter-->')) {
    return 'appointment_letter';
  }
  if (combined.includes('<!--LETTER_TYPE:offer_letter-->')) {
    return 'offer_letter';
  }
  if (/<h1[^>]*>\s*LETTER OF APPOINTMENT\s*<\/h1>/i.test(combined)) {
    return 'appointment_letter';
  }
  return 'offer_letter';
}

export function getTemplatesForLetterType(letterType: LetterType): {
  emailTemplateHtml: string;
  offerTemplateHtml: string;
} {
  if (letterType === 'appointment_letter') {
    return {
      emailTemplateHtml: DEFAULT_APPOINTMENT_EMAIL_TEMPLATE_HTML,
      offerTemplateHtml: DEFAULT_APPOINTMENT_LETTER_TEMPLATE_HTML,
    };
  }
  return {
    emailTemplateHtml: DEFAULT_OFFER_EMAIL_TEMPLATE_HTML,
    offerTemplateHtml: DEFAULT_OFFER_LETTER_TEMPLATE_HTML,
  };
}

function splitDates(dates: string): { startDate: string; endDate: string } {
  const parts = dates.split(/\s*[–—-]\s*|\s+to\s+/i).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return { startDate: parts[0], endDate: parts.slice(1).join(' – ') };
  }
  return { startDate: dates, endDate: dates };
}

function splitModeHours(modeHours: string): { workingMode: string; workingHours: string } {
  const parts = modeHours.split(/\s*[•|]\s*/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return { workingMode: parts[0], workingHours: parts.slice(1).join(' • ') };
  }
  return { workingMode: modeHours, workingHours: modeHours };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function buildPlaceholderMap(params: OfferTemplateParams): Record<string, string> {
  const today = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const { startDate, endDate } = splitDates(params.dates);
  const { workingMode, workingHours } = splitModeHours(params.modeHours);

  return {
    name: params.candidateName,
    candidate_name: params.candidateName,
    candidatename: params.candidateName,
    employee_id: params.employeeId || '',
    employeeid: params.employeeId || '',
    email: params.candidateEmail || '',
    project: params.project,
    project_subtitle: params.projectSubtitle,
    projectsubtitle: params.projectSubtitle,
    position: params.position,
    duration: params.duration,
    dates: params.dates,
    start_date: startDate,
    startdate: startDate,
    end_date: endDate,
    enddate: endDate,
    mode_hours: params.modeHours,
    modehours: params.modeHours,
    working_mode: workingMode,
    workingmode: workingMode,
    working_hours: workingHours,
    workinghours: workingHours,
    reporting_to: params.reportingTo,
    reportingto: params.reportingTo,
    logo_url: params.logoUrl || COMPANY_LOGO_DATA_URI,
    logourl: params.logoUrl || COMPANY_LOGO_DATA_URI,
    banner_url: params.bannerUrl || '',
    bannerurl: params.bannerUrl || '',
    date: today,
    today,
  };
}

/**
 * Replaces {{placeholder}} tokens in an HTML template using HTML-escaped values.
 */
export function interpolateHtmlTemplate(templateHtml: string, params: OfferTemplateParams): string {
  const values = buildPlaceholderMap(params);
  return templateHtml.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (fullMatch, rawKey: string) => {
    const normalized = rawKey.trim().toLowerCase();
    if (normalized in values) {
      return escapeHtml(values[normalized]);
    }
    return fullMatch;
  });
}

/**
 * Builds the email subject line for an Offer Letter or Appointment Letter campaign.
 */
export function buildOfferSubject(
  project: string,
  letterType: LetterType = 'offer_letter',
  position?: string
): string {
  const roleLabel = position?.trim() || project.trim();
  if (letterType === 'appointment_letter') {
    return `Letter of Appointment – ${roleLabel} | Synergy Cloud AI Solutions`;
  }
  return `Offer of Employment – ${roleLabel} | Synergy Cloud AI Solutions`;
}

/**
 * Converts a stored image file (local disk or Supabase Storage) to a data URI, or falls back to the provided URL.
 */
export async function resolveBannerUrl(bannerStoragePath: string | null | undefined, bannerUrl: string): Promise<string> {
  if (bannerStoragePath) {
    const buffer = await readStoredFile(bannerStoragePath);
    if (buffer) {
      const ext = path.extname(bannerStoragePath).toLowerCase();
      const mime =
        ext === '.png'
          ? 'image/png'
          : ext === '.webp'
            ? 'image/webp'
            : ext === '.gif'
              ? 'image/gif'
              : 'image/jpeg';
      return `data:${mime};base64,${buffer.toString('base64')}`;
    }
  }
  return bannerUrl;
}

/**
 * Renders the HTML body for an individual candidate offer or appointment email.
 */
export function renderOfferEmailHtml(params: OfferTemplateParams): string {
  const fallback =
    params.letterType === 'appointment_letter'
      ? DEFAULT_APPOINTMENT_EMAIL_TEMPLATE_HTML
      : DEFAULT_OFFER_EMAIL_TEMPLATE_HTML;
  let template = params.emailTemplateHtml?.trim() || fallback;
  if (!params.bannerUrl.trim()) {
    template = template.replace(
      /<tr>\s*<td[^>]*>\s*<img[^>]*\{\{\s*Banner_URL\s*\}\}[^>]*>\s*<\/td>\s*<\/tr>/i,
      ''
    );
  }
  return interpolateHtmlTemplate(template, params);
}

/**
 * Renders the HTML document used to generate a candidate's PDF offer or appointment letter.
 */
export function renderOfferLetterHtml(params: OfferTemplateParams): string {
  const fallback =
    params.letterType === 'appointment_letter'
      ? DEFAULT_APPOINTMENT_LETTER_TEMPLATE_HTML
      : DEFAULT_OFFER_LETTER_TEMPLATE_HTML;
  const template = params.offerTemplateHtml?.trim() || fallback;
  return interpolateHtmlTemplate(template, params);
}
