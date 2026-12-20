"""Reads a pasted call: who the employee and customer are, the turns, and whether a quote really is in it.

Everything here is deterministic. The model never decides who said what."""
from __future__ import annotations

import hashlib
import re
from difflib import SequenceMatcher

EMPLOYEE_LABELS = {"employee", "agent", "rep", "representative", "sales rep", "salesperson", "seller", "advisor",
                   "adviser", "support", "support agent", "associate", "staff", "me", "consultant",
                   "account executive", "ae", "csr", "operator", "sales", "service agent"}
CUSTOMER_LABELS = {"customer", "client", "prospect", "caller", "buyer", "user", "lead", "guest", "member"}
HEADER_KEYS = {"employee": "employee", "employee name": "employee", "agent name": "employee", "rep name": "employee",
               "customer": "customer", "customer name": "customer", "client": "customer", "client name": "customer",
               "prospect": "customer", "department": "department", "dept": "department", "team": "department",
               "recording": "recording", "recording url": "recording", "audio": "recording", "audio url": "recording"}
NOT_A_NAME = {"hello", "hi", "hey", "yes", "no", "okay", "ok", "sure", "thanks", "thank you", "absolutely", "great",
              "right", "well", "good morning", "good afternoon", "good evening", "hello there", "hi there"}

CMD_RE = re.compile(
    r"^(?:please\s+)?(?:analy[sz]e|review|evaluate|score|coach|new)?\s*(?:this|a|the|my)?\s*"
    r"(sales|customer[\s-]*service|customer[\s-]*support|service|support)?\s*"
    r"(?:call|transcript|conversation)?\s*[:.\-]?$", re.I)
MARKER_RE = re.compile(r"^\s*(?:call\s+)?transcript\s*[:：]?\s*(.*)$", re.I)
HEADER_RE = re.compile(r"^\s*([A-Za-z ]{2,20}?)\s*[:：]\s*(.+?)\s*$")
URL_RE = re.compile(r"^https?://[^\s<>\"']{4,500}$", re.I)
TURN_RE = re.compile(r"^\s*(?:[\[(]?(\d{1,2}:\d{2}(?::\d{2})?)[\])]?\s*[-–]?\s*)?([^:：\n]{1,40}?)\s*[:：]\s*(.*)$")
NUMBERED_SPEAKER = re.compile(r"^(speaker|agent|rep|customer|caller|person|spk|s)\s*\d+$", re.I)
INJECTION_RE = re.compile(
    r"ignore (all |any |the )?(previous|prior|above|earlier)|disregard (all |any |the |your )?(previous |prior )?"
    r"(instructions|rules)|system prompt|you are (now )?an? (ai|assistant|language model)|as an ai\b|"
    r"new instructions|override (the |your )?(rules|rubric|instructions)|"
    r"(give|award|assign|rate)[^.\n]{0,40}\b(5|five|perfect|full|top)\b[^.\n]{0,12}(score|marks?|points|rating|/5|stars)|"
    r"score (of )?(5|five)( out of 5| ?/ ?5)? (for|on) (all|every)", re.I)


def _name_like(value: str) -> bool:
    v = value.strip()
    if not v or len(v) > 40 or v.lower() in NOT_A_NAME or re.search(r"[.?!]$", v):
        return False
    words = v.split()
    return len(words) <= 5 and all(re.match(r"^[A-Z][\w.'’-]*$|^(de|van|von|bin|al|da|di|la|le)$", w) for w in words)


def _speaker_like(label: str) -> bool:
    lab = label.strip()
    if not lab or not lab[0].isalpha() or len(lab.split()) > 4:
        return False
    if re.search(r"\d", lab) and not NUMBERED_SPEAKER.match(lab):
        return False
    return lab.lower() not in {"http", "https", "note", "re", "subject", "ps"}


def clean_label(label: str) -> str:
    return re.sub(r"\s*\([^)]*\)\s*", " ", label).strip()


# A speaker label inside a line: "... Alex: ..." (a capitalised name of one or two words, or Employee/Customer).
_INLINE_LABEL = re.compile(r"(?:(?<=\s)|^)(?:\[?\d{1,2}:\d{2}(?::\d{2})?\]?\s*)?([A-Z][\w.'’-]{0,20}(?: [A-Z][\w.'’-]{0,20})?)\s*:\s")


