-- ============================================================
-- JOBJOB — PostgreSQL schema
-- Run:  psql "$DATABASE_URL" -f schema.sql
-- Idempotent: safe to re-run.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ---------- USERS (candidates, employers, admins) ----------
CREATE TABLE IF NOT EXISTS users (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email            VARCHAR(255) UNIQUE NOT NULL,
    password_hash    TEXT NOT NULL,
    role             VARCHAR(20) NOT NULL CHECK (role IN ('candidate', 'employer', 'admin')),
    full_name        VARCHAR(150) NOT NULL,
    company_name     VARCHAR(150),
    job_listing_cap       INT NOT NULL DEFAULT 2,
    free_listings_used    INT NOT NULL DEFAULT 0,
    paid_listing_credits  INT NOT NULL DEFAULT 0,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE users ALTER COLUMN job_listing_cap SET DEFAULT 2;
UPDATE users SET job_listing_cap = 2 WHERE job_listing_cap = 5;
ALTER TABLE users ADD COLUMN IF NOT EXISTS free_listings_used INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS paid_listing_credits INT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS stripe_payments (
    session_id   TEXT PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount_pence INT NOT NULL,
    status       VARCHAR(30) NOT NULL DEFAULT 'paid',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------- CATEGORIES ----------
CREATE TABLE IF NOT EXISTS categories (
    id   SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL
);

INSERT INTO categories (name, slug) VALUES
    ('Technology & IT',         'tech-it'),
    ('Healthcare & Nursing',    'healthcare'),
    ('Construction & Trades',   'construction'),
    ('Retail & Hospitality',    'retail-hospitality'),
    ('Finance & Accounting',    'finance'),
    ('Logistics & Driving',     'logistics'),
    ('Education & Training',    'education'),
    ('Admin & Customer Service','admin-support'),
    ('Engineering & Manufacturing', 'engineering'),
    ('Sales & Marketing',       'sales-marketing')
ON CONFLICT (slug) DO NOTHING;

-- ---------- CVS (one per candidate) ----------
CREATE TABLE IF NOT EXISTS cvs (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    candidate_id  UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    phone         VARCHAR(30),
    location      VARCHAR(150),
    summary       TEXT,
    experience    JSONB NOT NULL DEFAULT '[]',
    education     JSONB NOT NULL DEFAULT '[]',
    skills        TEXT[] NOT NULL DEFAULT '{}',
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------- JOBS ----------
CREATE TABLE IF NOT EXISTS jobs (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    employer_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id   INT REFERENCES categories(id) ON DELETE SET NULL,
    title         VARCHAR(150) NOT NULL,
    description   TEXT NOT NULL,
    location      VARCHAR(150) NOT NULL,
    salary_range  VARCHAR(100),
    contact_email VARCHAR(255) NOT NULL,
    contact_phone VARCHAR(30),
    status        VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_jobs_status_created ON jobs (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_employer       ON jobs (employer_id);
CREATE INDEX IF NOT EXISTS idx_jobs_category       ON jobs (category_id);

-- ---------- APPLICATIONS ----------
CREATE TABLE IF NOT EXISTS applications (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    job_id       UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    candidate_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status       VARCHAR(20) NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'reviewed', 'shortlisted', 'rejected')),
    applied_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (job_id, candidate_id)
);

CREATE INDEX IF NOT EXISTS idx_applications_job       ON applications (job_id);
CREATE INDEX IF NOT EXISTS idx_applications_candidate ON applications (candidate_id);

-- ---------- SPONSORSHIPS (top-region monetisation) ----------
CREATE TABLE IF NOT EXISTS sponsorships (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    sponsor_name     VARCHAR(150) NOT NULL,
    title            VARCHAR(150) NOT NULL,
    banner_image_url TEXT NOT NULL,
    target_url       TEXT NOT NULL,
    target_audience  VARCHAR(20) NOT NULL CHECK (target_audience IN ('candidate', 'employer', 'both')),
    start_date       TIMESTAMPTZ NOT NULL,
    end_date         TIMESTAMPTZ NOT NULL,
    impressions      BIGINT NOT NULL DEFAULT 0,
    clicks           BIGINT NOT NULL DEFAULT 0,
    is_active        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (end_date > start_date)
);

CREATE INDEX IF NOT EXISTS idx_sponsorships_live
    ON sponsorships (is_active, start_date, end_date);

-- ============================================================
-- ADMIN BACK OFFICE
-- Added after v1; every statement below is idempotent.
-- ============================================================

-- Account status: suspension is reversible, deletion is not.
ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'active';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_status_check'
  ) THEN
    ALTER TABLE users ADD CONSTRAINT users_status_check
      CHECK (status IN ('active', 'suspended'));
  END IF;
END $$;

ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_at     TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspension_reason TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at    TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_users_role_created ON users (role, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_status       ON users (status);

-- Who did what, and when. Never deleted when the actor is removed.
CREATE TABLE IF NOT EXISTS admin_audit_log (
    id          BIGSERIAL PRIMARY KEY,
    admin_id    UUID REFERENCES users(id) ON DELETE SET NULL,
    admin_email VARCHAR(255) NOT NULL,
    action      VARCHAR(60)  NOT NULL,
    target_type VARCHAR(30),
    target_id   TEXT,
    target_label TEXT,
    detail      TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_admin   ON admin_audit_log (admin_id);

-- ============================================================
-- SOCIAL SIGN-IN (Google / Apple)
-- Idempotent; safe to re-run.
-- ============================================================

-- Social accounts have no password of their own.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider  VARCHAR(20) NOT NULL DEFAULT 'local';
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub     VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS apple_sub      VARCHAR(255);
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url     TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_auth_provider_check') THEN
    ALTER TABLE users ADD CONSTRAINT users_auth_provider_check
      CHECK (auth_provider IN ('local', 'google', 'apple'));
  END IF;

  -- A local account must still carry a password.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_local_needs_password') THEN
    ALTER TABLE users ADD CONSTRAINT users_local_needs_password
      CHECK (auth_provider <> 'local' OR password_hash IS NOT NULL);
  END IF;
END $$;

-- One provider identity maps to exactly one account.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users (google_sub) WHERE google_sub IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_apple_sub  ON users (apple_sub)  WHERE apple_sub  IS NOT NULL;

-- ============================================================
-- LISTING LIFECYCLE
-- Every listing expires. Expiry is evaluated lazily in queries
-- (status = 'active' AND expires_at > now()), so there is no cron
-- job to run and nothing to go stale if the server is down.
-- ============================================================

-- NOTE: the free allowance is NOT set here. It is owned by the paid-listing
-- section near the top of this file (2 free lifetime listings, then £4.99
-- each). An earlier revision raised it to 5 from this block, which silently
-- overrode that section because this file runs top to bottom in one pass.
-- Change the allowance in one place only: the paid-listing section.

ALTER TABLE jobs ADD COLUMN IF NOT EXISTS expires_at  TIMESTAMPTZ;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS reposted_at TIMESTAMPTZ;

-- Backfill: existing roles get 30 days from the day they were posted,
-- so anything already older than that lands expired rather than being
-- silently given a fresh month.
UPDATE jobs
   SET expires_at = created_at + INTERVAL '30 days'
 WHERE expires_at IS NULL;

ALTER TABLE jobs ALTER COLUMN expires_at SET DEFAULT (CURRENT_TIMESTAMP + INTERVAL '30 days');
ALTER TABLE jobs ALTER COLUMN expires_at SET NOT NULL;

-- The feed's hot path: live roles, newest listing first.
CREATE INDEX IF NOT EXISTS idx_jobs_live
    ON jobs (status, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_listed_at
    ON jobs ((COALESCE(reposted_at, created_at)) DESC);

-- ============================================================
-- INBOX
-- One conversation per application: the candidate who applied and
-- the employer who owns the role. Deleting either side deletes it.
-- ============================================================
CREATE TABLE IF NOT EXISTS messages (
    id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    sender_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body           TEXT NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    read_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages (application_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_unread ON messages (application_id, sender_id) WHERE read_at IS NULL;

-- ============================================================
-- PASSWORD RESETS
-- A user asks, an admin issues a one-time code and sends it to the
-- account's own address. Only a hash of the code is stored.
-- ============================================================
CREATE TABLE IF NOT EXISTS password_resets (
    user_id      UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    code_hash    TEXT,
    expires_at   TIMESTAMPTZ,
    attempts     INT NOT NULL DEFAULT 0
);

-- ============================================================
-- CANDIDATE PRIVACY AND INVITES
-- Employers can only find a CV its owner has opted in, and never see
-- contact details there. They invite; details are shared on applying.
-- ============================================================
ALTER TABLE cvs ADD COLUMN IF NOT EXISTS is_searchable BOOLEAN NOT NULL DEFAULT FALSE;

-- One invite per role and candidate, ever, so a "not interested" sticks.
CREATE TABLE IF NOT EXISTS invites (
    id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    job_id       UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    candidate_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    seen_at      TIMESTAMPTZ,
    dismissed_at TIMESTAMPTZ,
    UNIQUE (job_id, candidate_id)
);

CREATE INDEX IF NOT EXISTS idx_invites_candidate ON invites (candidate_id);

-- ============================================================
-- APPLICATION JOURNEY
-- Applied > reviewed > shortlisted > interview > hired or not selected.
-- Each step writes a message to the application's conversation, so the
-- candidate is told in their inbox.
-- ============================================================
ALTER TABLE applications DROP CONSTRAINT IF EXISTS applications_status_check;
ALTER TABLE applications ADD CONSTRAINT applications_status_check
    CHECK (status IN ('pending', 'reviewed', 'shortlisted', 'interview', 'hired', 'rejected'));

-- A new time is a new row; the old one becomes 'replaced'.
CREATE TABLE IF NOT EXISTS interviews (
    id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    starts_at      TIMESTAMPTZ NOT NULL,
    mode           VARCHAR(20) NOT NULL CHECK (mode IN ('in_person', 'phone', 'video')),
    place          VARCHAR(500),
    note           VARCHAR(1000),
    state          VARCHAR(20) NOT NULL DEFAULT 'invited'
                   CHECK (state IN ('invited', 'accepted', 'new_time', 'declined', 'replaced', 'cancelled')),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_interviews_application ON interviews (application_id, created_at DESC);

-- 'text' is typed by a person. Any other kind is the journey step it announces.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS kind VARCHAR(20) NOT NULL DEFAULT 'text';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS interview_id UUID REFERENCES interviews(id) ON DELETE CASCADE;

-- ============================================================
-- PHONE NOTIFICATIONS
-- One row per phone. It belongs to whoever is signed in there now.
-- ============================================================
CREATE TABLE IF NOT EXISTS push_tokens (
    token      VARCHAR(255) PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_push_tokens_user ON push_tokens (user_id);

-- ============================================================
-- WHERE A ROLE IS
-- `location` stays as the text shown on the card. These come from the
-- UK places list, so filters do not depend on how a town was typed.
-- Existing roles are matched up by scripts/migrate.js.
-- ============================================================
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS country   CHAR(2) NOT NULL DEFAULT 'GB';
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS is_remote BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS nation    VARCHAR(40);
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS region    VARCHAR(100);
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS town      VARCHAR(100);

CREATE INDEX IF NOT EXISTS idx_jobs_place ON jobs (nation, region, town);

-- ============================================================
-- REPORT AND BLOCK
-- A block stops contact in both directions. A report goes to the admin
-- console with a copy of the recent messages, so deleting the role does
-- not delete the evidence.
-- ============================================================
CREATE TABLE IF NOT EXISTS blocks (
    blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (blocker_id, blocked_id)
);

CREATE INDEX IF NOT EXISTS idx_blocks_blocked ON blocks (blocked_id);

CREATE TABLE IF NOT EXISTS reports (
    id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reporter_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reported_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    application_id UUID REFERENCES applications(id) ON DELETE SET NULL,
    job_title      VARCHAR(255),
    reason         VARCHAR(20) NOT NULL CHECK (reason IN ('scam', 'abuse', 'spam', 'fake', 'other')),
    note           VARCHAR(1000),
    messages       JSONB NOT NULL DEFAULT '[]'::jsonb,
    outcome        VARCHAR(20) CHECK (outcome IN ('action', 'no_action')),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    closed_at      TIMESTAMPTZ
);

-- One open report per person reported, so tapping again does not pile them up.
CREATE UNIQUE INDEX IF NOT EXISTS idx_reports_open ON reports (reporter_id, reported_id) WHERE closed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_reports_reported ON reports (reported_id);

-- A report can also be about a job listing, before anyone has applied. `job`
-- is a copy of the listing, kept if the employer deletes it.
ALTER TABLE reports ADD COLUMN IF NOT EXISTS job_id UUID REFERENCES jobs(id) ON DELETE SET NULL;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS job    JSONB;

-- Closed by an admin. The employer cannot re-open or repost it.
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS taken_down BOOLEAN NOT NULL DEFAULT FALSE;
