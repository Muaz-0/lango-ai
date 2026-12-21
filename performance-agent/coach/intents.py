"""Which action a one-line message asks for. Plain patterns first, so the same words always do the same thing; the
model is asked only when no pattern matches (see CoachService._ask_router)."""
from __future__ import annotations

import re

_P = r"^(?:please |can you |could you |i want to |i'd like to |let's |lets |ok |okay )*"

# Checked in this order. The first match wins.
_RULES: tuple[tuple[str, str], ...] = (
    ("reset_demo", _P + r"(?:reset|restart|clear|rebuild) (?:my |the )?demo(?: workspace| data)?$"),
    ("outside", r"\binterviews?\b|\bvocabulary\b|\benglish\b|\bnatural (?:expressions?|phrases?)\b|"
                r"\bpronunciation\b|\bgrammar\b|\baccent\b"),
    ("guide", _P + r"(?:start |begin |run |show )?(?:the |a |me )?(?:guided demo|guided tour|tour|walk-?through)$|"
              r"^guide me$|^(?:see|show me|show) how (?:it|this|lango) works$|^how does (?:it|this|lango) work$"),
    ("demo", _P + r"(?:start |open |try |use |show |go to |back to |enter |load )?(?:the |my )?demo"
                  r"(?: workspace| mode| data)?$"),
    ("own", _P + r"(?:open |use |go to |switch to |show )?my (?:own )?(?:workspace|data)$|"
            r"^(?:exit|leave|quit|close) (?:the |my )?demo(?: workspace)?$"),
    ("approve", r"^approve (?:draft )?(d-[0-9a-f]{4})$"),
    ("set_email", r"^(?:the )?e-?mail (?:for|of) .{1,40}?:?\s*[\w.+-]+@[\w-]+(?:\.[\w-]+)+$|"
                  r"^.{1,40}'s e-?mail (?:is|:)\s*[\w.+-]+@[\w-]+(?:\.[\w-]+)+$"),
    ("send_email", r"^(?:send|email)\s+(?:draft\s+)?d-[0-9a-f]{4}$|^send (?:the |my |a )?(?:follow-?up|e-?mail|draft)"
                   r"(?: e-?mail| draft)?(?: to [\w .'-]{1,40})?$"),
    ("inbox", r"\b(?:check|show|read|open|see)\b.{0,20}\b(?:e-?mails?|inbox|mail|gmail)\b|^(?:my )?(?:inbox|e-?mails)$|"
              r"\bwhat did .{1,40} (?:e-?mail|write to) me\b|\be-?mails? (?:from|with) [A-Za-z]"),
    ("connect_calendar", _P + r"(?:connect|link|add|set up) (?:my |a |the )?(?:google|gmail|e-?mail|mail|inbox)\b|"
                         + _P + r"(?:connect|link|add|set up) (?:my |a |the )?(?:google )?calendar\b|"
                         r"^(?:google )?calendar (?:connect|setup|set up)$"),
    ("disconnect_calendar", _P + r"(?:disconnect|unlink|remove) (?:my |the )?(?:google|gmail|e-?mail|calendar)\b"),
    ("timezone", r"^(?:set |change |what is |what's )?(?:my )?time ?zone\b"),
    ("brief", r"^(?:show |open |give me )?(?:my |the |today'?s |daily |business )*(?:day|brief|briefing|overview|"
              r"business brief|command cent(?:er|re)|today|agenda)$|^what(?:'s| is) (?:on )?(?:for )?(?:my day|today)\b|"
              r"^what needs (?:my attention|me|attention)\b|^(?:good )?morning brief$|^plan my day$"),
    ("schedule", _P + r"(?:schedule|book|set up|arrange|organi[sz]e|put|add) (?:a |an |the |another |my )?(?:new )?"
                 r"(?:follow-?up |next |short |quick |\d+[- ]?min(?:ute)?s? )?(?:meeting|call|demo|session|catch-?up|follow-?up)\b|"
                 r"^(?:schedule|book) (?:a |an |time |something )?(?:with|for)\b"),
    ("reschedule", _P + r"(?:reschedule|re-schedule|postpone|push back|push|move|shift)\b.{0,60}\b(?:meeting|call|"
                   r"demo|event|session)\b|^(?:reschedule|move event)\b"),
    ("cancel_meeting", _P + r"(?:cancel|call off)\b(?!.*\bc-[0-9a-f]{4}\b).{0,50}\b(?:meeting|call|demo|event|session)\b|"
                       + _P + r"(?:delete|remove)\b.{0,50}\b(?:meeting|event)\b|"
                       r"^cancel event\b"),
    ("availability", r"\bwhen am i (?:free|available)\b|\b(?:free|open|available) (?:slots?|time|times)\b|"
                     r"\bmy availability\b|\bam i (?:free|available|busy)\b|\bfind (?:me )?(?:a )?(?:free )?(?:time|slot)\b"),
    ("timeline", r"\bwhat happened with\b|\b(?:history|timeline) (?:with|of|for)\b|^tell me about\b|"
                 r"\bwhere (?:are we|do we stand|do things stand|things stand) with\b|\bcatch me up on\b|"
                 r"\b(?:an )?update on\b|\btimeline\b"),
    ("promises", r"\bwhat did i promise\b.{0,8}\w|\bwhat (?:are|am) (?:we|i) waiting (?:for|on)\b|"
                 r"\bpromises? (?:to|with|for|from) [A-Z]|\bwhat (?:does|do) .{1,40} owe\b|"
                 r"\bwhat did (?!i\b).{1,40} promise\b"),
    ("note", r"^(?:please )?(?:add |save |make |write )?(?:a )?note\b"),
    ("task", _P + r"(?:add|create|make|save) (?:a |an )?(?:new )?(?:follow-?up )?(?:task|reminder|to-?do)\b|"
             r"^remind me to\b"),
    ("set_product", r"^product\s*:"),
    ("week", _P + r"(?:analy[sz]e|review|summari[sz]e|show|check) (?:me )?my week\b|^how was my week$|"
             r"^(?:my )?week(?:ly)?(?: review| summary| report)?$"),
    ("research", _P + r"(?:refresh |redo |rerun |update |run |full |show (?:the )?full )?research\b|\bwhat does .{1,60} need\b|"
                 r"\bhow (?:can|could|does|would) (?:our|my|the) product help\b|\bstrategy for\b|"
                 r"\b(?:customer )?intelligence report\b|\bcustomer intelligence\b"),
    ("report", _P + r"(?:send |give |make |create |get |show |download )?(?:me )?(?:my |a |the )?(?:full )?"
               r"(?:performance |progress |coaching )?(?:report|pdf)$|\bperformance report\b|\b(?:as |in )?a pdf\b"),
    ("next_week", _P + r"(?:prepare|prep|get) (?:me )?(?:for )?(?:all )?(?:of )?my customers\b|"
                  r"\bcustomers for next week$"),
    ("prepare", _P + r"(?:prepare|prep|brief)\b|\bmeeting brief\b|^full brief\b"),
    ("train", _P + r"(?:train|coach|rehearse|role-?play|simulate)\b|"
              r"^practi[cs]e (?:with|for|handling|my|a|an|the|on)\b"),
    ("hear", _P + r"(?:hear|listen to|play|replay)\b"),
    ("meetings", r"^(?:show|list|view|open|check|see|get)?\s*(?:me )?(?:all )?(?:of )?(?:my |our |the )?(?:today'?s |"
                 r"tomorrow'?s |upcoming |next |past |previous |recent |this week'?s |next week'?s )?"
                 r"(?:meetings?|calendar|schedule(?! (?:a|an|the|another|my|time|something|with|for)\b)|appointments?|events?)\b|"
                 r"\bmeetings? (?:today|tomorrow|this week|"
                 r"next week|this month|with)\b|\bwhat(?:'s| is) (?:on )?my (?:calendar|schedule)\b|"
                 r"\bdo i have (?:any )?(?:meetings?|calls?)\b|^(?:what|when) is my next (?:meeting|call)\b|"
                 r"\bmeetings? (?:that )?(?:need|needing) (?:prep|preparation)\b|\bwho am i meeting\b|"
                 r"\bwhat (?:meetings|calls)\b|\b(?:meetings|calls) do i have\b"),
    ("dna", r"\bcommunication dna\b|^(?:show )?(?:my )?dna$|\bmy (?:biggest |main |top )?(?:weakness(?:es)?|"
            r"strengths?)\b|\bmy progress\b|\b(?:improvement|practice|coaching|training) plan\b|"
            r"\bmy (?:speaking |communication |overall )?performance\b|\bhow am i (?:doing|performing)\b|"
            r"\bhow (?:my|i) .{0,40}\bimprov(?:ed|ing)\b|\bhave i improved\b"),
    ("missed", r"\b(?:missed|broken|forgotten|overdue|unkept) (?:commitments?|promises?)\b|\bwhat did i promise\b|"
               r"^(?:show |find )?(?:my )?commitments$"),
    ("drafts", _P + r"(?:create|write|draft|generate|make|show|prepare)\b.{0,30}\b(?:drafts?|emails?)\b|^(?:my )?drafts?$"),
    ("followups", r"\bfollow[- ]?ups?\b"),
    ("analyze_calls", _P + r"analy[sz]e (?:all )?(?:of )?(?:my|our)\b.{0,30}\b(?:calls?|meetings?|conversations?)\b|"
                      r"\b(?:what|which) mistakes\b|\b(?:repeated|recurring|common) (?:communication |speaking )?mistakes\b|"
                      r"^(?:show |find )?my mistakes$|\breview my (?:calls|meetings|conversations)\b"),
    ("customers", r"^(?:show |list )?(?:my |all )?customers$|^who are my customers$"),
    ("product", r"^(?:show |open )?(?:my |our |the )?product(?: knowledge| profile| info)?$|^what do (?:we|i) sell$"),
    ("integrations", r"^(?:show )?(?:my |the )?(?:integrations?|connections?)$|\bwhat is connected\b|^connect\b"),
    ("analyze_sample", _P + r"(?:analy[sz]e|try|run|score|review) (?:a |the |your )?sample(?: sales)?(?: call| transcript)?$"),
    ("sample", _P + r"(?:show |give |send |see )?(?:me )?(?:a |the |an )?(?:sample|example)(?: sales)?(?: call| transcript)?$|"
               r"\bwhat (?:transcript|call|text) (?:should|do|can) i (?:send|paste|use)\b|\bhow do i (?:send|paste) a (?:call|transcript)\b"),
)
RULES = tuple((name, re.compile(rx, re.I)) for name, rx in _RULES)
ROUTABLE = {"inbox", "send_email", "report", "brief", "meetings", "availability", "schedule", "reschedule", "cancel_meeting", "timeline", "promises",
            "note", "task", "connect_calendar", "analyze_calls", "week", "research", "prepare", "train", "hear", "dna", "missed", "followups", "drafts",
            "customers", "product", "integrations", "menu"}
