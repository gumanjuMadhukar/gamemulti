import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runWorker } from './gameHost.mjs';

const [shard, shards] = process.argv.slice(2).map(Number);
runWorker(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist'), shard, shards);
