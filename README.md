# CivicTrust LK

Verifiable volunteer credentials for Sri Lankan university communities, built on [ThunderID](https://github.com/thunder-id/thunderid).

> **Status: early proof of concept.** The credential and apps are still being built. Do not use it with real student data.

## The problem

University societies usually confirm volunteer work with a PDF certificate. A PDF is easy to edit, and checking one means contacting the society by hand.

## The idea

1. A society approves a student's volunteer activity.
2. The student receives a signed credential in a phone wallet.
3. Another organisation scans a QR code to verify it, and sees only the details it asked for.

ThunderID does the issuing and verifying through open standards: OpenID4VCI, OpenID4VP and SD-JWT VC.

## Scope

One society, one student, one credential, one wallet and one independent verifier. All organisations and people in the demo are fictional.

This is not a university management system, a national ID, a government certification or a production service.

## Roadmap

- [ ] Volunteer credential, with students unable to edit their own record
- [ ] Independent verifier that trusts only the society's certificate
- [ ] Society approval screen and verifier result screen
- [ ] Setup guide and demo video

## Known limits

- An issued credential cannot be withdrawn. It stays valid until it expires.
- A society and a verifier each need their own ThunderID deployment.
- The phone wallet needs ThunderID on a public HTTPS address.

## Licence

[Apache License 2.0](LICENSE). CivicTrust LK is an independent project and is not affiliated with or endorsed by ThunderID.
