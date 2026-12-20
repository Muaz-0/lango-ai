"""Customer research: where the sources come from, and the checks every statement must pass.

Three kinds of statement are kept apart all the way to the screen:
  1. public facts      - kept only with a quote found in the text of a source document;
  2. customer-stated   - kept only with a quote found in a saved conversation or email from that customer;
  3. hypotheses        - the coach's own ideas, always labelled as unconfirmed.
A statement that fails its check is dropped and counted. Nothing here writes a source, a URL or a date itself."""
from __future__ import annotations

import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from email.utils import parsedate_to_datetime

import httpx

from . import customers as cust
from . import prompts
from .analysis import _list, _s
from .llm import LLM, LLMError, ask_json
from .transcript import find_quote, numbered

STALE_DAYS = 365


class ResearchError(Exception):
    """Research could not be carried out. The message is safe to show."""


def published_date(value, today: date | None = None) -> str:
    """A search result's publication date as YYYY-MM-DD, or "" when it cannot be read with confidence.

    Search services state dates in several formats: ISO ("2024-11-20", "2024-11-20T10:30:00Z") and RFC 822
    ("Wed, 20 Nov 2024 10:30:00 GMT") both occur. A date we cannot parse, one in the future, or one before 1990
    is dropped: the report then says no publication date was found, which is better than printing a wrong one.
    """
    raw = str(value or "").strip()
    if not raw:
        return ""
    got = None
    try:
        got = datetime.fromisoformat(raw.replace("Z", "+00:00")).date()
    except ValueError:
        try:
            got = parsedate_to_datetime(raw).date()
        except (TypeError, ValueError, IndexError):
            return ""
    if got is None or got.year < 1990 or got > (today or cust.today()):
        return ""
    return got.isoformat()


# ---------- where sources come from ----------

class TavilySearch:
    """Live public web research through the Tavily Search API (https://docs.tavily.com). Optional: used only when
    TAVILY_API_KEY is set. Returns the pages' own text, address and publication date; nothing is filled in."""
    name = "Tavily web search"

    def __init__(self, api_key: str | None = None, timeout: float = 40.0):
        self.api_key = api_key if api_key is not None else os.getenv("TAVILY_API_KEY", "")
        self.timeout = timeout

    @property
    def configured(self) -> bool:
        return bool(self.api_key)

    def _query(self, query: str, topic: str) -> list[dict]:
        try:
            r = httpx.post("https://api.tavily.com/search", timeout=self.timeout,
                           headers={"Authorization": f"Bearer {self.api_key}"},
                           json={"query": query, "topic": topic, "search_depth": "advanced", "max_results": 5,
                                 "include_raw_content": True})
        except httpx.HTTPError as e:
            raise ResearchError(f"The web research service could not be reached ({type(e).__name__}).") from e
        if r.status_code in (401, 403):
            raise ResearchError("The web research service rejected the key (TAVILY_API_KEY).")
        if r.status_code >= 400:
            raise ResearchError(f"The web research service returned HTTP {r.status_code}.")
        try:
            return [x for x in r.json().get("results", []) if isinstance(x, dict)]
        except ValueError as e:
            raise ResearchError("The web research service returned an unreadable answer.") from e

    def search(self, company: str, hint: str = "") -> list[dict]:
        seen, out = set(), []
        for topic in ("general", "news"):
            for x in self._query(f'"{company}" {hint}'.strip(), topic):
                url = str(x.get("url") or "")
                text = re.sub(r"\s+", " ", str(x.get("raw_content") or x.get("content") or "")).strip()
                # Keep a page only if it has real text and names the company: a page about another company with
                # a similar name must not be attributed to this customer.
                if not url.startswith("http") or url in seen or len(text) < 200 or company.lower() not in text.lower():
                    continue
                seen.add(url)
                out.append({"title": str(x.get("title") or url)[:160], "url": url, "kind": "Web page",
                            "publisher": re.sub(r"^www\.", "", url.split("/")[2]),
                            "published": published_date(x.get("published_date")),
                            "text": text[:6000]})
        for n, src in enumerate(out[:6], 1):
            src["id"] = f"S{n}"
        return out[:6]


def live_provider() -> TavilySearch:
    return TavilySearch()


def gather_sources(customer: dict, provider=None) -> tuple[list[dict], str]:
    """Returns (sources, mode). mode: 'simulated' (demo documents saved with the customer), 'live' (fetched now from
    the public web) or 'none' (nothing available: the report will say so)."""
    if customer.get("demo"):
        return list(customer.get("sources") or []), "simulated"
    provider = provider or live_provider()
    if not provider.configured or not customer.get("company"):
        return [], "none"
    return provider.search(customer["company"]), "live"


# ---------- checking statements ----------

