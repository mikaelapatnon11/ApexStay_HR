# ApexStay ERP — Integration Contract (Team Working Draft)

## Hosting decision
All modules are intended to run on the EXISTING ApexStay AWS EC2 instance and the existing MySQL server. Do not create a second AWS account or EC2 instance for these modules.

- Public application entry point: `https://3.26.48.122`
- Existing deployed Module 4 (Inventory/POS/Billing): Node.js backend on internal port `3004`, database `apexstay_erp`.
- Nginx is the public reverse proxy. Application ports must remain private; do not open 3001–3007 or MySQL 3306 to the internet.
- Local development uses each module's assigned port below.

## Service and database ownership

| System | Internal port | Database | Owner |
|---|---:|---|---|
| Module 1 — Front Desk | 3001 | `apexstay_frontdesk` | Front Desk team |
| HR / central user identity | 3002 | `apexstay_hr` | HR team |
| Module 3 — Timekeeping & Payroll | 3003 | `apexstay_timekeeping` | Payroll team |
| Module 4 — Inventory / POS / Billing | 3004 | `apexstay_erp` | Existing deployed project |
| Module 5 — Housekeeping | 3005 | `apexstay_housekeeping` | Housekeeping team |
| Module 7 — Facility Booking | 3006 | `apexstay_facility` | Facility team |
| RestuKiosk | 3007 | `apexstay_restukiosk` | Restaurant team |

Each module owns its own tables in its assigned database. Do not point every module at `apexstay_erp`, and do not run destructive sync commands against another module's database.

## Identity and authentication ownership
HR is the designated owner of employee/user accounts and roles. Other modules must not create separate administrator accounts or store their own copies of user passwords.

**Important implementation status:** The supplied HR project currently authenticates using Express sessions (`req.session.user`). It is NOT yet a shared JWT identity API for independent services. The HR team and integration lead must implement and test a token-issuing API and a shared token-validation contract before protecting all module APIs. Do not claim SSO is active until that is complete.

Proposed API contract to implement in HR:
- `POST /api/auth/login` — validate credentials; return a short-lived signed access token and safe user profile.
- `GET /api/auth/me` — validate the bearer token and return `{ id, employeeId, name, email, role, permissions }`.
- `POST /api/auth/logout` — revoke refresh/session credentials if refresh tokens are used.
- HR-only endpoints for user/role administration.

Recommended token claims: `sub` (stable user ID), `role`, `iss` (ApexStay HR issuer), `aud` (`apexstay-erp`), `iat`, `exp`. Never put passwords or sensitive HR data in tokens. Use a shared verification key or public/private key arrangement, store secrets only in server environment variables, and rotate exposed credentials.

## Cross-module data rules
- Use stable IDs and API references, not copied display names, as relationships.
- Front Desk owns guest and room reservation records.
- HR owns employees, user accounts and roles.
- Timekeeping owns attendance, schedules, overtime and payroll records; employee identity must reference HR's stable employee ID through API integration.
- Module 4 owns products, inventory, suppliers, sales and billing records.
- Housekeeping owns housekeeping tasks, inspections and maintenance records; room IDs must reference Front Desk's room API.
- Facility Booking owns facility/event bookings.
- RestuKiosk owns restaurant menus and orders; any inventory deduction or consolidated sales reporting must call Module 4 APIs using an agreed idempotent transaction contract.
- Do not add cross-database SQL foreign keys. Store external IDs and resolve them through authenticated APIs.
- For write operations that affect another module, use authenticated REST APIs, validation, idempotency keys, and audit logs.

## Local development
1. Install the Node.js version agreed by the team (Node 22 LTS recommended).
2. Copy `.env.example` to `.env` and fill in local credentials. Never commit `.env`.
3. Create only your assigned database.
4. Run `npm ci` (or `npm install` if no lockfile exists).
5. Review the module's migration script before running it. Never use `sync({ force: true })`; avoid `sync({ alter: true })` on production.
6. Run `npm run dev` or the start script listed in that module's `package.json`.
7. Keep API services bound to localhost/private interfaces in production behind Nginx.

## Production deployment
- Deploy to the existing EC2 host only after integration tests and a database backup.
- Use separate PM2 process names for each backend.
- Configure Nginx path prefixes or internal upstreams only after checking each module's actual route definitions and static asset paths.
- Keep ports 3001–3007 and 3306 closed to public internet. Only SSH (restricted to admin IP), HTTP and HTTPS should be public.
- The existing EC2 is a small `t3.micro`; benchmark memory/disk and run one service at a time. Do not assume it can run all services simultaneously without resource testing.
- Do not change or overwrite Module 4's current `.env`, database, PM2 process or Nginx site during local module work.

## Definition of done
A module is not "integrated" merely because it starts or has an `.env` file. It is integrated only after:
1. It uses its assigned database and migrations.
2. Protected API routes validate HR-issued credentials and enforce roles server-side.
3. It can call required upstream APIs with timeouts and safe error handling.
4. Cross-module IDs and ownership are agreed.
5. Automated/manual integration tests pass.
6. It is deployed behind Nginx and tested from an external network.
