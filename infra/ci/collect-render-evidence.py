"""Only for the isolated CI fixture; never export a real user board or ledger."""
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import shutil

assert os.environ.get("GITHUB_ACTIONS")=="true"
root=Path(os.environ["AVC_RENDER_ROOT"]).resolve()
assert root==Path(os.environ["RUNNER_TEMP"]).resolve()/"avc-render"
out=Path("native-evidence")
out.mkdir(exist_ok=True)
db=root/"tasks.sqlite3"
if not db.exists():
    (out/"render-ledger.json").write_text(json.dumps({"available":False,"reason":"ledger_missing"}))
    raise SystemExit(0)
with sqlite3.connect(db.as_uri()+"?mode=ro",uri=True,timeout=5) as connection:
    connection.row_factory=sqlite3.Row
    cols={row[1] for row in connection.execute("PRAGMA table_info(tasks)")}
    extra="".join(","+name for name in ("phase","processed_frames","planned_frames","started","finished") if name in cols)
    rows=connection.execute("SELECT id,profile,state,frames,total,attempts,created,updated,error,bytes,digest,board"+extra+" FROM tasks ORDER BY created").fetchall()
    records=[]
    for row in rows:
        records.append({k:row[k] for k in row.keys() if k!="board"})
    (out/"render-ledger.json").write_text(json.dumps(records,indent=2))
    if len(rows)==1:
        row=rows[0]
        board=json.loads(row["board"])
        lines=[shot["line"] for scene in board["scenes"] for shot in scene["shots"] if shot.get("line")]
        expected=[
            "Joana chegou ao farol quando a chuva apagou as luzes da cidade.",
            "No rádio, uma voz repetia um pedido de ajuda entre longos intervalos.",
            "Ela abriu a porta do painel e encontrou um fusível solto.",
            "O vento empurrava a janela enquanto o sinal ficava cada vez mais fraco.",
            "Joana encaixou o fusível e escutou o motor começar a girar.",
            "No horizonte, o barco respondeu com três lampejos. A estação estava segura.",
            "A luz voltou."
        ]
        # Some contract normalizers split differently; never expose an unknown board.
        if " ".join(lines)==" ".join(expected) and board.get("title")=="Sinal no farol":
            raw=row["board"].encode("utf-8")
            (out/"render-benchmark-board.json").write_bytes(raw)
            (out/"render-benchmark-board.sha256").write_text(hashlib.sha256(raw).hexdigest()+"  render-benchmark-board.json\n")
        else:
            print("Synthetic fixture identity not verified; board not exported")
        if row["state"]=="completed":
            media=root/(row["id"]+"-"+str(row["attempts"])+".mp4")
            if media.is_file() and media.stat().st_size==row["bytes"] and hashlib.sha256(media.read_bytes()).hexdigest()==row["digest"]:
                shutil.copyfile(media,out/"worker-only.mp4")
