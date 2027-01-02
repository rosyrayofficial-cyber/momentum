#!/usr/bin/env python3
"""Builds the app's short sounds, and the sounds to choose from, out of downloaded ones.

The app's: Google's Material Design sounds, CC BY 4.0, trimmed, made mono and level-matched.
Also on the listening page: recordings from the Versilian Community Sample Library (VCSL, CC0),
KDE's Ocean sound theme (Guilherme Marçal Silva, CC BY-SA 4.0), Android's own sounds (The Android
Open Source Project, Apache 2.0), and game sounds by Kenney and SoundKit (CC0).

Run: python3 tools/chimes.py   (needs ffmpeg; downloads the sounds the first time)
"""
import array
import base64
import json
import math
import os
import re
import subprocess
import tempfile
import urllib.parse
import urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CACHE = os.path.join(tempfile.gettempdir(), 'atlas-recordings')
VCSL = 'https://raw.githubusercontent.com/sgossner/VCSL/7f9e4b50cf48d03092cbcb8091c77bc67cd81409/Idiophones/Struck%20Idiophones/'
NOTES = {
    'vibes': lambda note: f'Vibraphone/Soft Mallets/Vibes_soft_{note}_Main.wav',
}

# The app's sounds: Google's own Material Design sounds (CC BY 4.0), one for each moment. The owner
# asked for Claude to pick something fitting that other apps use. This copy of Google's download is
# used because the original address is gone; its files with published checksums match the original.
MATERIAL = ('https://raw.githubusercontent.com/nana-4/materia-sound-theme/10d30e9a01af4dec6a9cf94317c9536fec5a24f4/'
            'material_product_sounds/')
