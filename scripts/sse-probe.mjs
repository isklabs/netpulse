// Dev utility: read the first SSE telemetry frame and exit.
// The API is protected by an HttpOnly loopback session cookie, so fetch the page
// first, capture the Set-Cookie header, then call the stream with same-origin headers.
const streamUrl = process.argv[2] ?? 'http://localhost:3000/api/stream?mode=demo&interval=1200';
const pageUrl = new URL(streamUrl).origin + '/';
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 10_000);

try {
  const pageResponse = await fetch(pageUrl);
  const setCookies = typeof pageResponse.headers.getSetCookie === 'function' ? pageResponse.headers.getSetCookie() : [];
  const cookie = (setCookies[0] ?? '').split(';')[0];
  if (!cookie) throw new Error('No loopback session cookie returned by the page.');
  console.log('session cookie acquired:', cookie.slice(0, cookie.indexOf('=') + 1) + 'present');

  const response = await fetch(streamUrl, {
    signal: controller.signal,
    headers: { cookie, origin: new URL(pageUrl).origin, 'sec-fetch-site': 'same-origin' },
  });
  console.log('status', response.status, 'content-type', response.headers.get('content-type'));
  const reader = response.body?.getReader();
  if (!reader) throw new Error('No response body stream');
  const { value } = await reader.read();
  const text = new TextDecoder().decode(value);
  console.log(text.slice(0, 1200));
  await reader.cancel();
} catch (error) {
  console.error('SSE probe failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  clearTimeout(timer);
  controller.abort();
}
