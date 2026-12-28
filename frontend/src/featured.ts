/**
 * The public Library: illustrated, narrated books anyone can open. Made once with the
 * app's own pipeline; regenerate with backend/scripts/make_featured.py.
 */
import data from "./featured.json";
import type { Book } from "./lib/api";

export type FeaturedPage = { chapter: string; text: string; prompt: string; image: string; audio: string; words?: number[][] };
export type FeaturedBook = {
  slug: string;
  title: string;
  narrator: string; // a house narrator's slug
  theme: string;
  music: string;
  cover: string;
  pages: FeaturedPage[];
};

export const FEATURED: FeaturedBook[] = data.books;
export const featuredBySlug = (slug: string) => FEATURED.find((b) => b.slug === slug);

/** A featured book in the shape the reader uses for every book. */
export function toBook(b: FeaturedBook): Book {
  const chapters = [...new Set(b.pages.map((p) => p.chapter))];
  return {
    id: 0, // read-only and never sent to the API; the slug identifies it
    title: b.title,
    status: "ready",
    palette: [],
    art_style: "",
    theme: b.theme,
    chapters,
    page_count: b.pages.length,
    illustrated: b.pages.length,
    cover_url: b.cover,
    created_at: "",
    music_url: b.music,
    music_status: "ready",
    pages: b.pages.map((p, index) => ({
      index,
      chapter_index: chapters.indexOf(p.chapter),
      chapter_title: p.chapter,
      text: p.text,
      image_url: p.image,
      image_status: "ready",
      scene_prompt: p.prompt,
      video_url: null,
      video_status: "none",
    })),
  };
}
