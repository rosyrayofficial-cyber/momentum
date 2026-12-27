#!/usr/bin/env python3
"""Makes the app's sounds: wind chimes, glass bells, a singing bowl, a soft flute and wind.

Everything is synthesised here, so the sounds are original and need no licence.
Run: python3 tools/sounds.py   (needs numpy and ffmpeg)
"""
import os
import subprocess
import tempfile
import wave

import numpy as np

RATE = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'sounds')
rng = np.random.default_rng(1188)          # the same files every run

# A major pentatonic on D, the old Chinese five notes (gong, shang, jue, zhi, yu).
D3, A3, D4, E4, Fs4, A4, B4 = 146.83, 220.00, 293.66, 329.63, 369.99, 440.00, 493.88
D5, E5, Fs5, A5, B5 = 587.33, 659.25, 739.99, 880.00, 987.77
D6, E6, Fs6, A6, B6 = 1174.66, 1318.51, 1479.98, 1760.00, 1975.53


def seconds(n):
    return np.arange(int(n * RATE)) / RATE


def attack(t, rise):
    return np.clip(t / rise, 0, 1) ** 2 if rise else np.ones_like(t)


def chime(f, length, gain=1.0, bright=1.0):
    """A small metal tube struck once: a few partials that don't line up, fading at their own pace."""
    t = seconds(length)
    out = np.zeros_like(t)
    for ratio, amp, decay in [(1, 1, .55), (2.76, .32 * bright, .24), (5.4, .14 * bright, .11), (8.93, .05 * bright, .06)]:
        for detune in (1, 1.0026):              # two near-equal tones beat softly: glassy
            if f * ratio * detune < RATE / 2.3:
                out += amp / 2 * np.sin(2 * np.pi * f * ratio * detune * t + rng.uniform(0, 6.3)) * np.exp(-t / (decay * length / 1.6))
    return gain * out * attack(t, .004)


def bowl(f, length, gain=1.0):
    """A singing bowl: warm, slow to swell, with a gentle wobble."""
    t = seconds(length)
    out = np.zeros_like(t)
    for ratio, amp, wobble in [(1, 1, .9), (2.71, .42, 1.7), (5.15, .14, 2.6), (8.2, .04, 3.1)]:
        out += amp * np.sin(2 * np.pi * f * ratio * t) * (1 + .12 * np.sin(2 * np.pi * wobble * t)) * np.exp(-t * (1.1 + ratio * .25) / length)
    return gain * out * attack(t, .03) * np.clip((length - t) / (length * .25), 0, 1)


def pad(f, length, gain=1.0, rise=1.2, fall=1.5):
    t = seconds(length)
    out = np.zeros_like(t)
    for detune, amp in [(.997, .5), (1.003, .5), (2.0, .16), (3.0, .05)]:
        out += amp * np.sin(2 * np.pi * f * detune * t + rng.uniform(0, 6.3))
    shape = attack(t, rise) * np.clip((length - t) / fall, 0, 1)
    return gain * out * shape


def flute(f, length, gain=1.0, bend=0.0):
    """A bamboo flute: a near-pure tone, vibrato that arrives late, and a little breath."""
    t = seconds(length)
    vibrato = .006 * np.clip((t - .25) / .5, 0, 1) * np.sin(2 * np.pi * 5.2 * t)
    glide = bend * np.exp(-t / .07)              # the note slides in from just below
    phase = 2 * np.pi * f * np.cumsum(1 + vibrato - glide) / RATE
    out = np.sin(phase) + .22 * np.sin(2 * phase) + .07 * np.sin(3 * phase)
    breath = band(rng.standard_normal(len(t)), f * 1.6, f * 3.2) * .5
    shape = attack(t, .09) * np.clip((length - t) / min(.35, length / 2), 0, 1)
    return gain * (out + breath) * shape