SLOW = {"research": "Researching and checking every statement against its source. This takes about a minute.",
        "prepare": "Building your meeting brief from the customer's history. This takes under a minute.",
        "drafts": "Writing follow-up drafts from your open promises. This takes under a minute."}


def detect(text: str) -> tuple[str, re.Match] | None:
    """(intent, match) for a one-line message, or None."""
    line = " ".join((text or "").split()).strip(" .!?`*\"'")
    if not line or len(line) > 200 or "\n" in (text or "").strip():
        return None
    for name, rx in RULES:
        m = rx.search(line)
        if m:
            return name, m
    return None


def dna_mode(text: str) -> str:
    low = text.lower()
    return ("plan" if "plan" in low else "progress" if "progress" in low or "improved" in low or "improving" in low
            else "weak" if "weakness" in low else "dna")


_VERBS = re.compile(r"^(?:please |can you |could you )*(?:show|find|manage|create|write|analy[sz]e|research|refresh|"
                    r"prepare|train|hear|play|replay|build|reset|start|open|approve|practi[cs]e my|practi[cs]e handling|"
                    r"menu|demo|customers|product|integrations|drafts)\b", re.I)


def is_command(text: str) -> bool:
    """A stricter test for use during a practice, where almost everything typed is meant for the customer: the
    line must be short, start with a command word and match an action."""
    line = " ".join((text or "").split())
    return len(line.split()) <= 9 and bool(_VERBS.match(line)) and detect(line) is not None


