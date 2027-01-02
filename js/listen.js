// One turn of hands-free talking: record until the person stops speaking. Used by the talking
// screen and the help chat. Nothing is sent from here; whoever asked gets the recording.

import { audioContext, loudness, recordingSound } from './sound.js?v=46';

const LONGEST = 90_000;       // one turn of talking
const SHORTEST = 600;         // less than this is a mis-tap
const PAUSE = 1400;           // this much quiet after speaking ends the turn
const IDLE = 10_000;          // nothing said at all: stop listening, and send nothing
const TICK = 60;
const SPEECH = 0.012;         // quieter than this is never counted as speech

export const canRecord = () => Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

// How loud the microphone is, a few times a second. Null when this phone can't say, and then
// only the button ends a turn.
function meterFor(stream) {
  try {
    const context = audioContext();
    if (!context) return null;
    context.resume().catch(() => {});
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    return { level: loudness(analyser), close: () => source.disconnect() };
  } catch { return null; }
}

// Starts listening. `onReady` once the microphone is open, `onLevel(0…1)` while it listens, and
// `onEnd` exactly once unless cancelled, with { blob } or { why: 'denied' | 'broken' | 'short' | 'quiet' }.
export function listen({ onReady, onLevel, onEnd }) {
  let recorder = null;
  let stream = null;
  let meter = null;
  let timer = null;
  let over = false;

  const release = () => {
    clearInterval(timer);
    meter?.close();
    meter = null;
    stream?.getTracks().forEach((track) => track.stop());
    recordingSound(false);
  };
  const end = (result) => {
    if (over) return;
    over = true;
    release();
    onEnd(result);
  };
  const finish = () => { if (recorder?.state === 'recording') recorder.stop(); };

  (async () => {
    recordingSound(true);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      end({ why: 'denied' });
      return;
    }
    if (over) { release(); return; }               // cancelled while the phone was asking
    const chunks = [];
    const startedAt = Date.now();
    try {
      recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32_000 });
      recorder.ondataavailable = (event) => chunks.push(event.data);
      recorder.onstop = () => {
        const type = recorder.mimeType || chunks[0]?.type || 'audio/mp4';
        end(Date.now() - startedAt < SHORTEST ? { why: 'short' } : { blob: new Blob(chunks, { type }) });
      };
      recorder.start();
    } catch {
      end({ why: 'broken' });
      return;
    }
    meter = meterFor(stream);
    onReady?.();

    let floor = SPEECH / 3;       // the room's own noise, learned as we go
    let loud = 0;
    let lastLoud = 0;
    let heard = false;            // has the meter shown anything at all?
    timer = setInterval(() => {
      const now = Date.now();
      if (now - startedAt > LONGEST) { finish(); return; }
      if (!meter) return;
      const level = meter.level();
      if (level > 0) heard = true;
      else if (!heard && now - startedAt > 1500) { meter.close(); meter = null; return; }   // a dead meter
      floor = level < floor ? level : Math.min(0.03, floor * 1.01);
      if (level > Math.max(SPEECH, floor * 2.5)) { loud++; lastLoud = now; }
      onLevel?.(Math.min(1, level * 8));
      if (loud >= 4) { if (now - lastLoud > PAUSE) finish(); }
      else if (heard && now - startedAt > IDLE) {
        recorder.onstop = null;
        recorder.stop();
        end({ why: 'quiet' });
      }
    }, TICK);
  })();

  return {
    finish,
    cancel() {
      if (over) return;
      over = true;
      if (recorder?.state === 'recording') { recorder.onstop = null; recorder.stop(); }
      release();
    },
  };
}

export const base64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});
