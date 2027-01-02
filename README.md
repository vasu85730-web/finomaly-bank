<p align="center"><img src="docs/logo.png" width="88" alt="Finomaly Bank logo"></p>

# Finomaly Bank

A working online bank with **Finomaly** running in the background. Every login and every payment is checked against the way the customer types: if the keystroke rhythm doesn't match their baseline, the session is flagged or blocked.

![Finomaly Bank home screen](docs/home.png)

🎬 **Video (3 min):** [watch the explainer](docs/Finomaly-Bank-video.mp4) · [captions](docs/Finomaly-Bank-video.srt)

[![Finomaly Bank explainer video](docs/video-cover.jpg)](docs/Finomaly-Bank-video.mp4)

📊 **Presentation:** [view the deck (PDF)](docs/Finomaly-Bank-deck.pdf) · [download PowerPoint](docs/Finomaly-Bank-deck.pptx)

## The problem

Passwords and OTPs prove what someone *knows*, not who they *are*. Phished, leaked or shared credentials let a fraudster log in exactly like the customer, and once they're in, nothing checks whether the same person is still at the keyboard when money moves.

## How it works

1. **Sign in with Google.** The bank remembers each customer by their Google account.
2. **Open an account.** Name, mobile, alert Gmail and a banking password.
3. **Set a typing baseline.** The customer types three short paragraphs. Finomaly learns their rhythm.
4. **Log in and pay.** Each time, the customer types one short sentence along with their password. The timing is scored against the baseline.
5. **Decide.**

| Typing match | Result |
|---|---|
| 85% and above | Allowed. The baseline adapts 12% toward the new sample. |
| 65% to 84% | Allowed and flagged. The customer gets an email with the session ID and details; the admin portal gets an alert. |
| Under 65% | Session blocked, payment declined, account on hold for 10 minutes. Email and admin alert. |

Five wrong banking passwords in a row also hold the account.

## The algorithm

Five features are measured from key-down and key-up times. The characters typed are never stored.

| Feature | Weight |
|---|---|
| Key hold time (average) | 1.5 |
| Time between keys (average flight time) | 1.2 |
| Typing speed (wpm, idle pauses removed) | 1.8 |
| Hold-time spread (standard deviation) | 0.8 |
| Rhythm spread (flight-time standard deviation) | 0.7 |

Each feature is scaled to a fixed range, then:

```
score = weighted cosine similarity × (1 − weighted distance penalty)²
```

Gaps longer than 0.6 s count as 0.6 s, so reading pauses don't look like a different person.

## Privacy

Typing timings are biometric data, so they stay encrypted:

- Each account has a random 256-bit key, locked with the banking password (PBKDF2-SHA256, 600,000 rounds).
- The baseline is sealed with an authentication tag bound to the customer, so tampering is detected.
- Checks store only how far each feature moved (for example "+13% longer"), never milliseconds or wpm. Emails and the admin portal show the same.
- The admin password is stored only as a salted hash.

## Admin portal

![Admin overview](docs/admin.png)

A live view of every customer, session, alert and payment. The owner can lift holds, freeze accounts and reset passwords. It opens only for the bank owner's account with the admin password.

## Repository layout

| Path | What it is |
|---|---|
| `index.html` | The whole bank: interface, Finomaly engine and encryption, in one page. Runs as a claude.ai artifact, which provides sign-in, the database and Gmail. |
| `test/` | End-to-end test with a mocked runtime: `node test/e2e.js` (needs Playwright with Chromium). |
| `vercel/` | The same bank with its own backend for Vercel: Google OAuth, Postgres (Supabase) and Gmail SMTP, with the access rules enforced on the server. See below. |

### Running the Vercel version

```
cd vercel
npm install
npm run page     # builds public/index.html from ../index.html
npm run dev      # local server on port 4100
```

Environment variables: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OWNER_EMAIL`, `POSTGRES_URL`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `SESSION_SECRET` and `ADMIN_SEED` (`{"salt","iter","hash"}` of the admin password). `GET /api/health` lists any that are missing.

## Built with

HTML, CSS and JavaScript · Web Crypto API · Node.js serverless functions · Postgres · Google OAuth 2.0 · Playwright

---

Designed and built solo: the algorithm, the banking app, the encryption, the backend and the tests.
