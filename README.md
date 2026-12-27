# AI Frontier Status

[![CI](https://github.com/onwike/ai-frontier-status/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/onwike/ai-frontier-status/actions/workflows/ci.yml)

An independent status board for frontier AI providers.

Frontier AI providers publish their own status pages, and many of them run on the same few cloud platforms, so one outage at a platform such as Cloudflare can reach several providers at once. A catalog maps each product to the platforms it runs on, and the status rules find the products that depend on a platform in trouble.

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

## License

[MIT](LICENSE)
