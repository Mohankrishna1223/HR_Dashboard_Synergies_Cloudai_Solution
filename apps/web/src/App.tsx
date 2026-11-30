import React, { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import { API_BASE, apiFetch, getAuthToken, getPrivatePdfUrl, setAuthToken } from './api';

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
  const [activeTab, setActiveTab] = useState<'campaigns' | 'create'>('campaigns');
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'recipients' | 'audit'>('recipients');
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [previewData, setPreviewData] = useState<PreviewData | null>(null);

  // Campaign form defaults
  const [name, setName] = useState('VoiceOps AI Weekly Offer Batch');
  const [project, setProject] = useState('VoiceOps AI');
  const [projectSubtitle, setProjectSubtitle] = useState('VoiceOps AI – Cloud, Full-Stack Engineering & Generative AI');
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
      return { type: 'ok', text: 'Zoho Mail India account connected successfully.' };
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

  // Drive serverless step-by-step dispatch when campaign status is SENDING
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

  function handleBannerFileSelect(file: File | null) {
    if (!file) {
      setBannerFile(null);
      setBannerPreviewUrl(null);
      return;
    }
    if (!/\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
      setBannerMsg({ type: 'err', text: 'Banner image must be a .png, .jpg, .jpeg, .webp, or .gif file.' });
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
      setBannerMsg({ type: 'err', text: 'Select the Excel/CSV spreadsheet containing Employee_ID, Name, and Email.' });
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
        text: 'Personalized emails & offer-letter PDFs generated! Inspect each candidate below before approving.',
      });
      await refreshDashboard();
      setBannerFile(null);
      setBannerPreviewUrl(null);
      setSpreadsheetFile(null);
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
    if (!window.confirm('Confirm HR Approval: Send individualized offer emails via Zoho Mail now?')) {
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/campaigns/${campaignId}/approve-and-send`, { method: 'POST' });
      setBannerMsg({ type: 'ok', text: 'Campaign approved. Sequential Zoho sending started (1 email every 5s).' });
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
      setBannerMsg({ type: 'ok', text: `Re-queued ${res.requeuedCount} failed recipient(s) for sending.` });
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
    if (!window.confirm(`Delete campaign batch "${campaignName}" and all its generated offer letters?`)) {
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
      ? `${recipient.name} already has status ${recipient.status}. Resend the offer email to ${recipient.email}?`
      : `Resend the offer email to ${recipient.name} (${recipient.email})?`;
    if (!window.confirm(prompt)) {
      return;
    }
    setBusy(true);
    setBannerMsg(null);
    try {
      await apiFetch(`/campaigns/${campaignId}/recipients/${recipient.id}/resend`, { method: 'POST' });
      setBannerMsg({ type: 'ok', text: `Offer email resent to ${recipient.email}.` });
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
      <main className="login-page">
        <section className="login-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <img
              src={`${API_BASE}/assets/logo.png`}
              alt="Synergy Cloud AI Solutions"
              style={{ width: 52, height: 52, objectFit: 'contain', borderRadius: 8, border: '1px solid var(--border)' }}
            />
            <div>
              <div className="login-eyebrow" style={{ marginBottom: 2 }}>Synergy Cloud AI Solutions</div>
              <h1 className="login-title" style={{ margin: 0 }}>HR Mail Automation</h1>
            </div>
          </div>
          <p className="login-subtitle">Sign in as HR Administrator to manage offer campaigns.</p>

          {authError && (
            <div className="alert alert-err" role="alert">
              {authError}
            </div>
          )}

          <form onSubmit={handleLogin}>
            <div className="field" style={{ marginBottom: 16 }}>
              <label htmlFor="hr-admin-password">HR Admin Password</label>
              <div className="password-wrap">
                <input
                  id="hr-admin-password"
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter HR Admin password"
                  autoComplete="current-password"
                  required
                  disabled={loggingIn}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={loggingIn}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loggingIn || !password}>
              {loggingIn ? 'Signing In...' : 'Sign In'}
            </button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img
            src={`${API_BASE}/assets/logo.png`}
            alt="Synergy Cloud AI Solutions"
            style={{ width: 44, height: 44, objectFit: 'contain', borderRadius: 8, border: '1px solid var(--border)', background: '#fff' }}
          />
          <div>
            <h1 className="brand-title">Synergy HR Offer-Letter Automation</h1>
            <div className="brand-sub">Zoho Mail India (mail.zoho.in) • Placeholder Template → Auto PDF &amp; Email</div>
          </div>
        </div>
        <div className="topbar-actions">
          {dashboardLoading && !zoho ? (
            <span className="skeleton skeleton-pill" aria-label="Loading Zoho connection status" />
          ) : zoho?.connected ? (
            <>
              <span className="badge badge-ok">Zoho Connected: {zoho.senderEmail}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleConnectZoho}>
                Switch / Reconnect Zoho
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-warning" onClick={handleConnectZoho}>
              Connect Zoho Mail (India)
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
            }}
          >
            Logout
          </button>
        </div>
      </header>

      {zoho?.connected && zoho.smtpConfigured === false && (
        <div className="alert alert-warn" role="status">
          <strong>Inline Email Images (Gmail):</strong> Add <code>ZOHO_SMTP_PASSWORD</code> (your Zoho Mail App
          Password) to <code>apps/api/.env</code> and restart <code>npm run dev:api</code> so embedded company logos
          and dropped banner images render inside Gmail/Outlook.
        </div>
      )}

      {bannerMsg && (
        <div
          className={`alert ${
            bannerMsg.type === 'ok' ? 'alert-ok' : bannerMsg.type === 'warn' ? 'alert-warn' : 'alert-err'
          }`}
          role="status"
        >
          {bannerMsg.text}
        </div>
      )}

      {validationErrors.length > 0 && (
        <div className="alert alert-err">
          <strong>Validation Errors (Upload Rejected)</strong>
          <ul>
            {validationErrors.map((errText, idx) => (
              <li key={idx}>{errText}</li>
            ))}
          </ul>
        </div>
      )}

      {validationWarnings.length > 0 && (
        <div className="alert alert-warn">
          <strong>Validation Warnings</strong>
          <ul>
            {validationWarnings.map((warnText, idx) => (
              <li key={idx}>{warnText}</li>
            ))}
          </ul>
        </div>
      )}

      {!selectedCampaignId ? (
        <>
          <div className="nav-bar">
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
                + New Campaign
              </button>
            </div>
          </div>

          {activeTab === 'campaigns' ? (
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Campaign Batches</h2>
                  <p className="card-desc">Inspect generated batches, preview emails &amp; PDFs, and track delivery.</p>
                </div>
                <button type="button" className="btn btn-primary" onClick={() => setActiveTab('create')}>
                  + New Campaign
                </button>
              </div>

              {dashboardLoading ? (
                <div className="table-wrap" aria-busy="true" aria-label="Loading dashboard campaigns">
                  <table>
                    <thead>
                      <tr>
                        <th>Batch Name</th>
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
                            <span className="skeleton skeleton-cell" style={{ width: '78%' }} />
                          </td>
                          <td>
                            <span className="skeleton skeleton-cell" style={{ width: '64%' }} />
                          </td>
                          <td>
                            <span className="skeleton skeleton-cell" style={{ width: 84, height: 22, borderRadius: 999 }} />
                          </td>
                          <td>
                            <span className="skeleton skeleton-cell" style={{ width: '58%' }} />
                          </td>
                          <td>
                            <span className="skeleton skeleton-cell" style={{ width: '72%' }} />
                          </td>
                          <td>
                            <span className="skeleton skeleton-cell" style={{ width: 120, height: 28 }} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : campaigns.length === 0 ? (
                <div className="empty-state">
                  <p style={{ margin: '0 0 12px' }}>No campaigns created yet.</p>
                  <button type="button" className="btn btn-primary" onClick={() => setActiveTab('create')}>
                    Create Your First Campaign
                  </button>
                </div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Batch Name</th>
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
                          <td>
                            <strong>{c.name}</strong>
                          </td>
                          <td>{c.project}</td>
                          <td>
                            <span className={statusBadgeClass(c.status)}>{c.status}</span>
                          </td>
                          <td>
                            {c.sent_count}/{c.total_recipients} Sent
                            {c.failed_count > 0 ? ` • ${c.failed_count} Failed` : ''}
                            {c.ambiguous_count > 0 ? ` • ${c.ambiguous_count} Ambiguous` : ''}
                          </td>
                          <td>{new Date(c.created_at).toLocaleString()}</td>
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
                                Open Batch
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                disabled={busy || c.status === 'SENDING'}
                                onClick={() => handleDeleteCampaign(c.id, c.name)}
                              >
                                Delete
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
          ) : (
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Create Offer Campaign from Templates</h2>
                  <p className="card-desc">
                    Upload your candidate spreadsheet (<code>Employee_ID</code>, <code>Name</code>, <code>Email</code>).
                    The system fills placeholders and automatically generates each candidate&apos;s personalized email and PDF offer letter.
                  </p>
                </div>
              </div>

              <form onSubmit={handleCreateCampaign}>
                <div className="section-heading">1. Offer Campaign Details</div>
                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="cmp-name">Campaign Batch Name</label>
                    <input id="cmp-name" className="input" type="text" value={name} onChange={(e) => setName(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="cmp-project">Project Name</label>
                    <input id="cmp-project" className="input" type="text" value={project} onChange={(e) => setProject(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="cmp-subtitle">Project Snapshot Subtitle</label>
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
                    <label htmlFor="cmp-position">Internship / Job Position</label>
                    <input id="cmp-position" className="input" type="text" value={position} onChange={(e) => setPosition(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="cmp-duration">Duration</label>
                    <input id="cmp-duration" className="input" type="text" value={duration} onChange={(e) => setDuration(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="cmp-dates">Start – End Dates</label>
                    <input id="cmp-dates" className="input" type="text" value={dates} onChange={(e) => setDates(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="cmp-mode">Mode &amp; Working Hours</label>
                    <input id="cmp-mode" className="input" type="text" value={modeHours} onChange={(e) => setModeHours(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="cmp-reporting">Reporting To</label>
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

                <div className="section-heading">2. Branding Assets (Optional)</div>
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
                      <label htmlFor="cmp-banner-file">Banner Image (Drag &amp; Drop or Choose File)</label>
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
                          Drop or Choose Banner Image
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
                            Remove Banner
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="file-meta">
                      {bannerFile
                        ? `Selected: ${bannerFile.name} (${Math.round(bannerFile.size / 1024)} KB) — embedded inline on send`
                        : 'Optional: drop a .png or .jpg banner here (recommended width: 660px).'}
                    </div>
                    {bannerPreviewUrl && (
                      <div className="banner-preview-box">
                        <img src={bannerPreviewUrl} alt="Banner preview" className="banner-preview-img" />
                      </div>
                    )}
                  </div>

                  <div className="field" style={{ justifyContent: 'space-between' }}>
                    <div className="field">
                      <label htmlFor="cmp-banner">Or Banner Image Direct URL (Optional)</label>
                      <input
                        id="cmp-banner"
                        className="input"
                        type="url"
                        value={bannerUrl}
                        onChange={(e) => setBannerUrl(e.target.value)}
                        placeholder={
                          bannerFile
                            ? 'Using uploaded banner file'
                            : 'https://.../banner.jpg (must be a direct image URL)'
                        }
                        disabled={Boolean(bannerFile)}
                      />
                    </div>
                    <div className="field" style={{ marginTop: 12 }}>
                      <label htmlFor="cmp-logo">Company Logo URL (Optional — defaults to built-in logo)</label>
                      <input
                        id="cmp-logo"
                        className="input"
                        type="url"
                        value={logoUrl}
                        onChange={(e) => setLogoUrl(e.target.value)}
                        placeholder="Leave blank to use built-in Synergy Cloud logo"
                      />
                    </div>
                  </div>
                </div>

                <div className="section-heading">3. Candidate Spreadsheet</div>
                <div className="file-drop">
                  <div className="field">
                    <label htmlFor="cmp-sheet">Candidate Spreadsheet (.xlsx, .xls, .csv) — Required</label>
                    <input
                      id="cmp-sheet"
                      className="input"
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={(e) => setSpreadsheetFile(e.target.files?.[0] || null)}
                      required
                    />
                  </div>
                  <div className="file-meta">
                    {spreadsheetFile
                      ? `Selected: ${spreadsheetFile.name}`
                      : 'Required columns: Employee_ID, Name, Email. Predefined codebase templates will generate every email & 2-page PDF.'}
                  </div>
                </div>

                <div className="form-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => setActiveTab('campaigns')}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={busy}>
                    {busy ? 'Generating PDFs & Validating...' : 'Generate Offer Letters & Preview Batch'}
                  </button>
                </div>
              </form>
            </section>
          )}
        </>
      ) : (
        <div>
          <div className="nav-bar">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSelectedCampaignId(null);
                setDetail(null);
                setPreviewData(null);
              }}
            >
              ← Back to Campaigns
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
                Audit Trail ({detail?.logs.length ?? 0})
              </button>
            </div>
          </div>

          {!detail ? (
            <section className="card batch-loading-card" role="status" aria-live="polite">
              <span className="spinner-lg" aria-hidden="true" />
              <span>Loading batch details...</span>
            </section>
          ) : (
            <>
              <section className="card">
                <div className="card-header" style={{ marginBottom: 16 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <h2 className="card-title">{detail.campaign.name}</h2>
                      <span className={statusBadgeClass(detail.campaign.status)}>{detail.campaign.status}</span>
                    </div>
                    <p className="card-desc">
                      {detail.campaign.project_subtitle} • {detail.campaign.dates}
                    </p>
                  </div>

                  <div className="action-group">
                    {(detail.campaign.status === 'VALIDATED' ||
                      detail.campaign.status === 'PAUSED_PROVIDER_LIMIT') && (
                      <button
                        type="button"
                        className="btn btn-success"
                        disabled={busy || !zoho?.connected}
                        onClick={() => handleApproveAndSend(detail.campaign.id)}
                      >
                        Approve &amp; Send via Zoho Mail
                      </button>
                    )}
                    {detail.recipients.some((r) => r.status === 'FAILED') && !detail.isProcessing && (
                      <button
                        type="button"
                        className="btn btn-warning"
                        disabled={busy}
                        onClick={() => handleRetryFailed(detail.campaign.id)}
                      >
                        Retry Failed Only
                      </button>
                    )}
                    {!detail.isProcessing && (
                      <button
                        type="button"
                        className="btn btn-danger"
                        disabled={busy}
                        onClick={() => handleDeleteCampaign(detail.campaign.id, detail.campaign.name)}
                      >
                        Delete Batch
                      </button>
                    )}
                  </div>
                </div>

                <div className="stats-row" style={{ marginBottom: 0 }}>
                  <div className="stat-box">
                    <div className="stat-label">Total Recipients</div>
                    <div className="stat-value">{detail.recipients.length}</div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Sent (Accepted)</div>
                    <div className="stat-value" style={{ color: 'var(--success)' }}>
                      {detail.recipients.filter((r) => r.status === 'ACCEPTED_BY_ZOHO').length}
                    </div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Pending / Queued</div>
                    <div className="stat-value" style={{ color: 'var(--info)' }}>
                      {detail.recipients.filter((r) => r.status === 'PENDING' || r.status === 'QUEUED').length}
                    </div>
                  </div>
                  <div className="stat-box">
                    <div className="stat-label">Failed / Ambiguous</div>
                    <div className="stat-value" style={{ color: 'var(--danger)' }}>
                      {detail.recipients.filter((r) => r.status === 'FAILED' || r.status === 'AMBIGUOUS').length}
                    </div>
                  </div>
                </div>
              </section>

              {detailTab === 'recipients' ? (
                <>
                  <section className="card">
                    <div className="card-header">
                      <div>
                        <h3 className="card-title">Generated Emails &amp; Offer Letter PDFs</h3>
                        <p className="card-desc">
                          Click Preview on any candidate to verify their generated HTML email and personalized PDF before sending.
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
                            <th>Zoho ID / Note</th>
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
                              <td>
                                <strong>{r.name}</strong>
                              </td>
                              <td>{r.email}</td>
                              <td>
                                <code>{r.pdf_filename}</code>
                              </td>
                              <td>
                                <span className={statusBadgeClass(r.status)}>{r.status}</span>
                              </td>
                              <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                {r.zoho_message_id || r.error_reason || '—'}
                              </td>
                              <td>
                                <div className="action-group">
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => handleInspectRecipient(detail.campaign.id, r.id)}
                                  >
                                    Preview
                                  </button>
                                  {detail.campaign.approved_at && !detail.isProcessing && (
                                    <button
                                      type="button"
                                      className={`btn btn-sm ${r.status === 'FAILED' ? 'btn-warning' : 'btn-secondary'}`}
                                      disabled={busy || !zoho?.connected}
                                      onClick={() => handleResendRecipient(detail.campaign.id, r)}
                                    >
                                      Resend
                                    </button>
                                  )}
                                  {!detail.isProcessing && (
                                    <button
                                      type="button"
                                      className="btn btn-danger btn-sm"
                                      disabled={busy}
                                      onClick={() => handleRemoveRecipient(detail.campaign.id, r)}
                                    >
                                      Remove
                                    </button>
                                  )}
                                  {r.status === 'AMBIGUOUS' && (
                                    <>
                                      <button
                                        type="button"
                                        className="btn btn-success btn-sm"
                                        onClick={() => handleReconcile(detail.campaign.id, r.id, 'ACCEPTED_BY_ZOHO')}
                                      >
                                        Mark Sent
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-warning btn-sm"
                                        onClick={() => handleReconcile(detail.campaign.id, r.id, 'FAILED')}
                                      >
                                        Mark Failed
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
                          <h3 className="card-title">
                            Side-by-Side Inspection: {previewData.recipient.name} ({previewData.recipient.employeeId})
                          </h3>
                          <p className="card-desc">
                            <strong>To:</strong> {previewData.recipient.email} • <strong>Subject:</strong>{' '}
                            {previewData.subject} • <strong>PDF:</strong> <code>{previewData.recipient.pdfFilename}</code>
                          </p>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setPreviewData(null)}
                        >
                          Close Preview
                        </button>
                      </div>

                      <div className="preview-split">
                        <div>
                          <span className="preview-pane-label">Generated HTML Email</span>
                          <iframe
                            title="Email HTML Preview"
                            className="preview-frame"
                            srcDoc={previewData.html}
                          />
                        </div>
                        <div>
                          <span className="preview-pane-label">
                            Generated Offer Letter PDF ({previewData.recipient.pdfFilename})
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
                      <h3 className="card-title">Audit Trail</h3>
                      <p className="card-desc">Immutable log of generation, approval, delivery, and reconciliation events.</p>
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
                            <td style={{ whiteSpace: 'nowrap' }}>{new Date(log.created_at).toLocaleString()}</td>
                            <td>
                              <code>{log.action}</code>
                            </td>
                            <td>{log.actor}</td>
                            <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>{log.details_json}</td>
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
    </div>
  );
}

export default App;
