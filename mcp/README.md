# yaseen-mcp

One MCP server for the owner's analytics and portfolio. Any AI app that speaks MCP can use it: Claude, ChatGPT, Gemini CLI,
Cursor, VS Code and others.

**Address:** `https://yaseen-mcp.yaseenyk.workers.dev/mcp` (Streamable HTTP, stateless, read-only)

## Tools

| Tool | What it answers | Key |
| --- | --- | --- |
| `list_sites` | The 13 sites and what each tool covers | no |
| `search_console` | Google clicks, impressions, click rate, position, top searches and pages; `contains` filter | no |
| `google_index` | Pages in Google per site, and every page that is not, with Google's reason | no |
| `bing` | Bing clicks, impressions, top searches | no |
| `google_analytics` | GA4 totals per site plus one report (pages, channels, sources, countries, devices, landing, events) | no |
| `visitors` | Our tracker: real people, visits, bots, sources incl. ChatGPT, top pages, countries, devices, per day | no |
| `live_now` | Real people on the sites right now | no |
| `goals` | Downloads, forms, WhatsApp/email/phone taps, product clicks | no |
| `site_problems` | Script errors, broken pages, dead and slow taps, layout jumps, abandoned forms, speed | no |
| `changes_log` | Every deliberate change and what it was expected to do | no |
| `form_submissions` | Forms people sent, with contact details | **yes** |
| `recent_visits` | Single visits, newest first | **yes** |
| `portfolio_search`, `portfolio_products`, `portfolio_availability` | The portfolio, via the concierge's own MCP server | no |

The public tools only read data the public dashboard already shows. The two private tools need the dashboard key (the same
key you type on analytics.streamerosai.com). Send it as a header, `Authorization: Bearer <key>`, or on the URL as `?key=<key>`
for apps that cannot set headers. The server passes it to the tracker and never stores it.

Putting the key in a web app's connector (claude.ai, ChatGPT) stores it with that company. Prefer a header in a local app
(Claude Code, Gemini CLI, Cursor), or leave the key out on web apps.

## Install

- **Claude (claude.ai, Desktop, mobile):** Settings → Connectors → Add custom connector → paste the address.
- **Claude Code:** `claude mcp add --transport http yaseen https://yaseen-mcp.yaseenyk.workers.dev/mcp`
  (with the key: add `--header "Authorization: Bearer YOUR_KEY"`).
- **Gemini CLI:** in `~/.gemini/settings.json`:
  `{ "mcpServers": { "yaseen": { "httpUrl": "https://yaseen-mcp.yaseenyk.workers.dev/mcp", "headers": { "Authorization": "Bearer YOUR_KEY" } } } }`
- **ChatGPT:** Settings → Apps & Connectors → Advanced → Developer mode on → Create → paste the address, authentication: none.
- **Cursor:** `~/.cursor/mcp.json`: `{ "mcpServers": { "yaseen": { "url": "https://yaseen-mcp.yaseenyk.workers.dev/mcp" } } }`
- **VS Code (Copilot):** `.vscode/mcp.json`: `{ "servers": { "yaseen": { "type": "http", "url": "https://yaseen-mcp.yaseenyk.workers.dev/mcp" } } }`
- **Apps that only run local servers:** `npx -y mcp-remote https://yaseen-mcp.yaseenyk.workers.dev/mcp`

## Deploy

`npx wrangler deploy` from this folder. Free plan; no storage and no secrets. It reaches `analytics-api`, `pulse` and
`yaseen-concierge` through service bindings, because Cloudflare refuses a Worker fetching another Worker of the same account
by its workers.dev address (it answers 404).
