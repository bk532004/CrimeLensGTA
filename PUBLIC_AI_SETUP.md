# CrimeLens GTA v1.1 — public AI rollout

This update is for your existing v1.1 AI public edition in D:\BBM\Downloads\CrimeLensGTA_Public_Edition. It does not touch the original PostgreSQL/Qwen project or the public dataset. No visitor password is required; Cloudflare Turnstile is validated server-side before any paid API attempt. The public dashboard, statistical controls, and CSV exports still work without AI.

## 1. Check your existing project and back it up

Stop your Vite preview with Ctrl+C if it is running. Open PowerShell.

```powershell
cd "D:\BBM\Downloads\CrimeLensGTA_Public_Edition"
git branch --show-current
git status --short
```

If still on v1.1-ai, continue on that branch. If on main with a clean working tree, run `git switch -c v1.1-public-ai`. If you have unexpected uncommitted changes, stop and inspect them. Keep the public edition and local full project separate.

Download CrimeLensGTA_v1_1_Public_AI_Patch.zip into D:\BBM\Downloads. Run:

```powershell
$root = "D:\BBM\Downloads\CrimeLensGTA_Public_Edition"
$patch = "D:\BBM\Downloads\CrimeLensGTA_v1_1_Public_AI_Patch"
$backup = "D:\CrimeLensGTA_Backups\Public_AI_PrePatch_$(Get-Date -Format yyyyMMdd_HHmmss)"
New-Item -ItemType Directory -Force $backup | Out-Null
robocopy $root $backup /E /XJ /R:1 /W:1 /XD node_modules dist .git .wrangler /XF .env .env.* .dev.vars .dev.vars.*
if ($LASTEXITCODE -ge 8) { throw "Backup failed" }
Expand-Archive -Path "D:\BBM\Downloads\CrimeLensGTA_v1_1_Public_AI_Patch.zip" -DestinationPath $patch
robocopy $patch $root /E /XJ /R:1 /W:1 /XD .git node_modules dist
if ($LASTEXITCODE -ge 8) { throw "Patch copy failed" }
Set-Location $root
node apply-public-ai.mjs
node --test tests/public-data.test.mjs tests/v1-1.test.mjs
deno task build
```

The updater changes the authentication clauses in your existing worker/handler.mjs without overwriting your functioning OpenAI model and API payload configuration. If the updater says it cannot find expected code, STOP; don't deploy. Share the error text, never credentials. The old secret DEMO_ACCESS_CODE remains internal ONLY as the HMAC key for daily IP hashes; it is no longer a password and cannot authorize a request. Keep it in Cloudflare so the same visitor counters are used. Never put it in the repository or site.

All 17 automated tests should pass. A Vite chunk-size warning is not a build failure. The AI form is initially hidden until the public site key is configured. Do not push yet.

## 2. Create Cloudflare Turnstile widget

In https://dash.cloudflare.com/ open Turnstile and select Add widget.

- Widget name: CrimeLens GTA Public AI
- Region: Rest of World
- Hostname: bk532004.github.io (not the path /CrimeLensGTA/ or the Worker domain)
- Widget mode: Managed
- Pre-clearance: No/off, if offered

Click Create. Two values appear:

- **Site key**: public, safe in ai-config.json.
- **Secret key**: private, only entered into Wrangler's secret prompt.

Production uses the GitHub Pages hostname. If Cloudflare allows temporary localhost or 127.0.0.1 entries, you can add one for local live testing; remove that temporary entry after testing. If it doesn't allow them, do not weaken the production configuration or use test credentials. Test the real widget on the deployed GitHub Pages URL instead. Manual analytics can still be tested locally.

## 3. Install the Turnstile secret in the existing Worker

In PowerShell:

```powershell
cd "D:\BBM\Downloads\CrimeLensGTA_Public_Edition\worker"
npx.cmd wrangler secret put TURNSTILE_SECRET_KEY
```

At the secret prompt paste the Turnstile SECRET KEY, not its site key. Do not type it into a shell command, paste it into the chat or show it in a screenshot. Keep your existing OPENAI_API_KEY and DEMO_ACCESS_CODE secrets, and the existing Worker name and SQLite Durable Object migration. Do not create a second Worker or delete its quota ledger.

```powershell
npx.cmd wrangler secret list
npx.cmd wrangler deploy
```

You should see the same Worker URL https://crimelens-gta-ai.crimelens-gta.workers.dev and all three secret names (not values). Requests with no verification token must now fail before any paid API call. Any already-published older, password-based AI form will temporarily fail; the manual dashboard is unaffected.

## 4. Configure the public site key and build

```powershell
cd "D:\BBM\Downloads\CrimeLensGTA_Public_Edition"
notepad public\ai-config.json
```

Replace the empty value of turnstileSiteKey with the public SITE KEY. Keep the Worker endpoint exactly as supplied:

