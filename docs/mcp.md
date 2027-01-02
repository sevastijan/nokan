# Nokan MCP

Serwer MCP pozwala agentom (Claude, Claude Code, inne klienty MCP) pracować na tablicach Nokana w imieniu zalogowanego użytkownika.

- Endpoint: `POST https://nokan.nkdlab.space/api/mcp` (Streamable HTTP, bezstanowy, odpowiedzi JSON).
- Logowanie: OAuth 2.1 z PKCE i dynamiczną rejestracją klienta. Klient sam odkrywa serwer autoryzacji przez `/.well-known/oauth-protected-resource`.
- Zakres: agent widzi tylko tablice, do których użytkownik ma dostęp (własne i zespołowe). Nie może usuwać zadań ani tablic.
- Audyt: każde wywołanie zmieniające dane i każdy błąd trafia do tabeli `mcp_audit_log`.

## Wdrożenie

1. Uruchom migrację `supabase/migrations/019_add_mcp_and_agent_tasks.sql` w Supabase SQL Editor.
2. Ustaw `NEXT_PUBLIC_APP_URL` na publiczny adres aplikacji (np. `https://nokan.nkdlab.space`). To issuer OAuth i baza adresów w metadanych.
3. Wdróż aplikację. Nie ma nowych zależności npm.

## Podłączenie

**claude.ai:** Ustawienia → Konektory → Dodaj własny konektor → URL `https://nokan.nkdlab.space/api/mcp`. Po kliknięciu „Połącz” zaloguj się do Nokana i kliknij „Zezwól”.

**Claude Code:**

```bash
claude mcp add --transport http nokan https://nokan.nkdlab.space/api/mcp
```

Potem w Claude Code `/mcp` → nokan → Authenticate.

## Narzędzia

| Narzędzie | Rodzaj | Co robi |
|---|---|---|
| `whoami` | odczyt | Konto, w imieniu którego działa połączenie |
| `list_boards` | odczyt | Dostępne tablice |
| `get_board` | odczyt | Kolumny, statusy, priorytety tablicy |
| `create_board` | zapis | Nowa tablica z kolumnami Kolejka / Dziś / W toku / Do akceptacji / Gotowe |
| `list_tasks` | odczyt | Zadania z filtrami (tablica, kolumna, ścieżka, autonomia, tekst); bez `board_id` cały portfel; `fields: "summary"` zwraca krótkie karty |
| `get_task` | odczyt | Pełna karta zadania i ostatnie komentarze |
| `create_task` | zapis | Nowe zadanie lub podzadanie z polami agentowymi |
| `update_task` | zapis | Zmiana pól (null czyści pole) |
| `move_task` | zapis | Przeniesienie do innej kolumny |
| `add_comment` | zapis | Komentarz jako użytkownik (źródło `mcp`); z `task_id` = `doc-comment:<id>` odpowiedź w wątku komentarza dokumentacji |
| `list_docs` | odczyt | Strony dokumentacji tablicy |
| `import_test_scenarios` | zapis | Wczytuje scenariusze testów ze strony dokumentacji i podstron |
| `get_test_results` | odczyt | Zlecone testy z postępem; dla jednego testu także błędy |
| `create_doc` | zapis | Nowa strona dokumentacji z markdownu |
| `update_doc` | zapis | Zmiana tytułu / pełnej treści strony |
| `list_doc_comments` | odczyt | Wątki komentarzy strony (z cytatami) |
| `list_doc_mentions` | odczyt | Nieobsłużone wzmianki `@Midas` w komentarzach dokumentacji (to samo: `list_tasks` z `query` = `doc-mentions`) |
| `reply_doc_comment` | zapis | Odpowiedź agenta w wątku komentarza; zamyka wzmianki w wątku |

### Tryb skrócony `list_tasks`

