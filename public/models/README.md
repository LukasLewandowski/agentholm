# Własne modele

Wrzuć tu pliki `.glb` (np. z paczek KayKit albo Kenney) i opisz je w `manifest.json`. Czego nie wpiszesz, zostaje proceduralne. Gdy plik się nie wczyta, w konsoli pojawi się ostrzeżenie i też zostanie wersja proceduralna. Tak samo przy błędzie składni w `manifest.json`: wtedy wszystkie modele są proceduralne.

```json
{
  "buildings": {
    "forge": { "file": "blacksmith.glb", "scale": 2.5, "rotation": 180 }
  },
  "creatures": {
    "knight": {
      "file": "Knight.glb",
      "scale": 1.1,
      "height": 2.6,
      "clips": {
        "idle": "Idle",
        "walk": "Walking_A",
        "slash": "1H_Melee_Attack_Chop",
        "hammer": "1H_Melee_Attack_Chop",
        "cast": "Spellcasting",
        "summon": "Spellcast_Raise"
      }
    }
  }
}
```

- **Budynki:** `library`, `forge`, `arena`, `tavern`, `portal`
- **Bohaterowie:** `mage`, `smith`, `knight`, `minotaur`, `lich`, `archangel`, `demon`
- **Stwory:** `eye`, `golem`, `dragon`, `imp`, `treant`, `skeleton`, `hound`, `wraith`
- `rotation` w stopniach. Model ma patrzeć w stronę +Z.
- `height` to wysokość wykrzyknika i kadr portretu. Domyślnie liczona z modelu.
- `clips` to nazwy animacji w pliku. Sprawdzisz je na https://gltf-viewer.donmccurdy.com. Możesz też podać ruchy z walki: `backhand`, `whirl`, `dash` i `fall`. Bez nich `backhand` i `whirl` używają `slash`, a `dash` używa `walk`. Każda inna brakująca akcja używa `idle`.

Kolor sesji zostaje widoczny jako krąg pod postacią, bo tekstury modelu nie są przemalowywane.
