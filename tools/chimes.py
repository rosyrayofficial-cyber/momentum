#!/usr/bin/env python3
"""Builds the app's short sounds from real recordings, so nothing in them is synthesised.

Instrument notes: Versilian Community Sample Library (VCSL), CC0, pinned to one commit.
Ready-made chimes: SoundKit by Soundza, CC0.
Each sound is one or a few recorded notes, trimmed, placed in time, faded and level-matched.

Run: python3 tools/chimes.py   (needs ffmpeg; downloads the recordings the first time)
The set named in APP goes into public/sounds/; every set goes into preview/sounds/ to compare.
"""
import base64
import os
import re
import subprocess
import tempfile
import urllib.parse
import urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CACHE = os.path.join(tempfile.gettempdir(), 'atlas-recordings')
VCSL = 'https://raw.githubusercontent.com/sgossner/VCSL/7f9e4b50cf48d03092cbcb8091c77bc67cd81409/Idiophones/Struck%20Idiophones/'
SOUNDKIT = 'https://raw.githubusercontent.com/soundza/soundkit/main/registry/soundza/sounds/'
APP = 'vibes'

NOTES = {
    'vibes': lambda note: f'Vibraphone/Soft Mallets/Vibes_soft_{note}_v2_rr1_Main.wav',
    'glock': lambda note: f'Glockenspiel/glock_medium_{note}_01.wav',
    'marimba': lambda note: f'Marimba/Marimba_hit_Outrigger_{note}_med_01.wav',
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
    'glock': {
        'task_complete': ([('C6', 0, 1)], .8, -12),
        'milestone': ([('G5', 0, .8), ('C6', .1, 1)], 1.1, -11),
        'goal_complete': ([('G5', 0, .85), ('C6', .1, 1)], 1.7, -8),
        'day_complete': ([('C5', 0, .8), ('G5', .11, .8), ('C6', .22, .9), ('G6', .33, .8)], 2.8, -7),
        'focus_start': ([('G5', 0, 1)], 1.0, -12),
        'focus_complete': ([('C6', 0, 1), ('G5', .26, .9), ('C6', .52, 1)], 2.2, -8),
    },
    'marimba': {
        'task_complete': ([('C6', 0, 1)], .6, -8),
        'milestone': ([('G4', 0, .8), ('C6', .1, 1)], .9, -7),
        'goal_complete': ([('C4', 0, .9), ('G4', .09, .9), ('C6', .18, 1)], 1.4, -4),
        'day_complete': ([('C4', 0, .9), ('G4', .11, .9), ('C6', .22, .9), ('C4', .45, .8), ('C6', .45, 1)], 2.2, -3),
        'focus_start': ([('G4', 0, 1)], .8, -9),
        'focus_complete': ([('C6', 0, 1), ('G4', .24, .9), ('C6', .48, 1)], 1.8, -4),
    },
}
READY = {                                   # used whole, only level-matched
    'task_complete': ('confirm-ui-chime', -9), 'milestone': ('bright-notification-chime', -8),
    'goal_complete': ('glockenspiel-success-chime', -5), 'day_complete': ('warm-piano-bell', -4),
    'focus_start': ('glockenspiel-chime', -11), 'focus_complete': ('bright-bell-chime', -5),
}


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


def play(instrument, notes, length, mixed):
    inputs, chains = [], []
    for i, (note, at, gain) in enumerate(notes):
        path = NOTES[instrument](note)
        inputs += ['-i', fetch(VCSL + urllib.parse.quote(path), os.path.basename(path))]
        # The recording starts with a moment of quiet: cut it, so the sound answers the tap at once.
        chains.append(f'[{i}]silenceremove=start_periods=1:start_threshold=-45dB,aformat=channel_layouts=mono,'
                      f'volume={gain},adelay={int(at * 1000)}[n{i}]')
    join = ''.join(f'[n{i}]' for i in range(len(notes)))
    fade = min(length * .55, 1.2)
    chains.append(f'{join}amix=inputs={len(notes)}:duration=longest:normalize=0,atrim=0:{length},'
                  f'afade=t=out:st={length - fade}:d={fade}:curve=qsin[out]')
    ffmpeg(*inputs, '-filter_complex', ';'.join(chains), '-map', '[out]', mixed)


def main():
    with tempfile.TemporaryDirectory() as work:
        mixed = os.path.join(work, 'mixed.wav')
        for instrument, sounds in TUNES.items():
            for name, (notes, length, peak) in sounds.items():
                play(instrument, notes, length, mixed)
                level(mixed, os.path.join(ROOT, 'preview', 'sounds', f'{instrument}-{name}.mp3'), peak)
                if instrument == APP:
                    level(mixed, os.path.join(ROOT, 'public', 'sounds', f'{name}.mp3'), peak)
        for name, (chime, peak) in READY.items():
            code = open(fetch(f'{SOUNDKIT}{chime}.ts', f'{chime}.ts'), encoding='utf-8').read()
            raw = os.path.join(work, 'ready.mp3')
            with open(raw, 'wb') as out:
                out.write(base64.b64decode(re.search(r'data:audio/[a-z0-9]+;base64,([A-Za-z0-9+/=]+)', code).group(1)))
            level(raw, os.path.join(ROOT, 'preview', 'sounds', f'ready-{name}.mp3'), peak)
            if APP == 'ready':
                level(raw, os.path.join(ROOT, 'public', 'sounds', f'{name}.mp3'), peak)


if __name__ == '__main__':
    main()
