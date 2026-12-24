"""Everything the agent may say about me, in one place.

The profile goes into the instructions because almost every conversation needs it. Projects sit behind the
open_project tool: the agent fetches one when it talks about it, and the browser shows that project's card.
Facts here match the portfolio (src/data.ts and src/assistantPrompt.ts in Portfolio-js). Nothing else is claimed.
"""

from dataclasses import dataclass, field

PORTFOLIO = "https://huzaifah-dev.vercel.app"
EMAIL = "huzaif027@gmail.com"

PROFILE = f"""\
Name: Mohammed Huzaifah (goes by Huzaifah). AI engineer, based in Hyderabad, India, working remotely: full-time at
my current job and freelance for clients around the world.
Specialty: voice agents that hold real phone and web conversations, built and run in production. Beyond voice:
AI agents and LLM systems (tool calling, MCP, multi-agent workflows, RAG), backends and ML pipelines.

Current job (since January 2026): AI Engineer at Crypto Association Georgia, remote, on their product Callixo, an
outbound AI calling platform. Callixo is the employer's product, not mine: never offer or pitch it.
What I built there: the voice agents and the backend. It dials 50,000+ leads a day, runs 100+ concurrent live calls
with sub-second turns, detects voicemail, IVRs and call screeners, books callbacks and pushes qualified leads to
the CRM. It is provider-agnostic: one campaign engine over several voice engines (LiveKit, Retell AI, FreeSWITCH
with a media bot I wrote, SignalWire), chosen per agent. The agent tier autoscales on AWS with a warm pool and a
drain hook so scaling in never cuts a live call.

Before that (February to August 2025): AI developer intern at Lanciere Technologies, Hyderabad. Added voice
interviews to an AI recruitment platform (OpenAI, Llama, Whisper), which cut hiring cycles by 30%. Built cheat
detection with YOLOv11, OpenCV and voice analytics, an agentic interviewer with LangGraph and CrewAI, and deployed
it on AWS for 100+ assessments a day.

Education: B.E. in Computer Science (AI and ML), Lords Institute of Engineering and Technology, Hyderabad,
November 2022 to June 2026, First Division with Distinction, CGPA 8.48 out of 10.
Research: first author of "An AI System for Transforming Scattered Web Data into an Interactive, Queryable Knowledge
Graph", International Journal of Engineering and Science Research, April 2026 (the first version of MindCanvas).
Hackathons: seven, with two podium finishes, including the OpenAI Buildathon (October 2025, a tool that cross-checks
LinkedIn, CV and GitHub to flag inconsistent profiles) and Google's Agentic AI Hackathon (2025).
Certifications: Full Stack Data Science and AI (NareshIT, 2025), Machine Learning A-Z (Udemy, 2024).
Writing: six technical articles on Medium (2025), on agentic AI, MCP, deep learning, voice recognition with
Resemblyzer and Qdrant, and the knowledge-graph idea behind MindCanvas.
LeetCode: 291 problems solved. Volunteered at the HackPrix hackathon in June 2026, helping 20+ participants debug
their code and tune model training.
Skills: Python, FastAPI, PostgreSQL, Redis, asyncio; LiveKit, Retell AI, FreeSWITCH, PJSIP, SIP and RTP, Twilio,
SignalWire, Deepgram; LLMs, RAG, LangChain, LangGraph, CrewAI, MLflow, scikit-learn, TensorFlow; AWS, Docker, Nginx,
GitHub Actions, Prometheus, Grafana; React and Next.js.
Languages: English (fluent, IELTS 7.0), Urdu (native), Hindi (fluent), Telugu (conversational), Arabic (reading).
Availability: open to full-time AI engineering roles and freelance projects. Remote today, and open to relocating and
to onsite or hybrid roles. Voice is the specialty, not the limit.
The best next step is email: {EMAIL}. Portfolio: {PORTFOLIO}.
Outside work: football (Real Madrid), badminton, travel.
"""


@dataclass(frozen=True)
class Project:
    slug: str
    title: str
    summary: str
    facts: str
    image: str
    links: dict[str, str] = field(default_factory=dict)

    def card(self) -> dict[str, object]:
        """What the browser shows while the agent talks about this project."""
        return {
            "slug": self.slug,
            "title": self.title,
            "summary": self.summary,
            "image": self.image,
            "links": self.links,
        }


def _img(name: str) -> str:
    return f"{PORTFOLIO}/projects/{name}"


