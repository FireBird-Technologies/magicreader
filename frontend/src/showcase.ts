/**
 * The sample book on the landing page. Its illustrations and narration were made once
 * with the app's own pipeline (ElevenLabs images + Eleven v4 narration) and are served
 * from /public/showcase. Regenerate with: backend/.venv python backend/scripts/make_showcase.py
 */
import data from "./showcase.json";

export type ShowcasePage = { chapter: string; text: string; image: string; audio: string; prompt: string };

export const SHOWCASE_BOOK: { title: string; narrator: string; pages: ShowcasePage[] } = data;
export const SHOWCASE_COVERS: { title: string; image: string; prompt: string }[] = data.covers;
