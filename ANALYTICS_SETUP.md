# CrimeLens GTA v1.2 — private AI request analytics

Prerequisite: the existing public AI is working, with the unrestricted-daily update and 300 shared lifetime attempt ceiling. This patch does not change the quota, Turnstile secrets, OpenAI model, data snapshot, map, or production site key. It does not create a public admin API or put analytics records in GitHub.

## What is recorded

The private Cloudflare D1 table records one event per quota-accepted AI attempt: UTC timestamp, outcome (pending, ready, clarification, unsupported, error), HTTP and upstream status, elapsed milliseconds, reported input/output tokens if the model supplies them, and validated requested offence codes, services, time range and comparison type. Clarifications carry only the predefined clarification code. Count rows as *attempts*, not unique people, visits, or completed browser analyses.

The optional checkbox is off by default and resets on submission. Only a successfully interpreted question can retain its text with explicit consent. Some obvious contact details, URLs and sensitive identifier patterns are excluded; this is not a guarantee of de-identification. Do not enter private or identifiable data. A daily 03:00 UTC cleanup clears retained question wording after 30 days (up to the next daily run); structured metrics are retained. Cloudflare's recovery backups may retain previous states longer (7 days on Workers Free or 30 days on Workers Paid at the time this patch was prepared; verify your plan). Review the database periodically and avoid exporting or sharing consented raw text. This pilot is not human-participant research consent.

No raw IP, visitor hash, verification token, access code, API key, full model output or question text without opt-in is recorded in D1. The pre-existing quota ledger separately contains daily keyed IP hashes, redeemed token hashes and counters, as before. Analytics are best-effort: if D1 is unavailable, AI continues working and a row can be missing or remain pending. Requests rejected before quota reservation, unsubmitted draft text, manual analysis, and historical requests before this patch are not tracked.

## 1. Install and test the code
Download the patch ZIP to D:\BBM\Downloads. Ensure your existing project is on main and clean before starting; stop unexpected changes and keep a backup if needed. If Wrangler tail is open, stop it with Ctrl+C.

```powershell
$root = "D:\BBM\Downloads\CrimeLensGTA_Public_Edition"
$patch = "D:\BBM\Downloads\CrimeLensGTA_v1_2_Analytics_Patch"
cd $root
git status --short
git branch --show-current
git switch -c v1.2-analytics
Expand-Archive -Path "$patch.zip" -DestinationPath $patch -Force
robocopy $patch $root /E /XJ /R:1 /W:1 /XD .git node_modules dist
if ($LASTEXITCODE -ge 8) { throw "Patch copy failed" }
node apply-analytics.mjs
node --test tests/*.test.mjs
deno task build
```

Expect 24 tests to pass (17 existing plus 7 analytics tests). The updater keeps your existing working Worker handler model and payload, adding request analytics around it. If code markers are not found, stop before deployment and share the error text, not secrets. The production build must be verified on your machine. Do not publish yet.

## 2. Create and connect the private database

```powershell
cd "D:\BBM\Downloads\CrimeLensGTA_Public_Edition\worker"
npx.cmd wrangler d1 create crimelens-analytics --binding ANALYTICS --update-config
```

If Wrangler prompts to update the config, approve. If the database already exists, don't create another; use `npx.cmd wrangler d1 list` and connect the existing UUID using the printed TOML binding. Verify `worker/wrangler.toml` has exactly one corresponding D1 stanza:

```toml
[[d1_databases]]
binding = "ANALYTICS"
database_name = "crimelens-analytics"
database_id = "YOUR-ACTUAL-UUID"
```

The ID is a database resource identifier, not an API token. Do not put any credentials in this file. Keep the original Worker name, secrets, allowed origins, durable object and migration settings.

Initialize the schema from the checked-in SQL file, which creates a table and index without deleting data:

```powershell
npx.cmd wrangler d1 execute ANALYTICS --remote --file analytics-schema.sql
cd ..
node configure-analytics.mjs
```

The config helper checks the real database binding and appends the daily cleanup schedule. If it reports an error, do not deploy; fix the binding first. Verify the database table using:

```powershell
cd worker
npx.cmd wrangler d1 execute ANALYTICS --remote --command "SELECT COUNT(*) AS logged_requests FROM ai_requests"
```

A newly created database should have zero events. Do not export any questions into the repository.

## 3. Deploy the Worker, then publish the website

