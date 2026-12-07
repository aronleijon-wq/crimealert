"""Polisens dygnslista (Excel) to the sums a monthly report needs, as JSON.

    python3 -I scripts/lagesrapport/dygnslista.py lista.xlsx dygnslista.json
    node --experimental-strip-types scripts/lagesrapport/dygnslista.mjs dygnslista.json rapport.pdf

Columns: Kommun, Postort, Anmälda Brott, Inskrivningsdatum, Brottsdatum exakt,
Brottsdatum t o m, Brottsdatum fr o m, Brottskategorier, Brottskoder.
Only sums leave this script; the list itself holds no names or addresses.
"""
import collections
import datetime as dt
import json
import re
import sys

import openpyxl

# Kinds people ask about, from Polisen's crime codes; the first match wins
THEMES = [
    ('mord', 'Mord och dråp', r'fullbordat mord'),
    ('mordforsok', 'Mordförsök', r'stämpling till mord'),
    ('sprang', 'Sprängämnen', r'explosiva varor|sprängämne'),
    ('ran', 'Rån', r'(^|\s)rån\b'),
    ('sexualbrott', 'Sexualbrott', r'våldtäkt|sexuell|sexualbrott|i sexuellt syfte'),
    ('misshandel', 'Misshandel', r'misshandel'),
    ('hot', 'Olaga hot', r'olaga hot'),
    ('brand', 'Bränder', r'(?<!ej genom )brand(?!farlig)'),
    ('klotter', 'Klotter', r'(?<!ej )klotter'),
    ('inbrott_kallare', 'Inbrott i källare och vind', r'genom inbrott från källare'),
    ('inbrott_bostad', 'Inbrott i bostad', r'inbrot+sstöld.*(lägenhet|villa|radhus|fritidshus)|genom inbrott.*(lägenhet|villa|bostad)'),
    ('inbrott', 'Andra inbrott', r'genom inbrott|inbrot+sstöld'),
    ('cykel', 'Cykelstölder', r'cykel'),
    ('fickstold', 'Fickstölder', r'fickstöld|väskryckning'),
    ('fordon', 'Stöld ur och av fordon', r'motordrivet fordon|motorfordon'),
    ('skadegorelse', 'Annan skadegörelse', r'skadegörelse'),
]
# Crimes with a firearm, and grave weapons crimes, counted apart from the kinds above
WEAPONS = re.compile(r'med skjutvapen|med användning av skjutvapen|grovt vapenbrott', re.I)
COMPILED = [(i, label, re.compile(rx, re.I)) for i, label, rx in THEMES]


def theme_of(code):
    for i, _, rx in COMPILED:
        if rx.search(code):
            return i
    return None


def as_date(v):
    return v.date() if isinstance(v, dt.datetime) else None


def main(src, out):
    ws = openpyxl.load_workbook(src, read_only=True).active
    rows = list(ws.iter_rows(min_row=2, values_only=True))
    kommuner = collections.Counter()
    cats, codes, themes = collections.Counter(), collections.Counter(), collections.Counter()
    places = collections.defaultdict(collections.Counter)
    place_total = collections.Counter()
    weekday, per_day = collections.Counter(), collections.Counter()
    known = this_month = older = weapons = 0
    first = last = None

    for kommun, postort, n, written, exact, until, since, cat, code in rows:
        n = int(n or 0)
        if not n:
            continue
        kommuner[kommun] += n
        written = as_date(written)
        first = min(first or written, written)
        last = max(last or written, written)
        cats[cat] += n
        codes[code] += n
        theme = theme_of(code or '')
        if theme:
            themes[theme] += n
        if WEAPONS.search(code or ''):
            weapons += n
        place = (postort or '').strip()
        if not place or place == 'Värde saknas' or re.match(r'^\d', place):
            place = 'Okänd ort'
        place_total[place] += n
        places[place]['alla'] += n
        if theme:
            places[place][theme] += n
        # When it happened: the exact day, or a span that is one day
        day = as_date(exact) or (as_date(since) if as_date(since) and as_date(since) == as_date(until) else None)
        start = as_date(exact) or as_date(since)
        if start and written:
            known += n
            if (written - start).days <= 31:
                this_month += n
            else:
                older += n
        if day:
            weekday[day.isoweekday()] += n
            per_day[day.isoformat()] += n

    data = {
        'kommun': kommuner.most_common(1)[0][0],
        'from': first.isoformat(),
        'to': last.isoformat(),
        'total': sum(cats.values()),
        'categories': cats.most_common(),
        'codes': codes.most_common(15),
        'weapons': weapons,
        'rare': sorted(c for c, n in codes.items() if n == 1),
        'themes': [[i, label, themes[i]] for i, label, _ in THEMES],
        'places': [[p, place_total[p], dict(places[p])] for p, _ in place_total.most_common()],
        'weekday': [weekday[d] for d in range(1, 8)],
        'perDay': sorted(per_day.items()),
        'age': {'known': known, 'recent': this_month, 'older': older},
    }
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False)
    print(f"{data['kommun']}: {data['total']} brott, {data['from']} till {data['to']}")


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
