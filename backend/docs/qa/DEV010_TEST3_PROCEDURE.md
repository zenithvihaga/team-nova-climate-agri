# Test #3: real SMS and Geo-Filter Leak Test

**Planned:** 2026-12-08, 21:00 Sri Lanka time. **Status:** prepared, **not executed**.
No real SMS has been sent. Steps 5 and 6 need explicit human approval.

Run **locally** with `DEMO_MODE=0` and a separate database. Never on the public demo.

## 1. Go / no-go before anything else

| # | Check | Why |
|---|---|---|
| 1 | The Twilio account can deliver to Sri Lanka from the configured sender | Twilio's [Sri Lanka SMS guidelines](https://www.twilio.com/en-us/guidelines/lk/sms) require a registered alphanumeric Sender ID for Dialog, Etisalat and Hutchison and state that unregistered senders are blocked; Mobitel is limited to certain traffic types. Registration takes weeks. Read the page and check the console. |
| 2 | Trial account: every recipient is a verified caller ID | trial accounts send only to verified numbers, and add a prefix that increases segments |
| 3 | Three people agreed to take part | two intended for Kalutara (K1, K2), one for Anuradhapura (A1) |
| 4 | Expenditure approved | 2 messages expected |
| 5 | Team agrees to `OFFICER_INVITES_ENABLED=1` for this local run | invitation officers are still a proposal |

If check 1 fails, **do not claim real delivery**. Run steps 2-4 and 7 as a dry run
(`SMS_DRY_RUN=1`), which proves recipient filtering, or agree a local SMS gateway
(not implemented in the backend).

**Replies:** Twilio lists two-way SMS as not supported for Sri Lanka. Replies are
verified with signed test requests (step 7), not from handsets.

## 2. Setup (PowerShell, repository root)

Install the DEV-010 requirements first. Do not read or edit `.env`; set variables
in this shell, which override it.

```powershell
$py = "backend\.venv\Scripts\python.exe"
$env:NOVA_SKIP_DOTENV = "1"
$env:DB_PATH = "$env:TEMP\nova-test3.db"
$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
$env:JWT_SECRET = [Convert]::ToBase64String($b)
$env:DEMO_MODE = "0"
$env:OFFICER_INVITES_ENABLED = "1"
$env:AI_MODE = "cache"
$env:SMS_DRY_RUN = "1"
$env:SMS_REAL_SEND_APPROVED = "0"
$env:AUTO_ALERTS_ENABLED = "0"      # Test #3 sends manually, exactly once
# How each number's ownership was checked, e.g. "owner present, read the number out, 2026-12-08"
$ev = "DESCRIBE THE VERIFICATION"

& $py -m backend.manage init-db
& $py -m backend.manage enroll-test-recipient --phone 07XXXXXXXX --ds KAL-BUL --confirm-consent --evidence $ev   # K1
& $py -m backend.manage enroll-test-recipient --phone 07XXXXXXXX --ds KAL-BUL --confirm-consent --evidence $ev   # K2
& $py -m backend.manage enroll-test-recipient --phone 07XXXXXXXX --ds ANU-NUW --confirm-consent --evidence $ev   # A1
& $py -m backend.manage preview-recipients --ds KAL-BUL     # expect exactly 2 ELIGIBLE
& $py -m backend.manage preview-recipients --ds ANU-NUW     # expect exactly 1 ELIGIBLE
& $py -m backend.manage issue-invite --ds KAL-BUL --hours 4
```

An officer's scope is **one DS division**, not a district. K1 and K2 must both be
in the officer's DS to receive the same alert. (Putting K2 in `KAL-AGA` instead
demonstrates that even another Kalutara DS is excluded.)

## 3. Start the server and claim the officer

```powershell
& $py -m uvicorn backend.main:app --port 8000
```

In a second shell:

```powershell
$u = "http://127.0.0.1:8000"
$claim = Invoke-RestMethod "$u/api/auth/officer-claim" -Method Post -ContentType "application/json" -Body '{"phone":"07XXXXXXXX","password":"CHOOSE_A_PRIVATE_ONE","claim_code":"PASTE_INVITE_CODE"}'
$h = @{ Authorization = "Bearer " + $claim.data.token }
```

