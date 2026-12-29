<div align="center">

# Magicreader

**Every page, painted. Every word, spoken.**

Upload a document and read it as an illustrated, narrated book: every page gets its own painting,
a narrator with a personality reads it aloud word by word, and a music theme composed for the book plays underneath.

![The Magicreader reader: a painted page with the words written over it](docs/images/reader.jpg)

</div>

## What it does

- **Any document becomes a book.** Upload a PDF, DOCX, TXT or Markdown file. It is split into chapters and pages, with running headers, footers and page numbers removed from PDFs.
- **You choose the pages.** Before anything is painted, skip pages, trim to a range on a timeline of the whole document, or summarize long documents at three levels: *Light* keeps every page as a scene, *Medium* keeps the key scenes, *Strong* keeps just the story.
- **A look that fits the story.** The book's theme is read from its text to suggest an art style and palette, or you can pick one of nine looks (starry night oil, storybook watercolour, film still, pen and ink and more) or describe your own.
- **Narrators with character.** Four original narrators, each with a portrait, a persona and a sample, plus the ElevenLabs voice library. You can also clone or design your own voice.
- **Reading that feels alive.** Words light up in ink as they are spoken, pages turn by themselves, the pace follows the tone of the text, and some pages become short animated scenes.
- **Made for listening.** The next pages and the next book load while you listen, so there is no buffering. Speed, sleep timer, autoplay and a music volume relative to the voice are all in the reader.
- **Layouts to choose from.** Picture and words side by side, words on a floating page, or written straight onto the painting, with an adjustable backdrop.
- **Take it with you.** Download the whole book, one chapter or picked scenes as EPUB, PDF or an MP4 film, or share a read-only link.
- **A public library.** Featured books anyone can open, each read by one of the narrators.

## A tour

### Making a book

You make a book one choice at a time: which pages, how it looks, and who reads it.

| Pages | Look | Narrator |
| --- | --- | --- |
| ![Choosing which pages to keep, with a timeline and summary levels](docs/images/setup-pages.jpg) | ![Choosing an art style, with one suggested from the text](docs/images/setup-look.jpg) | ![Choosing a narrator from portrait cards](docs/images/setup-narrator.jpg) |

### Reading

The reader keeps the contents on the side and the player, music and settings below the book.

![Narration, music and text settings below the book](docs/images/reader-panels.jpg)

### Your shelf and the Library

| Your books | The Library |
| --- | --- |
| ![The bookshelf of your own books](docs/images/library.jpg) | ![Featured books anyone can read](docs/images/explore.jpg) |

![The landing page, a Van Gogh night sky](docs/images/landing.jpg)

## How it works

```
upload ──> parse + paginate (no LLM, opens at once) ──> setup: pages, summary, look, narrator
                                                               │
        ┌──────────────────────────────────────────────────────┘
        ▼
  summarize (optional) ──> one LLM call designs the book's style, palette and recurring characters
        │                  scene prompts are written per chapter batch, in parallel
        │                  each page is painted as soon as its prompt is ready
        │                  about a quarter of pages become short videos
        │                  a music theme is composed for the book
        └──> the first pages are narrated straight away, so the first press of play is instant
```

- If an image is declined by the image service's moderation, the scene is rewritten more gently and drawn again. If it is declined again, the page keeps its text and a placeholder.
- Generated images, videos and audio are saved locally (or to Cloudflare R2), because provider result links expire.
- Narration is cached per voice, settings and text, so a page is only ever narrated once.

## Tech stack

