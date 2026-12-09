"""SCB's DeSO-to-RegSO table as supabase/functions/_shared/data/regso.ts, so the reports can name the areas.

Download "Koppling DeSO2025 - RegSO2025 (xlsx)" from
https://www.scb.se/vara-tjanster/oppna-data/oppna-geodata/regso/ and run:

    python3 scripts/omraden/regso.py koppling-deso2025-regso2025.xlsx

Output: {"r": [[RegSO code, name], ...], "d": {DeSO code: index in r}}
"""
import json
import re
import sys
from pathlib import Path

import openpyxl

rows = openpyxl.load_workbook(sys.argv[1], read_only=True, data_only=True).worksheets[0].iter_rows(values_only=True)
for row in rows:
    if row[:5] == ('Kommun', 'Kommunnamn', 'DeSO_2025', 'RegSO_2025', 'RegSOkod_2025'):
        break
else:
    sys.exit('Hittar inte rubrikraden (Kommun, Kommunnamn, DeSO_2025, RegSO_2025, RegSOkod_2025).')

regso: dict[str, int] = {}
names: list[list[str]] = []
deso: dict[str, int] = {}
for row in rows:
    code, name, rcode = row[2], row[3], row[4]
    if not (code and re.fullmatch(r'\d{4}[A-C]\d{4}', code) and rcode):
        continue
    if rcode not in regso:
        regso[rcode] = len(names)
        # Malmö's names start with "RegSO-"
        names.append([rcode, re.sub(r'^RegSO-', '', str(name).strip())])
    deso[code] = regso[rcode]

out = Path(__file__).resolve().parents[2] / 'supabase' / 'functions' / '_shared' / 'data' / 'regso.ts'
head = (
    "// GENERATED FILE - do not edit by hand. Built by scripts/omraden/regso.py from SCB's\n"
    "// DeSO-to-RegSO table. r: the RegSO areas as [code, name]; d: each DeSO code -> its index in r.\n"
    "// Read by the site (lib/crimeAreas) and Fråga AI (ask-crimealert/reported.ts).\n"
    "export const REGSO: { r: [string, string][]; d: Record<string, number> } = "
)
out.write_text(head + json.dumps({'r': names, 'd': deso}, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
print(f'{len(deso)} DeSO, {len(names)} RegSO -> {out}')
