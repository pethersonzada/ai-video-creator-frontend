import asyncio
import subprocess
import tempfile
from pathlib import Path
import streamlit as st
import edge_tts

st.set_page_config(page_title="AI Video Creator")
st.title("AI Video Creator")
st.caption("MVP: gameplay próprio, narração e legendas em português.")
script = st.text_area("Roteiro do episódio")
clip = st.file_uploader("Gameplay próprio ou licenciado", type=["mp4", "mov"])
voice = st.selectbox("Voz", ["pt-BR-AntonioNeural", "pt-BR-FranciscaNeural"])

async def narrate(script, voice, audio, subtitles):
    communicate = edge_tts.Communicate(script, voice)
    maker = edge_tts.SubMaker()
    with open(audio, "wb") as f:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] in ("WordBoundary", "SentenceBoundary"):
                maker.feed(chunk)
    subtitles.write_text(maker.get_srt(), encoding="utf-8")

if st.button("Gerar vídeo", disabled=not (script.strip() and clip)):
    try:
        with st.spinner("Renderizando..."), tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "input.mp4").write_bytes(clip.getvalue())
            asyncio.run(narrate(script, voice, root / "voice.mp3", root / "captions.srt"))
            duration = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", "voice.mp3"], cwd=root))
            if duration > 30:
                raise ValueError("Narração excede 30 segundos. Reduza o roteiro.")
            subprocess.run(["ffmpeg", "-y", "-stream_loop", "-1", "-i", "input.mp4", "-i", "voice.mp3", "-map", "0:v:0", "-map", "1:a:0", "-vf", "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,subtitles=captions.srt:force_style='Alignment=2,FontSize=18,Outline=2,MarginV=45'", "-af", "apad", "-t", "30", "-r", "30", "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", "output.mp4"], cwd=root, check=True, capture_output=True)
            st.session_state["video"] = (root / "output.mp4").read_bytes()
    except Exception as exc:
        st.error(str(exc))
if "video" in st.session_state:
    st.video(st.session_state["video"])
    st.download_button("Baixar MP4", st.session_state["video"], "episodio.mp4", "video/mp4")
