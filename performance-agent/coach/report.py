"""Performance reports as PDF files in Lango's colours, for one call or for the whole profile.

Everything printed comes from saved records: scores, the quotes that passed the transcript check, promises. The
PDF only lays them out; it adds no new claims.
"""
from __future__ import annotations

import io
import re
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (BaseDocTemplate, Flowable, Frame, KeepTogether, PageTemplate, Paragraph, Spacer, Table,
                                TableStyle)

from . import customers as cust
from .rubrics import criterion, dept_label

PINK, PINK_DARK, PINK_SOFT = colors.HexColor("#EC2D5E"), colors.HexColor("#D61F52"), colors.HexColor("#FDECF2")
TOP = colors.HexColor("#F4477A")
INK, MUTED, LINE = colors.HexColor("#1C2033"), colors.HexColor("#5C6475"), colors.HexColor("#E3E6EC")
GOOD, MID, LOW = colors.HexColor("#1B7F4D"), colors.HexColor("#B4690E"), colors.HexColor("#C0392B")
LOGO = Path(__file__).resolve().parents[1] / "docs" / "brand" / "lango-ai-logo-white.png"
W, H = A4
MARGIN = 18 * mm

_S = {
    "h2": ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=13, leading=17, textColor=PINK_DARK,
                         spaceBefore=10, spaceAfter=5),
    "body": ParagraphStyle("body", fontName="Helvetica", fontSize=10, leading=14, textColor=INK),
    "small": ParagraphStyle("small", fontName="Helvetica", fontSize=8.5, leading=11.5, textColor=MUTED),
    "quote": ParagraphStyle("quote", fontName="Helvetica-Oblique", fontSize=9.5, leading=13.5, textColor=INK),
    "card_t": ParagraphStyle("card_t", fontName="Helvetica-Bold", fontSize=10.5, leading=14, textColor=INK),
    "big": ParagraphStyle("big", fontName="Helvetica-Bold", fontSize=30, leading=32, textColor=PINK_DARK,
                          alignment=TA_LEFT),
}


def clean(text) -> str:
    """Text the built-in PDF fonts can draw (no emoji), escaped for Paragraph markup."""
    s = str(text or "")
    s = re.sub(r"[\U0001F000-\U0001FFFF\u2600-\u27BF\uFE0F\u200d]", "", s)
    s = s.replace("**", "").replace("`", "")
    s = s.encode("cp1252", "replace").decode("cp1252").replace("?", "?")
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").strip()


def _colour(score) -> colors.Color:
    if score is None:
        return LINE
    return GOOD if score >= 4 else MID if score >= 3 else LOW


class Bar(Flowable):
    """One skill: its name, a 1–5 bar and the score."""

    def __init__(self, label: str, score, note: str = "", width: float = W - 2 * MARGIN):
        super().__init__()
        self.label, self.score, self.note, self.width = label, score, note, width
        self.height = 16 if not note else 27

    def draw(self):
        c = self.canv
        y = self.height - 11
        c.setFont("Helvetica-Bold", 9.5)
        c.setFillColor(INK)
        c.drawString(0, y, clean(self.label)[:48].replace("&amp;", "&"))
        x0, bw = 62 * mm, self.width - 62 * mm - 14 * mm
        c.setFillColor(colors.HexColor("#F1F2F6"))
        c.roundRect(x0, y - 1.5, bw, 8, 4, stroke=0, fill=1)
        if self.score is not None:
            c.setFillColor(_colour(self.score))
            c.roundRect(x0, y - 1.5, max(8, bw * self.score / 5), 8, 4, stroke=0, fill=1)
        c.setFillColor(INK)
        c.setFont("Helvetica-Bold", 9.5)
        c.drawRightString(self.width, y, "n/a" if self.score is None else f"{self.score:g}/5")
        if self.note:
            c.setFont("Helvetica", 8)
            c.setFillColor(MUTED)
            c.drawString(0, y - 11, clean(_cut(self.note, 118)).replace("&amp;", "&"))


def _header(title: str, subtitle: str, demo: bool):
    def draw(c, doc):
        c.saveState()
        band = 34 * mm
        c.saveState()
        clip = c.beginPath()
        clip.rect(0, H - band, W, band)
        c.clipPath(clip, stroke=0, fill=0)
        c.linearGradient(0, H - band, W, H, (TOP, PINK_DARK), extend=False)
        c.restoreState()
        if LOGO.exists():
            c.drawImage(str(LOGO), MARGIN, H - band + 9 * mm, height=13 * mm, width=13 * mm * 3840 / 1800,
                        mask="auto", preserveAspectRatio=True)
        c.setFillColor(colors.white)
        c.setFont("Helvetica-Bold", 15)
        c.drawRightString(W - MARGIN, H - 15 * mm, title)
        c.setFont("Helvetica", 9.5)
        c.drawRightString(W - MARGIN, H - 21 * mm, subtitle.encode("cp1252", "replace").decode("cp1252"))
        if demo:
            c.setFont("Helvetica-Bold", 8)
            c.drawRightString(W - MARGIN, H - 27 * mm, "DEMO DATA - SIMULATED")
        _footer(c, doc)
        c.restoreState()
    return draw


