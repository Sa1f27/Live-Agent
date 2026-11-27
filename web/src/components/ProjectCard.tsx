import { ArrowUpRight } from "lucide-react";

export type Card = { slug: string; title: string; summary: string; image: string; links: Record<string, string> };

// The project the agent is talking about, opened by its show_project call.
export function ProjectCard({ card }: { card: Card }) {
  return (
    <article className="arrive overflow-hidden rounded-3xl border border-line bg-surface">
      <div className="aspect-[2/1] bg-sunk">
        <img src={card.image} alt={`${card.title} screenshot`} className="h-full w-full object-cover object-top" />
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4 p-6">
        <div className="min-w-0">
          <p className="text-sm font-medium text-pink">On screen</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">{card.title}</h2>
          <p className="mt-1.5 max-w-xl text-[15px] leading-relaxed text-muted">{card.summary}</p>
        </div>
        <div className="flex gap-2">
          {Object.entries(card.links).map(([label, href]) => (
            <a
              key={label}
              href={href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-line px-4 py-2 text-sm font-medium transition-colors hover:bg-sunk"
            >
              {label} <ArrowUpRight className="size-3.5" />
            </a>
          ))}
        </div>
      </div>
    </article>
  );
}
