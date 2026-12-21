# Historical private pilot instructions — superseded by PUBLIC_AI_SETUP.md

Do not follow the access-code setup below for the public AI release. The public AI update uses server-validated Turnstile instead.

# CrimeLens GTA v1.1 — update and secure AI pilot

This is a patch for the existing public edition, not a replacement for your local PostgreSQL/Qwen project. Your deployed v1.0 is unchanged. Do not copy this into the original local CrimeLensGTA folder.

## Stage 1 — apply the patch and test CSV downloads

Extract the ZIP into D:\BBM\Downloads\CrimeLensGTA_v1_1_Patch (make sure src, worker and public are immediately inside that folder). In PowerShell:

```powershell
$root = "D:\BBM\Downloads\CrimeLensGTA_Public_Edition"
$patch = "D:\BBM\Downloads\CrimeLensGTA_v1_1_Patch"
Set-Location $root
git status --short
git switch -c v1.1-ai
robocopy $patch $root /E /XJ /R:1 /W:1 /XD .git node_modules dist
if ($LASTEXITCODE -ge 8) { throw "Patch copy failed" }
git status --short
deno task build
deno task preview
```

Stop if the initial git status shows changes you did not expect. Stop if the folder or branch is wrong. Robocopy does not delete existing files. Open http://127.0.0.1:4173/ and use the analyst to compare Peel vehicle theft from 2015–2025. Expect +152.07%, 11 matching records and two download buttons. Compare Toronto vehicle theft and fraud in 2025 and verify the downloaded CSV has two data rows. Open CSVs in Excel. The AI form is intentionally hidden at this stage. Do not push to main yet.

## Stage 2 — prepare a secure Worker

Cloudflare Workers is a separate serverless backend; GitHub Pages remains your free static website. Create a Cloudflare account if needed. The pilot uses a SQLite-backed Durable Object as a persistent atomic quota ledger. Use an account/plan supporting this feature. Confirm current plan limits before deploying. Check Node.js (version 24 recommended):

```powershell
node --version
npm --version
```

If missing, install Node LTS from nodejs.org. Once ready, stop the Vite preview with Ctrl+C, then:

```powershell
Set-Location "D:\BBM\Downloads\CrimeLensGTA_Public_Edition\worker"
npx wrangler login
npx wrangler deploy
```

Save the Worker URL. If Wrangler asks to install its command package, review and approve it. Without both secrets, the backend rejects API requests. Do not paste credentials into the code, GitHub or chat.

## Stage 3 — set up OpenAI only after you confirm the billing choices

Use a separate OpenAI API project and restricted project API key with access to the Responses API and intended model (gpt-6-luna; verify model access/pricing in your API account before purchasing credits). If you choose prepaid billing, start with the minimum amount available (previously $5 USD), disable automatic recharge and set project budget alerts. OpenAI budget alerts are not a guaranteed hard spending cap, and billing updates can be delayed. Do not use a key shared with other applications.

Generate a strong random private demo code (at least 16, at most 128 characters). Store it in a password manager. In the worker directory:

```powershell
npx wrangler secret put DEMO_ACCESS_CODE
npx wrangler secret put OPENAI_API_KEY
```

Paste the appropriate secret only into the hidden Wrangler prompt. Do not print it. No secrets belong in ai-config.json.

## Stage 4 — connect the local preview

In the public edition folder, edit public/ai-config.json using your actual Worker URL:

```json
{"endpoint":"https://YOUR-ACTUAL-WORKER-URL/analyse-question"}
```

Use the exact HTTPS URL reported by Wrangler, not the example. Rebuild and preview. The form appears when an endpoint is configured. The allowed browser origins include GitHub Pages and local Vite preview/dev. Actual security relies on the secret access code and quota, not CORS alone.

Test these questions with the private code:
- How did vehicle theft change in Peel from 2015 to 2025? Review plan: offence 220, Peel, 2015–2025, trend. Click Run this comparison; expect +152.07%.
- Compare fraud and vehicle theft in Toronto in 2025. Expect 453.94 and 239.8 rates per 100k.
- What was the crime rate in 2010? Expect clarification, no numerical result.
- Predict the crime rate next year. Expect unsupported.
- Try a wrong access code. Expect rejection without spending model tokens.

The model receives the question and dashboard context, not the code, entire crime dataset or database access. It cannot call tools or generate published statistics. The user reviews the scope before the deterministic engine runs. The site displays an appropriate error when access, quota, network or model output fails. Manual comparisons still work.

Privacy: do not enter confidential or identifiable data. Questions are transferred to OpenAI with store:false, which is not a blanket zero-retention guarantee. The ledger keeps counters with daily keyed hashes of connecting IPs, not raw IP addresses or questions. Review the provider's privacy/data-control settings before inviting users.

## Cost and trial limits

The Worker reserves a request before each API attempt (including unsuccessful attempts). Limits: eight attempts per visitor per UTC day, 30 across the demo per UTC day, and 300 attempts across the lifetime of the persistent quota ledger. One bounded OpenAI call per reservation, no retries, 700 max output tokens, request payload <= 50 KB. These are conservative request limits for a small pilot, not a mathematical spending guarantee. Actual costs depend on token use and the current API price. Do not reset the lifetime ledger or share the access code publicly; only use the dedicated key for this pilot. Revoke the key or remove it from the Worker to immediately disable fresh AI calls. Keep auto-recharge off. The public statistics do not use the API and remain free.

## Stage 5 — release after the live trial passes

With the local tests complete, inspect git diff and git status; confirm no secrets, .dev.vars, .wrangler or other private files are staged. Run the automated tests with Node.js 24 (PowerShell):

```powershell
node --test tests/public-data.test.mjs tests/v1-1.test.mjs
deno task build
git add .
git diff --cached --stat
git commit -m "Add optional AI interpretation pilot and analysis CSV exports"
```

Only when ready to intentionally publish, merge the branch into main and push. GitHub Actions will rebuild and deploy. The optional pilot will appear but only people with the demo code can use it. The statistical analyst remains open to all. Confirm the website from another device with your PC off. The Worker code is in the repo but GitHub Pages does not deploy the Worker automatically. Verify that separately.

To turn off the AI form, set the endpoint back to an empty string, build, commit and push. To stop new API calls even before Pages redeploys, delete the Worker API secret or revoke the key. Do not delete the ledger to obtain more quota.

## Testing status

Unit tests cover deterministic calculations, catalogue matching, exports, validation, mocked API requests and SQLite quotas. Actual OpenAI responses, live billing, Cloudflare deployment and production access must be tested with your own accounts before release.
