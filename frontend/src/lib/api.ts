const TOKEN_KEY = "bookreader_token";

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = tokenStore.get();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(`/api${path}`, { ...init, headers });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      message = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      /* not JSON */
    }
    if (res.status === 401) {
      tokenStore.clear();
      window.dispatchEvent(new Event("bookreader:logout"));
    }
    throw new ApiError(res.status, message);
  }
  return res;
}

export const api = {
  get: async <T>(path: string) => (await request(path)).json() as Promise<T>,
  post: async <T>(path: string, body?: unknown) =>
    (await request(path, {
      method: "POST",
      body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
    })).json() as Promise<T>,
  put: async <T>(path: string, body: unknown) =>
    (await request(path, { method: "PUT", body: JSON.stringify(body) })).json() as Promise<T>,
  del: async <T>(path: string) => (await request(path, { method: "DELETE" })).json() as Promise<T>,
  blob: async (path: string, init?: RequestInit) => (await request(path, init)).blob(),
};

export type User = {
  id: number;
  email: string;
  name: string;
  picture: string;
  is_pro: boolean;
  testing: boolean;
  survey_done: boolean;
  voice: { voice_id: string; name: string; model: string };
  limits: { free_book_limit: number; free_audio_pages: number };
};

export type BookPage = {
  index: number;
  chapter_index: number;
  chapter_title: string;
  text: string;
  image_url: string | null;
  image_status: "pending" | "ready" | "failed" | "skipped";
  scene_prompt: string;
  video_url: string | null;
  video_status: "none" | "pending" | "ready" | "failed";
};

export type BookSummary = {
  id: string;
  title: string;
  status: "illustrating" | "ready" | "failed";
  palette: string[];
  art_style: string;
  chapters: string[];
  page_count: number;
  illustrated: number;
  cover_url: string | null;
  created_at: string;
  theme?: string;
  music_url?: string | null;
  music_status?: "none" | "pending" | "ready" | "failed";
};

export type Book = BookSummary & {
  pages: BookPage[];
  share_token?: string | null;
  export_video?: { status: "none" | "pending" | "ready" | "failed"; url: string | null; progress: number };
};

export type VoiceSettings = {
  stability: number;
  similarity_boost: number;
  style: number;
  speed: number;
  use_speaker_boost: boolean;
};

export type PremadeVoice = { voice_id: string; name: string; preview_url: string | null; description: string };
export type HouseVoice = {
  slug?: string;
  voice_id: string;
  name: string;
  tagline: string;
  preview_url: string;
  portrait?: string;
  persona?: string;
  traits?: string[];
  best_for?: string[];
};
export type MyVoice = { voice_id: string; name: string; kind: "cloned" | "designed" };
export type VoiceLibrary = {
  selected_voice_id: string;
  tts_model: string;
  full_settings: boolean;
  settings: VoiceSettings;
  house: HouseVoice[];
  premade: PremadeVoice[];
  mine: MyVoice[];
};

export async function startCheckout() {
  const { url } = await api.post<{ url: string }>("/billing/checkout");
  window.location.href = url;
}
