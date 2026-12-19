#!/usr/bin/env python3
"""Strukturorakel för PPTX, byggt på python-pptx.

Skriver ett JSON-objekt per fil (JSONL) till stdout. Grupper och diagram
räknas inte, eftersom tings import medvetet hoppar över dem.

    python orakel_pptx.py --stdin < filer.txt
"""

import hashlib
import json
import sys

from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.oxml.ns import qn

EMU_PER_PX = 9525


def px(värde):
    if värde is None:
        return 0
    return round(värde / EMU_PER_PX, 1)


def typ_av(shape):
    if shape.shape_type == MSO_SHAPE_TYPE.PICTURE:
        return "bild"
    if getattr(shape, "has_table", False):
        return "tabell"
    if getattr(shape, "has_chart", False):
        return "diagram"
    if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
        return "grupp"
    if getattr(shape, "has_text_frame", False) and shape.text.strip():
        return "text"
    return "form"


IDENTITET = {"sx": 1.0, "sy": 1.0, "dx": 0.0, "dy": 0.0, "cx": 0.0, "cy": 0.0}


def transformera(post, t):
    post["x"] = round(t["dx"] + (post["x"] - t["cx"]) * t["sx"], 1)
    post["y"] = round(t["dy"] + (post["y"] - t["cy"]) * t["sy"], 1)
    post["bredd"] = round(post["bredd"] * t["sx"], 1)
    post["hojd"] = round(post["hojd"] * t["sy"], 1)
    return post


def läs_shape(shape, t=IDENTITET):
    typ = typ_av(shape)

    if typ == "diagram":
        return []

    if typ == "grupp":
        xfrm = shape.element.grpSpPr.find(qn("a:xfrm"))
        if xfrm is None:
            return []
        off = xfrm.find(qn("a:off"))
        ext = xfrm.find(qn("a:ext"))
        chOff = xfrm.find(qn("a:chOff"))
        chExt = xfrm.find(qn("a:chExt"))
        if off is None or ext is None:
            return []
        gx, gy = px(int(off.get("x"))), px(int(off.get("y")))
        gw, gh = px(int(ext.get("cx"))), px(int(ext.get("cy")))
        cx = px(int(chOff.get("x"))) if chOff is not None else 0
        cy = px(int(chOff.get("y"))) if chOff is not None else 0
        cw = px(int(chExt.get("cx"))) if chExt is not None else 0
        ch = px(int(chExt.get("cy"))) if chExt is not None else 0
        sx = gw / cw if cw else 1
        sy = gh / ch if ch else 1
        composed = {
            "sx": sx * t["sx"],
            "sy": sy * t["sy"],
            "dx": t["dx"] + (gx - t["cx"]) * t["sx"] - cx * sx * t["sx"],
            "dy": t["dy"] + (gy - t["cy"]) * t["sy"] - cy * sy * t["sy"],
            "cx": 0,
            "cy": 0,
        }
        ut = []
        for barn in shape.shapes:
            ut.extend(läs_shape(barn, composed))
        return ut

    ut = transformera({
        "typ": typ,
        "x": px(shape.left),
        "y": px(shape.top),
        "bredd": px(shape.width),
        "hojd": px(shape.height),
        "rotation": round(float(getattr(shape, "rotation", 0) or 0), 1),
    }, t)

    if typ == "text":
        ut["text"] = shape.text
    elif typ == "tabell":
        tabell = shape.table
        ut["tabell"] = [
            [cell.text for cell in rad.cells]
            for rad in tabell.rows
        ]
        # Textjämförelsen i jamfor-presentation.mjs läser shape.text för alla
        # shapes; tabellceller måste därför också finnas där.
        ut["text"] = "\n".join(
            "\t".join(cell.text for cell in rad.cells)
            for rad in tabell.rows
        )
    elif typ == "bild":
        try:
            ut["sha256"] = hashlib.sha256(shape.image.blob).hexdigest()
        except Exception:
            # Länkade bilder saknar inbäddade bytes och kan inte importeras.
            return []

    return [ut]


def las(path):
    prs = Presentation(path)
    slides = []
    for slide in prs.slides:
        shapes = []
        for shape in slide.shapes:
            shapes.extend(läs_shape(shape))
        anteckningar = ""
        if slide.has_notes_slide:
            anteckningar = slide.notes_slide.notes_text_frame.text or ""
        slides.append({"shapes": shapes, "anteckningar": anteckningar})

    return {
        "fil": path,
        "titel": prs.core_properties.title or "",
        "storlek_px": {
            "bredd": px(prs.slide_width),
            "hojd": px(prs.slide_height),
        },
        "slides": slides,
    }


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