def _footer(c, doc):
    c.setFont("Helvetica", 7.5)
    c.setFillColor(MUTED)
    c.drawString(MARGIN, 10 * mm, "Lango AI · Your AI Coach for Every Customer Conversation · quotes are checked "
                                  "against the transcript")
    c.drawRightString(W - MARGIN, 10 * mm, f"Page {doc.page}")


def _later(c, doc):
    c.saveState()
    c.setFillColor(PINK)
    c.rect(0, H - 6 * mm, W, 6 * mm, stroke=0, fill=1)
    _footer(c, doc)
    c.restoreState()


def _card(title: str, lines: list[str], bg=PINK_SOFT) -> Table:
    body = [Paragraph(title, _S["card_t"])] + [Paragraph(x, _S["body"] if i == 0 else _S["small"])
                                               for i, x in enumerate(lines) if x]
    t = Table([[b] for b in body], colWidths=[W - 2 * MARGIN])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), bg), ("LEFTPADDING", (0, 0), (-1, -1), 10),
                           ("RIGHTPADDING", (0, 0), (-1, -1), 10), ("TOPPADDING", (0, 0), (0, 0), 8),
                           ("BOTTOMPADDING", (0, -1), (-1, -1), 8), ("TOPPADDING", (0, 1), (-1, -1), 1),
                           ("ROUNDEDCORNERS", [6, 6, 6, 6])]))
    return t


def _score_row(big: str, label: str, facts: list[str]) -> Table:
    left = [Paragraph(big, _S["big"]), Paragraph(label, _S["small"])]
    right = [Paragraph(f, _S["body"]) for f in facts]
    t = Table([[left, right]], colWidths=[42 * mm, W - 2 * MARGIN - 42 * mm])
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("BOX", (0, 0), (-1, -1), 0.6, LINE),
                           ("LINEAFTER", (0, 0), (0, 0), 0.6, LINE), ("LEFTPADDING", (0, 0), (-1, -1), 10),
                           ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                           ("ROUNDEDCORNERS", [6, 6, 6, 6])]))
    return t


def _q(ev: dict | None) -> str:
    if not ev or not ev.get("quote"):
        return ""
    return f"\u201c{clean(ev['quote'])}\u201d" + (f" ({ev['ts']})" if ev.get("ts") else "")


def _build(story: list, title: str, subtitle: str, demo: bool) -> bytes:
    buf = io.BytesIO()
    doc = BaseDocTemplate(buf, pagesize=A4, title=title, author="Lango AI")
    body = W - 2 * MARGIN
    first = Frame(MARGIN, 18 * mm, body, H - 40 * mm - 18 * mm, id="first")
    later = Frame(MARGIN, 18 * mm, body, H - 16 * mm - 18 * mm, id="later")
    doc.addPageTemplates([PageTemplate("first", [first], onPage=_header(title, subtitle, demo), autoNextPageTemplate="later"),
                          PageTemplate("later", [later], onPage=_later)])
    doc.build(story)
    return buf.getvalue()


def preview_png(pdf: bytes, width_px: int = 1100) -> bytes | None:
    """Page 1 as a PNG, for chat apps that show pictures inline but not PDFs. None if PyMuPDF is missing."""
    try:
        import pymupdf
    except ImportError:
        return None
    page = pymupdf.open(stream=pdf, filetype="pdf")[0]
    zoom = width_px / page.rect.width
    return page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False).tobytes("png")


def _cut(text: str, n: int) -> str:
    text = " ".join(str(text or "").split())
    return text if len(text) <= n else text[:n].rsplit(" ", 1)[0].rstrip(",;:.") + "…"


OUTCOME = {"confirmed_resolved": "Resolved", "agreed_next_step": "Next step agreed", "not_resolved": "Not resolved",
           "unclear": "Unclear"}


