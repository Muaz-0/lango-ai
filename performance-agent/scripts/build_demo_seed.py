"""Builds coach/demo_seed.json: runs the REAL analysis engine once over the five fictional demo conversations, and the
real pattern search over them, so the demo workspace opens instantly and shows genuine engine output rather than
hand-written results.

    python scripts/build_demo_seed.py            # needs ASI1_API_KEY in .env; takes a few minutes
    python scripts/build_demo_seed.py --force    # rebuild everything, not only what is missing

Run it with --force after changing a demo transcript, a rubric or an analysis prompt. Progress is saved after every
step, so a failed run can simply be started again. Dates are stored as day offsets and turned into real dates when a
demo workspace is created."""
import json
import sys
import time
from datetime import timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv  # noqa: E402

load_dotenv(ROOT / ".env")

from coach import customers as cust  # noqa: E402
from coach import demo, demo_content as content, insights  # noqa: E402
from coach.analysis import analyze  # noqa: E402
from coach.llm import ChatClient, LLMError  # noqa: E402

today = cust.today()


def attempt(fn, what: str):
    for n in range(1, 4):
        try:
            return fn()
        except LLMError as e:
            print(f"{what}: attempt {n} failed ({e})", flush=True)
    sys.exit(f"{what}: gave up after three attempts. Start the script again to continue.")


def offsets() -> set[int]:
    """Every day offset the demo uses: conversations, emails, the meeting and the sources."""
    return ({c["days"] for c in content.CONVERSATIONS} | {e["days"] for e in content.EMAILS}
            | {m["days"] for m in content.MEETINGS} | {s["days"] for v in content.SOURCES.values() for s in v})


def write(data: dict) -> None:
    text = json.dumps(data, indent=1, ensure_ascii=False)
    for n in sorted(offsets(), key=abs, reverse=True):  # a date the model repeated becomes a day offset
        d = today + timedelta(days=n)
        text = text.replace(d.isoformat(), f"[[iso:{n}]]")
        text = text.replace(cust.nice_date(d.isoformat()), f"[[day:{n}]]")
    demo.SEED_FILE.write_text(text + "\n", encoding="utf-8")


def main() -> None:
    llm = ChatClient()
    if not llm.configured:
        sys.exit("ASI1_API_KEY is not set. Nothing was built.")
    force = "--force" in sys.argv
    data = {"calls": {}, "patterns": {}, "research": {}}
    if demo.SEED_FILE.exists() and not force:
        data = {**data, **demo.load_seed(today)}
    data.update(built_at=today.isoformat(), model=llm.model)
    done = []
    for conv in sorted(content.CONVERSATIONS, key=lambda c: c["days"]):
        turns = demo.conversation_turns(conv)
        previous = [c for c in done if c["department"] == conv["department"]]
        # Promises already made to this customer, numbered the way the app numbers them, so a promise made again
        # is linked to the first one instead of becoming a second task.
        earlier = [{"ref": f"{c['id']}#{i}", "text": m["what"]} for c in done
                   if cust.key_of(c["customer"]) == cust.key_of(conv["customer"])
                   for i, m in enumerate(c["analysis"]["commitments"]) if m["who"] == "employee" and not m.get("restates")]
        if conv["id"] not in data["calls"]:
            t0 = time.monotonic()
            analysis = attempt(lambda: analyze(llm, conv["department"], content.EMPLOYEE["name"], conv["customer"],
                                               turns, previous, earlier), conv["id"])
            data["calls"][conv["id"]] = {"analysis": analysis, "elapsed": round(time.monotonic() - t0, 1)}
            data["patterns"] = {}  # patterns and research depend on the analyses
            data["research"] = {}
            write(data)
            print(f"{conv['id']}: {data['calls'][conv['id']]['elapsed']} s, average {analysis['avg']}, "
                  f"{analysis['scored']} scored, {len(analysis['commitments'])} commitments", flush=True)
        else:
            print(f"{conv['id']}: kept", flush=True)
        done.append({"id": conv["id"], "created_at": demo._at(today, conv["days"], conv["time"]),
                     "customer": conv["customer"], "turns": turns, "department": conv["department"],
                     "employee": content.EMPLOYEE["name"], "kind": conv["kind"], "title": conv["title"],
                     "analysis": data["calls"][conv["id"]]["analysis"]})
    scopes = {"all": done}
    for c in content.CUSTOMERS:
        mine = [x for x in done if cust.key_of(x["customer"]) == c["key"]]
        if len(mine) >= 2:
            scopes[c["key"]] = mine
    for scope, calls in scopes.items():
        if scope in data["patterns"]:
            print(f"patterns {scope}: kept", flush=True)
            continue
        found = attempt(lambda: insights.find_patterns(llm, calls), f"patterns {scope}")
        data["patterns"][scope] = found
        write(data)
        print(f"patterns {scope}: {found['elapsed']} s, {len(found['repeated'])} repeated, "
              f"{len(found['seen_once'])} seen once, {len(found['objections'])} repeated objections", flush=True)
    write(data)
    # Research reports, made the way the app makes them, from a demo copy seeded with the analyses above.
    from coach.research import run as research_run  # noqa: E402
    from coach.store import Store  # noqa: E402
    import tempfile  # noqa: E402
    store, ws = Store(str(Path(tempfile.mkdtemp()) / "build.db")), demo.workspace("seed-builder")
    demo.seed(store, ws, today)
    for c in content.CUSTOMERS:
        if c["key"] in data["research"]:
            print(f"research {c['key']}: kept", flush=True)
            continue
        customer = store.get_record(ws, "customer", c["key"])
        calls = [x for x in store.list_calls(ws) if cust.key_of(x["customer"]) == c["key"]]
        report = attempt(lambda: research_run(llm, customer, calls, cust.emails_for(store, ws, customer),
                                              cust.product(store, ws)), f"research {c['key']}")
        data["research"][c["key"]] = {k: v for k, v in report.items() if k not in ("created_at", "sources")}
        write(data)
        print(f"research {c['key']}: {report['elapsed']} s, {len(report['facts'])} facts", flush=True)
    print(f"Wrote {demo.SEED_FILE.name}", flush=True)


if __name__ == "__main__":
    main()
