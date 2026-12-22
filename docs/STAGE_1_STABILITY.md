# Stage 1: stability

What changed on the `stage-1-stability` branch, how to check it, and what a
deploy needs. Nothing here deploys by itself.

## What changed

- **Build**: works on case-sensitive systems, and stops with a clear message
  when the `VITE_FIREBASE_*` settings are missing.
- **Interview API**: every session route needs a signed-in user who owns the
  session (or an admin). The interviewer confirms with a single-use link.
  Sessions are stored in Firestore instead of server memory.
- **AI assistant**: the server endpoint needs a signed-in user, like the page.
- **Email**: visitor text is escaped, and provider errors are not returned.
- **Allowed origins**: `algovieww.me` replaces the misspelled domain.
- **Database rules**: rating totals and reply counters only move together with
  the rating or reply that caused them.
- **Pages**: discussions show and store real replies; profiles no longer save
  sample details; practice favourites and progress update one entry at a time;
  blog submission works; unknown visualization ids show "not found"; a crash in
  one page no longer blanks the site.
- **Dependencies**: non-breaking security updates in all three packages.

## Checks

| Command                    | Covers                                       |
| -------------------------- | -------------------------------------------- |
| `npm run lint`             | Code style                                   |
| `npm run test:run`         | Website                                      |
| `npm run build`            | Production build (needs `.env`)              |
| `npm test` in `server/`    | Express API                                  |
| `npm test` in `functions/` | Cloud Functions                              |
| `npm run test:rules`       | Firestore rules, inside the emulator (below) |

```bash
npx firebase-tools@14 emulators:exec --only firestore --project demo-algoview "npm run test:rules"
```

`.github/workflows/ci.yml` runs all of these on pull requests. It has no
secrets and no deploy step.

## Before the next deploy

1. Deploy Firestore rules and indexes together with the website. Replies and
   ratings from the new pages need the new rules.
2. Deploy the functions and the website together: the AI endpoint now expects
   the sign-in token that the new page sends.
3. Functions now target Node 22, because Node 20 is retired.
4. Interviews need the new settings listed in `server/.env.example`. Without
   them the page says interviews are unavailable.
5. Add `public/logo.png` to the repository; `.gitignore` used to exclude the
   whole `public` folder.