# ASI:One forwards what the person typed, @-mention included: "@lango-performance-coach employees",
# "@agent1qv4m...ydhste Analyze my calls", "Hey @lango-coach, research Jordan".
_SELF_MENTION = re.compile(r"(?<![\w.])@(?:agent1[0-9a-z]{20,}|lango[\w.-]*)[,:;!.]?", re.I)
_LEAD_MENTION = re.compile(r"^\s*(?:@[\w.-]+[,:;]?\s+)+")
_LEAD_GREETING = re.compile(r"^\s*(?:hey|hi|hello|ok|okay)\s*[,:;!.-]*\s+(?=\S)", re.I)


def strip_mentions(text: str) -> str:
    """The message without @-mentions of this agent (anywhere) or any @-mention at its start. A greeting left in
    front of a command ("Hey @lango-coach, analyze my calls") goes too. A message that is only a greeting or only a
    mention keeps its greeting, or becomes "hi"."""
    raw = text or ""
    if "@" not in raw:
        return raw
    out = _SELF_MENTION.sub(" ", raw)
    out = _LEAD_MENTION.sub("", out)
    lines = out.split("\n")
    lines[0] = " ".join(lines[0].split())
    out = "\n".join(lines).strip()
    if not out:
        return "hi"
    if "\n" not in out and _LEAD_GREETING.match(out) and _SELF_MENTION.search(raw):
        out = _LEAD_GREETING.sub("", out, count=1).strip()
    return out