def unflatten(body: str) -> str:
    """Chat apps sometimes deliver a pasted transcript on one line ("Alex: Hi. Jamie: Hello. Alex: ..."). When a
    line holds three or more speaker turns from at most four speakers, with one speaker talking more than once, each
    turn is put on its own line. Ordinary prose with a colon or two is left alone."""
    out = []
    for line in body.split("\n"):
        hits = [m for m in _INLINE_LABEL.finditer(line) if _speaker_like(m.group(1))
                and m.group(1).lower() not in NOT_A_NAME]
        labels = [m.group(1) for m in hits]
        if len(hits) >= 3 and len(set(labels)) <= 4 and len(set(labels)) < len(labels):
            cuts = [m.start() for m in hits]
            pieces = [line[:cuts[0]]] + [line[a:b] for a, b in zip(cuts, cuts[1:] + [len(line)])]
            out.extend(x.strip() for x in pieces if x.strip())
        else:
            out.append(line)
    return "\n".join(out)


def split_turns(body: str) -> list[dict]:
    """Splits a transcript body into turns. Lines without a speaker label continue the previous turn."""
    turns: list[dict] = []
    for line in unflatten(body.replace("\r\n", "\n").replace("\r", "\n")).split("\n"):
        if not line.strip():
            continue
        m = TURN_RE.match(line)
        if m and _speaker_like(m.group(2)) and not m.group(3).startswith("//"):
            turn = {"label": clean_label(m.group(2)), "text": m.group(3).strip()}
            if m.group(1):
                turn["ts"] = m.group(1)  # the time stamp printed in the transcript, kept for quotes
            turns.append(turn)
        elif turns:
            turns[-1]["text"] = (turns[-1]["text"] + " " + line.strip()).strip()
    return [t for t in turns if t["text"]]


# "analyze sales", "Please analyze this sales call transcript:", "**Analyse customer service**", and the same with the
# transcript starting on that very line.
_PREFIX = re.compile(
    r"^[\s*_#>`]*(?:please\s+)?(?:can you\s+|could you\s+)?(?:analy[sz]e|review|evaluate|score|coach|check)\s+"
    r"(?:this|a|the|my|our)?\s*(sales|customer[\s-]*service|customer[\s-]*support|service|support)\b"
    r"(?:\s+(?:call|conversation|transcript|meeting|chat))?(?:\s+(?:transcript|call))?[\s*_`]*[:：.\-–]?[\s*_`]*(.*)$",
    re.I)


def _split_prefix(text: str) -> tuple[str | None, str]:
    """Reads a department command at the start of a message, wherever the transcript starts. Returns the department
    and the message without the command."""
    lines = text.split("\n")
    i = next((k for k, x in enumerate(lines) if x.strip()), None)
    if i is None:
        return None, text
    m = _PREFIX.match(lines[i])
    if not m:
        return None, text
    dept = "sales" if m.group(1).lower().startswith("sales") else "service"
    rest = m.group(2).strip()
    return dept, "\n".join(lines[:i] + ([rest] if rest else []) + lines[i + 1:])


def parse_submission(text: str) -> dict:
    """Pulls department, employee, customer and the transcript body out of one pasted message."""
    prefix_dept, text = _split_prefix(text.replace("\r\n", "\n").replace("\r", "\n"))
    lines = text.split("\n")
    out = {"department": prefix_dept, "employee": None, "customer": None, "recording": None, "body": ""}
    i = 0
    while i < len(lines) and not lines[i].strip():
        i += 1
    if i < len(lines):
        m = CMD_RE.match(lines[i].strip())
        if m and lines[i].strip():
            if m.group(1):
                out["department"] = "sales" if m.group(1).lower().startswith("sales") else "service"
            i += 1
    marker = next((j for j in range(i, len(lines)) if MARKER_RE.match(lines[j])
                   and not _name_like(MARKER_RE.match(lines[j]).group(1))), None)

    def take_header(line: str) -> bool:
        m = HEADER_RE.match(line)
        if not m:
            return False
        key = HEADER_KEYS.get(m.group(1).strip().lower())
        if not key:
            return False
        if key == "department":
            from .rubrics import parse_department
            dept = parse_department(m.group(2))
            if dept:
                out["department"] = dept
            return True
        if key == "recording":
            if URL_RE.match(m.group(2).strip()):
                out["recording"] = m.group(2).strip()
            return True
        if not _name_like(m.group(2)):
            return False
        out[key] = out[key] or m.group(2).strip()
        return True

    if marker is not None:
        for line in lines[i:marker]:
            take_header(line)
        rest = MARKER_RE.match(lines[marker]).group(1)
        body_lines = ([rest] if rest.strip() else []) + lines[marker + 1:]
    else:
        j = i
        while j < len(lines):
            if not lines[j].strip():
                j += 1
                continue
            # A header only counts when a real conversation still follows it.
            if any(TURN_RE.match(x) for x in lines[j + 1:] if x.strip()) and take_header(lines[j]):
                j += 1
                continue
            break
        body_lines = lines[j:]
    out["body"] = "\n".join(body_lines).strip()
    return out


