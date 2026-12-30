# Agentholm

[English version](README.md)

> [!WARNING]
> **Projekt eksperymentalny, w trakcie prac.** Agentholm wciąż powstaje i nie jest jeszcze dokładnie sprawdzony. Licz się z błędami i zmianami, które mogą coś zepsuć, i nie traktuj go na razie jako gotowego narzędzia.

**Mroczne RPG, w którym pracujesz z Claude Code.** Chodzisz jako rycerz po obozie 3D i wysyłasz agentów na wyprawy, czyli do prawdziwych zadań w Twoich repozytoriach, po kilka naraz. Wracają z raportami i diffami, w razie potrzeby proszą o zgodę, a skończona praca daje Ci poziomy, talenty i relikty.

Wolisz zostać w terminalu? [Tryb oglądania](#tryb-oglądania) pokazuje uruchomione tam sesje jako stwory w tym samym obozie.

[![Siedmiu bohaterów przy ognisku, w środku demon i archanioł](docs/media/hero.jpg)](https://lukaslewandowski.github.io/agentholm/pl.html)

**[Pełna prezentacja z filmem](https://lukaslewandowski.github.io/agentholm/pl.html)** · [Uruchomienie](#uruchomienie) · [Jak grać](game/README.md) (po angielsku) · [Tryb oglądania](#tryb-oglądania) · [Postaw mi kawę](https://buymeacoffee.com/lukaszl)

Klimat to ukłon w stronę Heroes of Might and Magic III i Disciples II. Wszystkie modele są rysowane proceduralnie w Three.js, więc nie trzeba niczego pobierać. Całość działa lokalnie.

## Gra

![Spacer po obozie, zlecenie zadania, zgoda na edycję, awans i walka na arenie](docs/media/demo.webp)

Fragmenty wbudowanego demo. [Cały film](https://lukaslewandowski.github.io/agentholm/pl.html#film).

- **Kilka zadań naraz.** Każda wyprawa to osobna sesja Claude Code we własnym repozytorium albo git worktree. Gra może sama założyć worktree z wybranej gałęzi i usunąć go na koniec. Klawisze `1`-`9` przełączają wyprawy, a `Q` prowadzi do następnej, która na Ciebie czeka.
- **Czytanie i decyzje w jednym miejscu.** Raporty otwierają się jako zwoje, zmiany jako kolorowe diffy, a prośby o zgodę pokazują dokładnie, co się stanie. Prompt przyjmuje `@pliki`, `/komendy` i wklejone obrazy.
- **RPG, które nagradza skończoną pracę.** Przechodzące testy, commity, pull requesty i ukończone wyprawy dają doświadczenie, poziomy, talenty i relikty, a obóz rośnie razem z nimi. Prompty i tokeny nie dają nic. Gdy testy nie przechodzą, nad obozem zbiera się burza, dopóki ich nie naprawisz.
- **Arena na czas czekania.** Walcz z falami stworów, gdy agenci pracują. Walka sama staje, gdy któryś potrzebuje odpowiedzi.
- **Trzy widoki.** Z góry, zza pleców rycerza jak w grach z serii Gothic albo jego oczami. Przełącza je klawisz `V`, a do gry wystarczy sama klawiatura.
- **Twoje Claude Code albo wbudowane.** Domyślnie gra używa Claude Code zainstalowanego na komputerze, więc aktualizacje przychodzą same. Zmienisz to w ustawieniach.
- **Postój, zanim skończy się plan.** Wybierz próg zużycia planu Claude, na przykład 80%, a wszystkie wyprawy staną na nim, dopóki limit się nie odnowi albo nie każesz im pracować dalej.
- **Grafika na miarę komputera.** Jakość dopasowuje się sama albo wybierasz jeden z czterech poziomów i osobno ustawiasz rozdzielczość, cienie, mgłę, trawę i limit klatek.

![Raport subagenta otwarty jako zwój, a obok prośba Claude'a o edycję pliku](docs/media/game.jpg)

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/media/fight.jpg" alt="Rycerz razi szkielet piorunem, a obok atakują gargulec i cerber"><br><b>Arena</b></td>
    <td width="50%" align="center"><img src="docs/media/board.jpg" alt="Tablica wypraw: projekt, zadanie i nowy worktree"><br><b>Nowa wyprawa we własnym worktree</b></td>
  </tr>
  <tr>
    <td width="50%" align="center"><img src="docs/media/sheet.jpg" alt="Karta postaci z talentami i reliktami"><br><b>Talenty i relikty</b></td>
    <td width="50%" align="center"><img src="docs/media/settings.jpg" alt="Menu ustawień z poziomami jakości i osobnymi opcjami"><br><b>Ustawienia grafiki</b></td>
  </tr>
</table>

Przeczytaj, [jak grać](game/README.md) (po angielsku) i [dokąd zmierza projekt](docs/direction.pl.md), także dlaczego na razie zostaje w przeglądarce, a nie w Tauri czy Bevy.

## Uruchomienie

### Niech Claude Code przygotuje wszystko za Ciebie

Otwórz Claude Code w dowolnym folderze i wklej ten prompt (przycisk kopiowania jest w rogu ramki). Claude wszystko zainstaluje i sprawdzi, doda polecenie `agentholm` i da znać, kiedy można grać.

```text
Przygotuj mi na tym komputerze Agentholm i daj znać, kiedy będzie gotowy do użycia.
Repozytorium: https://github.com/LukasLewandowski/agentholm

1. Sprawdź, czy są git i Node.js 22.18 lub nowszy. Jeśli czegoś brakuje albo wersja jest za stara, napisz, jak chcesz to zainstalować, i poczekaj na moją zgodę.
2. Sklonuj repozytorium do ~/agentholm. Jeśli w tym folderze jest już Agentholm, zaktualizuj go przez "git pull --ff-only". Jeśli jest tam coś innego, zapytaj mnie o inne miejsce.
3. W tym folderze uruchom:
   npm ci && npm run build
   npm ci --prefix game --omit=optional && npm run build --prefix game
   Opcja --omit=optional pomija wbudowane Claude Code, bo gra użyje tego, które już mam. Jeśli "claude --version" nie działa w moim terminalu, pomiń tę opcję.
4. Dodaj polecenie "agentholm" do pliku startowego mojej powłoki (na przykład ~/.zshrc albo ~/.bashrc), z prawdziwą ścieżką:
   alias agentholm='npm start --prefix "/pelna/sciezka/do/agentholm" --'
   W innej powłoce, na przykład PowerShell albo fish, dodaj funkcję, która robi to samo i przekazuje argumenty dalej. Jeśli "agentholm" jest już zdefiniowane, popraw je zamiast dodawać drugie.
5. Sprawdź to: wczytaj plik startowy w nowej powłoce, uruchom w tle "agentholm --no-open" i upewnij się, że wypisany adres http://localhost odpowiada. Potem zatrzymaj tylko to, co sam uruchomiłeś. Jeśli Agentholm już wcześniej działał, zostaw go w spokoju.
6. Daj mi znać, że wszystko jest gotowe. Napisz, gdzie jest zainstalowany, że mam otworzyć nowy terminal i wpisać "agentholm", a "agentholm play <folder>" otwiera od razu wybrany projekt. Zaproponuj najpierw demo, bo nie zużywa tokenów.

Bez pytania nie używaj sudo, nie zmieniaj moich ustawień Claude Code i nie dodawaj hooków. Jeśli któryś krok się nie uda, pokaż mi błąd i swoją propozycję.
```

### Samodzielna instalacja

Wymagany Node.js 22.18 lub nowszy.

```bash
git clone https://github.com/LukasLewandowski/agentholm.git
cd agentholm
npm install && npm run build
npm install --prefix game && npm run build --prefix game
npm start
```

Na macOS ekran startowy otworzy się sam. Na innych systemach otwórz link z terminala. Wybierz **Graj**, a potem **Najpierw demo** albo swój projekt. W demo grają udawani agenci: niczego nie uruchamiają i nie zużywają tokenów. Prawdziwe wyprawy korzystają z Twojego logowania do Claude Code albo z `ANTHROPIC_API_KEY`.

Interfejs jest po polsku i po angielsku. Domyślnie wybiera go język przeglądarki, a zmienisz go na ekranie startowym, w menu gry w zakładce „Dźwięk i tekst” albo w panelu podglądu.

![Ekran startowy: nocny obóz i dwie bramy, Oglądaj i Graj](docs/media/start.jpg)

- **Pakiety gry zajmują ok. 400 MB**, w większości to wbudowane Claude Code. Jeśli masz już zainstalowane Claude Code, `npm install --prefix game --omit=optional` je pomija i zajmuje ok. 80 MB.
- **Chcesz tylko oglądać?** Pomiń linię z `--prefix game` i wybierz na ekranie startowym **Oglądaj**.

| Polecenie | Co robi |
|---|---|
| `npm start` | ekran startowy (4042) i podgląd (4040), który od razu słucha hooków; gra, którą tam wybierzesz, działa na 4060, a demo na 4061 |
| `npm start -- play <folder>` | sama gra, w podanym projekcie |
| `npm run demo --prefix game` | demo gry, bez ekranu startowego |
| `npm start -- watch` | sam podgląd |
| `npm run dev` | do pracy nad podglądem: serwer zdarzeń (4040) i frontend Vite (4041) |
| `npm run build` | sprawdza typy i buduje frontend do `dist/` |
| `npm run hooks` | zapisuje `claude-settings.local.json` z hookami dla Twojego komputera |
| `npm run lint` | oxlint dla podglądu i gry |
| `npm test` | testy logiki, serwera, hooków, stworów i ruchu |
| `npm run test:e2e` | zbudowana aplikacja w prawdziwej przeglądarce (wymaga Google Chrome) |

`build`, `test` i `test:e2e` dotyczą ekranu startowego i podglądu. Z `--prefix game` robią to samo dla gry. Z `--no-open` żadne z poleceń `npm start` nie otworzy przeglądarki.

<details>
<summary><b>Opcjonalnie: firmowe i prywatne Claude Code na jednym komputerze</b></summary>

Claude Code trzyma logowanie, ustawienia i rozmowy w `~/.claude` albo w folderze podanym w `CLAUDE_CONFIG_DIR`. Drugi folder to drugie, osobne konto, a gra korzysta z tego, z którym ją uruchomisz. W tym przykładzie konto firmowe zostaje w `~/.claude`, a prywatne ma `~/.claude-private`.

1. Dodaj dwa aliasy do `~/.zshrc` albo `~/.bashrc`, z własną ścieżką do Agentholm, i otwórz nowy terminal:

   ```bash
   alias claude-private='CLAUDE_CONFIG_DIR="$HOME/.claude-private" claude'
   alias agentholm='CLAUDE_CONFIG_DIR="$HOME/.claude-private" npm start --prefix "/path/to/agentholm" --'
   ```

2. Uruchom raz `claude-private` i zaloguj się na konto prywatne.
3. Włączaj grę poleceniem `agentholm` albo od razu w projekcie: `agentholm play ~/moj-projekt`. Działa z każdego folderu.

Warto wiedzieć:

- **Samo `npm start` używa konta domyślnego.** Skrypty nie widzą aliasu `claude-private`, więc zmienna musi być ustawiona dla samej gry.
- **Przed zmianą konta zamknij działającą grę.** Druga tylko dołącza do pierwszej, razem z jej kontem.
- **Sprawdź `ANTHROPIC_API_KEY`.** Jeśli jest ustawiony w terminalu, Claude Code może użyć go zamiast Twojego logowania.
- **Zapis gry jest wspólny.** Wyprawy i bohater leżą w `~/.agentholm` niezależnie od konta. Jeśli grasz na obu, daj jednemu z nich osobny folder przez `AGENTHOLM_HOME`.
- **Tryb Oglądaj wymaga hooków we właściwym folderze.** Wklej je do `~/.claude-private/settings.json` albo wypróbuj na jednej sesji: `claude-private --settings ./claude-settings.local.json`. Zobacz [Podłączenie Claude Code](#podłączenie-claude-code).

</details>

## Narzędzie wybiera miejsce

W obu trybach postać idzie tam, gdzie wykonuje się jej pracę. Decyduje narzędzie, którego używa.

<table>
  <tr>
    <td width="33%" valign="top"><img src="docs/media/wieza.webp" alt="Wieża Maga"><br><b>Wieża Maga</b><br>Czytanie i szukanie: <code>Read</code>, <code>Grep</code>, <code>Glob</code>, <code>WebSearch</code>, <code>WebFetch</code> oraz narzędzia nieznane, np. MCP</td>
    <td width="33%" valign="top"><img src="docs/media/kuznia.webp" alt="Kuźnia"><br><b>Kuźnia</b><br>Zmiany w plikach: <code>Edit</code>, <code>Write</code>, <code>MultiEdit</code>, <code>NotebookEdit</code></td>
    <td width="33%" valign="top"><img src="docs/media/arena.webp" alt="Arena"><br><b>Arena</b><br>Polecenia: <code>Bash</code></td>
  </tr>
  <tr>
    <td width="33%" valign="top"><img src="docs/media/portal.webp" alt="Portal przywołań"><br><b>Portal przywołań</b><br><code>Agent</code>: bohater wzywa subagenta, który tędy też odchodzi</td>
    <td width="33%" valign="top"><img src="docs/media/wiwerna.webp" alt="Subagent przy pracy"><br><b>Subagent przy pracy</b><br>Przywołany stwór sam chodzi po budynkach, w barwie swojej sesji</td>
    <td width="33%" valign="top"><img src="docs/media/ognisko.webp" alt="Ognisko przed tawerną"><br><b>Ognisko przed tawerną</b><br>Praca skończona. W trybie oglądania także <code>Notification</code> albo 30 sekund bez zdarzeń, chyba że działa narzędzie</td>
  </tr>
</table>

## Bestiariusz

**Kolor to sesja.** Peleryna, krąg na ziemi i ramka portretu mają tę samą barwę u bohatera i wszystkich jego subagentów. **Gatunek to rola.** Główne sesje są bohaterami losowanymi dla każdej nowej sesji, a subagenci przywołanymi stworami. W grze rycerzem jesteś Ty, a wyprawy prowadzą pozostali bohaterowie.

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/media/archaniol.webp" alt="Archanioł na arenie"><br><b>Archanioł na arenie</b></td>
    <td width="50%" align="center"><img src="docs/media/demon.webp" alt="Demon w kuźni"><br><b>Demon w kuźni</b></td>
  </tr>
</table>

### Bohaterowie: główne sesje

<table>
  <tr>
    <td align="center"><img src="docs/media/demon.jpg" width="190" alt="Demon"><br><b>Demon</b></td>
    <td align="center"><img src="docs/media/archangel.jpg" width="190" alt="Archanioł"><br><b>Archanioł</b></td>
    <td align="center"><img src="docs/media/mage.jpg" width="190" alt="Mag"><br><b>Mag</b></td>
    <td align="center"><img src="docs/media/smith.jpg" width="190" alt="Kowal"><br><b>Kowal</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/knight.jpg" width="190" alt="Rycerz"><br><b>Rycerz</b></td>
    <td align="center"><img src="docs/media/minotaur.jpg" width="190" alt="Minotaur"><br><b>Minotaur</b></td>
    <td align="center"><img src="docs/media/lich.jpg" width="190" alt="Licz"><br><b>Licz</b></td>
  </tr>
</table>

### Przywołane stwory: subagenci

<table>
  <tr>
    <td align="center"><img src="docs/media/eye.jpg" width="190" alt="Oko Otchłani"><br><b>Oko Otchłani</b><br><sub>Explore</sub></td>
    <td align="center"><img src="docs/media/treant.jpg" width="190" alt="Ent"><br><b>Ent</b><br><sub>Plan</sub></td>
    <td align="center"><img src="docs/media/golem.jpg" width="190" alt="Golem"><br><b>Golem</b><br><sub>general-purpose</sub></td>
    <td align="center"><img src="docs/media/dragon.jpg" width="190" alt="Wiwerna"><br><b>Wiwerna</b><br><sub>pozostałe typy</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/media/skeleton.jpg" width="190" alt="Kościej"><br><b>Kościej</b><br><sub>pozostałe typy</sub></td>
    <td align="center"><img src="docs/media/imp.jpg" width="190" alt="Gargulec"><br><b>Gargulec</b><br><sub>pozostałe typy</sub></td>
    <td align="center"><img src="docs/media/hound.jpg" width="190" alt="Cerber"><br><b>Cerber</b><br><sub>pozostałe typy</sub></td>
    <td align="center"><img src="docs/media/wraith.jpg" width="190" alt="Upiór"><br><b>Upiór</b><br><sub>pozostałe typy</sub></td>
  </tr>
</table>

## Tryb oglądania

**Oglądaj** pokazuje na żywo sesje Claude Code uruchomione w Twoich terminalach. Od razu widać, kto czyta, kto pisze kod, kto odpala polecenia, a kto czeka na Twoją zgodę. Ten tryb nigdy nie uruchamia agentów i nimi nie steruje.

Żeby od razu zobaczyć ruch, wybierz na ekranie startowym **Oglądaj** i kliknij **Symuluj ruch**.

### Wykrzyknik znaczy: agent czeka na Ciebie

Pojawia się przy prośbie o zgodę, przy pytaniu i przy powiadomieniu, które czeka na Twoją odpowiedź. Przypomnienie, które Claude Code wysyła minutę po każdej skończonej turze, się nie liczy. Ten sam agent podświetla się w panelu razem z treścią prośby, tutaj `git push --force`. Panel pokazuje też stan każdego agenta, jego ostatnie narzędzie i krótką kronikę.

![Cały obóz z panelem: Rycerz czeka na zgodę](docs/media/panel.jpg)

### Podłączenie Claude Code

Wygeneruj ustawienia i wypróbuj je na jednej sesji. Twoje własne ustawienia zostają bez zmian:

```bash
npm run hooks
claude --settings ./claude-settings.local.json
```

Na stałe: przenieś klucz `hooks` z tego pliku do `~/.claude/settings.json`, a jeśli używasz `CLAUDE_CONFIG_DIR`, do `$CLAUDE_CONFIG_DIR/settings.json`.

Domyślnie powstaje pełny zestaw. `npm run hooks -- --basic` zapisuje tylko sześć podstawowych hooków: `SessionStart`, `PreToolUse`, `PostToolUse`, `PermissionRequest`, `SubagentStop` i `Stop`. Bez `Notification` nie zobaczysz wykrzyknika przy powiadomieniach, a bez `SessionEnd` zamknięta sesja siedzi przy ognisku jeszcze 30 minut. Bez `Interrupt` narzędzie przerwane klawiszem Esc może wyglądać na zajęte nawet przez 10 minut. Szablony to `claude-settings-snippet.json` i `claude-settings-snippet.full.json`.

`hooks/send-event.sh` nie przeszkadza Claude Code: czeka najwyżej sekundę, niczego nie wypisuje i zawsze kończy się kodem 0, także przy wyłączonym serwerze. Po przeniesieniu projektu uruchom `npm run hooks` jeszcze raz.

### Test bez Claude Code

```bash
# Demo: Mag, Kowal i Rycerz oraz dwa przywołane stwory (ok. minuty)
curl -X POST localhost:4040/demo

# Własny agent idzie do kuźni
curl -X POST localhost:4040/event -d '{"session_id":"test","hook_event_name":"PreToolUse","tool_name":"Edit"}'

# Prośba o zgodę: wykrzyknik nad głową
curl -X POST localhost:4040/event -d '{"session_id":"test","hook_event_name":"PermissionRequest","tool_name":"Bash","message":"Mogę usunąć dist?"}'

# Subagent wychodzi z portalu i idzie do wieży
curl -X POST localhost:4040/event -d '{"session_id":"test","agent_id":"a1","agent_type":"Explore","hook_event_name":"PreToolUse","tool_name":"Grep"}'

# Koniec pracy subagenta i całej sesji
curl -X POST localhost:4040/event -d '{"session_id":"test","agent_id":"a1","hook_event_name":"SubagentStop"}'
curl -X POST localhost:4040/event -d '{"session_id":"test","hook_event_name":"SessionEnd"}'

# Aktualny stan
curl localhost:4040/state
```

### Dobrze wiedzieć

- **Bardzo długie polecenia wyglądają jak odpoczynek.** Hooki milczą, gdy narzędzie pracuje, więc po 10 minutach agent wraca do ogniska, chyba że w obozie są jeszcze jego subagenci. Próg to `callTimeoutMs` w `server/registry.ts`.
- **Wykrzyknik znika z opóźnieniem.** Claude Code nie zgłasza samej zgody, dlatego znak gaśnie dopiero po zakończeniu narzędzia. Prośba bez odpowiedzi czeka 12 godzin.
- **Dane zostają u Ciebie.** Serwer podglądu słucha tylko na `127.0.0.1` i odrzuca żądania z obcych stron. Trzyma w pamięci nazwę narzędzia i krótki opis (nazwa pliku, opis polecenia albo samo polecenie, gdy prosi o zgodę), bez treści plików i promptów.
- **Zajęty port 4040?** Często używa go ngrok. Ustaw `AGENTHOLM_PORT=4050` dla serwera, a dla hooków `AGENTHOLM_URL=http://localhost:4050`.

## Własne modele .glb

Wrzuć pliki do `public/models/` i dopisz je do `manifest.json`. Kod zostaje bez zmian. Szczegóły: [public/models/README.md](public/models/README.md). Mapę narzędzi zmienisz w `shared/tools.ts`.

## Struktura

```
start.ts                npm start: ekran startowy i oba tryby
game/                   gra: praca z Claude Code prosto z obozu
server.ts               start serwera podglądu
server/registry.ts      zdarzenia hooków → stan agentów (cała logika)
server/app.ts           HTTP, WebSocket, pliki statyczne
server/demo.ts          scenariusz demo
server/launcher.ts      serwer ekranu startowego
shared/                 wspólne typy i mapa narzędzi
src/world/places/       budynki
src/world/creatures/    stwory i ich animacje
src/world/nature/       las, trawa, jezioro, namioty
src/world/render/       światło, mgła, faktury i poziomy jakości
src/world/models.ts     podmiana na .glb
src/world/figure.ts     zachowanie postaci: marsz, praca, odejście
src/hud.ts              panel z listą i kroniką
src/start/              ekran startowy
hooks/send-event.sh     hook Claude Code
docs/                   strona z prezentacją
docs/direction.pl.md    dokąd zmierza projekt i dlaczego
```

## Wesprzyj projekt

Agentholm jest darmowy, ma publicznie dostępny kod i powstaje po godzinach. Jeśli umila Ci pracę, możesz postawić mi kawę.

[![Postaw mi kawę i dorzuć drew do ogniska](docs/media/kawa.svg)](https://buymeacoffee.com/lukaszl)

## Licencja

[PolyForm Shield 1.0.0](LICENSE). Możesz za darmo używać Agentholm, zmieniać go i udostępniać, także w pracy, ale nie po to, żeby oferować produkt, który z nim konkuruje. Dokładne warunki są w pliku licencji. Wersje do commita `36d69c1` wyszły na licencji MIT i na niej pozostają.

Fonty Grenze i Grenze Gotisch są na licencji [SIL Open Font License](docs/fonts/LICENSE). To projekt fanowski, niezwiązany z Anthropic, Ubisoftem ani twórcami Disciples, i nie zawiera żadnych materiałów z tych gier.
