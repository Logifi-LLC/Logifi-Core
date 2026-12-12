# Logifi partner read API

A pilot can let an app read their own logbook. The app cannot write unless the pilot also grants a write scope. Write tokens from before this API cannot read. Names, tails, and tokens below are fictional.

Base URL: `https://www.logifi.io/api/partner/v1`

Connect with the same authorize, token, and revoke calls as the flight API. See `partner-flight-api.md`.

## Scopes

Ask for one or more of these. A request that omits `scope` still grants only `flights:write` and `endorsements:write`.

| Scope | Plain words | What it allows |
| --- | --- | --- |
| `logbook:read` | Read logbook entries | `GET /entries` |
| `totals:read` | Read flight totals | `GET /totals` |
| `endorsements:read` | Read endorsements | `GET /endorsements` |
| `profile:read` | Read name, certificates, and medical date | `GET /profile` |
| `currency:read` | Read night, flight review, and instrument currency | `GET /currency` |

`offline_access` does not grant data. Refresh tokens are issued either way.

A token whose scope is `logbook:read` receives `403 insufficient_scope` on `POST /flights` and on every other read route. A token whose scope is `flights:write` receives `403 insufficient_scope` on every read route.

The consent screen lists each granted scope in those plain words.

## Entries

`GET /api/partner/v1/entries`

Header: `Authorization: Bearer ACCESS_TOKEN`

Query:

- `from`, `to`: `YYYY-MM-DD`, inclusive. Either may be omitted.
- `role`: `PIC`, `SIC`, `Dual Received`, `Solo`, `Safety Pilot`, `Examiner`, or `Instructor`.
- `excludeFlightNumberPrefix`: 1 to 16 letters or digits. Drops entries whose flight number starts with that text. Matching ignores case. A blank flight number stays.
- `limit`: 1 to 100. Default 50.
- `cursor`: the `nextCursor` from the previous page.

The user id is taken from the token. A `user_id` query parameter is ignored.

```json
{
  "entries": [
    {
      "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "date": "2026-03-02",
      "entryType": "flight",
      "simDevice": null,
      "role": "PIC",
      "aircraft": "Cessna 172S",
      "tail": "N123AB",
      "route": "KORD KMDW",
      "flightNumber": "214",
      "times": {
        "total": 2,
        "pic": 2,
        "sic": null,
        "dual": null,
        "solo": null,
        "night": null,
        "actualInstrument": null,
        "simulatedInstrument": null,
        "dualGiven": null,
        "crossCountry": null,
        "ffs": null,
        "ftd": null,
        "atd": null
      },
      "remarks": "Pattern work for Alex Kim.",
      "importSource": null
    }
  ],
  "nextCursor": null
}
```

`id` is the stable entry id. The response has no account id, batch id, or signature hash. `route` is the stored route, or `departure-destination` when the stored route is blank. `entryType` is `flight` or `simulator`, using the same rules as the totals report. `simDevice` is `FFS`, `FTD`, `ATD`, or null. Simulator rows still expose session length on `times.total`; clients summing airplane time should skip `entryType` `simulator` or use `GET /totals`.

Hours on `times` are the values used for display and totals. On an OOOI row, when the stored tenth matches the block from out to in, `hours` is that block in minutes divided by 60. A stored 2.8 with out 1402 and in 1654 is `{ "hours": 2.8667, "display": "2:52", "mode": "clock" }` when Time display is Auto. A hand-edited tenth that does not match stays as stored. `timeDisplay` repeats each hour with the string the logbook shows. Always decimal shows `2.8`.

## Totals

`GET /api/partner/v1/totals`

Same `from`, `to`, `role`, and `excludeFlightNumberPrefix` filters. Also `window`: `last30`, `last90`, `last365`, `last12CalendarMonths`, `last24CalendarMonths`, or `all` (default).

Filters choose entries. Hours are then computed by Logifi's existing totals report: void rows and superseded originals are dropped, and simulator time stays out of the airplane columns. `report.grandTotal.airplane.pic` is PIC time on the remaining entries. It is not a count of rows whose role is PIC.