| | |
| --- | --- |
| **Frontend** | Vite, React 18, TypeScript, Tailwind CSS, Geist, React Router, Google sign-in |
| **Backend** | FastAPI, SQLAlchemy (SQLite by default), Pydantic settings |
| **Language model** | One model through [DSPy](https://dspy.ai) and LiteLLM (GLM on Z.ai by default, any LiteLLM model works) |
| **Voice, images, video, music** | [ElevenLabs](https://elevenlabs.io): `eleven_v4` narration with word timings, voice design and cloning, images, Veo video and music |
| **Documents and exports** | PyMuPDF, python-docx, imageio-ffmpeg (bundled ffmpeg for MP4 export) |
| **Storage** | Local `media/` folder, or Cloudflare R2 (S3 API via boto3) |
| **Billing (optional)** | Stripe Checkout |

## Run it locally

You need **Python 3.11+** and **Node 18+**.

```bash
git clone https://github.com/FireBird-Technologies/magicreader.git
cd magicreader

# backend, on http://localhost:8000
cd backend
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                 # then fill in your keys
uvicorn app.main:app --reload --port 8000

# frontend, on http://localhost:5173 (in a second terminal)
cd frontend
npm install
cp .env.example .env                 # VITE_GOOGLE_CLIENT_ID
npm run dev
```

The dev server proxies `/api` and `/media` to the backend. Set `API_URL` to point it at another port.

Set `TESTING=true` in `backend/.env` to unlock every feature for every account while you develop.

## Configuration

Everything is set in `backend/.env`. `backend/.env.example` lists every option.

| What | Variables |
| --- | --- |
| App and sign-in | `APP_URL`, `JWT_SECRET`, `GOOGLE_CLIENT_ID` (also `VITE_GOOGLE_CLIENT_ID` in `frontend/.env`) |
| Language model | `LLM_MODEL`, `LLM_API_BASE`, `LLM_API_KEY`, and token budgets for small, medium and large inputs |
| ElevenLabs | `ELEVENLABS_API_KEY` and the model for each of narration, voice design, images, video and music |
| Pages and video | `WORDS_PER_PAGE`, `MAX_PAGES`, `VIDEO_PAGE_SHARE`, `VIDEO_DURATION_SECS`, `BOOK_MUSIC` |
| Storage | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` (all five turn R2 on) |
| Billing (optional) | `STRIPE_SECRET_KEY`, `STRIPE_PRICE_ID`, `STRIPE_MODE`, `STRIPE_WEBHOOK_SECRET` |

**Google sign-in:** create an OAuth web client and add `http://localhost:5173` as an authorized JavaScript origin.

**ElevenLabs:** images and video need an account and API key with Image & Video access. The API allows a limited number of requests at once, so painting and narration are queued rather than all sent together.

**Without keys** the app still runs: you can upload, set up and read books, with generated palette art in place of paintings.

## Signing in

Readers sign in with Google, or with an email and password. A new email account is made only after the reader enters the 6-digit code sent to that address, and a forgotten password is reset the same way. Passwords are stored as Argon2id hashes, and repeated wrong guesses are slowed down. Each email has one account, which keeps the way it was made: an address that signs in with Google can't also get a password, and the other way round.

Codes are sent through Resend from `AUTH_EMAIL_FROM` (or `UPDATE_EMAIL_FROM`). On a local server with no `RESEND_API_KEY`, the code is written to the backend log instead, so you can try sign-up without an email account.

## Feedback

Readers can send a message from the Feedback button in the top bar, signed in or not. Four minutes after a book finishes, its owner is asked to rate it from 1 to 5 stars, with an optional note; each book is asked about once. Both land in the `feedback` table. To read them, run this from the `backend` folder:

```bash
python scripts/feedback.py            # the latest 50
python scripts/feedback.py --ratings  # ratings only, with the average
```

## Update emails

Product updates go out in small daily batches through [Resend](https://resend.com). Set `RESEND_API_KEY`, `UPDATE_EMAIL_FROM` and `API_URL` in `backend/.env`, then schedule one from the `backend` folder:

```bash
python scripts/new_update_email.py --subject "What's new" --body-file update.txt --preview you@example.com  # one test copy
python scripts/new_update_email.py --subject "What's new" --body-file update.txt --filter all --batch-size 50
```

Each day at `UPDATE_EMAIL_SEND_HOUR` (UTC) the backend sends the next batch to readers who have not had it yet. Every email ends with a signed unsubscribe link, and readers who use it are never emailed again.

## Project structure

```
backend/
  app/
    main.py            FastAPI app, static media
    config.py          every setting, read from .env
    models.py          users, books, pages, voices
    looks.py           the nine art styles
    narrators.json     the house narrators and their personas
    routers/           auth, books, voices, sharing, billing
    services/
      parser.py        documents into chapters and pages
      llm.py           DSPy signatures: style, scenes, summaries
      illustrator.py   painting, videos and music for a book
      elevenlabs.py    narration, images, video, music
      exports.py       EPUB, PDF and MP4
      storage.py       local media or Cloudflare R2
  scripts/             one-off generators for narrator portraits and featured books
frontend/
  src/
    pages/             landing, library, setup, preparing, reader, explore, voice studio
    components/        page layouts, player panels, music, menus, the starry sky
    lib/               API client, auth, reader preferences
docs/images/           the screenshots in this README
```

## Contributing

Issues and pull requests are welcome. Before you open a pull request:

```bash
cd frontend && npm run build      # type-checks and builds
```

Please never commit `.env` files, databases or the `media/` folder; `.gitignore` already excludes them.
