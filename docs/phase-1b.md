# Phase 1b: Proxy and start script

**Purpose:** stop students from editing their own record, and make ThunderID reachable by a phone without exposing its admin side.

**Status:** done. Tested with a local stand-in for the tunnel, then with the real tunnel.

```
phone -> Cloudflare tunnel -> proxy (127.0.0.1:8091) -> ThunderID (localhost:8090)
```

## The proxy: `proxy/server.mjs`

It forwards only the routes that the wallet and sign-in page need, and answers `403` to everything else. That includes `/users`, the admin API, the Console, sign-up and the verifier's own routes.

- The path is judged exactly as it was sent, and never decoded. Any odd spelling simply fails to match.
- Headers that could change the method or path are dropped.
- It checks ThunderID's own certificate against the name `localhost`, and listens only on this computer. The public address in the `Host` header is passed on unchanged.
- Its log shows paths only, never sign-in codes or tokens.

To allow another route, add it to the `ALLOWED` list and to `test/proxy.test.mjs`.

## The start script: `scripts/start.mjs`

```bash
node scripts/start.mjs     # Ctrl+C stops everything
```

It needs Node.js 20.11 or newer (tested with 24.2) and no packages. ThunderID must not already be running. It does not need the admin password.

1. It starts the proxy, then the tunnel, so the tunnel never points at anything else.
2. It edits three ThunderID settings files in `runtime/thunderid/` for the new address:

   | File | Change |
   |---|---|
   | `deployment.yaml` | Public address, sign-in page address, and `x509_hash` for the verifier's name |
   | `csp.yaml` | Lets the Console call the public address when signing in |
   | `cors.yaml` | Lets ThunderID accept that call from the Console on `localhost` |

3. It starts ThunderID. Its log is `runtime/thunderid/server.log`.
4. When it stops, it puts the settings back. If it was cut off, the next start puts them back first.

Tests can use these to run a second copy: `CIVICTRUST_THUNDERID_DIR`, `CIVICTRUST_THUNDERID_PORT`, `CIVICTRUST_PROXY_PORT` and `CIVICTRUST_PUBLIC_URL` (which skips the tunnel).

## Results (2027-01-01)

| Check | Result |
|---|---|
| Starts ThunderID, and all settings files are restored exactly on exit | Pass |
| Recovers after being force-stopped, with a new public address | Pass |
| Refuses to start twice, without disturbing the first copy | Pass |
| Starts while a browser still holds old connections to port 8090 | Pass (ThunderID's own `start.sh` refuses) |
| Console signs in on `localhost`, and is refused on the public address | Pass, in Chrome |
| Student signs in through the proxy and is sent back to the wallet | Pass, in Chrome |
| Console's credential offer QR code uses the public address | Pass |

The first run with the real tunnel failed: every allowed route answered `502`, so Chrome showed "Bad gateway" at sign-in. Node was checking ThunderID's certificate against the public address in the `Host` header. The stand-in tunnel used `localhost`, so it hid this. It is fixed with `servername` in `proxy/server.mjs`, and both test files now cover it. Console sign-in and Heidi have since worked through the real tunnel.

The automated results are in [phase-1c.md](phase-1c.md).

## Known gaps

- Only the tunnel is protected. Someone using this computer can still reach ThunderID directly.
- There is no rate limit, so close the tunnel after testing.
