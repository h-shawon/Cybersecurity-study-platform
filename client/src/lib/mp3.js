// The length of an MP3 in seconds, counted from its frame headers, so it is
// known without loading the sound into an audio element.
const BITRATES = {
  1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

export function mp3Seconds(buffer) {
  const b = new Uint8Array(buffer);
  let i = 0;
  // Skip an ID3 tag at the start.
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) i = 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]);
  let seconds = 0;
  while (i + 4 <= b.length) {
    const version = (b[i + 1] >> 3) & 3; // 3: MPEG 1, 2: MPEG 2, 0: MPEG 2.5
    const layer3 = ((b[i + 1] >> 1) & 3) === 1;
    const rate = RATES[version]?.[(b[i + 2] >> 2) & 3];
    const bitrate = BITRATES[version === 3 ? 1 : 2][b[i + 2] >> 4];
    if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0 || !layer3 || !rate || !bitrate) { i += 1; continue; }
    const samples = version === 3 ? 1152 : 576;
    seconds += samples / rate;
    i += Math.floor((samples / 8) * bitrate * 1000 / rate) + ((b[i + 2] >> 1) & 1);
  }
  return seconds;
}
