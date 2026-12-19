#!/usr/bin/env python3
"""Strukturorakel för DOCX, byggt på python-docx.

Skriver ett JSON-objekt per fil (JSONL) till stdout. Används av
scripts/jamfor-dokument.mjs. Filerna läses bara lokalt.

    python orakel.py --stdin < filer.txt
    python orakel.py a.docx b.docx
"""

import hashlib
import json
import re
import sys

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph
from docx.text.run import Run


def flagga(rPr, tag):
    if rPr is None:
        return False
    el = rPr.find(qn(tag))
    if el is None:
        return False
    val = el.get(qn("w:val"))
    return val not in ("0", "false", "none", None) if val is not None else True


def run_format(run):
    rPr = run._r.find(qn("w:rPr"))
    ut = {
        "fet": flagga(rPr, "w:b"),
        "kursiv": flagga(rPr, "w:i"),
        "understruken": flagga(rPr, "w:u"),
        "genomstruken": flagga(rPr, "w:strike"),
    }
    if run.font.size is not None:
        ut["storlek"] = round(run.font.size.pt, 1)
    if run.font.name:
        ut["teckensnitt"] = run.font.name
    try:
        rgb = run.font.color.rgb
        if rgb is not None:
            ut["farg"] = "#" + str(rgb).lower()
    except Exception:
        pass
    return ut


def läs_stilnummer(doc):
    """style_id -> (numId, ilvl) från styles.xml."""
    ut = {}
    for style in doc.styles:
        el = style.element
        pPr = el.find(qn("w:pPr"))
        if pPr is None:
            continue
        numPr = pPr.find(qn("w:numPr"))
        if numPr is None:
            continue
        numId = numPr.find(qn("w:numId"))
        ilvl = numPr.find(qn("w:ilvl"))
        if numId is not None:
            ut[style.style_id] = (
                numId.get(qn("w:val")),
                int(ilvl.get(qn("w:val"))) if ilvl is not None else 0,
            )
    return ut


def läs_numrering(doc):
    """numId -> {ilvl: numFmt}."""
    ut = {}
    try:
        numbering = doc.part.numbering_part.element
    except Exception:
        return ut

    abstrakta = {}
    for abstract in numbering.findall(qn("w:abstractNum")):
        nivåer = {}
        for lvl in abstract.findall(qn("w:lvl")):
            ilvl = int(lvl.get(qn("w:ilvl")) or 0)
            fmt = lvl.find(qn("w:numFmt"))
            nivåer[ilvl] = fmt.get(qn("w:val")) if fmt is not None else "decimal"
        abstrakta[abstract.get(qn("w:abstractNumId"))] = nivåer

    for num in numbering.findall(qn("w:num")):
        numId = num.get(qn("w:numId"))
        abstrakt = num.find(qn("w:abstractNumId"))
        ut[numId] = abstrakta.get(
            abstrakt.get(qn("w:val")) if abstrakt is not None else None, {}
        )
    return ut


def text_av(el):
    """Text med tabbar och radbrytningar, som ting-skrivaren läser dem.

    Utan detta klistrar orakelet ihop tabelliknande stycken till en enda
    sträng och jämförelsen visar falska textavvikelser.
    """
    delar = []
    for nod in el.iter():
        if nod.tag == qn("w:t"):
            delar.append(nod.text or "")
        elif nod.tag == qn("w:tab"):
            delar.append("\t")
        elif nod.tag in (qn("w:br"), qn("w:cr")):
            delar.append("\n")
        elif nod.tag == qn("w:noBreakHyphen"):
            delar.append("-")
    return "".join(delar)


def läs_stycke(p, doc, style_num, numrering):
    stycke = Paragraph(p, doc)
    style_name = stycke.style.name if stycke.style is not None else "Normal"
    rubrik = re.match(r"^(?:Heading|Rubrik)\s*([1-6])$", style_name, re.I)
    niva = int(rubrik.group(1)) if rubrik else None

    justering = "vanster"
    if stycke.alignment == WD_ALIGN_PARAGRAPH.CENTER:
        justering = "center"
    elif stycke.alignment == WD_ALIGN_PARAGRAPH.RIGHT:
        justering = "hoger"
    elif stycke.alignment in (WD_ALIGN_PARAGRAPH.JUSTIFY, WD_ALIGN_PARAGRAPH.DISTRIBUTE):
        justering = "justera"

    runs = []
    for r in p.iter(qn("w:r")):
        run = Run(r, stycke)
        text = text_av(r)
        if not text:
            continue
        runs.append({"text": text, **run_format(run)})

    text = text_av(p)

    pPr = p.find(qn("w:pPr"))
    numId = None
    ilvl = 0
    if pPr is not None:
        numPr = pPr.find(qn("w:numPr"))
        if numPr is not None:
            numId_el = numPr.find(qn("w:numId"))
            ilvl_el = numPr.find(qn("w:ilvl"))
            if numId_el is not None:
                numId = numId_el.get(qn("w:val"))
                ilvl = int(ilvl_el.get(qn("w:val"))) if ilvl_el is not None else 0
    if numId is None and stycke.style is not None:
        numId, ilvl = style_num.get(stycke.style.style_id, (None, 0))

    ordnad = None
    if numId and numId != "0":
        fmt = numrering.get(numId, {}).get(ilvl, "decimal")
        ordnad = fmt != "bullet"

    return {
        "text": text,
        "stil": style_name,
        "rubrik": niva,
        "justering": justering,
        "runs": runs,
        "numId": numId,
        "niva": ilvl,
        "ordnad": ordnad,
    }


