import fs from 'fs';
import path from 'path';
import { readStoredFile } from './db.js';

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

/**
 * Predefined Email HTML Template (VoiceOps AI / Synergy Cloud AI Solutions).
 * Edit this template directly in codebase to customize email copy or styling.
 */
export const DEFAULT_EMAIL_TEMPLATE_HTML = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>{{Project}} Internship Offer</title></head>
<body style="margin:0;padding:0;background:#080f2b;font-family:Arial,Helvetica,sans-serif;color:#17213d;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#080f2b;">
<tr><td align="center" style="padding:24px 10px;">
<table role="presentation" width="660" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:660px;background:#ffffff;border-radius:18px;overflow:hidden;">
  <tr><td style="padding:17px 25px;background:#101b46;border-bottom:1px solid #34427c;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
      <td width="76" valign="middle"><img src="{{Logo_URL}}" width="68" alt="Synergy Cloud AI Solutions" style="display:block;width:68px;height:auto;border:0;background:#fff;border-radius:10px;padding:4px;"></td>
      <td valign="middle" style="padding-left:12px;">
        <div style="font-size:17px;line-height:21px;font-weight:800;letter-spacing:.5px;color:#fff;">SYNERGY CLOUD</div>
        <div style="font-size:10px;line-height:16px;letter-spacing:3px;font-weight:bold;color:#58d9ff;">AI SOLUTIONS PVT. LTD.</div>
        <div style="font-size:10px;line-height:15px;color:#b8c8ec;">AI&nbsp;&nbsp;|&nbsp;&nbsp;Cloud&nbsp;&nbsp;|&nbsp;&nbsp;Full-Stack&nbsp;&nbsp;|&nbsp;&nbsp;Generative AI</div>
      </td>
      <td align="right" valign="middle"><span style="display:inline-block;padding:7px 10px;border:1px solid #4e5d9b;border-radius:20px;color:#c9d7ff;font-size:9px;letter-spacing:1px;">CAREERS / 2026</span></td>
    </tr></table>
  </td></tr>
  <tr><td style="background:#101b46;padding:0;">
    <img src="{{Banner_URL}}" width="660" alt="Futuristic AI cloud and voice technology" style="display:block;width:100%;max-width:660px;height:auto;border:0;">
  </td></tr>
  <tr><td style="padding:25px 30px 6px;background:#fff;">
    <div style="font-size:10px;letter-spacing:2px;font-weight:bold;color:#6b38d1;">YOUR NEXT CHAPTER STARTS HERE</div>
    <h1 style="margin:8px 0 5px;font-size:27px;line-height:34px;color:#111d49;">Congratulations, {{Name}}!</h1>
    <div style="font-size:15px;line-height:23px;font-weight:bold;color:#087eae;">You have been selected for the {{Project}} internship.</div>
  </td></tr>
  <tr><td style="padding:14px 30px 8px;font-size:14px;line-height:23px;color:#394761;">
    <p style="margin:0 0 12px;">Dear {{Name}},</p>
    <p style="margin:0 0 12px;">Greetings from <strong style="color:#17234d;">Synergy Cloud AI Solutions Pvt. Ltd.</strong>!</p>
    <p style="margin:0 0 12px;">We are pleased to offer you an internship opportunity as an <strong>{{Position}}</strong> under our <strong>{{Project}} Project</strong>.</p>
    <p style="margin:0 0 12px;">Please find attached your official Internship Offer Letter, which outlines the internship details, duration, project overview, roles and responsibilities, learning opportunities, and other terms and conditions.</p>
  </td></tr>
  <tr><td style="padding:10px 30px 20px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid #dce3f5;border-radius:12px;overflow:hidden;">
      <tr><td colspan="2" style="padding:13px 16px;background:#29216e;color:#fff;font-size:15px;font-weight:bold;">✦ &nbsp; Internship Snapshot</td></tr>
      <tr style="background:#f3f5ff;"><td width="36%" style="padding:10px 13px;border-bottom:1px solid #e0e5f4;color:#515a85;font-size:12px;font-weight:bold;">PROJECT</td><td style="padding:10px 13px;border-bottom:1px solid #e0e5f4;color:#1c2850;font-size:13px;">{{Project_Subtitle}}</td></tr>
      <tr><td style="padding:9px 13px;border-bottom:1px solid #e0e5f4;color:#515a85;font-size:12px;font-weight:bold;">POSITION</td><td style="padding:9px 13px;border-bottom:1px solid #e0e5f4;color:#1c2850;font-size:13px;">{{Position}}</td></tr>
      <tr style="background:#f3f5ff;"><td style="padding:9px 13px;border-bottom:1px solid #e0e5f4;color:#515a85;font-size:12px;font-weight:bold;">DURATION</td><td style="padding:9px 13px;border-bottom:1px solid #e0e5f4;color:#1c2850;font-size:13px;">{{Duration}}</td></tr>
      <tr><td style="padding:9px 13px;border-bottom:1px solid #e0e5f4;color:#515a85;font-size:12px;font-weight:bold;">DATES</td><td style="padding:9px 13px;border-bottom:1px solid #e0e5f4;color:#1c2850;font-size:13px;">{{Dates}}</td></tr>
      <tr style="background:#f3f5ff;"><td style="padding:9px 13px;border-bottom:1px solid #e0e5f4;color:#515a85;font-size:12px;font-weight:bold;">MODE / HOURS</td><td style="padding:9px 13px;border-bottom:1px solid #e0e5f4;color:#1c2850;font-size:13px;">{{Mode_Hours}}</td></tr>
      <tr><td style="padding:9px 13px;color:#515a85;font-size:12px;font-weight:bold;">REPORTING TO</td><td style="padding:9px 13px;color:#1c2850;font-size:13px;">{{Reporting_To}}</td></tr>
    </table>
  </td></tr>
  <tr><td style="padding:0 30px 20px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f0f8ff;border-radius:12px;">
      <tr><td style="padding:16px 17px;">
        <div style="font-size:14px;font-weight:bold;color:#17234d;margin-bottom:9px;">What you’ll get to explore</div>
        <div style="font-size:12px;line-height:23px;color:#3f5275;">☁ Cloud Computing &nbsp; • &nbsp; Full-Stack Development<br>✧ Generative AI &nbsp; • &nbsp; RAG Systems &nbsp; • &nbsp; Voice AI<br>⌘ Real-world application development</div>
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="padding:0 30px 24px;font-size:14px;line-height:23px;color:#394761;">
    <p style="margin:0 0 14px;">We look forward to providing you with practical experience in Cloud Computing, Full-Stack Development, Generative AI, RAG, Voice AI, and real-world application development.</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#fff8e8;border-left:4px solid #f3a712;border-radius:5px;">
      <tr><td style="padding:13px 15px;font-size:13px;line-height:21px;color:#4c3a16;"><strong style="color:#3d2c0d;">NEXT STEP</strong><br>Kindly review the attached offer letter, sign the acceptance section, and share the signed copy with us as confirmation of your acceptance.</td></tr>
    </table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:16px;background:#f4f1ff;border:1px solid #ddd5ff;border-radius:10px;">
      <tr><td style="padding:14px 16px;font-size:13px;line-height:21px;color:#34345f;">
        <strong style="color:#29216e;">ACCEPTANCE &amp; SIGNATURE</strong><br>
        Please sign the acceptance section in the attached offer letter (by hand or using an accepted e-signature tool) and email the signed PDF back to <a href="mailto:AskHR@synergycloudai.com" style="color:#087eae;font-weight:bold;text-decoration:none;">AskHR@synergycloudai.com</a>.<br><br>
        <strong>Candidate name:</strong> {{Name}}<br>
        <strong>Employee ID:</strong> {{Employee_ID}}<br>
        <strong>Candidate signature:</strong> To be completed on the attached offer letter<br>
        <strong>Date of acceptance:</strong> To be completed by the candidate
      </td></tr>
    </table>
    <p style="margin:17px 0 0;">We are excited to welcome you to the {{Project}} internship programme and wish you a great learning experience with Synergy Cloud AI Solutions!</p>
    <p style="margin:17px 0 0;">Best Regards,<br><strong style="color:#17234d;">HR Team</strong><br>Synergy Cloud AI Solutions Pvt. Ltd.</p>
  </td></tr>
  <tr><td style="padding:20px 26px;background:#101b46;border-top:4px solid #20c8f2;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
      <td valign="middle">
        <div style="font-size:15px;line-height:20px;font-weight:bold;color:#fff;">HR TEAM</div>
        <div style="font-size:12px;line-height:19px;color:#c4d2f1;">Synergy Cloud AI Solutions Pvt. Ltd.</div>
        <div style="font-size:12px;line-height:19px;"><a href="mailto:AskHR@synergycloudai.com" style="color:#5bdcff;text-decoration:none;">AskHR@synergycloudai.com</a></div>
        <div style="font-size:12px;line-height:19px;"><a href="https://www.synergycloudai.com/" style="color:#5bdcff;text-decoration:none;">www.synergycloudai.com</a></div>
      </td>
      <td width="115" align="right" valign="middle"><span style="display:inline-block;padding:10px;border:1px solid #40568a;border-radius:10px;color:#d7e5ff;font-size:10px;letter-spacing:1px;">VOICEOPS<br><strong style="font-size:15px;color:#55ddff;">AI</strong></span></td>
    </tr></table>
    <div style="border-top:1px solid #34416f;margin-top:15px;padding-top:11px;color:#98a9d0;font-size:10px;line-height:15px;">This message and its attachment are intended for the named recipient. If you received this email in error, please notify HR.</div>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;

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

