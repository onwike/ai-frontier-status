# Missing component

A status page that lists all of its components no longer lists one that the catalog names, so the product or platform behind it can show Not listed. You'll find the component's name, its id and the page in the operations console, under **Diagnostics**.

## What to check

1. The open alarms of this kind, in the D1 console: `SELECT subject, raised_at FROM alarms WHERE kind = 'missing component' AND cleared_at IS NULL`.
2. The components on the status page, for a new name or a new id.
3. What the provider wrote about the change, on the status page or in its changelog.

## What to do

- If the component has a new id, change it in [the catalog](../../src/seed-catalog.ts).
- If the status page dropped the component, take it out of the catalog. A product without a component shows Not listed.
