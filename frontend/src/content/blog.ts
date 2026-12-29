import data from "./blogPosts.json";

/** The blog. Posts live in blogPosts.json, newest first, so the prerender script
 *  (scripts/build-seo.mjs) can read the same content with plain Node.
 *  House rule: no em dashes in post copy.
 *  Paragraphs, bullets and answers accept inline links as [text](/path) or [text](https://...). */

export const SITE_URL = "https://magicreader.io";

export type BlogSection = {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  ctaPath?: string;
  ctaLabel?: string;
};

export type BlogPost = {
  slug: string;
  title: string;
  metaTitle: string;
  description: string;
  keyword: string;
  publishedAt: string;
  readMinutes: number;
  intro: string;
  sections: BlogSection[];
  faq: { q: string; a: string }[];
};

export const blogPosts: BlogPost[] = data;

export const postBySlug = (slug: string) => blogPosts.find((p) => p.slug === slug);

export const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

/** Splits text into plain runs and [label](href) links. */
export function splitLinks(text: string): ({ text: string } | { label: string; href: string })[] {
  const out: ({ text: string } | { label: string; href: string })[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push({ text: text.slice(last, m.index) });
    out.push({ label: m[1], href: m[2] });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export const plainText = (text: string) => text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