def _sentences(text: str) -> list[dict]:
    return [{"text": text}] + [{"text": s} for s in re.split(r"(?<=[.?!\"”])\s+", text) if len(s) > 12]


def _in_source(quote, sources: dict[str, dict], sid) -> dict | None:
    src = sources.get(str(sid or "").strip().upper())
    if not src:
        return None
    ev = find_quote(quote, _sentences(src["text"]))
    return {"source": src["id"], "quote": ev["quote"]} if ev else None


def clean_facts(raw: dict, sources: list[dict]) -> tuple[dict, list[dict], int]:
    """Keeps a public fact only when its quote is in the named source. Returns (facts, conflicts, dropped)."""
    by_id = {s["id"]: s for s in sources}
    facts, dropped = {}, 0
    for section in ("overview", "industry", "developments", "challenges"):
        facts[section] = []
        for it in _list(raw.get(section), 5):
            text, ev = _s(it.get("fact"), 260), _in_source(it.get("quote"), by_id, it.get("source"))
            if not text or not ev:
                dropped += 1 if text else 0
                continue
            also = [x for x in (_in_source(a.get("quote"), by_id, a.get("source")) for a in _list(it.get("also"), 3))
                    if x and x["source"] != ev["source"]]
            facts[section].append({"fact": text, "ev": ev, "also": also})
        facts[section] = facts[section][:3]
    conflicts = []
    for it in _list(raw.get("conflicts"), 3):
        a = _in_source((it.get("a") or {}).get("quote"), by_id, (it.get("a") or {}).get("source")) \
            if isinstance(it.get("a"), dict) else None
        b = _in_source((it.get("b") or {}).get("quote"), by_id, (it.get("b") or {}).get("source")) \
            if isinstance(it.get("b"), dict) else None
        if a and b and a["source"] != b["source"] and _s(it.get("about"), 160):
            conflicts.append({"about": _s(it.get("about"), 160), "a": a, "b": b})
    return facts, conflicts, dropped


def _said_by_customer(quote, ref, calls: list[dict], emails: list[dict], customer: dict) -> dict | None:
    """Finds a quote in what the customer said: a customer line of a saved conversation, or an email they sent."""
    ref = str(ref or "").strip().upper()
    ordered = sorted(calls, key=lambda c: c["id"] != ref)
    for c in ordered:
        ev = find_quote(quote, c["turns"], "customer")
        if ev and ev["role"] == "customer":
            return {**ev, "call": c["id"], "at": c["created_at"]}
    for e in sorted(emails, key=lambda e: e["id"].upper() != ref):
        if cust.key_of(e["from"]) != customer["key"]:
            continue
        ev = find_quote(quote, _sentences(e["body"]))
        if ev:
            return {"quote": ev["quote"], "email": e["id"], "at": e["at"], "subject": e["subject"]}
    return None


def clean_strategy(raw: dict, calls: list[dict], emails: list[dict], customer: dict, product: dict | None) -> dict:
    caps = {c["id"]: c for c in (product or {}).get("capabilities", [])}
    limits = {x["id"]: x for x in (product or {}).get("limitations", [])}
    out = {"stated_needs": [], "objections": [], "hypotheses": [], "product_fit": [], "gaps": [], "dropped": 0}
    for name, field in (("stated_needs", "need"), ("objections", "objection")):
        for it in _list(raw.get(name), 6):
            text, ev = _s(it.get(field), 220), _said_by_customer(it.get("quote"), it.get("ref"), calls, emails,
                                                                 customer)
            if text and ev:
                out[name].append({"text": text, "ev": ev})
            elif text:
                out["dropped"] += 1
        out[name] = out[name][:4]
    for it in _list(raw.get("hypotheses"), 4):
        if _s(it.get("hypothesis")):
            out["hypotheses"].append({"text": _s(it.get("hypothesis"), 220), "based_on": _s(it.get("based_on"), 200),
                                      "ask": _s(it.get("confirm_by_asking"), 220)})
    for it in _list(raw.get("product_fit"), 5):
        cap = caps.get(str(it.get("capability") or "").strip().upper())
        if not cap or not _s(it.get("need")):
            out["dropped"] += 1 if _s(it.get("need")) else 0  # a capability that is not in the product profile
            continue
        out["product_fit"].append({"need": _s(it.get("need"), 200), "cap": cap["id"], "cap_name": cap["name"],
                                   "why": _s(it.get("why"), 240), "show": _s(it.get("show"), 220)})
    for it in _list(raw.get("gaps"), 4):
        if _s(it.get("need")):
            lim = limits.get(str(it.get("limitation") or "").strip().upper())
            out["gaps"].append({"need": _s(it.get("need"), 200), "limit": lim["text"] if lim else "",
                                "handle": _s(it.get("handle"), 240)})
    out["strategy"] = _s(raw.get("strategy"), 700)
    out["questions"] = [_s(x, 220) for x in (raw.get("questions") or []) if _s(x)][:5] \
        if isinstance(raw.get("questions"), list) else []
    out["demo"] = [_s(x, 220) for x in (raw.get("demo") or []) if _s(x)][:3] \
        if isinstance(raw.get("demo"), list) else []
    out["next_action"] = _s(raw.get("next_action"), 260)
    return out


