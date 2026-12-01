// Shared GitHub OAuth client + helpers for the Decap CMS auth handshake.
import { AuthorizationCode } from "simple-oauth2";

export function getClient() {
  const id = process.env.OAUTH_GITHUB_CLIENT_ID;
  const secret = process.env.OAUTH_GITHUB_CLIENT_SECRET;
  if (!id || !secret) {
    throw new Error(
      "Missing OAUTH_GITHUB_CLIENT_ID / OAUTH_GITHUB_CLIENT_SECRET environment variables."
    );
  }
  return new AuthorizationCode({
    client: { id, secret },
    auth: {
      tokenHost: "https://github.com",
      tokenPath: "/login/oauth/access_token",
      authorizePath: "/login/oauth/authorize",
    },
  });
}

/**
 * The only site allowed to receive the GitHub token: the live CMS origin.
 * Override with CMS_ORIGIN in Netlify if the domain ever changes.
 */
export const CMS_ORIGIN = (process.env.CMS_ORIGIN || "https://syncmoto.o-turcan.com").replace(/\/+$/, "");

/** JSON for inline <script>: escape <, >, & so text can never close the script tag. */
function scriptJson(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

/** Security headers for the callback page (it must never be framed or sniffed). */
export const CALLBACK_HEADERS = {
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

/** Origin (protocol + host) of the current request, behind Netlify's proxy. */
export function originOf(event) {
  const proto = event.headers["x-forwarded-proto"] || "https";
  const host = event.headers["x-forwarded-host"] || event.headers.host;
  return `${proto}://${host}`;
}

/** HTML page that hands the result back to the CMS window via postMessage. */
export function renderCallback(status, payload) {
  const content =
    status === "success"
      ? { token: payload, provider: "github" }
      : { message: String(payload) };
  const message = `authorization:github:${status}:${JSON.stringify(content)}`;
  const origin = scriptJson(CMS_ORIGIN);
  return `<!doctype html><html><head><meta charset="utf-8"/></head><body>
<script>
(function () {
  var ORIGIN = ${origin};
  if (!window.opener) return;
  function receiveMessage(e) {
    // Hand the token only to our own CMS window, never to another site.
    if (e.origin !== ORIGIN || e.source !== window.opener) return;
    window.opener.postMessage(${scriptJson(message)}, ORIGIN);
    window.removeEventListener("message", receiveMessage, false);
  }
  window.addEventListener("message", receiveMessage, false);
  window.opener.postMessage("authorizing:github", ORIGIN);
})();
</script>
<p>Completing sign-in… you can close this window.</p>
</body></html>`;
}
