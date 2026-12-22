# AlgoView

An interactive web application for visualizing algorithms with step-by-step animations, DSA practice tracking, and an AI-assisted interview mode. Built with React 19, Vite, and Firebase.

## Features

- **Interactive visualizations** for sorting, searching, graph, and dynamic-programming algorithms
- **Playback controls** — play, pause, step forward/backward, and adjustable speed
- **Practice dashboard** — LeetCode submissions are verified server-side and progress is stored in Firestore
- **AI-assisted interview mode** with persisted session reviews
- **Community ideas, blogs, tutorials, and discussions** backed by Firestore
- **Authentication** with email/password, Google, and GitHub via Firebase Auth
- **Dark/light theme** and a responsive layout
- **Admin tooling** — custom-claim admin access and content moderation

## Prerequisites

- **Node.js**: 20.19+ or 22.12+ (required by Vite 7)
- **npm**: 9+
- **Firebase project** with Authentication, Firestore, Storage, Hosting, and Cloud Functions enabled
- **Firebase CLI**: `npm install -g firebase-tools`

## Quick Start

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   ```bash
   cp .env.example .env.local
   ```

   Fill in the `VITE_FIREBASE_*` values from your Firebase project settings. `VITE_GA4_MEASUREMENT_ID` is optional and only needed for analytics.

3. **Start the frontend**

   ```bash
   npm run dev
   ```

   The app runs at `http://localhost:3000`. Vite proxies `/api/*` to the Express server on port 5000 and `/cf/*` to the deployed Cloud Functions.

4. **Start the Express API** (required for interview reviews, LeetCode verification, and support mail)

   ```bash
   cd server
   npm install
   cp .env.example .env
   npm run dev
   ```

   The server authenticates requests with a Firebase ID token (`Authorization: Bearer <token>`) and needs Admin SDK credentials: either `server/serviceAccountKey.json` or the `FIREBASE_SERVICE_ACCOUNT_PATH` environment variable.

## Available Scripts

| Command                         | Description                                                     |
| ------------------------------- | --------------------------------------------------------------- |
| `npm run dev`                   | Start the Vite dev server (port 3000)                           |
| `npm run build`                 | Build for production into `dist/`                               |
| `npm run preview`               | Preview the production build locally                            |
| `npm run lint`                  | Run ESLint over the whole repository                            |
| `npm run lint:fix`              | Run ESLint with automatic fixes                                 |
| `npm run format`                | Format the repository with Prettier                             |
| `npm run format:check`          | Check formatting without writing changes                        |
| `npm run test`                  | Run Vitest in watch mode                                        |
| `npm run test:ui`               | Open the Vitest UI                                              |
| `npm run test:run`              | Run the test suite once                                         |
| `npm run grant-admin`           | Grant or revoke the `admin` custom claim (`--revoke` to remove) |
| `npm run upload-images`         | Upload blog images to Firebase Storage                          |
| `npm run map-urls`              | Generate a mapping of local image paths to Storage URLs         |
| `npm run apply-mapping`         | Apply the generated image mapping to sample data                |
| `npm run setup-notifications`   | Seed notification documents                                     |
| `npm run migrate-notifications` | Move legacy root notifications into user subcollections         |

## Tech Stack

- **Frontend**: React 19, Vite 7, React Router 7, Redux Toolkit, Tailwind CSS
- **Animation and visuals**: Framer Motion, Cytoscape.js, Lucide React, react-icons
- **Backend**: Express (CommonJS) for interview/LeetCode/support APIs; Firebase Cloud Functions v2 (ESM) for email codes, Gemini proxy, and the production LeetCode proxy
- **Data**: Firebase Auth, Cloud Firestore, Cloud Storage, Firebase Hosting
- **Tooling**: ESLint 9 (flat config), Prettier, Vitest, React Testing Library, jsdom

## Project Structure

```
algoview/
├── functions/              # Cloud Functions v2 (email codes, Gemini proxy, LeetCode proxy)
├── public/                 # Static assets
├── scripts/                # One-off maintenance and seed scripts
├── server/                 # Express API (interview sessions, reviews, support mail)
├── src/
│   ├── algorithms/         # Algorithm implementations and info metadata
│   ├── components/         # Shared UI components
│   ├── constants/          # Palette and visualization constants
│   ├── context/            # Theme context
│   ├── data/               # Static content data
│   ├── docs/               # Feature-level API notes
│   ├── features/           # Feature documentation
│   ├── hooks/              # Reusable hooks
│   ├── lib/                # Firebase initialization and helpers
│   ├── pages/              # Route pages (DSA, AI, Blog, Ideas, Interview, ...)
│   ├── services/           # Firestore and API service modules
│   ├── store/              # Redux store and slices
│   ├── styles/             # Global CSS
│   ├── utils/              # Shared utilities
│   ├── App.jsx
│   ├── main.jsx
│   └── routes.jsx
├── tests/                  # Unit, integration, and end-to-end tests
├── eslint.config.js
├── firebase.json
├── firestore.rules
├── storage.rules
├── tailwind.config.js
└── vite.config.js
```

## Supported Algorithms

- **Sorting**: Bubble, Insertion, Selection, Merge, Quick, Heap, Bucket
- **Searching**: Linear, Binary, A\*
- **Graph**: BFS, DFS, Dijkstra, Bellman-Ford, Floyd-Warshall, Topological Sort, Prim, Kruskal, Kosaraju, PageRank, Graph Coloring, Travelling Salesman
- **Dynamic programming**: Fibonacci, Climbing Stairs

## Documentation

- [Documentation index](DOCUMENTATION_INDEX.md)
- [Server API notes](server/README.md)
- [LeetCode API integration](src/docs/LEETCODE_API_INTEGRATION.md)
- [Testing guidelines](tests/TESTING_GUIDELINES.md)
- [Test summary](tests/TEST_SUMMARY.md)
- [Stage 1 stability changes](docs/STAGE_1_STABILITY.md)
- [DSA Practice refactoring notes](src/pages/DSA/Practice/REFACTORING_COMPLETE.md)

## Security and Deployment

- Firestore access is controlled by [firestore.rules](firestore.rules). Deploy rule changes with `firebase deploy --only firestore:rules`.
- Admin access uses the `admin` custom claim. Grant it with `npm run grant-admin -- <email-or-uid>`; never store an admin flag in a client-writable document.
- Email verification and password reset codes are written only by Cloud Functions; client access to the pending-verification/reset collections is denied.
- Production builds: `npm run build` and then `firebase deploy` (Hosting rewrites `/cf/*` and `/api/leetcode/**` to Cloud Functions).

## Contributing

1. Fork the repository and create a feature branch.
2. Keep `npm run lint` and `npm run build` green.
3. Add or update tests where behavior changes.
4. Open a pull request with a clear description and reproduction steps.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
