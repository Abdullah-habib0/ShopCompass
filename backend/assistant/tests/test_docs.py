from fastapi.testclient import TestClient

from app.main import create_app


def test_swagger_ui_is_opt_in(monkeypatch):
    monkeypatch.delenv("ASSISTANT_ENABLE_DOCS", raising=False)
    assert TestClient(create_app()).get("/docs").status_code == 404

    monkeypatch.setenv("ASSISTANT_ENABLE_DOCS", "1")
    response = TestClient(create_app()).get("/docs")
    assert response.status_code == 200
    assert "Swagger UI" in response.text