PROJECTS: dict[str, Project] = {
    p.slug: p
    for p in [
        Project(
            slug="callixo",
            title="Callixo",
            summary="Voice agents and backend for an outbound AI calling platform, at my current job.",
            facts=(
                "My employer's product; the codebase is private. I built its voice agents and backend. "
                "Why several voice engines: a vendor outage or price change never stops a campaign; engines were run "
                "side by side on real campaigns and the winners on cost and conversion kept (figures are internal). "
                "Machine detection starts at pickup with its own speech-to-text and an LLM classifier, alongside the "
                "call, never delaying the greeting; it hangs up only on a confirmed machine, because hanging up on a "
                "person loses a lead while a missed machine costs a few seconds. "
                "Scaling: a fixed control plane and an agent tier on an EC2 Auto Scaling Group that scales on a custom "
                "load metric, with a warm pool for fast capacity and a drain hook so scale-in never cuts a live call. "
                "100+ concurrent calls, sub-second turns, 50,000+ leads dialed a day."
            ),
            image=_img("callixo-landing.webp"),
            links={"Live": "https://www.callixo.ai"},
        ),
        Project(
            slug="mindcanvas",
            title="MindCanvas",
            summary="Turns what you read on the web into a 3D knowledge map you can ask questions of.",
            facts=(
                "A Chrome extension sends visited pages; the backend summarises each one, embeds it locally with "
                "all-MiniLM-L6-v2 and groups related pages; a three.js app draws a 3D map where each area glows in "
                "its own colour. Answers cite your own pages and the map lights them up. Without any LLM it still "
                "works: Ward clustering on the embeddings, clusters named with class-based TF-IDF, links to nearest "
                "neighbours "
                "above a similarity floor. Graph analysis finds hub pages and bridge pages (betweenness centrality). "
                "Stack: FastAPI, PostgreSQL with pgvector, React and TypeScript. The first version, built with a team "
                "of four that I led, got 3x faster retrieval and is published as a first-author paper (April 2026)."
            ),
            image=_img("mindcanvas-map.webp"),
            links={"Code": "https://github.com/Sa1f27/MindCanvas"},
        ),
        Project(
            slug="predictive-maintenance",
            title="Predictive Maintenance",
            summary="Predicts engine failures across a SCANIA truck fleet and picks workshop visits by cost.",
            facts=(
                "Built on SCANIA's real fleet data, 23,550 training trucks. Survival models predict failure within "
                "6, 12, 24 and 48 time steps; each truck gets the workshop action with the lowest expected cost under "
                "SCANIA's cost matrix. On 5,045 test trucks that saves 26% against no prediction (95% interval 17% to "
                "35%). Survival models beat a classifier because they use censored trucks correctly. Full MLOps "
                "lifecycle: MLflow registry with champion and challenger, shadow scoring and a promotion gate, drift "
                "monitoring that starts retraining with Dagster, Prometheus and Grafana; it found a real shift between "
                "SCANIA's training and test trucks. A live plant streams readings over OPC UA and MQTT into "
                "TimescaleDB, and a tool-calling copilot answers planners' questions."
            ),
            image=_img("predmaint-fleet.webp"),
            links={"Code": "https://github.com/Sa1f27/predictive-maintenance-mlops"},
        ),
        Project(
            slug="live-agent",
            title="Live Agent",
            summary="This agent: it answers in the browser over WebRTC and on the phone over SIP.",
            facts=(
                "The agent you are talking to. It runs on LiveKit Agents and answers in the browser over WebRTC or on "
                "the phone: a visitor enters their number and it calls them through a SIP trunk. Two engines: Gemini "
                "Live, one speech-to-speech model, or a cascade of Deepgram speech-to-text, an LLM and Cartesia "
                "text-to-speech with turn detection that listens to how a sentence is said. Phone calls use the "
                "cascade, because telling a person from a voicemail needs the words before the reply starts. It leaves "
                "one short message on a voicemail, answers call screeners, hangs up when the person is done and keeps "
                "a do-not-call list. Before dialing it checks the number, the country and call limits. Phone numbers "
                "travel encrypted and are never stored. It shows the project it talks about on the page and times "
                "every reply. The phone side is tested with real SIP calls to a test phone I wrote."
            ),
            image=_img("live-agent.webp"),
            links={"Code": "https://github.com/Sa1f27/Live-Agent"},
        ),
        Project(
            slug="hiresense",
            title="HireSense",
            summary="Candidate verification and AI voice interviews, built at the OpenAI Buildathon.",
            facts=(
                "Built at the OpenAI Buildathon in October 2025. It cross-checks a candidate's CV, LinkedIn and GitHub "
                "and flags claims that don't line up; AI voice agents call the candidate and references, and the "
                "transcripts become one score with the red flags and strengths behind it. Next.js, Supabase, "
                "ElevenLabs."
            ),
            image=_img("hiresense.jpg"),
            links={"Code": "https://github.com/Sa1f27/HireSense-Final"},
        ),
        Project(
            slug="graph-rag",
            title="Graph RAG",
            summary="A RAG system measured on 500 expert-answered questions. It cites every sentence it writes.",
            facts=(
                "I built a full retrieval pipeline and measured what each part adds, on 500 questions experts already "
                "answered, over 62,249 PubMed abstracts. Keyword search and MedCPT embeddings in pgvector are fused, a "
                "Personalized PageRank walk over a medical knowledge graph of 31,000 concepts adds related articles, "
                "and a cross-encoder reranks. Asked in plain words, it finds the right source for 81% of questions "
                "against 45% for keyword search, and answer accuracy rises from 32% with keyword search to 53%. "
                "Honest finding: the graph helps before reranking and adds nothing measurable after it; it stays "
                "because it explains why each source was found. None of 10,256 cited sentences pointed outside the "
                "sources given. An MCP server lets any AI agent use the search as a tool. Why PubMed: medicine has a "
                "human-built concept graph and an expert-labelled benchmark, so the graph can be measured. Stack: "
                "FastAPI, PostgreSQL with pgvector, React."
            ),
            image=_img("graph-rag-landing.webp"),
            links={"Code": "https://github.com/Sa1f27/GraphRAG"},
        ),
    ]
}
