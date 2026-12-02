import { H } from './html'

export type Op = { t: 'eq'; a: number; b: number } | { t: 'del'; a: number } | { t: 'ins'; b: number }

/** Longest-common-subsequence diff of two arrays, returning aligned ops. */
export function lcsOps(a: string[], b: string[]): Op[] {
  const n = a.length,
    m = b.length
  const dp: Int32Array[] = Array.from({ length: n + 1 }, () => new Int32Array(m + 1))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const ops: Op[] = []
  let i = 0,
    j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ t: 'eq', a: i, b: j })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ t: 'del', a: i })
      i++
    } else {
      ops.push({ t: 'ins', b: j })
      j++
    }
  }
  while (i < n) {
    ops.push({ t: 'del', a: i })
    i++
  }
  while (j < m) {
    ops.push({ t: 'ins', b: j })
    j++
  }
  return ops
}

/** Word-level diff of two lines → HTML with changed spans marked. */
export function wordDiff(l: string, r: string): { left: string; right: string } {
  const toks = (s: string) => s.split(/(\s+)/).filter((x) => x !== '')
  const A = toks(l),
    B = toks(r)
  if (A.length * B.length > 40000) return { left: H(l), right: H(r) }
  const ops = lcsOps(A, B)
  let lh = '',
    rh = ''
  ops.forEach((o) => {
    if (o.t === 'eq') {
      lh += H(A[o.a])
      rh += H(B[o.b])
    } else if (o.t === 'del') {
      lh += '<span class="dchg">' + H(A[o.a]) + '</span>'
    } else {
      rh += '<span class="dchg">' + H(B[o.b]) + '</span>'
    }
  })
  return { left: lh, right: rh }
}
