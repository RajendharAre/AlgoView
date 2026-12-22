# AlgoView Backend

This is the backend API for the AlgoView project that handles LeetCode verification functionality.

## Features

- Proxy to LeetCode's API to fetch user submission history
- Verification of problem completion with timestamp validation
- Helmet security headers and an allowlisted CORS policy
- Rate limiting per client IP (100 requests / 15 min, 10 emails / hour)
- JSON body cap of 100 kB and generic error responses

## Installation

1. Install dependencies:

```bash
npm install
```

2. Create a `.env` file in the server directory with the following:

```
PORT=5000

# SMTP configuration for contact/support email delivery
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-smtp-user@example.com
SMTP_PASS=your-smtp-app-password

# Optional overrides
SUPPORT_TO_EMAIL=support@algoview.app
SUPPORT_FROM_EMAIL=no-reply@algoview.app

# Comma-separated origins allowed to call the API from a browser
CORS_ORIGINS=https://algovieww.me,http://localhost:5173

# Keep at 1 behind a hosting proxy; set to false if exposed directly
TRUST_PROXY=1
```

3. Start the server:

```bash
npm start
# or for development
npm run dev
```

## API Endpoints

### GET `/api/leetcode/:username/recent-submissions`

Fetches the recent submissions for a given LeetCode username.

Response:

```json
{
  "submissions": [
    {
      "id": 12345,
      "title": "Two Sum",
      "titleSlug": "two-sum",
      "status": "Accepted",
      "lang": "javascript",
      "timestamp": 1699123456,
      "url": "https://leetcode.com/submissions/detail/123456789/"
    }
  ]
}
```

### POST `/api/support/contact`

Sends a support or contact message to the configured support inbox.

Request body:

```json
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "topic": "billing",
  "subject": "Need invoice",
  "message": "Please share my invoice for this month.",
  "source": "contact-page"
}
```

Response:

```json
{
  "success": true,
  "message": "Support request sent successfully."
}
```

### Interview sessions

All routes except `accept` need a Firebase ID token in the `Authorization`
header, and callers only see their own sessions. Sessions live in the
`interviewSessions` Firestore collection, which clients cannot read or write.

| Route                                     | Purpose                                                   |
| ----------------------------------------- | --------------------------------------------------------- |
| `POST /api/interview/request`             | Ask for an interview; emails the interviewer              |
| `GET /api/interview/accept`               | Confirmation page opened from that email; changes nothing |
| `POST /api/interview/accept`              | Accepts the request with the single-use token             |
| `GET /api/interview/:sessionId`           | Session status; includes the meeting link once accepted   |
| `POST /api/interview/:sessionId/complete` | Marks an accepted session as completed                    |
| `POST /api/interview/:sessionId/review`   | Saves one review per session                              |

`request` answers 503 until SMTP, `INTERVIEW_ADMIN_EMAIL`,
`INTERVIEW_MEET_LINK`, `API_PUBLIC_URL` and `APP_URL` are set.

### GET `/healthz`

Returns `{ "status": "ok" }` while the process is running.

### GET `/api/interview/admin/sessions`

Returns all active interview sessions. Requires a Firebase ID token with the
`admin` custom claim:

```http
Authorization: Bearer <firebase-id-token>
```

Grant the claim with `node scripts/grant-admin.js <email>` and have the user
sign in again.

## Usage with Frontend

The frontend communicates with this backend to verify problem completions by:

1. Storing a timestamp when the user starts solving a problem
2. Calling this API to check recent submissions
3. Validating that an "Accepted" submission exists after the start timestamp

## Notes

- This implementation uses LeetCode's unofficial GraphQL API
- Requires users to have public profiles for verification to work
- Subject to LeetCode's rate limits and API changes
- Request logging records method and path only; bodies are never logged
