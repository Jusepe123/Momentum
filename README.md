# Momentum

A training tracker for strength, running, and swimming. It turns every session into a single training-load value, monitors ACWR, and tracks sport-specific progress.

## Deploy to Vercel

Import this repository in Vercel with the repository root as the project root. Vercel detects the Vite app and uses the checked-in configuration:

- Build command: `npm run build`
- Output directory: `dist`
- Node.js: 20.19 or newer

Set these environment variables for **Production**, **Preview**, and **Development** before deploying:

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Your Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Your Supabase anon/publishable key |

The variables are embedded into the client build, so use only the publishable Supabase key and never a service-role key. Add each Vercel deployment URL to Supabase Auth's allowed redirect URLs if you later add email-link or OAuth flows.

`vercel.json` includes the SPA fallback required for React Router deep links such as `/sessions` and `/routines`. Static assets, including `public/downloads/momentum.apk`, are served from the filesystem before the fallback.

## Local development

```bash
cp .env.example .env.local
npm install
npm run dev
```

Run the production checks with:

```bash
npm run build
npm test
npm run lint
```

The build validates `public/downloads/momentum.apk`, because the site exposes it as a download. See [`public/downloads/README.md`](public/downloads/README.md) when refreshing that file.