```json
{
  "endpoint": "https://crimelens-gta-ai.crimelens-gta.workers.dev/analyse-question",
  "turnstileSiteKey": "PASTE_PUBLIC_SITE_KEY_HERE"
}
```

Save and close Notepad. Do not put the Turnstile secret or OpenAI key in this file.

```powershell
node --test tests/public-data.test.mjs tests/v1-1.test.mjs
deno task build
deno task preview
```

Open http://127.0.0.1:4173/ and refresh. If a preview is already running, use the existing URL rather than launching a second one. The form should have a verification widget, no password field. For local previews that aren't on an authorized hostname, the widget may reject verification rather than allow an exception. This is expected; use the hosted website for your live test. Stop preview with Ctrl+C before publishing.

## 5. Review, commit and deploy

Before publishing, confirm your source data redistribution rights and attribution. Inspect the actual patch with git status and git diff. Check that ai-config.json contains only the public endpoint and site key. No private keys, passwords, database files or debug dumps should be staged.

```powershell
git status --short
git diff --stat
git add .github .gitignore README.md V1_1_SETUP.md PUBLIC_AI_SETUP.md apply-public-ai.mjs public/ai-config.json src tests worker
git diff --cached --stat
git diff --cached --name-only
git commit -m "Open CrimeLens AI to public visitors with Turnstile and protected quotas"
git branch --show-current
```

Only once this is your intended release, merge the finished branch into main (use its actual name):

```powershell
git switch main
git merge v1.1-ai
git push origin main
```

If you created v1.1-public-ai instead, use that name in git merge. If main already has the commit, there is no merge needed. Watch the GitHub Actions workflow for green status. GitHub Pages does not deploy the Worker itself.

## 6. Verify the public version

Open https://bk532004.github.io/CrimeLensGTA/ in a private window or a second device. Make sure the manual dashboard and downloads still work. The AI form should appear without any password field. Complete the Turnstile check if prompted.

Try this valid question once:
- How did motor vehicle theft rates change in Peel between 2015 and 2025?
- Review the plan and run the comparison. Expected cumulative change +152.07%, 11 source records.
- Compare motor vehicle theft and fraud in Toronto in 2025. Expected 239.8 and 453.94 per 100k; two evidence rows.
- What was Toronto's crime rate in 2010? Expected clarification, not fabricated statistics.

These use the shared lifetime AI allowance, even if the API fails; there are no daily restrictions. Avoid exhausting the shared allowance while testing. The free statistics don't count against AI quotas.

To test server-side rejection without using the AI allowance (in PowerShell):
```powershell
$uri = "https://crimelens-gta-ai.crimelens-gta.workers.dev/analyse-question"
try {
  Invoke-RestMethod -Uri $uri -Method Post -Headers @{Origin="https://bk532004.github.io"} -ContentType "application/json" -Body '{"question":"What was total crime in 2025?","turnstile_token":"invalid-test-token","context":{"year":2025,"offence_code":"0","services":["Toronto"]}}'
} catch {
  [int]$_.Exception.Response.StatusCode
}
```
Expect 403 (invalid verification), never 200. A 503 means verification or configuration is unavailable and requires checking; requests fail closed.

## Budget, abuse prevention and emergency stop

- No restrictions per network or per day. The shared 300 lifetime reservation ceiling across the existing ledger remains, including earlier pilot attempts. The ledger continues counting daily and daily network-hash usage for diagnostics; those counters are not individual people and no longer block requests.
- Verification must succeed with the expected hostname/action before reserving quota. A hashed redeemed token is atomically recorded with the reservation, blocking concurrent reuse even if Turnstile redemption state has not propagated.
- One paid model request per reservation; failed API attempts still count. No automatic retries. The pre-existing model/payload settings are preserved. Costs depend on the actual model and token use; a request cap is not a guaranteed dollar cap. Keep a dedicated project/key and auto-recharge off, monitor the balance and usage, and don't treat budget alerts as an enforceable spending ceiling.
- To disable paid AI immediately for new requests, revoke the OpenAI project key or delete the Worker OPENAI_API_KEY secret. A request already in flight may finish. To hide the form, clear turnstileSiteKey in ai-config.json and push a new build. The dashboard and free analyst continue to work.
- Turnstile is a bot mitigation, not proof of a unique human; people can share networks and attackers may have multiple IPs. No personal or confidential data should be entered. The OpenAI request contains the question and dashboard context, not verification credentials. No new raw IP or question logging was added.

## Verification record for this patch

17 Node.js 24 tests passed on the recovered v1.0+v1.1 source with the update applied, including invalid verification, origin checks, replay rejection, persistent quotas, and all numerical/export checks. Live Cloudflare verification, real model responses, and the production frontend build must still be tested with your own account and existing installed dependencies. The build environment for this patch could not retrieve its uncached Vite dependencies.
