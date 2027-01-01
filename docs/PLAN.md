# Build plan

CivicTrust LK is built in phases. Each phase has its own branch, and the next one starts only when the current "done when" is met.

| Phase | Status |
|---|---|
| 0. Foundations | Done |
| 1. Credential | Done |
| 2. Independent verifier | In progress: trust test done |
| 3. Two web apps | Not started |
| 4. Publish | Not started |

## Phase 0: Foundations

Details: [phase-0.md](phase-0.md)

- [x] `scripts/setup.sh` downloads fixed versions of ThunderID and cloudflared into `runtime/` and checks their checksums
- [x] A new ThunderID runs from `runtime/` with its own keys, database and admin password
- [x] The ThunderID Console can stay on `localhost` when ThunderID has a public address, with three settings (see 1b). Tested with a second local address standing in for the tunnel
- [x] A small CivicTrust config file imports cleanly through the Console

**Done when** the new ThunderID runs and both questions are answered.

## Phase 1: Credential

- [x] **1a. Config:** a fictional society, one synthetic student, the CivicVolunteerCredential, the verifier request and the Heidi wallet client ([details](phase-1a.md))
- [x] **1b. Proxy and start script:** the proxy sits between the tunnel and ThunderID. It allows only the routes the wallet and sign-in page need, and refuses everything else. The start script opens the tunnel and keeps the Console on `localhost` ([details](phase-1b.md))
- [x] **1c. Test** ([details](phase-1c.md))
  - [x] Automated tests pass on a throwaway ThunderID
  - [x] Automated tests pass on the real ThunderID, using the tunnel's address
  - [x] Heidi receives the credential on a phone, through the real tunnel

The automated test must show that:

1. the profile edit works directly against ThunderID, so the proxy is what stops it
2. the same edit is refused through the proxy, including trailing slash, encoded, double-slash and upper-case paths
3. ThunderID still issues a credential through the proxy, with the original activity

**Done when** the student's attempt to change their own activity fails and Heidi still receives the credential.

## Phase 2: Independent verifier

- [x] **2a. Trust test**, on throwaway copies ([details](phase-2a.md))
  - [x] The verifier can trust only the society's certificate, and refuses a fake issuer
  - [x] A credential still verifies after the society's tunnel address changes
- [ ] **2b. Real verifier**
  - [ ] A second ThunderID with its own signing key, tunnel and proxy
  - [ ] It trusts only the society's certificate
  - [ ] An automated test proves that it refuses an untrusted issuer
- [ ] **2c. Heidi** presents the credential to the verifier, using a QR code

**Done when** a real credential passes and one from an untrusted issuer fails.

## Phase 3: Two web apps

- [ ] **3a. Society screen:** approve an activity, then show the credential offer as a QR code
- [ ] **3b. Verifier screen:** show the request as a QR code, then the result

The society screen needs admin access to update the student's record. That access stays on the server and never reaches the browser.

**Done when** someone else completes the flow without help.

## Phase 4: Publish

- [ ] README, setup guide, known limits and demo video

**Done when** a stranger can set it up from the guide alone.

## What is in the repository

Our config, scripts, proxy, tests, web apps and docs. ThunderID and cloudflared are downloaded by the setup script at fixed versions.

Some things cannot be in the repository:

- **Passwords, signing keys, `.env` files and ThunderID's database.** They are created on each machine and ignored by Git.
- **Heidi**, which is installed from the phone's app store.
- **Cloudflare's tunnel service**, which runs online.

## Out of scope for now

Several societies, revocation, a custom wallet and an AI assistant.
