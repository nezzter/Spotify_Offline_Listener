// Optional serverless proxy for Vercel (api/spotify.js). Fetches the public Spotify embed page
// so the browser can read playlist metadata without CORS problems. Netlify: copy as a function.
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const url = String(req.query.url || "");
  if (!/^https:\/\/open\.spotify\.com\/(embed|oembed)/.test(url)) {
    res.status(400).send("Bad url");
    return;
  }
  try {
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" } });
    const text = await r.text();
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    res.status(r.status).send(text);
  } catch (e) {
    res.status(502).send("Upstream error");
  }
}
