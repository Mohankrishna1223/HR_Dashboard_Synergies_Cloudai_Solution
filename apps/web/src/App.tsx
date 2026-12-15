import React, { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import { apiFetch, fetchPrivatePdf, getAuthToken, getPrivatePdfUrl, setAuthToken } from './api';
import companyLogo from '../../api/assets/synergy-company-logo.png';
import stationery from './assets/stationery.webp';
import wideStationery from './assets/stationery-wide.webp';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  CloseIcon,
  DatabaseIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileIcon,
  EyeIcon,
  EyeSlashIcon,
  MoonIcon,
  PaperPlaneIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  ShieldCheckIcon,
  SignOutIcon,
  SunIcon,
  TrashIcon,
  UploadIcon,
  UsersIcon,
  WarningCircleIcon,
} from './Icons';

const APPROVER_DASHBOARD_URL = 'https://learn.synergycloudai.com/approvals';
type LetterType = 'offer_letter' | 'appointment_letter';
type ThemeMode = 'light' | 'dark';

interface IssuedLetter {
  recipientId: string;
  campaignId: string;
  batchName: string;
  letterType: LetterType;
}

interface EmployeeRecord {
  employee_id: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  employment_type: 'Full-Time' | 'Probation' | 'Contract' | 'Internship';
  letter_type: 'offer_letter' | 'appointment_letter' | 'none';
  joining_date: string;
  compensation: string;
  monthly_salary?: string | null;
  issued_letters?: IssuedLetter[];
  work_location: string;
  reporting_to: string;
  status: 'ACTIVE' | 'OFFER_ISSUED' | 'APPOINTED' | 'INACTIVE';
  source_campaign_id: string | null;
  created_at: string;
  updated_at: string;
}

interface EmployeeTableStatus {
  configured: boolean;
  region: string;
  tableName: string;
  exists: boolean;
  tableStatus: string;
  itemCount: number;
  billingMode: string;
  partitionKey: string;
  gsiName: string;
}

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
  letterType?: LetterType;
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
    letterType?: LetterType;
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
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  OFFER_ISSUED: 'Offer issued',
  APPOINTED: 'Appointed',
};

function formatStatusLabel(status: string): string {
  return STATUS_LABELS[status] || status;
}

function statusBadgeClass(status: string): string {
  if (status === 'COMPLETED' || status === 'ACCEPTED_BY_ZOHO' || status === 'ACTIVE' || status === 'APPOINTED') {
    return 'badge badge-ok';
  }
  if (status === 'FAILED' || status === 'PAUSED_PROVIDER_LIMIT' || status === 'INACTIVE') {
    return 'badge badge-err';
  }
  if (status === 'AMBIGUOUS' || status === 'NOT_FOUND') {
    return 'badge badge-warn';
  }
  return 'badge badge-info';
}

function formatLetterType(letterType?: string): string {
  if (letterType === 'appointment_letter') return 'Appointment Letter';
  if (letterType === 'offer_letter') return 'Offer Letter';
  return 'Not issued';
}

function WorkspaceBrand() {
  return (
    <div className="workspace-brand">
      <span className="brand-mark" aria-hidden="true"><img src={companyLogo} alt="" /></span>
      <span><strong>Synergy Cloud</strong><small>HR workspace</small></span>
    </div>
  );
}

