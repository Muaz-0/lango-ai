"""The two evaluation rubrics. Sales and Customer Service are scored on different criteria, on purpose."""
from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Criterion:
    key: str
    label: str
    what: str   # what is being judged
    low: str    # what a 1 looks like
    high: str   # what a 5 looks like
    drill: str  # a default practice exercise, used when the model gives none and in the team plan


SALES = (
    Criterion("discovery", "Discovery",
              "Explores the customer's situation, goals and current process before presenting anything.",
              "Starts pitching without asking about the customer's situation.",
              "Asks open questions that uncover the situation, its impact and the customer's priorities.",
              "Open the next call with three open questions about the customer's current process before "
              "mentioning the product."),
    Criterion("qualification", "Qualification",
              "Establishes fit: budget, who decides, timeline, and how a decision will be made.",
              "No attempt to learn budget, decision makers, timeline or decision process.",
              "Confirms budget range, decision makers, timeline and the decision process.",
              "Before any price talk, ask who else is involved in the decision and what their timeline is."),
    Criterion("questions", "Asking relevant questions",
              "Asks questions that follow from what the customer just said.",
              "Asks no questions, or questions unrelated to what the customer said.",
              "Asks specific follow-up questions that build on the customer's own words.",
              "After each customer statement, ask one follow-up question that uses a word the customer used."),
    Criterion("listening", "Active listening",
              "Shows in words that the customer was heard: reflects, summarises, answers the actual question.",
              "Answers a different question than the one asked, or ignores what the customer said.",
              "Reflects the customer's words back and answers exactly what was asked.",
              "Restate the customer's point in one sentence before you answer it."),
    Criterion("pain_points", "Understanding customer pain points",
              "Identifies the specific problem and confirms why it matters to the customer.",
              "Never names or explores the customer's stated problem.",
              "Names the problem in the customer's terms and confirms its cost or impact.",
              "When a customer names a problem, ask what it costs them today and how they measure it."),
    Criterion("value", "Explaining value",
              "Connects what is offered to the customer's stated problem and outcome, not a feature list.",
              "Lists features with no link to the customer's problem.",
              "Explains one or two capabilities as outcomes for this customer's stated problem.",
              "Describe one capability as: your problem, what changes, the result you would see."),
    Criterion("solution_fit", "Relevance of the proposed solution",
              "Proposes something that fits this customer's situation and existing setup.",
              "Generic proposal that does not address the customer's situation or existing tools.",
              "Tailors the proposal to the customer's workflow and explains how it fits.",
              "Answer the 'how would this fit with what we have' question with specifics, or say what you "
              "need to find out first."),
    Criterion("objections", "Objection handling",
              "Acknowledges a concern, explores what is behind it, and answers it.",
              "Ignores the concern, gives in immediately, or changes the subject.",
              "Acknowledges, asks what is behind the concern, answers it and checks it is settled.",
              "For each objection: acknowledge it, ask one question about it, answer, then check."),
    Criterion("pricing", "Negotiation and pricing",
              "Presents price in terms of value and negotiates with discipline.",
              "Apologises for the price or discounts before any value is established.",
              "Anchors price to value, discounts only in exchange for something, with a reason.",
              "State the price once, plainly, tied to the outcome it buys. Offer no discount unless asked twice."),
    Criterion("next_steps", "Next steps and closing",
              "Ends with a specific, agreed next step: who, what and when.",
              "Ends with no agreed next step, or a vague 'I'll send some information'.",
              "Agrees a dated next step with named people and confirms it.",
              "End every call by proposing a specific date, the people needed and the goal of the next meeting."),
)