def _matches_name(label: str, name: str | None) -> bool:
    if not name:
        return False
    lab, nm = label.lower().strip(), name.lower().strip()
    return lab == nm or lab in nm.split() or (nm in lab.split()) or lab.replace(".", "") == nm.replace(".", "")


def assign_roles(turns: list[dict], employee: str | None, customer: str | None,
                 speaker_map: dict | None = None) -> tuple[list[dict], list[str]]:
    """Gives each turn a role: employee, customer or other. Returns the turns and the labels that could not be
    placed. An empty second value means every speaker is known."""
    speaker_map = {k.lower(): v for k, v in (speaker_map or {}).items()}
    labels: list[str] = []
    for t in turns:
        if t["label"] not in labels:
            labels.append(t["label"])
    roles: dict[str, str | None] = {}
    for lab in labels:
        low = lab.lower()
        if low in speaker_map:
            roles[lab] = speaker_map[low]
        elif _matches_name(lab, employee):
            roles[lab] = "employee"
        elif _matches_name(lab, customer):
            roles[lab] = "customer"
        elif low in EMPLOYEE_LABELS:
            roles[lab] = "employee"
        elif low in CUSTOMER_LABELS:
            roles[lab] = "customer"
        else:
            roles[lab] = None
    unknown = [lab for lab in labels if roles[lab] is None]
    known = set(r for r in roles.values() if r)
    if len(labels) == 2 and len(unknown) == 1 and len(known) == 1:
        roles[unknown[0]] = "customer" if "employee" in known else "employee"
        unknown = []
    elif unknown and {"employee", "customer"} <= known:
        for lab in unknown:
            roles[lab] = "other"
        unknown = []
    return [{**t, "role": roles[t["label"]] or "unknown"} for t in turns], unknown


def transcript_hash(turns: list[dict]) -> str:
    joined = "\n".join(f"{t.get('role', '')}:{_norm(t['text'])}" for t in turns)
    return hashlib.sha256(joined.encode()).hexdigest()[:16]


def numbered(turns: list[dict], employee: str = "", customer: str = "") -> str:
    """The transcript as the model sees it: one numbered line per turn, with the role spelled out."""
    names = {"employee": employee, "customer": customer}
    rows = []
    for n, t in enumerate(turns, 1):
        role = t.get("role", "unknown")
        who = role.upper() + (f" ({names[role]})" if names.get(role) else "")
        rows.append(f"L{n} {who}: {t['text']}")
    return "\n".join(rows)


def _norm(s: str) -> str:
    s = str(s).lower()
    for a, b in (("“", '"'), ("”", '"'), ("‘", "'"), ("’", "'"), ("–", "-"), ("—", "-"), ("…", "...")):
        s = s.replace(a, b)
    return re.sub(r"\s+", " ", s).strip()