def band(noise, low, high):
    spectrum = np.fft.rfft(noise)
    freqs = np.fft.rfftfreq(len(noise), 1 / RATE)
    keep = 1 / (1 + (low / np.maximum(freqs, 1)) ** 4) / (1 + (freqs / high) ** 4)
    out = np.fft.irfft(spectrum * keep, len(noise))
    return out / (np.abs(out).max() + 1e-9)


def wind(length, gain=1.0):
    """Air moving: filtered noise that swells and settles. Periodic over its own length."""
    n = int(length * RATE)
    t = np.arange(n) / RATE
    low = band(rng.standard_normal(n), 120, 520)
    high = band(rng.standard_normal(n), 600, 1500)
    swell = .65 + .35 * np.sin(2 * np.pi * 2 * t / length - 1.2)
    lift = .5 + .5 * np.sin(2 * np.pi * 3 * t / length + .6)
    return gain * (low * swell + .35 * high * lift)


def place(track, sound, at, wrap=False):
    start = int(at * RATE)
    if wrap:                                     # what rings past the end comes back at the start
        index = (start + np.arange(len(sound))) % len(track)
        np.add.at(track, index, sound)
    else:
        end = min(len(track), start + len(sound))
        track[start:end] += sound[:end - start]


def room(track, size=1.6, mix=.28, wrap=False):
    """A soft hall: the sound convolved with fading noise."""
    t = seconds(size)
    tail = band(rng.standard_normal(len(t)), 250, 6000) * np.exp(-t / (size / 5))
    tail[:int(.012 * RATE)] = 0
    tail /= np.sqrt((tail ** 2).sum())
    if wrap:
        n = len(track)
        wet = np.fft.irfft(np.fft.rfft(track) * np.fft.rfft(tail, n), n)
    else:
        n = len(track) + len(tail)
        wet = np.fft.irfft(np.fft.rfft(track, n) * np.fft.rfft(tail, n), n)[:len(track)]
    return track * (1 - mix * .4) + wet * mix


def finish(track, peak_db, fade=.25):
    track = track - track.mean()
    track *= 10 ** (peak_db / 20) / (np.abs(track).max() + 1e-9)
    if fade:
        n = int(fade * RATE)
        track[-n:] *= np.linspace(1, 0, n) ** 2
    track[:64] *= np.linspace(0, 1, 64)
    return track


def save(name, track, kbps=96):
    os.makedirs(OUT, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as file:
        with wave.open(file.name, 'wb') as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(RATE)
            out.writeframes((np.clip(track, -1, 1) * 32767).astype('<i2').tobytes())
    target = os.path.join(OUT, f'{name}.mp3')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', file.name, '-codec:a', 'libmp3lame',
                    '-b:a', f'{kbps}k', '-map_metadata', '-1', target], check=True)
    os.unlink(file.name)
    print(f'{name}.mp3  {len(track) / RATE:.1f} s  {os.path.getsize(target) // 1024} KB')


def task_complete():
    track = np.zeros(int(1.5 * RATE))
    place(track, chime(A5, 1.3, .8), 0)
    place(track, chime(D6, 1.3, 1), .09)
    place(track, chime(Fs6, .9, .35, .6), .2)
    save('task_complete', finish(room(track, 1.1, .3), -7))


def focus_start():
    track = np.zeros(int(2.2 * RATE))
    place(track, bowl(D4, 2.1, .8), 0)
    place(track, chime(A5, 1.4, .5), .16)
    place(track, chime(D6, 1.2, .3), .34)
    save('focus_start', finish(room(track, 1.4, .32), -8, .5))


def focus_complete():
    track = np.zeros(int(3.6 * RATE))
    for at, note, gain in [(0, D6, 1), (.32, B5, .85), (.64, A5, .8)]:
        place(track, chime(note, 1.8, gain), at)
    place(track, bowl(D5, 2.6, .55), .96)
    place(track, chime(Fs6, 1.6, .25), 1.1)
    save('focus_complete', finish(room(track, 1.8, .34), -6, .6))


