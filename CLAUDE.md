# CivicTrust LK

An open-source proof of concept. A Sri Lankan university society issues a verifiable volunteer credential to a student's phone wallet, and a separate organisation verifies it. It replaces forgeable PDF certificates.

## How to work with me

- Keep explanations simple and short. Guide me one step at a time.
- Propose a plan and get my yes before choosing a language or framework. Node.js with no packages is chosen for the proxy, start script and tests. Nothing is chosen for the web apps.
- I make every commit and push myself. Leave changes uncommitted and suggest a commit message, with no co-author or "Generated with" line.
- Ask before publishing anything.

## Rules

- ThunderID must do the real issuing and verifying (OpenID4VCI, OpenID4VP, SD-JWT VC). Never simulate or reimplement it.
- Fictional organisations and synthetic student data only.
- Scope: one society, one student, one credential, one wallet (Heidi), one independent verifier.
- Out of scope for now: several societies, revocation, a custom wallet, an AI assistant.
- Licence: Apache 2.0.
- Never commit passwords, signing keys, `.env` files, ThunderID's "Direct Auth Secret", or ThunderID's database. Never ask me to paste them in chat.

## Fresh start

- CivicTrust shares nothing with ThunderID's Wayfinder sample, which was only a separate test. Never import its config, copy its code, or use its ThunderID, database or keys. Reading its published config to learn the file format is fine.
- Everything the project needs lives in this repo folder. `./scripts/setup.sh` downloads ThunderID v1.1.2 and cloudflared 2026.12.2, with checksum checks, into `runtime/`. Git ignores `runtime/` because ThunderID keeps its keys and database there.
- ThunderID runs from `runtime/thunderid/` on `https://localhost:8090` (self-signed certificate). Console: `/console`. Any other ThunderID on this Mac must be stopped first, because it uses the same port.
- Useful config blocks: `user_type`, `user`, `credential_configuration`, `presentation_definition`, and an `application` for Heidi. Import them through the Console with an `.env` file.
- Heidi sets its own client ID (`c3ce7a6c-2bbb-4abe-909c-41bc9463d3c5`) and redirect address (`ch.ubique.funke://issuance`). Both are public and the same in every project that uses it.

## The credential: CivicVolunteerCredential

- Claims: student name, activity, role, hours, date, society.
- The verifier requires activity, society and date. Name is optional. It asks for nothing else.
- `sub` is the ThunderID user ID and the verifier always sees it. Make it random, never a student number.

## Known ThunderID v1.1.2 limits

- **Most important:** claims come from the user's profile, and a signed-in user can change their profile with `PUT /users/me`. I confirmed a user can forge a validly signed claim this way. Put a proxy between the tunnel and ThunderID that refuses `PUT /users/me` and `PUT /users/me/**`, and test that it cannot be bypassed (path variants, trailing slash, encoding). The wallet must still be able to issue and present through the proxy.
- Turn off self-registration for students (`allowSelfRegistration: false`).
- A missing claim is left out without an error. Offers are public and not tied to one student. Show an offer only after the society approves, and make the verifier require its claims.
- One profile holds one activity at a time. Issue one before approving the next.
- Wallet sign-in fails with `invalid_target` unless a `defaultResourceServer` is set. Ours grants no permissions. Never use the built-in "System" one.
- `allowedUserTypes` on the Heidi client is not enforced. Another account gets a credential with no claims, so the verifier must require its claims.
- `POST /openid4vp/initiate` needs no login, so keep it off the public proxy.
- No revocation. Default credential expiry is 30 days.
- No pre-authorised code, so the student signs in to ThunderID from the wallet.
- One signing key per deployment, so the independent verifier needs its own ThunderID.
- **The verifier accepts any issuer by default.** It needs both the society's certificate in `openid4vp.trusted_anchors` and `enforceTrustedIssuer: true` in its `presentation_definition`. With the certificate alone, a fake issuer is accepted without a warning.
- Set `openid4vp.client_id_scheme: "x509_hash"`, or the verifier names itself "localhost".
- With a public address set, the Console on `localhost` stays blank after sign-in unless three things are set: its redirect address (`start.sh --bootstrap --console-redirect-uris`), the public address in `connect-src` (`config/resources/server_configs/csp.yaml`), and a `cors` server config with `allowedOrigins` for `https://localhost:8090`.
- ThunderID's `start.sh` and `setup.sh` may say "Port 8090 is already in use" because of a browser's old connections. Never run the `kill -9` command they suggest: it would close the browser. Our start script avoids this by running the `thunderid` program directly.
- Run ThunderID's `setup.sh` before its `start.sh`. `--bootstrap-and-serve` fails on a fresh download.

## Localhost and the phone

- The apps can run on localhost. The phone cannot reach localhost, so ThunderID needs the public HTTPS tunnel whenever the wallet is used.
- A quick tunnel gets a new address on each restart. Then ThunderID's settings must change, but its own `setup.sh` does not need to run again. `node scripts/start.mjs` does what is needed, without the admin password, and restores the settings on exit.
- Error 1033 means the tunnel is down. It may reconnect by itself.
- The Lissi wallet failed with "Unable to initiate the authentication", cause unknown. Use Heidi.
- Never point a tunnel straight at ThunderID. `proxy/server.mjs` must be in front of it, and allows only listed routes.
- Tests: `node --test test/proxy.test.mjs`, and `node --test test/credential.test.mjs` while the start script runs.
- Close the tunnel after testing.

## Build order

The phases, tasks and status are in `docs/PLAN.md`. Keep it up to date.

0. **Foundations.** A new ThunderID running from `runtime/`. Done when it runs, and we know whether the Console works without the tunnel and a small config imports cleanly.
1. **Credential.** Configure the credential, a fictional society, a synthetic student and the profile-edit block. Done when the student's attempt to change their own activity fails and Heidi still receives the credential.
2. **Independent verifier.** Add a second ThunderID that trusts only the society's certificate. Done when a real credential passes and one from an untrusted issuer fails.
3. **Two small web apps.** A society approval screen and a verifier result screen. Done when someone else completes the flow without help.
4. **Publish.** README, setup guide, known limits, licence and a demo video.
