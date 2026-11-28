# HR Management — Central Identity Provider — Team Integration Notes

## Assigned runtime
- Local port: `3002`
- Owned database: `apexstay_hr`
- HR identity API (planned): `http://127.0.0.1:3002/api`
- Existing Module 4 API: `http://127.0.0.1:3004/api`

## Setup
1. Install Node.js 22 LTS.
2. Copy `.env.example` to `.env`.
3. Create the assigned database using your local MySQL account.
4. Run `npm ci` (or `npm install` if no lockfile is present).
5. Inspect `migrate.js` and model associations before running `npm run migrate`.
6. Start using the script in `package.json`.

## Required changes before production
- Replace all hard-coded database credentials with environment variables.
- Keep this module's database name fixed to `apexstay_hr` in production configuration.
- Remove local/demo admin shortcuts and hard-coded session secrets.
- Add server-side HR token verification to protected APIs after the HR JWT API is implemented.
- Add input validation, authorization, audit logs, rate limiting and safe error responses.
- Do not call `sequelize.sync({ alter: true })` or `force: true` automatically at server startup.

## HR central authentication implementation tasks
- Current login is session-based; keep existing HR web login working while adding a versioned API.
- Implement signed JWT issuance and verification (for example with `jsonwebtoken` or a vetted JOSE library).
- Add `/api/auth/login`, `/api/auth/me`, and logout/revocation behavior.
- Include stable user ID, employee ID (when linked), role and permission claims.
- Add tests for invalid credentials, expired tokens, disabled users, role restrictions and token tampering.
- Do not let downstream modules read the HR database directly.

## Important
This package is a cleaned development handoff based on the source ZIP supplied by the team. It is **not certified as fully integrated or production-ready**. The common integration contract is in `APEXSTAY_INTEGRATION.md`. Preserve existing business logic and coordinate schema/API changes with the integration lead.
