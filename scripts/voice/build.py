#!/usr/bin/env python3
"""Cuts the voice recordings into phrases and packs them for the app.

  python3 scripts/voice/build.py <folder with bg.src.mp3, en.src.mp3, ...>

A recording holds every phrase of phrases.json in order, with a pause between
them (it may be split over <lang>.src.mp3, <lang>.2.src.mp3, ...: "parts" in
phrases.json says how many phrases each holds). The cuts are the pauses that
make the phrase lengths fit their texts best. "keep" in phrases.json names the
phrases with a stray sound before or after the words, and which seconds of the
phrase to keep (made for these recordings: check it after a new one). Writes public/voice/<lang>.mp3
(one file with every phrase, evened out in loudness) and lib/voice/clips.json
(where each phrase starts and how long it is, in seconds). Needs ffmpeg.
"""
import json, re, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RATE = 24000
GAP = 0.25
LOUDNESS = -16.0
PAD_BEFORE, PAD_AFTER = 0.03, 0.09


def ff(*args):
    return subprocess.run(["ffmpeg", "-hide_banner", "-y", *map(str, args)], capture_output=True, text=True, check=True)


def duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True, check=True)
    return float(out.stdout)


def silences(path, total):
    log = ff("-i", path, "-af", "silencedetect=noise=-40dB:d=0.05", "-f", "null", "-").stderr
    starts = [max(0.0, float(x)) for x in re.findall(r"silence_start: (-?[\d.]+)", log)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", log)]
    ends += [total] * (len(starts) - len(ends))
    return list(zip(starts, ends))


def cut(path, texts):
    """[(start, end)] of each phrase, by the best-fitting pauses."""
    total = duration(path)
    quiet = silences(path, total)
    first = quiet[0][1] if quiet and quiet[0][0] < 0.02 else 0.0
    last = quiet[-1][0] if quiet and quiet[-1][1] > total - 0.05 else total
    inner = [q for q in quiet if q[0] > first and q[1] < last]
    n = len(texts)
    speech = last - first - sum(e - s for s, e in sorted(inner, key=lambda q: q[0] - q[1])[: n - 1])
    weights = [len(t) + 4 for t in texts]
    want = [w * speech / sum(weights) for w in weights]
    points = [(first, first)] + inner + [(last, last)]
    INF = 1e9
    best = [[INF] * len(points) for _ in range(n + 1)]
    back = [[0] * len(points) for _ in range(n + 1)]
    best[0][0] = 0
    for k in range(1, n + 1):
        for j in range(k, len(points)):
            gap = points[j][1] - points[j][0]
            bonus = 0 if j == len(points) - 1 else -4 * min(gap, 0.45)
            for i in range(k - 1, j):
                if best[k - 1][i] >= INF:
                    continue
                length = points[j][0] - points[i][1]
                cost = best[k - 1][i] + ((length - want[k - 1]) / (0.25 + 0.2 * want[k - 1])) ** 2 + bonus
                if cost < best[k][j]:
                    best[k][j], back[k][j] = cost, i
    j, out = len(points) - 1, []
    for k in range(n, 0, -1):
        i = back[k][j]
        out.append((points[i][1], points[j][0], points[j][1] - points[j][0]))
        j = i
    return out[::-1]


def build(folder, lang, texts, keys, work):
    parts = sorted(folder.glob(f"{lang}*.src.mp3"), key=lambda p: (len(p.name), p.name))
    data = json.loads((Path(__file__).parent / "phrases.json").read_text())
    split = data["parts"].get(lang, [len(texts)])
    keep = data.get("keep", {}).get(lang, {})
    wavs, at = [], 0
    for path, count in zip(parts, split):
        rows = cut(path, texts[at : at + count])
        for offset, (start, end, gap) in enumerate(rows):
            i = at + offset
            if keys[i] in keep:
                first, last = keep[keys[i]]
                if last is not None:
                    end, gap = start + last, PAD_AFTER
                start += first + PAD_BEFORE
            print(f"  {lang} {keys[i]:13} {end - start:5.2f}s pause {gap:4.2f}  {texts[i]}")
            wav = work / f"{lang}-{i}.wav"
            a = max(0, start - PAD_BEFORE)
            length = end - a + min(PAD_AFTER, max(gap - 0.03, 0.0) if gap else PAD_AFTER)
            # Long pauses inside a phrase are shortened first; the fades and the
            # silence after it need the length that is left.
            bare = work / "bare.wav"
            ff("-ss", f"{a:.3f}", "-t", f"{length:.3f}", "-i", path, "-ac", 1, "-ar", RATE,
               "-af", "silenceremove=stop_periods=-1:stop_duration=0.14:stop_threshold=-40dB", bare)
            left = duration(bare)
            ff("-i", bare, "-af", f"afade=t=in:d=0.01,afade=t=out:st={left - 0.03:.3f}:d=0.03,apad=whole_dur={left + GAP:.3f}", wav)
            wavs.append(wav)
        at += count
    assert at == len(texts) and len(wavs) == len(texts), f"{lang}: {len(wavs)} phrases"
    clips, clock = {}, GAP
    for key, wav in zip(keys, wavs):
        whole = duration(wav)
        clips[key] = [round(clock, 3), round(whole - GAP, 3)]
        clock += whole
    listing = work / f"{lang}.txt"
    listing.write_text("".join(f"file '{w}'\n" for w in wavs))
    out = ROOT / "public" / "voice" / f"{lang}.mp3"
    out.parent.mkdir(parents=True, exist_ok=True)
    # The compressor changes the loudness, so measure its result and correct it.
    volume = 0.0
    for _ in range(3):
        ff("-f", "concat", "-safe", 0, "-i", listing, "-af",
           f"adelay={int(GAP * 1000)},highpass=f=90,acompressor=threshold=-20dB:ratio=3:attack=5:release=80:makeup=4dB,"
           f"volume={volume:.1f}dB,alimiter=limit=0.9:level=false",
           "-ac", 1, "-ar", RATE, "-b:a", "48k", "-map_metadata", -1, out)
        volume += max(-8.0, min(8.0, LOUDNESS - loudness(out)))
    return clips


def loudness(path):
    log = ff("-i", path, "-af", "ebur128", "-f", "null", "-").stderr
    return float(re.findall(r"I:\s+(-[\d.]+) LUFS", log)[-1])


def main():
    folder = Path(sys.argv[1])
    data = json.loads((Path(__file__).parent / "phrases.json").read_text())
    keys = data["keys"]
    result = {}
    with tempfile.TemporaryDirectory() as tmp:
        for lang in ("bg", "en", "tr", "ro"):
            print(lang)
            result[lang] = build(folder, lang, data[lang], keys, Path(tmp))
    (ROOT / "lib" / "voice").mkdir(parents=True, exist_ok=True)
    (ROOT / "lib" / "voice" / "clips.json").write_text(json.dumps(result, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
