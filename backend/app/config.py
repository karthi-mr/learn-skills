from functools import lru_cache
from pathlib import Path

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
    # Who can open the Admin page (comma-separated emails; the account's email must be confirmed). Empty = nobody.
    admin_emails: str = ""

    @property
    def admin_email_set(self) -> set[str]:
        return {e.strip().lower() for e in self.admin_emails.split(",") if e.strip()}


@lru_cache
def get_settings() -> Settings:
    return Settings()
