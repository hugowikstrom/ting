#!/usr/bin/env python3
"""Skapar de små DOCX/PPTX-fixtures som testsviten använder.

Körs med aiserver-venven (python-docx och python-pptx):

    /home/hugo/aiserver/.venv/bin/python tests/fixtures/skapa_fixtures.py

Filerna är granskade, små och committas. Den stora korpusen i
/home/hugo/pecka-drive läses bara lokalt och committas aldrig.
"""

from pathlib import Path

from docx import Document
from docx.enum.section import WD_ORIENT, WD_SECTION
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Cm, Pt, RGBColor
from pptx import Presentation
from pptx.dml.color import RGBColor as PptxRGB
from pptx.enum.dml import MSO_THEME_COLOR
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt as PptxPt

ROT = Path(__file__).parent
DOCX = ROT / "docx"
PPTX = ROT / "pptx"
BILD = ROT / "bild.png"

DOCX.mkdir(exist_ok=True)
PPTX.mkdir(exist_ok=True)


def docx_enkel():
    doc = Document()
    section = doc.sections[0]
    section.top_margin = Cm(2.5)
    section.bottom_margin = Cm(2.5)
    section.left_margin = Cm(2.5)
    section.right_margin = Cm(2.5)
    section.header.paragraphs[0].text = "ting · sidhuvud"
    section.footer.paragraphs[0].text = "ting · sidfot"

    doc.add_paragraph("Enkel text")
    doc.add_paragraph("Första stycket med vanlig brödtext.")
    doc.add_paragraph("Andra stycket. Här finns å, ä och ö.")
    doc.save(DOCX / "enkel.docx")


def docx_formatering():
    doc = Document()
    stycke = doc.add_paragraph()
    stycke.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for text, fet, kursiv, understruken, farg, storlek in [
        ("Fet", True, False, False, None, 14),
        (" kursiv", False, True, False, None, 12),
        (" understruken", False, False, True, None, 12),
        (" röd", False, False, False, RGBColor(0xC0, 0x39, 0x2B), 12),
    ]:
        run = stycke.add_run(text)
        run.bold = fet
        run.italic = kursiv
        run.underline = understruken
        run.font.size = Pt(storlek)
        if farg is not None:
            run.font.color.rgb = farg

    hoger = doc.add_paragraph("Högerjusterad rad med Calibri.")
    hoger.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    hoger.runs[0].font.name = "Calibri"
    hoger.runs[0].font.size = Pt(11)

    rubrik = doc.add_heading("Rubriknivå 1", level=1)
    rubrik.runs[0].font.name = "Calibri"
    doc.add_paragraph("Stycke under rubriken.")
    doc.save(DOCX / "formatering.docx")


def docx_lista_tabell_bild():
    doc = Document()
    doc.add_paragraph("Punktlista")
    for text in ["Första punkten", "Andra punkten", "Tredje punkten"]:
        doc.add_paragraph(text, style="List Bullet")

    doc.add_paragraph("Numrerad lista")
    for text in ["Steg ett", "Steg två"]:
        doc.add_paragraph(text, style="List Number")

    tabell = doc.add_table(rows=3, cols=2)
    tabell.style = "Table Grid"
    for rad, värden in enumerate([["Namn", "Antal"], ["Pärm", "2"], ["Penna", "5"]]):
        for kolumn, värde in enumerate(värden):
            tabell.cell(rad, kolumn).text = värde

    doc.add_paragraph("Bild")
    doc.add_picture(str(BILD), width=Cm(2))
    doc.save(DOCX / "lista_tabell_bild.docx")


def docx_tabell_sammanslagen():
    doc = Document()
    tabell = doc.add_table(rows=3, cols=3)
    tabell.style = "Table Grid"
    for rad in range(3):
        for kol in range(3):
            tabell.cell(rad, kol).text = f"R{rad + 1}K{kol + 1}"

    tabell.cell(0, 0).merge(tabell.cell(0, 1))
    tabell.cell(0, 0).text = "Horisontellt sammanslagen"
    tabell.cell(1, 2).merge(tabell.cell(2, 2))
    tabell.cell(1, 2).text = "Vertikalt sammanslagen"

    doc.save(DOCX / "tabell_sammanslagen.docx")


def docx_sidbrytning():
    doc = Document()
    doc.add_paragraph("Första sidan.")
    doc.add_page_break()
    doc.add_paragraph("Andra sidan efter sidbrytning.")

    ny = doc.add_section(WD_SECTION.NEW_PAGE)
    ny.orientation = WD_ORIENT.LANDSCAPE
    ny.page_width, ny.page_height = ny.page_height, ny.page_width
    ny.top_margin = Cm(1.5)
    ny.bottom_margin = Cm(1.5)
    ny.left_margin = Cm(1.5)
    ny.right_margin = Cm(1.5)
    doc.add_paragraph("Liggande avsnitt med egna marginaler.")
    doc.save(DOCX / "sidbrytning.docx")


