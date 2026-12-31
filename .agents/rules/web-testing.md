---
trigger: always_on
---

- Web Testing & Cloudflare Pages Deployment:
  - Fixed Production URL: `https://gemledger-26.pages.dev/` (Cloudflare Pages project: `gemledger-26`, Production branch: `main`, Direct Upload mode).
  - Auto-Deploy After Every Verification: After every code change once `npm run typecheck` and `npm test` pass (and whenever the user asks for web testing / "網頁測試"), do NOT ask first and do NOT start a local `localhost` dev server unless explicitly requested. Instead, immediately:
    1. Ensure `npm run typecheck` and `npm test` have both passed for the current changes.
    2. Build the static web bundle with `npx expo export --platform web`.
    3. Deploy `dist/` to the `main` branch using `.\node_modules\.bin\wrangler.cmd pages deploy dist --project-name gemledger-26 --branch main` (never deploy to `no-transcribe`).
    4. Provide `https://gemledger-26.pages.dev/` (and the deployment-specific preview URL) in the response for immediate mobile/browser testing.
  - Git Sync Policy: Do NOT run `git commit` or `git push` automatically during web testing or auto-deploy unless the user explicitly asks to commit or push.
