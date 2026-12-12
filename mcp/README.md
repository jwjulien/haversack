# Haversack MCP Server

Local stdio [Model Context Protocol](https://modelcontextprotocol.io/) server for **Haversack**, backed by a transport-agnostic tool core (`src/mcp/`).

All read tools query PocketBase as your signed-in user. The single write tool (`propose_change_set`) **only creates `proposed` Change Sets** (`source = "mcp"`), which appear badged under **Changes** (`/changes`) in the Haversack web UI for your explicit approval.

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `HAVERSACK_PB_URL` | No | PocketBase base URL (default: `http://127.0.0.1:8090`) |
| `HAVERSACK_PB_TOKEN` | One of Token or Email/Password | Scoped PocketBase user auth token |
| `HAVERSACK_PB_EMAIL` | One of Token or Email/Password | Haversack user account email |
| `HAVERSACK_PB_PASSWORD` | With Email | Haversack user account password |

## Quick Test

```bash
HAVERSACK_PB_URL="http://127.0.0.1:8090" \
HAVERSACK_PB_EMAIL="you@example.com" \
HAVERSACK_PB_PASSWORD="your-password" \
npm run mcp
```

## Client Configuration Example (Antigravity / Claude Desktop / Gemini CLI)

```json
{
  "mcpServers": {
    "haversack": {
      "command": "npx",
      "args": ["tsx", "C:/Hobbies/Vacations/Haversack/mcp/stdio.ts"],
      "env": {
        "HAVERSACK_PB_URL": "http://127.0.0.1:8090",
        "HAVERSACK_PB_EMAIL": "you@example.com",
        "HAVERSACK_PB_PASSWORD": "your-password"
      }
    }
  }
}
```

## Available Tools

### Read-Only Inspection
- `search_catalog` — Search items, tasks, storage locations, and setups
- `list_modules` — List modules and their resolved items
- `list_rules_and_questions` — List order-form questions (including attribute suggestion rules) and conditional rules
- `list_destinations_and_spots` — Search saved destinations, spots, attributes, notes, and visit counts
- `list_trips` — List trips with dates, status, destinations, and order-form answers
- `get_trip_detail` — Full trip snapshot (itinerary, lodgings, transits, visits, packing/punch list, budget, journal, documents)
- `explain_trip_entry` — Explain why an item or task appeared on a trip
- `list_past_review_findings` — Aggregate `added_late` and `skipped` history across trips
- `preview_trip_generation` — Dry-run packing & punch-list generation for a hypothetical trip
- `list_change_sets` — Inspect pending, applied, or discarded Change Sets

### Proposal-Only Write
- `propose_change_set` — Dry-run validates and creates a `proposed` Change Set (supports catalog/module/rule/question commands plus `destination.create`, `spot.create`, and `trip.create` with `$tempId` chaining)
