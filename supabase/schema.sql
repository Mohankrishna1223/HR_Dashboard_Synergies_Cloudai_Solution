-- Synergy HR Mail Automation - Supabase Postgres + Private Storage Schema
-- Run this script once in Supabase Dashboard -> SQL Editor.

create table if not exists public.oauth_tokens (
  id integer primary key default 1 check (id = 1),
  provider text not null,
  access_token text not null,
  refresh_token text not null,
  expires_at bigint not null,
  account_id text not null,
  sender_email text not null,
  updated_at text not null
);

create table if not exists public.campaigns (
  id text primary key,
  name text not null default '',
  status text not null,
  approved_by text,
  approved_at text,
  project text not null,
  project_subtitle text not null default '',
  position text not null,
  duration text not null,
  dates text not null,
  mode_hours text not null,
  reporting_to text not null,
  logo_url text not null default '',
  banner_url text not null default '',
  banner_storage_path text not null default '',
  email_template_html text not null default '',
  offer_template_html text not null default '',
  total_recipients integer not null default 0,
  created_at text not null default '',
  updated_at text not null default ''
);

create table if not exists public.campaign_recipients (
  id text primary key,
  campaign_id text not null references public.campaigns(id) on delete cascade,
  employee_id text not null,
  name text not null,
  email text not null,
  pdf_filename text not null,
  pdf_storage_path text not null,
  status text not null default 'PENDING',
  zoho_message_id text,
  error_reason text,
  attempt_count integer not null default 0,
  updated_at text not null
);

create index if not exists idx_campaign_recipients_campaign_id
  on public.campaign_recipients (campaign_id);

create table if not exists public.audit_logs (
  id bigserial primary key,
  campaign_id text,
  action text not null,
  actor text not null,
  details_json text not null,
  created_at text not null
);

create index if not exists idx_audit_logs_campaign_id
  on public.audit_logs (campaign_id);

-- Lock down direct public/anon access; Express API uses SUPABASE_SERVICE_ROLE_KEY
alter table public.oauth_tokens enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_recipients enable row level security;
alter table public.audit_logs enable row level security;

-- Private Storage bucket for generated PDFs and uploaded campaign banners
insert into storage.buckets (id, name, public)
values ('hr-offers', 'hr-offers', false)
on conflict (id) do nothing;