# ---------- what the model is given ----------

def product_block(product: dict | None) -> str:
    if not product:
        return "<product>No product knowledge has been provided. Do not describe any product capability.</product>"
    if product.get("text"):  # a profile the user wrote in their own words
        return f"<product name=\"{product.get('name', 'the product')}\">\n{product['text']}\n</product>"
    lines = [f"Product: {product['name']} by {product['company']}. {product['description']}", "Capabilities:"]
    lines += [f"- {c['id']} {c['name']} ({c['plan']}): {c['text']}" for c in product["capabilities"]]
    lines += ["Integrations: " + "; ".join(product["integrations"]), "Limitations:"]
    lines += [f"- {x['id']}: {x['text']}" for x in product["limitations"]]
    lines += ["Prices and discount rules: " + " ".join(product["pricing"]), "Documented results:"]
    lines += [f"- {b['id']}: {b['text']} ({b['source']})" for b in product["benefits"]]
    return "<product>\n" + "\n".join(lines) + "\n</product>"


def history_block(customer: dict, calls: list[dict], emails: list[dict], limit: int = 2200) -> str:
    parts = []
    for c in calls:
        parts.append(f'<conversation id="{c["id"]}" date="{c["created_at"][:10]}" type="{c.get("kind", "call")}">\n'
                     f'{numbered(c["turns"], c["employee"], c["customer"])[:limit]}\n</conversation>')
    for e in emails:
        parts.append(f'<email id="{e["id"]}" date="{e["at"][:10]}" from="{e["from"]}" to="{e["to"]}" '
                     f'subject="{e["subject"]}">\n{e["body"][:1200]}\n</email>')
    return "\n".join(parts) or "(no saved conversations or emails with this customer)"


def sources_block(sources: list[dict]) -> str:
    return "\n".join(f'<document id="{s["id"]}" title="{s["title"]}" publisher="{s["publisher"]}" '
                     f'published="{s.get("published") or "not stated"}">\n{s["text"]}\n</document>' for s in sources)


# ---------- the research run ----------

def run(llm: LLM, customer: dict, calls: list[dict], emails: list[dict], product: dict | None,
        provider=None, now: date | None = None) -> dict:
    """Gathers sources, asks the model for facts and a strategy side by side, and checks both answers."""
    now = now or cust.today()
    t0 = time.monotonic()
    sources, mode = gather_sources(customer, provider)
    who = (f"Customer: {customer['name']}" + (f", {customer['role']}" if customer.get("role") else "")
           + (f" at {customer['company']}" if customer.get("company") else "") + ".")
    history = history_block(customer, calls, emails)
    docs = sources_block(sources)
    with ThreadPoolExecutor(max_workers=2) as pool:
        f_facts = pool.submit(ask_json, llm, prompts.FACTS_SYSTEM.format(), f"{who}\n\n{docs}", max_tokens=3000,
                              temperature=0.1) if sources else None
        f_strat = pool.submit(ask_json, llm, prompts.STRATEGY_SYSTEM.format(rules=prompts.RULES),
                              f"{who}\n\nWhat the customer said (conversations and emails):\n{history}\n\n"
                              f"Source documents about the company:\n{docs or '(none available)'}\n\n"
                              f"{product_block(product)}", max_tokens=3500, temperature=0.3)
        raw_strat = f_strat.result()
        try:
            raw_facts = f_facts.result() if f_facts else {}
        except LLMError:
            raw_facts = None
    facts, conflicts, dropped = clean_facts(raw_facts or {}, sources)
    strategy = clean_strategy(raw_strat, calls, emails, customer, product)
    for s in sources:
        s["stale"] = bool(s.get("published")) and (now - cust.day_of(s["published"])).days > STALE_DAYS
    return {"customer": customer["key"], "name": customer["name"], "company": customer.get("company", ""),
            "mode": mode, "sources": [{k: v for k, v in s.items() if k != "text"} for s in sources],
            "facts": facts, "facts_failed": raw_facts is None, "conflicts": conflicts,
            "dropped": dropped + strategy.pop("dropped"), **strategy,
            "has_product": bool(product), "n_calls": len(calls), "n_emails": len(emails),
            "provider": getattr(provider or live_provider(), "name", "") if mode == "live" else "",
            "created_at": cust.datetime.now(cust.timezone.utc).isoformat(timespec="seconds"),
            "elapsed": round(time.monotonic() - t0, 1)}
