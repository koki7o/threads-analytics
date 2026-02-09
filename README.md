# Threads Dashboard

A self-hosted dashboard that displays all your Threads posts with sortable analytics (views, likes, replies, reposts, quotes).

![Dashboard](screenshots/dashboard.png)

## Setup

### 1. Create a Meta Developer App

1. Go to [developers.facebook.com](https://developers.facebook.com) and create a new app
2. Select **"Access the Threads API"** as the use case
3. Note your **App ID** and **App Secret**
4. Under **Threads API → Settings**, add this redirect URI:
   ```
   https://localhost:3000/callback
   ```
5. Under **App Roles → Roles**, add yourself as a **Threads Tester**
6. Accept the invite in the Threads app → Settings → Website Permissions → Invites

### 2. Configure the app

```bash
git clone <this-repo>
cd threads
npm install
cp .env.example .env
```

Edit `.env` with your credentials:

```
APP_ID=your_app_id
APP_SECRET=your_app_secret
REDIRECT_URI=https://localhost:3000/callback
```

### 3. Run

```bash
node server.js
```

A self-signed HTTPS certificate is generated automatically on first run (required by the Threads OAuth flow).

Open [https://localhost:3000](https://localhost:3000) and accept the browser certificate warning.

## Usage

1. Click **"Connect your Threads account"** to authorize via Threads OAuth
2. Your posts load page by page (100 at a time) and appear immediately
3. Insights (views, likes, replies, reposts, quotes) load progressively with a progress bar
4. Click sort buttons to sort by any metric
5. Click **"Show more"** to see additional posts

## Requirements

- Node.js 18+
- `openssl` (pre-installed on macOS/Linux, used to generate the local HTTPS certificate)

## Tech Stack

- **Backend:** Express.js, Threads Graph API v1.0
- **Frontend:** Vanilla HTML/CSS/JS (single file, no build step)
- **Auth:** OAuth 2.0 with long-lived token exchange
