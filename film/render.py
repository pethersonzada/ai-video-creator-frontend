"""Render a validated storyboard to an offline narrated portrait MP4."""
import argparse
import io
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np
from PIL import Image
from piper_tts import PiperVoice, SynthesisConfig

from .art import artwork, overlay

FPS = 30
RATE = 48_000
SAMPLES_PER_FRAME = RATE // FPS
SHOTS = {"plaza", "build", "balance", "closed", "drill", "return", "image"}
CAMERAS = {"push", "pull", "pan", "static"}
DEFAULT_BOARD = Path(__file__).with_name("pisa.json")


def valid_text(value, limit):
    return isinstance(value, str) and 0 < len(value.strip()) <= limit


def load_board(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not valid_text(data.get("title"), 80):
        raise ValueError("Informe um título de até 80 caracteres.")
    seconds = data.get("duration")
    if type(seconds) not in (int, float) or not 10 <= seconds <= 120:
        raise ValueError("Informe uma duração entre 10 e 120 segundos.")
    scenes = data.get("scenes")
    if not isinstance(scenes, list) or not 1 <= len(scenes) <= 20:
        raise ValueError("Informe entre 1 e 20 cenas.")
    for i, scene in enumerate(scenes, 1):
        def invalid(field):
            return ValueError(f"Cena {i}: {field} inválido.")
        if not isinstance(scene, dict):
            raise invalid("objeto")
        if not isinstance(scene.get("shot"), str) or scene["shot"] not in SHOTS:
            raise invalid("shot")
        if scene.get("camera", "push") not in tuple(CAMERAS):
            raise invalid("camera")
        for field, limit in (("label", 40), ("headline", 44)):
            if not valid_text(scene.get(field), limit):
                raise invalid(field)
        cues = scene.get("captions")
        if not isinstance(cues, list) or not 1 <= len(cues) <= 8 or not all(
            valid_text(cue, 110) and max(map(len, cue.split())) <= 28 for cue in cues
        ):
            raise invalid("captions")
        angles = scene.get("tilt", [0] * (len(cues) + 1))
        if (not isinstance(angles, list) or len(angles) != len(cues) + 1
                or any(type(angle) not in (int, float) or not -.11 <= angle <= .13 for angle in angles)):
            raise invalid("tilt")
        if scene["shot"] == "image":
            name = scene.get("image")
            if not valid_text(name, 150):
                raise invalid("image")
            image = (path.parent / name).resolve()
            if not image.is_relative_to(path.parent.resolve()) or not image.is_file():
                raise invalid("image")
            with Image.open(image) as source:
                if source.format not in {"PNG", "JPEG", "WEBP"} or source.width * source.height > 24_000_000:
                    raise invalid("image")
                source.verify()
    return data


def ffmpeg(*args, **options):
    result = subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y", *map(str, args)],
        stderr=subprocess.PIPE, **options,
    )
    if result.returncode:
        raise RuntimeError(result.stderr.decode(errors="replace").strip())


def narrate(voice, text, speed, volume):
    pcm = io.BytesIO()
    config = SynthesisConfig(length_scale=1 / speed, volume=volume, noise_scale=0, noise_w_scale=0)
    with wave.open(pcm, "wb") as output:
        voice.synthesize_wav(text.strip(), output, syn_config=config)
    result = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", "pipe:0", "-f", "f32le", "-ac", "1",
         "-ar", str(RATE), "pipe:1"], input=pcm.getvalue(), capture_output=True, check=True,
    )
    samples = np.frombuffer(result.stdout, dtype="<f4")
    if not len(samples) or np.max(np.abs(samples)) < .001:
        raise ValueError("A narração produziu áudio vazio.")
    return samples


def encode_cue(source, titles, output, first, frames, total, camera, animated=False):
    # Crop a supersampled image for a smoothly interpolated camera.
    t = f"min(1,(on+{first})/{max(1, total - 1)})"
    ease = f"({t}*{t}*(3-2*{t}))"
    zoom = {"push": f"1.01+.07*{ease}", "pull": f"1.08-.07*{ease}",
            "pan": "1.08", "static": "1.0"}[camera]
    x = f"(iw-iw/zoom)*(.25+.5*{ease})" if camera == "pan" else "(iw-iw/zoom)/2"
    camera_filter = (
        f"[0:v]{'fps=30,' if animated else ''}scale=2160:3840,zoompan=z='{zoom}':x='{x}':y='(ih-ih/zoom)*.53'"
        f":d={1 if animated else frames}:s=1080x1920:fps={FPS}[shot];[shot][1:v]overlay=format=auto,format=yuv420p"
    )
    ffmpeg("-filter_complex_threads", 2, *source, "-i", titles,
           "-filter_complex", camera_filter, "-frames:v", frames, "-an",
           "-c:v", "libx264", "-threads", 3, "-preset", "veryfast", "-bf", 0, "-crf", 21, output)


def verify(path, frames):
    probe = json.loads(subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(path)]
    ))
    video, audio = probe["streams"]
    expected = ("h264", 1080, 1920, "30/1", str(frames))
    actual = tuple(video[key] for key in ("codec_name", "width", "height", "avg_frame_rate", "nb_frames"))
    if actual != expected or audio["codec_name"] != "aac":
        raise RuntimeError("O arquivo exportado não corresponde às especificações.")
    if abs(float(audio["duration"]) - frames / FPS) > .04:
        raise RuntimeError("A trilha de áudio não cobre o vídeo.")
    ffmpeg("-xerror", "-i", path, "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-")
    return probe


