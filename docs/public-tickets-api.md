# Public Tickets API: idempotent intake from other systems

Board-scoped API (`/api/public/tickets`, token `Authorization: Bearer <board token>`) used by
other systems to file tickets on a Nokan board. First consumer: FrostBase support tickets
("Zgłoś problem" in the CRM) land on the support board.

## Create a ticket

```
POST /api/public/tickets
{
  "title": "[FrostBase] Nie mogę wystawić faktury",
  "description": "markdown",
  "priority": "High",
  "external_source": "frostbase",
  "external_id": "<support ticket uuid in FrostBase>"
}
```

- `external_source` + `external_id` are optional and must come together.
- The pair is unique per board (`idx_tasks_external_ref`, migration `020_add_task_external_ref.sql`).
- First call: `201` with the new ticket.
- Retry with the same pair: `200`, the same ticket, `meta.idempotent_replay = true`. No duplicate,
  even under concurrent retries (unique index + re-read on `23505`).

## Read status back

- `GET /api/public/tickets?external_source=frostbase&external_id=<id>` finds the ticket by the sender's id.
- `GET /api/public/tickets/:id` returns column, status, `completed` and comments. Each comment has
  `source`: `team` (written in Nokan, i.e. a reply for the customer) or `api` (posted by the sender).

## Deploy

Run `supabase/migrations/020_add_task_external_ref.sql` in the Supabase SQL editor before deploying
the code (the route selects the new columns).
