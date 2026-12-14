"""Offline schema export, no startup/lifespan or provider calls."""
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
api = root / "services" / "api"
if not (api / "app.py").is_file():
    raise SystemExit("Backend ainda não importado em services/api")
sys.path.insert(0, str(api))
from app import app
from cinema_direction import DirectionBoard
from production import Manifest, Request
out = root / "packages" / "contracts"
for name, schema in (("openapi-current.json", app.openapi()), ("direction-board.schema.json", DirectionBoard.model_json_schema()),
                     ("production-manifest.schema.json", Manifest.model_json_schema()), ("production-request.schema.json", Request.model_json_schema())):
    (out / name).write_text(json.dumps(schema, ensure_ascii=False, sort_keys=True, indent=2) + "\n", encoding="utf-8")

