import { Mic, Phone } from "lucide-react";
import type { ReactNode } from "react";
import { Crm } from "../components/Crm";
import { Header } from "../components/Header";
import { Link } from "../router";

const ME = "https://huzaifah-dev.vercel.app";

const h2 = "heading text-balance";

function Part({ title, text, tools, link, children, flip, tone = "" }: { title: string; text: string; tools: string; link?: ReactNode; children: ReactNode; flip?: boolean; tone?: string }) {
  return (
    <section className={`gutter grid items-center gap-x-16 gap-y-10 py-16 wide:py-24 ${flip ? "wide:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]" : "wide:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"} ${tone}`}>
      <div className={flip ? "wide:order-2" : ""}>
        <h2 className={h2}>{title}</h2>
        <p className="mt-6 max-w-[30rem] text-[1.125rem] leading-relaxed">{text}</p>
        <p className="mt-4 max-w-[30rem] leading-relaxed text-muted">{tools}</p>
        {link && <div className="mt-6">{link}</div>}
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
      <main>
        <div data-first className="first-screen">
          <Header />
          <div className="gutter pt-6 pb-10 low:pt-3 low:pb-6">
            <h1 className="title text-balance">What I can build for you</h1>
            <p className="mt-5 text-[1.125rem] leading-relaxed text-muted low:mt-3">I'm Huzaifah, an AI engineer. I've built voice agents that run at scale: 50,000+ leads dialed a day, 100+ calls at the same time.</p>
        </div>

        <div className="grid flex-1 lg:grid-cols-2">
          <section className="gutter flex flex-col items-start justify-center bg-pink py-12 text-white low:py-7">
            <h2 className={h2}>Voice agents for your website</h2>
            <p className="mt-6 mb-10 max-w-[28rem] low:mt-4 low:mb-6 text-[1.125rem] leading-relaxed">Visitors ask out loud and get an answer from your own information.</p>
            <a href={`${ME}/voice`} className="action bg-ink text-white">
              <Mic className="size-5" /> Talk to mine
            </a>
          </section>
          <section className="gutter flex flex-col items-start justify-center bg-stage py-12 text-pale low:py-7">
            <h2 className={h2}>AI that makes phone calls</h2>
            <p className="mt-6 mb-10 max-w-[28rem] low:mt-4 low:mb-6 text-[1.125rem] leading-relaxed text-dim">It follows your script, books callbacks and knows a person from a voicemail.</p>
            <Link href="/" className="action bg-pale text-ink">
              <Phone className="size-5" /> Try a call
            </Link>
          </section>
        </div>
        </div>

        <Part
          title="A CRM that makes the calls"
          text="An AI agent phones your leads, has the whole conversation and books the next step. It can also answer in a chat."
          tools="Python, FastAPI, PostgreSQL, Redis, Next.js, AWS"
          link={
            <a href={`${ME}/contact`} className="action bg-ink text-white">
              Tell me your idea
            </a>
          }
        >
          <Crm />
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
