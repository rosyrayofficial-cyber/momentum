#!/usr/bin/env python3
"""Builds the app's short sounds from real recordings, so nothing in them is synthesised.

Instrument notes: Versilian Community Sample Library (VCSL), CC0, pinned to one commit.
To compare: KDE's Ocean sound theme (Guilherme Marçal Silva, CC BY-SA 4.0) and Android's own
sounds (The Android Open Source Project, Apache 2.0).
Each sound is one or a few recordings, trimmed, placed in time, faded and level-matched.

Run: python3 tools/chimes.py   (needs ffmpeg; downloads the recordings the first time)
The set named in APP goes into public/sounds/; the calmer choices go into preview/sounds/.
"""
import os
import re
import subprocess
import tempfile
import urllib.parse
import urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CACHE = os.path.join(tempfile.gettempdir(), 'atlas-recordings')
VCSL = 'https://raw.githubusercontent.com/sgossner/VCSL/7f9e4b50cf48d03092cbcb8091c77bc67cd81409/Idiophones/Struck%20Idiophones/'
APP = 'vibes'

NOTES = {
    'vibes': lambda note: f'Vibraphone/Soft Mallets/Vibes_soft_{note if "_" in note else note + "_v2_rr1"}_Main.wav',
}

# Each sound: (note, seconds after the start, how loud next to the others), then its length and peak.
TUNES = {
    'vibes': {
        'task_complete': ([('C5', 0, 1)], .9, -9),                              # a step
        'milestone': ([('A4', 0, .8), ('E5', .11, 1)], 1.3, -8),                # halfway
        'goal_complete': ([('F4', 0, .8), ('A4', .09, .85), ('C5', .18, 1)], 2.0, -5),      # a task
        'day_complete': ([('F4', 0, .8), ('A4', .12, .8), ('C5', .24, .9), ('E5', .36, 1)], 3.2, -4),
        'focus_start': ([('A4', 0, 1)], 1.1, -10),
        'focus_complete': ([('E5', 0, 1), ('C5', .28, .9), ('E5', .56, 1)], 2.4, -5),
    },
}
# Calmer choices to listen to (preview/sounds/), after "too happy, too flowery": short, one or two
# soft notes, no little tunes. Only a step, a task and the day's last task; the rest follows a choice.
# Quiet vibraphone: (file, seconds after the start, how loud), then length, how fast it dies, peak.
CALM = {
    'task_complete': ([('B3_v1_rr1', 0, 1)], .4, .11, -11),
    'goal_complete': ([('E3_v1_rr2', 0, .9), ('B3_v1_rr1', .09, 1)], .75, .22, -8),
    'day_complete': ([('A2_v1_rr1', 0, .9), ('E3_v1_rr2', .1, .9), ('B3_v1_rr1', .2, 1)], 1.4, .45, -6),
}
# System sounds made by sound designers, used as they are apart from loudness.
OCEAN = 'https://raw.githubusercontent.com/KDE/ocean-sound-theme/7b5b3d1c2298770eb81d0abc13d0eb2fad064a75/ocean/stereo/'
ANDROID = ('https://raw.githubusercontent.com/aosp-mirror/platform_frameworks_base/'
           '1cdfff555f4a21f71ccc978290e2e212e2f8b168/data/sounds/notifications/ogg/')
WHOLE = {
    'ocean': {'task_complete': (OCEAN + 'completion-success.oga', -6), 'goal_complete': (OCEAN + 'outcome-success.oga', -4),
              'day_complete': (OCEAN + 'power-plug.oga', -5)},
    'android': {'task_complete': (ANDROID + 'Gallium.ogg', -9), 'goal_complete': (ANDROID + 'Zirconium.ogg', -8),
                'day_complete': (ANDROID + 'Argon.ogg', -6)},
}
# The recording starts with a moment of quiet: cut it, so the sound answers the tap at once.
TRIM = 'silenceremove=start_periods=1:start_threshold=-45dB,asetpts=N/SR/TB'


def fetch(url, name):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        with urllib.request.urlopen(url, timeout=60) as answer, open(path, 'wb') as out:
            out.write(answer.read())
    return path


def ffmpeg(*args):
    return subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-y', *args], check=True, capture_output=True, text=True).stderr


def level(source, target, peak):
    """Writes `source` as a small mono mp3 whose loudest point is `peak` decibels."""
    found = float(re.search(r'max_volume: (-?[\d.]+) dB', ffmpeg('-i', source, '-af', 'volumedetect', '-f', 'null', '-')).group(1))
    os.makedirs(os.path.dirname(target), exist_ok=True)
    ffmpeg('-i', source, '-af', f'volume={peak - found}dB', '-ac', '1', '-ar', '44100', '-codec:a', 'libmp3lame',
           '-b:a', '112k', '-map_metadata', '-1', '-fflags', '+bitexact', target)


def play(instrument, notes, length, mixed, dies=None):
    """Puts recorded notes in time. With `dies`, each one is softened and hushed after that long."""
    inputs, chains = [], []
    for i, (note, at, gain) in enumerate(notes):
        path = NOTES[instrument](note)
        inputs += ['-i', fetch(VCSL + urllib.parse.quote(path), os.path.basename(path))]
        soft = f",lowpass=f=2800,asetnsamples=n=64,volume='exp(-t/{dies})':eval=frame" if dies else ''
        trim = TRIM if dies else TRIM.split(',')[0]          # the hush counts time from the note's start
        chains.append(f'[{i}]{trim},aformat=channel_layouts=mono{soft},volume={gain},adelay={int(at * 1000)}[n{i}]')
    join = ''.join(f'[n{i}]' for i in range(len(notes)))
    fade = min(length * .55, 1.2)
    chains.append(f'{join}amix=inputs={len(notes)}:duration=longest:normalize=0,atrim=0:{length},'
                  f'afade=t=out:st={length - fade}:d={fade}:curve=qsin[out]')
    ffmpeg(*inputs, '-filter_complex', ';'.join(chains), '-map', '[out]', mixed)


def main():
    preview = os.path.join(ROOT, 'preview', 'sounds')
    with tempfile.TemporaryDirectory() as work:
        mixed = os.path.join(work, 'mixed.wav')
        for name, (notes, length, peak) in TUNES[APP].items():
            play(APP, notes, length, mixed)
            level(mixed, os.path.join(ROOT, 'public', 'sounds', f'{name}.mp3'), peak)
        for name, (notes, length, dies, peak) in CALM.items():
            play('vibes', notes, length, mixed, dies)
            level(mixed, os.path.join(preview, f'calm-{name}.mp3'), peak)
        for made_by, sounds in WHOLE.items():
            for name, (url, peak) in sounds.items():
                trimmed = os.path.join(work, 'trimmed.wav')
                # Down to one channel here, by halves: left to itself ffmpeg can add up to 3 decibels.
                ffmpeg('-i', fetch(url, f'{made_by}-{os.path.basename(url)}'),
                       '-af', TRIM.replace('-45dB', '-55dB') + ',pan=mono|c0=0.5*c0+0.5*c1', trimmed)
                level(trimmed, os.path.join(preview, f'{made_by}-{name}.mp3'), peak)


if __name__ == '__main__':
    main()
