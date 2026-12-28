import { CalendarClock, Columns3, Phone, Play, Search, Settings2, Sparkles, UserRound, Users } from "lucide-react";

// A picture of a CRM that voice agents fill in, drawn in code so it stays sharp. Every person and number is made up,
// and the page says so. Sizes are in em: on a wide page the whole window scales like a screenshot, on a phone it
// keeps a readable size and drops the side menu.
const RESULTS = {
  offer: ["Wants an offer", "bg-[#e3ecfd] text-[#1f4fa3]"],
  booked: ["Booked", "bg-[#dcf3e6] text-[#17653d]"],
  voicemail: ["Voicemail", "bg-[#fbeecb] text-[#7a5200]"],
  later: ["Call later", "bg-[#ece6fb] text-[#5a3aa6]"],
  no: ["Not interested", "bg-sunk text-muted"],
} as const;

const LEADS: [name: string, city: string, result: keyof typeof RESULTS, next: string, called: string][] = [
  ["Anna Keller", "Berlin", "offer", "Call back Thu, 15:00", "10:42"],
  ["Mira Hoffmann", "Leipzig", "booked", "Meeting Mon, 10:30", "10:36"],
  ["Jonas Weber", "Hamburg", "voicemail", "Try again tomorrow", "10:31"],
  ["David Lang", "Cologne", "later", "Call back today, 17:00", "10:24"],
  ["Paul Richter", "Munich", "no", "Don't call again", "10:19"],
  ["Lena Vogt", "Bremen", "booked", "Meeting Tue, 14:00", "10:11"],
  ["Emil Brandt", "Dresden", "voicemail", "Try again tomorrow", "10:05"],
];

const MENU = [
  [Users, "Leads"],
  [Phone, "Calls"],
  [CalendarClock, "Callbacks"],
  [Columns3, "Pipeline"],
  [Settings2, "Agents"],
] as const;

const FILTERS = [
  ["All", 128],
  ["Call back", 23],
  ["Booked", 17],
  ["Voicemail", 41],
] as const;

const initials = (name: string) => name.replace(/(\w)\w* (\w)\w*/, "$1$2");
const Avatar = ({ name }: { name: string }) => (
  <span className="grid size-[2.3em] shrink-0 place-items-center rounded-full bg-sunk">
    <span className="text-[0.8em] font-semibold text-muted">{initials(name)}</span>
  </span>
);

