import { Mic, Phone } from "lucide-react";
import type { ReactNode } from "react";
import { Header } from "../components/Header";
import { Link } from "../router";

const ME = "https://huzaifah-dev.vercel.app";

const h2 = "display text-balance text-[clamp(2.25rem,4.6vw,4.75rem)]";

// What an agent leaves behind after its calls. Made up, and labelled so on the page.
const LEADS = [
  ["Anna Keller", "Wants an offer", "Call back Thursday, 15:00"],
  ["Jonas Weber", "Voicemail", "Try again tomorrow"],
  ["Mira Hoffmann", "Booked", "Monday, 10:30"],
  ["Paul Richter", "Not interested", "Don't call again"],
] as const;

function Part({ title, text, tools, link, children, flip, tone = "" }: { title: string; text: string; tools: string; link?: ReactNode; children: ReactNode; flip?: boolean; tone?: string }) {
  return (
    <section className={`gutter grid items-center gap-x-16 gap-y-10 py-16 wide:py-24 ${flip ? "wide:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]" : "wide:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"} ${tone}`}>
      <div className={flip ? "wide:order-2" : ""}>
        <h2 className={h2}>{title}</h2>
        <p className="mt-6 max-w-[30rem] text-[1.125rem] leading-relaxed">{text}</p>
        <p className="mt-4 max-w-[30rem] leading-relaxed text-muted">{tools}</p>
        {link && <p className="mt-6">{link}</p>}
      </div>
      {children}
    </section>
  );
}

const Shot = ({ src, alt }: { src: string; alt: string }) => (
  <img src={src} alt={alt} width={1600} height={800} loading="lazy" className="h-auto w-full rounded-lg border border-line" />
);
const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="text-link">
    {children}
  </a>
);

export function Build() {
  return (
    <div className="min-h-svh">
      <Header />
      <main>
        <div className="gutter flex flex-wrap items-end justify-between gap-x-12 gap-y-5 pt-6 pb-12 wide:pt-12 wide:pb-14">
          <h1 className="display max-w-[13ch] text-balance text-[clamp(2.75rem,6.4vw,6.5rem)]">What I can build for you</h1>
          <p className="max-w-[26rem] text-[1.125rem] leading-relaxed text-muted">I'm Huzaifah, an AI engineer. Voice agents are my specialty.</p>
        </div>

        <div className="grid lg:grid-cols-2">
          <section className="gutter flex flex-col items-start bg-pink py-12 text-white wide:py-16">
            <h2 className={h2}>Voice agents for your website</h2>
            <p className="mt-6 mb-10 max-w-[28rem] text-[1.125rem] leading-relaxed">Visitors ask out loud and get an answer from your own information.</p>
            <a href={`${ME}/voice`} className="action mt-auto bg-ink text-white">
              <Mic className="size-5" /> Talk to mine
            </a>
          </section>
          <section className="gutter flex flex-col items-start bg-stage py-12 text-pale wide:py-16">
            <h2 className={h2}>AI that makes phone calls</h2>
            <p className="mt-6 mb-10 max-w-[28rem] text-[1.125rem] leading-relaxed text-dim">It follows your script, books callbacks and knows a person from a voicemail.</p>
            <Link href="/" className="action mt-auto bg-pale text-ink">
              <Phone className="size-5" /> Try a call
            </Link>
          </section>
        </div>

        <Part title="CRM and backend" text="Leads, call results and next steps in one place, saved by the agent after each call." tools="Python, FastAPI, PostgreSQL, Redis, Next.js, AWS">
          <figure>
            <table className="w-full overflow-hidden rounded-lg bg-surface text-left text-[0.9375rem] sm:text-[1.0625rem]">
              <thead className="text-muted">
                <tr>
                  {["Lead", "Result", "Next step"].map((name) => (
                    <th key={name} scope="col" className="px-3.5 pt-5 pb-3 font-medium sm:px-6">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {LEADS.map(([name, result, next]) => (
                  <tr key={name} className="border-t border-line align-top">
                    <td className="px-3.5 py-4 font-semibold sm:px-6">{name}</td>
                    <td className="px-3.5 py-4 sm:px-6">{result}</td>
                    <td className="px-3.5 py-4 sm:px-6">{next}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <figcaption className="mt-3 text-[0.875rem] text-muted">Example with invented names.</figcaption>
          </figure>
        </Part>

        <Part
          flip
          tone="bg-sunk"
          title="AI agents"
          text="Agents that work with your tools and documents, and show the source of each answer."
          tools="Tool calling, MCP, RAG, LangGraph, pgvector"
          link={<Out href="https://github.com/Sa1f27/GraphRAG">Graph RAG on GitHub</Out>}
        >
          <Shot src="/work/graph-rag-answer.webp" alt="Graph RAG, one of my projects: a medical question, a cited answer and the articles it came from" />
        </Part>

        <Part
          title="Machine learning"
          text="Models trained on your data, tested before release and monitored after it."
          tools="LightGBM, MLflow, Dagster, Docker, Grafana"
          link={<Out href="https://github.com/Sa1f27/predictive-maintenance-mlops">Predictive maintenance on GitHub</Out>}
        >
          <Shot src="/work/predmaint-models.webp" alt="Predictive maintenance, one of my projects: the model in use, its challenger and the drift monitoring" />
        </Part>

        <section className="gutter flex flex-wrap items-end justify-between gap-x-12 gap-y-9 bg-stage py-16 text-pale wide:py-24">
          <h2 className={`${h2} max-w-[14ch]`}>Tell me what you need</h2>
          <div className="flex flex-wrap items-center gap-x-7 gap-y-4">
            <a href={`${ME}/contact`} className="action bg-pink text-white">
              Contact me
            </a>
            <a href={`${ME}/projects`} className="text-link py-2">
              See my projects
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
