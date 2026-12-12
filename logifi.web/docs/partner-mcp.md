# Logifi MCP server

A pilot can connect ChatGPT or Claude to their own Logifi logbook. The connection is read-only. It uses the partner read API. Names and tails in examples are fictional.

Server URL, typed exactly:

`https://www.logifi.io/api/mcp`

## What the model can call

| Tool | Scope | Reads |
| --- | --- | --- |
| `get_entries` | `logbook:read` | Date, entry type (flight or simulator), sim device, aircraft, tail, route, times (including FFS/FTD/ATD), flight number, remarks, import source |
| `get_totals` | `totals:read` | The same totals report the logbook uses |
| `get_endorsements` | `endorsements:read` | Endorsements where this pilot is the student |
| `get_profile` | `profile:read` | Name, certificates, medical date |
| `get_currency` | `currency:read` | Night currency, flight review, and instrument currency for the whole logbook |

None of these tools can add, edit, or sign a flight. `get_currency` is the same calculation as `GET /api/partner/v1/currency`. It does not take a date range. The result is status, dates, and counts, not the flights.

`get_totals` can take `from`, `to`, `role`, `excludeFlightNumberPrefix`, and `window`. `grandTotal.airplane.pic` is the PIC hour sum on the flights that remain, using the OOOI block when a stored tenth matches that block. A request like PIC time excluding flight numbers that start with `9` is `role=PIC` and `excludeFlightNumberPrefix=9`.

Numeric hours are the values used for display and totals. On an OOOI row, when the stored tenth matches the block from out to in, `hours` is that block in minutes divided by 60. A stored 2.8 with out 1402 and in 1654 is `{ "hours": 2.8667, "display": "2:52", "mode": "clock" }`. A hand-edited tenth that does not match stays as stored. Each entry also has `timeDisplay`, and the totals report has `display`. Decimal rows and Auto totals round down to tenths, so 5.6167 shows as `5.6`. Always H:MM shows that same sum as `5:37`. The string follows the pilot's Time display setting. Use the string when you answer in hours. Use the number when you add.

## How the app signs in

The server is a remote MCP server over Streamable HTTP. OAuth discovery:

- `GET https://www.logifi.io/.well-known/oauth-protected-resource`
- `GET https://www.logifi.io/.well-known/oauth-protected-resource/api/mcp`
- `GET https://www.logifi.io/.well-known/oauth-authorization-server`

A call with no token returns `401` and `WWW-Authenticate` with `resource_metadata`. The resource is `https://www.logifi.io/api/mcp`. Send that same `resource` on the authorize and token requests.

PKCE S256 is required. The redirect URI must match the one registered for that client, character for character, including port. Dynamic registration (`POST /api/partner/v1/register`) accepts `none`, `client_secret_post`, and `client_secret_basic`. A secret method returns `client_secret` once, with `client_secret_expires_at` of 0. `none` stays a public client and sends `client_id` only. Either way the client can be granted read scopes only. A registration that asks for `flights:write` or `endorsements:write` is rejected. Unknown registration fields are ignored. A rejected field is named in `error_description`.

This server does not publish a client ID metadata document. Pick dynamic client registration when the app asks. `offline_access` is listed so the app can keep a refresh token. It does not grant data.

Revoking the connection in Settings, or `POST /api/partner/v1/revoke` with the refresh token, makes the next tool call fail.

## Connect in Claude

Claude documents custom remote connectors on Free, Pro, Max, Team, and Enterprise. A Free account can add one custom connector. On Team and Enterprise, an Owner (or a role that can manage connectors) adds the connector. Each person still connects their own Logifi account.

1. Open Customize, then Connectors. On Team or Enterprise, use Organization settings, then Connectors.
2. Add a custom connector. Paste `https://www.logifi.io/api/mcp`.
3. Sign-in method: OAuth. Registration: Automatic registration (dynamic client registration).
4. Approve the Logifi screen. It lists each read scope in plain words and the site the app returns to.

Claude's hosted redirect is `https://claude.ai/api/mcp/auth_callback`. Claude Code uses a new localhost port each time. This server does not accept a changing port, so use the Claude app or claude.ai, not Claude Code's loopback login.

## Connect in ChatGPT

OpenAI documents custom MCP connectors for ChatGPT Business, Enterprise, and Edu. An owner or admin adds the connector. Do not assume a Plus or Pro plan can add a remote MCP server. If the screen is not there, the plan does not include it.

1. Open Plugins, then Add custom MCP server.
2. Paste `https://www.logifi.io/api/mcp`.
3. Choose OAuth. Let ChatGPT register itself. Do not paste a client secret.
4. Approve the Logifi screen.

ChatGPT's redirect is `https://chatgpt.com/connector_platform_oauth_redirect`, or a callback URL under `https://chatgpt.com/connector/oauth/`. The registered URI has to match exactly.

## Example

A model call for Alex Kim's fictional book:

```json
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_entries","arguments":{"from":"2026-03-01","to":"2026-03-31","role":"PIC","excludeFlightNumberPrefix":"9","limit":50}}}
```

The text result is the same shape as `GET /entries`. It includes a stable entry id, date, `entryType` (`flight` or `simulator`), `simDevice` when applicable, aircraft, tail, route, times, flight number, remarks, and import source. It does not include an account id. Summing `times.total` across all entries double-counts simulator sessions; filter to `entryType` `flight` for ad-hoc flight-time sums, or call `get_totals`.
