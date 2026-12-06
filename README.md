<div align="center">

# Ruvren

### Your personal knowledge OS for learning that sticks.

Build a calmer study system around active recall, spaced repetition, and focused practice — with your data in your hands.

[![Open Ruvren](https://img.shields.io/badge/▶%20Open%20Ruvren-0A84FF?style=for-the-badge&logo=vercel&logoColor=white)](https://ruvren.vercel.app)
[![GitHub](https://img.shields.io/badge/GitHub-Repository-111827?style=for-the-badge&logo=github&logoColor=white)](https://github.com/muhammadsaid16/Ruvren)

<br />

[![Next.js](https://img.shields.io/badge/Next.js-16.4-111827?style=flat-square&logo=nextdotjs)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/License-MIT-22C55E?style=flat-square)](LICENSE)

</div>

<p align="center">
  <img src="public/og-image.png" alt="Ruvren study dashboard" width="900" />
</p>

> **Ruvren turns scattered study material into one living system:** learn a concept, turn it into cards, practise what you forget, and see exactly where your next session should go.

## Why Ruvren?

Most study tools separate your notes, flashcards, tasks, and progress. Ruvren connects them.

- **Remember more:** FSRS-4.5 schedules reviews around your actual recall.
- **Know what to do next:** due cards, weak topics, exams, tasks, and goals feed one adaptive dashboard.
- **Stay in control:** local-first storage, full export/restore, and direct device-to-device sync.
- **Study your way:** English and Arabic with full RTL support, themes, wallpapers, soundscapes, and reduced-motion support.

## Everything in one study workspace

| Area | What you can do |
| --- | --- |
| **Dashboard** | Get a focused next action, review due cards, track streaks, and start a Focus Zone session. |
| **Subjects & Library** | Organize subjects, topics, decks, cards, icons, and colors in a structure that matches how you learn. |
| **Flashcards** | Review with FSRS-4.5 using `Again`, `Hard`, `Good`, and `Easy`; create basic, cloze, or multiple-choice cards. |
| **Notes** | Write Markdown notes, connect them to subjects, and turn ideas into flashcards with AI-assisted import. |
| **Exams** | Build timed or untimed practice exams with topic-level results and mistake-driven review. |
| **Planner** | Turn review load, weak areas, tasks, and exam dates into a realistic day-by-day plan. |
| **Focus & Sessions** | Use Pomodoro or stopwatch sessions linked to a subject, topic, task, or goal. |
| **Tutor** | Explore topics through guided Socratic sessions and save useful explanations as notes or cards. |
| **Insights** | See retention, mastery, review history, hardest cards, forecasts, and a 52-week activity heatmap. |
| **Knowledge graph** | Explore the relationships between the concepts in your library. |

| **Sharing & imports** | Import CSV/Markdown content, share decks, and move data between devices with backup files. |

## Local-first by design

Your core study library is stored in the browser with Dexie/IndexedDB. Ruvren does not require an account to start studying, and you can always export a full JSON backup.

For moving between devices, pair two open Ruvren sessions with direct peer-to-peer sync over WebRTC. The sync layer keeps review history and deletion tombstones so old data does not quietly come back. A file-based backup and restore path is available when a direct connection is not convenient.

Optional online integrations — such as AI providers, Spotify, authentication, or the hosted admin/payment surface — are configured separately through environment variables. The local study experience remains useful without them.

## Quick start

```bash
git clone https://github.com/muhammadsaid16/Ruvren.git
cd Ruvren
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The core app works locally without a database or API key. To enable optional integrations, copy the example environment file first:

```bash
cp .env.example .env.local
```

Never commit `.env.local` or production secrets. See [`.env.example`](.env.example) for the available integrations and the feature each one enables.

## Development commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Turbopack development server. |
| `npm run typecheck` | Run the TypeScript compiler without emitting files. |
| `npm run lint` | Run the ESLint checks. |
| `npm test` | Run the Vitest unit and component test suites. |
| `npm run test:e2e` | Run the Playwright end-to-end suite. |
| `npm run build` | Create a production build. |
| `npm run start` | Start the production server after a build. |

## Tech stack

- **App:** Next.js App Router, React 19, TypeScript
- **Local data:** Dexie.js + IndexedDB
- **State:** Zustand
- **Learning engine:** FSRS-4.5 spaced repetition
- **UI and motion:** Tailwind CSS v4, Framer Motion, GSAP, anime.js
- **Validation:** Zod
- **Testing:** Vitest, jsdom, Playwright
- **Optional services:** Prisma/PostgreSQL, AI provider gateway, PeerJS/WebRTC, Spotify, Stripe/Geidea

## Documentation

- [User Guide](docs/USER_GUIDE.md) — flashcard review, RTL behavior, FSRS, sync, and data safety
- [Release Notes](RELEASE_NOTES.md) — latest product changes
- [Changelog](CHANGELOG.md) — version history
- [License](LICENSE) — MIT

## Contributing

Issues, ideas, and pull requests are welcome. For a useful bug report, include:

1. What you expected to happen.
2. What happened instead.
3. The browser, device, and language direction you were using.
4. Reproduction steps or a small example dataset when possible.

## License

Ruvren is released under the [MIT License](LICENSE).

<div align="center">

### Make your next study session count.

[**Try Ruvren →**](https://ruvren.vercel.app)

</div>
