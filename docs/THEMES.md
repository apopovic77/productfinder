# Themes des Productfinders

Das Aussehen steht an einer Stelle: `src/theme/`. Komponenten nennen keine festen Farben, sondern Rollen.

| Datei | Inhalt |
|---|---|
| `themes.css` | je Theme ein Block `[data-theme="…"]` mit Farben, Schriften, Ecken, Verläufen |
| `theme.ts` | Liste der Themes, Auswahl und Merken, dazu die Werte der gezeichneten Bühne (Canvas) |
| `shop.css` | Feinschliff für das Theme `shop`, der über Werte hinausgeht (Suche als Linie, Größenfelder) |
| `ThemeSwitch.tsx` | Umschalter im Einstieg und im Handy-Menü; im Finder steht die Wahl im Menü „Mehr“ (`components/HeaderMenu.tsx`) |

## Themes

- **`racing`**: dunkel, Orange, ITC Avant Garde. Bis 15.12.2026 der Standard.
- **`shop`**: Standard (`DEFAULT_THEME`) seit 15.12.2026, nach dem Vorbild oneal.eu. Weiß, Schwarz, hellgraue Fotoflächen, Poppins, eckig.

## Umschalten

- Link: `?theme=shop` bzw. `?theme=racing`. Die Wahl merkt sich der Browser (`localStorage pf.theme`).
- Umschalter (Halbkreis-Symbol bzw. „Aussehen“ im Menü „Mehr“): erscheint erst, wenn ein Theme einmal über den Link oder das Dev-Overlay gewählt wurde. Händler sehen ihn nicht.
- Standard für alle: `DEFAULT_THEME` in `theme.ts`.

## Regeln

- Farben als Rolle mit Deckkraft: `rgb(var(--c-ink) / 0.6)`. `--c-ink` ist Text, Linie und Auflage auf einer Fläche; `--c-on-…` ist Text auf der jeweiligen Farbe.
- Fest bleiben nur: Text und Abdunklung auf Fotos, Abdunklung hinter Dialogen, echte Produktfarben.
- Ecken: `calc(8px * var(--r))`, im Produktdialog `--pom-r-lg`, `--pom-r`, `--pom-r-sm`.
- Schreibweise und Sperrung: `text-transform: var(--label-case)`, `letter-spacing: calc(0.08em * var(--track))`. Im Theme `shop` bleiben nur Navigation und Knöpfe groß geschrieben.
- Poppins gibt es wie auf oneal.eu nur als Light, Medium und SemiBold; die Schriftbereiche in `themes.css` lenken jede andere Angabe darauf.
- Auswahl an Bildern im Theme `shop`: Strich darunter, kein Rahmen.
- Schatten: `rgb(0 0 0 / calc(0.35 * var(--shadow)))`.
- Canvas: `canvasTheme()` im Renderer lesen, nie Werte zwischenspeichern.

## Neues Theme

1. Block in `themes.css` kopieren und Werte ändern. `theme.test.ts` prüft, dass kein Name fehlt.
2. Eintrag in `THEMES` in `theme.ts`.
3. Ansehen: Einstieg, Pivot, Karte, großer Dialog mit allen Reitern, Suche, Warenkorb, Login, Handy.

## Bekannte Grenzen

- Reste der früheren Seitenleiste (`.pf-footer…`, `.pf-bottom…`) und `ProductOverlayModalV4` nutzen feste Farben, sie werden nicht angezeigt.
- Das Ersatzbild „Coming Soon“ ist ein Foto mit rotem Streifen und bleibt in jedem Theme gleich.
- Der angemeldete Händlerbereich (Aufträge, Rechnungen, Bestellabschluss) ist umgestellt, aber im Theme `shop` nur mit den Grundwerten geprüft.
