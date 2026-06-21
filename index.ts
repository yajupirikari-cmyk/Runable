import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { createAgentUIStreamResponse } from 'ai';
import { agent } from './agent';

// ─── GitHub OAuth helpers ─────────────────────────────────────────────────────
const GH_CLIENT_ID     = process.env.GITHUB_CLIENT_ID     || '';
const GH_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET || '';
const WEBSITE_URL      = process.env.WEBSITE_URL          || 'http://localhost:4200';

const app = new Hono()
  .basePath('api')
  .use(cors({ origin: (origin) => origin ?? '*', credentials: true, exposeHeaders: ['set-auth-token'] }))

  // ── Health ──────────────────────────────────────────────────────────────────
  .get('/ping',   (c) => c.json({ message: `Pong! ${Date.now()}` }, 200))
  .get('/health', (c) => c.json({ status: 'ok' }, 200))

  // ── Runable AI gateway (streamed) ────────────────────────────────────────────
  .post('/agent/messages', async (c) => {
    const { messages, model } = await c.req.json();
    const { createAgent } = await import('./agent');
    const activeAgent = model ? createAgent(model) : agent;

    // Normalize messages to AI SDK v6 UIMessage format (requires `parts` array)
    // Front-end may send { role, content: string, id } — convert to { role, id, parts }
    const uiMessages = (messages as any[]).map((m: any, i: number) => ({
      id:   m.id ?? String(i),
      role: m.role,
      content: typeof m.content === 'string' ? m.content : '',
      parts: m.parts ?? (
        typeof m.content === 'string'
          ? [{ type: 'text', text: m.content }]
          : []
      ),
    }));

    return createAgentUIStreamResponse({ agent: activeAgent, uiMessages });
  })

  // ── GitHub OAuth: start flow ─────────────────────────────────────────────────
  // フロントから /api/github/auth を開く → GitHub 認可画面へリダイレクト
  .get('/github/auth', (c) => {
    if (!GH_CLIENT_ID) return c.json({ error: 'GITHUB_CLIENT_ID not configured' }, 500);
    const state = Math.random().toString(36).slice(2);
    // Use WEBSITE_URL env (set by Runable) as the authoritative origin.
    // c.req.url is unreliable behind Runable's reverse proxy.
    const origin = WEBSITE_URL.replace(/\/$/, '');            // strip trailing slash
    const callbackUrl = `${origin}/api/github/callback`;
    const redirect = `https://github.com/login/oauth/authorize?client_id=${GH_CLIENT_ID}&scope=repo&state=${state}&redirect_uri=${encodeURIComponent(callbackUrl)}`;
    return c.redirect(redirect, 302);
  })

  // ── GitHub OAuth: callback ────────────────────────────────────────────────────
  // GitHub が code を返してくる → アクセストークンに交換 → フロントに postMessage
  .get('/github/callback', async (c) => {
    const code  = c.req.query('code')  || '';
    const error = c.req.query('error') || '';

    if (error) {
      return c.html(`<script>window.opener?.postMessage({type:'github-oauth-error',error:'${error}'},'*');window.close();</script>`);
    }

    if (!GH_CLIENT_ID || !GH_CLIENT_SECRET) {
      return c.html(`<script>window.opener?.postMessage({type:'github-oauth-error',error:'server not configured'},'*');window.close();</script>`);
    }

    try {
      const res = await fetch('https://github.com/login/oauth/access_token', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body:    JSON.stringify({ client_id: GH_CLIENT_ID, client_secret: GH_CLIENT_SECRET, code }),
      });
      const data = await res.json() as { access_token?: string; error?: string };

      if (data.access_token) {
        // トークンはフロントに postMessage で渡す（サーバーに保存しない）
        // Use '*' so postMessage works regardless of whether we're on localhost or production
        return c.html(`
          <!DOCTYPE html><html><body>
          <p style="font-family:sans-serif;text-align:center;padding:2rem">GitHub 連携中...</p>
          <script>
            window.opener?.postMessage({type:'github-oauth-success',token:'${data.access_token}'},'*');
            window.close();
          </script>
          </body></html>
        `);
      } else {
        return c.html(`<script>window.opener?.postMessage({type:'github-oauth-error',error:'${data.error || 'token exchange failed'}'},'*');window.close();</script>`);
      }
    } catch (e) {
      return c.html(`<script>window.opener?.postMessage({type:'github-oauth-error',error:'network error'},'*');window.close();</script>`);
    }
  });

export type AppType = typeof app;
export default app;
