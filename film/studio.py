"""Local UI for editing, previewing and rendering animated storyboards."""
import io
import subprocess
import json
import os
import re
import tempfile
from pathlib import Path

import streamlit as st
from PIL import Image

from film.art import artwork, overlay
from film.render import DEFAULT_BOARD, load_board, render

st.set_page_config(page_title="Estúdio de vídeo", layout="wide")
st.title("Estúdio de vídeo")
editor, preview = st.columns([3, 2], gap="large")

with editor:
    source = st.radio("Projeto", ["Torre de Pisa", "Importar storyboard", "Roteiro com imagens"], horizontal=True)
    document = st.file_uploader("Storyboard JSON", type=["json"]) if source == "Importar storyboard" else None
    images = st.file_uploader("Imagens das cenas", type=["png", "jpg", "jpeg", "webp"],
                              accept_multiple_files=True)
    if source == "Roteiro com imagens":
        title = st.text_input("Título", max_chars=80)
        duration = st.number_input("Duração em segundos", 10, 120, 65)
        story = st.text_area("Roteiro", height=300,
                             help="Separe as cenas com uma linha em branco e envie uma imagem por cena, na mesma ordem.")
        paragraphs = re.split(r"\n[ \t]*\n+", story.strip()) if story.strip() else []
        board = ""
        if title.strip() and paragraphs:
            if len(paragraphs) != len(images):
                st.info(f"Envie uma imagem para cada uma das {len(paragraphs)} cenas.")
            else:
                scenes = []
                for index, (paragraph, asset) in enumerate(zip(paragraphs, images), 1):
                    scenes.append({"shot": "image", "image": Path(asset.name).name,
                                   "label": "CENA " + str(index),
                                   "headline": title[:44],
                                   "captions": re.split(r"(?<=[.!?])\s+|\n+", paragraph.strip())})
                board = json.dumps({"title": title, "duration": duration, "scenes": scenes})
    else:
        initial = DEFAULT_BOARD.read_text(encoding="utf-8") if source == "Torre de Pisa" else ""
        if document is not None:
            try:
                initial = document.getvalue().decode("utf-8-sig")
            except UnicodeDecodeError:
                st.error("Salve o JSON em UTF-8.")
                st.stop()
        board = st.text_area("Storyboard", initial, key=f"board-{source}-{getattr(document, 'file_id', '')}",
                             height=400, placeholder='{"title":"Meu vídeo","duration":65,"scenes":[...]}')
    with st.expander("Configurações de exportação"):
        model = st.text_input("Caminho do modelo Piper (.onnx)", os.environ.get("PIPER_MODEL", ""))
        speed = st.slider("Velocidade da voz", .75, 1.35, 1.10, .05)
        volume = st.slider("Volume de saída", .20, 2.00, 1.00, .05)
    validate = st.button("Validar e pré-visualizar", disabled=not board.strip())
    start = st.button("Renderizar MP4", type="primary", disabled=not (board.strip() and model.strip()))
    status = st.empty()

if validate or start:
    try:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            board_path = root / "storyboard.json"
            board_path.write_text(board, encoding="utf-8")
            seen = set()
            for image in images:
                name = Path(image.name).name
                if name == board_path.name or name in seen or image.size > 15 * 1024 * 1024:
                    raise ValueError("Use nomes únicos e imagens de até 15 MB.")
                seen.add(name)
                (root / name).write_bytes(image.getvalue())
            data = load_board(board_path)
            frames = []
            for scene in data["scenes"]:
                frame = artwork(scene, root)
                title = root / "title.png"
                overlay(scene, scene["captions"][0], title)
                with Image.open(title) as layer:
                    frame.paste(layer, (0, 0), layer)
                frame.thumbnail((360, 640))
                buffer = io.BytesIO()
                frame.save(buffer, format="PNG")
                frames.append((scene["headline"], buffer.getvalue()))
            st.session_state["frames"] = frames
            if start:
                file = root / "video.mp4"
                render(board_path, Path(model).expanduser(), file, speed, volume,
                       progress=status.info)
                st.session_state["video_result"] = (data["title"], file.read_bytes())
            else:
                status.success("Storyboard validado.")
    except (ValueError, OSError, RuntimeError, subprocess.CalledProcessError) as exc:
        status.error(str(exc))

with preview:
    frames = st.session_state.get("frames", [])
    if frames:
        index = st.selectbox("Cena", range(len(frames)), format_func=lambda i: frames[i][0])
        st.image(frames[index][1])
    if "video_result" in st.session_state:
        title, video = st.session_state["video_result"]
        st.subheader(title)
        st.video(video, format="video/mp4")
        st.download_button("Baixar MP4", video, "video.mp4", "video/mp4")
