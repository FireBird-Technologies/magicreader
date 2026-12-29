import { useEffect } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link, Navigate, useParams } from "react-router-dom";
import { SITE_URL, blogPosts, formatDate, plainText, postBySlug, splitLinks } from "../content/blog";

/** Sets the page title, description and canonical while a blog page is open. */
function useMeta(title: string, description: string, path: string) {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = title;
    const desc = upsert('meta[name="description"]', () => Object.assign(document.createElement("meta"), { name: "description" }));
    const prevDesc = desc.getAttribute("content");
    desc.setAttribute("content", description);
    const canon = upsert('link[rel="canonical"]', () => Object.assign(document.createElement("link"), { rel: "canonical" }));
    canon.setAttribute("href", `${SITE_URL}${path}`);
    return () => {
      document.title = prevTitle;
      if (prevDesc === null) desc.remove();
      else desc.setAttribute("content", prevDesc);
      canon.remove();
    };
  }, [title, description, path]);
}

function upsert(selector: string, make: () => HTMLElement) {
  let el = document.head.querySelector(selector) as HTMLElement | null;
  if (!el) {
    el = make();
    document.head.appendChild(el);
  }
  return el;
}

function Rich({ text }: { text: string }) {
  return (
    <>
      {splitLinks(text).map((part, i) =>
        "text" in part ? (
          <span key={i}>{part.text}</span>
        ) : part.href.startsWith("/") ? (
          <Link key={i} to={part.href} className="text-sun underline decoration-sun/40 underline-offset-4 hover:decoration-sun">
            {part.label}
          </Link>
        ) : (
          <a key={i} href={part.href} target="_blank" rel="noopener" className="text-sun underline decoration-sun/40 underline-offset-4 hover:decoration-sun">
            {part.label}
          </a>
        ),
      )}
    </>
  );
}

function Cta({ to, label }: { to: string; label: string }) {
  return to.startsWith("/") ? (
    <Link to={to} className="btn-primary mt-6 inline-flex">
      {label} <ArrowRight size={15} />
    </Link>
  ) : (
    <a href={to} target="_blank" rel="noopener" className="btn-primary mt-6 inline-flex">
      {label} <ArrowRight size={15} />
    </a>
  );
}

/** /blog: every post, newest first. */
export default function BlogIndex() {
  useMeta(
    "Magicreader Blog · Audiobooks, read aloud and illustrated books",
    "Guides to turning PDFs and manuscripts into audiobooks, reading aloud on any device, immersive reading and illustrated, narrated storybooks.",
    "/blog",
  );
  return (
    <div className="mx-auto max-w-4xl px-4 pb-24 pt-12">
      <div className="rise">
        <span className="eyebrow">The blog</span>
        <h1 className="mt-3 text-4xl font-semibold tracking-[-0.03em] sm:text-5xl">Books you can hear and see</h1>
        <p className="mt-3 max-w-xl text-muted">
          Guides to audiobooks, reading aloud and turning your own writing into an illustrated, narrated book.
        </p>
      </div>
      <ul className="mt-12 space-y-4">
        {blogPosts.map((p, i) => (
          <li key={p.slug} className="rise" style={{ ["--d" as string]: `${i * 70}ms` }}>
            <Link to={`/blog/${p.slug}`} className="glass group block rounded-rounded border border-line/10 p-6 transition hover:border-sun/40">
              <span className="eyebrow">
                {formatDate(p.publishedAt)} · {p.readMinutes} min read
              </span>
              <h2 className="mt-2 text-xl font-semibold tracking-[-0.02em] group-hover:text-sun">{p.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">{p.description}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** /blog/:slug: one post. */
export function BlogPostPage() {
  const { slug = "" } = useParams();
  const post = postBySlug(slug);
  useMeta(post ? `${post.metaTitle} · Magicreader` : "Magicreader", post?.description ?? "", `/blog/${slug}`);
  if (!post) return <Navigate to="/blog" replace />;
  const more = blogPosts.filter((p) => p.slug !== post.slug).slice(0, 3);

  return (
    <article className="mx-auto max-w-3xl px-4 pb-24 pt-10">
      <Link to="/blog" className="eyebrow inline-flex items-center gap-1.5 hover:text-ink">
        <ArrowLeft size={12} /> All posts
      </Link>
      <header className="rise mt-6">
        <span className="eyebrow">
          {formatDate(post.publishedAt)} · {post.readMinutes} min read
        </span>
        <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-[-0.03em] sm:text-5xl">{post.title}</h1>
        <p className="mt-5 font-serif text-lg leading-relaxed text-ink/85">{post.intro}</p>
      </header>

      <div className="mt-10 space-y-12 font-serif text-[17px] leading-[1.75] text-ink/85">
        {post.sections.map((s) => (
          <section key={s.heading}>
            <h2 className="font-sans text-2xl font-semibold tracking-[-0.02em] text-ink">{s.heading}</h2>
            {s.paragraphs.map((para, i) => (
              <p key={i} className="mt-4">
                <Rich text={para} />
              </p>
            ))}
            {s.bullets && (
              <ul className="mt-4 list-disc space-y-2 pl-6 marker:text-sun">
                {s.bullets.map((b, i) => (
                  <li key={i}>
                    <Rich text={b} />
                  </li>
                ))}
              </ul>
            )}
            {s.ctaPath && s.ctaLabel && <Cta to={s.ctaPath} label={s.ctaLabel} />}
          </section>
        ))}

        {post.faq.length > 0 && (
          <section>
            <h2 className="font-sans text-2xl font-semibold tracking-[-0.02em] text-ink">Questions</h2>
            <dl className="mt-4 space-y-6">
              {post.faq.map((f) => (
                <div key={f.q}>
                  <dt className="font-sans font-semibold text-ink">{f.q}</dt>
                  <dd className="mt-1">
                    <Rich text={f.a} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>

      <aside className="mt-20 border-t border-line/10 pt-10">
        <span className="eyebrow">Keep reading</span>
        <ul className="mt-4 grid gap-4 sm:grid-cols-3">
          {more.map((p) => (
            <li key={p.slug}>
              <Link to={`/blog/${p.slug}`} className="glass block h-full rounded-rounded border border-line/10 p-4 text-sm transition hover:border-sun/40">
                <span className="font-semibold">{p.title}</span>
                <span className="mt-2 block text-xs text-muted">{plainText(p.description).slice(0, 110)}...</span>
              </Link>
            </li>
          ))}
        </ul>
      </aside>
    </article>
  );
}
