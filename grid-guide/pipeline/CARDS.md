# iRacing 2027 Season 1 — Overview Card Pipeline

Source: iRacing preliminary 2027 S1 schedule PDF (177 pages), extracted with `pdftotext -layout`, `\r` and `\f` stripped -> `2027s1_layout.txt`.
Season 1 Week 1 = 2026-12-15 (Tuesday rollover), 12 weeks, Week 12 = 2027-03-02. 139 series parsed.

## Run
    npm i --prefix fonts @fontsource/oswald @fontsource/barlow-condensed @fontsource/jetbrains-mono   # in /home/claude
    pip install playwright && playwright install chromium
    python3 parse.py 2027s1_layout.txt series.json
    python3 build_cards.py series.json <week-start YYYY-MM-DD> wN.json
    python3 render.py wN.json <N> "<date label>" ["2027 SEASON 1"]
Outputs: gt_overview_weekN_1of2 (A+B), gt_overview_weekN_2of2 (C), formula_overview_weekN (B/C/D), oval_overview_weekN (R/D/C).

## 2027 S1 format notes (vs 2026 S4)
- License class comes ONLY from section headers ("X Class Series (CATEGORY)"); the inline "-->" line now reads e.g. "Rookie (4.0) --> Pro/WC (4.0)".
- Each week row has a second line "(YYYY-MM-DD HH:MM 1x)" = in-sim date/time; not a track wrap.
- Weather is "All dry events" / "Rain possible ..."; when the track name fills row 1, weather + duration start on row 2.
- Car-of-the-week series ("See race week for cars in use") list cars in the track column; never append them to the track.
- Source dup bug: Sprint Car Cup W1 config "Oval - 2011 - Oval - 2011" -> deduped.
- Title cleanup handles "2026 Season" (Winter NASCAR series), "2027 - Season 1" and the "Season 14" typo (Rallycross Fixed).
- Biweekly series (Global Endurance Tour, IMSA MPC, etc.) are picked by date window, so they show "Off this week" on alternate weeks.