def läs_tabell(tbl, doc):
    tabell = Table(tbl, doc)
    rader = []
    for rad in tabell.rows:
        rader.append([cell.text for cell in rad.cells])
    return {"rader": rader}


def twips_till_pt(element, attribut, standard):
    """Läs ett mått som pt utan python-docx int()-konvertering.

    En del filer har flyttal i w:pgSz/w:pgMar (t.ex. 1440.0000000000002),
    vilket python-docx inte kan läsa. Vi rundar i stället själva.
    """
    if element is None:
        return standard
    varde = element.get(qn(attribut))
    if varde is None:
        return standard
    try:
        return round(float(varde) / 20, 1)
    except ValueError:
        return standard


def lagad_kopia(path):
    """Skapa en kopia där bakåtsnedstreck i rels och postnamn blir snedstreck.

    En del äldre filer har word/media\\image1.png i relationerna. python-docx
    letar då efter en post som inte finns och ger upp för hela dokumentet.
    """
    import os
    import tempfile
    import zipfile

    fd, mål = tempfile.mkstemp(suffix=".docx")
    os.close(fd)
    with zipfile.ZipFile(path) as zin, zipfile.ZipFile(mål, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename.endswith(".rels"):
                try:
                    text = data.decode("utf-8")
                except UnicodeDecodeError:
                    text = None
                if text is not None and "\\" in text:
                    data = text.replace("\\\\", "/").replace("\\", "/").encode("utf-8")
            zout.writestr(item.filename.replace("\\", "/"), data)
    return mål


def _las(path, fil=None):
    doc = Document(path)
    style_num = läs_stilnummer(doc)
    numrering = läs_numrering(doc)

    stycken = []
    tabeller = []
    body = doc.element.body
    for child in body.iterchildren():
        if child.tag == qn("w:p"):
            stycken.append(läs_stycke(child, doc, style_num, numrering))
        elif child.tag == qn("w:tbl"):
            tabeller.append(läs_tabell(child, doc))

    sektion = doc.sections[-1] if doc.sections else doc.sections[0]
    sectPr = sektion._sectPr
    pgSz = sectPr.find(qn("w:pgSz"))
    pgMar = sectPr.find(qn("w:pgMar"))
    sidor = {
        "bredd_pt": twips_till_pt(pgSz, "w:w", 595.3),
        "hojd_pt": twips_till_pt(pgSz, "w:h", 841.9),
        "marginal_pt": {
            "topp": twips_till_pt(pgMar, "w:top", 70.9),
            "botten": twips_till_pt(pgMar, "w:bottom", 70.9),
            "vanster": twips_till_pt(pgMar, "w:left", 70.9),
            "hoger": twips_till_pt(pgMar, "w:right", 70.9),
        },
    }

    bilder = []
    for rel in doc.part.rels.values():
        if rel.is_external:
            continue
        try:
            part = rel.target_part
        except Exception:
            # En del filer har bakåtsnedstreck i bildmål (t.ex.
            # word/media\\image1.png); python-docx kan då inte läsa delen.
            continue
        if not str(getattr(part, "content_type", "")).startswith("image/"):
            continue
        if len(part.blob) < 200:
            # 1×1-spacers och punktgrafik är layout, inte innehållsbilder.
            continue
        bilder.append({
            "sha256": hashlib.sha256(part.blob).hexdigest(),
            "mime": part.content_type,
        })

    return {
        "fil": fil or path,
        "titel": doc.core_properties.title or "",
        "sidor": sidor,
        "stycken": stycken,
        "tabeller": tabeller,
        "bilder": bilder,
        "sidhuvud": [p.text for p in sektion.header.paragraphs if p.text],
        "sidfot": [p.text for p in sektion.footer.paragraphs if p.text],
    }


def las(path):
    import os

    try:
        return _las(path)
    except KeyError:
        lagad = lagad_kopia(path)
        try:
            return _las(lagad, fil=path)
        finally:
            try:
                os.remove(lagad)
            except OSError:
                pass


def main():
    argument = sys.argv[1:]
    paths = []
    if "--stdin" in argument:
        argument.remove("--stdin")
        paths.extend(line.strip() for line in sys.stdin if line.strip())
    paths.extend(argument)

    for path in paths:
        try:
            print(json.dumps(las(path), ensure_ascii=False))
        except Exception as fel:
            print(json.dumps({"fil": path, "fel": str(fel)}, ensure_ascii=False))
        sys.stdout.flush()


if __name__ == "__main__":
    main()