APP = {                                                      # file, and its loudest point in decibels
    'task_complete': ('state-change_confirm-up', -8),        # a step
    'milestone': ('state-change_confirm-up', -8),            # halfway
    'goal_complete': ('hero_simple-celebration-03', -5),     # a task
    'day_complete': ('hero_decorative-celebration-01', -4),  # the day's last task
    'focus_start': ('navigation_forward-selection-minimal', -12),
    'focus_complete': ('notification_simple-02', -5),        # time is up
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
# Rising sounds, asked for as "ascending pitch sweeps": a big list to choose from (preview/sounds/).
# All downloaded ready-made and marked CC0: Kenney's game sound packs and SoundKit by Soundza (only
# the ones it marks as not AI-made). The order is the order on the page; the number is what to say.
KENNEY = ('https://raw.githubusercontent.com/Calinou/kenney-interface-sounds/4596a49eaf5a533948d49a47467f606bcdea70ff/'
          'addons/kenney_interface_sounds/')
DIGITAL = ('https://raw.githubusercontent.com/Boyquotes/kenney-digital-audio-for-godot/185a77e7c675341ad8d0805b3bbe4f20427c2481/'
           'addons/kenney%20digital%20audio/')
SOUNDKIT = ('https://raw.githubusercontent.com/soundza/soundkit/c9ec55f61fcbc784f1f0d1390c7a6f79b0e68cd4/'
            'registry/soundza/sounds/')
LOWER = 'lower'        # an octave down, at half speed: these were thin and very high
RISING = [
    ('Start here', [
        (DIGITAL + 'phaser_up_7.ogg', 'Whoop, then holds'),
        (KENNEY + 'confirmation_001.wav', 'Five quick steps up'),
        (KENNEY + 'maximize_009.wav', 'Soft short slide'),
    ]),
    ('One smooth slide up', [
        (DIGITAL + 'high_up.ogg', 'Slide with a tail'),
        (DIGITAL + 'pep_sound_3.ogg', 'Low, cheeky slide'),
        (DIGITAL + 'pep_sound_5.ogg', 'Bendy slide'),
        (DIGITAL + 'phaser_up_4.ogg', 'Low, thick whoop'),
        (DIGITAL + 'phaser_up_3.ogg', 'Low, longer whoop'),
        (KENNEY + 'maximize_008.wav', 'Very low and quiet'),
        (KENNEY + 'maximize_007.wav', 'Tiny slide'),
        (KENNEY + 'maximize_006.wav', 'Bubbling upward'),
        (KENNEY + 'maximize_001.wav', 'Clean double slide', LOWER),
        (KENNEY + 'maximize_005.wav', 'Clean slow slide', LOWER),
        (KENNEY + 'maximize_002.wav', 'Two swoops', LOWER),
        (KENNEY + 'maximize_004.wav', 'Three swoops', LOWER),
        (SOUNDKIT + 'fast-ascend-riser.ts', 'Sharp rise'),
    ]),
    ('A few fast steps up', [
        (KENNEY + 'confirmation_004.wav', 'Six steps'),
        (KENNEY + 'confirmation_002.wav', 'Steps and an echo'),
        (KENNEY + 'confirmation_003.wav', 'Four high steps'),
        (SOUNDKIT + 'success-beep.ts', 'Digital success'),
        (DIGITAL + 'power_up_8.ogg', 'Game power-up'),
        (DIGITAL + 'power_up_9.ogg', 'Game power-up, two notes'),
        (DIGITAL + 'power_up_7.ogg', 'Game power-up, three notes'),
    ]),
    ('Big wins, for the end of your day', [
        (SOUNDKIT + 'power-up-apply-chime.ts', 'Power-up chime'),
        (SOUNDKIT + 'achievement-sparkle.ts', 'Sparkle'),
        (SOUNDKIT + 'sci-fi-success-chime.ts', 'Space success'),
        (SOUNDKIT + 'ascending-space-sweep.ts', 'Long space sweep'),
        (SOUNDKIT + 'uplifting-success-stinger.ts', 'Uplifting finish'),
        (SOUNDKIT + 'level-complete-stinger.ts', 'Level complete'),
        (SOUNDKIT + 'level-up-success-fanfare.ts', 'Level up fanfare'),
    ]),
]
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


def whole(url, made_by, target, peak):
    """A downloaded sound as it is, apart from silence, loudness and one channel."""
    with tempfile.TemporaryDirectory() as work:
        trimmed = os.path.join(work, 'trimmed.wav')
        # Down to one channel by halves: left to itself ffmpeg can add up to 3 decibels.
        ffmpeg('-i', fetch(url, f'{made_by}-{os.path.basename(url)}'),
               '-af', TRIM.replace('-45dB', '-55dB') + ',pan=mono|c0=0.5*c0+0.5*c1', trimmed)
        level(trimmed, target, peak)


def even(source, target, extra=''):
    """A downloaded sound, cut to its start and end, at about the same loudness as the others."""
    with tempfile.TemporaryDirectory() as work:
        cut, heard = os.path.join(work, 'cut.wav'), os.path.join(work, 'heard.raw')
        quiet = 'silenceremove=start_periods=1:start_threshold=-48dB'
        ffmpeg('-i', source, '-af', f'aformat=channel_layouts=mono,aresample=44100{extra},{quiet},areverse,{quiet},'
               'afade=t=in:d=0.02,areverse', cut)
        # Loudness by the loudest twentieth of a second, without the lows that a phone can't play.
        ffmpeg('-i', cut, '-af', 'highpass=f=250', '-f', 's16le', '-ac', '1', heard)
        samples = array.array('h', open(heard, 'rb').read())
        loudest = max(math.sqrt(sum(s * s for s in samples[i:i + 2205]) / 2205) for i in range(0, len(samples), 1102))
        peak = float(re.search(r'max_volume: (-?[\d.]+) dB', ffmpeg('-i', cut, '-af', 'volumedetect', '-f', 'null', '-')).group(1))
        gain = min(-14 - 20 * math.log10(loudest / 32768), -3 - peak)
        level(cut, target, peak + gain)


def rising(preview):
    """The numbered list of rising sounds, and the file the page reads it from."""
    groups, number = [], 0
    with tempfile.TemporaryDirectory() as work:
        for title, sounds in RISING:
            listed = []
            for url, words, *how in sounds:
                number += 1
                path = fetch(url, 'rising-' + os.path.basename(url))
                if path.endswith('.ts'):                      # SoundKit keeps the mp3 inside a code file
                    text = open(path).read()
                    assert 'ai: false' in text, f'{url} is not marked as made by a person'
                    path = os.path.join(work, f'{number}.mp3')
                    with open(path, 'wb') as out:
                        out.write(base64.b64decode(re.search(r'src: "data:audio/mpeg;base64,([^"]+)"', text).group(1)))
                even(path, os.path.join(preview, f'up-{number:02}.mp3'), ',asetrate=22050,aresample=44100' if LOWER in how else '')
                listed.append([number, words])
            groups.append([title, listed])
    with open(os.path.join(preview, 'up.js'), 'w') as out:
        out.write('// Written by tools/chimes.py.\nconst RISING = ' + json.dumps(groups) + ';\n')


def main():
    preview = os.path.join(ROOT, 'preview', 'sounds')
    with tempfile.TemporaryDirectory() as work:
        mixed = os.path.join(work, 'mixed.wav')
        for name, (source, peak) in APP.items():
            whole(MATERIAL + source + '.ogg', 'material', os.path.join(ROOT, 'public', 'sounds', f'{name}.mp3'), peak)
        for name, (notes, length, dies, peak) in CALM.items():
            play('vibes', notes, length, mixed, dies)
            level(mixed, os.path.join(preview, f'calm-{name}.mp3'), peak)
        for made_by, sounds in WHOLE.items():
            for name, (url, peak) in sounds.items():
                whole(url, made_by, os.path.join(preview, f'{made_by}-{name}.mp3'), peak)
    rising(preview)


if __name__ == '__main__':
    main()
