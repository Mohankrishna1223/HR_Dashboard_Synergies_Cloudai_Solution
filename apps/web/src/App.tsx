import React, { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import { API_BASE, apiFetch, getAuthToken, getPrivatePdfUrl, setAuthToken } from './api';
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  CloseIcon,
  EyeIcon,
  EyeSlashIcon,
  PaperPlaneIcon,
  PlusIcon,
  RefreshIcon,
  SignOutIcon,
  TrashIcon,
  UploadIcon,
  WarningCircleIcon,
} from './Icons';

interface ZohoStatus {
  connected: boolean;
  senderEmail: string | null;
  accountId: string | null;
  updatedAt: string | null;
  smtpConfigured?: boolean;
}

interface CampaignSummary {
  id: string;
  name: string;
  project: string;
  position: string;
  status: string;
  total_recipients: number;
  sent_count: number;
  failed_count: number;
  ambiguous_count: number;
  pending_count: number;
  approved_at: string | null;
  created_at: string;
}

interface RecipientRecord {
  id: string;
  employee_id: string;
  name: string;
  email: string;
  pdf_filename: string;
  status: string;
  zoho_message_id: string | null;
  error_reason: string | null;
  attempt_count: number;
  updated_at: string;
}

interface CampaignDetail {
  campaign: CampaignSummary & {
    project_subtitle: string;
    duration: string;
    dates: string;
    mode_hours: string;
    reporting_to: string;
  };
  recipients: RecipientRecord[];
  logs: Array<{ id: number; action: string; actor: string; details_json: string; created_at: string }>;
  isProcessing: boolean;
}

interface PreviewData {
  recipient: { id: string; employeeId: string; name: string; email: string; pdfFilename: string };
  subject: string;
  html: string;
}

const STATUS_LABELS: Record<string, string> = {
  VALIDATED: 'Validated',
  APPROVED: 'Approved',
  SENDING: 'Sending',
  COMPLETED: 'Completed',
  PAUSED_PROVIDER_LIMIT: 'Paused on provider limit',
  ACCEPTED_BY_ZOHO: 'Accepted by Zoho',
  PENDING: 'Pending',
  QUEUED: 'Queued',
  FAILED: 'Failed',
  AMBIGUOUS: 'Needs review',
};

function formatStatusLabel(status: string): string {
  return STATUS_LABELS[status] || status;
}

function statusBadgeClass(status: string): string {
  if (status === 'COMPLETED' || status === 'ACCEPTED_BY_ZOHO') return 'badge badge-ok';
  if (status === 'FAILED' || status === 'PAUSED_PROVIDER_LIMIT') return 'badge badge-err';
  if (status === 'AMBIGUOUS') return 'badge badge-warn';
  return 'badge badge-info';
}

