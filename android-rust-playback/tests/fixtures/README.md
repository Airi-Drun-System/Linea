Synthetic test tones, generated solely to test decoder semantics. No copyrighted music, recordings or external audio.

Mono (0.7 s, 16 kHz): ffmpeg -f lavfi -i 'aevalsrc=0.12*sin(2*PI*(200*t+17*t*t)):s=16000:d=0.7' -c:a pcm_s16le probe.wav
Stereo (0.2 s, 44.1 kHz): ffmpeg -f lavfi -i 'aevalsrc=0.1*sin(2*PI*(501*t+40*t*t))|0.07*sin(2*PI*(973*t+5*t*t)):s=44100:d=0.2' -c:a pcm_s16le stereo.wav
MP3 from the respective generated WAV: -c:a libmp3lame -q:a 4 (mono) or 5 (stereo).
FLAC: -c:a flac.
AAC-LC M4A: -c:a aac -b:a 32k (mono) or 64k (stereo).
Original mono WAV kept to test bit-exact FLAC samples; stereo WAV can be regenerated with above formula.
