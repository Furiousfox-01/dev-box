import { svelte } from '@sveltejs/vite-plugin-svelte'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { defineConfig } from 'vite'
import { networkInterfaces } from 'node:os'

// Two build modes:
//   npm run build   -> normal Vite output in dist/ (hashed assets)
//   SINGLE=1 build  -> one self-contained dist/index.html (double-click, offline)
const single = process.env.SINGLE === '1'

// A page can't read the machine's LAN IP (browsers hide it), so the build stamps it in for the
// To Phone tool's default. ponytail: stale after switching networks until the next build.
const lanIp = Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address ?? ''

export default defineConfig({
  base: './', // relative asset URLs, so dist/ works served from any subpath
  plugins: [svelte(), ...(single ? [viteSingleFile()] : [])],
  define: { __BUILD_LAN_IP__: JSON.stringify(lanIp) },
  build: {
    target: 'esnext',
    cssCodeSplit: !single,
  },
})