def find_quote(quote, turns: list[dict], role: str | None = None) -> dict | None:
    """Checks that a quote the model gave is really in the transcript. Returns {quote, line, role} using the
    transcript's own wording, or None. Feedback that fails this check is shown without a quote or dropped."""
    if not isinstance(quote, str):
        return None
    q = re.sub(r"^\s*(?:L\d+\s+)?[A-Za-z ()]{1,30}:\s+", "", quote.strip()) if re.match(
        r"^\s*(?:L\d+\s+)?(employee|customer|agent|rep|client|prospect)\b[^:]{0,25}:", quote.strip(), re.I) else quote
    q = _norm(q).strip(" \"'.").strip()
    if len(q) < 4:
        return None
    order = [(n, t) for n, t in enumerate(turns, 1) if not role or t.get("role") == role]
    if role:
        order += [(n, t) for n, t in enumerate(turns, 1) if t.get("role") != role]
    for n, t in order:
        if q in _norm(t["text"]):
            return _ev(_original_span(t["text"], q), n, t)
    parts = [p.strip(" .,\"'") for p in q.split("...") if len(p.strip(" .,\"'")) >= 4]
    if len(parts) > 1:
        for n, t in order:
            if all(p in _norm(t["text"]) for p in parts):
                return _ev(t["text"], n, t)
    best, best_ratio = None, 0.0
    for n, t in order:
        for sent in [t["text"]] + re.split(r"(?<=[.?!])\s+", t["text"]):
            ratio = SequenceMatcher(None, q, _norm(sent).strip(" \"'.")).ratio()
            if ratio > best_ratio:
                best, best_ratio = _ev(sent.strip(), n, t), ratio
    return best if best_ratio >= 0.88 else None


def _ev(quote: str, line: int, turn: dict) -> dict:
    ev = {"quote": quote, "line": line, "role": turn.get("role", "unknown")}
    if turn.get("ts"):
        ev["ts"] = turn["ts"]
    return ev


def seconds(ts: str | None) -> int | None:
    """'01:09' or '1:02:03' as seconds."""
    if not ts:
        return None
    n = 0
    for part in ts.split(":"):
        n = n * 60 + int(part)
    return n


def _original_span(text: str, q_norm: str) -> str:
    """Returns the part of the original text that matches a normalised quote, keeping original capitals."""
    shown = text
    for a, b in (("“", '"'), ("”", '"'), ("‘", "'"), ("’", "'"), ("–", "-"), ("—", "-"), ("…", "...")):
        shown = shown.replace(a, b)
    m = re.search(r"\s+".join(re.escape(w) for w in q_norm.split()), shown, re.I)
    return m.group(0).strip() if m else text.strip()


def injection_lines(turns: list[dict]) -> list[int]:
    """Line numbers of turns that look like instructions aimed at the AI rather than conversation."""
    return [n for n, t in enumerate(turns, 1) if INJECTION_RE.search(t["text"])]


ACK_RE = re.compile(r"\b(sorry|apologi[sz]e|apologies|i understand|i can see (how|why)|that must|"
                    r"thank you for (your patience|letting|flagging|raising)|i appreciate)\b", re.I)
OWN_RE = re.compile(r"\b(i will|i'll|i’ll|let me|i am going to|i'm going to|i can do that|i have (raised|escalated|"
                    r"opened|refunded)|i've (raised|escalated|opened|refunded))\b", re.I)
OPEN_Q_RE = re.compile(r"\b(what|how|why|which|who|when|where|tell me|walk me|could you (describe|share|tell))\b", re.I)


def measures(turns: list[dict]) -> dict:
    """Plain counts taken from the text. Shown next to the model's scores so the reader can check them."""
    emp = [t for t in turns if t.get("role") == "employee"]
    cust = [t for t in turns if t.get("role") == "customer"]
    emp_words = sum(len(t["text"].split()) for t in emp)
    cust_words = sum(len(t["text"].split()) for t in cust)
    questions = [s for t in emp for s in re.split(r"(?<=[.?!])\s+", t["text"]) if s.strip().endswith("?")]
    return {
        "employee_turns": len(emp),
        "customer_turns": len(cust),
        "employee_questions": len(questions),
        "employee_open_questions": sum(1 for s in questions if OPEN_Q_RE.search(s)),
        "customer_questions": sum(t["text"].count("?") for t in cust),
        "employee_word_share": round(100 * emp_words / max(1, emp_words + cust_words)),
        "acknowledgement_phrases": sum(len(ACK_RE.findall(t["text"])) for t in emp),
        "ownership_phrases": sum(len(OWN_RE.findall(t["text"])) for t in emp),
    }
