# Magicreader: illustrated, narrated books

Upload a document (PDF, DOCX, TXT, Markdown) and read it as an illustrated book with an
ElevenLabs narrator, styled after Van Gogh: a live brushstroke sky, Starry Night by dark and Wheatfield by day.

## Stack

- **frontend/**: Vite, React, TypeScript, Tailwind, Geist (via Fontsource), Google sign-in, dark/light switch
- **backend/**: FastAPI, SQLAlchemy (SQLite by default), DSPy with one LLM (`glm-5.4` on Z.ai), ElevenLabs for narration (`eleven_v4`), voice design (`eleven_ttv_v4`), illustrations (`gemini-3.1-flash-image`) and page videos (`veo-3.1-fast-generate-001`), Stripe. fal.ai FLUX schnell is an optional image provider (`IMAGE_PROVIDER=fal`).

## Menus

1. **Books** (`/library`, `/book/:id`): upload, library, two-page reader (illustration left, text right), chapter list, narration with auto page turn.
2. **Voice** (`/voice`): pick a library voice, tune stability / similarity / style / speed / speaker boost, test it, clone a voice from samples, or design one from a description.

## How "instant" illustrations work

1. Upload is parsed and paginated with no LLM call, so the book opens immediately.
2. Each page shows artwork generated in the browser from the book's palette while the real image is drawn.
3. In the background: one DSPy call sets the art style, recurring characters and palette for the whole book;
   pages are then batched per chapter and scene prompts for all batches are written in parallel;
   each prompt goes straight to the image model (ElevenLabs Nano Banana 2, about 1 to 2 s) and each page is saved the moment it is ready.
   The reader polls and fades images in page by page.

Without a working image provider the app still works; pages keep the generated palette artwork.

Generated images and videos are downloaded into `backend/media/` and served from `/media`,
because ElevenLabs result links expire after about an hour.

## Page videos

Paid users can hover a page illustration and press **Animate**. The illustration becomes the start
frame of a short silent Veo 3.1 Fast clip (`VIDEO_DURATION_SECS`, 4/6/8) that loops on the page
while the narration plays. Video jobs take a minute or more and cost noticeably more than images.

The ElevenLabs Image & Video API needs an ElevenLabs **Pro plan or above**, and the API key needs the
**Image & Video** (or Flows) permission.

## Eleven v4 note

`eleven_v4` uses only Stability and Similarity; the Voice studio hides Style, Speed and Speaker boost
while it is the narration model. Set `ELEVENLABS_TTS_MODEL=eleven_multilingual_v2` (or another older
model) to get those controls back.

## Run locally

```bash
# backend
cd backend
python -m venv .venv && .venv/Scripts/activate   # or source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env                              # fill in keys
uvicorn app.main:app --reload --port 8000

# frontend
cd frontend
npm install
cp .env.example .env                              # VITE_GOOGLE_CLIENT_ID
npm run dev                                       # http://localhost:5173
```

## Keys to fill in

| What | Where |
| --- | --- |
| Google OAuth Web client ID (add `http://localhost:5173` as an authorized JS origin) | `GOOGLE_CLIENT_ID`, `VITE_GOOGLE_CLIENT_ID` |
| GLM (or any LiteLLM model) | `LLM_MODEL`, `LLM_API_BASE`, `LLM_API_KEY` |
| fal.ai | `FAL_KEY` |
| ElevenLabs | `ELEVENLABS_API_KEY` |
| Stripe package (one price) | `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_MODE`, `STRIPE_WEBHOOK_SECRET` |

Stripe webhook locally: `stripe listen --forward-to localhost:8000/api/billing/webhook`
(events used: `checkout.session.completed`, `customer.subscription.deleted`).

## Free vs paid

Free: `FREE_BOOK_LIMIT` books, narration of the first `FREE_AUDIO_PAGES` pages of each book, library voices.
Paid package: unlimited books and narration, voice cloning and voice design.