def milestone():
    track = np.zeros(int(2.8 * RATE))
    notes = [B5, D6, E6, A5, Fs6, D6, A6, E6, B6]
    at = 0.0
    for i, note in enumerate(notes):
        place(track, chime(note, rng.uniform(1.1, 1.8), rng.uniform(.35, .75) * (.7 if i > 6 else 1)), at)
        at += rng.uniform(.05, .14)
    place(track, bowl(D5, 2.2, .3), .1)
    save('milestone', finish(room(track, 1.6, .36), -8, .6))


def goal_complete():
    length = 8.0
    track = np.zeros(int(length * RATE))
    swell = wind(length, .34)
    t = seconds(length)[:len(swell)]
    place(track, swell * attack(t, 2.4) * np.clip((length - t) / 3, 0, 1), 0)
    for note, gain in [(D3, .34), (A3, .26), (D4, .22), (Fs4, .18), (A4, .14)]:
        place(track, pad(note, 7.4, gain, rise=2.4, fall=3.2), .3)
    # Chimes climbing as the ribbon climbs.
    for i, note in enumerate([D5, E5, Fs5, A5, B5, D6, E6, Fs6]):
        place(track, chime(note, 1.6, .2 + i * .045), .45 + i * .24 - i * i * .004)
    for at, note, long in [(1.05, A4, .7), (1.72, B4, .5), (2.18, D5, 2.3)]:
        place(track, flute(note, long, .2, bend=.02), at)
    # The arrival.
    place(track, bowl(D4, 4.6, .6), 2.55)
    for offset, note, gain in [(0, D6, .6), (.03, A5, .45), (.07, Fs6, .4), (.12, A6, .26)]:
        place(track, chime(note, 3.2, gain), 2.55 + offset)
    at = 3.2
    for note in [B6, A6, Fs6, E6, D6, A6, Fs6, D6]:
        place(track, chime(note, 1.6, rng.uniform(.1, .2), .6), at)
        at += rng.uniform(.18, .36)
    place(track, flute(A4, .8, .12), 4.6)
    place(track, flute(D5, 1.9, .12, bend=.015), 5.35)
    save('goal_complete', finish(room(track, 2.4, .42), -4, 1.4))


def ambient():
    """One seamless 32-second loop, stored with a second of itself either side so a player
    can loop the middle without a click (MP3 pads its ends)."""
    length = 32.0
    track = np.zeros(int(length * RATE))
    track += wind(length, .2)
    t = seconds(length)[:len(track)]
    for note, gain, beats in [(D3, .1, 3), (A3, .07, 5), (D4, .035, 7)]:
        whole = round(note * length) / length      # whole cycles in the loop, so it joins itself
        track += gain * np.sin(2 * np.pi * whole * t) * (.7 + .3 * np.sin(2 * np.pi * beats * t / length))
    at = 1.5
    notes = [A5, D6, Fs6, E6, B5, D6, A5, E6, Fs6, B5]
    for note in notes:
        place(track, chime(note, 3.0, rng.uniform(.035, .08), .5), at, wrap=True)
        if rng.random() < .45:
            place(track, chime(note * 1.5 if note < D6 else note * .75, 2.6, .03, .4), at + rng.uniform(.25, .6), wrap=True)
        at += rng.uniform(2.4, 4.0)
    for at, note, long in [(6.0, A4, 1.6), (7.5, B4, 1.1), (8.5, D5, 2.8), (21.5, Fs4, 1.4), (22.8, E4, 1.0), (23.7, D4, 3.0)]:
        place(track, flute(note, long, .045, bend=.012), at, wrap=True)
    track = finish(room(track, 2.6, .4, wrap=True), -15, fade=0)
    second = RATE
    looped = np.concatenate([track[-second:], track, track[:second]])
    looped[:64] *= np.linspace(0, 1, 64)
    save('ambient', looped, 80)


if __name__ == '__main__':
    for make in (task_complete, focus_start, focus_complete, milestone, goal_complete, ambient):
        make()
