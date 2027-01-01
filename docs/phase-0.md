# Phase 0: Foundations

**Purpose:** run a new ThunderID from this project's folder, and answer two questions before building on it.

## Commands

```bash
./scripts/setup.sh                              # download ThunderID and cloudflared into runtime/
cd runtime/thunderid && ./setup.sh && ./start.sh   # choose an admin password, then start
```

The Console is at <https://localhost:8090/console>. Port 8090 must be free.

## Configuration

`scripts/setup.sh` fixes ThunderID at v1.1.2 and cloudflared at 2026.12.2, with a SHA-256 checksum for each system. `runtime/` holds signing keys and the database, so Git ignores it.

## Results (2027-01-01, Apple Silicon Mac)

| Check | Result |
|---|---|
| Files with the right checksum install, and a second run changes nothing | Pass |
| A file with the wrong checksum is refused | Pass |
| ThunderID's setup works in a path that contains a space | Pass |
| ThunderID cannot be reached from the local network | Pass |
| A small config imports through the Console | Pass |
| The Console works on `localhost` when ThunderID has another public address | Pass, with the settings in [phase-1b.md](phase-1b.md) |

Not tested: Intel Macs, Linux, and the Console with a real tunnel.
