/**
 * Serves cvtuner.techswitch.in from the CVTuner Vercel deployment, and moves the old
 * techswitch.in/cvtuner* addresses there.
 * Routes: cvtuner.techswitch.in (custom domain) and techswitch.in/cvtuner* (see wrangler.toml).
 * The Next.js app keeps basePath /cvtuner, so on the subdomain /x is fetched as /cvtuner/x.
 * Set ORIGIN in wrangler.toml to the Vercel production domain.
 */
const HOST = "cvtuner.techswitch.in";
const BASE = "/cvtuner";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.hostname !== HOST) {
      // techswitch.in/cvtuner*: API calls still answer here (a POST cannot follow a redirect);
      // everything else moves to the subdomain. Browsers keep the #fragment the extension sends.
      if (!url.pathname.startsWith(`${BASE}/api/`)) {
        const rest = url.pathname.slice(BASE.length) || "/";
        return Response.redirect(`https://${HOST}${rest}${url.search}`, 301);
      }
    } else if (url.pathname !== BASE && !url.pathname.startsWith(`${BASE}/`)) {
      // the app's home is /cvtuner (no trailing slash: Next.js would redirect /cvtuner/ to it)
      url.pathname = url.pathname === "/" ? BASE : BASE + url.pathname;
    }

    const origin = new URL(env.ORIGIN);
    const target = new URL(url.pathname + url.search, origin);
    const headers = new Headers(request.headers);
    headers.set("X-Forwarded-Host", url.host);
    const res = await fetch(new Request(target, { method: request.method, headers, body: request.body, redirect: "manual" }));

    // keep redirects on our host instead of bouncing users to *.vercel.app; on the subdomain,
    // drop the /cvtuner prefix too, since /x is served as /cvtuner/x anyway
    const location = res.headers.get("Location");
    if (location) {
      const to = new URL(location.replace(origin.origin, `https://${url.host}`), url);
      if (url.hostname === HOST && to.host === HOST && (to.pathname === BASE || to.pathname.startsWith(`${BASE}/`))) {
        to.pathname = to.pathname.slice(BASE.length) || "/";
      }
      const out = new Response(res.body, res);
      out.headers.set("Location", to.host === url.host ? to.pathname + to.search + to.hash : to.href);
      return out;
    }
    return withHomeBadge(res);
  },
};

// HTML pages get techswitch.in's home link (a small fixed TechSwitch mark, see
// techswitch-website/public/home-badge.js). API responses and files pass untouched.
function withHomeBadge(res) {
  if (!(res.headers.get("Content-Type") || "").includes("text/html")) return res;
  return new HTMLRewriter()
    .on("head", { element(head) { head.append('<script src="https://techswitch.in/home-badge.js" defer></script>', { html: true }); } })
    .transform(res);
}
