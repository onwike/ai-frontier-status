# Deployment guide

This guide leads from a Cloudflare account to a running board, and from there to deploys from GitHub. The board runs on these Workers, and [Architecture](architecture.md) shows how they fit together:

| Part        | Worker                         | Wrangler file              | Bindings                                                                                  |
| ----------- | ------------------------------ | -------------------------- | ----------------------------------------------------------------------------------------- |
| Collector   | `ai-frontier-status-collector` | `wrangler.collector.jsonc` | `DB` (D1), `SNAPSHOTS` (R2), `PAGES` (KV), `SQL` (Workers Logs)                           |
| Console     | `ai-frontier-status-admin`     | `wrangler.admin.jsonc`     | `DB` (D1), `SUBMISSIONS` (D1), `PAGES` (KV), `COLLECTOR` (`ai-frontier-status-collector`) |
| Public site | `ai-frontier-status`           | `wrangler.site.jsonc`      | `PAGES` (KV), `SNAPSHOTS` (R2), `CONTACT` (`ai-frontier-status-contact`)                  |

`YOUR-SUBDOMAIN` and `YOUR-TEAM` stand for names from your Cloudflare account, and `YOUR-NAME` for your GitHub username. Press Enter to take the answers that Wrangler and gh suggest.

## What you need