`list_tasks` z `fields: "summary"` służy do przeglądania tablic (plan dnia, kolejka). Każde zadanie ma wtedy tylko: `key` (albo `id`, gdy zadanie nie ma klucza), `title`, `column`, `status`, `assignee` (nazwa albo e-mail), `due_date`, `agent_track`, `agent_autonomy`, `estimate_hours` i `completed` (tylko gdy `true`). Kolumna i status to same nazwy, tablicę wskazuje prefiks klucza, a puste pola są pominięte. Opis, `priority`, `agent_goal`, `agent_context`, `definition_of_done` i `agent_output_url` zwraca `get_task`. Przy `rejected_since` zadanie zachowuje pole `rejection` z pełnym komentarzem odrzucenia, więc taka odpowiedź może przekroczyć 15 KB. Karty są tylko w `structuredContent.items`; tekst odpowiedzi wymienia same klucze zadań, żeby nie podwajać rozmiaru. Pełna strona 50 kart mieści się w 15 KB (wcześniej 60-76 KB). Bez `fields` (albo z `fields: "full"`) odpowiedź się nie zmienia.

### Komentarze w dokumentacji i wzmianki agenta

- Komentarz zawierający `@Midas` (osobne słowo, dowolna wielkość liter) napisany w Nokanie dostaje `mentions_agent = true` (tabela `wiki_comments`).
- Wzmianka czeka, dopóki agent nie napisze w tym wątku przez MCP (`reply_doc_comment` albo `add_comment` z `doc-comment:<id>`): wtedy wszystkie czekające wzmianki wątku dostają `agent_handled_at`.
- Sesje agentów pobierają listę narzędzi przy starcie. Dlatego to samo działa przez narzędzia sprzed tej zmiany: `list_tasks` z `query: "doc-mentions"` i `add_comment` z `task_id: "doc-comment:<id>"`.
- Wątek może być przypięty do miejsca na stronie (`wiki_comments.block_id`, blok BlockNote: akapit, nagłówek, punkt listy, obraz, tabela). Zaznaczenie tekstu → „Komentuj” w pasku formatowania albo „Komentuj” w menu bloku (uchwyt ⋮⋮). Przy bloku widać znacznik na marginesie, a w wątku „Pokaż w tekście”. Wzmianki z `doc-mentions` mają pole `anchor`: `{ id, type, text, exists: true }`, `{ id, exists: false }` (blok usunięty) albo `null` (cała strona).
- Link do wątku: `/board/<tablica>/docs/<strona>?comment=<id>` (panel komentarzy przewija do komentarza).

### Udostępnianie strony linkiem

Przycisk „Udostępnij” na stronie dokumentacji włącza link publiczny `/share/docs/<token>` (token: 32 losowe bajty, base64url). Strona otwiera się bez logowania, tylko do odczytu, bez komentarzy, z `noindex`. Wyłączenie lub „Nowy link” unieważnia poprzedni link. Domyślnie żadna strona nie jest publiczna (`wiki_pages.share_token` = NULL, migracja `0009_wiki_share`).

Opcje linku (migracja `0011_wiki_share_options`, RPC `getWikiShareSettings`, `setWikiPageSharing`, `sendWikiShareLink`):

- ważność: bez terminu, 1/7/30 dni albo wybrana data; po terminie strona mówi, że link wygasł;
- hasło (bcrypt, min. 4 znaki): po wpisaniu ciasteczko HMAC na 30 dni, zmiana hasła lub linku je unieważnia; max 10 prób na minutę na link;
- razem z podstronami: `/share/docs/<token>/<pageId>` tylko dla potomków strony, z listą stron z boku; linki między nimi zostają w widoku publicznym;
- widoczne w wyszukiwarkach (domyślnie `noindex`);
- osadzanie: kod `<iframe src=".../share/docs/<token>?embed=1">`; ścieżki `/share/docs/*` mają `frame-ancestors *`, a przy wyłączonej opcji strona w ramce pokazuje „Osadzanie wyłączone”;
- wysyłka linku e-mailem (Resend, max 10 adresów, opcjonalna wiadomość, odpowiedź trafia do nadawcy) i lista, do kogo wysłano;
- licznik wyświetleń i data ostatniego; „Nowy link” zeruje licznik.

## Testy ręczne (moduł „Testy”)

Scenariusze powstają w dokumentacji tablicy, a ekran `/board/<id>/testy` zleca je zaproszonej osobie. Tester ma konto z rolą `TESTER`: widzi tylko `/testy` i swoje testy, każde inne wywołanie dostaje 403. Nie ma linku publicznego; zaproszenie działa 14 dni, raz i tylko dla jednego adresu e-mail.

Format dokumentu (strona główna i jej podstrony):

