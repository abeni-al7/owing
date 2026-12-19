"""Writes the example workbooks, each in an older and a newer version.

LibreOffice calculates them, so the saved values do not come from the program that is to be checked against them:
    python3 scripts/examples.py [work folder that LibreOffice may read]
"""

import random
import subprocess
import sys
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

FORMATS = ["General", "#,##0", "#,##0.00", "0.0%", "d mmm yyyy", "mmm yyyy"]
WORK = Path(sys.argv[1] if len(sys.argv) > 1 else "work").resolve()
OUT = Path(__file__).resolve().parent.parent / "public" / "examples"


def letters(c):
    s = ""
    c += 1
    while c:
        c, r = divmod(c - 1, 26)
        s = chr(65 + r) + s
    return s


def cell(r, c, v, f):
    """v: text, number, '=formula', None. f: index into FORMATS, +10 for bold."""
    if v is None:
        return ""
    at = f'<c r="{letters(c)}{r + 1}" s="{f}"'
    if isinstance(v, str) and v.startswith("="):
        return f"{at}><f>{escape(v[1:])}</f></c>"
    if isinstance(v, str):
        return f'{at} t="inlineStr"><is><t>{escape(v)}</t></is></c>'
    return f"{at}><v>{v}</v></c>"


def write(path, sheets):
    """sheets: {name: (widths, rows)}; a row is a list of values or of (value, format)."""
    head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    n = len(FORMATS)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        types = "".join(f'<Override PartName="/xl/worksheets/sheet{i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' for i in range(len(sheets)))
        z.writestr("[Content_Types].xml", f'{head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>{types}</Types>')
        z.writestr("_rels/.rels", f'{head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="{rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        z.writestr("xl/workbook.xml", f'{head}<workbook {main} xmlns:r="{rel}"><sheets>' + "".join(f'<sheet name="{escape(s)}" sheetId="{i + 1}" r:id="rId{i + 1}"/>' for i, s in enumerate(sheets)) + "</sheets></workbook>")
        z.writestr("xl/_rels/workbook.xml.rels", f'{head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + "".join(f'<Relationship Id="rId{i + 1}" Type="{rel}/worksheet" Target="worksheets/sheet{i + 1}.xml"/>' for i in range(len(sheets))) + f'<Relationship Id="rId{len(sheets) + 1}" Type="{rel}/styles" Target="styles.xml"/></Relationships>')
        xfs = "".join(f'<xf numFmtId="{164 + i if i else 0}" fontId="{b}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>' for b in (0, 1) for i in range(n))
        z.writestr("xl/styles.xml", f'{head}<styleSheet {main}><numFmts count="{n - 1}">' + "".join(f'<numFmt numFmtId="{164 + i}" formatCode="{escape(f)}"/>' for i, f in enumerate(FORMATS) if i) + f'</numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="{2 * n}">{xfs}</cellXfs></styleSheet>')
        for i, (widths, rows) in enumerate(sheets.values()):
            body = ""
            for r, row in enumerate(rows):
                cells = [x if isinstance(x, tuple) else (x, 0) for x in row]
                body += f'<row r="{r + 1}">' + "".join(cell(r, c, v, f % 10 + (n if f >= 10 else 0)) for c, (v, f) in enumerate(cells)) + "</row>"
            cols = "".join(f'<col min="{c + 1}" max="{c + 1}" width="{w}" customWidth="1"/>' for c, w in enumerate(widths))
            z.writestr(f"xl/worksheets/sheet{i + 1}.xml", f"{head}<worksheet {main}><cols>{cols}</cols><sheetData>{body}</sheetData></worksheet>")


WHOLE, MONEY, PART, DAY, MONTH, BOLD = 1, 2, 3, 4, 5, 10


def cafe(new):
    """The plan of a year: typed assumptions, a list of staff, twelve months."""
    plan = [
        [("Assumption", BOLD), ("Value", BOLD), ("Note", BOLD)],
        ["Cups a day", (215 if new else 240, WHOLE), "counted in October" if new else "guess"],
        ["Price of a cup", (3.45 if new else 3.2, MONEY)],
        ["Beans and milk per cup", (0.92, MONEY)],
        ["Cakes per cup", (0.3, MONEY)],
        ["Price of a cake", (3.9, MONEY)],
        ["Cost of a cake", (1.65, MONEY)],
        ["Open days a month", (26, WHOLE)],
        ["Rent a month", (3150 if new else 2900, WHOLE)],
        ["Power and water a month", (640, WHOLE)],
        ["Card fees", (0.014, PART)],
        ["Loan", (60000, WHOLE)],
        ["Interest a year", (0.061 if new else 0.054, PART)],
        ["Years of the loan", (5, WHOLE)],
    ]
    staff = [("Marta", "Barista", 160, 16.5), ("Jonas", "Barista", 120, 15.8), ("Elif", "Kitchen", 130, 17.2)]
    if new:
        staff.insert(2, ("Pia", "Weekends", 48, 15.0))
    n = len(staff)
    people = [[(h, BOLD) for h in ("Name", "Work", "Hours a month", "Wage an hour", "Cost a month")]]
    people += [[a, b, (h, WHOLE), (w, MONEY), (f"=C{i + 2}*D{i + 2}*1.21", MONEY)] for i, (a, b, h, w) in enumerate(staff)]
    people += [[("Together", BOLD), None, (f"=SUM(C2:C{n + 1})", WHOLE + BOLD), None, (f"=SUM(E2:E{n + 1})", MONEY + BOLD)]]
    season = [0.82, 0.85, 0.95, 1.0, 1.06, 1.1, 1.12, 1.05, 1.02, 1.0, 0.98, 1.15]
    m = [letters(c + 1) for c in range(12)]

    def line(name, f, style=WHOLE, bold=0, total=True):
        return [(name, bold)] + [(f(c, i), style + bold) for i, c in enumerate(m)] + ([(f"=SUM(B{{r}}:M{{r}})", style + bold)] if total else [])

    rows = [
        [("Month", BOLD)] + [(45658 + [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][i], MONTH + BOLD) for i in range(12)] + [("Year", BOLD)],
        line("Season", lambda c, i: season[i], MONEY, total=False),
        line("Cups", lambda c, i: f"=Plan!$B$2*Plan!$B$8*{c}2"),
        # Somebody wrote the sales of August by hand, for a street fair.
        line("Coffee", lambda c, i: 24000 if new and i == 7 else f"={c}3*Plan!$B$3"),
        line("Cake", lambda c, i: f"={c}3*Plan!$B$5*Plan!$B$6"),
        line("Sales", lambda c, i: f"={c}4+{c}5", bold=BOLD),
        line("Goods", lambda c, i: f"={c}3*Plan!$B$4+{c}3*Plan!$B$5*Plan!$B$7"),
        line("Staff", lambda c, i: f"=Staff!$E${n + 2}"),
        line("Rent", lambda c, i: "=Plan!$B$9"),
        line("Power and water", lambda c, i: "=Plan!$B$10"),
        line("Card fees", lambda c, i: f"={c}6*Plan!$B$11"),
        line("Loan", lambda c, i: "=-PMT(Plan!$B$13/12,Plan!$B$14*12,Plan!$B$12)"),
        line("Costs", lambda c, i: f"=SUM({c}7:{c}12)", bold=BOLD),
        line("Left over", lambda c, i: f"={c}6-{c}13", bold=BOLD),
    ]
    rows = [[(v.replace("{r}", str(r + 1)), f) if isinstance(v, str) else (v, f) for v, f in row] for r, row in enumerate(rows)]
    return {"Year": ([18] + [10] * 13, rows), "Plan": ([26, 10, 22], plan), "Staff": ([14, 12, 14, 14, 14], people)}


def kitchen(new):
    """An estimate that a client sent back with changes."""
    parts = [
        ("Base cabinets", "pieces", 9, 285), ("Wall cabinets", "pieces", 6, 210), ("Worktop, oak", "metres", 4.6, 240), ("Sink and tap", "set", 1, 390),
        ("Tiles", "square metres", 7.5, 58), ("Laying tiles", "hours", 11, 54), ("Fitting", "hours", 38, 54), ("Electrician", "hours", 9, 68), ("Taking out the old kitchen", "hours", 8, 46), ("Waste", "flat rate", 1, 180),
    ]
    if new:
        parts[2] = ("Worktop, stone", "metres", 4.6, 385)
        parts[0] = ("Base cabinets", "pieces", 10, 285)
        parts.pop(8)
        parts.insert(6, ("Splashback, glass", "pieces", 1, 640))
        parts.insert(8, ("Lights under the cabinets", "pieces", 5, 42))
    n = len(parts)
    rows = [[("Estimate for a kitchen", BOLD)], [], [(h, BOLD) for h in ("Item", "Unit", "Amount", "Price", "Sum")]]
    rows += [[a, u, (q, 0), (p, MONEY), (f"=C{i + 4}*D{i + 4}", MONEY)] for i, (a, u, q, p) in enumerate(parts)]
    e = n + 4
    rows += [["Net", None, None, None, (f"=SUM(E4:E{e - 1})", MONEY)], ["Discount", None, None, (0.05 if new else 0.03, PART), (f"=-E{e}*D{e + 1}", MONEY)],
             ["VAT", None, None, (0.19, PART), (f"=(E{e}+E{e + 1})*D{e + 2}", MONEY)], [("To pay", BOLD), None, None, None, (f"=SUM(E{e}:E{e + 2})", MONEY + BOLD)]]
    return {"Estimate": ([28, 14, 10, 12, 13], rows)}


def orders(new):
    """A list of 420 orders and a sheet that sums them up."""
    r = random.Random(7)
    regions, goods = ["North", "South", "East", "West"], [("Desk", 320), ("Chair", 145), ("Lamp", 62), ("Shelf", 98), ("Board", 210)]
    list_ = []
    for i in range(420):
        g, p = r.choice(goods)
        list_.append([20001 + i, 45658 + i * 90 // 420, r.choice(regions), g, r.randint(1, 12), round(p * r.uniform(0.9, 1.08), 2)])
    if new:
        for o in list_:
            if o[3] == "Chair" and o[1] >= 45717:
                o[5] = round(o[5] * 0.88, 2)
        list_[101][4] = 70
        del list_[260:263]
        for i, (g, q) in enumerate([("Desk", 9), ("Board", 4), ("Desk", 12), ("Shelf", 20), ("Lamp", 15)]):
            list_.append([20421 + i, 45747, "West" if i != 1 else "South", g, q, float(dict(goods)[g])])
    n = len(list_) + 1
    table = [[(h, BOLD) for h in ("Order", "Day", "Region", "Article", "Amount", "Price", "Sales")]]
    table += [[a, (d, DAY), g, t, (q, WHOLE), (p, MONEY), (f"=E{i + 2}*F{i + 2}", MONEY)] for i, (a, d, g, t, q, p) in enumerate(list_)]
    rates = [[("Region", BOLD), ("Commission", BOLD)]] + [[g, (x, PART)] for g, x in zip(regions, (0.06, 0.06, 0.075, 0.05) if not new else (0.06, 0.06, 0.07, 0.05))] + [[], ["Costs of the office", (31500, WHOLE)]]
    top = [[(h, BOLD) for h in ("Region", "Orders", "Sales", "Commission", "Share")]]
    for i, g in enumerate(regions):
        k = i + 2
        top.append([g, (f"=COUNTIF(Orders!$C$2:$C${n},A{k})", WHOLE), (f"=SUMIFS(Orders!$G$2:$G${n},Orders!$C$2:$C${n},A{k})", WHOLE), (f"=C{k}*VLOOKUP(A{k},Rates!$A$2:$B$5,2,FALSE)", WHOLE), (f"=C{k}/C$6", PART)])
    top += [[("All", BOLD), ("=SUM(B2:B5)", WHOLE + BOLD), ("=SUM(C2:C5)", WHOLE + BOLD), ("=SUM(D2:D5)", WHOLE + BOLD)], [], ["Largest order", None, (f"=MAX(Orders!$G$2:$G${n})", WHOLE)], [("Result", BOLD), None, ("=C6-D6-Rates!B7", WHOLE + BOLD)]]
    return {"Quarter": ([16, 10, 14, 14, 10], top), "Orders": ([10, 14, 10, 12, 10, 10, 12], table), "Rates": ([20, 14], rates)}


raw = WORK / "raw"
raw.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)
for name, make in (("cafe", cafe), ("kitchen", kitchen), ("orders", orders)):
    write(raw / f"{name}-old.xlsx", make(False))
    write(raw / f"{name}-new.xlsx", make(True))
subprocess.run(["libreoffice", "--headless", f"-env:UserInstallation=file://{WORK}/profile", "--convert-to", "xlsx", "--outdir", str(WORK / "done"), *map(str, sorted(raw.glob("*.xlsx")))], check=True, capture_output=True)
for f in sorted((WORK / "done").glob("*.xlsx")):
    (OUT / f.name).write_bytes(f.read_bytes())
    print(f.name, f.stat().st_size)
