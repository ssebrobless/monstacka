"""Revoice a recorded theme for the game. Usage: chiptune.py master output [start seconds]."""
import sys
import subprocess
import numpy as np
from scipy.signal import butter, sosfilt

RATE = 22050
HOP = 735  # 30 Hz register updates


def voice(x, low, high, triangle):
    # Locate a prominent note in each register. Preserve rests and phase through
    # note changes rather than retriggering a buzzy oscillator every frame.
    size = 4096 if triangle else 2048
    window = np.hanning(size)
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(x, size//2), size)[::HOP]
    notes = 440 * 2 ** ((np.arange(low, high+1)-69)/12)
    bins = np.rint(notes * (8192/RATE)).astype(int)
    amplitudes = []
    for i in range(0, len(frames), 96):
        spectrum = np.fft.rfft(frames[i:i+96]*window, 8192)
        amplitudes.append(abs(spectrum[:, bins]) * (4/size))
    energy = np.vstack(amplitudes)
    best = energy.argmax(axis=1)
    power = energy.max(axis=1)
    for k in range(1, len(best)):
        if energy[k, best[k-1]] > power[k]*.7:
            best[k] = best[k-1]
    time = np.arange(len(x))/HOP
    gain = np.interp(time, np.arange(len(power)), np.maximum(0, power-.003))
    phase = np.cumsum(notes[best[time.astype(int)]] / RATE) % 1
    if triangle:
        return np.round((4*abs(phase-.5)-1)*15)/15 * gain
    return ((phase < .25).astype(float)-.25) * gain


def render(master, output, start='0', beats=None, bpm=None, *, bake_loop=False):
    raw = subprocess.check_output(['ffmpeg','-v','error','-ss',start,'-i',master,'-ac','1','-ar',str(RATE),'-f','f32le','-'])
    x = np.frombuffer(raw, dtype='<f4')
    if beats:
        count = round((beats * 60/bpm + .035) * RATE)
        if len(x) < count:
            raise ValueError(f'{master}: missing tail for seamless loop')
        x = x[:count]
    x = sosfilt(butter(2, [48,6500], fs=RATE, btype='bandpass', output='sos'), x)
    y = .59*x + .44*voice(x,30,51,True) + .8*voice(x,57,85,False)
    # Quantize before encoding, keeping peak headroom for gameplay alerts.
    y = np.tanh(y * (.135/np.sqrt(np.mean(y*y))))
    if bake_loop:
        # The menu loops the entire decoded buffer, unlike the beat scheduler.
        end = round(beats * 60/bpm * RATE)
        tail = y[end:]
        y[:len(tail)] += (tail - y[:len(tail)]) * np.linspace(1, 0, len(tail))
        y = y[:end]
        # Bring both endpoints to zero over 2 ms before lossy encoding.
        ramp = np.linspace(0, 1, round(.002 * RATE))
        y[:len(ramp)] *= ramp
        y[-len(ramp):] *= ramp[::-1]
    y = np.round(y*127)/127
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(RATE),'-ac','1','-i','-',
                    '-af','lowpass=f=6200','-c:a','libvorbis','-q:a','6',output],input=y.astype('<f4').tobytes(),check=True)


if __name__ == '__main__':
    render(*sys.argv[1:])
