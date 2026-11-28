# HR Central Identity — LAN readiness notes

## Assigned service
- Backend port: `3002`
- Database: `apexstay_hr`
- Bind address: `0.0.0.0` (LAN reachable)
- Health check: `http://<THIS-COMPUTER-LAN-IP>:3002/health`

## Setup
1. Install Node.js 22 LTS and MySQL 8 on the assigned computer (or configure `DB_HOST` for the MySQL host).
2. Copy `.env.example` to `.env`.
3. Set `DB_HOST`, `DB_USER`, and `DB_PASSWORD` for the database host. Do not reuse the example password.
4. Set `HOST=0.0.0.0` and keep the assigned `PORT`.
5. Run `npm ci`.
6. Review this module's migration script and back up any existing database before running migrations.
7. Run the module's documented migration command, then `npm run dev` (or its existing start command).
8. Allow the assigned TCP port through the host computer's firewall only on the Private network profile.
9. From another device on the same LAN, open `http://<THIS-COMPUTER-LAN-IP>:3002/health`.

## Important integration status
This package is LAN-prepared, **not yet fully integrated with central SSO or cross-module workflows**.
The `AUTH_API_BASE_URL` is a placeholder. Replace `192.168.1.100` with the actual HR host IP after the network is finalized.
Do not assume JWT authentication is active. HR currently uses session-based authentication; a shared token contract and middleware still need implementation and testing.
Do not expose MySQL port 3306 or module ports to the public internet.

## LAN addressing
Use DHCP reservations or static private IPs. `localhost`/`127.0.0.1` always refers to the current computer, not another device.
For a remote MySQL server, set `DB_HOST` to that MySQL server's private LAN IP.
