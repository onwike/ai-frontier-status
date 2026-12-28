# AI Frontier Status

[![CI](https://github.com/onwike/ai-frontier-status/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/onwike/ai-frontier-status/actions/workflows/ci.yml)

An independent status board for frontier AI providers.

Frontier AI providers publish their own status pages, and many of them run on the same few cloud platforms, so one outage at a platform such as Cloudflare can reach several providers at once. A collector reads the official pages every 5 minutes, and a catalog maps each product to the platforms it runs on, so a single view shows which products are up and which ones depend on a platform in trouble.

## How it fits together

```mermaid
%%{init: {"theme": "neutral"}}%%
flowchart TB
  pages[Official status pages] --> collector[Collector]
  endpoints[Provider endpoints] --> collector
  collector --> storage[(D1, R2 and KV)]
  storage --> public[Public Worker]
  public --> visitors[Visitors]
```

## Three rules behind the board

<!-- generated:rules -->

1. The provider's official status page sets each state. Probes confirm the official status.<br>Test: [the official page alone sets each state](tests/domain/board.test.ts)
2. Any reading older than 15 minutes shows as Unknown.<br>Test: [an older reading is unknown](tests/domain/official.test.ts)
3. A cascade starts only when a component that a product depends on reports degraded performance or an outage.<br>Test: [a cascade starts only at a part that a product depends on](tests/domain/cascade.test.ts)

<!-- /generated:rules -->

## Test it locally

```sh
npm ci && npm run check
```

<!-- generated:tests -->

The build fails when the tests cover less than 75% of the code, or less than 95% of the status rules and the repository's own checks.

<!-- /generated:tests -->

## What each part does

The collector works on schedules. It polls the official pages, probes the providers' endpoints, and keeps readings in D1, raw answers in R2 and the data for the pages in KV. The public Worker renders the pages from KV, and the operations console changes the board's settings. [Architecture](docs/architecture.md) has a drawing of each part.

## Run and deploy it

`node tests/browser/preview.ts` builds the site, serves it with sample data and prints its address.

The [deployment guide](docs/deployment.md), also as a [PDF](docs/deployment.pdf), leads from a Cloudflare account to a running board. With deploys from GitHub, a push to `dev` goes to preview and a push to `main` to production.

## Use the running board

| Address                         | What you get                                                 |
| ------------------------------- | ------------------------------------------------------------ |
| `/badge.svg`                    | The board's state as a picture for other pages               |
| `/api/status`                   | The board's state and the time of the last poll as JSON      |
| `/api/incidents`                | Open and recent incidents as JSON                            |
| `/api/snapshot?at=1798470000`   | The states at a past time as JSON, with `at` in Unix seconds |
| `/engineering/reliability.json` | Poll timing, freshness and alarms of 30 days as JSON         |

You'll find the settings, a test alarm and the messages from the contact page in the operations console.

## When something looks wrong

You'll find the alarms on `/engineering`, under **Reliability**, and a `missing component` in the operations console, under **Diagnostics**.

| What you see                  | Where to look                                                         | What to do                                              |
| ----------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------- |
| The alarm `stale source`      | The status page of the provider or platform in the alarm's email      | [Stale source](docs/runbooks/stale-source.md)           |
| The alarm `missing source`    | The collector's logs in the Cloudflare dashboard                      | [Missing source](docs/runbooks/missing-source.md)       |
| The alarm `overdue job`       | The same logs                                                         | [Overdue job](docs/runbooks/overdue-job.md)             |
| The alarm `slow job`          | **Processor time** on the tab **Reliability**                         | [Slow job](docs/runbooks/slow-job.md)                   |
| The alarm `missing component` | The provider's status page                                            | [Missing component](docs/runbooks/missing-component.md) |
| A page fails after a deploy   | What `node tools/bin/smoke-test.ts https://status.example.com` prints | [Rolling back](docs/deployment.md#rolling-back)         |

## License

[MIT](LICENSE)
