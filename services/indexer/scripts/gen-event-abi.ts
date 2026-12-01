/** Writes src/chain/event-abi.generated.ts from the compiled Foundry artifacts (run after forge build). */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderGeneratedModule } from '../src/chain/event-sources.ts';

const out = join(import.meta.dirname, '..', 'src', 'chain', 'event-abi.generated.ts');
writeFileSync(out, renderGeneratedModule());
console.log(`wrote ${out}`);
