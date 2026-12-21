"""A slow answer is never silent: a status line after a while, a plain note if it is very slow, then the answer."""
import asyncio
import importlib


class Ctx:
    def __init__(self):
        self.sent = []

    async def send(self, to, msg):
        self.sent.append((asyncio.get_running_loop().time(), msg))


def texts(ctx):
    return [c.text for _, m in ctx.sent for c in getattr(m, "content", []) if hasattr(c, "text")]


def test_status_and_slow_notice_then_the_answer(monkeypatch, tmp_path):
    monkeypatch.setenv("AGENT_SEED_PHRASE", "test seed phrase for the status check only")
    monkeypatch.setenv("COACH_DB_PATH", str(tmp_path / "s.db"))
    monkeypatch.setenv("STATUS_AFTER_SECONDS", "0.2")
    monkeypatch.setenv("SLOW_NOTICE_AFTER_SECONDS", "0.5")
    import agent as module
    module = importlib.reload(module)

    async def slow(seconds):
        await asyncio.sleep(seconds)
        return [{"text": "done", "card": None, "buttons": []}]

    async def run(seconds):
        ctx = Ctx()
        out = await module.answer_with_status(ctx, "someone", slow(seconds))
        return texts(ctx), out

    loop = asyncio.new_event_loop()        # kept open: the agent module and later tests use the current loop
    asyncio.set_event_loop(loop)
    go = loop.run_until_complete
    quick, out = go(run(0.05))
    assert quick == [] and out[0]["text"] == "done"                     # fast answers get no extra messages
    medium, _ = go(run(0.35))
    assert medium == ["⏳ Still working on it. Thanks for waiting."]
    slow_texts, out = go(run(0.8))
    assert len(slow_texts) == 2 and "taking longer than usual" in slow_texts[1] and out[0]["text"] == "done"
