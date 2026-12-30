// Prerenders the public, indexable pages after `vite build`, so crawlers get real HTML.
// For each blog page it writes dist/<path>/index.html: the built app shell with the
// page's title, description, canonical, Open Graph tags and JSON-LD, and the article
// itself inside #root (React replaces it on load). Also writes sitemap.xml and robots.txt.
// Run: node scripts/build-seo.mjs (part of `npm run build`).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = "https://magicreader.io";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const posts = JSON.parse(readFileSync(join(root, "src/content/blogPosts.json"), "utf8"));
const featured = JSON.parse(readFileSync(join(root, "src/featured.json"), "utf8")).books;
const shell = readFileSync(join(dist, "index.html"), "utf8");

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const plain = (s) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
const rich = (s) => {
  let out = "";
  let last = 0;
  for (const m of s.matchAll(/\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    out += esc(s.slice(last, m.index));
    const external = !m[2].startsWith("/");
    out += `<a href="${esc(m[2])}"${external ? ' rel="noopener"' : ""}>${esc(m[1])}</a>`;
    last = m.index + m[0].length;
  }
  return out + esc(s.slice(last));
};

function page({ path, title, description, body, jsonLd, type = "website" }) {
  const url = `${SITE}${path}`;
  const head = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="${type}" />`,
    `<meta property="og:site_name" content="Magicreader" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${SITE}/og.png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:image" content="${SITE}/og.png" />`,
    ...jsonLd.map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`),
  ].join("\n    ");
  // the shell's own description is the home page's; each page gets its own
  let html = shell.replace(/<meta (?:name="description"|property="og:[^"]*"|name="twitter:[^"]*")[^>]*>\s*/g, "").replace(/<title>[\s\S]*?<\/title>/, () => head);
  html = html.replace('<div id="root"></div>', `<div id="root">${body}</div>`);
  const file = join(dist, path, "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

const date = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

// /blog
page({
  path: "/blog",
  title: "Magicreader Blog · Audiobooks, read aloud and illustrated books",
  description:
    "Guides to turning PDFs and manuscripts into audiobooks, reading aloud on any device, immersive reading and illustrated, narrated storybooks.",
  body: `<main><h1>Books you can hear and see</h1><ul>${posts
    .map((p) => `<li><a href="/blog/${p.slug}"><h2>${esc(p.title)}</h2></a><p>${esc(p.description)}</p></li>`)
    .join("")}</ul></main>`,
  jsonLd: [{ "@context": "https://schema.org", "@type": "Blog", name: "Magicreader Blog", url: `${SITE}/blog` }],
});

// /blog/<slug>
for (const p of posts) {
  const url = `${SITE}/blog/${p.slug}`;
  const sections = p.sections
    .map((s) => {
      let h = `<section><h2>${esc(s.heading)}</h2>${s.paragraphs.map((x) => `<p>${rich(x)}</p>`).join("")}`;
      if (s.bullets) h += `<ul>${s.bullets.map((b) => `<li>${rich(b)}</li>`).join("")}</ul>`;
      if (s.ctaPath && s.ctaLabel) h += `<p><a href="${esc(s.ctaPath)}">${esc(s.ctaLabel)}</a></p>`;
      return h + "</section>";
    })
    .join("");
  const faq = p.faq.length
    ? `<section><h2>Questions</h2><dl>${p.faq.map((f) => `<dt>${esc(f.q)}</dt><dd>${rich(f.a)}</dd>`).join("")}</dl></section>`
    : "";
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: p.title,
      description: p.description,
      datePublished: p.publishedAt,
      dateModified: p.publishedAt,
      mainEntityOfPage: url,
      url,
      author: { "@type": "Organization", name: "Magicreader", url: SITE },
      publisher: { "@type": "Organization", name: "Magicreader", url: SITE },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Blog", item: `${SITE}/blog` },
        { "@type": "ListItem", position: 2, name: p.title, item: url },
      ],
    },
  ];
  if (p.faq.length)
    jsonLd.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: p.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: plain(f.a) } })),
    });
  page({
    path: `/blog/${p.slug}`,
    type: "article",
    title: `${p.metaTitle} · Magicreader`,
    description: p.description,
    body: `<article><p><a href="/blog">All posts</a></p><h1>${esc(p.title)}</h1><p>${date(p.publishedAt)} · ${p.readMinutes} min read</p><p>${rich(
      p.intro,
    )}</p>${sections}${faq}</article>`,
    jsonLd,
  });
}

// /privacy and /terms: the full text renders in the app; crawlers get the title, description and a pointer
for (const [path, title, description] of [
  ["/privacy", "Privacy policy", "How Magicreader collects, uses and protects your information."],
  ["/terms", "Terms of service", "The terms that apply when you use Magicreader."],
]) {
  page({ path, title: `${title} · Magicreader`, description, body: `<main><h1>${title}</h1><p>${description}</p></main>`, jsonLd: [] });
}

// sitemap.xml and robots.txt
const urls = [
  { loc: "/", lastmod: null },
  { loc: "/explore", lastmod: null },
  ...featured.map((b) => ({ loc: `/explore/${b.slug}`, lastmod: null })),
  { loc: "/blog", lastmod: posts[0]?.publishedAt ?? null },
  ...posts.map((p) => ({ loc: `/blog/${p.slug}`, lastmod: p.publishedAt })),
  { loc: "/privacy", lastmod: null },
  { loc: "/terms", lastmod: null },
];
writeFileSync(
  join(dist, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${SITE}${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ""}</url>`)
    .join("\n")}\n</urlset>\n`,
);
writeFileSync(
  join(dist, "robots.txt"),
  `User-agent: *\nAllow: /\nDisallow: /library\nDisallow: /book/\nDisallow: /voice\nDisallow: /s/\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`,
);
console.log(`prerendered ${posts.length + 1} blog pages, ${urls.length} urls in sitemap.xml`);
