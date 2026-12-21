# Grid Guide data pipeline

Every Grid Guide page, the overlay and the Discord bot read one file per season in `grid-guide/data/`, listed in `data/seasons.json`.

## New season
1. Save iRacing's schedule PDF and extract it: `pdftotext -layout schedule.pdf layout.txt`, then strip `\r` and `\f`.
2. `python3 parse.py layout.txt series.json`
3. `python3 build_season.py series.json build_cards.py ../data/2027s2.json "2027 Season 2" 2027-03-10 12`
   (name, Week 1 date, number of weeks)
4. Optional check against a hand-made compact list: `python3 check.py ../data/2027s2.json compact.txt`
5. Add the season to `data/seasons.json` and set `current` to it.
6. Optional, for the Discord bot's card images: `CHROME=<chrome path> SCALE=1 python3 -I build_bot_cards.py series.json 2027-03-10 12 2027s2`
   (Week 1 date, number of weeks, the season's id from `seasons.json`). It writes `cards/2027s2/`. Without it the bot answers in text.

`build_season.py` reuses the title cleanup and week parsing in `build_cards.py`, so the site and the overview cards always agree. Check the format notes in `CARDS.md` when iRacing changes the PDF layout.

## Overview cards
`build_cards.py` and `render.py` make the four weekly overview PNGs (GT 1 of 2, GT 2 of 2, Formula, Oval). See `CARDS.md`. `render.py` takes optional `OUT_DIR`, `FONTS_DIR`, `CHROME` and `SCALE` settings from the environment. `build_bot_cards.py` runs both for every week and saves JPEGs and an `index.json` under `cards/<season>/` for the Discord bot.

## What's in a season file
`series[]`: `id`, `title`, `cat`, `cls`, `fixed`, `cars`, `license`, `schedule` (as printed), `label`, `cadence` (`interval` with minutes `every` and `offset` from 00:00 GMT, plus `hour: false` when the schedule gives only the minute of an every-2-hours series, so the start hour is unknown and only the minute is shown; or `slots` of `[weekday, hour GMT]` with Monday = 0), and `weeks[]` with `sw` (season week), `week` (the series' own week number), `date`, `circuit`, `config`, `duration`, `rain`.