```markdown
## Klienci

- [ ] **KL-01 · P1 · Dodaj klienta** (Biuro)
  - **Zanim zaczniesz:** co ma być gotowe (opcjonalnie)
  1. Kliknij **Dodaj klienta**.
  2. W pole **Imię** wpisz `Jan`.
  - **Zrzut ekranu:** co ma być widać (miejsce na zrzut, dowolnie wiele)
  - **Ma być:** wynik
```

`**pogrubienie**` to nazwa z ekranu, `` `kod` `` to tekst do wpisania (tester kopiuje go kliknięciem). Sekcje „Moduł prywatny ...” nie są domyślnie zaznaczone w nowym teście. `import_test_scenarios` wczytuje dokument ponownie po zmianie (łączy po kodzie), `get_test_results` zwraca postęp i błędy.

## Karta zadania dla agenta

Nowe kolumny w `tasks`:

| Pole | Wartości | Znaczenie |
|---|---|---|
| `agent_track` | `sales`, `marketing`, `tech` | Ścieżka i agent wykonawczy |
| `agent_autonomy` | `auto`, `approval`, `human` | Agent robi sam / przygotowuje do akceptacji / tylko człowiek |
| `agent_goal` | tekst | Cel z mierzalną metryką |
| `agent_context` | tekst | Repozytoria, pliki, URL, dane |
| `definition_of_done` | tekst | Kiedy zadanie jest skończone |
| `estimate_hours` | liczba | Szacunek w godzinach |
| `agent_output_url` | URL | Wynik: PR, szkic, dokument |

Przepływ: agent bierze zadanie z „Dziś”, przenosi do „W toku”, a po skończeniu ustawia `agent_output_url`, komentuje i przenosi do „Do akceptacji”. Do „Gotowe” trafiają same tylko zadania z `agent_autonomy=auto`.

### Mapowanie kolumn

Kolumny Kolejka / Dziś / W toku / Do akceptacji / Gotowe to role. `create_board` tworzy je pod tymi nazwami, ale starsze tablice mają własne kolumny i ich nie zmieniamy. Instrukcje serwera (`SERVER_INSTRUCTIONS` w `src/app/lib/mcp/server.ts`) każą agentowi sprawdzić kolumny przez `get_board` i użyć odpowiednika roli:

| Rola | Typowe odpowiedniki |
|---|---|
| Kolejka | To Do, Backlog, Do zrobienia |
| Dziś | kolumna sprintu (np. Obecny sprint); bez niej: zadanie w kolejce z `due_date` na dziś |
| W toku | In Progress, W trakcie; bez kolumny: zadanie w kolejce ze statusem „W trakcie” |
| Do akceptacji | QA, Ready for testing, Review, Awaiting Human Validation |
| Gotowe | Done, Gotowe |

Gdy tablica nie ma kolumny akceptacji, zadanie zostaje w kolumnie „w toku” z ustawionym `agent_output_url` i komentarzem zaczynającym się od „Do akceptacji:”. Błąd `move_task` dla nieistniejącej kolumny zwraca listę dostępnych kolumn, więc agent może od razu wybrać odpowiednik.

## Bezpieczeństwo

- Dostęp do tablicy przez MCP ma tylko jej właściciel i osoby dopisane do tablicy (członkowie zespołu tablicy, `teams.board_id`). Klienci (`board_clients`) nie mają dostępu. Granicę sprawdza `NokanRepository`, testy w `tests/mcp/repository.test.ts`.
- Sekrety (kody, tokeny) są przechowywane wyłącznie jako SHA-256. Access token żyje 1 h, refresh token 30 dni i jest rotowany przy każdym użyciu (ponowne użycie starego nie działa).
- Rejestrować można tylko adresy powrotu Claude, ChatGPT i loopback (`http://localhost`, `http://127.0.0.1`).
- Tabele `oauth_*` i `mcp_audit_log` mają włączone RLS bez polityk: dostęp tylko przez service role.
- Limity: 120 wywołań MCP na minutę na użytkownika, 10 rejestracji i 30 żądań tokenu na minutę na IP.

## Testy

```bash
npm run test:mcp
```

Testy obejmują przepływ OAuth (PKCE, jednorazowe kody, rotacja refresh), protokół JSON-RPC, walidację argumentów i granicę dostępu do tablic.
