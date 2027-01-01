# Phase 1a: Credential config

**Purpose:** define who issues the credential, who receives it, what it says and what a verifier may ask for.

**Status:** imported into the real ThunderID on 2027-01-01, after testing on a throwaway one with a script acting as the wallet. Heidi on a phone is tested in phase 1c.

## Configuration

Everything is in [`thunderid/civictrust-config.yaml`](../thunderid/civictrust-config.yaml).

| Part | Value |
|---|---|
| Society | Lotus Bay University Volunteer Society (fictional) |
| Student | Amaya Perera, username `amaya.perera` (fictional), with a random ID |
| Credential | `civic-volunteer-credential`, type `urn:civictrust-lk:volunteer:1`, valid for 30 days |
| Claims | `full_name`, `activity`, `activity_role`, `hours`, `activity_date`, `society` |
| Verifier request | Requires `activity`, `society` and `activity_date`. `full_name` is optional |
| Wallet client | Heidi's own public client ID and redirect address |
| Default resource server | Grants no permissions. ThunderID refuses wallet sign-in without one |

The student's password is the only secret. It goes in `thunderid/civictrust.env`, which Git ignores.

## Import

1. Copy `thunderid/civictrust.env.example` to `thunderid/civictrust.env` and set `STUDENT_PASSWORD`. Use letters and numbers, without quotes.
2. With ThunderID running, back up its two main databases:

   ```bash
   mkdir -p runtime/backup-before-1a
   for db in configdb entitydb; do
     sqlite3 "runtime/thunderid/database/$db.db" ".backup 'runtime/backup-before-1a/$db.db'"
   done
   ```

3. In the Console, open **Import Configuration**. Choose `civictrust-config.yaml`, then `civictrust.env`.
4. Run the **Test**. It should report 8 of 8 resources. Then import.

Importing again is safe, but it resets the student's record to the values in the file.

## Results (2027-01-01)

| Check | Result |
|---|---|
| Dry run and import on top of the phase 0 config | Pass, 8 of 8 |
| Importing a second time | Pass, updates without duplicates |
| Import without a student password | Refused |
| Student signs in with Heidi's client settings and gets a credential | Pass, all 6 claims correct |
| `sub` is the random student ID | Pass |
| Verifier accepts required claims, with and without the name | Pass |
| Verifier refuses a missing date | Pass |
| Verifier refuses an edited activity | Pass |
| Verifier refuses a credential presented with someone else's key | Pass |
| Verifier refuses claims it did not ask for | Pass |
| Self sign-up through the Heidi client | Refused |
| Student uses the wallet sign-in to list users | Refused |

## Known gaps

- **A student can still forge a claim.** `PUT /users/me` with the wallet's own token changed the activity, and the next credential was validly signed with the forged value. The phase 1b proxy closes this, so never point a tunnel straight at ThunderID.
- **Other accounts can use the Heidi client.** ThunderID v1.1.2 does not enforce `allowedUserTypes` there. The admin account received a credential with no claims, which fails the verifier's required claims.
- **The wallet may not show the name as optional.** ThunderID accepts a presentation without it, but the request lists all four claims alike.
- **Issuer and verifier are the same ThunderID** until phase 2.
