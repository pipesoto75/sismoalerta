"""Lambda de forma de onda en vivo (GET /onda)."""
import os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "infra", "lambdas"))


def test_onda_valida_y_devuelve_miniseed(monkeypatch):
    import importlib, base64, urllib.request
    onda = importlib.reload(importlib.import_module("onda"))
    assert onda.handler({"queryStringParameters": {"net": "CM", "sta": "URI;rm", "cha": "HHZ"}}, None)["statusCode"] == 400
    assert onda.handler({"queryStringParameters": {"net": "CM", "sta": "URI", "cha": "HHZZ"}}, None)["statusCode"] == 400
    pedidas = []

    class R:
        def __init__(self, url): pedidas.append(url)
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def read(self, n): return b"\x00" * 512
    monkeypatch.setattr(urllib.request, "urlopen", lambda req, timeout: R(req.full_url))
    r = onda.handler({"queryStringParameters": {"net": "cm", "sta": "uri", "cha": "HHZ", "segundos": "99999"}}, None)
    assert r["statusCode"] == 200 and r["isBase64Encoded"] and base64.b64decode(r["body"]) == b"\x00" * 512
    assert "net=CM" in pedidas[0] and "sta=URI" in pedidas[0] and "loc=%2A" in pedidas[0]
    onda.handler({"queryStringParameters": {"net": "CM", "sta": "URI", "cha": "HHZ", "segundos": "99999"}}, None)
    assert len(pedidas) == 1          # la segunda vez sale de la memoria
