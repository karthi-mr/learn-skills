from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    app_name: str = "Bookmarks Service"
    api_key: str = "dev-key"
    max_page_size: int = 50


@lru_cache
def get_settings() -> Settings:
    return Settings()
