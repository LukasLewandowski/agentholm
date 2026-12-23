# Dokąd zmierza Agentholm

[English version](direction.md)

Agentholm to **jeden obóz i dwa tryby**. Wybierasz na ekranie startowym:

| | Oglądaj | Graj ([`game/`](../game/README.md)) |
|---|---|---|
| Po co | widzieć od razu, co robią agenci | pracować w obozie zamiast w terminalu |
| Co robi | pokazuje sesje uruchomione gdziekolwiek | sam uruchamia Claude Code |
| Skąd ma dane | hooki, w jedną stronę | Claude Agent SDK, w obie strony |
| Stan | działa, zostaje bierny i lekki | pełna gra: kilka wypraw naraz, poziomy, arena |

Zaczęło się od oglądania i ten tryb zostaje. Projekt rośnie w stronę gry: zamiast przełączać karty terminala, żeby przeczytać, co napisał każdy agent, chodzisz po jednym obozie i tam zlecasz zadania, czytasz raporty i odpowiadasz na prośby.

## Jeden projekt czy dwa?

**Decyzja (grudzień 2026): jeden projekt, jedna nazwa, dwa tryby.** Oba tryby mają te same budynki, stwory i ruch postaci, więc przy dwóch repo każdą poprawkę trzeba by robić dwa razy. Pod spodem pozostają rozdzielone: oglądanie ma własny serwer, który nie potrafi uruchomić agenta, a zależności gry instalują się tylko na życzenie.

Osobne repo ma sens, jeśli powstanie gra dla ludzi, którzy nie używają Claude Code.

## Od czego zależy, czy gra zostanie

Od jednego pytania: czy po tygodniu nadal otwierasz ją do prawdziwej pracy? Wynikają z niego trzy zasady.

- **Chodzenie nigdy nie jest podatkiem.** Wszystko ma skrót klawiszowy.
- **Czytanie jest najważniejsze.** Większość pracy to czytanie odpowiedzi i diffów, więc ten panel liczy się bardziej niż grafika.
- **Żadnych punktów za prompty ani tokeny.** Doświadczenie daje tylko skończona praca: przechodzące testy, commity, pull requesty, ukończone wyprawy. Arena jest dla zabawy i nic nie daje.

## Następne kroki

Kilka projektów w jednym obozie, podpowiedzi `@pliki`, wklejanie obrazów, lista komend, ustawienia grafiki i rzadsze rysowanie w spoczynku już działają.

1. Przez tydzień używać gry w prawdziwych projektach i zapisywać każdy powrót do terminala.
2. Jeśli gra jest używana na co dzień, spróbować aplikacji na komputer w Tauri.
3. Później: sesje z terminali jako goście w grze, żeby oba tryby spotkały się w jednym obozie, oraz angielski interfejs.

## Przeglądarka, Tauri czy Bevy?

**Decyzja (grudzień 2026): na razie przeglądarka. Jeśli gra się sprawdzi, pakujemy ją w Tauri. Nie przepisujemy jej na Bevy.**

Pytanie brzmiało, czy aplikacja natywna, może w Rust, byłaby lżejsza. W większości nie:

- **Dysk.** Zależności gry zajmują ok. 400 MB, z czego ok. 325 MB to program Claude Code dołączony do SDK. Język gry tego nie zmienia. Zmienia to rezygnacja z niego: gra używa Claude Code, które już masz, i wtedy zajmuje ok. 80 MB.
- **GPU i bateria.** Najwięcej kosztuje rysowanie sceny, a nie język. Jedna klatka na M4 Pro zajmuje od ok. 5 ms (niska jakość) do 22 ms (ultra). Dlatego gra ma poziomy jakości i limit klatek, a gdy nic się nie dzieje, rysuje rzadziej.
- **SDK.** Oficjalny Claude Agent SDK jest dla TypeScriptu i Pythona. W Rust trzeba by samemu obsługiwać protokół Claude Code i nadążać za jego zmianami.

| Opcja | Co zyskujemy | Ile kosztuje |
|---|---|---|
| Przeglądarka (teraz) | działa od razu, najlepsza obsługa tekstu, łatwo zmieniać | karta wśród innych kart |
| Okno przeglądarki bez kart | wygląda jak osobna aplikacja | jedna opcja przy starcie |
| **Tauri** (następne, jeśli gra jest używana) | ikona w Docku, globalny skrót, powiadomienia, mały program z rdzeniem w Rust | na macOS scena 3D działa w silniku Safari i trzeba ją tam sprawdzić; serwer Node zostaje jako proces pomocniczy |
| Electron | to samo, z silnikiem Chrome | dużo cięższy, zawiera całą przeglądarkę |
| Bevy (Rust) | pełna kontrola nad grafiką | scena i cały interfejs od nowa |

Bevy odpada przez tekst. Markdown, kolorowany kod, diffy, zaznaczanie i kopiowanie oraz wygodne pole promptu przeglądarka daje prawie za darmo. W Bevy trzeba by je zbudować samemu, a to one decydują, czy gra może zastąpić terminal.

**Co zmieniłoby tę decyzję**

- Tauri wcześniej: karta w przeglądarce przeszkadza w codziennej pracy.
- Electron: scena nie działa płynnie w silniku Safari.
- Bevy: celem staje się pełnoprawna gra, na przykład na Steam, a nie narzędzie do pracy.