SERVICE = (
    Criterion("listening", "Active listening",
              "Shows in words that the customer was heard and does not make them repeat themselves.",
              "Suggests steps the customer already said they tried, or ignores what was said.",
              "Reflects the issue back accurately and builds on what the customer already did.",
              "Before giving any instruction, restate the issue and what the customer has already tried."),
    Criterion("acknowledgement", "Acknowledging customer concerns",
              "Uses language that recognises the problem and its inconvenience.",
              "No acknowledgement or apology at any point.",
              "Acknowledges the specific problem and its inconvenience in plain, sincere words.",
              "Open your reply with one sentence that names the customer's problem and apologises for it."),
    Criterion("understanding", "Understanding the customer's issue",
              "Responds to the actual problem the customer described.",
              "Treats the issue as a different problem than the one described.",
              "States the actual problem correctly and confirms it with the customer.",
              "Say the problem back in one sentence and ask 'Have I understood that correctly?'"),
    Criterion("diagnosis", "Diagnosis and relevant questions",
              "Asks the questions needed to locate the cause before advising.",
              "Asks no diagnostic questions.",
              "Asks targeted questions (dates, amounts, account details) that narrow down the cause.",
              "Ask at least two fact-finding questions before proposing any fix."),
    Criterion("accuracy", "Accuracy of information",
              "Gives information consistent with the facts in the conversation. Company policy cannot be "
              "verified from a transcript, so score only what the transcript itself shows.",
              "Advice contradicts facts the customer already gave.",
              "Everything said is consistent with the stated facts and nothing is guessed.",
              "When you are not sure, say what you will check instead of guessing."),
    Criterion("clarity", "Clarity of communication",
              "Explains clearly what will happen, who will do it and when.",
              "Vague statements: 'someone should get back to you'.",
              "Plain, specific statements of who does what by when.",
              "Replace 'should' and 'someone' with a name, an action and a time."),
    Criterion("ownership", "Ownership and responsibility",
              "Takes responsibility for getting the issue handled instead of sending the customer elsewhere.",
              "Tells the customer to contact another team or start again.",
              "Says 'I will' and stays responsible until the issue is handed over properly.",
              "Use 'I will' at least twice: once for the action, once for when you will update the customer."),
    Criterion("de_escalation", "De-escalation",
              "Responds in a way that lowers friction when the customer signals rising frustration in their words.",
              "Responses add effort for a customer who has said they already tried or already contacted support.",
              "Recognises the repeated effort, apologises and removes steps for the customer.",
              "When a customer says 'I already did that', apologise for the repeat and take the next step yourself."),
    Criterion("escalation", "Appropriate escalation",
              "Escalates to the right team in the right way: warm handover, with context.",
              "Tells the customer to contact the other team themselves or open another ticket.",
              "Escalates on the customer's behalf with the details and a reference, and says what happens next.",
              "Practise a warm handover: 'I am raising this with billing now, with your two charge dates.'"),
    Criterion("resolution", "Resolution quality and next steps",
              "Resolves the issue or leaves the customer with a concrete, owned next step and timeframe.",
              "Call ends with the issue open and no owned next step.",
              "Issue resolved, or a specific owned next step with a timeframe and a reference.",
              "End every contact by stating what happens next, who does it and by when."),
)

DEPARTMENTS = {
    "sales": {
        "label": "Sales",
        "criteria": SALES,
        "areas": (("objection_handling", "Objection handling"), ("value_explanation", "Explaining value"),
                  ("pricing_conversation", "Pricing conversation"), ("closing", "Closing and next steps")),
        "call_type": "sales",
    },
    "service": {
        "label": "Customer Service",
        "criteria": SERVICE,
        "areas": (("acknowledgement", "Acknowledging the customer"), ("ownership", "Taking ownership"),
                  ("diagnosis", "Diagnosing the issue"), ("resolution", "Resolution and next steps")),
        "call_type": "customer service",
    },
}


def criteria(dept: str) -> tuple[Criterion, ...]:
    return DEPARTMENTS[dept]["criteria"]


def criterion(dept: str, key: str) -> Criterion | None:
    return next((c for c in criteria(dept) if c.key == key), None)


def dept_label(dept: str) -> str:
    return DEPARTMENTS[dept]["label"]


def resolve_key(dept: str, value: str) -> str | None:
    """Maps a model-supplied criterion (key or label, loosely written) to a real key."""
    v = re.sub(r"[^a-z]+", "_", str(value or "").lower()).strip("_")
    if not v:
        return None
    for c in criteria(dept):
        if v == c.key or v == re.sub(r"[^a-z]+", "_", c.label.lower()).strip("_"):
            return c.key
    for c in criteria(dept):
        lab = re.sub(r"[^a-z]+", "_", c.label.lower()).strip("_")
        if v in lab or lab in v or c.key in v:
            return c.key
    return None


def parse_department(text: str) -> str | None:
    """Reads 'sales' or 'customer service' from a short answer or command. Not for transcripts."""
    t = str(text or "").lower()
    if re.search(r"\b(customer[\s-]*(service|support|care|success)|support|service|help\s*desk|cs)\b", t):
        return "service"
    if re.search(r"\bsales?\b", t):
        return "sales"
    return None
