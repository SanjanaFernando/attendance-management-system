# ADR-004: Stateless JWT bearer tokens with `tokenVersion` revocation

- Status: Accepted
- Date: 2026-12-31

## Context

JWT is required. Two concerns pull in different directions: (1) deactivated users and changed roles must take effect immediately, and (2) the frontend and backend may be deployed on different origins (A-12), which makes cookie auth need `SameSite=None` and CSRF protection.

## Decision

- Issue one **access token** (HS256, 8 h, claims `sub`, `role`, `tv`). No refresh token.
- Send it as `Authorization: Bearer`. The frontend keeps it in memory and mirrors it to `sessionStorage`.
- `authenticate` **loads the user on every request** and rejects the token if the user is missing or `INACTIVE`, or if `tokenVersion !== tv`. The role used for authorization comes from the DB.
- Password change, admin password reset and deactivation increment `tokenVersion`.

**Amendment (2027-01-01, T29, revisited after choosing the deployment target):** the deployment (docs/08-deployment.md) serves the web app from `*.vercel.app` and the API from `*.onrender.com`. Both are on the Public Suffix List, so the two apps are **different sites**. An httpOnly cookie would need `SameSite=None` plus CSRF tokens, which is the cost this ADR avoided. **The bearer-token decision stands.** If both apps later move under one registrable domain (e.g. `app.example.com` and `api.example.com`), the httpOnly-cookie upgrade under *Alternatives* becomes cheap and should be reconsidered.

## Consequences

- Immediate revocation and role changes for the cost of one indexed read per request.
- CSRF does not apply, CORS is simple (`credentials: false`), and the token is trivial to use from tests and tools.
- **XSS risk:** script injected into the page could read the token. This is mitigated by React escaping, no raw HTML, and a strict CSP. The token expires after 8 h at most and can be revoked.
- Users log in again after 8 h. That's acceptable for a shift-based attendance tool.

## Alternatives considered

- **httpOnly cookie**: better XSS resistance. It's the preferred upgrade if both apps are served from one site (same registrable domain, `SameSite=Lax`). Cross-site deployment would need CSRF tokens. Revisit after the deployment target is known.
- **Access + refresh token rotation**: more secure UX for long sessions, but significant extra work. Not worth it here.
- **Server-side sessions (express-session + Mongo store)**: contradicts the JWT requirement.
