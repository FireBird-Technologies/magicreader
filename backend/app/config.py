from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_url: str = "http://localhost:5173"
    database_url: str = "sqlite:///./bookreader.db"
    jwt_secret: str = "dev-secret-change-me"
    jwt_ttl_days: int = 30

    google_client_id: str = ""

    # GLM-5.4 always thinks (cannot be disabled), so leave room for reasoning tokens.
    llm_model: str = "openai/glm-5.4"
    llm_api_base: str | None = "https://api.z.ai/api/paas/v4/"
    llm_api_key: str = ""
    # Output budgets. The size is chosen from the call's input token count:
    # input <= llm_small_input_tokens -> small, <= llm_medium_input_tokens -> medium, else large.
    llm_max_tokens_small: int = 8000
    llm_max_tokens_medium: int = 16000
    llm_max_tokens_large: int = 32000
    llm_small_input_tokens: int = 800
    llm_medium_input_tokens: int = 3000

    # Illustrations: "elevenlabs" (Image & Video API) or "fal"
    image_provider: str = "elevenlabs"
    fal_key: str = ""
    fal_image_model: str = "fal-ai/flux/schnell"

    elevenlabs_api_key: str = ""
    elevenlabs_tts_model: str = "eleven_v4"
    elevenlabs_voice_design_model: str = "eleven_ttv_v4"
    elevenlabs_image_model: str = "gemini-3.1-flash-image"  # "Nano Banana 2", about 1 to 2 s
    elevenlabs_image_resolution: str = "1K"
    elevenlabs_video_model: str = "veo-3.1-fast-generate-001"
    video_duration_secs: int = 4  # Veo allows 4, 6 or 8
    default_voice_id: str = "JBFqnCBsd6RMkjVDRZzb"  # ElevenLabs premade "George"

    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    stripe_price_id: str = ""
    stripe_mode: str = "payment"

    # TESTING=true: everyone is on the paid plan, no plan limits, no pricing or checkout.
    testing: bool = False

    free_book_limit: int = 1
    free_audio_pages: int = 5  # narrated pages per book on the free plan
    max_upload_mb: int = 20
    max_pages: int = 300
    words_per_page: int = 170

    media_dir: str = "media"


settings = Settings()
