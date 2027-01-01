# Phase 1c: Tests

**Purpose:** prove that a student cannot change their own activity, and that the credential can still be issued and verified.

**Status:** done. The automated tests pass on the real ThunderID, and Heidi received the credential on an iPhone through the real tunnel.

## Files

| File | What it does |
|---|---|
| `test/proxy.test.mjs` | Checks the proxy's rules. ThunderID is not needed |
| `test/credential.test.mjs` | Checks the whole flow against a running ThunderID |
| `test/edit-attempts.mjs` | 36 ways of trying to reach the student's record |
| `test/wallet.mjs` | A small test wallet. ThunderID does all the issuing and verifying |

They use Node's built-in test runner, with no packages.

## Run

```bash
node --test test/proxy.test.mjs        # any time
node scripts/start.mjs                 # in one terminal
node --test test/credential.test.mjs   # in another terminal
```

The credential test reads `STUDENT_PASSWORD` from `thunderid/civictrust.env`. Its first check really forges the fictional student's activity, directly on this computer, to prove that the proxy is what stops it. It then puts the record back. If it is cut off in between, import the config again to reset the record.

## Results (2027-01-01, throwaway and real ThunderID)

| Check | Result |
|---|---|
| Control: without the proxy, the student can forge their activity | Confirmed |
| Through the proxy, all 36 attempts to reach the record are refused, and it is unchanged | Pass |
| A request hidden inside another never reaches ThunderID | Pass |
| Admin, Console, sign-up and verifier-side routes are refused | Pass |
| With the public address as `Host`, sign-in works, and `/console` and `/users/me` are refused | Pass |
| The proxy refuses a ThunderID certificate that is untrusted or for another name | Pass |
| The credential is issued through the proxy with the approved details | Pass |
| The verifier accepts it, and sees only what was shown | Pass |
| The verifier refuses a missing date, an edited activity and someone else's key | Pass |
| Heidi receives the credential through the real tunnel, with the approved details | Pass, on an iPhone |

19 of 19 passed on both: 8 proxy checks and 11 credential checks. They call the proxy directly, with the tunnel's address as `Host`. `test/proxy.test.mjs` uses `openssl`, which macOS includes, to make throwaway certificates.

## Check with Heidi

1. Run `node scripts/start.mjs` and wait for "Ready".
2. Sign in to the Console at <https://localhost:8090/console>.
3. Open **Verifiable Credentials > Templates** and choose **Generate offer** next to Civic Volunteer Credential.
4. Scan the QR code with Heidi, and sign in as `amaya.perera`.
5. Check that Heidi shows the credential with the right activity.
6. Press Ctrl+C in the start script's terminal to close the tunnel.

Presenting from Heidi needs a verifier screen with a QR code, so that is checked in phase 2.
