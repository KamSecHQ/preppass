from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="PREPPASS_")

    data_dir: Path = ROOT / "data"
    content_dir: Path = ROOT / "content"
    timezone: str = "Europe/Istanbul"
    auto_import: bool = True
    new_words_per_day: int = 20
    max_recording_mb: int = 25

    @property
    def database_url(self) -> str:
        return f"sqlite:///{self.data_dir / 'preppass.db'}"

    @property
    def recordings_dir(self) -> Path:
        return self.data_dir / "recordings"


settings = Settings()
