#!/usr/bin/env python3
"""Makes the quiet background loop (public/sounds/ambient.mp3): wind, chimes and a soft flute,
synthesised here. The short sounds are real recordings: see tools/chimes.py.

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
    ambient()