def ny_presentation():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    return prs


def pptx_text():
    prs = ny_presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[0])
    slide.shapes.title.text = "Lägesbild Q4"
    slide.placeholders[1].text = "ting · presentationer"

    punkt = prs.slides.add_slide(prs.slide_layouts[1])
    punkt.shapes.title.text = "Tre punkter"
    ram = punkt.placeholders[1].text_frame
    ram.text = "Första punkten"
    for text in ["Andra punkten", "Tredje punkten"]:
        stycke = ram.add_paragraph()
        stycke.text = text
    prs.save(PPTX / "text.pptx")


def pptx_former():
    prs = ny_presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    rektangel = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0.8), Inches(0.8), Inches(3), Inches(1.5)
    )
    rektangel.fill.solid()
    rektangel.fill.fore_color.rgb = PptxRGB(0xE8, 0xF0, 0xFE)
    rektangel.line.color.rgb = PptxRGB(0x1A, 0x73, 0xE8)
    rektangel.text_frame.text = "Rektangel"

    rundad = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE, Inches(4.2), Inches(0.8), Inches(3), Inches(1.5)
    )
    rundad.text_frame.text = "Rundad"

    ellips = slide.shapes.add_shape(
        MSO_SHAPE.OVAL, Inches(7.6), Inches(0.8), Inches(2.5), Inches(1.5)
    )
    ellips.text_frame.text = "Ellips"

    linje = slide.shapes.add_connector(
        MSO_CONNECTOR.STRAIGHT, Inches(0.8), Inches(3), Inches(8.8), Inches(3)
    )
    linje.line.width = PptxPt(2)
    prs.save(PPTX / "former.pptx")


def pptx_tabell():
    prs = ny_presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    tabell = slide.shapes.add_table(3, 2, Inches(1), Inches(1), Inches(8), Inches(2)).table
    for rad, värden in enumerate([["Namn", "Antal"], ["Pärm", "2"], ["Penna", "5"]]):
        for kolumn, värde in enumerate(värden):
            tabell.cell(rad, kolumn).text = värde
    prs.save(PPTX / "tabell.pptx")


def pptx_bild():
    prs = ny_presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    slide.shapes.add_picture(str(BILD), Inches(1), Inches(1), Inches(2), Inches(2))
    prs.save(PPTX / "bild.pptx")


def pptx_tema():
    prs = ny_presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    accent = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(1), Inches(1), Inches(2), Inches(1)
    )
    accent.fill.solid()
    accent.fill.fore_color.theme_color = MSO_THEME_COLOR.ACCENT_1

    genomskinlig = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(4), Inches(1), Inches(2), Inches(1)
    )
    genomskinlig.fill.background()

    ruta = slide.shapes.add_textbox(Inches(1), Inches(3), Inches(8), Inches(2))
    stycke = ruta.text_frame.paragraphs[0]
    stycke.alignment = PP_ALIGN.CENTER
    stycke.text = "Centrerad"
    stycke.add_line_break()
    stycke.add_run().text = "efter radbrytning"
    vänster = ruta.text_frame.add_paragraph()
    vänster.alignment = PP_ALIGN.LEFT
    vänster.text = "Vänster"

    prs.save(PPTX / "tema.pptx")


def pptx_grupp_beskarning():
    prs = ny_presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    grupp = slide.shapes.add_group_shape()
    grupp.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.5), Inches(0.5), Inches(2), Inches(1))
    grupp.shapes.add_shape(MSO_SHAPE.OVAL, Inches(3), Inches(0.5), Inches(2), Inches(1))
    grupp.rotation = 30

    bild = slide.shapes.add_picture(str(BILD), Inches(1), Inches(3), Inches(4), Inches(2.5))
    bild.crop_left = 0.2
    bild.crop_top = 0.1
    bild.crop_right = 0.1
    bild.crop_bottom = 0.1

    prs.save(PPTX / "grupp_beskarning.pptx")


def pptx_anteckningar():
    prs = ny_presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    ruta = slide.shapes.add_textbox(Inches(1), Inches(1), Inches(8), Inches(2))
    ruta.text_frame.text = "Bild med talaranteckningar"
    slide.notes_slide.notes_text_frame.text = "Kom ihåg att nämna jämförelsen med Impress."
    prs.save(PPTX / "anteckningar.pptx")


if __name__ == "__main__":
    docx_enkel()
    docx_formatering()
    docx_lista_tabell_bild()
    docx_tabell_sammanslagen()
    docx_sidbrytning()
    pptx_text()
    pptx_former()
    pptx_tabell()
    pptx_bild()
    pptx_anteckningar()
    pptx_tema()
    pptx_grupp_beskarning()
    print("Fixtures skrivna.")
