from pathlib import Path

from psycopg.conninfo import conninfo_to_dict

from app.repositories.database import SERVICE_ROOT, resolve_certificate

HOST = "postgresql://user:secret@db.example.com:5432/postgres?sslmode=verify-full"


def test_service_root_is_the_assistant_folder():
    assert (SERVICE_ROOT / "pyproject.toml").is_file()
    assert (SERVICE_ROOT / "supabase-ca.crt").is_file()


def test_relative_certificate_resolves_from_service_folder(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    options = conninfo_to_dict(resolve_certificate(HOST + "&sslrootcert=./supabase-ca.crt"))
    assert Path(options["sslrootcert"]) == SERVICE_ROOT / "supabase-ca.crt"
    assert options["host"] == "db.example.com" and options["password"] == "secret"
    assert options["sslmode"] == "verify-full"


def test_absolute_system_or_missing_certificate_is_unchanged(tmp_path):
    absolute = str(tmp_path / "ca.crt")
    for url in (HOST, HOST + "&sslrootcert=system", f"{HOST}&sslrootcert={absolute}"):
        assert resolve_certificate(url) == url