/**
 * Predefined 2-Page Internship Offer Letter PDF Template (Synergy Cloud AI Solutions Pvt. Ltd.).
 * Edit this template directly in codebase to customize document text or layout.
 */
export const DEFAULT_OFFER_LETTER_TEMPLATE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Internship Offer Letter - {{Name}}</title>
<style>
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
    font-size: 11.4px;
    line-height: 1.48;
  }
  .page {
    position: relative;
    width: 100%;
    height: 277mm;
    border: 2px solid #2b4c7e;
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
    opacity: 0.06;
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
    border: 1.5px solid #1887c7;
    border-bottom: 2px solid #d49b35;
    background: #ffffff;
    margin-bottom: 16px;
  }
  .lh-logo {
    width: 155px;
    padding: 8px 12px;
    border-right: 1.5px solid #1887c7;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #ffffff;
  }
  .lh-logo img {
    max-width: 122px;
    max-height: 76px;
    width: auto;
    height: auto;
    display: block;
  }
  .lh-info {
    flex: 1;
    padding: 12px 16px;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .lh-company {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 14.5px;
    font-weight: 700;
    color: #14365d;
    letter-spacing: 0.3px;
  }
  .lh-tags {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 9px;
    font-weight: 700;
    color: #0e7490;
    letter-spacing: 0.6px;
    margin-top: 3px;
  }
  .lh-comm {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 8px;
    color: #b7791f;
    letter-spacing: 0.4px;
    margin-top: 3px;
  }
  .doc-title {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 20px;
    font-weight: 700;
    color: #14365d;
    margin: 0 0 2px;
  }
  .doc-sub {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.5px;
    color: #0e7490;
    text-transform: uppercase;
    margin-bottom: 10px;
  }
  .meta-bar {
    display: flex;
    border-top: 1px solid #cbd5e1;
    border-bottom: 1px solid #cbd5e1;
    background: #f4f7fb;
    padding: 6px 10px;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 10px;
    margin-bottom: 12px;
  }
  .meta-col {
    flex: 1;
  }
  .meta-label {
    color: #0e7490;
    font-weight: 700;
    font-size: 8.5px;
    letter-spacing: 0.5px;
    margin-right: 6px;
  }
  .meta-val {
    color: #0f172a;
    font-weight: 700;
  }
  .issued-label {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 8.5px;
    font-weight: 700;
    color: #0e7490;
    letter-spacing: 0.6px;
    margin-bottom: 2px;
  }
  .candidate-name {
    font-size: 14px;
    font-weight: 700;
    color: #14365d;
    margin-bottom: 1px;
  }
  .candidate-meta {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 10.5px;
    color: #475569;
    margin-bottom: 10px;
  }
  .subject-line {
    font-size: 11.5px;
    margin: 0 0 10px;
  }
  .subject-tag {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 9.5px;
    font-weight: 700;
    color: #0e7490;
    letter-spacing: 0.4px;
    margin-right: 6px;
  }
  .sec-title {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 10.5px;
    font-weight: 700;
    color: #14365d;
    letter-spacing: 0.3px;
    margin: 12px 0 6px;
    text-transform: uppercase;
  }
  .sec-num {
    color: #0e7490;
    margin-right: 5px;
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
    color: #0e7490;
    letter-spacing: 0.5px;
    text-transform: uppercase;
    margin-bottom: 2px;
  }
  .grid-v {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 11px;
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
    margin-top: 14px;
  }
  .sig-table td {
    width: 50%;
    border: 1px solid #cbd5e1;
    background: #f4f7fb;
    padding: 12px 14px;
    vertical-align: top;
    font-size: 10.5px;
  }
  .sig-hdr {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 8.5px;
    font-weight: 700;
    color: #0e7490;
    letter-spacing: 0.5px;
    margin-bottom: 4px;
  }
  .sig-title {
    font-size: 12px;
    font-weight: 700;
    color: #14365d;
    margin-bottom: 4px;
  }
  .sig-line {
    margin-top: 10px;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 10px;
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
    color: #14365d;
  }
</style>
</head>
<body>

  <!-- PAGE 1 -->
  <div class="page">
    <div class="watermark">${COMPANY_LOGO_DATA_URI ? `<img src="${COMPANY_LOGO_DATA_URI}" alt="" />` : ''}</div>
    <div class="page-body">
      <div class="letterhead">
        <div class="lh-logo">
          ${COMPANY_LOGO_DATA_URI ? `<img src="${COMPANY_LOGO_DATA_URI}" alt="Synergy Cloud AI Solutions" />` : '<strong>Synergy Cloud</strong>'}
        </div>
        <div class="lh-info">
          <div class="lh-company">SYNERGY CLOUD AI SOLUTIONS PVT. LTD.</div>
          <div class="lh-tags">CLOUD &nbsp;•&nbsp; FULL-STACK &nbsp;•&nbsp; GENERATIVE AI</div>
          <div class="lh-comm">INTERNSHIP PROGRAMME &nbsp;|&nbsp; OFFICIAL COMMUNICATION</div>
        </div>
      </div>

      <h1 class="doc-title">INTERNSHIP OFFER LETTER</h1>
      <div class="doc-sub">{{Project}} &nbsp;|&nbsp; {{Position}}</div>

      <div class="meta-bar">
        <div class="meta-col"><span class="meta-label">ISSUE DATE</span><span class="meta-val">{{Date}}</span></div>
        <div class="meta-col"><span class="meta-label">OFFER REFERENCE</span><span class="meta-val">SCAI/INT/2026/{{Employee_ID}}</span></div>
      </div>

      <div class="issued-label">ISSUED TO</div>
      <div class="candidate-name">{{Name}}</div>
      <div class="candidate-meta">{{Email}} &nbsp;|&nbsp; ID: {{Employee_ID}}</div>

      <p class="subject-line"><span class="subject-tag">SUBJECT</span><strong>Offer of Internship – {{Project}} Project</strong></p>
      <p><strong>Dear {{Name}},</strong></p>
      <p>
        Synergy Cloud AI Solutions Pvt. Ltd. is pleased to offer you an internship opportunity as an
        <strong>{{Position}}</strong> under our <strong>{{Project}} Project</strong>. We appreciate your interest in
        emerging technologies and look forward to your participation in this project-based learning programme.
      </p>

      <div class="sec-title"><span class="sec-num">01</span>INTERNSHIP DETAILS</div>
      <table class="details-grid">
        <tr>
          <td><div class="grid-k">Position</div><div class="grid-v">{{Position}}</div></td>
          <td><div class="grid-k">Project</div><div class="grid-v">{{Project}}</div></td>
        </tr>
        <tr>
          <td><div class="grid-k">Duration</div><div class="grid-v">{{Duration}}</div></td>
          <td><div class="grid-k">Start Date</div><div class="grid-v">{{Start_Date}}</div></td>
        </tr>
        <tr>
          <td><div class="grid-k">End Date</div><div class="grid-v">{{End_Date}}</div></td>
          <td><div class="grid-k">Working Mode</div><div class="grid-v">{{Working_Mode}}</div></td>
        </tr>
        <tr>
          <td><div class="grid-k">Working Hours</div><div class="grid-v">{{Working_Hours}}</div></td>
          <td><div class="grid-k">Reporting To</div><div class="grid-v">{{Reporting_To}}</div></td>
        </tr>
      </table>

      <div class="sec-title"><span class="sec-num">02</span>PROJECT OVERVIEW – {{Project}}</div>
      <p>
        {{Project}} is an AI-powered voice automation platform designed to automate voice-based interactions using
        Artificial Intelligence, Large Language Models (LLMs), speech technologies and cloud-based services. During
        this internship, you will gain practical exposure to a real-world AI application and modern software engineering
        practices.
      </p>

      <div class="sec-title"><span class="sec-num">03</span>ROLES AND RESPONSIBILITIES</div>
      <ul>
        <li>Understand the {{Project}} platform architecture and business requirements.</li>
        <li>Learn and implement concepts related to Generative AI and Large Language Models.</li>
        <li>Explore Speech-to-Text (STT) and Text-to-Speech (TTS) technologies.</li>
        <li>Work with AI-powered conversational workflows, voice automation, REST APIs and backend services.</li>
        <li>Explore AI agent concepts, prompt engineering and tool integrations.</li>
        <li>Participate in development, testing, debugging and code reviews.</li>
        <li>Prepare technical documentation and project demonstrations; collaborate with mentors and team members.</li>
      </ul>

      <div class="sec-title"><span class="sec-num">04</span>LEARNING AND DEVELOPMENT</div>
      <p>
        The programme provides practical exposure to Generative AI and LLM fundamentals; AI agents and conversational AI;
        voice automation and speech processing; Python / .NET and REST API development, as applicable; cloud
        technologies and AI service integrations; software development lifecycle and Agile practices; and real-world
        project development and deployment concepts.
      </p>
    </div>

    <div class="footer">
      202, Plot No. 526, Sarah Enclave, Gayatri Nagar, Madhapur, Hyderabad – 500018<br />
      +91 9866856453 &nbsp;|&nbsp; AskHR@synergycloudai.com &nbsp;|&nbsp; www.synergycloudaisolutions.com
      <span class="footer-page">PAGE 1</span>
    </div>
  </div>

  <!-- PAGE 2 -->
  <div class="page">
    <div class="watermark">${COMPANY_LOGO_DATA_URI ? `<img src="${COMPANY_LOGO_DATA_URI}" alt="" />` : ''}</div>
    <div class="page-body">
      <div class="letterhead">
        <div class="lh-logo">
          ${COMPANY_LOGO_DATA_URI ? `<img src="${COMPANY_LOGO_DATA_URI}" alt="Synergy Cloud AI Solutions" />` : '<strong>Synergy Cloud</strong>'}
        </div>
        <div class="lh-info">
          <div class="lh-company">SYNERGY CLOUD AI SOLUTIONS PVT. LTD.</div>
          <div class="lh-tags">CLOUD &nbsp;•&nbsp; FULL-STACK &nbsp;•&nbsp; GENERATIVE AI</div>
          <div class="lh-comm">INTERNSHIP PROGRAMME &nbsp;|&nbsp; OFFICIAL COMMUNICATION</div>
        </div>
      </div>

      <h1 class="doc-title">INTERNSHIP TERMS &amp; ACCEPTANCE</h1>
      <div class="doc-sub">{{Project}} &nbsp;|&nbsp; SYNERGY CLOUD AI SOLUTIONS PVT. LTD.</div>

      <div class="sec-title"><span class="sec-num">05</span>INTERNSHIP EXPECTATIONS</div>
      <p>We expect you to:</p>
      <ul>
        <li>Demonstrate commitment, curiosity and a willingness to learn.</li>
        <li>Complete assigned tasks within agreed timelines and attend scheduled technical sessions and project discussions.</li>
        <li>Maintain proper communication with your mentor and team; follow coding standards and development guidelines.</li>
        <li>Maintain confidentiality of project information and company data, and demonstrate professionalism and teamwork.</li>
      </ul>

      <div class="sec-title"><span class="sec-num">06</span>CONFIDENTIALITY AND INTELLECTUAL PROPERTY</div>
      <p>
        All project information, source code, documents, credentials, business requirements and other confidential material
        accessed during the internship must remain confidential. Work, code, documentation and deliverables created as
        part of the internship are subject to the organization&apos;s communicated intellectual-property and ownership
        policies. Interns must not disclose project materials or confidential information to unauthorized persons or
        publish them without prior written approval.
      </p>

      <div class="sec-title"><span class="sec-num">07</span>INTERNSHIP COMPLETION AND CERTIFICATION</div>
      <p>
        Successful completion, subject to satisfactory participation, task completion and project evaluation, makes the
        intern eligible for an Internship Completion Certificate. Evaluation may consider technical learning and
        implementation, deliverable quality, problem-solving and communication, collaboration, overall contribution and
        the final project demonstration.
      </p>

      <div class="sec-title"><span class="sec-num">08</span>GENERAL TERMS</div>
      <ul>
        <li>This internship is intended primarily for learning and practical project exposure.</li>
        <li>The internship does not guarantee permanent employment or a future job offer.</li>
        <li>Any extension or change to the internship duration will be communicated separately.</li>
        <li>Either party may discontinue the internship by providing reasonable prior notice, subject to the applicable internship policy.</li>
      </ul>
      <p style="margin-top:10px;">
        We welcome you to the {{Project}} team and look forward to your contributions and learning journey. We wish you a
        successful internship experience.
      </p>

      <table class="sig-table">
        <tr>
          <td>
            <div class="sig-hdr">FOR THE COMPANY</div>
            <div class="sig-title">Authorized Signatory</div>
            <div>Founder / Director</div>
            <div><strong>Synergy Cloud AI Solutions Pvt. Ltd.</strong></div>
            ${
              AUTHORIZED_SIGNATURE_DATA_URI
                ? `<div style="margin:6px 0 4px;"><img src="${AUTHORIZED_SIGNATURE_DATA_URI}" alt="Authorized Signature" style="max-width:190px;max-height:70px;width:auto;height:auto;display:block;" /></div>`
                : '<div style="margin-top:34px;"></div>'
            }
            <div class="sig-line" style="margin-top:4px;">Date: {{Date}}</div>
          </td>
          <td>
            <div class="sig-hdr">ACCEPTANCE OF INTERNSHIP OFFER</div>
            <div>I, {{Name}}, accept this internship offer and agree to the terms and conditions stated in this letter.</div>
            <div class="sig-line">Intern Name: ___________________________</div>
            <div class="sig-line">Signature: _____________________________</div>
            <div class="sig-line">Date: _________________________________</div>
          </td>
        </tr>
      </table>
    </div>

    <div class="footer">
      202, Plot No. 526, Sarah Enclave, Gayatri Nagar, Madhapur, Hyderabad – 500018<br />
      +91 9866856453 &nbsp;|&nbsp; AskHR@synergycloudai.com &nbsp;|&nbsp; www.synergycloudaisolutions.com
      <span class="footer-page">PAGE 2</span>
    </div>
  </div>

</body>
</html>`;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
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
 * Builds the offer email subject line for a campaign project.
 */
export function buildOfferSubject(project: string): string {
  return `Offer of Internship – ${project} Project`;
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
 * Renders the HTML body for an individual candidate offer email.
 */
export function renderOfferEmailHtml(params: OfferTemplateParams): string {
  let template = params.emailTemplateHtml?.trim() || DEFAULT_EMAIL_TEMPLATE_HTML;
  if (!params.bannerUrl.trim()) {
    template = template.replace(
      /<tr>\s*<td[^>]*>\s*<img[^>]*\{\{\s*Banner_URL\s*\}\}[^>]*>\s*<\/td>\s*<\/tr>/i,
      ''
    );
  }
  return interpolateHtmlTemplate(template, params);
}

/**
 * Renders the HTML document used to generate a candidate's PDF offer letter.
 */
export function renderOfferLetterHtml(params: OfferTemplateParams): string {
  const template = params.offerTemplateHtml?.trim() || DEFAULT_OFFER_LETTER_TEMPLATE_HTML;
  return interpolateHtmlTemplate(template, params);
}