export function App() {
  const [token, setToken] = useState<string | null>(() => getAuthToken());
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [zoho, setZoho] = useState<ZohoStatus | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [dashboardLoading, setDashboardLoading] = useState<boolean>(() => Boolean(getAuthToken()));
  const [activeTab, setActiveTab] = useState<'campaigns' | 'create' | 'approvals'>('campaigns');
  const [approvalTargetTab, setApprovalTargetTab] = useState<'permissions' | 'approvals'>('permissions');
  const [reviewerName, setReviewerName] = useState('HR Admin');
  const [approvalUrl, setApprovalUrl] = useState<string | null>(null);
  const [approvalLoading, setApprovalLoading] = useState(false);
  const [approvalError, setApprovalError] = useState('');
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'recipients' | 'audit'>('recipients');
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [previewData, setPreviewData] = useState<PreviewData | null>(null);

  // Campaign form defaults
  const [name, setName] = useState('VoiceOps AI Weekly Offer Batch');
  const [project, setProject] = useState('VoiceOps AI');
  const [projectSubtitle, setProjectSubtitle] = useState(
    'VoiceOps AI – Cloud, Full-Stack Engineering & Generative AI'
  );
  const [position, setPosition] = useState('AI Software Engineering Intern');
  const [duration, setDuration] = useState('8 Weeks / 40 Working Days');
  const [dates, setDates] = useState('15 December 2026 – 15 February 2027');
  const [modeHours, setModeHours] = useState('On-site • 10:00 AM – 4:00 PM');
  const [reportingTo, setReportingTo] = useState('Suresh, Technical Lead / Co-Founder');
  const [logoUrl, setLogoUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | null>(null);
  const [bannerDragActive, setBannerDragActive] = useState(false);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const [spreadsheetFile, setSpreadsheetFile] = useState<File | null>(null);

  const [busy, setBusy] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('zoho') === 'connected') {
      return { type: 'ok', text: 'Zoho Mail India account connected.' };
    }
    return null;
  });
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [validationWarnings, setValidationWarnings] = useState<string[]>([]);

  const handleApiError = useCallback((err: unknown, fallbackMessage?: string) => {
    const typed = err as Error & { status?: number };
    if (typed.status === 401) {
      setAuthToken(null);
      setToken(null);
      return;
    }
    setBannerMsg({ type: 'err', text: typed.message || fallbackMessage || 'Request failed.' });
  }, []);

  const refreshDashboard = useCallback(async () => {
    try {
      const [zohoRes, cmpRes] = await Promise.all([
        apiFetch<ZohoStatus>('/zoho/status'),
        apiFetch<{ campaigns: CampaignSummary[] }>('/campaigns'),
      ]);
      setZoho(zohoRes);
      setCampaigns(cmpRes.campaigns);
    } catch (err) {
      if ((err as Error & { status?: number }).status === 401) {
        setAuthToken(null);
        setToken(null);
      }
    }
  }, []);

  const refreshCampaignDetail = useCallback(
    async (id: string) => {
      try {
        const res = await apiFetch<CampaignDetail>(`/campaigns/${id}`);
        setDetail(res);
      } catch (err) {
        handleApiError(err);
      }
    },
    [handleApiError]
  );

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    async function init() {
      try {
        const [zohoRes, cmpRes] = await Promise.all([
          apiFetch<ZohoStatus>('/zoho/status'),
          apiFetch<{ campaigns: CampaignSummary[] }>('/campaigns'),
        ]);
        if (cancelled) return;
        setZoho(zohoRes);
        setCampaigns(cmpRes.campaigns);
      } catch (err) {
        if (cancelled) return;
        if ((err as Error & { status?: number }).status === 401) {
          setAuthToken(null);
          setToken(null);
        }
      } finally {
        if (!cancelled) {
          setDashboardLoading(false);
        }
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (!selectedCampaignId || !token) return;
    let cancelled = false;

    async function fetchDetail() {
      try {
        const res = await apiFetch<CampaignDetail>(`/campaigns/${selectedCampaignId}`);
        if (!cancelled) {
          setDetail(res);
        }
      } catch (err) {
        if (!cancelled) {
          handleApiError(err);
        }
      }
    }

    void fetchDetail();
    const interval = setInterval(() => {
      void fetchDetail();
      void refreshDashboard();
    }, 4000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [selectedCampaignId, token, handleApiError, refreshDashboard]);

  // Drive serverless step dispatch when campaign status is SENDING
  useEffect(() => {
    if (!selectedCampaignId || !token || detail?.campaign.status !== 'SENDING') return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const runStep = async () => {
      if (cancelled) return;
      try {
        const res = await apiFetch<{ status: string; processed: boolean; remaining: number }>(
          `/campaigns/${selectedCampaignId}/send-next`,
          { method: 'POST' }
        );
        if (cancelled) return;
        await Promise.all([refreshCampaignDetail(selectedCampaignId), refreshDashboard()]);
        if (!cancelled && res.status === 'SENDING') {
          timer = setTimeout(() => {
            void runStep();
          }, 5000);
        }
      } catch (err) {
        if (!cancelled) {
          handleApiError(err);
        }
      }
    };

    void runStep();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    detail?.campaign.status,
    selectedCampaignId,
    token,
    handleApiError,
    refreshCampaignDetail,
    refreshDashboard,
  ]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setLoggingIn(true);
    try {
      const res = await apiFetch<{ token: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setAuthToken(res.token);
      setDashboardLoading(true);
      setToken(res.token);
      setPassword('');
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleConnectZoho() {
    setBannerMsg(null);
    try {
      const res = await apiFetch<{ authUrl: string }>('/zoho/connect');
      window.location.href = res.authUrl;
    } catch (err) {
      handleApiError(err);
    }
  }

  async function loadApprovalSession(targetTab: 'permissions' | 'approvals', openInNewTab = false) {
    setApprovalError('');
    if (!openInNewTab) {
      setApprovalUrl(null);
    }
    setApprovalLoading(true);
    try {
      const res = await apiFetch<{ launchUrl: string }>('/approvals/ticket', {
        method: 'POST',
        body: JSON.stringify({
          reviewer_name: reviewerName.trim() || 'HR Admin',
          target_tab: targetTab,
          embed: !openInNewTab,
        }),
      });
      if (openInNewTab) {
        window.open(res.launchUrl, '_blank', 'noopener,noreferrer');
      } else {
        setApprovalUrl(res.launchUrl);
      }
    } catch (err) {
      const typed = err as Error & { status?: number };
      if (typed.status === 401) {
        setAuthToken(null);
        setToken(null);
        return;
      }
      setApprovalError(typed.message || 'Could not load approver session.');
    } finally {
      setApprovalLoading(false);
    }
  }

  function handleBannerFileSelect(file: File | null) {
    if (!file) {
      setBannerFile(null);
      setBannerPreviewUrl(null);
      return;
    }
    if (!/\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
      setBannerMsg({
        type: 'err',
        text: 'Upload failed. Banner image must be a .png, .jpg, .jpeg, .webp, or .gif file.',
      });
      return;
    }
    setBannerFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      setBannerPreviewUrl(typeof reader.result === 'string' ? reader.result : null);
    };
    reader.readAsDataURL(file);
  }

  async function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    setValidationErrors([]);
    setValidationWarnings([]);
    setBannerMsg(null);

    if (!spreadsheetFile) {
      setBannerMsg({
        type: 'err',
        text: 'Select the spreadsheet containing Employee_ID, Name, and Email.',
      });
      return;
    }

    if (bannerUrl.trim() && !/^https?:\/\/.+/i.test(bannerUrl.trim())) {
      setBannerMsg({ type: 'err', text: 'Banner URL must start with http:// or https://.' });
      return;
    }

    if (logoUrl.trim() && !/^https?:\/\/.+/i.test(logoUrl.trim())) {
      setBannerMsg({ type: 'err', text: 'Company logo URL must start with http:// or https://.' });
      return;
    }

    const formData = new FormData();
    formData.append('name', name);
    formData.append('project', project);
    formData.append('projectSubtitle', projectSubtitle);
    formData.append('position', position);
    formData.append('duration', duration);
    formData.append('dates', dates);
    formData.append('modeHours', modeHours);
    formData.append('reportingTo', reportingTo);
    formData.append('logoUrl', logoUrl);
    formData.append('bannerUrl', bannerUrl);
    formData.append('spreadsheet', spreadsheetFile);
    if (bannerFile) {
      formData.append('bannerImage', bannerFile);
    }

    setBusy(true);
    try {
      const res = await apiFetch<{
        campaignId: string;
        validation: { warnings: string[] };
      }>('/campaigns', {
        method: 'POST',
        body: formData,
      });
      setValidationWarnings(res.validation.warnings || []);
      setBannerMsg({
        type: 'ok',
        text: 'Personalized emails and offer letter PDFs generated. Inspect each candidate below before approving.',
      });
      await refreshDashboard();
      setBannerFile(null);
      setBannerPreviewUrl(null);
      setSpreadsheetFile(null);
      setDetail(null);
      setSelectedCampaignId(res.campaignId);
      setDetailTab('recipients');
      setPreviewData(null);
    } catch (err) {
      const typedErr = err as Error & { status?: number; validation?: { errors: string[]; warnings: string[] } };
      if (typedErr.status === 401) {
        setAuthToken(null);
        setToken(null);
        return;
      }
      setBannerMsg({ type: 'err', text: typedErr.message });
      if (typedErr.validation) {
        setValidationErrors(typedErr.validation.errors);
        setValidationWarnings(typedErr.validation.warnings);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleInspectRecipient(campaignId: string, recipientId: string) {
    try {
      const res = await apiFetch<PreviewData>(`/campaigns/${campaignId}/recipients/${recipientId}/preview`);
      setPreviewData(res);
    } catch (err) {
      handleApiError(err);
    }
  }

  async function handleApproveAndSend(campaignId: string) {
    if (!window.confirm('Confirm HR approval to send individualized offer emails via Zoho Mail now?')) {
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/campaigns/${campaignId}/approve-and-send`, { method: 'POST' });
      setBannerMsg({ type: 'ok', text: 'Campaign approved. Sequential Zoho sending started at one email every 5 seconds.' });
      await refreshCampaignDetail(campaignId);
      await refreshDashboard();
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleRetryFailed(campaignId: string) {
    setBusy(true);
    try {
      const res = await apiFetch<{ requeuedCount: number }>(`/campaigns/${campaignId}/retry-failed`, {
        method: 'POST',
      });
      setBannerMsg({ type: 'ok', text: `Queued ${res.requeuedCount} failed recipient(s) for sending.` });
      await refreshCampaignDetail(campaignId);
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleReconcile(campaignId: string, recipientId: string, resolution: 'ACCEPTED_BY_ZOHO' | 'FAILED') {
    try {
      await apiFetch(`/campaigns/${campaignId}/recipients/${recipientId}/reconcile`, {
        method: 'POST',
        body: JSON.stringify({ resolution }),
      });
      await refreshCampaignDetail(campaignId);
    } catch (err) {
      handleApiError(err);
    }
  }

  async function handleDeleteCampaign(campaignId: string, campaignName: string) {
    if (!window.confirm(`Delete campaign batch "${campaignName}" and all generated offer letters?`)) {
      return;
    }
    setBusy(true);
    setBannerMsg(null);
    try {
      await apiFetch(`/campaigns/${campaignId}`, { method: 'DELETE' });
      setBannerMsg({ type: 'ok', text: `Deleted campaign "${campaignName}".` });
      if (selectedCampaignId === campaignId) {
        setSelectedCampaignId(null);
        setDetail(null);
        setPreviewData(null);
      }
      await refreshDashboard();
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveRecipient(campaignId: string, recipient: RecipientRecord) {
    if (!window.confirm(`Remove ${recipient.name} (${recipient.email}) from this batch?`)) {
      return;
    }
    setBusy(true);
    setBannerMsg(null);
    try {
      await apiFetch(`/campaigns/${campaignId}/recipients/${recipient.id}`, { method: 'DELETE' });
      setBannerMsg({ type: 'ok', text: `Removed ${recipient.name} from the batch.` });
      if (previewData?.recipient.id === recipient.id) {
        setPreviewData(null);
      }
      await refreshCampaignDetail(campaignId);
      await refreshDashboard();
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleResendRecipient(campaignId: string, recipient: RecipientRecord) {
    const needsExtraConfirm = recipient.status === 'ACCEPTED_BY_ZOHO' || recipient.status === 'AMBIGUOUS';
    const prompt = needsExtraConfirm
      ? `${recipient.name} already has status ${formatStatusLabel(recipient.status)}. Resend the offer email to ${recipient.email}?`
      : `Resend the offer email to ${recipient.name} (${recipient.email})?`;
    if (!window.confirm(prompt)) {
      return;
    }
    setBusy(true);
    setBannerMsg(null);
    try {
      await apiFetch(`/campaigns/${campaignId}/recipients/${recipient.id}/resend`, { method: 'POST' });
      setBannerMsg({ type: 'ok', text: `Offer email sent to ${recipient.email}.` });
      await refreshCampaignDetail(campaignId);
      await refreshDashboard();
    } catch (err) {
      handleApiError(err);
      await refreshCampaignDetail(campaignId);
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <>
        <a className="skip-link" href="#main-content">
          Skip to main content
        </a>
        <main id="main-content" className="login-page">
          <section className="login-card" aria-labelledby="login-heading">
            <div className="login-brand">
              <img
                src={`${API_BASE}/assets/logo.png`}
                alt="Synergy Cloud AI Solutions company logo"
                className="brand-logo-lg"
              />
              <div>
                <div className="login-eyebrow caption-3">Synergy Cloud AI Solutions</div>
                <h1 id="login-heading" className="heading-5">
                  HR Offer Portal
                </h1>
              </div>
            </div>
            <p className="login-subtitle body-6">
              Sign in as HR administrator to prepare, review, and dispatch offer campaigns.
            </p>

            {authError && (
              <div className="alert alert-err" role="alert">
                <WarningCircleIcon size={16} />
                <div className="alert-body">{authError}</div>
              </div>
            )}

            <form onSubmit={handleLogin}>
              <div className="field">
                <label htmlFor="hr-admin-password">HR administrator password</label>
                <div className="password-wrap">
                  <input
                    id="hr-admin-password"
                    className="input"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter administrator password"
                    autoComplete="current-password"
                    required
                    disabled={loggingIn}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={loggingIn}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeSlashIcon size={16} /> : <EyeIcon size={16} />}
                    <span>{showPassword ? 'Hide' : 'Show'}</span>
                  </button>
                </div>
              </div>
              <div className="form-actions">
                <button
                  type="submit"
                  className="btn btn-primary btn-md btn-full"
                  disabled={loggingIn || !password}
                >
                  {loggingIn ? 'Signing in...' : 'Sign in to dashboard'}
                </button>
              </div>
            </form>
          </section>
          <footer className="app-footer caption-5">
            <span>Synergy Cloud AI Solutions Private Limited</span>
            <span>Internal HR administration portal</span>
          </footer>
        </main>
      </>
    );
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <header className="topbar">
        <div className="topbar-brand">
          <img
            src={`${API_BASE}/assets/logo.png`}
            alt="Synergy Cloud AI Solutions company logo"
            className="brand-logo-sm"
          />
          <div>
            <h1 className="heading-6">Synergy HR Offer Letter Automation</h1>
            <div className="brand-sub caption-5">
              Zoho Mail India workspace for batch PDF generation and email dispatch
            </div>
          </div>
        </div>
        <div className="topbar-actions">
          {dashboardLoading && !zoho ? (
            <span className="skeleton skeleton-pill" aria-label="Loading Zoho connection status" />
          ) : zoho?.connected ? (
            <>
              <span className="badge badge-ok">
                <CheckCircleIcon size={14} />
                <span>Zoho connected: {zoho.senderEmail}</span>
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleConnectZoho}>
                <RefreshIcon size={14} />
                <span>Switch Zoho account</span>
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-warning" onClick={handleConnectZoho}>
              Connect Zoho Mail
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              void apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
              setAuthToken(null);
              setToken(null);
              setDashboardLoading(false);
              setZoho(null);
              setCampaigns([]);
              setSelectedCampaignId(null);
              setDetail(null);
              setPreviewData(null);
              setApprovalUrl(null);
              setApprovalError('');
            }}
          >
            <SignOutIcon size={16} />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <main id="main-content">
        {zoho?.connected && zoho.smtpConfigured === false && (
          <div className="alert alert-warn" role="status">
            <WarningCircleIcon size={16} />
            <div className="alert-body">
              <strong>Inline email images:</strong> Configure <code>ZOHO_SMTP_PASSWORD</code> in server
              environment variables so company logos and banner images render inside Gmail and Outlook.
            </div>
          </div>
        )}

        {bannerMsg && (
          <div
            className={`alert ${
              bannerMsg.type === 'ok' ? 'alert-ok' : bannerMsg.type === 'warn' ? 'alert-warn' : 'alert-err'
            }`}
            role={bannerMsg.type === 'err' ? 'alert' : 'status'}
          >
            {bannerMsg.type === 'ok' ? <CheckCircleIcon size={16} /> : <WarningCircleIcon size={16} />}
            <div className="alert-body">{bannerMsg.text}</div>
          </div>
        )}

        {validationErrors.length > 0 && (
          <div className="alert alert-err" role="alert">
            <WarningCircleIcon size={16} />
            <div className="alert-body">
              <strong>Validation errors found in uploaded spreadsheet</strong>
              <ul>
                {validationErrors.map((errText, idx) => (
                  <li key={idx}>{errText}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {validationWarnings.length > 0 && (
          <div className="alert alert-warn" role="status">
            <WarningCircleIcon size={16} />
            <div className="alert-body">
              <strong>Validation warnings</strong>
              <ul>
                {validationWarnings.map((warnText, idx) => (
                  <li key={idx}>{warnText}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {!selectedCampaignId ? (
          <>
            <nav className="nav-bar" aria-label="Campaign workspace">
              <div className="tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'campaigns'}
                  className={`tab-btn ${activeTab === 'campaigns' ? 'active' : ''}`}
                  onClick={() => setActiveTab('campaigns')}
                >
                  Campaigns ({campaigns.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'create'}
                  className={`tab-btn ${activeTab === 'create' ? 'active' : ''}`}
                  onClick={() => setActiveTab('create')}
                >
                  <PlusIcon size={14} />
                  <span>New campaign</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'approvals'}
                  className={`tab-btn ${activeTab === 'approvals' ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTab('approvals');
                    void loadApprovalSession(approvalTargetTab);
                  }}
                >
                  Permissions &amp; approvals
                </button>
              </div>
            </nav>

            {activeTab === 'campaigns' ? (
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="heading-6">Campaign batches</h2>
                    <p className="card-desc body-6">
                      Inspect generated batches, preview candidate emails and PDFs, and track delivery status.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-md"
                    onClick={() => setActiveTab('create')}
                  >
                    <PlusIcon size={16} />
                    <span>New campaign</span>
                  </button>
                </div>

                {dashboardLoading ? (
                  <div className="table-wrap" aria-busy="true" aria-label="Loading dashboard campaigns">
                    <table>
                      <thead>
                        <tr>
                          <th>Batch name</th>
                          <th>Project</th>
                          <th>Status</th>
                          <th>Progress</th>
                          <th>Created</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[0, 1, 2, 3].map((row) => (
                          <tr key={row}>
                            <td>
                              <span className="skeleton skeleton-cell" style={{ width: '80%' }} />
                            </td>
                            <td>
                              <span className="skeleton skeleton-cell" style={{ width: '64%' }} />
                            </td>
                            <td>
                              <span className="skeleton skeleton-badge" />
                            </td>
                            <td>
                              <span className="skeleton skeleton-cell" style={{ width: '60%' }} />
                            </td>
                            <td>
                              <span className="skeleton skeleton-cell" style={{ width: '72%' }} />
                            </td>
                            <td>
                              <span className="skeleton skeleton-action" />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : campaigns.length === 0 ? (
                  <div className="empty-state">
                    <h3 className="heading-6 empty-state-title">No campaigns created yet</h3>
                    <p className="body-6 empty-state-desc">
                      Upload a candidate spreadsheet to generate individualized offer PDFs and email previews.
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary btn-md"
                      onClick={() => setActiveTab('create')}
                    >
                      <PlusIcon size={16} />
                      <span>Create your first campaign</span>
                    </button>
                  </div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Batch name</th>
                          <th>Project</th>
                          <th>Status</th>
                          <th>Progress</th>
                          <th>Created</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {campaigns.map((c) => (
                          <tr key={c.id}>
                            <td className="body-4">{c.name}</td>
                            <td className="body-6">{c.project}</td>
                            <td>
                              <span className={statusBadgeClass(c.status)}>{formatStatusLabel(c.status)}</span>
                            </td>
                            <td className="body-6">
                              {c.sent_count}/{c.total_recipients} sent
                              {c.failed_count > 0 ? `, ${c.failed_count} failed` : ''}
                              {c.ambiguous_count > 0 ? `, ${c.ambiguous_count} needs review` : ''}
                            </td>
                            <td className="caption-5 cell-muted">
                              {new Date(c.created_at).toLocaleString()}
                            </td>
                            <td>
                              <div className="action-group">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => {
                                    setDetail(null);
                                    setPreviewData(null);
                                    setDetailTab('recipients');
                                    setSelectedCampaignId(c.id);
                                  }}
                                >
                                  Open batch
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm"
                                  disabled={busy || c.status === 'SENDING'}
                                  onClick={() => handleDeleteCampaign(c.id, c.name)}
                                >
                                  <TrashIcon size={14} />
                                  <span>Delete</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ) : activeTab === 'create' ? (
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="heading-6">Create offer campaign</h2>
                    <p className="card-desc body-6">
                      Upload your candidate spreadsheet with columns <code>Employee_ID</code>,{' '}
                      <code>Name</code>, and <code>Email</code> to generate personalized emails and offer PDFs.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleCreateCampaign}>
                  <div className="section-heading">1. Offer campaign details</div>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="cmp-name">Campaign batch name</label>
                      <input
                        id="cmp-name"
                        className="input"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="cmp-project">Project name</label>
                      <input
                        id="cmp-project"
                        className="input"
                        type="text"
                        value={project}
                        onChange={(e) => setProject(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="cmp-subtitle">Project snapshot subtitle</label>
                      <input
                        id="cmp-subtitle"
                        className="input"
                        type="text"
                        value={projectSubtitle}
                        onChange={(e) => setProjectSubtitle(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="cmp-position">Internship or job position</label>
                      <input
                        id="cmp-position"
                        className="input"
                        type="text"
                        value={position}
                        onChange={(e) => setPosition(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="cmp-duration">Duration</label>
                      <input
                        id="cmp-duration"
                        className="input"
                        type="text"
                        value={duration}
                        onChange={(e) => setDuration(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="cmp-dates">Start and end dates</label>
                      <input
                        id="cmp-dates"
                        className="input"
                        type="text"
                        value={dates}
                        onChange={(e) => setDates(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="cmp-mode">Mode and working hours</label>
                      <input
                        id="cmp-mode"
                        className="input"
                        type="text"
                        value={modeHours}
                        onChange={(e) => setModeHours(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="cmp-reporting">Reporting to</label>
                      <input
                        id="cmp-reporting"
                        className="input"
                        type="text"
                        value={reportingTo}
                        onChange={(e) => setReportingTo(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="section-heading">2. Branding assets (optional)</div>
                  <div className="form-grid">
                    <div
                      className={`file-drop ${bannerDragActive ? 'file-drop-active' : ''}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setBannerDragActive(true);
                      }}
                      onDragLeave={() => setBannerDragActive(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setBannerDragActive(false);
                        const dropped = e.dataTransfer.files?.[0] || null;
                        handleBannerFileSelect(dropped);
                      }}
                    >
                      <div className="field">
                        <label htmlFor="cmp-banner-file">Banner image (drag and drop or choose file)</label>
                        <input
                          ref={bannerInputRef}
                          id="cmp-banner-file"
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          style={{ display: 'none' }}
                          onChange={(e) => handleBannerFileSelect(e.target.files?.[0] || null)}
                        />
                        <div className="drop-button-row">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => bannerInputRef.current?.click()}
                          >
                            <UploadIcon size={16} />
                            <span>Drop or choose banner image</span>
                          </button>
                          {bannerFile && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                handleBannerFileSelect(null);
                                if (bannerInputRef.current) bannerInputRef.current.value = '';
                              }}
                            >
                              <CloseIcon size={14} />
                              <span>Remove banner</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="file-meta caption-5">
                        {bannerFile
                          ? `Selected: ${bannerFile.name} (${Math.round(bannerFile.size / 1024)} KB), embedded inline on send.`
                          : 'Optional: drop a .png or .jpg banner image (recommended width: 660px).'}
                      </div>
                      {bannerPreviewUrl && (
                        <div className="banner-preview-box">
                          <img src={bannerPreviewUrl} alt="Campaign email banner preview" className="banner-preview-img" />
                        </div>
                      )}
                    </div>

                    <div className="field-stack">
                      <div className="field">
                        <label htmlFor="cmp-banner">Banner image direct URL (optional)</label>
                        <input
                          id="cmp-banner"
                          className="input"
                          type="url"
                          value={bannerUrl}
                          onChange={(e) => setBannerUrl(e.target.value)}
                          placeholder={
                            bannerFile
                              ? 'Using uploaded banner file'
                              : 'https://.../banner.jpg'
                          }
                          disabled={Boolean(bannerFile)}
                        />
                      </div>
                      <div className="field field-spaced">
                        <label htmlFor="cmp-logo">Company logo URL (optional, defaults to Synergy Cloud logo)</label>
                        <input
                          id="cmp-logo"
                          className="input"
                          type="url"
                          value={logoUrl}
                          onChange={(e) => setLogoUrl(e.target.value)}
                          placeholder="Leave blank to use built in Synergy Cloud logo"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="section-heading">3. Candidate spreadsheet</div>
                  <div className="file-drop">
                    <div className="field">
                      <label htmlFor="cmp-sheet">Candidate spreadsheet (.xlsx, .xls, .csv, required)</label>
                      <input
                        id="cmp-sheet"
                        className="input"
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        onChange={(e) => setSpreadsheetFile(e.target.files?.[0] || null)}
                        required
                      />
                    </div>
                    <div className="file-meta caption-5">
                      {spreadsheetFile
                        ? `Selected: ${spreadsheetFile.name}`
                        : 'Required columns: Employee_ID, Name, Email. Generates each email and two page offer PDF.'}
                    </div>
                  </div>

                  <div className="form-actions">
                    <button type="button" className="btn btn-secondary" onClick={() => setActiveTab('campaigns')}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary btn-md" disabled={busy}>
                      {busy ? 'Generating PDFs and validating...' : 'Generate offer letters and preview'}
                    </button>
                  </div>
                </form>
              </section>
            ) : (
              <section className="card">
                <div className="card-header">
                  <div>
                    <h2 className="heading-6">Permission manager and approvals</h2>
                    <p className="card-desc body-6">
                      Launches an authenticated Synergy Learn reviewer session using a single use ticket issued by your HR backend.
                    </p>
                  </div>
                  <div className="approvals-controls">
                    <div className="field">
                      <label htmlFor="approvals-reviewer">Reviewer name</label>
                      <input
                        id="approvals-reviewer"
                        className="input"
                        type="text"
                        value={reviewerName}
                        onChange={(e) => setReviewerName(e.target.value)}
                        placeholder="HR Admin"
                      />
                    </div>
                    <div className="tabs" role="group" aria-label="Target console view">
                      <button
                        type="button"
                        className={`tab-btn ${approvalTargetTab === 'permissions' ? 'active' : ''}`}
                        onClick={() => {
                          setApprovalTargetTab('permissions');
                          void loadApprovalSession('permissions');
                        }}
                      >
                        Permissions
                      </button>
                      <button
                        type="button"
                        className={`tab-btn ${approvalTargetTab === 'approvals' ? 'active' : ''}`}
                        onClick={() => {
                          setApprovalTargetTab('approvals');
                          void loadApprovalSession('approvals');
                        }}
                      >
                        Approvals
                      </button>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={approvalLoading}
                      onClick={() => void loadApprovalSession(approvalTargetTab)}
                    >
                      <RefreshIcon size={16} />
                      <span>{approvalLoading ? 'Connecting...' : 'Reload session'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={approvalLoading}
                      onClick={() => void loadApprovalSession(approvalTargetTab, true)}
                    >
                      <span>Open in new tab</span>
                    </button>
                  </div>
                </div>

                {approvalError && (
                  <div className="alert alert-err" role="alert">
                    <WarningCircleIcon size={16} />
                    <div className="alert-body">{approvalError}</div>
                  </div>
                )}

                {approvalLoading ? (
                  <div className="batch-loading-card" role="status" aria-live="polite">
                    <span className="spinner-lg" aria-hidden="true" />
                    <span className="body-5">Requesting approver session ticket...</span>
                  </div>
                ) : approvalUrl ? (
                  <iframe
                    key={approvalUrl}
                    src={approvalUrl}
                    title="Synergy Learn Permission Manager and Approvals"
                    className="approvals-frame"
                  />
                ) : (
                  <div className="empty-state">
                    <h3 className="heading-6 empty-state-title">Approver session not loaded</h3>
                    <p className="body-6 empty-state-desc">
                      Select Reload session to request a fresh single use launch ticket.
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary btn-md"
                      onClick={() => void loadApprovalSession(approvalTargetTab)}
                    >
                      <RefreshIcon size={16} />
                      <span>Launch permission manager</span>
                    </button>
                  </div>
                )}
              </section>
            )}
          </>
        ) : (
          <div>
            <nav className="nav-bar" aria-label="Batch navigation">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSelectedCampaignId(null);
                  setDetail(null);
                  setPreviewData(null);
                }}
              >
                <ArrowLeftIcon size={16} />
                <span>Back to campaigns</span>
              </button>

              <div className="tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'recipients'}
                  className={`tab-btn ${detailTab === 'recipients' ? 'active' : ''}`}
                  onClick={() => setDetailTab('recipients')}
                >
                  Recipients ({detail?.recipients.length ?? 0})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'audit'}
                  className={`tab-btn ${detailTab === 'audit' ? 'active' : ''}`}
                  onClick={() => setDetailTab('audit')}
                >
                  Audit trail ({detail?.logs.length ?? 0})
                </button>
              </div>
            </nav>

            {!detail ? (
              <section className="card batch-loading-card" role="status" aria-live="polite">
                <span className="spinner-lg" aria-hidden="true" />
                <span className="body-5">Loading batch details...</span>
              </section>
            ) : (
              <>
                <section className="card">
                  <div className="card-header card-header-compact">
                    <div>
                      <div className="card-title-row">
                        <h2 className="heading-6">{detail.campaign.name}</h2>
                        <span className={statusBadgeClass(detail.campaign.status)}>
                          {formatStatusLabel(detail.campaign.status)}
                        </span>
                      </div>
                      <p className="card-desc body-6">
                        {detail.campaign.project_subtitle} ({detail.campaign.dates})
                      </p>
                    </div>

                    <div className="action-group">
                      {(detail.campaign.status === 'VALIDATED' ||
                        detail.campaign.status === 'PAUSED_PROVIDER_LIMIT') && (
                        <button
                          type="button"
                          className="btn btn-success btn-md"
                          disabled={busy || !zoho?.connected}
                          onClick={() => handleApproveAndSend(detail.campaign.id)}
                        >
                          <PaperPlaneIcon size={16} />
                          <span>Approve and send via Zoho Mail</span>
                        </button>
                      )}
                      {detail.recipients.some((r) => r.status === 'FAILED') && !detail.isProcessing && (
                        <button
                          type="button"
                          className="btn btn-warning"
                          disabled={busy}
                          onClick={() => handleRetryFailed(detail.campaign.id)}
                        >
                          <RefreshIcon size={16} />
                          <span>Retry failed only</span>
                        </button>
                      )}
                      {!detail.isProcessing && (
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={busy}
                          onClick={() => handleDeleteCampaign(detail.campaign.id, detail.campaign.name)}
                        >
                          <TrashIcon size={16} />
                          <span>Delete batch</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="stats-row">
                    <div className="stat-box">
                      <div className="stat-label caption-4">Total recipients</div>
                      <div className="heading-5">{detail.recipients.length}</div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label caption-4">Accepted by Zoho</div>
                      <div className="heading-5 stat-value-ok">
                        {detail.recipients.filter((r) => r.status === 'ACCEPTED_BY_ZOHO').length}
                      </div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label caption-4">Pending or queued</div>
                      <div className="heading-5 stat-value-info">
                        {
                          detail.recipients.filter(
                            (r) => r.status === 'PENDING' || r.status === 'QUEUED'
                          ).length
                        }
                      </div>
                    </div>
                    <div className="stat-box">
                      <div className="stat-label caption-4">Failed or needs review</div>
                      <div className="heading-5 stat-value-err">
                        {
                          detail.recipients.filter(
                            (r) => r.status === 'FAILED' || r.status === 'AMBIGUOUS'
                          ).length
                        }
                      </div>
                    </div>
                  </div>
                </section>

                {detailTab === 'recipients' ? (
                  <>
                    <section className="card">
                      <div className="card-header">
                        <div>
                          <h3 className="heading-6">Generated emails and offer letter PDFs</h3>
                          <p className="card-desc body-6">
                            Select Preview on any candidate to verify their HTML email and personalized PDF before sending.
                          </p>
                        </div>
                      </div>

                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Employee ID</th>
                              <th>Candidate</th>
                              <th>Email</th>
                              <th>Generated PDF</th>
                              <th>Status</th>
                              <th>Zoho ID or note</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detail.recipients.map((r) => (
                              <tr
                                key={r.id}
                                className={previewData?.recipient.id === r.id ? 'row-selected' : undefined}
                              >
                                <td>
                                  <code>{r.employee_id}</code>
                                </td>
                                <td className="body-4">{r.name}</td>
                                <td className="body-6">{r.email}</td>
                                <td>
                                  <code>{r.pdf_filename}</code>
                                </td>
                                <td>
                                  <span className={statusBadgeClass(r.status)}>
                                    {formatStatusLabel(r.status)}
                                  </span>
                                </td>
                                <td className="caption-5 cell-muted">
                                  {r.zoho_message_id || r.error_reason || 'Pending'}
                                </td>
                                <td>
                                  <div className="action-group">
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() => handleInspectRecipient(detail.campaign.id, r.id)}
                                    >
                                      <EyeIcon size={14} />
                                      <span>Preview</span>
                                    </button>
                                    {detail.campaign.approved_at && !detail.isProcessing && (
                                      <button
                                        type="button"
                                        className={`btn btn-sm ${r.status === 'FAILED' ? 'btn-warning' : 'btn-secondary'}`}
                                        disabled={busy || !zoho?.connected}
                                        onClick={() => handleResendRecipient(detail.campaign.id, r)}
                                      >
                                        <PaperPlaneIcon size={14} />
                                        <span>Resend</span>
                                      </button>
                                    )}
                                    {!detail.isProcessing && (
                                      <button
                                        type="button"
                                        className="btn btn-danger btn-sm"
                                        disabled={busy}
                                        onClick={() => handleRemoveRecipient(detail.campaign.id, r)}
                                      >
                                        <TrashIcon size={14} />
                                        <span>Remove</span>
                                      </button>
                                    )}
                                    {r.status === 'AMBIGUOUS' && (
                                      <>
                                        <button
                                          type="button"
                                          className="btn btn-success btn-sm"
                                          onClick={() =>
                                            handleReconcile(detail.campaign.id, r.id, 'ACCEPTED_BY_ZOHO')
                                          }
                                        >
                                          Mark sent
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-warning btn-sm"
                                          onClick={() =>
                                            handleReconcile(detail.campaign.id, r.id, 'FAILED')
                                          }
                                        >
                                          Mark failed
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>

                    {previewData && (
                      <section className="card">
                        <div className="card-header">
                          <div>
                            <h3 className="heading-6">
                              Side by side inspection: {previewData.recipient.name} (
                              {previewData.recipient.employeeId})
                            </h3>
                            <p className="card-desc body-6">
                              <strong>To:</strong> {previewData.recipient.email} |{' '}
                              <strong>Subject:</strong> {previewData.subject} |{' '}
                              <strong>PDF:</strong> <code>{previewData.recipient.pdfFilename}</code>
                            </p>
                          </div>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setPreviewData(null)}
                          >
                            <CloseIcon size={14} />
                            <span>Close preview</span>
                          </button>
                        </div>

                        <div className="preview-split">
                          <div>
                            <span className="preview-pane-label caption-3">Generated HTML email</span>
                            <iframe
                              title="Email HTML Preview"
                              className="preview-frame"
                              srcDoc={previewData.html}
                            />
                          </div>
                          <div>
                            <span className="preview-pane-label caption-3">
                              Generated offer letter PDF ({previewData.recipient.pdfFilename})
                            </span>
                            <iframe
                              title="Offer Letter PDF Preview"
                              className="preview-frame"
                              src={getPrivatePdfUrl(detail.campaign.id, previewData.recipient.id)}
                            />
                          </div>
                        </div>
                      </section>
                    )}
                  </>
                ) : (
                  <section className="card">
                    <div className="card-header">
                      <div>
                        <h3 className="heading-6">Audit trail</h3>
                        <p className="card-desc body-6">
                          Chronological record of generation, HR approval, email delivery, and reconciliation events.
                        </p>
                      </div>
                    </div>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Time</th>
                            <th>Action</th>
                            <th>Actor</th>
                            <th>Details</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.logs.map((log) => (
                            <tr key={log.id}>
                              <td className="caption-5 cell-nowrap">
                                {new Date(log.created_at).toLocaleString()}
                              </td>
                              <td>
                                <code>{log.action}</code>
                              </td>
                              <td className="body-6">{log.actor}</td>
                              <td className="caption-5 cell-muted">{log.details_json}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        )}
      </main>

      <footer className="app-footer caption-5">
        <span>Synergy Cloud AI Solutions Private Limited</span>
        <span>Internal HR offer dispatch workspace</span>
      </footer>
    </div>
  );
}

export default App;