function Row({ lead, open }: { lead: (typeof LEADS)[number]; open: boolean }) {
  const [name, city, result, next, called] = lead;
  const [label, tone] = RESULTS[result];
  return (
    <div className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-[1em] border-t border-line px-[1.4em] py-[0.72em] @xl:grid-cols-[minmax(0,1fr)_8.6em_11em_3.2em] ${open ? "bg-paper" : ""}`}>
      <div className="flex min-w-0 items-center gap-[0.8em]">
        <Avatar name={name} />
        <div className="min-w-0 leading-[1.35]">
          <div className="truncate font-semibold">{name}</div>
          <div className="truncate text-[0.88em] text-muted">
            <span className="@max-xl:hidden">{city}</span>
            <span className="@xl:hidden">{next}</span>
          </div>
        </div>
      </div>
      <span className={`w-fit rounded-[0.4em] px-[0.6em] py-[0.2em] font-medium whitespace-nowrap ${tone}`}>{label}</span>
      <span className="whitespace-nowrap @max-xl:hidden">{next}</span>
      <span className="text-right text-muted tabular-nums @max-xl:hidden">{called}</span>
    </div>
  );
}

function Recording() {
  return (
    <div className="flex items-center gap-[0.8em] rounded-[0.6em] bg-paper p-[0.7em]">
      <span className="grid size-[2.2em] shrink-0 place-items-center rounded-full bg-ink text-white">
        <Play className="size-[0.95em] fill-current" />
      </span>
      <span className="flex h-[1.8em] min-w-0 flex-1 items-center justify-between">
        {Array.from({ length: 36 }, (_, i) => (
          <span key={i} className={`w-[0.17em] rounded-full ${i < 13 ? "bg-pink" : "bg-line"}`} style={{ height: `${22 + 78 * Math.abs(Math.sin(i * 0.55) * Math.sin(i * 1.7 + 0.4))}%` }} />
        ))}
      </span>
      <span className="text-muted tabular-nums">2:18</span>
    </div>
  );
}

/** The open lead: what the agent wrote down after the call. */
function Detail() {
  return (
    <div className="flex flex-col gap-[1.25em] border-line p-[1.4em] @max-xl:border-t @xl:border-l">
      <div className="flex items-center gap-[0.8em]">
        <Avatar name="Anna Keller" />
        <div className="leading-[1.35]">
          <div className="text-[1.15em] font-semibold">Anna Keller</div>
          <div className="text-[0.88em] text-muted">Called today, 10:42</div>
        </div>
      </div>
      <Recording />
      <div>
        <div className="flex items-center gap-[0.45em] font-semibold">
          <Sparkles className="size-[1.1em] text-pink" /> Call summary
        </div>
        <p className="mt-[0.45em] leading-[1.55]">Needs solar panels for a family home. Has one offer already and wants to compare prices.</p>
      </div>
      <dl className="grid gap-[0.55em]">
        {[
          ["Budget", "Up to 18,000 euros"],
          ["Start", "March"],
          ["Decides with", "Partner"],
        ].map(([term, value]) => (
          <div key={term} className="flex justify-between gap-[1em]">
            <dt className="text-muted">{term}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto rounded-[0.6em] border border-line p-[0.9em]">
        <div className="text-[0.88em] text-muted">Next step</div>
        <div className="mt-[0.2em] flex items-center gap-[0.5em] font-semibold">
          <CalendarClock className="size-[1.15em]" /> Call back Thu, 15:00
        </div>
      </div>
    </div>
  );
}

export function Crm() {
  return (
    <figure className="@container min-w-0">
      <div
        role="img"
        aria-label="Example of a CRM for voice agents: a list of leads with the result of each call and the next step, and one open lead with its recording, summary and callback"
        className="overflow-hidden rounded-lg border border-line bg-surface text-[0.8125rem] select-none @xl:grid @xl:grid-cols-[10.5em_minmax(0,1fr)_20em] @xl:text-[1.42cqw]"
      >
        <div className="flex flex-col gap-[0.25em] border-r border-line bg-paper p-[1em] @max-xl:hidden">
          <div className="mb-[1.2em] flex items-center gap-[0.6em] px-[0.5em] pt-[0.3em]">
            <span className="grid size-[1.9em] place-items-center rounded-[0.5em] bg-ink text-white">
              <Phone className="size-[1em]" />
            </span>
            <span className="text-[1.1em] font-semibold">Sales</span>
          </div>
          {MENU.map(([Icon, name], i) => (
            <span key={name} className={`flex items-center gap-[0.7em] rounded-[0.5em] px-[0.7em] py-[0.55em] ${i === 0 ? "bg-sunk font-semibold" : "text-muted"}`}>
              <Icon className="size-[1.2em]" /> {name}
            </span>
          ))}
          <span className="mt-auto flex items-center gap-[0.7em] px-[0.7em] py-[0.5em] text-muted">
            <UserRound className="size-[1.2em]" /> Account
          </span>
        </div>

        <div className="min-w-0">
          <div className="flex items-center justify-between gap-[1em] px-[1.4em] pt-[1.3em]">
            <span className="text-[1.6em] font-semibold tracking-tight">Leads</span>
            <span className="flex w-[13em] items-center gap-[0.5em] rounded-[0.5em] border border-line px-[0.7em] py-[0.45em] text-muted">
              <Search className="size-[1.1em]" /> Search
            </span>
          </div>
          <div className="flex gap-[1.4em] px-[1.4em] pt-[1.1em] whitespace-nowrap">
            {FILTERS.map(([name, count], i) => (
              <span key={name} className={`border-b-2 pb-[0.6em] ${i === 3 ? "@max-xs:hidden" : ""} ${i === 0 ? "border-ink font-semibold" : "border-transparent text-muted"}`}>
                {name} <span className="font-normal text-muted tabular-nums">{count}</span>
              </span>
            ))}
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_8.6em_11em_3.2em] gap-x-[1em] border-t border-line px-[1.4em] py-[0.7em] text-[1em] text-muted @max-xl:hidden">
            <span>Lead</span>
            <span>Result</span>
            <span>Next step</span>
            <span className="text-right">Call</span>
          </div>
          {LEADS.map((lead, i) => (
            <div key={lead[0]} className={i > 3 ? "@max-xl:hidden" : ""}>
              <Row lead={lead} open={i === 0} />
            </div>
          ))}
        </div>

        <Detail />
      </div>
      <figcaption className="mt-3 text-[0.875rem] text-muted">Example design with invented names.</figcaption>
    </figure>
  );
}