def call_report(call: dict, demo: bool = False, speakers_note: str = "") -> bytes:
    """One conversation: the score, every skill, what worked, the three fixes, what to say instead."""
    a, dept = call["analysis"], call["department"]
    when = cust.nice_date(call["created_at"])
    out = (a.get("outcome") or {}).get("status")
    story = [_score_row(f"{a['avg']:g}/5" if a.get("avg") is not None else "n/a", "average score",
                        [f"<b>{clean(call['employee'])}</b> with <b>{clean(call['customer'])}</b>",
                         f"{dept_label(dept)} call · {when} · {call['id']}",
                         f"Outcome: <b>{OUTCOME.get(out, 'Unclear')}</b>"])]
    if speakers_note:
        story.append(Paragraph(clean(speakers_note), _S["small"]))
    if a.get("summary"):
        story += [Paragraph("What happened", _S["h2"]), Paragraph(clean(a["summary"]), _S["body"])]
    story.append(Paragraph("Your skills on this call", _S["h2"]))
    for key, r in a["rubric"].items():
        cr = criterion(dept, key)
        story.append(Bar(cr.label if cr else key, r.get("score"), r.get("why", "")))
    fixes = a.get("top3") or []
    if fixes:
        story.append(Paragraph("Fix these first", _S["h2"]))
        for i, t in enumerate(fixes[:3], 1):
            story += [KeepTogether(_card(f"{i}. {clean(t['title'])}", [clean(t.get("why")),
                                                                        ("You said: " + _q(t.get("ev"))) if t.get("ev") else "",
                                                                        "Practise: " + clean(t.get("drill")) if t.get("drill") else ""])),
                      Spacer(1, 5)]
    if a.get("ideal"):
        story += [Paragraph("Say it like this", _S["h2"]),
                  _card("A stronger reply", [f"\u201c{clean(a['ideal'])}\u201d"], bg=colors.HexColor("#F1F8F4"))]
    good = a.get("strengths") or []
    if good:
        story.append(Paragraph("What worked", _S["h2"]))
        story += [Paragraph(f"<b>{clean(s['point'])}</b> {_q(s.get('ev'))}", _S["body"]) for s in good[:3]]
    open_q = a.get("unanswered") or []
    promises = [c for c in a.get("commitments") or [] if c["who"] == "employee"]
    if open_q or promises:
        story.append(Paragraph("Follow up", _S["h2"]))
        story += [Paragraph(f"Question left open: <b>{clean(q['topic'])}</b> {_q(q.get('ev'))}", _S["body"])
                  for q in open_q[:3]]
        story += [Paragraph(f"You promised: <b>{clean(p['what'])}</b>" + (f" ({clean(p['due'])})" if p.get("due") else ""),
                            _S["body"]) for p in promises[:4]]
    return _build(story, "Call performance report", f"{call['employee']} · {when}", demo)


STATUS = {"recurring": ("Repeated weakness", LOW), "weak_once": ("Weak once", MID), "mixed": ("Mixed", MUTED),
          "strong_once": ("Strong once", GOOD), "strength": ("Strength", GOOD), "none": ("Not seen yet", MUTED)}


def performance_report(name: str, dna: dict, calls: list[dict], demo: bool = False) -> bytes:
    """The whole profile: average per skill across conversations, repeated weaknesses with quotes, strengths,
    practice results, follow-up discipline, and the plan."""
    avgs = [c["analysis"]["avg"] for c in calls if c["analysis"].get("avg") is not None]
    overall = round(sum(avgs) / len(avgs), 1) if avgs else None
    weak = dna["weakest"]
    story = [_score_row(f"{overall:g}/5" if overall is not None else "n/a", "average across your calls",
                        [f"<b>{clean(name)}</b>",
                         f"{len(calls)} conversations · {dna['n_practices']} practices evaluated",
                         f"Repeated weaknesses: <b>{sum(1 for r in weak if r['status'] == 'recurring')}</b> · "
                         f"Strengths: <b>{sum(1 for r in dna['strongest'] if r['status'] == 'strength')}</b>"])]
    story.append(Paragraph("Calls over time", _S["h2"]))
    for c in calls[-8:]:
        story.append(Bar(f"{cust.nice_date(c['created_at'])} · {c['customer']}", c["analysis"].get("avg")))
    story.append(Paragraph("Skills across all calls", _S["h2"]))
    for r in dna["rows"]:
        if r["key"] == "followup":
            continue
        label, _ = STATUS[r["status"]]
        story.append(Bar(r["label"], r["avg"], f"{label} · seen in {r['n']} conversation(s)"))
    if weak:
        story.append(Paragraph("Work on these", _S["h2"]))
        for i, r in enumerate(weak[:3], 1):
            w = r.get("worst") or {}
            lines = [f"{STATUS[r['status']][0]}: low in {r['low']} of {r['n']} conversations." if r.get("n") else "",
                     ("You said: " + _q(w) + f" ({w.get('call', '')})") if w.get("quote") else "",
                     clean(w.get("why"))]
            story += [KeepTogether(_card(f"{i}. {clean(r['label'])}", lines)), Spacer(1, 5)]
    good = dna["strongest"]
    if good:
        story.append(Paragraph("Keep doing", _S["h2"]))
        for r in good[:3]:
            b = r.get("best") or {}
            story.append(Paragraph(f"<b>{clean(r['label'])}</b> " + (_q(b) if b.get("quote") else ""), _S["body"]))
    f = next((r for r in dna["rows"] if r["key"] == "followup"), None)
    if f and f["n"]:
        story += [Paragraph("Promises", _S["h2"]),
                  Paragraph(f"{f['kept']} kept · {len(f['overdue'])} overdue · {f['open']} open, out of {f['n']} "
                            "promises made to customers.", _S["body"])]
    done = [p for r in dna["rows"] for p in r.get("practices") or []]
    if done:
        story.append(Paragraph("Practice", _S["h2"]))
        story += [Paragraph(f"{clean(p['skill'])}: {p['before'] if p['before'] is not None else 'n/a'} on the call, "
                            f"{p['after']} in practice ({p['id']})", _S["body"]) for p in done[-4:]]
        story.append(Paragraph("A simulated customer is practice, not proof of improvement with real customers.",
                               _S["small"]))
    return _build(story, "Your performance report", f"{name} · {len(calls)} conversations", demo)
