# BriefReady

**Turn a client message into a brief both sides can check.** BriefReady helps freelancers clarify scope before estimating work, then compare later requests against what the client approved.

> “I need a modern website for my bakery. It should have delivery and booking. ASAP.”

Delivery is explicit. A five-kilometre radius, a payment gateway and a launch date are still open. BriefReady keeps the source text, asks targeted questions and records the answers. Choosing UPI, for example, can lead to a question about **when** customers pay. Changing that decision removes follow-ups that no longer apply.

## Run locally

Use Node.js 24 with npm. The text workflow runs without API keys, model downloads or registration.

```sh
git clone https://github.com/AlgoFlora/BriefReady.git
cd BriefReady
npm ci
npm run build
npm run demo
```

Open [BriefReady](http://127.0.0.1:3217/). For development, run `npm run dev` and open [port 3000](http://localhost:3000/). Use the same hostname to return to your workspace.

## Try the complete flow

1. Select **New project → Bakery website → Check privacy**. Review the masked preview and select **Create project**.
2. Launch the quiz on this sample. Choose time-slot booking and UPI, then change your answer to see the follow-ups adapt. Use **Not sure** for open decisions and submit.
3. Return to **Dashboard → Projects**. Open the project and compare its clarity score, project map and brief. Download a PDF.
4. For a real client, use **Quiz & Client Link** to select questions and publish a link. After approval, use **Scope Guard** to review a new request such as “Can we add a mobile app?” An accepted amendment creates a new baseline and preserves the earlier one.

**Tour** replays the five guided actions. The saved quiz writes answers to the project. **Quiz sandbox** runs practice analysis in the browser and only sends the request when you choose to save and share a fresh quiz.

## How to inspect the implementation

| Question | Where to look |
| --- | --- |
| What evidence supports a requirement? | [Analysis stages](src/lib/pipeline/orchestrator.ts), [quote verification](src/lib/pipeline/stage3.ts) and [brief composition](src/lib/compose/brief.ts) |
| What changes when a client edits an answer? | [Adaptive quiz](src/lib/quiz/engine.ts) and [client API](src/app/api/client/[token]/route.ts) |
| How is approved scope preserved? | [Amendment decisions](src/lib/db/changes.ts) and [scope tests](tests/unit/quiz-and-scope.test.ts) |
| How are workspaces separated? | [Browser cookie](src/lib/security/workspace.ts), [Database queries](src/lib/db/repositories.ts) and [HTTP lifecycle tests](tests/e2e/workspace.spec.ts) |

## Verification

```sh
npm run typecheck
npm run test:coverage
npm run build
npx playwright install chromium
npm run test:e2e
```

| Check | What it exercises |
| --- | --- |
| [Vitest](vitest.config.ts) | Extraction, evidence checks, adaptive answers, scope decisions, React interactions and mocked provider failures. Use `npm test` for a faster run without coverage. |
| [Database tests](tests/unit/database-persistence.test.ts) | Nested rollback and reopening a temporary SQLite file with saved versions and client links. |
| [Playwright](playwright.config.ts) | Owner and client workflows against the production build, including a corrected answer, approval, amendment and revocation. |
| [Accessibility](tests/e2e/accessibility.spec.ts) | Automated axe checks on public pages, all eight saved project sections and a client question. Manual keyboard, screen reader and device checks are still useful. |

The coverage report at `coverage/index.html` measures Vitest against the whole `src/` tree. Playwright runs separately. Its browser and API activity is outside that percentage.

For cross-browser checks, install the additional engines once with `npx playwright install firefox webkit`, then run `npm run test:e2e -- --browser=firefox` and `npm run test:e2e -- --browser=webkit` separately. These runs share a local test port. Leave `PLAYWRIGHT_CHANNEL` unset for both.

If Google Chrome is installed on macOS, use `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` to run the suite with it. Layout tests capture synthetic projects at 320×568, 390×844 and 1440×900 under `test-results/`.

The HTTP suite starts the production build on port 3478 with its own SQLite database. The browser suite exercises navigation, responsive tour positioning, quiz branching, approvals and exports. Optional media integration tests require English website examples named `data/demo/test.png`, `test.wav` and `test.mp4` in the same directory, plus the local models. Set `REQUIRE_LOCAL_MODELS=1` to require MiniLM in the integration tests.

**Quality checks → Run checks** evaluates [30 fixed examples](src/lib/eval/golden-set.ts) using the offline rules. [The evaluator](src/lib/eval/runner.ts) checks source references, unsupported confirmations, expected terms, ambiguity and misleading instructions. These are regression cases. They do not measure accuracy across arbitrary real clients. The clarity score describes coverage of decisions, and human approval remains a separate step.

## Models and privacy

Check **Settings → Analysis engine** to see the current provider. No key is required for the offline workflow. The optional [server adapter](src/lib/llm/adapter.ts) checks OpenAI, Anthropic and Gemini keys in that order. Set just one in a private server environment. Never put keys in browser code.

Project creation, replies and text extracted from uploads can use hosted analysis. The server sends masked text and numbered passages to extract requirements, checks verified items for contradictions and asks for alternative meanings of unclear phrases. If a hosted step fails validation or is unavailable, the pipeline can use its local rules. The privacy preview itself performs no hosted analysis. The quiz sandbox's local trial and the fixed quality checks use offline rules.

- Run `npm run models` once to download MiniLM for question ranking and Whisper for English transcription. Image OCR uses Tesseract. Audio and video analysis covers the first five minutes. Check extracted text before sharing.
- Optional hosted analysis uses one provider key and a supported model ID in `.env.local`. See [.env.example](.env.example). Restart after changing configuration. [Health](http://127.0.0.1:3217/api/health) reports database availability and provider configuration. It does not validate credentials. Unit tests mock provider responses.
- Review sensitive content before submission. The server stores the original message, extracted text and project history. Media workers use temporary files. The masking preview cannot guarantee removal of all personal information.
- A random HTTP-only cookie grants access to this browser’s workspace for one year. Clearing it or changing browser profiles loses access. Use **Settings → Delete all projects** before clearing cookies if you want to erase the workspace contents. The previous account database is left untouched. The new default database is `data/workspaces.db`.
- For self-hosted SQLite, use a Node server with persistent writable storage for SQLite, the link secret and any installed models. A static export or ephemeral filesystem cannot preserve this workflow. Keep `data/` and environment files private. Set a stable `BRIEFREADY_SECRET` on hosted servers. Use HTTPS and restrict access to the demo if it contains real client information.

## Deploy to the existing Netlify project

1. Confirm the existing site is connected to the intended repo and production branch. Keep its domain. [netlify.toml](netlify.toml) uses Node 24, `npm run build` and `.next`. Deploy the full Next.js app so the API routes run as functions.
2. Check **Data & Storage → Database** and the existing schema before deploying. Back up any existing data. Use [Netlify Database](https://docs.netlify.com/build/data-and-storage/netlify-database/getting-started/) and review the [initial migration](netlify/database/migrations/0001_briefready.sql). The migration creates workspace tables. It does not import SQLite data or convert old user accounts. An existing table with an incompatible schema needs a separate migration.
3. Set a private, stable `BRIEFREADY_SECRET` of at least 32 random characters for Functions. Preserve any existing valid value so issued links stay readable. Leave `BRIEFREADY_CLIENT_URL` unset for same-origin links. Leave `BRIEFREADY_POSTGRES_URL` unset so the SDK uses the database branch for each deploy. Provider keys are optional.
4. Test a preview first. Verify `/api/health` returns HTTP 200 with `postgres-ready` and `linksReady: true`. Create a disposable project, open its quiz in another browser profile, approve it, then reopen the owner workspace and export a PDF. Check persistence after a redeploy. Promote only after these checks and repeat on the existing domain.

The Netlify build uses rule-based question ordering and accepts TXT, MD, DOCX and text-based PDF files up to 4 MB to allow for [function payload limits](https://docs.netlify.com/build/functions/configuration/). Paste transcripts for other media. MiniLM, image OCR, speech and video processing require the local model tools. Hosted builds return HTTP 503 from the health endpoint if the database or link secret is unavailable.

For local hosted-mode QA, create a disposable PostgreSQL database on 127.0.0.1 and apply the migration with psql. Export its connection string as `BRIEFREADY_TEST_POSTGRES_URL`. Run `NETLIFY=true npm run build` followed by `NETLIFY=true npm run test:e2e`. Test records remain in that database. Unset the test URL before running the default SQLite suite. Run one browser suite at a time.

## Share a local quiz by phone

Keep the app running. To expose the quiz through a temporary Cloudflare tunnel, run the following in another terminal.

```sh
npm exec -- cloudflared bin install
npm run share
```

Send the full HTTPS link privately or show the QR code. Anyone holding the link can respond. The [sharing proxy](scripts/share.cjs) forwards client pages, their assets and the client API. Restarting the tunnel can change the address. Revoke individual links in the project or run `npm run stop:share` to stop sharing.
