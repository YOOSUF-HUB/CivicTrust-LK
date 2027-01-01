# CivicTrust LK

An open-source proof of concept. A Sri Lankan university society issues a verifiable volunteer credential to a student's phone wallet, and a separate organisation verifies it. It replaces forgeable PDF certificates.

## How to work with me

- Keep explanations simple and short. Guide me one step at a time.
- Propose a plan and get my yes before choosing a language or framework. None has been chosen.
- Ask before creating a GitHub repository, pushing, or publishing anything.

## Rules

- ThunderID must do the real issuing and verifying (OpenID4VCI, OpenID4VP, SD-JWT VC). Never simulate or reimplement it.
- Fictional organisations and synthetic student data only.
- Scope: one society, one student, one credential, one wallet (Heidi), one independent verifier.
- Out of scope for now: several societies, revocation, a custom wallet, an AI assistant.
- Licence: Apache 2.0.
- Never commit passwords, signing keys, `.env` files, ThunderID's "Direct Auth Secret", or ThunderID's database. Never ask me to paste them in chat.

## Already working on this Mac

- ThunderID v1.1.2 is in `~/Downloads/thunderid-1.1.2-macos-arm64/`, on `https://localhost:8090` (self-signed certificate). Console: `/console`.
- `~/Downloads/start-thunderid.sh` opens a Cloudflare quick tunnel, updates `deployment.yaml`, runs `setup.sh` and `start.sh`. Ctrl+C stops it all.
- ThunderID's Wayfinder sample was issued to and verified from Heidi on an iPhone on 2027-01-01. Issuer and verifier were the same ThunderID.
- Sample config to copy the format from: `~/Downloads/sample-app-wayfinder-1.1.2/thunderid-config/redirect/thunderid-config.yaml`. Useful blocks: `user_type`, `user`, `credential_configuration`, `presentation_definition`, and the `heidi-wallet-app` application. Import it through the Console with its `.env` file.

## The credential: CivicVolunteerCredential

- Claims: student name, activity, role, hours, date, society.
- The verifier requires activity, society and date. Name is optional. It asks for nothing else.
- `sub` is the ThunderID user ID and the verifier always sees it. Make it random, never a student number.

## Known ThunderID v1.1.2 limits

- **Most important:** claims come from the user's profile, and a signed-in user can change their profile with `PUT /users/me`. I confirmed a user can forge a validly signed claim this way. Put a proxy between the tunnel and ThunderID that refuses `PUT /users/me` and `PUT /users/me/**`, and test that it cannot be bypassed (path variants, trailing slash, encoding). The wallet must still be able to issue and present through the proxy.
- Turn off self-registration for students (`allowSelfRegistration: false`).
- A missing claim is left out without an error. Offers are public and not tied to one student. Show an offer only after the society approves, and make the verifier require its claims.
- One profile holds one activity at a time. Issue one before approving the next.
- No revocation. Default credential expiry is 30 days.
- No pre-authorised code, so the student signs in to ThunderID from the wallet.
- One signing key per deployment, so the independent verifier needs its own ThunderID.
- An empty `openid4vp.trusted_anchors` turns off issuer checks. Pin the society's certificate on the verifier.
- Set `openid4vp.client_id_scheme: "x509_hash"`, or the verifier names itself "localhost".
- Run `setup.sh` before `start.sh`. `--bootstrap-and-serve` fails on a fresh download.

## Localhost and the phone

- The apps can run on localhost. The phone cannot reach localhost, so ThunderID needs the public HTTPS tunnel whenever the wallet is used.
- A quick tunnel gets a new address on each restart. Then `deployment.yaml` must change and `setup.sh` must run again (the start script does both).
- Error 1033 means the tunnel is down. It may reconnect by itself.
- The Lissi wallet failed with "Unable to initiate the authentication", cause unknown. Use Heidi.
- Close the tunnel after testing.

## Build order

1. **Credential.** Configure the credential, a fictional society, a synthetic student and the profile-edit block. Done when the student's attempt to change their own activity fails and Heidi still receives the credential.
2. **Independent verifier.** Add a second ThunderID that trusts only the society's certificate. Done when a real credential passes and one from an untrusted issuer fails.
3. **Two small web apps.** A society approval screen and a verifier result screen. Done when someone else completes the flow without help.
4. **Publish.** README, setup guide, known limits, licence and a demo video.
