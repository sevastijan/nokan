# Konektor aplikacji do Nokana (OAuth, scope `nokan:tickets`)

Aplikacje (pierwsza: FrostBase, zgłoszenia supportowe) łączą się z Nokanem jak "Zaloguj przez Google":
bez kopiowania tokenów. Użytkownik klika w aplikacji "Połącz z Nokanem", loguje się w Nokanie, wybiera
tablicę i klika "Zezwól". Aplikacja dostaje parę tokenów OAuth ograniczoną do tej jednej tablicy.

## Przepływ (OAuth 2.1, authorization code + PKCE S256, klient publiczny)

1. Rejestracja klienta (raz, RFC 7591): `POST /api/oauth/register`
   `{ "client_name": "FrostBase", "redirect_uris": ["https://<api aplikacji>/.../callback"] }`.
   Adres powrotu musi być na liście `OAUTH_APP_REDIRECT_URIS` (env Nokana, https, dokładne dopasowanie, po przecinku).
2. Przekierowanie użytkownika: `GET /oauth/authorize?response_type=code&client_id=...&redirect_uri=...&scope=nokan:tickets&code_challenge=...&code_challenge_method=S256&state=...`
3. Ekran zgody: logowanie, wybór tablicy (tylko tablice, do których użytkownik ma dostęp), "Zezwól"/"Odmów".
4. `POST /api/oauth/token` (`grant_type=authorization_code`) zwraca `access_token` (1 h), `refresh_token` (30 dni, rotowany),
   `scope: "nokan:tickets"`, `board_id`.
5. Odświeżanie: `grant_type=refresh_token`; stary refresh token przestaje działać (replay = odmowa).
6. Rozłączenie: `POST /api/oauth/revoke` (`token`, `client_id`, RFC 7009).

## Granice uprawnień

- Token `nokan:tickets` działa tylko w `/api/public/tickets*` i tylko na wybranej tablicy: odczyt i tworzenie, bez usuwania.
- Nie działa w serwerze MCP (`/api/mcp` przyjmuje wyłącznie `nokan:mcp`).
- Przestaje działać, gdy osoba, która go nadała, traci dostęp do tablicy.
- Brak parametru `scope` = `nokan:mcp`, więc istniejący klienci MCP działają bez zmian.

## Idempotentne tworzenie zgłoszeń

```
POST /api/public/tickets
Authorization: Bearer nmcp_at_...
{ "title": "...", "description": "markdown", "priority": "High",
  "external_source": "frostbase", "external_id": "<id w aplikacji>" }
```

- Para `external_source` + `external_id` jest unikalna per tablica: pierwsze wywołanie `201`, ponowienie `200`
  z tym samym zgłoszeniem i `meta.idempotent_replay = true` (także przy wyścigu).
- `GET /api/public/tickets?external_source=...&external_id=...` znajduje zgłoszenie po id aplikacji.
- `GET /api/public/tickets/:id` zwraca kolumnę, status, `completed` i komentarze z `source`: `team` (napisany w Nokanie) albo `api`.

Tokeny tablic (`nkn_live_...`) nadal działają dla dotychczasowych integracji.

## Wdrożenie

1. Supabase: `020_add_task_external_ref.sql`, `021_add_oauth_board_grants.sql`.
2. Env Nokana: `OAUTH_APP_REDIRECT_URIS=https://<api FrostBase>/api/integrations/nokan/callback`.
3. Deploy.
