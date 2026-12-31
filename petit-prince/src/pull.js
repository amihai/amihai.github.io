// Files come over the internet, and sometimes one is lost on the way. It is asked for again, a little later each time.
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
export async function pull(what, get, tries = 4) {
  for (let k = 1; ; k++) {
    try { return await get(); } catch (e) { if (k >= tries) throw new Error(`Could not load ${what.split('/').pop()}. Check your connection and reload the page.`); await wait(300 * 2 ** k); }
  }
}
export const file = (url, as) => pull(url, async () => { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r[as](); });