The officer's phone must differ from K1, K2 and A1.

## 4. Dry run first

```powershell
$msg = '{"message":"TEST ONLY - Team Nova exercise. No real flood. No action needed.","lang":"en"}'
# The extra ds_id is a deliberate cross-zone attempt; it must be ignored.
$spoof = '{"message":"TEST ONLY - Team Nova exercise. No real flood. No action needed.","lang":"en","ds_id":"ANU-NUW"}'
Invoke-RestMethod "$u/api/alerts/send" -Method Post -Headers $h -ContentType "application/json" -Body $spoof
```

Expect `ds_id=KAL-BUL`, `dry_run=true`, `recipient_count=2`,
`real_eligible_count=2`, `segments=1`.

Always label the message `TEST ONLY` yourself. **Never send the flood
simulation's prefilled text as a real SMS:** it is not labelled as a test, and all
eight scenario alerts ask the farmer to reply `1` or `2`, which cannot be received
in Sri Lanka through Twilio. A farmer's "damage" reply would be lost.

## 5. Open the real-send gates (APPROVAL REQUIRED)

Stop the server. Set the Twilio variables privately in the same shell (do not paste
them into chat or commit them). `TWILIO_FROM_NUMBER` takes the approved Sender ID
or number.

```powershell
$env:SMS_DRY_RUN = "0"
$env:SMS_REAL_SEND_APPROVED = "1"
$env:SMS_COOLDOWN_MIN = "30"
& $py -m backend.manage preview-recipients --ds KAL-BUL   # gates open, still exactly 2
& $py -m uvicorn backend.main:app --port 8000
```

The dry run in step 4 starts a 30-minute cooldown for the DS. Either wait, or use a
fresh `DB_PATH` and repeat step 2. Do not lower the cooldown during the test.

## 6. Send once, and the leak test

Send `$msg` from step 4 **once**.

| # | Action | Expected |
|---|---|---|
| T1 | send alert | `dry_run=false`, `recipient_count=2`, `sent_count=2` |
| T2 | check handsets | K1 and K2 receive it; **A1 receives nothing**. `sent` means the provider accepted it, not that it was delivered: confirm on handsets and in the Twilio console |
| T3 | send the same request again | `429 SMS_COOLDOWN`, no message |
| T4 | cross-zone attempt (`$spoof`, run in step 4 as a dry run; during cooldown it returns `429`) | scope stays `KAL-BUL`; A1 is never selected |
| T5 | `GET /api/officer/dashboard` | one real dispatch, 2 recipients, KAL-BUL data only |
| T6 | request without a token | `401` |

Keep `AUTO_ALERTS_ENABLED=0` for the whole test so only the manual send happens.
The command refuses a third Kalutara or second Anuradhapura recipient.

## 7. Replies (signed simulation, sends nothing)

Automated coverage: `pytest backend/tests/test_dev010_integration.py -q` checks
signature rejection, farmer association, replay by `MessageSid`, and the
dashboard `sms_replies` list. A live provider webhook needs `SMS_INBOUND_URL` set
to the exact public HTTPS URL.

## 8. Rollback (always, immediately after)

Stop the server, then:

```powershell
$env:SMS_DRY_RUN = "1"
$env:SMS_REAL_SEND_APPROVED = "0"
Remove-Item Env:TWILIO_ACCOUNT_SID, Env:TWILIO_AUTH_TOKEN, Env:TWILIO_FROM_NUMBER -ErrorAction SilentlyContinue
& $py -m backend.manage revoke-test-recipients
& $py -m backend.manage preview-recipients --ds KAL-BUL   # expect 0 ELIGIBLE, gates closed
```

Keep a screenshot of results with phone numbers masked, then delete
`$env:TEMP\nova-test3.db` (it holds real numbers).

## 9. Record

| Test | Result | Evidence |
|---|---|---|
| T1 | | |
| T2 | | |
| T3 | | |
| T4 | | |
| T5 | | |
| T6 | | |
