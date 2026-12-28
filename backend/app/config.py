from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_url: str = "http://localhost:5173"
    database_url: str = "sqlite:///./bookreader.db"
    jwt_secret: str = "dev-secret-change-me"
    jwt_ttl_days: int = 30

    google_client_id: str = ""

    llm_model: str = "openai/glm-4.6"
    llm_api_base: str | None = "https://api.z.ai/api/paas/v4/"
    llm_api_key: str = ""
    llm_max_tokens: int = 4000

    fal_key: str = ""
    fal_image_model: str = "fal-ai/flux/schnell"

    elevenlabs_api_key: str = ""
    elevenlabs_tts_model: str = "eleven_multilingual_v2"
    default_voice_id: str = "JBFqnCBsd6RMkjVDRZzb"  # ElevenLabs premade "George"

    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    stripe_price_id: str = ""
    stripe_mode: str = "payment"

    free_book_limit: int = 1
    free_audio_pages: int = 5  # narrated pages per book on the free plan
    max_upload_mb: int = 20
    max_pages: int = 300
    words_per_page: int = 170

    media_dir: str = "media"


settings = Settings()
