from functools import lru_cache

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    app_name: str = "TaskFlow"
    database_url: str = "sqlite:///./taskflow.db"
    jwt_secret: SecretStr = SecretStr("dev-only-secret-change-me-0123456789abcdef")
    jwt_minutes: int = 30
    admin_username: str = "admin"
    admin_password: SecretStr = SecretStr("admin-password-123")
    login_max_failures: int = 5
    login_window_seconds: int = 60


@lru_cache
def get_settings() -> Settings:
    return Settings()