function RecordSkeleton({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div className="record-skeleton" role="status">
      <span className="visually-hidden">{label}</span>
      {Array.from({ length: rows }, (_, row) => (
        <div className="record-skeleton-row" key={row} aria-hidden="true">
          <span className="skeleton skeleton-avatar" />
          <span className="skeleton-stack"><span className="skeleton" /><span className="skeleton" /></span>
          <span className="skeleton skeleton-badge" />
        </div>
      ))}
    </div>
  );
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('synergy_hr_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [token, setToken] = useState<string | null>(() => getAuthToken());
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [zoho, setZoho] = useState<ZohoStatus | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [dashboardLoading, setDashboardLoading] = useState<boolean>(() => Boolean(getAuthToken()));
  const [activeService, setActiveService] = useState<'automation' | 'employees' | 'dashboard-access'>('automation');
  const [activeTab, setActiveTab] = useState<'campaigns' | 'create'>('campaigns');
  const [batchSearch, setBatchSearch] = useState('');
  const [batchStatus, setBatchStatus] = useState('');
  const [approvalsFrameKey, setApprovalsFrameKey] = useState(0);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'recipients' | 'audit'>('recipients');
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [previewData, setPreviewData] = useState<PreviewData | null>(null);

  // Offer & Appointment letter batch defaults
  const [letterType, setLetterType] = useState<LetterType>('offer_letter');
  const [name, setName] = useState('Engineering Q1 Offer Batch');
  const [project, setProject] = useState('Cloud & AI Engineering');
  const [projectSubtitle, setProjectSubtitle] = useState('INR 8,50,000 CTC per annum');
  const [position, setPosition] = useState('Software Engineer');
  const [duration, setDuration] = useState('6 Months Probation • 60 Days Notice');
  const [dates, setDates] = useState('02 January 2027');
  const [modeHours, setModeHours] = useState('Hyderabad (Hybrid) • 9:30 AM – 6:30 PM IST');
  const [reportingTo, setReportingTo] = useState('VP – Engineering');
  const [logoUrl, setLogoUrl] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | null>(null);
  const [bannerDragActive, setBannerDragActive] = useState(false);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const [spreadsheetFile, setSpreadsheetFile] = useState<File | null>(null);

  // Production DynamoDB Employee directory state
  const [employeeTable, setEmployeeTable] = useState<EmployeeTableStatus | null>(null);
  const [employees, setEmployees] = useState<EmployeeRecord[]>([]);
  const [employeesLoading, setEmployeesLoading] = useState(false);
  const employeeRequest = useRef<AbortController | null>(null);
  const [employeeBusy, setEmployeeBusy] = useState(false);
  const [downloadingLetterId, setDownloadingLetterId] = useState<string | null>(null);
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [showEmployeeForm, setShowEmployeeForm] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(false);
  const employeeFormHeading = useRef<HTMLHeadingElement>(null);
  const [syncCampaignId, setSyncCampaignId] = useState('');
  const [empId, setEmpId] = useState('');
  const [empName, setEmpName] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empDept, setEmpDept] = useState('Cloud & AI Engineering');
  const [empDesignation, setEmpDesignation] = useState('Software Engineer');
  const [empType, setEmpType] = useState<EmployeeRecord['employment_type']>('Full-Time');
  const [empLetterType, setEmpLetterType] = useState<EmployeeRecord['letter_type']>('offer_letter');
  const [empJoiningDate, setEmpJoiningDate] = useState('02 January 2027');
  const [empCompensation, setEmpCompensation] = useState('INR 8,50,000 CTC per annum');
  const [empMonthlySalary, setEmpMonthlySalary] = useState('');
  const [empLocation, setEmpLocation] = useState('Hyderabad (Hybrid)');
  const [empReportingTo, setEmpReportingTo] = useState('VP – Engineering');
  const [empStatus, setEmpStatus] = useState<EmployeeRecord['status']>('ACTIVE');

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
  const pageHeadingRef = useRef<HTMLHeadingElement>(null);
  const workspaceView = activeService === 'automation' ? selectedCampaignId || activeTab : activeService;
  const previousView = useRef(workspaceView);

  useEffect(() => {
    if (previousView.current !== workspaceView) {
      previousView.current = workspaceView;
      pageHeadingRef.current?.focus();
    }
  }, [workspaceView]);

  const handleApiError = useCallback((err: unknown, fallbackMessage?: string) => {
    const typed = err as Error & { status?: number };
    if (typed.status === 401) {
      setAuthToken(null);
      setToken(null);
      return;
    }
    setBannerMsg({ type: 'err', text: typed.message || fallbackMessage || 'Request failed.' });
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('synergy_hr_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const loadEmployees = useCallback(
    async (searchText = '') => {
      employeeRequest.current?.abort();
      const request = new AbortController();
      employeeRequest.current = request;
      setEmployeesLoading(true);
      try {
        const query = searchText.trim() ? `?search=${encodeURIComponent(searchText.trim())}` : '';
        const res = await apiFetch<{ employees: EmployeeRecord[]; table: EmployeeTableStatus }>(
          `/employees${query}`, { signal: request.signal }
        );
        if (request.signal.aborted) return;
        setEmployees(res.employees);
        setEmployeeTable(res.table);
      } catch (err) {
        if (!request.signal.aborted) handleApiError(err);
      } finally {
        if (employeeRequest.current === request) {
          employeeRequest.current = null;
          setEmployeesLoading(false);
        }
      }
    },
    [handleApiError]
  );

  useEffect(() => () => employeeRequest.current?.abort(), []);

  const refreshDashboard = useCallback(async () => {
    try {
      const [zohoRes, cmpRes, empTableRes] = await Promise.all([
        apiFetch<ZohoStatus>('/zoho/status'),
        apiFetch<{ campaigns: CampaignSummary[] }>('/campaigns'),
        apiFetch<{ table: EmployeeTableStatus }>('/employees/table-status').catch(() => null),
      ]);
      setZoho(zohoRes);
      setCampaigns(cmpRes.campaigns);
      if (empTableRes?.table) {
        setEmployeeTable(empTableRes.table);
      }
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
        const [zohoRes, cmpRes, empTableRes] = await Promise.all([
          apiFetch<ZohoStatus>('/zoho/status'),
          apiFetch<{ campaigns: CampaignSummary[] }>('/campaigns'),
          apiFetch<{ table: EmployeeTableStatus }>('/employees/table-status').catch(() => null),
        ]);
        if (cancelled) return;
        setZoho(zohoRes);
        setCampaigns(cmpRes.campaigns);
        if (empTableRes?.table) {
          setEmployeeTable(empTableRes.table);
        }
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
    formData.append('letterType', letterType);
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
      setActiveTab('campaigns');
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

  function handleSelectLetterType(nextType: LetterType) {
    setLetterType(nextType);
    if (nextType === 'appointment_letter' && name === 'Engineering Q1 Offer Batch') {
      setName('Engineering Q1 Appointment Batch');
    } else if (nextType === 'offer_letter' && name === 'Engineering Q1 Appointment Batch') {
      setName('Engineering Q1 Offer Batch');
    }
  }

  async function handleProvisionEmployeeTable() {
    setBannerMsg(null);
    setEmployeeBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; table: EmployeeTableStatus }>('/employees/table/provision', {
        method: 'POST',
      });
      setEmployeeTable(res.table);
      setBannerMsg({
        type: 'ok',
        text: `Production DynamoDB table "${res.table.tableName}" is active in ${res.table.region}.`,
      });
      await loadEmployees();
    } catch (err) {
      handleApiError(err);
    } finally {
      setEmployeeBusy(false);
    }
  }

  async function handleSaveEmployee(e: React.FormEvent) {
    e.preventDefault();
    setBannerMsg(null);
    setEmployeeBusy(true);
    try {
      await apiFetch('/employees', {
        method: 'POST',
        body: JSON.stringify({
          employee_id: empId,
          name: empName,
          email: empEmail,
          department: empDept,
          designation: empDesignation,
          employment_type: empType,
          letter_type: empLetterType,
          joining_date: empJoiningDate,
          compensation: empCompensation,
          monthly_salary: empMonthlySalary,
          work_location: empLocation,
          reporting_to: empReportingTo,
          status: empStatus,
        }),
      });
      setBannerMsg({ type: 'ok', text: `Saved employee ${empId} (${empName}) to DynamoDB.` });
      setShowEmployeeForm(false);
      await loadEmployees(employeeSearch);
    } catch (err) {
      handleApiError(err);
    } finally {
      setEmployeeBusy(false);
    }
  }

  function openEmployeeForm(employee?: EmployeeRecord) {
    setEditingEmployee(Boolean(employee));
    setEmpId(employee?.employee_id ?? '');
    setEmpName(employee?.name ?? '');
    setEmpEmail(employee?.email ?? '');
    setEmpDept(employee?.department ?? 'Cloud & AI Engineering');
    setEmpDesignation(employee?.designation ?? 'Software Engineer');
    setEmpType(employee?.employment_type ?? 'Full-Time');
    setEmpLetterType(employee?.letter_type ?? 'none');
    setEmpJoiningDate(employee?.joining_date ?? '');
    setEmpCompensation(employee?.compensation ?? '');
    setEmpMonthlySalary(employee?.monthly_salary ?? '');
    setEmpLocation(employee?.work_location ?? 'Hyderabad (Hybrid)');
    setEmpReportingTo(employee?.reporting_to ?? 'VP – Engineering');
    setEmpStatus(employee?.status ?? 'ACTIVE');
    setShowEmployeeForm(true);
    requestAnimationFrame(() => employeeFormHeading.current?.focus());
  }

  async function downloadIssuedLetter(employeeId: string, letter: IssuedLetter) {
    setDownloadingLetterId(letter.recipientId);
    try {
      const pdf = await fetchPrivatePdf(letter.campaignId, letter.recipientId);
      const url = URL.createObjectURL(pdf);
      const link = document.createElement('a');
      const batch = letter.batchName.trim().replace(/[^\p{L}\p{N} ._-]/gu, '-').slice(0, 80);
      link.href = url;
      link.download = [employeeId.replace(/[^\p{L}\p{N}_-]/gu, '-'), letter.letterType, batch].filter(Boolean).join('-') + '.pdf';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      handleApiError(err, 'Could not download the issued letter.');
    } finally {
      setDownloadingLetterId(null);
    }
  }

  async function handleDeleteEmployee(employeeId: string, employeeName: string) {
    if (!window.confirm(`Remove employee "${employeeName}" (${employeeId}) from DynamoDB?`)) {
      return;
    }
    setEmployeeBusy(true);
    try {
      await apiFetch(`/employees/${encodeURIComponent(employeeId)}`, { method: 'DELETE' });
      setBannerMsg({ type: 'ok', text: `Removed employee ${employeeId} from DynamoDB.` });
      if (editingEmployee && empId === employeeId) setShowEmployeeForm(false);
      await loadEmployees(employeeSearch);
    } catch (err) {
      handleApiError(err);
    } finally {
      setEmployeeBusy(false);
    }
  }

  async function handleSyncCampaignToDynamo(campaignId: string) {
    if (!campaignId) return;
    setBannerMsg(null);
    setEmployeeBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; syncedCount: number; table: EmployeeTableStatus }>(
        `/employees/sync-campaign/${encodeURIComponent(campaignId)}`,
        { method: 'POST' }
      );
      setEmployeeTable(res.table);
      setBannerMsg({
        type: 'ok',
        text: `Synced ${res.syncedCount} employee(s) into DynamoDB table "${res.table.tableName}".`,
      });
      if (activeService === 'employees') {
        await loadEmployees(employeeSearch);
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setEmployeeBusy(false);
    }
  }

  function renderThemeSwitch() {
    return (
      <div className="theme-switch" role="group" aria-label="Theme mode">
        <button
          type="button"
          className={`theme-switch-btn ${theme === 'light' ? 'active' : ''}`}
          aria-pressed={theme === 'light'}
          aria-label="Light theme"
          onClick={() => setTheme('light')}
          title="Day (Light) theme"
        >
          <SunIcon size={14} />
          <span>Light</span>
        </button>
        <button
          type="button"
          className={`theme-switch-btn ${theme === 'dark' ? 'active' : ''}`}
          aria-pressed={theme === 'dark'}
          aria-label="Dark theme"
          onClick={() => setTheme('dark')}
          title="Night (Dark) theme"
        >
          <MoonIcon size={14} />
          <span>Dark</span>
        </button>
      </div>
    );
  }

  if (!token) {
    return (
      <>
        <a className="skip-link" href="#main-content">
          Skip to main content
        </a>
        <main id="main-content" className="login-page" tabIndex={-1}>
          <picture className="login-art" aria-hidden="true">
            <source media="(min-width: 44rem)" srcSet={wideStationery} />
            <img src={stationery} alt="" width={1086} height={1448} fetchPriority="high" />
          </picture>
          <div className="login-panel">
            <header className="login-header-row">
              <WorkspaceBrand />
              {renderThemeSwitch()}
            </header>
            <section className="login-card" aria-labelledby="login-heading">
              <div className="login-eyebrow"><ShieldCheckIcon size={16} /> Administrator access</div>
              <h1 id="login-heading" className="display-title">Sign in to your<br /> HR workspace</h1>
              <p className="login-subtitle">
                Manage offer and appointment letters, employee records, and approvals.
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
                    placeholder="Enter password"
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
                  disabled={loggingIn}
                  aria-busy={loggingIn}
                >
                  {loggingIn && <span className="spinner-sm" aria-hidden="true" />}
                  <span>{loggingIn ? 'Signing in…' : 'Sign in'}</span>
                  {!loggingIn && <ArrowRightIcon />}
                </button>
              </div>
            </form>
            </section>
            <footer className="login-footer">Synergy Cloud AI Solutions Private Limited</footer>
          </div>
        </main>
      </>
    );
  }

  const onBatchList = activeService === 'automation' && activeTab === 'campaigns' && !selectedCampaignId;
  const query = batchSearch.trim().toLowerCase();
  const batchStatuses = [...new Set(campaigns.map(({ status }) => status))].sort();
  const visibleCampaigns = campaigns.filter((campaign) =>
    (!batchStatus || campaign.status === batchStatus) &&
    [campaign.name, campaign.project, formatLetterType(campaign.letterType)].some((value) =>
      value.toLowerCase().includes(query)
    )
  );
  const metrics = [
    { label: 'Letter batches', value: campaigns.length, icon: FileIcon, tone: 'clay' },
    { label: 'Letters generated', value: campaigns.reduce((sum, c) => sum + c.total_recipients, 0), icon: UsersIcon, tone: 'ink' },
    { label: 'Accepted by Zoho', value: campaigns.reduce((sum, c) => sum + c.sent_count, 0), icon: CheckCircleIcon, tone: 'green' },
    { label: 'Pending or needs attention', value: campaigns.reduce((sum, c) => sum + c.pending_count + c.failed_count + c.ambiguous_count, 0), icon: WarningCircleIcon, tone: 'gold' },
  ];

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <header className="topbar">
        <WorkspaceBrand />
        <div className="topbar-actions">
          {renderThemeSwitch()}
          <button
            type="button"
            className="btn btn-secondary sign-out"
            aria-label="Sign out"
            title="Sign out"
            onClick={() => {
              void apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
              setAuthToken(null);
              setToken(null);
              setDashboardLoading(false);
              setZoho(null);
              setCampaigns([]);
              employeeRequest.current?.abort();
              setEmployees([]);
              setEmployeeSearch('');
              setShowEmployeeForm(false);
              setSelectedCampaignId(null);
              setDetail(null);
              setPreviewData(null);
              setActiveService('automation');
              setActiveTab('campaigns');
              setBatchSearch('');
              setBatchStatus('');
            }}
          >
            <SignOutIcon size={16} />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <div className="dashboard-grid">
        <aside className="sidebar" aria-label="HR dashboard services">
          <div className="sidebar-section-label">Workspace</div>
          <nav className="sidebar-nav" aria-label="Workspace navigation">
            <button
              type="button"
              className={`sidebar-item ${activeService === 'automation' ? 'active' : ''}`}
              aria-current={activeService === 'automation' ? 'page' : undefined}
              onClick={() => setActiveService('automation')}
            >
              <PaperPlaneIcon size={18} className="sidebar-item-icon" />
              <span className="sidebar-item-text">
                <span className="sidebar-item-title">Letters</span>
              </span>
            </button>
            <button
              type="button"
              className={`sidebar-item ${activeService === 'employees' ? 'active' : ''}`}
              aria-current={activeService === 'employees' ? 'page' : undefined}
              onClick={() => {
                if (activeService === 'employees') return;
                setActiveService('employees');
                void loadEmployees(employeeSearch);
              }}
            >
              <UsersIcon size={18} className="sidebar-item-icon" />
              <span className="sidebar-item-text">
                <span className="sidebar-item-title">Employees</span>
              </span>
            </button>
            <button
              type="button"
              className={`sidebar-item ${activeService === 'dashboard-access' ? 'active' : ''}`}
              aria-current={activeService === 'dashboard-access' ? 'page' : undefined}
              onClick={() => setActiveService('dashboard-access')}
            >
              <ShieldCheckIcon size={18} className="sidebar-item-icon" />
              <span className="sidebar-item-text">
                <span className="sidebar-item-title">Approvals</span>
              </span>
            </button>
          </nav>

          <div className="sidebar-meta">
            <div className="mail-status">
              <span className={`status-dot ${zoho?.connected ? 'status-dot-connected' : ''}`} aria-hidden="true" />
              <strong>Zoho Mail</strong>
            </div>
            <div className="mail-account">
              {dashboardLoading && !zoho ? 'Checking connection…' : zoho?.connected ? zoho.senderEmail || 'Connected' : 'Not connected'}
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleConnectZoho} disabled={dashboardLoading && !zoho}>
              {zoho?.connected ? 'Switch account' : 'Connect Zoho Mail'}
            </button>
          </div>
        </aside>

        <main id="main-content" className="workspace-main" tabIndex={-1}>
          <header className="page-heading">
            <div>
              <h1 ref={pageHeadingRef} className="display-title" tabIndex={-1}>
                {activeService === 'employees' ? 'Employee directory'
                  : activeService === 'dashboard-access' ? 'Approvals'
                    : selectedCampaignId ? 'Batch details'
                      : activeTab === 'create' ? 'New letter batch' : 'Offer & appointment letters'}
              </h1>
              {onBatchList && <p>Generate employment letters, review previews, and track email dispatch.</p>}
            </div>
            {onBatchList && (
              <button type="button" className="btn btn-primary" onClick={() => setActiveTab('create')}>
                <PlusIcon size={17} /> New letter batch
              </button>
            )}
          </header>
          {bannerMsg && (
            <div
              className={`alert ${
                bannerMsg.type === 'ok' ? 'alert-ok' : bannerMsg.type === 'warn' ? 'alert-warn' : 'alert-err'
              }`}
              role={bannerMsg.type === 'err' ? 'alert' : 'status'}
            >
              {bannerMsg.type === 'ok' ? <CheckCircleIcon size={16} /> : <WarningCircleIcon size={16} />}
              <div className="alert-body">{bannerMsg.text}</div>
              <button type="button" className="icon-button" aria-label="Dismiss message" onClick={() => setBannerMsg(null)}>
                <CloseIcon />
              </button>
            </div>
          )}

          <div className="view-enter" key={workspaceView}>
          {activeService === 'automation' ? (
            <>
              {zoho?.connected && zoho.smtpConfigured === false && (
                <div className="alert alert-warn" role="status">
                  <WarningCircleIcon size={16} />
                  <div className="alert-body">
                    <strong>Inline email images:</strong> Configure <code>ZOHO_SMTP_PASSWORD</code> in server
                    environment variables so company logos and banner images render inside Gmail and Outlook.
                  </div>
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
            {onBatchList && (
              <section className="kpi-strip" aria-label="Letter dispatch summary" aria-busy={dashboardLoading}>
                {metrics.map(({ label, value, icon: MetricIcon, tone }) => (
                  <div className={`kpi-card kpi-${tone}`} key={label}>
                    <span className="metric-icon"><MetricIcon size={19} /></span>
                    {dashboardLoading ? <span className="skeleton metric-placeholder" /> : <div className="kpi-value">{value.toLocaleString()}</div>}
                    <div className="kpi-label">{label}</div>
                  </div>
                ))}
              </section>
            )}

            {activeTab === 'campaigns' ? (
              <section className="card batch-list" aria-labelledby="batch-list-heading">
                <div className="card-header batch-list-header">
                  <div>
                    <h2 id="batch-list-heading" className="heading-6">Letter batches</h2>
                    {!dashboardLoading && (
                      <p className="card-desc" role="status">{visibleCampaigns.length} of {campaigns.length} batches</p>
                    )}
                  </div>
                  <div className="batch-filters">
                    <label className="search-control">
                      <SearchIcon size={17} />
                      <input className="input" type="search" aria-label="Search batches" placeholder="Search…" value={batchSearch} onChange={(event) => setBatchSearch(event.target.value)} />
                    </label>
                    <select className="input" aria-label="Filter batches by status" value={batchStatus} onChange={(event) => setBatchStatus(event.target.value)}>
                      <option value="">All statuses</option>
                      {batchStatus && !batchStatuses.includes(batchStatus) && (
                        <option value={batchStatus}>{formatStatusLabel(batchStatus)}</option>
                      )}
                      {batchStatuses.map((status) => <option key={status} value={status}>{formatStatusLabel(status)}</option>)}
                    </select>
                  </div>
                </div>

                {dashboardLoading ? (
                  <RecordSkeleton label="Loading letter batches" />
                ) : campaigns.length === 0 ? (
                  <div className="empty-state">
                    <span className="empty-icon"><FileIcon size={29} /></span>
                    <h3 className="heading-6 empty-state-title">No letter batches yet</h3>
                    <p className="body-6 empty-state-desc">
                      Upload an employee spreadsheet to create personalized letters and preview each email.
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary btn-md"
                      onClick={() => setActiveTab('create')}
                    >
                      <PlusIcon size={16} />
                      <span>Create your first batch</span>
                    </button>
                  </div>
                ) : visibleCampaigns.length === 0 ? (
                  <div className="empty-state">
                    <span className="empty-icon"><SearchIcon size={24} /></span>
                    <h3 className="heading-6 empty-state-title">No matching batches</h3>
                    <button type="button" className="btn btn-secondary" onClick={() => { setBatchSearch(''); setBatchStatus(''); }}>
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <div className="table-wrap" role="region" aria-label="Letter batches table" tabIndex={0}>
                    <table className="batch-table" role="table">
                      <thead role="rowgroup">
                        <tr role="row">
                          <th role="columnheader">Batch name</th>
                          <th role="columnheader">Letter type</th>
                          <th role="columnheader">Department</th>
                          <th role="columnheader">Status</th>
                          <th role="columnheader">Progress</th>
                          <th role="columnheader">Created</th>
                          <th role="columnheader">Action</th>
                        </tr>
                      </thead>
                      <tbody role="rowgroup">
                        {visibleCampaigns.map((c) => (
                          <tr key={c.id} role="row">
                            <td role="cell" className="body-4 batch-name">{c.name}</td>
                            <td role="cell" className="batch-type">
                              <span className="badge badge-info">{formatLetterType(c.letterType)}</span>
                            </td>
                            <td role="cell" className="body-6 batch-department">{c.project}</td>
                            <td role="cell" className="batch-status">
                              <span className={statusBadgeClass(c.status)}>{formatStatusLabel(c.status)}</span>
                            </td>
                            <td role="cell" className="delivery-cell">
                              <span>{c.sent_count}/{c.total_recipients} accepted</span>
                              <progress aria-label={`Accepted by Zoho for ${c.name}`} max={c.total_recipients || 1} value={c.sent_count} />
                              {(c.failed_count > 0 || c.ambiguous_count > 0) && (
                                <span className="cell-muted">
                                  {[c.failed_count > 0 && `${c.failed_count} failed`, c.ambiguous_count > 0 && `${c.ambiguous_count} to review`].filter(Boolean).join(' · ')}
                                </span>
                              )}
                            </td>
                            <td role="cell" className="caption-5 cell-muted batch-created">
                              <time dateTime={c.created_at}>
                                <span>{new Date(c.created_at).toLocaleDateString(undefined, { dateStyle: 'medium' })}</span>
                                <span>{new Date(c.created_at).toLocaleTimeString(undefined, { timeStyle: 'short' })}</span>
                              </time>
                            </td>
                            <td role="cell" className="batch-actions">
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
                                  Open <ArrowRightIcon size={14} />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger btn-sm delete-batch"
                                  aria-label={`Delete ${c.name}`}
                                  title="Delete batch"
                                  disabled={busy || c.status === 'SENDING'}
                                  onClick={() => handleDeleteCampaign(c.id, c.name)}
                                >
                                  <TrashIcon size={14} />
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
              <section className="card compose-card">
                <div className="card-header">
                  <div>
                    <h2 className="heading-6">Batch setup</h2>
                    <p className="card-desc body-6">
                      Choose a document type and upload your spreadsheet (<code>Employee_ID</code>,{' '}
                      <code>Name</code>, <code>Email</code>) to generate executive PDFs and email previews.
                    </p>
                  </div>
                  <button type="button" className="btn btn-secondary" onClick={() => setActiveTab('campaigns')}>
                    <ArrowLeftIcon /> All batches
                  </button>
                </div>

                <form onSubmit={handleCreateCampaign}>
                  <fieldset className="letter-types">
                    <legend className="section-heading">Letter type</legend>
                    <div className="letter-type-grid">
                      <label className="letter-type-card">
                        <input type="radio" name="letter-type" value="offer_letter" checked={letterType === 'offer_letter'} onChange={() => handleSelectLetterType('offer_letter')} />
                        <span className="letter-type-title">Offer Letter</span>
                        <span className="letter-type-desc">Compensation, start date, probation terms, and an acceptance section.</span>
                      </label>
                      <label className="letter-type-card">
                        <input type="radio" name="letter-type" value="appointment_letter" checked={letterType === 'appointment_letter'} onChange={() => handleSelectLetterType('appointment_letter')} />
                        <span className="letter-type-title">Appointment Letter</span>
                        <span className="letter-type-desc">Service rules, compensation, confidentiality, and jurisdiction.</span>
                      </label>
                    </div>
                  </fieldset>

                  <h3 className="section-heading">Employment and letter details</h3>
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor="cmp-name">Batch name</label>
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
                      <label htmlFor="cmp-project">Department / Business Unit</label>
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
                      <label htmlFor="cmp-subtitle">Annual Compensation (CTC)</label>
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
                      <label htmlFor="cmp-position">Designation / Role</label>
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
                      <label htmlFor="cmp-duration">Probation &amp; notice terms</label>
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
                      <label htmlFor="cmp-dates">Joining / Effective date</label>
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
                      <label htmlFor="cmp-mode">Work location &amp; hours</label>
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
                      <label htmlFor="cmp-reporting">Reporting manager</label>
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

                  <h3 className="section-heading">Branding assets <span>(optional)</span></h3>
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

                  <h3 className="section-heading">Employee spreadsheet</h3>
                  <div className="file-drop">
                    <div className="field">
                      <label htmlFor="cmp-sheet">Employee spreadsheet (.xlsx, .xls, .csv, required)</label>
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
                        : `Required columns: Employee_ID, Name, Email. Generates each email and 2-page ${formatLetterType(letterType)} PDF.`}
                    </div>
                  </div>

                  <div className="form-actions">
                    <button type="button" className="btn btn-secondary" onClick={() => setActiveTab('campaigns')}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary btn-md" disabled={busy}>
                      {busy && <span className="spinner-sm" aria-hidden="true" />}
                      <span>
                        {busy
                          ? 'Generating PDFs and validating...'
                          : `Generate ${formatLetterType(letterType)}s and preview`}
                      </span>
                    </button>
                  </div>
                </form>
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
                  <span>All batches</span>
              </button>

              <div className="tabs" role="group" aria-label="Batch details view">
                <button
                  type="button"
                  aria-pressed={detailTab === 'recipients'}
                  className={`tab-btn ${detailTab === 'recipients' ? 'active' : ''}`}
                  onClick={() => setDetailTab('recipients')}
                >
                  Recipients ({detail?.recipients.length ?? 0})
                </button>
                <button
                  type="button"
                  aria-pressed={detailTab === 'audit'}
                  className={`tab-btn ${detailTab === 'audit' ? 'active' : ''}`}
                  onClick={() => setDetailTab('audit')}
                >
                  Audit trail ({detail?.logs.length ?? 0})
                </button>
              </div>
            </nav>

            {!detail ? (
              <section className="card"><RecordSkeleton label="Loading batch details" /></section>
            ) : (
              <>
                <section className="card">
                  <div className="card-header card-header-compact">
                    <div>
                      <div className="card-title-row">
                        <h2 className="heading-6">{detail.campaign.name}</h2>
                        <span className="badge badge-info">{formatLetterType(detail.campaign.letterType)}</span>
                        <span className={statusBadgeClass(detail.campaign.status)}>
                          {formatStatusLabel(detail.campaign.status)}
                        </span>
                      </div>
                      <p className="card-desc body-6">
                        {detail.campaign.position} — {detail.campaign.project} ({detail.campaign.dates})
                      </p>
                    </div>

                    <div className="action-group">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={employeeBusy}
                        onClick={() => void handleSyncCampaignToDynamo(detail.campaign.id)}
                      >
                        <DatabaseIcon size={16} />
                        <span>{employeeBusy ? 'Syncing...' : 'Sync to DynamoDB'}</span>
                      </button>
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

                <div className={`tab-enter ${detailTab === 'recipients' ? 'tab-enter-back' : ''}`} key={detailTab}>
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

                      <div className="table-wrap" role="region" aria-label="Recipients table" tabIndex={0}>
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
                    <div className="table-wrap" role="region" aria-label="Audit trail table" tabIndex={0}>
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
                </div>
              </>
            )}
          </div>
        )}
            </>
          ) : activeService === 'employees' ? (
            <>
              <section className="card">
                <div className="card-header">
                  <div>
                    <div className="card-title-row">
                      <h2 className="heading-6">Employee records</h2>
                      <span className={statusBadgeClass(employeeTable?.tableStatus || 'UNKNOWN')}>
                        {employeeTable?.tableStatus || 'CHECKING'}
                      </span>
                    </div>
                    <p className="card-desc body-6">
                      Production employee master table{' '}
                      <code>{employeeTable?.tableName || 'synergy_hr_employees'}</code> in{' '}
                      <code>{employeeTable?.region || 'ap-south-1'}</code> (Partition key:{' '}
                      <code>employee_id</code>, GSI: <code>email-index</code>).
                    </p>
                  </div>
                  <div className="action-group">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={employeesLoading || employeeBusy}
                      onClick={() => void loadEmployees(employeeSearch)}
                    >
                      <RefreshIcon size={16} />
                      <span>Refresh</span>
                    </button>
                    {!employeeTable?.exists && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={employeeBusy}
                        onClick={() => void handleProvisionEmployeeTable()}
                      >
                        {employeeBusy ? <span className="spinner-sm" aria-hidden="true" /> : <DatabaseIcon size={16} />}
                        <span>{employeeBusy ? 'Creating table...' : 'Provision production table'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={employeeBusy || !employeeTable?.exists}
                      aria-expanded={showEmployeeForm}
                      onClick={() => showEmployeeForm ? setShowEmployeeForm(false) : openEmployeeForm()}
                    >
                      <PlusIcon size={16} />
                      <span>{showEmployeeForm ? 'Close form' : 'Add employee'}</span>
                    </button>
                  </div>
                </div>

                {employeeTable && !employeeTable.configured && (
                  <div className="alert alert-warn" role="status">
                    <WarningCircleIcon size={16} />
                    <div className="alert-body">
                      <strong>AWS DynamoDB not configured:</strong> Set{' '}
                      <code>AWS_REGION</code>, <code>AWS_ACCESS_KEY_ID</code>,{' '}
                      <code>AWS_SECRET_ACCESS_KEY</code>, and <code>DYNAMODB_EMPLOYEES_TABLE</code> in
                      your server environment variables to provision and query the production table.
                    </div>
                  </div>
                )}

                {showEmployeeForm && employeeTable?.exists && (
                  <form className="employee-form-panel tab-enter" onSubmit={handleSaveEmployee} aria-busy={employeeBusy}>
                    <h3 ref={employeeFormHeading} className="section-heading" tabIndex={-1}>{editingEmployee ? 'Edit employee' : 'Add employee'}</h3>
                    <div className="form-grid">
                      <div className="field">
                        <label htmlFor="emp-id">Employee ID</label>
                        <input
                          id="emp-id"
                          readOnly={editingEmployee}
                          className="input"
                          type="text"
                          value={empId}
                          onChange={(e) => setEmpId(e.target.value)}
                          placeholder="EMP-2027-001"
                          required
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="emp-name">Full name</label>
                        <input
                          id="emp-name"
                          className="input"
                          type="text"
                          value={empName}
                          onChange={(e) => setEmpName(e.target.value)}
                          placeholder="Aarav Sharma"
                          required
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="emp-email">Email address</label>
                        <input
                          id="emp-email"
                          className="input"
                          type="email"
                          value={empEmail}
                          onChange={(e) => setEmpEmail(e.target.value)}
                          placeholder="aarav@example.com"
                          required
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="emp-dept">Department</label>
                        <input
                          id="emp-dept"
                          className="input"
                          type="text"
                          value={empDept}
                          onChange={(e) => setEmpDept(e.target.value)}
                          required
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="emp-designation">Designation</label>
                        <input
                          id="emp-designation"
                          className="input"
                          type="text"
                          value={empDesignation}
                          onChange={(e) => setEmpDesignation(e.target.value)}
                          required
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="emp-type">Employment type</label>
                        <select
                          id="emp-type"
                          className="input"
                          value={empType}
                          onChange={(e) => setEmpType(e.target.value as EmployeeRecord['employment_type'])}
                        >
                          <option value="Full-Time">Full-Time</option>
                          <option value="Probation">Probation</option>
                          <option value="Contract">Contract</option>
                          <option value="Internship">Internship</option>
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="emp-letter">Recorded letter type</label>
                        <select
                          id="emp-letter"
                          className="input"
                          value={empLetterType}
                          onChange={(e) => setEmpLetterType(e.target.value as EmployeeRecord['letter_type'])}
                        >
                          <option value="offer_letter">Offer Letter</option>
                          <option value="appointment_letter">Appointment Letter</option>
                          <option value="none">Not issued</option>
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="emp-status">Status</label>
                        <select
                          id="emp-status"
                          className="input"
                          value={empStatus}
                          onChange={(e) => setEmpStatus(e.target.value as EmployeeRecord['status'])}
                        >
                          <option value="ACTIVE">Active</option>
                          <option value="OFFER_ISSUED">Offer issued</option>
                          <option value="APPOINTED">Appointed</option>
                          <option value="INACTIVE">Inactive</option>
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="emp-joining">Joining date</label>
                        <input
                          id="emp-joining"
                          className="input"
                          type="text"
                          value={empJoiningDate}
                          onChange={(e) => setEmpJoiningDate(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="emp-ctc">Current annual CTC</label>
                        <input
                          id="emp-ctc"
                          className="input"
                          type="text"
                          value={empCompensation}
                          placeholder="e.g. ₹8,50,000 per year"
                          onChange={(e) => setEmpCompensation(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="emp-monthly-salary">Monthly salary</label>
                        <input
                          id="emp-monthly-salary"
                          className="input"
                          type="text"
                          value={empMonthlySalary}
                          placeholder="e.g. ₹62,000"
                          aria-describedby="monthly-salary-hint"
                          onChange={(e) => setEmpMonthlySalary(e.target.value)}
                        />
                        <small id="monthly-salary-hint" className="field-hint">Enter the amount recorded by payroll.</small>
                      </div>
                      <div className="field">
                        <label htmlFor="emp-loc">Work location</label>
                        <input
                          id="emp-loc"
                          className="input"
                          type="text"
                          value={empLocation}
                          onChange={(e) => setEmpLocation(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="emp-mgr">Reporting manager</label>
                        <input
                          id="emp-mgr"
                          className="input"
                          type="text"
                          value={empReportingTo}
                          onChange={(e) => setEmpReportingTo(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="form-actions">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setShowEmployeeForm(false)}
                      >
                        Cancel
                      </button>
                      <button type="submit" className="btn btn-primary" disabled={employeeBusy}>
                        {employeeBusy && <span className="spinner-sm" aria-hidden="true" />}
                        <span>{employeeBusy ? 'Saving...' : 'Save employee to DynamoDB'}</span>
                      </button>
                    </div>
                  </form>
                )}

                <div className="toolbar-row">
                  <form className="toolbar-search" onSubmit={(event) => { event.preventDefault(); void loadEmployees(employeeSearch); }}>
                    <label className="search-control">
                      <SearchIcon size={17} />
                      <input
                        type="search"
                        className="input"
                        aria-label="Search employees"
                        placeholder="Search employees…"
                        value={employeeSearch}
                        onChange={(e) => setEmployeeSearch(e.target.value)}
                      />
                    </label>
                    <button className="btn btn-secondary" type="submit" disabled={employeesLoading}>Search</button>
                  </form>
                  {campaigns.length > 0 && employeeTable?.configured && (
                    <div className="action-group">
                      <select
                        aria-label="Select letter batch to sync"
                        className="input"
                        value={syncCampaignId || campaigns[0]?.id || ''}
                        onChange={(e) => setSyncCampaignId(e.target.value)}
                      >
                        {campaigns.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.total_recipients})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={employeeBusy}
                        onClick={() => void handleSyncCampaignToDynamo(syncCampaignId || campaigns[0]?.id || '')}
                      >
                        <DatabaseIcon size={16} />
                        <span>Import batch to DynamoDB</span>
                      </button>
                    </div>
                  )}
                </div>

                {employeesLoading ? (
                  <RecordSkeleton label="Loading employee records" />
                ) : employees.length === 0 ? (
                  <div className="empty-state">
                    <h3 className="heading-6 empty-state-title">
                      {employeeTable?.exists ? 'No employee records yet' : 'Production Employee table not provisioned'}
                    </h3>
                    <p className="body-6 empty-state-desc">
                      {employeeTable?.exists
                        ? 'Add an employee manually or import an Offer / Appointment Letter batch into DynamoDB.'
                        : 'Configure AWS credentials and click Provision production table to create the DynamoDB Employees table.'}
                    </p>
                  </div>
                ) : (
                  <div className="employee-records">
                    {employees.map((employee) => {
                      const letters = employee.issued_letters;
                      return (
                        <article className="employee-record" key={employee.employee_id} aria-label={employee.name}>
                          <div className="employee-overview">
                            <div className="employee-identity">
                              <h3>{employee.name}</h3>
                              <p className="employee-role">{employee.designation} · {employee.department}</p>
                              <p className="employee-contact"><code>{employee.employee_id}</code> <span>{employee.email}</span></p>
                            </div>
                            <dl className="employee-pay">
                              <div><dt>Current annual CTC</dt><dd>{employee.compensation?.trim() || 'Not recorded'}</dd></div>
                              <div><dt>Monthly salary</dt><dd>{employee.monthly_salary?.trim() || 'Not recorded'}</dd></div>
                            </dl>
                            <div className="employee-actions">
                              <span className={statusBadgeClass(employee.status)}>{formatStatusLabel(employee.status)}</span>
                              <div className="action-group">
                                <button type="button" className="btn btn-secondary" disabled={employeeBusy} onClick={() => openEmployeeForm(employee)}>Edit</button>
                                <button
                                  type="button"
                                  className="btn btn-danger delete-batch"
                                  aria-label={`Remove ${employee.name}`}
                                  title="Remove employee"
                                  disabled={employeeBusy}
                                  onClick={() => void handleDeleteEmployee(employee.employee_id, employee.name)}
                                >
                                  <TrashIcon size={15} />
                                </button>
                              </div>
                            </div>
                          </div>
                          {letters?.length ? (
                            <details className="issued-letters">
                              <summary>
                                <FileIcon size={17} />
                                <span>Issued letters <strong>{letters.length}</strong></span>
                                <ArrowRightIcon className="issued-chevron" />
                              </summary>
                              <ul className="issued-letter-list">
                                {letters.map((letter) => (
                                  <li key={letter.recipientId}>
                                    <div><strong>{formatLetterType(letter.letterType)}</strong><small>{letter.batchName}</small></div>
                                    <button
                                      type="button"
                                      className="btn btn-secondary"
                                      disabled={downloadingLetterId !== null}
                                      aria-busy={downloadingLetterId === letter.recipientId}
                                      aria-label={`Download ${formatLetterType(letter.letterType)} PDF from ${letter.batchName}`}
                                      onClick={() => void downloadIssuedLetter(employee.employee_id, letter)}
                                    >
                                      PDF {downloadingLetterId === letter.recipientId ? <span className="spinner-sm" aria-hidden="true" /> : <DownloadIcon size={15} />}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            </details>
                          ) : (
                            <p className="issued-letters-empty"><FileIcon size={17} /> {letters ? 'No issued letters' : 'Letter history unavailable'}</p>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          ) : (
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="heading-6">Approver portal</h2>
                  <p className="card-desc body-6">
                    Connect to the Synergy Learn approver portal at <code>{APPROVER_DASHBOARD_URL}</code>.
                  </p>
                </div>
                <div className="approvals-controls">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setApprovalsFrameKey((prev) => prev + 1)}
                  >
                    <RefreshIcon size={16} />
                    <span>Reload portal</span>
                  </button>
                  <a
                    href={APPROVER_DASHBOARD_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary"
                  >
                    <ExternalLinkIcon size={16} />
                    <span>Open approver portal</span>
                  </a>
                </div>
              </div>

              <iframe
                key={approvalsFrameKey}
                src={APPROVER_DASHBOARD_URL}
                title="Synergy Learn Approver Portal"
                className="approvals-frame"
              />
            </section>
          )}
          </div>
        </main>
      </div>

      <footer className="app-footer caption-5">
        <span>Synergy Cloud AI Solutions Private Limited</span>
      </footer>
    </div>
  );
}

export default App;
