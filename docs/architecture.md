# Architecture

```mermaid
%%{init: {"theme": "neutral"}}%%
flowchart TB
  pages[Official status pages] --> collector[Collector]
  endpoints[Provider endpoints] --> collector
  collector --> storage[(D1, R2 and KV)]
  storage --> public[Public Worker]
  public --> visitors[Visitors]
```

## Collector

```mermaid
%%{init: {"theme": "neutral"}}%%
flowchart LR
  schedules[Nine schedules] --> collector[Collector]
  pages[Official status pages] --> collector
  endpoints[Provider endpoints] --> collector
  ai[Workers AI] --> collector
  logs[Workers Logs] --> collector
  collector --> d1[(D1)]
  collector --> r2[(R2)]
  collector --> kv[(KV)]
  collector --> email[Emails]
```

Each schedule starts one job, such as the poll. D1 keeps readings, incidents and alarms, R2 keeps the raw answers of the status pages, and KV holds the data that the pages show.

## Public site

```mermaid
%%{init: {"theme": "neutral"}}%%
flowchart TB
  storage[(KV and R2)] --> public[Public Worker]
  public --> visitors[Visitors]
  files[Styles, scripts and pictures] --> visitors
```

The public Worker renders the pages, the badge and the incidents from the data in KV, and reads the states of an earlier poll from R2.

## Console

```mermaid
%%{init: {"theme": "neutral"}}%%
flowchart TB
  owner[Owner] --> access[Cloudflare Access]
  access --> console[Console]
  schedule[One schedule] --> console
  console --> storage[(D1 and KV)]
  console --> collector[Collector]
```

Every request passes Cloudflare Access, and the console checks the token that Access adds. The console saves settings in D1 and the site's look also in KV, and the collector sends the test alarm. Once an hour, the console writes the look into KV again.

## Contact page

```mermaid
%%{init: {"theme": "neutral"}}%%
flowchart TB
  visitor[Visitor] --> page[Contact page]
  page --> public[Public Worker]
  public --> contact[ai-frontier-status-contact]
```

The contact page shows the form that the contact Worker serves, and the public Worker hands each message to that Worker.
