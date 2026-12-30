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
    # Share of pages (0 to 1) that randomly become moving paintings once their
    # illustration is ready, on the paid plan. Each one is a video generation. 0 turns it off.
    video_page_share: float = 0.25
    # Each book gets an instrumental theme (Eleven Music) that loops under the narration.
    book_music: bool = True
    elevenlabs_music_model: str = "music_v1"
    music_length_secs: int = 90
    # Cloudflare R2 for videos (page animations and exported MP4s). All five set = on;
    # otherwise videos are kept in the local media folder.
    r2_account_id: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_bucket: str = ""
    r2_public_url: str = ""  # e.g. https://pub-xxxx.r2.dev or a custom domain on the bucket
    default_voice_id: str = "JBFqnCBsd6RMkjVDRZzb"  # ElevenLabs premade "George"

    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    stripe_price_id: str = ""
    stripe_mode: str = "payment"

    # TESTING=true: everyone is on the paid plan, no plan limits, no pricing or checkout.
    testing: bool = False

    max_upload_mb: int = 20
    max_pages: int = 300
    # Two plans. Free: one book of up to free_pages pages, painted and narrated in full.
    # Paid: everything, at plan_price (set the same amount on the Stripe price).
    # Product update emails (app/services/update_emails.py), sent through Resend.
    # api_url is where the backend is reachable, for the unsubscribe link in each email.
    resend_api_key: str = ""
    update_email_from: str = ""  # e.g. "Magicreader <updates@your-domain.com>"
    update_email_reply_to: str = ""
    update_email_send_hour: int = 15  # UTC
    # sign-up and password reset codes; empty uses update_email_from
    auth_email_from: str = ""  # e.g. "Magicreader <no-reply@your-domain.com>"
    api_url: str = "http://localhost:8000"

    free_book_limit: int = 1
    free_pages: int = 5
    plan_price: int = 50  # US dollars
    words_per_page: int = 170

    media_dir: str = "media"

    # OCR for PDF text that is only in pictures (scans, slides, figures): "glm" reads them with GLM-OCR
    # (Z.ai layout parsing, the same key as the LLM by default), "local" with RapidOCR on this server's
    # CPU, "off" skips them. With "glm", a picture the API cannot read falls back to RapidOCR.
    ocr_provider: str = "glm"
    ocr_api_url: str = "https://api.z.ai/api/paas/v4/layout_parsing"
    ocr_api_key: str = ""  # empty: llm_api_key
    ocr_model: str = "glm-ocr"


settings = Settings()