def render(board_path, model, output, speed=1.0, volume=1.0, progress=print):
    board_path, model, output = map(Path, (board_path, model, output))
    board = load_board(board_path)
    if output.suffix.lower() != ".mp4":
        raise ValueError("Use extensão .mp4 no arquivo de saída.")
    if not .75 <= speed <= 1.35 or not .2 <= volume <= 2:
        raise ValueError("Velocidade ou volume fora do intervalo.")
    if not model.is_file() or not model.with_suffix(".onnx.json").is_file():
        raise ValueError("Informe um modelo Piper .onnx com o JSON de configuração ao lado.")
    for command in ("ffmpeg", "ffprobe"):
        if not shutil.which(command):
            raise ValueError(f"Instale {command} para renderizar.")
    output.parent.mkdir(parents=True, exist_ok=True)

    progress("Sintetizando narração local")
    voice = PiperVoice.load(model)
    speech = [[narrate(voice, cue, speed, 1) for cue in scene["captions"]]
              for scene in board["scenes"]]
    lengths = [[math.ceil((len(samples) + RATE * .16) / SAMPLES_PER_FRAME) for samples in scene]
               for scene in speech]
    target = round(board["duration"] * FPS)
    remaining = target - sum(map(sum, lengths))
    if remaining < 0:
        raise ValueError(f"A narração exige pelo menos {sum(map(sum, lengths)) / FPS:.1f} s. "
                         "Aumente a duração, acelere a voz ou encurte o texto.")
    count = sum(map(len, lengths))
    if remaining > count * 2 * FPS:
        raise ValueError("O roteiro é curto para a duração pedida. Acrescente narração ou reduza a duração.")
    extra, remainder = divmod(remaining, count)
    for scene in lengths:
        for i in range(len(scene)):
            scene[i] += extra + int(remainder > 0)
            remainder = max(0, remainder - 1)

    with tempfile.TemporaryDirectory(prefix=".render-", dir=output.parent) as tmp:
        root = Path(tmp)
        clips = []
        with wave.open(str(root / "mix.wav"), "wb") as wav:
            wav.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            for i, (scene, voices, sizes) in enumerate(zip(board["scenes"], speech, lengths), 1):
                progress(f"Renderizando cena {i}/{len(speech)}")
                background = root / "art.png"
                angles = scene.get("tilt", [0] * (len(voices) + 1))
                first = 0
                for j, (cue, samples, frames) in enumerate(zip(scene["captions"], voices, sizes)):
                    titles = root / "titles.png"
                    overlay(scene, cue, titles)
                    clip = root / f"shot-{i}-{j}.mp4"
                    start_angle, end_angle = angles[j:j + 2]
                    animated = scene["shot"] != "image" and start_angle != end_angle
                    if animated:
                        # Render body motion at 15 fps, then sample it on the 30 fps timeline.
                        pose_count = (frames + 1) // 2
                        for pose in range(pose_count):
                            t = pose / max(1, pose_count - 1)
                            angle = start_angle + (end_angle - start_angle) * t * t * (3 - 2 * t)
                            artwork(scene, board_path.parent, angle).save(root / f"pose-{pose:03}.png",
                                                                          compress_level=1)
                        source = ["-framerate", "15", "-start_number", 0, "-i", root / "pose-%03d.png"]
                    else:
                        artwork(scene, board_path.parent, start_angle).save(background)
                        source = ["-i", background]
                    encode_cue(source, titles, clip, first, frames, sum(sizes),
                               scene.get("camera", "push"), animated)
                    if animated:
                        for pose in range(pose_count):
                            (root / f"pose-{pose:03}.png").unlink()
                    clips.append(f"file '{clip.name}'")
                    first += frames

                    buffer = np.zeros(frames * SAMPLES_PER_FRAME, dtype=np.float32)
                    # Give the first syllable a frame of room; never trim narration.
                    buffer[SAMPLES_PER_FRAME:SAMPLES_PER_FRAME + len(samples)] = samples
                    if j == 0 and scene.get("sound", True) is True:
                        t = np.arange(4800) / RATE
                        buffer[:len(t)] += .07 * np.sin(2 * np.pi * (312 * t - 720 * t * t)) * np.sin(np.pi * t / .1) ** 2
                    wav.writeframes((np.clip(buffer, -1, 1) * 32767).astype("<i2").tobytes())
        (root / "shots.txt").write_text("\n".join(clips) + "\n", encoding="utf-8")
        staged = root / "final.mp4"
        progress("Mixando áudio e validando o MP4")
        ffmpeg("-f", "concat", "-safe", 1, "-i", root / "shots.txt", "-i", root / "mix.wav",
               "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-af",
               f"loudnorm=I=-16:TP=-2:LRA=7,volume={volume},alimiter=limit=0.89:level=false",
               "-ar", RATE, "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", staged)
        result = verify(staged, target)
        os.replace(staged, output)
    progress("MP4 validado")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--storyboard", type=Path, default=DEFAULT_BOARD)
    parser.add_argument("--model", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--speed", type=float, default=1.0)
    parser.add_argument("--volume", type=float, default=1.0)
    parser.add_argument("--preview", type=Path, help="Salva a primeira imagem de cada cena.")
    args = parser.parse_args()
    try:
        if args.preview:
            data = load_board(args.storyboard)
            args.preview.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory() as tmp:
                titles = Path(tmp) / "titles.png"
                for i, scene in enumerate(data["scenes"], 1):
                    frame = artwork(scene, args.storyboard.parent)
                    overlay(scene, scene["captions"][0], titles)
                    with Image.open(titles) as layer:
                        frame.paste(layer, (0, 0), layer)
                    frame.save(args.preview / f"scene-{i}.png")
        else:
            if args.model is None or args.out is None:
                parser.error("Informe --model e --out para renderizar.")
            render(args.storyboard, args.model, args.out, args.speed, args.volume,
                   progress=lambda value: print(value, flush=True))
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as exc:
        sys.exit(str(exc))


if __name__ == "__main__":
    main()
