/// <reference types="node" />
import * as fs from 'node:fs';
import * as path from 'node:path';

import { SOUND_NAMES, synthesizeWav } from '../src/tools/synth';

const OUT_DIR = path.resolve(__dirname, '..', 'assets', 'sounds');

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const name of SOUND_NAMES) {
    const wav = synthesizeWav(name);
    const target = path.join(OUT_DIR, `${name}.wav`);
    fs.writeFileSync(target, wav);
    console.log(`Generated ${path.relative(process.cwd(), target)} (${wav.byteLength} bytes)`);
  }
}

main();
