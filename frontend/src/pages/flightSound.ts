import { useCallback, useEffect, useRef } from "react";
import { getEffectiveGameVolume, useGameVolume } from "../components/GameVolumeControl";

export type Cue = "shot" | "hit" | "miss";

export function useFlightSound() {
  const context = useRef<AudioContext | null>(null);
  const { enabled, toggleMute } = useGameVolume();

  const unlock = useCallback(() => {
    try {
      const audio = context.current ?? new AudioContext();
      context.current = audio;
      if (audio.state === "suspended") void audio.resume().catch(() => {});
    } catch {
      /* Play remains available without Web Audio. */
    }
  }, []);

  const play = useCallback((cue: Cue) => {
    const vol = getEffectiveGameVolume();
    if (vol <= 0) return;
    let audio = context.current;
    try {
      if (!audio) {
        audio = new AudioContext();
        context.current = audio;
      }
      if (audio.state === "suspended") {
        void audio.resume().catch(() => {});
      }
    } catch {
      return;
    }
    if (!audio) return;

    const now = audio.currentTime;

    if (cue === "shot") {
      // Sci-fi plasma laser pew
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(1250, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.09);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.002, 0.14 * vol), now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      osc.connect(gain).connect(audio.destination);
      osc.start(now);
      osc.stop(now + 0.09);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      return;
    }

    if (cue === "hit") {
      // Meteor Explosion: Deep sub-bass boom + filtered white-noise blast + sparkling chime
      const duration = 0.48;
      const sampleRate = audio.sampleRate;
      const bufferSize = Math.floor(sampleRate * duration);
      const noiseBuffer = audio.createBuffer(1, bufferSize, sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        // Exponential decay envelope directly in noise
        const env = Math.pow(1 - i / bufferSize, 1.8);
        data[i] = (Math.random() * 2 - 1) * env;
      }

      const noise = audio.createBufferSource();
      noise.buffer = noiseBuffer;

      const filter = audio.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(1100, now);
      filter.frequency.exponentialRampToValueAtTime(110, now + duration);

      const noiseGain = audio.createGain();
      noiseGain.gain.setValueAtTime(Math.max(0.002, 0.36 * vol), now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      noise.connect(filter).connect(noiseGain).connect(audio.destination);
      noise.start(now);
      noise.stop(now + duration);

      // Sub-bass explosion punch
      const subOsc = audio.createOscillator();
      const subGain = audio.createGain();
      subOsc.type = "sine";
      subOsc.frequency.setValueAtTime(165, now);
      subOsc.frequency.exponentialRampToValueAtTime(34, now + 0.36);

      subGain.gain.setValueAtTime(Math.max(0.002, 0.4 * vol), now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      subOsc.connect(subGain).connect(audio.destination);
      subOsc.start(now);
      subOsc.stop(now + 0.36);

      // Crystal score spark
      const sparkOsc = audio.createOscillator();
      const sparkGain = audio.createGain();
      sparkOsc.type = "triangle";
      sparkOsc.frequency.setValueAtTime(660, now + 0.04);
      sparkOsc.frequency.exponentialRampToValueAtTime(1320, now + 0.22);
      sparkGain.gain.setValueAtTime(0.08, now + 0.04);
      sparkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      sparkOsc.connect(sparkGain).connect(audio.destination);
      sparkOsc.start(now + 0.04);
      sparkOsc.stop(now + 0.22);
      return;
    }

    if (cue === "miss") {
      // Meteor crash & lose-heart alarm: heavy impact thud + two-tone descending damage buzzer
      const duration = 0.55;
      const sampleRate = audio.sampleRate;
      const bufferSize = Math.floor(sampleRate * 0.3);
      const crashBuffer = audio.createBuffer(1, bufferSize, sampleRate);
      const data = crashBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 2.2);
      }
      const crashNoise = audio.createBufferSource();
      crashNoise.buffer = crashBuffer;
      const crashFilter = audio.createBiquadFilter();
      crashFilter.type = "lowpass";
      crashFilter.frequency.setValueAtTime(420, now);
      const crashGain = audio.createGain();
      crashGain.gain.setValueAtTime(0.28, now);
      crashGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      crashNoise.connect(crashFilter).connect(crashGain).connect(audio.destination);
      crashNoise.start(now);
      crashNoise.stop(now + 0.3);

      // Damage alarm buzzer (two descending saw/square pulses: "BZZT - BWOOOM")
      const alarm1 = audio.createOscillator();
      const alarm2 = audio.createOscillator();
      const alarmGain = audio.createGain();
      alarm1.type = "sawtooth";
      alarm2.type = "square";

      alarm1.frequency.setValueAtTime(240, now);
      alarm1.frequency.setValueAtTime(155, now + 0.18);
      alarm1.frequency.exponentialRampToValueAtTime(68, now + duration);

      alarm2.frequency.setValueAtTime(233, now);
      alarm2.frequency.setValueAtTime(148, now + 0.18);
      alarm2.frequency.exponentialRampToValueAtTime(64, now + duration);

      alarmGain.gain.setValueAtTime(0.16, now);
      alarmGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      alarm1.connect(alarmGain);
      alarm2.connect(alarmGain);
      alarmGain.connect(audio.destination);

      alarm1.start(now);
      alarm2.start(now);
      alarm1.stop(now + duration);
      alarm2.stop(now + duration);
    }
  }, [enabled]);

  useEffect(() => () => {
    void context.current?.close();
    context.current = null;
  }, []);

  function toggle() {
    if (!enabled) unlock();
    toggleMute();
  }

  return { enabled, toggle, play, unlock };
}