```powershell
npx.cmd wrangler deploy
cd ..
git status --short
git add .gitignore README.md ANALYTICS_SETUP.md apply-analytics.mjs configure-analytics.mjs src/AiQuestionForm.tsx tests/analytics.test.mjs worker/handler.mjs worker/index.mjs worker/analytics.mjs worker/analytics-schema.sql worker/wrangler.toml
git diff --cached --stat
git commit -m "Add private opt-in question analytics and request reliability metrics"
git switch main
git merge --ff-only v1.2-analytics
git push origin main
```

Expect the same Worker URL, plus the D1 binding and scheduled trigger. Wait for GitHub Actions to go green. Review staged files and do not commit any database exports or keys.

## 4. Verify three new public AI requests

Open https://bk532004.github.io/CrimeLensGTA/ in a private browser window and check the optional text-retention checkbox is unchecked.

1. Ask the Peel vehicle theft historical question without checking the box. Confirm the answer +152.07%; its row should have outcome ready but null question_text.
2. Ask the Toronto vehicle theft versus fraud question, this time explicitly checking the optional box. A successful ready event may store that exact public-statistics question.
3. Ask a question about 2010. Confirm the clarification event has no saved question text.

All three consume shared AI allowance. No new daily request cap was added.

## 5. View usage privately in Cloudflare

Cloudflare Dashboard > Storage & databases > D1 > crimelens-analytics > Console (the exact menu labels may vary). Run SQL queries there, or from your authenticated PowerShell with Wrangler:

```powershell
cd "D:\BBM\Downloads\CrimeLensGTA_Public_Edition\worker"

# Request outcomes and average latency:
npx.cmd wrangler d1 execute ANALYTICS --remote --command "SELECT outcome,COUNT(*) AS attempts,ROUND(AVG(elapsed_ms),0) AS mean_ms FROM ai_requests GROUP BY outcome"

# Daily request volume:
npx.cmd wrangler d1 execute ANALYTICS --remote --command "SELECT substr(created_utc,1,10) AS day_utc,COUNT(*) AS attempts FROM ai_requests GROUP BY day_utc ORDER BY day_utc DESC"

# Requested categories (one event may request multiple categories):
npx.cmd wrangler d1 execute ANALYTICS --remote --command "SELECT j.value AS offence_code,COUNT(*) AS requests FROM ai_requests a,json_each(a.offence_codes) j WHERE a.outcome='ready' GROUP BY j.value ORDER BY requests DESC"

# Recent attempts with private opt-in flag, without exposing question text:
npx.cmd wrangler d1 execute ANALYTICS --remote --command "SELECT created_utc,outcome,offence_codes,police_services,start_year,end_year,question_text IS NOT NULL AS text_retained FROM ai_requests ORDER BY created_utc DESC LIMIT 20"

# Consented text: PRIVATE use only; do not paste the output into ChatGPT or GitHub:
npx.cmd wrangler d1 execute ANALYTICS --remote --command "SELECT created_utc,question_text FROM ai_requests WHERE question_text IS NOT NULL AND created_utc>strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days') ORDER BY created_utc DESC LIMIT 20"
```

## 6. Export structured request data to Excel locally, if desired

Exact question wording is excluded from this export. The folder is excluded via .gitignore. Open the CSV in Excel; don't publish potentially sensitive individual-level usage rows.

```powershell
$dest = "D:\BBM\Downloads\CrimeLensGTA_Public_Edition\analytics-exports"
New-Item -ItemType Directory -Force $dest | Out-Null
$result = npx.cmd wrangler d1 execute ANALYTICS --remote --json --command "SELECT created_utc,outcome,http_status,upstream_status,elapsed_ms,input_tokens,output_tokens,mode,offence_codes,police_services,start_year,end_year,clarification_code FROM ai_requests ORDER BY created_utc" | ConvertFrom-Json
$result.results | Export-Csv -NoTypeInformation -Encoding UTF8 "$dest\ai_requests.csv"
```

To disable text retention, remove the consent control and change beginAnalytics to never capture text, rebuild/redeploy, then review authorized retention cleanup. Analytics are not a spending guarantee. The existing 300 lifetime limit remains; monitor OpenAI usage and disable auto-recharge. Cloudflare D1 free-plan limits are much larger than this small pilot, but verify your account's plan. If analytics fails, do not delete/reset the existing quota ledger.
