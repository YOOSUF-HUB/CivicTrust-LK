# Phase 2a: Trust test

**Purpose:** find out how a separate ThunderID can trust only the society, before building the real verifier.

**Status:** done, on three throwaway ThunderIDs: the society, the verifier and a fake issuer. Each had its own keys.

## What the verifier needs

Both settings are required.

1. The society's public signing certificate (`config/certs/ecdsa-signing.cert`), copied to the verifier and listed in its `deployment.yaml`:

   ```yaml
   openid4vp:
     client_id_scheme: "x509_hash"
     trusted_anchors:
       - name: "society"
         cert_file: "config/certs/society.cert"
   ```

2. `enforceTrustedIssuer: true` in the verifier's `presentation_definition`.

**Without the second setting, ThunderID v1.1.2 accepts a fake issuer and gives no warning, even when the certificate is listed.** `trustedAuthorities` alone does not help either.

Only the certificate is copied. The society's private key never leaves its own ThunderID.

## Results (2027-01-01)

The fake issuer copied the society's web address, credential type and claims. Its certificate also had the same name, because every ThunderID names its certificate `localhost`.

| Verifier settings | Society | Fake issuer |
|---|---|---|
| Nothing set | Accepted | **Accepted** |
| Certificate listed only | Accepted | **Accepted** |
| Certificate listed and `trustedAuthorities` | Accepted | **Accepted** |
| `enforceTrustedIssuer` only | Refused | Refused |
| **Certificate listed and `enforceTrustedIssuer`** | **Accepted** | **Refused** |

With both settings on:

| Check | Result |
|---|---|
| Fake issuer adds the society's certificate to its credential, or sends no certificate | Refused |
| Edited activity, missing date, or someone else's wallet key | Refused |
| Society's ThunderID is switched off | Its credential is still accepted |
| Society's tunnel address has changed | Old and new credentials are both accepted |
| The listed certificate file is missing | The verifier does not start |

The verifier trusts the society's key, not its web address. If the society's ThunderID is set up again, it gets a new key. The verifier then needs the new certificate, and older credentials stop working.

These checks used the test wallet in `test/wallet.mjs`, not Heidi.
