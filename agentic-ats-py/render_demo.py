"""Combine the synthetic browser walkthrough with the local voice track."""

import subprocess
import wave
from pathlib import Path

from imageio_ffmpeg import get_ffmpeg_exe

cmd = [
    get_ffmpeg_exe(),
    "-nostdin",
    "-loglevel",
    "error",
    "-y",
    "-framerate",
    "1/24",
    "-start_number",
    "1",
    "-i",
    "private/demo/%02d.png",
]
labels = Path("narration.txt").read_text(encoding="utf-8").splitlines()
filters = []
vf = "fps=2,pad=1440:1040:0:0:0x12372e"
for n, line in enumerate(labels, 1):
    stem = f"private/demo/{n:02}"
    with wave.open(stem + ".wav") as f:
        seconds = f.getnframes() / f.getframerate()
    cmd += ["-i", stem + ".wav"]
    filters.append(
        f"[{n}:a]atempo={seconds / 22.6},adelay=550:all=1,apad,atrim=duration=24,asetpts=PTS-STARTPTS[a{n}]"
    )
    label = line.split("|")[0]
    start = (n - 1) * 24
    vf += f",drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='{label}':fontcolor=white:fontsize=26:x=38:y=982:enable='between(t,{start},{start + 23.9})'"
vf += ",drawtext=fontfile='C\\:/Windows/Fonts/segoeui.ttf':text='MERIDIAN    /    PYTHON    +    SYNTHETIC DEMO':fontcolor=0xe3efcc:fontsize=18:x=w-tw-40:y=988"
filters.append(
    "".join(f"[a{n}]" for n in range(1, len(labels) + 1)) + "concat=n=20:v=0:a=1[voice]"
)
cmd += [
    "-filter_complex",
    ";".join(filters),
    "-map",
    "0:v",
    "-map",
    "[voice]",
    "-vf",
    vf,
    "-c:v",
    "libx264",
    "-threads",
    "3",
    "-preset",
    "veryfast",
    "-crf",
    "17",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "96k",
    "-movflags",
    "+faststart",
    "-t",
    "480",
    "Meridian-demo.mp4",
]
subprocess.run(cmd, check=True)
