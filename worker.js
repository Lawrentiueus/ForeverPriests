import { articlePage } from './seo-articles.js';

// Forever Priests site worker.
// Serves the website files, and handles newsletter signups at /api/subscribe
// by adding the email to the EmailOctopus list.
// The API key lives in Cloudflare as the secret EMAILOCTOPUS_API_KEY (never in this file).

const LIST_ID = '7865b71e-e0be-11f1-9bcd-578ea49ea52c';

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

async function subscribe(request, env) {
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed.' }, 405);

  let email = '';
  let botcheck = '';
  const type = request.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    const body = await request.json().catch(() => ({}));
    email = body.email || '';
    botcheck = body.botcheck || '';
  } else {
    const form = await request.formData().catch(() => null);
    email = (form && form.get('email')) || '';
    botcheck = (form && form.get('botcheck')) || '';
  }

  // Bots tick the hidden checkbox; pretend it worked and drop it.
  if (botcheck) return json({ ok: true });

  email = String(email).trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ ok: false, error: 'Please enter a valid email address.' }, 400);
  }

  if (!env.EMAILOCTOPUS_API_KEY) {
    console.log('EMAILOCTOPUS_API_KEY secret is not set');
    return json({ ok: false, error: 'Signups are not set up yet. Please try again later.' }, 500);
  }

  const res = await fetch(`https://api.emailoctopus.com/lists/${LIST_ID}/contacts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.EMAILOCTOPUS_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email_address: email, status: 'subscribed' }),
  });

  if (res.status === 201) return json({ ok: true });

  const text = await res.text();
  // Already on the list counts as success.
  if (res.status === 409 || /already/i.test(text)) return json({ ok: true });

  console.log('EmailOctopus error', res.status, text);
  if (res.status === 422) return json({ ok: false, error: 'Please enter a valid email address.' }, 400);
  return json({ ok: false, error: 'Something went wrong. Please try again in a moment.' }, 502);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/subscribe') return subscribe(request, env);
    const article = await articlePage(request, env);
    if (article) return article;
    return env.ASSETS.fetch(request);
  },
};
