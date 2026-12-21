from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "SkillForge"
    database_url: str = "postgresql+psycopg://skillforge:skillforge@localhost:5432/skillforge"
    jwt_secret: str = "change-me-in-production-please-use-a-long-random-string"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24 * 7

    content_dir: Path = BASE_DIR / "content" / "topics"
    uploads_dir: Path = BASE_DIR / "uploads"

    quiz_pass_mark: int = 7          # out of 10
    project_pass_mark: int = 70      # out of 100 (a project YAML may override)
    grader_timeout_seconds: int = 30
    max_upload_bytes: int = 2 * 1024 * 1024

    cors_origins: list[str] = ["http://localhost:5173", "http://localhost:8080"]

    # Learner-code sandbox (set in the Docker image; unset = local development, no user switch)
    sandbox_uid: int | None = None
    sandbox_gid: int | None = None
    sandbox_uid_pool: int = 999                   # runs use uids SANDBOX_UID+1 … +pool, one per run (0: all share SANDBOX_UID)
    sandbox_tmp: Path = Path("/tmp/skillforge-runs")
    sandbox_max_procs: int = 256                  # per sandbox user, across all concurrent runs
    sandbox_max_file_bytes: int = 100 * 1024 * 1024
    sandbox_max_memory_bytes: int = 1024 * 1024 * 1024   # heap per process (RLIMIT_DATA), so one run can't starve the server
    sandbox_require_no_network: bool = False      # true in docker-compose: refuse code runs if the sandbox can reach the network
    # Notebook playground kernels: one live Python process per open notebook, closed when idle
    notebook_kernels_max: int = 8                 # across all users (each holds pandas/matplotlib in memory)
    notebook_kernel_idle_seconds: int = 600
    notebook_kernel_lifetime_seconds: int = 3 * 3600
    # Live web apps: a learner's FastAPI project kept running so it opens in a browser tab (/docs and all)
    live_apps_max: int = 6                        # across all users
    live_app_idle_seconds: int = 900
    live_app_lifetime_seconds: int = 3600
    live_app_request_seconds: int = 20            # one request; past it the app is restarted

    # Node toolkit for React lessons and grading (installed in the Docker image)
    react_kit: Path = Path("/opt/react-kit")

    # Brute-force protection (per client IP / per account, sliding windows)
    login_attempts_per_ip: int = 30               # per 15 minutes
    login_attempts_per_account: int = 10          # per 15 minutes
    login_lockout_after: int = 10                 # wrong passwords in a row before the account is locked …
    login_lockout_minutes: int = 15               # … for this long (kept in the database, survives restarts)
    rate_limits_in_database: bool = True          # long-window rate limits survive restarts (app/ratelimit.py)
    admin_require_2fa: bool = False               # admin pages only for a login made with a two-step sign-in code
    registrations_per_ip: int = 20                # per hour
    password_resets_per_ip: int = 10              # per hour
    password_resets_per_account: int = 3          # per hour

    # Password-reset emails. The link points at PUBLIC_URL. Without SMTP_HOST the link is written to the
    # server log instead (`docker compose logs backend`), so a self-hosted admin can hand it over.
    public_url: str = "http://localhost:8080"
    reset_token_minutes: int = 30
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_user: str | None = None
    smtp_password: str | None = None
    smtp_from: str = "SkillForge <no-reply@localhost>"
    smtp_starttls: bool = True
    # Confirm-your-email links (sent on sign-up, and again from the banner): how long they work, how many per hour
    verify_token_minutes: int = 3 * 24 * 60
    verification_emails_per_account: int = 3
    # Razorpay (course payments). Without the keys, paying is off — XP and coupons still unlock courses.
    razorpay_key_id: str | None = None
    razorpay_key_secret: str | None = None
    razorpay_webhook_secret: str | None = None
    # The legal pages (/terms, /privacy, /refund, /contact) — who runs this site and how to reach them. Shown publicly;
    # Razorpay and India's data-protection law (DPDP Act) expect them before you take payments.
    legal_name: str = ""                          # the person or business selling the courses, e.g. "Karthi M (Bodhispark)"
    contact_email: str = ""                       # support + refunds + privacy requests
    contact_phone: str = ""
    contact_address: str = ""                     # a postal address (city, state, PIN)
    grievance_officer: str = ""                   # who handles complaints (DPDP / IT Rules); empty = LEGAL_NAME
    legal_jurisdiction: str = ""                  # courts for disputes, e.g. "Chennai, Tamil Nadu"
    refund_days: int = 7                          # paid unlocks can be refunded within this many days (see /refund)
    # Who can open the Admin page (comma-separated emails; the account's email must be confirmed). Empty = nobody.
    admin_emails: str = ""
    # Who gets alert emails (sandbox failing at start-up, server errors). Empty = the ADMIN_EMAILS addresses.
    alert_emails: str = ""
    # where the backup service's dumps are mounted (read-only), for Admin → Status. Inside /code, which learner code
    # can't enter: a folder shared from a Mac or Windows host ignores file owners, so /backups would be readable.
    backup_dir: str = "/code/backups"
    # Admin → Status → Restore: where the backend asks the backup service for a restore (read-write, also inside /code)
    restore_dir: str = "/code/restore"
    private_signup: bool = False                  # sign-up never reveals whether an email has an account (needs SMTP)
    # "Explain this error" in the Playground (Claude API). Off without a key; each use is a paid API call.
    anthropic_api_key: str | None = None
    explain_model: str = "claude-opus-5-5"
    explain_per_user_per_hour: int = 20
    explain_per_site_per_day: int = 500           # a ceiling on the site's daily spend
    # Signed unlock codes for other copies (app/signed_codes.py): the private key, only on the copy that makes codes
    coupon_signing_key: str | None = None
    # "A new version is out" banner: each copy checks this public GitHub repository's v<version> tags twice a day
    update_check: bool = True
    update_check_repo: str = "karthi-mr/learn-skills"
    update_notice_for: Literal["everyone", "admins"] = "everyone"
    # The weekly progress email (app/weekly_email.py): on Mondays from this hour (UTC; 3 = 08:30 in India), to
    # learners who studied in the last 30 days and haven't turned it off. Needs SMTP; WEEKLY_EMAIL=false: never.
    weekly_email: bool = True
    weekly_email_weekday: int = 0                 # 0 = Monday … 6 = Sunday
    weekly_email_hour_utc: int = 3
    # Referral codes (app/referrals.py): a friend who signs up with your code gets this much off their first payment,
    # and you get this much spendable XP once they pay. REFERRALS=false turns codes off for new sign-ups and payments.
    referrals: bool = True
    referral_percent_off: int = 10
    referral_xp: int = 500
    metrics_token: str | None = None              # GET /api/metrics for a scraper (Bearer); admins can always read it
    api_docs: bool = True                         # /api/docs, /api/redoc, /api/openapi.json (set API_DOCS=false in production)

    @property
    def admin_email_set(self) -> set[str]:
        return {e.strip().lower() for e in self.admin_emails.split(",") if e.strip()}


@lru_cache
def get_settings() -> Settings:
    return Settings()
