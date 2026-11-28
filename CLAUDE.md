# aggiovato — portfolio

Personal portfolio of Heber Alejandro Lugo. Astro 7 · TypeScript strict · Content Collections + Markdoc ·
CSS tokens · static output · English (default) + Spanish (`/es/`) + Italian (`/it/`).

- **Spec:** `docs/especificacion.md` (Spanish, **local only**, gitignored like all of `docs/`). Design and
  content decisions come from it; cite sections (§n). Never commit it.
- **Language:** site copy in English, Spanish and Italian via `src/i18n/`; **all code comments in English**;
  `.claude/` and README in English; the local spec in Spanish.
- Logo: «Soft Ascent» (src/assets/brand/, drawn in Figma), rendered by `LogoMark` (body in
  `currentColor`, accent in peach; `micro` ≤ 28 px; pads become flames in flight). Icons and the email
  logo in `public/` come from the same files. The planet is still provisional.
- Case study images (`src/assets/projects/<slug>/`), Jupiter (`src/assets/hero/`) and the logo are
  versioned. Design references (`docs/referencias/`) are local only. `npm run assets:placeholders`
  stays as a safety net for a referenced image that is missing.

## Environment

- Node 24 via nvm (`source ~/.nvm/nvm.sh && nvm use`); Astro 7 does not start on Node 22.22.
- Dev server in the background: `npx astro dev --background` (`astro dev stop|status|logs`). Drafts are visible in dev.
- Git: remote `git@github-aggiovato:aggiovato/portfolio.git` (SSH alias for the **aggiovato** key),
  local identity `Aggiovato <aggiovato@gmail.com>`. Never use the global (work) identity here.
  Commit or push only when asked.

## Commands

| Task                      | npm                                      | Task (go-task)                    |
| ------------------------- | ---------------------------------------- | --------------------------------- |
| Types + content schemas   | `npm run check`                          | `task check`                      |
| Lint / format check       | `npm run lint` / `npm run format:check`  | `task lint` / `task format:check` |
| Unit + component tests    | `npm test`                               | `task test`                       |
| E2E (prod build + drafts) | `npm run test:e2e`                       | `task test:e2e`                   |
| Build + draft leak check  | `npm run build && npm run verify:drafts` | `task verify:drafts`              |
| Performance budget        | `npm run build && npm run perf:budget`   | `task perf:budget`                |
| Everything, CI order      | —                                        | `task preflight`                  |
| Default share images      | `node scripts/og-default.mjs`            | —                                 |
| Newsletter email HTML     | `node scripts/emails.mjs`                | —                                 |
| Note covers (diagrams)    | `node scripts/note-covers.mjs`           | —                                 |

CI: `.github/workflows/ci.yml` (quality → build → e2e → deploy). PRs get a Cloudflare preview; a push
to `main` is tested only; a version tag `vX.Y.Z` (from `task release:patch|minor|major` on an up-to-date `main`, after
writing «Unreleased» in `CHANGELOG.md`) is checked against `package.json` and the changelog, deployed to
production, and gets a GitHub Release when it is minor or major. Hosting: Cloudflare Workers static
assets (`wrangler.jsonc`, worker `portfolio`), deployed by `.github/workflows/deploy.yml` from the
tested `dist/`; secrets `CLOUDFLARE_API_TOKEN` (Workers Scripts: Edit) and `CLOUDFLARE_ACCOUNT_ID`.
Netlify stays as a backup host: the repository variable `DEPLOY_TARGETS` picks where deploys go
(`cloudflare` by default, `netlify`, or `cloudflare,netlify`), with `NETLIFY_AUTH_TOKEN` and
`NETLIFY_SITE_ID`. No host builds on its own. `task serve:cf` serves a build as Cloudflare does.
Headers and redirects live in `public/_headers` and `public/_redirects` (both hosts read them). Every Monday
`.github/workflows/links.yml` checks every link of the built site with lychee (`lychee.toml`) and
opens or refreshes one `broken-links` issue; it never blocks CI.

## Sharing and newsletter

- Site URL: `SITE_URL` in `astro.config.mjs` (`https://aggiovato.dev`, the Worker's custom domain in `wrangler.jsonc`; no `workers.dev` address);
  canonical links, hreflang, sitemap, feeds and share images derive from it. `robots.txt` is an endpoint.
- Share images: `src/lib/share-image.ts` makes every page's `og:image` a 1200×630 JPEG (the cover
  fitted whole, or `src/assets/og/default-<locale>.png`, rendered by `scripts/og-default.mjs`).
  BaseLayout adds JSON-LD (`WebSite`, `Person`, plus `BlogPosting`/`Article` from the page).
