require('dotenv').config();
const express = require('express');
const https = require('https');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;
const BASE_URL = 'https://graph.threads.net/v1.0';

let accessToken = null;

process.on('uncaughtException', (err) => console.error('[CRASH]', err));
process.on('unhandledRejection', (err) => console.error('[UNHANDLED]', err));

function apiFetch(url, opts = {}) {
  return fetch(url, { signal: AbortSignal.timeout(15000), ...opts });
}

app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

app.use(express.static(path.join(__dirname, 'public')));

// --------------- OAuth ---------------

app.get('/auth', (req, res) => {
  const { APP_ID, REDIRECT_URI } = process.env;
  const url = `https://threads.net/oauth/authorize?client_id=${APP_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&scope=threads_basic,threads_manage_insights&response_type=code`;
  res.redirect(url);
});

app.get('/callback', async (req, res) => {
  const code = req.query.code;
  if (!code) return res.status(400).send('Missing authorization code');

  try {
    const tokenRes = await apiFetch('https://graph.threads.net/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.APP_ID,
        client_secret: process.env.APP_SECRET,
        grant_type: 'authorization_code',
        redirect_uri: process.env.REDIRECT_URI,
        code,
      }),
    });
    const tokenData = await tokenRes.json();
    if (tokenData.error) return res.status(400).json(tokenData);

    const longRes = await apiFetch(
      `${BASE_URL}/access_token?grant_type=th_exchange_token&client_secret=${process.env.APP_SECRET}&access_token=${tokenData.access_token}`
    );
    const longData = await longRes.json();
    accessToken = longData.access_token || tokenData.access_token;
    console.log('[callback] Auth complete');
    res.redirect('/');
  } catch (err) {
    console.error('[callback] Error:', err.message);
    res.status(500).send('Authentication failed: ' + err.message);
  }
});

app.get('/api/status', (req, res) => res.json({ authenticated: !!accessToken }));
app.get('/api/logout', (req, res) => { accessToken = null; res.json({ ok: true }); });

// --------------- Profile ---------------

app.get('/api/profile', async (req, res) => {
  if (!accessToken) return res.status(401).json({ error: 'Not authenticated' });
  try {
    const [profileRes, insightsRes] = await Promise.all([
      apiFetch(`${BASE_URL}/me?fields=id,username,threads_profile_picture_url&access_token=${accessToken}`),
      apiFetch(`${BASE_URL}/me/threads_insights?metric=followers_count&access_token=${accessToken}`),
    ]);
    const profile = await profileRes.json();
    const insights = await insightsRes.json();
    let followersCount = 0;
    if (insights.data) {
      const fc = insights.data.find(m => m.name === 'followers_count');
      if (fc) followersCount = fc.total_value?.value ?? 0;
    }
    res.json({ ...profile, followers_count: followersCount });
  } catch (err) {
    console.error('[profile] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// --------------- Posts: one page at a time ---------------

app.get('/api/posts', async (req, res) => {
  if (!accessToken) return res.status(401).json({ error: 'Not authenticated' });
  try {
    let url = `${BASE_URL}/me/threads?fields=id,text,timestamp,media_type,media_url,permalink,shortcode&limit=100&access_token=${accessToken}`;
    if (req.query.after) url += `&after=${req.query.after}`;

    const r = await apiFetch(url);
    const data = await r.json();
    if (data.error) return res.status(400).json(data);

    const nextCursor = data.paging?.cursors?.after || null;
    const hasMore = !!data.paging?.next;
    console.log(`[posts] Returned ${data.data?.length || 0} posts, hasMore=${hasMore}`);
    res.json({ posts: data.data || [], nextCursor, hasMore });
  } catch (err) {
    console.error('[posts] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// --------------- Insights: batch by IDs ---------------

app.get('/api/insights', async (req, res) => {
  if (!accessToken) return res.status(401).json({ error: 'Not authenticated' });
  const ids = (req.query.ids || '').split(',').filter(Boolean);
  if (!ids.length) return res.json([]);

  const results = await Promise.all(
    ids.map(async (id) => {
      try {
        const r = await apiFetch(
          `${BASE_URL}/${id}/insights?metric=views,likes,replies,reposts,quotes&access_token=${accessToken}`
        );
        const data = await r.json();
        const metrics = {};
        if (data.data) {
          for (const m of data.data) {
            metrics[m.name] = m.total_value?.value ?? m.values?.[0]?.value ?? 0;
          }
        }
        return { id, metrics };
      } catch {
        return { id, metrics: { views: 0, likes: 0, replies: 0, reposts: 0, quotes: 0 } };
      }
    })
  );
  res.json(results);
});

// --------------- SSL + Start ---------------

function getSSL() {
  const keyPath = path.join(__dirname, 'key.pem');
  const certPath = path.join(__dirname, 'cert.pem');

  if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
    return { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
  }

  console.log('  Generating self-signed certificate for localhost...');
  require('child_process').execSync(
    `openssl req -x509 -newkey rsa:2048 -keyout "${keyPath}" -out "${certPath}" -days 365 -nodes -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" 2>/dev/null`
  );
  return { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
}

https.createServer(getSSL(), app).listen(PORT, () => {
  console.log(`\n  Threads Dashboard running at https://localhost:${PORT}`);
  console.log('  (Accept the browser certificate warning on first visit)\n');
});
