# Logifi partner flight API

A company can send finished flights and unsigned endorsement drafts into a pilot's logbook after the pilot connects that company once. Every company uses the same JSON. There are no signed partners yet. The names, tail number, and tokens below are fictional.

Base URL: `https://www.logifi.io/api/partner/v1`

## What you can do

- Ask a pilot to connect your app.
- Push a finished flight, and update it with the same `externalId` until the pilot edits or signs it.
- Push an unsigned AC 61-65 endorsement draft. The instructor signs it in Logifi.
- Retry with the same `externalId`.

## What you cannot do

- Read the logbook with a write token. Reading is a separate grant. See `partner-read-api.md`.
- Apply a CFI signature. The instructor signs in Logifi.
- Change a flight after the pilot edits or signs it. Logifi keeps the pilot's version and opens a review.
- Merge a flight into an existing row. If the date, tail, airports, and out/in times look like the same leg, the pilot chooses keep both, keep mine, or use yours.
- Send a flight dated after today (UTC).

The pilot can disconnect the app in Settings, under Connected apps. Flights already saved stay in the logbook.

## Connect

Send the pilot to:

```
https://www.logifi.io/api/partner/v1/authorize
  ?client_id=YOUR_CLIENT_ID
  &redirect_uri=https://app.example.com/logifi/callback
  &response_type=code
  &state=RANDOM_STRING
  &scope=flights:write%20endorsements:write
```

Ask only for `flights:write`, `endorsements:write`, or both. The consent screen names your app and says you cannot read the logbook, cannot sign for the instructor, and cannot change a flight after the pilot edits or signs it.

On allow, Logifi redirects to your exact `redirect_uri` with `code` and `state`. On deny, it redirects with `error=access_denied`.

Exchange the code from your server:

`POST /api/partner/v1/token`

```
grant_type=authorization_code
&code=THE_CODE
&redirect_uri=https://app.example.com/logifi/callback
&client_id=YOUR_CLIENT_ID
&client_secret=YOUR_CLIENT_SECRET
```

```json
{
  "access_token": "logifi_at_example_not_real",
  "token_type": "Bearer",
  "expires_in": 3600,
  "refresh_token": "logifi_rt_example_not_real",
  "scope": "flights:write endorsements:write"
}
```

Access tokens last one hour. Refresh tokens last 90 days and rotate on use. Call `POST /api/partner/v1/revoke` to disconnect.

## Flights

`POST /api/partner/v1/flights` with `Authorization: Bearer ACCESS_TOKEN`.

One flight, or `{ "flights": [ ... ] }` up to 50. Hours are decimal hours. `date` is `YYYY-MM-DD`.

```json
{
  "externalId": "nw-leg-1001",
  "date": "2026-03-15",
  "role": "Dual Received",
  "aircraftCategoryClass": "ASEL",
  "aircraftMakeModel": "Cessna 172S",
  "registration": "N123AB",
  "departure": "KORD",
  "destination": "KORD",
  "flightTime": { "total": 1.3, "dual": 1.3 },
  "oooi": { "out": "1445", "in": "1610", "isZulu": true },
  "trainingInstructor": "Jordan Hale",
  "remarks": "Dual pattern work for Alex Kim.",
  "instructorEmail": "jordan.hale@example.com"
}
```

`role` is one of `PIC`, `SIC`, `Dual Received`, `Solo`, `Safety Pilot`, `Examiner`, `Instructor`.

`aircraftCategoryClass` is one of `ASEL`, `AMEL`, `ASES`, `AMES`, `HELI`, `GYRO`, `GLID`, `BAL`, `AIRS`, `PL`, `WSC-L`, `WSC-S`.

Created is HTTP 201 `{ "status": "created", "entryId", "externalId" }`. An update of your own unsigned, unedited flight is HTTP 200 `updated`. The same payload is HTTP 200 `unchanged`. A pilot edit, a signature, or a possible same-leg match is HTTP 202 `needs_review`. Logifi does not change the existing row in that case.

`GET /api/partner/v1/flights/nw-leg-1001` returns status and ids only.

If dual received time is set and the instructor hint matches one instructor the pilot already linked, that instructor can sign in Logifi. Logifi does not email them just because you posted the flight.

## Endorsement drafts

`POST /api/partner/v1/endorsements`. One draft, or `{ "endorsements": [ ... ] }` up to 20. `templateCode` is an AC 61-65 code Logifi ships, such as `A.6`.

```json
{
  "externalId": "nw-endorsement-204",
  "templateCode": "A.6",
  "title": "A.6 Solo flight (first 90-calendar-day period)",
  "renderedBody": "I certify that Alex Kim has received the required training to solo in N123AB.",
  "regulationRefs": "61.87(n)",
  "instructorEmail": "jordan.hale@example.com"
}
```

This is an unsigned draft. The same `externalId` updates it until it is signed. After that, Logifi returns HTTP 409 and does not change it.

## Limits

50 flights or 20 endorsement drafts per request. 120 requests per minute and 1,000 items per UTC day for each connected pilot. Request body at most 256 KB.

To request credentials, send a display name, a lowercase slug, one or more exact redirect URLs, and the scopes you need. Logifi sends a `client_id` and a one-time `client_secret`. Keep the secret on your server.
