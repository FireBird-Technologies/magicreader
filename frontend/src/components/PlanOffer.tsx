import { Check } from "lucide-react";
import { useAuth } from "../lib/auth";
import { UpgradeButton } from "./Shell";

/** The two plans side by side: what the free book includes, and everything Unlimited adds. */
export function PlanOffer({ className = "" }: { className?: string }) {
  const { user } = useAuth();
  if (!user || user.is_pro || user.testing) return null;
  const { free_pages, max_pages, plan_price, plan_once } = user.limits;

  const free = [`1 illustrated book of up to ${free_pages} pages`, "Every page painted and narrated", "A music theme for the book", "EPUB and PDF downloads"];
  const unlimited = [
    "As many books as you like",
    `Up to ${max_pages} pages in each one`,
    "Living pages: scenes that move",
    "Summarize long documents into a story",
    "Design or clone your own narrator",
    "Export the whole book as an MP4 film",
  ];

  return (
    <section className={`grid gap-4 md:grid-cols-[1fr_1.4fr] ${className}`}>
      <div className="card p-6">
        <p className="eyebrow">Free</p>
        <p className="mt-3 text-3xl font-semibold tracking-tight">$0</p>
        <p className="mt-1 text-sm text-muted">To see what it can do</p>
        <List items={free} />
      </div>

      <div className="card relative overflow-hidden p-6 ring-2 ring-sun/60">
        <span className="absolute right-4 top-4 rounded-full bg-sun px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-night">Best value</span>
        <p className="eyebrow">Magicreader Unlimited</p>
        <p className="mt-3 flex items-baseline gap-2">
          <span className="text-4xl font-semibold tracking-tight">${plan_price}</span>
          <span className="text-sm text-muted">{plan_once ? "once, yours to keep" : "a month"}</span>
        </p>
        <p className="mt-1 text-sm text-muted">Everything in Free, for every document you own</p>
        <List items={unlimited} strong />
        <div className="mt-6">
          <UpgradeButton />
        </div>
      </div>
    </section>
  );
}

function List({ items, strong = false }: { items: string[]; strong?: boolean }) {
  return (
    <ul className="mt-5 space-y-2.5">
      {items.map((t) => (
        <li key={t} className="flex items-start gap-2.5 text-sm">
          <Check size={15} className={`mt-0.5 shrink-0 ${strong ? "text-sun" : "text-muted"}`} />
          {t}
        </li>
      ))}
    </ul>
  );
}
