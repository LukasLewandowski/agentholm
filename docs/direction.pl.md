# Dokąd zmierza Agentholm

[English version](direction.md)

Agentholm zaczął jako coś do oglądania: sesje Claude Code jako stwory w osadzie. Teraz kierunek to **miejsce do pracy**. Zamiast przełączać karty terminala, żeby przeczytać, co napisał każdy agent, chodzisz po jednej osadzie i tam zlecasz zadania, czytasz raporty i odpowiadasz na prośby.

| | Podgląd (główny folder repo) | Gra ([`game/`](../game/README.md)) |
|---|---|---|
| Co robi | pokazuje sesje uruchomione gdziekolwiek | sama uruchamia Claude Code |
| Skąd ma dane | hooki, w jedną stronę | Claude Agent SDK, w obie strony |
| Stan | działa, zostaje bierny i lekki | proof of concept |

Podgląd nie znika. Dzieli scenę z grą i jest bezpiecznym wyborem, gdy chcesz tylko patrzeć.

## Od czego zależy, czy gra zostanie

Od jednego pytania: czy po tygodniu nadal otwierasz ją do prawdziwej pracy? Wynikają z niego trzy zasady.

- **Chodzenie nigdy nie jest podatkiem.** Wszystko ma skrót klawiszowy.
- **Czytanie jest najważniejsze.** Większość pracy to czytanie odpowiedzi i diffów, więc ten panel liczy się bardziej niż grafika.
- **Żadnych punktów za prompty ani tokeny.** Jeśli gra będzie coś nagradzać, to skończoną pracę, na przykład przechodzące testy.

## Następne kroki

1. Używać POC w prawdziwym projekcie i zapisywać każdy powrót do terminala.
2. Zmierzyć zużycie pamięci i GPU, a potem rysować mniej klatek, gdy nic się nie dzieje.
3. Jeśli gra jest używana na co dzień, spróbować aplikacji na komputer w Tauri.
4. Później: kilka projektów naraz, podpowiedzi `@pliki`, wklejanie obrazów, lista komend.

## Przeglądarka, Tauri czy Bevy?

**Decyzja (grudzień 2026): na razie przeglądarka. Jeśli gra się sprawdzi, pakujemy ją w Tauri. Nie przepisujemy jej na Bevy.**

Pytanie brzmiało, czy aplikacja natywna, może w Rust, byłaby lżejsza. W większości nie:

- **Dysk.** Zależności gry zajmują ok. 420 MB, z czego ok. 340 MB to program Claude Code dołączony do SDK. Język gry tego nie zmienia. Pomóc może użycie Claude Code, który już masz zainstalowany.
- **GPU i bateria.** Spodziewamy się, że najwięcej kosztuje ciągłe rysowanie sceny z cieniami i poświatą. Rzadsze rysowanie powinno dać więcej niż inny język. Tego jeszcze nie zmierzyliśmy.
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
