import {defineConfig} from 'vitest/config';
// Dedicated advisory replay; do not enlarge normal CI test discovery.
export default defineConfig({test:{environment:'node',include:['benchmarks/insight/insR01AnnotatedReplay.cert.test.js'],testTimeout:240000,passWithNoTests:false}});
