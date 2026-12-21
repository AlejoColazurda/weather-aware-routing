from trips import views


def test_address(client, monkeypatch):
    feature = {
        "properties": {
            "housenumber": "233",
            "street": "South Wacker Drive",
            "city": "Chicago",
        },
        "geometry": {"coordinates": [-87.636, 41.878]},
    }
    monkeypatch.setattr(views, "fetch", lambda *_: {"features": [feature]})
    result = client.get(
        "/api/v1/locations/search", {"q": "233 South Wacker Drive Chicago"}
    ).json()[0]
    assert result["label"] == "233 South Wacker Drive, Chicago"
    assert result["lat"] == 41.878
    assert result["lng"] == -87.636
