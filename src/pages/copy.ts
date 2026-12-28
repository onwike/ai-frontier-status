import { inWords } from "../domain/posture.ts";
import { plural } from "./sentences.ts";

/** The fixed lines of the pages. Every look takes them from here, and can set the second half of a pair apart. */
export const COPY = {
  site: "AI Frontier Status",
  skip: "Skip to content",
  menu: "Menu",
  mainNavigation: "Main",
  pause: "Pause motion",
  theme: "Theme",
  themes: { day: "Day theme", night: "Night theme", system: "System theme" },
  purpose: "An independent status board for frontier AI providers.",
  builder: (name: string) => `${name} builds and runs this board.`,
  siteLinks: "Builder and site links",
  close: "Close",
  details: "Details",
  detailsFor: (name: string) => `Details for ${name}`,
  noData: "No data",
  atRisk: "At risk",
  ownInfrastructure: "Own infrastructure",
  dependsOn: "Depends on",
  table: "Show as a table",
  columns: { time: "Time", availability: "Availability" },
  /** What an open page says while the site is out of reach. The script fills in the time. */
  lost: "No connection since {time}. The states are from that time.",
  search: {
    name: "Search",
    open: "Search providers and pages",
    none: "No matches. Search by provider or page name.",
  },
  liveBoard: {
    name: "Live board",
    lead: "Live status for frontier AI providers and the cloud platforms they run on.",
    providers: { index: "01 · Providers", heading: "AI providers" },
    filter: "Filter providers",
    issuesOnly: "Issues only",
    noIssues: "No provider reports an issue.",
    columns: { providers: "Providers", start: "24 h ago", end: "now", probe: "Probe" },
    availability: "24 h availability",
    nominal: "Nominal response",
    platforms: {
      index: "02 · Platforms",
      heading: "What they run on",
      column: "Upstream Services",
      group: "Cloud platforms",
    },
    map: "Dependency map",
    select: "Select a provider to see what it runs on and what runs on it.",
    clear: "Clear",
    replay: "Replay the last cascade",
    history: { index: "03 · History", heading: "Availability across all providers" },
    range: "Time range",
    earlier: { name: "Earlier", label: "Earlier point" },
    later: { name: "Later", label: "Later point" },
    reading:
      "Hover over, tap, or use Earlier and Later to read a bar’s capture time in your time zone.",
  },
  providers: {
    name: "Providers",
    kicker: "Catalog",
    list: "Provider list",
  },
  detail: {
    description: (name: string) =>
      `Live status for ${name}: components, dependencies and incidents.`,
    trail: "Breadcrumb",
    provider: "Provider",
    platform: "Platform",
    platforms: "Platforms",
    availability: "Official availability, 30 days",
    noIncidents: "No incidents in 30 days.",
    products: "Products",
    components: "Components",
    more: (count: number) => `${String(count)} more`,
    both: ["Official status", "and probe"],
    official: { heading: "Official status page", tag: "Primary" },
    probe: {
      heading: "Probe, every 5 minutes",
      tag: "Secondary",
      slowest: "slowest check",
      checks: "checks a day",
      answered: "Probe checks answered over 30 days",
      earlier: "Earlier check",
      later: "Later check",
      results: "Probe results",
      list: "Probe result classes",
      classes: {
        Reachability: {
          code: "UP",
          word: "reachable",
          text: "Reachability: the public endpoint answers normally.",
        },
        Authenticated: {
          code: "AUTH",
          word: "authenticated",
          text: "Authenticated: the provider serves this endpoint to signed-in users.",
        },
        Restricted: {
          code: "LIM",
          word: "restricted",
          text: "Restricted: the provider limits public access to this endpoint.",
        },
        Down: {
          code: "DOWN",
          word: "down",
          text: "Down: the endpoint returns errors or no response.",
        },
      },
    },
    requests: {
      heading: "Real requests, every hour",
      last: (time: string) => `Last result, ${time}`,
      none: "No answer",
      answered: "Real requests answered over 24 hours",
    },
    incidents: { index: "Last 30 days", heading: "Incidents" },
  },
  textPage: { kicker: "Document", index: "On this page" },
  data: {
    name: "Data handling",
    lead: "The sources and rules behind every state here.",
    sources: {
      heading: "Sources",
      text: [
        "Each provider’s state comes from its official status page. Every 5 minutes, a probe sends one lightweight request to each public endpoint listed below to check that state.",
        "Public records show which cloud platforms each provider runs on. When one of those platforms reports degraded performance or an outage, the board lists that platform as a possible cause for every provider on it.",
        "Each product description draws on the provider’s own documentation.",
      ],
      /** What the board reads from each platform. */
      platforms: {
        azure: "One shared feed for all services.",
        cloudflare: "Edge and network.",
        aws: "Per-region feed.",
        "google-cloud": "Product feed.",
        "oracle-cloud": "Product feed.",
        workos: "Single sign-on and directory sync for some providers.",
      },
      evidence: "Source",
      history: "Incident feed",
      probed: "Addresses that the probes ask",
      own: "The board’s own data",
    },
    rules: {
      heading: "Status rules",
      list: [
        "The provider’s official status page sets each state. Probes reach out to the provider’s servers to independently confirm the official status.",
        "Any reading older than 15 minutes shows as Unknown.",
        "When a status page doesn’t list a product, the board shows Not listed beside its probe results.",
        "Down requires no response or a server error on three consecutive probes.",
        "When probes report Down and the official page reports normal operation, the board shows both states side by side.",
        "A product is at risk when something it depends on reports degraded performance or an outage and its own status page reports normal operation.",
      ],
    },
    probes: {
      heading: "Probe classes",
      list: [
        "An Authenticated endpoint counts as reachable when it answers with a sign-in challenge.",
        "For a Restricted endpoint, the board shows the official status alone.",
      ],
    },
    requests: {
      heading: "Real requests",
      text: [
        "Once an hour, the board sends each provider one short request through its API. The model, the response time, the tokens and the cost are kept for 30 days.",
      ],
    },
    figures: {
      heading: "Figures",
      list: [
        "“Availability” counts the minutes in which the official status page reports normal operation, over the window shown.",
        "“Availability” leaves out time without a reading.",
        "“Probe checks answered” counts the probe checks that received a response, over 30 days.",
        "“Nominal response” is the median probe response time over the window shown.",
        "“Spent this month” covers the board’s calls to AI models and a share of Cloudflare’s monthly fee, in proportion to the board’s share of the account’s requests.",
        "Charts and availability figures carry the time they cover, in the viewer’s time zone.",
      ],
      requests:
        "“Real requests answered” is the share of valid requests that got an answer over 24 hours.",
      origin: (date: string, others: string) =>
        `The board’s own polls began on ${date}. Earlier figures come from version one of the board${others && `, and those for ${others} begin with the first poll`}.`,
    },
    contact: {
      heading: "Contact pipeline",
      list: [
        "The public pipeline stays hidden until the first request reaches the server.",
        "The pipeline shows only the stages and the time of each request, so names, addresses and message content stay private.",
      ],
    },
    retention: {
      heading: "Retention",
      text: [
        "Each full snapshot expires after 30 days, leaving the daily figures and the stretches with a problem.",
      ],
    },
  },
  privacy: {
    name: "Privacy policy",
    lead: "The personal data on this site and the companies that receive it.",
    operator: {
      id: "operator",
      heading: "Operator",
      text: ["For anything about your personal data, use the contact form."],
    },
    sections: [
      {
        id: "contact-messages",
        heading: "Contact messages",
        text: [
          "The contact form asks for a name, an email address, a company, a subject, a reason and a message. The operator uses them to answer the message, on the legal basis of a legitimate interest in answering inquiries.",
          "The site encrypts each stored message, and only the operator holds the key.",
        ],
      },
      {
        id: "request-pipeline",
        heading: "Request pipeline",
        text: [
          "The Contact page shows each request with a made-up first name, the stages it has reached and one time, rounded to a quarter of an hour. The rest of the request stays off that page.",
        ],
      },
      {
        id: "your-browser",
        heading: "Your browser",
        text: [
          "Your browser keeps the theme you picked, the Pause motion setting and the receipt of a request you sent. The site sets no cookies.",
        ],
      },
      {
        id: "companies",
        heading: "Companies that receive data",
        lists: [
          {
            terms: [
              {
                name: "Cloudflare",
                text: "Hosts the site, stores the messages and processes each visitor’s IP address and browser details to deliver the pages and the form.",
              },
              { name: "Resend", text: "Sends each message to the operator as an email." },
              { name: "Google", text: "Hosts the mailbox that receives the email." },
            ],
          },
        ],
        closing:
          "All three companies are based in the United States and process the data there and in other countries.",
      },
      {
        id: "retention",
        heading: "Retention",
        rules: [
          "A stored message expires after 12 months.",
          "A deleted message leaves the database backups within 30 days.",
          "Resend keeps each sent email for 30 days.",
          "The email stays in the operator’s mailbox until the operator deletes it.",
          "The site stores a code computed from the sender’s IP address in place of the address, and that code expires within 30 days.",
        ],
      },
      {
        id: "your-rights",
        heading: "Your rights",
        text: [
          "You can ask for a copy of your data, for a correction or for its deletion, and you can object to its use. Send that request through the contact form with the email address you used before.",
          "You can also file a complaint with the data protection authority where you live.",
        ],
      },
      {
        id: "do-not-track",
        heading: "Do Not Track",
        text: [
          "The site follows no visitor across other sites, so every browser gets the same pages with or without a Do Not Track signal.",
        ],
      },
    ],
  },
  /** Figures stand in brackets here, and each becomes a link to the record it comes from. */
  engineering: {
    name: "Engineering",
    heading: ["This page tracks", "this site’s reliability, tests, architecture and cost."],
    sections: "Engineering sections",
    stats: {
      onTime: "polls on time, 30 days",
      run: "polls run",
      typical: "typical poll",
      missed: "missed polls",
    },
    reliability: {
      name: "Reliability",
      heading: ["Poll reliability,", "last 30 days."],
      target: (share: string) => `Target: [${share}] of polls on time`,
      timing: "Poll timing by hour",
      timings: { onTime: "On time", late: "Late", missed: "Missed" },
      hours: ["12 AM", "12 PM", "11 PM"],
      timingSummary: (late: string, missed: string) =>
        `Poll timing by hour, last 30 days: ${late} late, ${missed} missed, the rest on time.`,
      troubled: (late: string, missed: string) => `${late} late, ${missed} missed`,
      budget: "Error budget, last 30 days",
      used: (used: string, allowed: string) =>
        `[${used} of ${allowed}] used, counting missed polls`,
      policy: (share: string, allowed: string) =>
        `A [${share}] target allows [${allowed} late polls] a month. Past that limit, feature work stops until reliability recovers.`,
      freshness: "Freshness, last 30 days",
      fresh: (share: string) => `[${share}] of minutes with every source under 15 minutes old`,
      readings: "Readings, last 30 days",
      read: (share: string) => `[${share}] of expected readings arrived`,
      sources: "Sources, last 30 days",
      sourceColumns: ["Source", "Last reading", "Longest gap"],
      processor: {
        heading: "Processor time",
        budget: (time: string) => `Budget: [${time}]`,
        columns: ["Job", "99th percentile, 24 hours"],
      },
      alarms: "Alarms, last 30 days",
      alarmColumns: ["Alarm", "Raised", "Cleared"],
      open: "Not yet",
      noAlarms: "No alarms.",
      jobs: {
        poll: "Poller",
        probes: "Probes",
        spending: "Spending",
        "real-requests": "Real-request probes",
        "clean-up": "Clean-up",
        "log-scan": "Log scan",
        "processor-time": "Processor time",
        watchdog: "Watchdog",
      },
    },
    gates: {
      name: "Tests and gates",
      heading: (count: string) => ["All release code must clear", `these ${count} gates.`] as const,
      passed: (count: string) => `${count} passed`,
      issues: (count: string) => `${count} issues`,
      scores: (lowest: string, highest: string) => `${lowest} to ${highest}`,
      columns: ["Check", "Result", "What it proves"],
      unit: {
        mark: "UT",
        name: "Unit",
        check: "Unit tests",
        proves: "Test-driven development: every status rule starts as a failing test.",
      },
      workers: {
        mark: "IT",
        name: "Workers",
        check: "Worker integration tests",
        proves: "Crons, storage and email pass their tests in a Workers runtime.",
      },
      browser: {
        mark: "E2E",
        name: "Browser",
        check: "Browser tests",
        proves: "Every page renders correctly on desktop and mobile.",
      },
      accessibility: {
        mark: "A11Y",
        name: "Accessibility",
        check: "Accessibility scan",
        proves: "axe finds no WCAG 2.2 AA violations on any page.",
      },
      lighthouse: {
        mark: "LH",
        name: "Lighthouse",
        check: "Lighthouse",
        proves: "Scores below the set budgets fail the build.",
      },
      release: { mark: "GO", name: "Deploy", result: "Live" },
      coverage: {
        trustCritical: "Coverage, trust-critical code",
        overall: "Coverage, all code",
        target: (share: string) => `Target: [${share}]`,
        lines: (share: string) => `[${share}] of lines`,
      },
      rules: {
        heading: "Test-driven development",
        tests: "Failing test",
        code: "Code",
        /** What each change of the status rules comes to, by the first line of the commit with its code. */
        titles: {
          "Show how often the board said Unknown, and why":
            "After a missed poll, a state counts as Unknown once its last reading is more than 15 minutes old.",
          "Show the share of expected readings":
            "Each scheduled poll has one expected reading per source.",
          "Count a cascade while its platform is in trouble":
            "An incident at a platform counts as a cascade when a provider that runs on it has an incident at the same time.",
          "Show only records that are current and readable":
            "Every 30-day figure on this page expires two hours after its last update.",
          "Count the reliability figures over the whole window":
            "The freshness figure covers every minute of the last 30 days.",
          "Name every failure by its own state":
            "Each platform and provider in the headline has its own state.",
          "Score the probes and the cascades of 30 days":
            "Several probe results in a row that disagree with the official status count as one disagreement.",
          "Count late and missed polls against the schedule":
            "A finished poll is on time when it started within 60 seconds of its scheduled time.",
          "Publish the data behind the pages": "A probe result expires after 15 minutes.",
          "Keep figures for each hour":
            "Each hour of history has separate totals for normal operation and outages.",
          "Add availability": "Availability is the share of recorded time in normal operation.",
          "Add cascades":
            "An operational product is at risk while a service it depends on is down or has degraded performance.",
          "Show the probe results": "A probe result is Down after three consecutive failed probes.",
          "Set the official states": "Set each state from the official status page",
        } as Readonly<Record<string, string>>,
      },
    },
    flow: {
      name: "How it works",
      heading: ["How a status", "reaches this page."],
      selected: "Selected",
      succeeded: "succeeded",
      overdue: "overdue",
      stages: {
        sources: "Sources",
        workers: "Scheduled Workers",
        storage: "Storage",
        out: "Out",
        watchdog: "Watchdog",
      },
      parts: {
        sources: {
          name: "Official status pages",
          note: (providers: number, platforms: number) =>
            `${String(providers)} ${plural(providers, ["provider", "providers"])}, ${String(platforms)} ${plural(platforms, ["platform", "platforms"])}`,
          text: "The provider’s official status page sets each state.",
        },
        probes: {
          name: "Probes",
          note: "Every 5 minutes",
          text: "Each probe sends a lightweight request to a public endpoint and flags any disagreement with the official status.",
        },
        poller: {
          name: "Poller",
          note: "Every 5 minutes",
          text: "A scheduled Worker reads every feed, runs the probes, applies the status rules and writes the result. Readings older than 15 minutes turn Unknown.",
        },
        logs: {
          name: "Log scan",
          note: "Daily",
          text: "A scheduled Worker reads the previous day’s logs and emails a short report when something new appears.",
        },
        database: {
          name: "D1",
          note: "History and incidents",
          text: "A SQL database holds the full history, so every chart and incident list runs on real queries.",
        },
        snapshots: {
          name: "R2",
          note: "Raw snapshots",
          text: "R2 keeps every raw feed response for 30 days and after that only the stretches with a problem, so any status from the last 30 days traces back to its source.",
        },
        cache: {
          name: "KV",
          note: "Page cache",
          text: "Serves the public page from cache and refreshes after every poll.",
        },
        site: {
          name: "Public Worker",
          note: "Server rendering",
          text: "Renders every page and chart on the server, with charts as SVG.",
        },
        admin: {
          name: "Admin Worker",
          note: "Private operations console",
          text: "Runs the private operations console.",
        },
        email: {
          name: "Email",
          note: "Alarms and contact, via Resend",
          text: "Sends one daily digest of board-health alerts and delivers contact messages.",
          pipeline: "Contact pipeline",
        },
        switch: {
          name: "Dead-man’s switch",
          note: "healthchecks.io",
          text: "Every poll pings an outside check, and a missed ping raises an alert from outside Cloudflare.",
        },
      },
    },
    handling: {
      name: "Data handling",
      heading: "Status rules",
      document: "Data handling document",
      diagram: {
        summary:
          "Official status pages set each state. Probes confirm the official status. When a reading is more than 15 minutes old, the board shows Unknown.",
        boxes: ["Official status page", "Probe", "Status rules", "Board state", "Unknown"],
        ways: ["SETS STATE", "CHECKS", "FRESH", "OLDER THAN 15 MIN"],
      },
      rules: [
        {
          title: "Official status sets the state.",
          text: "Probes confirm the official status.",
        },
        {
          title: "Stale readings turn Unknown.",
          text: "Any reading older than [15 minutes] shows as Unknown.",
        },
        {
          title: "Every state traces to its source.",
          text: "Every state on the board comes from an official status page.",
        },
        {
          title: "Unlisted products show Not listed.",
          text: "When a status page doesn’t list a product, the board shows Not listed with the product’s probe results beside it.",
        },
      ],
    },
    accuracy: {
      name: "Accuracy",
      heading: ["Accuracy,", "last 30 days."],
      agreement: "Probe agreement with official status",
      flagged: "Cascades flagged",
      confirmed: "Cascades the platform confirmed",
      disagreements: "Probe disagreements raised",
      cascades: "Cascades flagged in the last 30 days",
      cascadeColumns: ["Started", "Platform", "Providers", "Platform confirmed"],
      noCascades: "No cascades.",
      yes: "Yes",
      no: "No",
      unknown: "Unknown states, last 30 days",
      unknownShare: (share: string) => `[${share}] of all states`,
      unknownColumns: ["Cause", "States", "Share"],
    },
    cost: {
      name: "Cost Center",
      heading: ["Cost Center:", "this month’s spend."],
      spent: "Spent this month",
      estimate: "Estimate",
      tokens: "AI tokens used today.",
    },
  },
  about: {
    name: "About",
    heading: ["One view of every frontier AI provider,", "and the platforms beneath them."],
    lead: (name: string) => `I’m ${name}, and I build and run this board.`,
    me: "About me",
    problem: {
      heading: "The problem",
      text: [
        "Each frontier AI provider publishes its own status page, and when a shared platform such as Cloudflare has an outage, the outage reaches several providers at once. I built this board to read every one of those official pages and check the providers’ public endpoints with a probe every 5 minutes. It also maps which provider runs on which platform, so a single view shows whether the providers are up and, when one isn’t, which platform sits behind the problem.",
        "I designed the jobs that read the official status pages and the rules that turn those readings into one state for each product. Before a change goes live, it has to pass the tests and the release gates I set, and you can see how both are doing today on the Engineering page.",
      ],
    },
    stack: {
      heading: "Stack",
      list: ["Cloudflare Workers", "D1", "R2", "KV", "Resend", "healthchecks.io", "GitHub Actions"],
    },
  },
  contact: {
    name: "Contact",
    heading: ["Send a message", "and watch it arrive."],
    lead: "Messages run on the same pipeline as the site’s alarms.",
    missing: "The contact form can’t load right now. Try again in a few minutes.",
  },
  missing: {
    name: "Page not found",
    lead: "Search providers and pages, or start from the Live board.",
  },
  console: {
    name: "Operations console",
    door: "Behind Cloudflare Access",
    site: "Public site",
    menu: "Console sections",
    save: "Save",
    look: {
      heading: "Site look",
      lead: "Sets the look of every public page.",
      names: { chart: "Chart", orbit: "Orbit" },
      confirmation: (look: string) =>
        `${look} is on, and visitors will see it in about two minutes.`,
      lastChange: (when: string, old: string, look: string) =>
        `Last changed ${when}, from ${old} to ${look}.`,
    },
    submissions: {
      heading: "Contact submissions",
      none: "No submissions.",
      from: "From",
      company: "Company",
      reason: "Reason",
      standIn: "Stand-in",
      stage: "Stage",
      reply: "Reply",
      replyTo: (name: string) => `Reply to ${name}`,
      delete: "Delete",
      remove: (name: string) => `Delete the message from ${name}`,
      older: "Older submissions",
      requests: {
        columns: ["Requests without a message", "Time"],
        entry: (stage: string, count: number, note: string | null) =>
          `${stage}, ${inWords(count)} request${count === 1 ? "" : "s"}${note === null ? "" : `, ${note}`}`,
      },
    },
    spending: {
      heading: "Spending",
      spent: "Spent on AI calls this month",
      limit: "Monthly limit",
      switches: "Spending switches",
    },
    switches: {
      "real-requests": {
        name: "Real-request probes",
        text: "Sends one minimal real request to each provider. Off until the Cost Center kill-switches pass and the owner turns it on.",
      },
      "alarm-emails": {
        name: "Alarm emails",
        text: "Emails the site owner one daily digest when a source goes missing, the data goes stale or a scheduled job stops running.",
      },
    },
    email: {
      heading: "Email and alerts",
      sendTest: "Send a test alarm",
      testAlarm: (when: string, outcome: string) => `Test alarm ${when}: ${outcome}`,
      outcomes: {
        sent: "Sent.",
        refused: (status: string) => `The mail service answered HTTP ${status}.`,
        spent: "The budget for emails is spent.",
        failed: "Failed.",
      },
      rules: (limit: number) =>
        `All alarms go out as one daily digest. Once the day’s sends pass ${String(limit)}, every other message waits and goes out the next day as one combined email.`,
      digest: "Daily digest",
      hour: (time: string) => `${time} Eastern`,
      sent: (sent: number, limit: number) => `${String(sent)} of ${String(limit)} sent today`,
      columns: ["Class", "Sent today", "Daily budget"],
      classes: {
        alarm: "Alarm digest",
        contact: "Contact",
        catalog: "Catalog",
        "log scan": "Log scan",
      },
      lastPing: (when: string) => `Dead-man’s switch: last ping ${when}.`,
    },
    logs: {
      subject: (count: number, day: string) =>
        `${inWords(count)} new ${count === 1 ? "entry" : "entries"}, ${day}`,
      entry: (level: string, worker: string, count: number) =>
        `${level} in ${worker}, ${inWords(count)} time${count === 1 ? "" : "s"}`,
      more: (count: number) => `${inWords(count)} more`,
    },
    diagnostics: {
      heading: "Diagnostics",
      none: "No entries.",
      columns: {
        sources: ["Failed source", "Last reading"],
        failures: ["Failed source, last seven days", "Last failure"],
        alarms: ["Open alarm", "Raised"],
        fallbacks: ["Look fallback", "Time"],
        logs: ["Log entry", "Time"],
        realRequests: ["Last real request", "Time"],
      },
      failed: (reason: string, count: number) =>
        `${reason.replace(/\.$/, "")}, ${inWords(count)} time${count === 1 ? "" : "s"}`,
      /** An answer without a count of its tokens shows its time alone. */
      answer: (ms: number, tokens: number | null) =>
        `${ms.toLocaleString("en-US")} ms${tokens === null ? "" : `, ${tokens.toLocaleString("en-US")} tokens`}`,
    },
  },
} as const;

/** The looks that the site has, by the name that its settings use. */
export type LookName = keyof typeof COPY.console.look.names;
