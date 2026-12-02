/**
 * Real jq (jq 1.8.2, WebAssembly) over pasted JSON. The ~1.3MB engine is dynamic-imported on
 * first use, from the `inline` entry so the wasm is embedded — no asset fetch, works offline
 * in the single-file build.
 */
import type { JqInput } from 'jq-wasm/inline'

let engine: Promise<typeof import('jq-wasm/inline')> | null = null

/**
 * Run `query` over the parsed JSON documents. Several roots (NDJSON) are fed to the filter one
 * by one, as the jq CLI does with a stream of inputs. Returns compact JSON, one value per line.
 */
export async function runJq(roots: unknown[], query: string): Promise<string> {
  // the inline build decodes its embedded wasm with Uint8Array.fromBase64, falling back to node's Buffer:
  // older browsers have neither, so stand one in before the module runs
  if (!('fromBase64' in Uint8Array) && !('Buffer' in globalThis))
    (globalThis as Record<string, unknown>).Buffer = { from: (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }
  const { raw } = await (engine ??= import('jq-wasm/inline'))
  const multi = roots.length > 1
  const r = await raw(multi ? (roots as JqInput) : (roots[0] as JqInput), multi ? `.[] | (${query})` : query, ['-c'])
  if (r.exitCode !== 0) throw new Error(r.stderr.trim().split('\n')[0] || 'jq: exit ' + r.exitCode)
  return r.stdout
}