- Git, OpenSSL, Google Chrome, and Node.js in the version under `engines` in `package.json`
- A Cloudflare account with the [Workers Paid plan](https://dash.cloudflare.com/?to=/:account/workers/plans), [R2](https://dash.cloudflare.com/?to=/:account/r2/overview) and a [Zero Trust team](https://developers.cloudflare.com/cloudflare-one/setup/)
- A Worker named `ai-frontier-status-contact` in this account. The site calls it under this name in `wrangler.site.jsonc`, so it has to exist before the site's first deploy.
- A [Resend](https://resend.com) account, which sends the emails
- A [Healthchecks.io](https://healthchecks.io) account, which raises an alarm of its own when the collector stops
- For deploys from GitHub, a GitHub account and the [GitHub CLI](https://cli.github.com)

## Storage

1. Get the code and its packages.

   ```sh
   git clone https://github.com/onwike/ai-frontier-status.git
   cd ai-frontier-status
   npm ci
   ```

   npm prints how many packages it added.

2. Sign in to Cloudflare.

   ```sh
   npx wrangler login
   ```

   A browser window asks for your consent. Then Wrangler prints `Successfully logged in.`

3. Create the board's database and the one for messages from the contact page.

   ```sh
   npx wrangler d1 create ai-frontier-status
   npx wrangler d1 create ai-frontier-status-submissions
   ```

   Wrangler prints `Successfully created DB` and the name of each one.

4. Create the bucket for the raw answers of the status pages.

   ```sh
   npx wrangler r2 bucket create ai-frontier-status-snapshots
   ```

   Wrangler prints `Created bucket 'ai-frontier-status-snapshots'`.

5. Create the KV namespace for the data that the pages show.

   ```sh
   npx wrangler kv namespace create ai-frontier-status-pages
   ```

   Wrangler prints the `id` of the namespace.

6. Write this `id` beside `PAGES` in each Wrangler file, above `env`.

   ```jsonc
   "kv_namespaces": [{ "binding": "PAGES", "id": "0123456789abcdef0123456789abcdef" }],
   ```

7. Find your subdomain on the page [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), beside **Your subdomain**.

8. Write the site's address, `https://ai-frontier-status.YOUR-SUBDOMAIN.workers.dev`, beside `ORIGIN` in `wrangler.site.jsonc` and beside `SITE` in `wrangler.admin.jsonc`, above `env` in both.

9. Create the tables of the board's database.

   ```sh
   npx wrangler d1 migrations apply DB --remote --config wrangler.collector.jsonc --env=""
   ```

   Wrangler lists the migrations and puts a check mark beside each one.

## Secrets

10. Create a key with **Sending access** on Resend's page [API keys](https://resend.com/api-keys). Resend shows the key once.

11. Store the key for the collector, which sends the emails.

    ```sh
    npx wrangler secret put RESEND_API_KEY --config wrangler.collector.jsonc --env=""
    ```

    Wrangler hides what you paste, creates the Worker, and prints `Success! Uploaded secret RESEND_API_KEY`.

12. Store the address that gets the emails. Use the address of your Resend account, the only one that Resend delivers them to.

    ```sh
    npx wrangler secret put CONTACT_TO --config wrangler.collector.jsonc --env=""
    ```

13. Add a check with a **Period** of 5 minutes and a **Grace Time** of 15 minutes on [Healthchecks.io](https://healthchecks.io), and copy its ping URL.

14. Store the ping URL. The collector calls this address while every job runs on time.

    ```sh
    npx wrangler secret put PING_URL --config wrangler.collector.jsonc --env=""
    ```

15. Store the address of your Zero Trust team, `https://YOUR-TEAM.cloudflareaccess.com`. The console checks each sign-in with the keys at this address.

    ```sh
    npx wrangler secret put TEAM_DOMAIN --config wrangler.admin.jsonc --env=""
    ```

16. Make and store the key that opens the messages from the contact page.

    ```sh
    (umask 077; openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 \
      -out ~/submissions.pem)
    openssl pkcs8 -topk8 -nocrypt -outform DER -in ~/submissions.pem | openssl base64 -A \
      | npx wrangler secret put SUBMISSIONS_PRIVATE_KEY --config wrangler.admin.jsonc --env=""
    ```

    Keep `submissions.pem`, because the messages open with this key alone.

## Collector

17. Deploy the collector.

    ```sh
    npx wrangler deploy --config wrangler.collector.jsonc --env=""
    ```

    Wrangler prints eight lines that start with `schedule:`.

18. Wait 20 minutes, then read when each job last finished.

    ```sh
    npx wrangler d1 execute DB --remote --config wrangler.collector.jsonc --env="" \
      --command "SELECT name, finished_at FROM jobs"
    ```

    In the rows `poll` and `ping`, you'll see a time from the last few minutes, in UTC.

## Console behind Cloudflare Access

19. In the Cloudflare dashboard, open **Zero Trust > Access controls > Policies** and select **Add a policy**. Enter a name, choose the action **Allow**, add an **Include** rule with the selector **Emails** and the email address that you use for Cloudflare, and select **Save**.

20. On the page [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), open `ai-frontier-status-admin`, select the tab **Access**, and select **Protect this Worker behind Access**.

21. Choose **All traffic**, select your new policy under **Authentication policy**, and select **Apply Access**.

22. In the Cloudflare dashboard, open **Zero Trust > Access controls > Applications**, select **Edit** for the new application, and copy the **Application Audience (AUD) Tag** under **Additional settings**.

23. Store the tag. The console takes only sign-ins that carry this tag.

    ```sh
    npx wrangler secret put POLICY_AUD --config wrangler.admin.jsonc --env=""
    ```

24. Deploy the console.

    ```sh
    npx wrangler deploy --config wrangler.admin.jsonc --env=""
    ```

    Wrangler prints the console's address and one line that starts with `schedule:`.

25. Open this address and sign in. The page **Operations console** appears.

26. Select **Send a test alarm** under **Email and alerts**. An email arrives, and its subject starts with `AI Frontier Status Alarm: test`.

## Public site

27. Check that the page [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) lists `ai-frontier-status-contact`.

28. Deploy the site. The build uses Google Chrome to draw the pictures for shared links.

    ```sh
    npx wrangler deploy --config wrangler.site.jsonc --env=""
    ```

    Wrangler prints the site's address.

29. Wait two minutes, then run the smoke test.

    ```sh
    node tools/bin/smoke-test.ts https://ai-frontier-status.YOUR-SUBDOMAIN.workers.dev
    ```

    Each line starts with `ok:`. If a line starts with `failed:` instead, you'll find the reason on the next line.

30. Open `/engineering` on the site and select **How it works**. The poller, the probes and the storage show their last run and `succeeded`.

You can also show who runs the board, in the footer and on the page **About**. Store the details as JSON in one line, such as `{ "name": "Jane Doe", "linkedin": "https://www.linkedin.com/in/jane-doe" }`. You can add `about`, a paragraph about you, and `resume`, the address of your resume.

```sh
npx wrangler secret put OWNER --config wrangler.site.jsonc --env=""
```

## Preview

Under `env.preview`, each Wrangler file describes a second board, which runs without the secrets. Its names end in `-preview`.

31. Create the storage for preview.

    ```sh
    npx wrangler d1 create ai-frontier-status-preview
    npx wrangler d1 create ai-frontier-status-submissions-preview
    npx wrangler r2 bucket create ai-frontier-status-snapshots-preview
    npx wrangler kv namespace create ai-frontier-status-pages-preview
    ```

    The last command prints the `id` of the namespace.

32. Write this `id` beside `PAGES` in each Wrangler file, under `env.preview`.

33. Write the address of preview, `https://ai-frontier-status-preview.YOUR-SUBDOMAIN.workers.dev`, beside `ORIGIN` in `wrangler.site.jsonc` and beside `SITE` in `wrangler.admin.jsonc`, under `env.preview` in both.

34. Create the tables of preview's database.

    ```sh
    npx wrangler d1 migrations apply DB --remote --config wrangler.collector.jsonc --env preview
    ```

35. Deploy the collector and the console.

    ```sh
    npx wrangler deploy --config wrangler.collector.jsonc --env preview
    npx wrangler deploy --config wrangler.admin.jsonc --env preview
    ```

    Without its secrets, the console answers every request with the status 403.

36. Check that the page [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) lists `ai-frontier-status-contact-preview`.

37. Deploy the site.

    ```sh
    npx wrangler deploy --config wrangler.site.jsonc --env preview
    ```

38. Wait 20 minutes, then run the smoke test with the address of preview.

    ```sh
    node tools/bin/smoke-test.ts https://ai-frontier-status-preview.YOUR-SUBDOMAIN.workers.dev
    ```

## Deploys from GitHub

The workflow [Deploy](../.github/workflows/deploy.yml) waits until the workflows CI and Gates have passed. Then a push to `dev` goes to preview and a push to `main` to production. Gates looks for personal details and for words that you list.

39. Sign in to GitHub.

    ```sh
    gh auth login
    ```

    gh prints `Logged in as` and your name.

40. On GitHub's page [Emails](https://github.com/settings/emails), select **Keep my email addresses private** and **Block command line pushes that expose my email**. The page shows the address that Gates accepts.

41. Set the name and the address of your commits.

    ```sh
    git config user.name YOUR-NAME
    git config user.email ID+YOUR-NAME@users.noreply.github.com
    ```

42. Create a repository of your own.

    ```sh
    git remote remove origin
    gh repo create ai-frontier-status --public --source .
    ```

    gh prints the address of the repository.

43. Store at least one word for Gates, such as the name of a private project. The command prints what to type and hides your typing.

    ```sh
    node tools/bin/hash-values.ts | gh secret set TERM_GATE_HASHES
    ```

    gh prints `Set Actions secret TERM_GATE_HASHES`.

44. Store your personal details for Gates in the same way, such as email addresses and phone numbers.

    ```sh
    node tools/bin/hash-values.ts | gh secret set PII_GATE_HASHES
    ```

45. In the repository's **Settings > Environments**, select **New environment** and create `preview`. Under **Deployment branches**, choose **Selected branches and tags** and add a rule for `dev`.

46. Create `production` in the same way, with a rule for `main`.

47. In `production`, select **Required reviewers**, enter your username, deselect **Allow administrators to bypass configured protection rules**, and select **Save protection rules**. Each deploy to production then waits for your approval.

48. On Cloudflare's page [Account API tokens](https://dash.cloudflare.com/?to=/:account/settings/api-tokens), create a token with two policies: **Editor** on **Specified Workers** for each Worker of the first table, and **Edit** on **Entire Account** for **D1**. Under **Token expiration**, choose when the token expires. Cloudflare shows the token once.

49. Store the token, which lets GitHub deploy to production.

    ```sh
    gh secret set CLOUDFLARE_API_TOKEN --env production
    ```

    gh hides what you paste.

50. Create a second token in the same way for the Workers whose names end in `-preview`, and store this one for preview.

    ```sh
    gh secret set CLOUDFLARE_API_TOKEN --env preview
    ```

51. Store the id of your Cloudflare account, which `npx wrangler whoami` prints.

    ```sh
    gh secret set CLOUDFLARE_ACCOUNT_ID --env production
    gh secret set CLOUDFLARE_ACCOUNT_ID --env preview
    ```

52. Store the address of each site. The smoke test after a deploy opens this address.

    ```sh
    gh variable set SITE_ORIGIN --env production
    gh variable set SITE_ORIGIN --env preview
    ```

    gh asks for each value.

53. Create both branches from the unchanged code.

    ```sh
    git push origin HEAD:dev HEAD:main
    ```

    CI and Gates start under **Actions**. CI's job **Branch rules** passes from your first pull request on.

54. Create the rules for both branches and for release tags.

    ```sh
    gh api "repos/{owner}/{repo}/rulesets" --input .github/protection/ruleset-dev.json
    gh api "repos/{owner}/{repo}/rulesets" --input .github/protection/ruleset-main.json
    gh api "repos/{owner}/{repo}/rulesets" --input .github/protection/ruleset-release-tags.json
    ```

    **Settings > Rules > Rulesets** lists all three.

55. Turn deploys on.

    ```sh
    gh variable set DEPLOYS --body on
    ```

56. Write your GitHub username, with the capitals that GitHub shows, into `.github/protection/environments.json` as the reviewer of `production`.

57. Commit your changes on a branch of their own. Prettier brings the files into the format that CI checks.

    ```sh
    git switch --create own-accounts
    npx prettier --write .
    git commit --all --message "Name other accounts"
    git push --set-upstream origin own-accounts
    ```

58. Open a pull request into `dev`.

    ```sh
    gh pr create --base dev --fill
    ```

    gh prints the address of the pull request.

59. Open this address, wait until the checks have passed, and select **Merge pull request** and **Confirm merge**. Under **Actions**, the run **Deploy** waits for CI and Gates, deploys preview and runs the smoke test.

60. Bring `dev` into `main` in the same way.

    ```sh
    gh pr create --base main --head dev --title "Deploy to production" --body ""
    ```

61. Open the new run **Deploy** under **Actions**, select **Review deployments** and `production`, and select **Approve and deploy**.

62. Store the live site's address for the whole repository too. The workflow Error budget reads the state of the budget there.

    ```sh
    gh variable set SITE_ORIGIN
    ```

## Rolling back

63. List the latest versions of the site.

    ```sh
    npx wrangler versions list --config wrangler.site.jsonc --env=""
    ```

    Wrangler prints the id, the time and the source of each version, the newest last.

64. Deploy the last version that worked, by its id.

    ```sh
    npx wrangler rollback VERSION-ID --config wrangler.site.jsonc --env=""
    ```

    Wrangler prints that this version `has been deployed to 100% of traffic`. The other Workers roll back with their own Wrangler files. The database stays as it is. Each version has its own secrets, so store a renewed key again if the version is older.

65. Run the smoke test again.

66. On GitHub, select **Revert** on the pull request that brought the change, and merge the new pull request. The next deploy then keeps the earlier code.

## Renewing a key or a token

These steps renew `RESEND_API_KEY`, `CLOUDFLARE_API_TOKEN` and the optional keys. Renew the token before it expires, so that GitHub can keep deploying.

67. Create a new value where the old one came from.

68. Store it under the same name, with the command that stored the old one. A Worker uses the new value at once, and GitHub from the next deploy on.

69. Try the new value: Resend's key with a test alarm, the token with a deploy, and a provider's API key with the next real request, which `/engineering/spending.json` shows.

70. Delete the old value where it came from.

## Optional keys

With an API key, the collector sends the provider one real request an hour, once you've set a **Monthly limit** in the console and **Real-request probes** is on. With a billing key and its id, the collector reads what the board spends there. Take the keys and the id of a provider from the same project, workspace or team. Each name is a link to the page where you'll find its value. Store each value under its name:

```sh
npx wrangler secret put OPENAI_API_KEY --config wrangler.collector.jsonc --env=""
```

| Provider   | API key                                                            | Billing key and id                                                                                                                                                                                                                     |
| ---------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenAI     | [`OPENAI_API_KEY`](https://platform.openai.com/api-keys)           | [`OPENAI_ADMIN_KEY`](https://platform.openai.com/settings/organization/admin-keys), [`OPENAI_PROJECT_ID`](https://platform.openai.com/settings/organization/general)                                                                   |
| Anthropic  | [`ANTHROPIC_API_KEY`](https://platform.claude.com/keys/api-keys)   | [`ANTHROPIC_ADMIN_KEY`](https://platform.claude.com/keys/admin-keys), [`ANTHROPIC_WORKSPACE_ID`](https://platform.claude.com/settings/workspaces)                                                                                      |
| Google     | [`GEMINI_API_KEY`](https://aistudio.google.com/apikey)             |                                                                                                                                                                                                                                        |
| SpaceXSI   | [`XAI_API_KEY`](https://console.x.ai/team/default/api-keys)        | [`XAI_MANAGEMENT_KEY`](https://console.x.ai/team/default/management-keys), [`XAI_TEAM_ID`](https://console.x.ai/team/default/settings/team)                                                                                            |
| DeepSeek   | [`DEEPSEEK_API_KEY`](https://platform.deepseek.com/api_keys)       |                                                                                                                                                                                                                                        |
| Cohere     | [`COHERE_API_KEY`](https://dashboard.cohere.com/api-keys)          |                                                                                                                                                                                                                                        |
| Perplexity | [`PERPLEXITY_API_KEY`](https://console.perplexity.ai/project/keys) |                                                                                                                                                                                                                                        |
| Meta       | [`META_API_KEY`](https://dev.meta.ai/), under **API keys**         |                                                                                                                                                                                                                                        |
| Cloudflare |                                                                    | [`CLOUDFLARE_BILLING_TOKEN`](https://dash.cloudflare.com/?to=/:account/settings/api-tokens) with **Read** on **Billing**, [`CLOUDFLARE_ACCOUNT_ID`](https://dash.cloudflare.com/?to=/:account/workers-and-pages) beside **Account ID** |