- Feeds: `/[locale/]notes/rss.xml`, announced in every page's head, each note with its cover as
  `<enclosure>`.
- Newsletter (Brevo, free plan): one list, one double opt-in form and one RSS integration per
  language. The site's form (`NewsletterForm.astro`) posts straight to the form URLs in
  `src/data/site.ts` `newsletter`; Brevo redirects to `/[locale/]newsletter/pending/` and
  `/confirmed/` (noindex, out of the sitemap). Email templates («Orbital Journal») are generated by
  `scripts/emails.mjs` into `emails/` (plus the masthead planet, `public/email/jupiter.png`) and pasted into Brevo by hand; keep Brevo's tags (`{% for item
in params.items %}`, `{{ item.TITLE|LINK|ENCLOSURE }}`, `{{ item.DESCRIPTION|striptags }}`, `{{ unsubscribe }}`,
  `{{ mirror }}`, `{{ doubleoptin }}`) inside table cells. The integrations run Monday, Wednesday and
  Friday at 00:30 Madrid and send the notes dated since the previous run: `publishedAt` is the
  release day, live by 23:30 the night before the next run (`publish-note` skill). Sender is a Gmail address, so Brevo sends from `@brevosend.com`
  until a domain is authenticated.

## Key invariants

- Projects are read only through `src/lib/content/projects.ts`, notes only through `src/lib/content/notes.ts`
  (draft filter). Never `getCollection('projects' | 'notes')` in pages. The Notes menu entry and `/notes/`
  only exist once a note is visible (§7).
- Project releases: other repositories call `.github/workflows/project-release.yml` after a
  production release; `project-sync.yml` validates the facts (`src/lib/content/release.ts`), commits
  `src/data/releases/<slug>.json` (bot-only, never edited by hand) and deploys the last version tag
  with them. `projects.ts` applies them over the frontmatter (status, links, `updatedAt`, `version`).
- About's «What I work with» tree lives in `src/content/skills/<locale>.yaml` (read through
  `src/lib/content/skills.ts`); translations keep the English ids and branch counts.
- Pages live in `src/pages/[...locale]/` and use `localeParams()`; no hard-coded copy or internal links.
- Case study translations share file name and `slug` across `src/content/projects/<locale>/`.
- Verify Astro APIs against the installed version (types in `node_modules/astro`, docs.astro.build).

## Rules (`.claude/rules/`)

| Rule                | Scope                          | Purpose                                                                    |
| ------------------- | ------------------------------ | -------------------------------------------------------------------------- |
| `coding-guidelines` | always                         | Simplicity, surgical changes, English comments, TS strict, done criteria   |
| `astro`             | `src/**`, configs              | Layers, zero-JS, scripts, Astro 7 specifics, images, budgets, SEO          |
| `i18n`              | `src/**`, `tests/**`           | Routing, `t()`, `localizePath`, hreflang, content translations, new locale |
| `content`           | content, config, `lib/content` | Schema contract, ids/slugs, drafts, Markdoc tags, case study structure     |
| `highlighting`      | content, UI strings            | When and how to use the lavender shine (code in headings, key words)       |
| `styling`           | `.astro`, `src/styles`         | Tokens, scoped CSS, colour roles, breakpoints, motion                      |
| `accessibility`     | `.astro`, styles, UI strings   | WCAG 2.2 AA rules, axe in e2e, manual checks                               |
| `testing`           | `tests/**`, `src/**`, CI       | Five layers, when a test is required, unit/component/e2e conventions       |
| `skill-authoring`   | `.claude/**`                   | Rules vs skills vs agents                                                  |

## Skills and agents

| Name                      | Use it to                                                           |
| ------------------------- | ------------------------------------------------------------------- |
| `new-case-study`          | Add a project (frontmatter, images, Markdoc, translation, publish)  |
| `publish-note`            | Write, translate and publish a note so the newsletter sends it      |
| `translate-content`       | Translate a case study or UI strings; add a locale                  |
| `astro-docs-lookup`       | Check an Astro API against the installed version                    |
| `code-simplifier` (agent) | Clarity pass over recently changed files, without behaviour changes |
