# StadSpot security

Review date: 16 December 2026. This is a focused code and configuration review, not a penetration-test certification.

## Controls checked or added

- HTTPS with certificate validation; HSTS for the current host.
- Content Security Policy with hashes for the homepage's inline script, an allowlist for Cloudflare Analytics, disabled inline event-handler attributes, restricted form submission destinations and framing origins.
- MIME sniffing protection, referrer policy and disabled unused browser permissions.
- Escaped event text and browser-side HTTPS-only external event links without URL credentials.
- Contact form validation, same-origin requests, honeypot, bounded streamed request body and generic upstream failure responses.
- A small in-memory per-client contact throttle (five attempts per ten minutes). This is local to each Worker isolate and is not a distributed rate limit or CAPTCHA. Formspree also applies its own filtering and quotas.
- No runtime dependency packages in package.json. Cloudflare's external analytics script and the event/email providers remain third-party dependencies.
- Basic tracked-file credential-pattern scan returned no matches. This does not certify the absence of all possible secrets.

## Operational responsibilities and limits

- Enable two-factor authentication on GitHub, Cloudflare, Gmail and the registrar; account settings were not audited.
- The public event API intentionally exposes public event listings. There is no visitor account, payment processing or public administration route in this application.
- Public contact endpoints can still receive automated abuse. For stronger protection, use a managed distributed rate limiter or a CAPTCHA and review Formspree quotas.
- Test sensitive changes before release and keep Cloudflare and third-party integrations maintained.
- Recent sampled Worker logs showed common scanners requesting WordPress, PHP diagnostics and credential filenames. Those sampled requests returned 404; this is not evidence that all traffic was reviewed or that compromise is impossible.

## Checks

```sh
npm run build
npm run validate
node scripts/test-security.mjs
node scripts/test-collector.mjs
node scripts/test-natuurlijk.mjs
```

Security tests mock email delivery; they do not send test messages to recipients.