Example: PIC time, excluding flight numbers that start with 9.

`GET /totals?role=PIC&excludeFlightNumberPrefix=9&window=all`

If the book has a PIC leg `9100` for 1.2 hours and a PIC leg `214` for 2.0 hours, `report.grandTotal.airplane.pic` is `2`.

`asOf` is today in UTC. The report shape matches the in-app totals report: `grandTotal`, `byCategoryClass`, `byAircraftType`, and `bySimulator`. `grandTotal` hours are the exact sum, using the OOOI block when a stored tenth matches that block. `display.grandTotal` is that sum after one rounding step: decimal totals round down (`5.6167` shows as `5.6`), and Always H:MM uses exact minutes (`5:37`).

## Endorsements

`GET /api/partner/v1/endorsements`

The pilot's own endorsements (where they are the student). `from` and `to` filter `createdAt`. Same `limit` and `cursor` as entries.

```json
{
  "endorsements": [
    {
      "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "title": "A.6 Solo flight",
      "templateCode": "A.6",
      "regulationRefs": "61.87(n)",
      "status": "signed",
      "renderedBody": "I certify that Alex Kim has received the required training.",
      "signedAt": "2026-03-02T00:00:00.000Z",
      "expiresAt": null,
      "importSource": null,
      "createdAt": "2026-03-02T00:00:00.000Z"
    }
  ],
  "nextCursor": null
}
```

Another pilot's endorsements are not returned. Instructor account ids and signature hashes are not returned.

## Profile

`GET /api/partner/v1/profile`

```json
{
  "name": "Alex Kim",
  "certificates": "Commercial Pilot\nInstrument Airplane",
  "certificateNumber": null,
  "cfi": null,
  "medical": { "class": "Second", "expiresOn": "2027-06-30" }
}
```

`certificates` is the text the pilot saved. `medical` is null until they set a class and an expiration date in Settings. This is not an FAA registry lookup. Address, date of birth, and credits are not returned.

Medical class is `First`, `Second`, `Third`, or `BasicMed`.

## Currency

`GET /api/partner/v1/currency`

Night currency (14 CFR 61.57(b)), flight review (14 CFR 61.56), and instrument currency (14 CFR 61.57(c) and (d), including whether an IPC is required). These are the calculations the logbook already runs. No other currency rule is added.

The response is status, dates, and counts. It does not include the flights that produced the result. Filters from the totals route are not applied. Currency is the whole logbook, with void and superseded rows dropped the same way as the dashboard.

`flightReview.status` is `missing` when no entry has the Flight Review tag. `instrument.needsIpc` is true when instrument experience is past the grace period. An IPC tag on an entry is what restores it. Remarks are not read as an IPC.

## Revoke

`POST /api/partner/v1/revoke` with the refresh token revokes the connection and its access tokens. Revoking one access token revokes that token. The pilot can also disconnect the app in Settings. The next read with a revoked token fails. Saved flights stay in the logbook.

## Errors and limits

| HTTP | Body | When |
| --- | --- | --- |
| 401 | `invalid_token` | Missing, expired, or revoked access token |
| 403 | `insufficient_scope` | Token does not include this route's scope |
| 403 | `access_denied` | Connection or app is revoked or disabled |
| 400 | `invalid_request` | Bad date, role, prefix, window, limit, or cursor |
| 429 | `temporarily_unavailable` | More than 120 requests in a minute for this pilot or this IP |
| 503 | `unavailable` | The read could not be completed |

Read limits use the same one-minute window as writes. They have their own counters, so a read burst does not spend the write budget. A filtered read that would scan more than 20,000 entries, or more than 2,000 endorsements, returns `503` instead of a partial logbook. Responses are `cache-control: no-store`. Logbook text is not written to server logs.

## ChatGPT and Claude

A pilot can connect those apps through the hosted MCP endpoint. See `partner-mcp.md`. That path can only receive the read scopes above.
