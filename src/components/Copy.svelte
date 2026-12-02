<script lang="ts">
  import { copy } from '../lib/clipboard'
  let { text, label = 'copy', cls = 'btn sm' }: { text: string; label?: string; cls?: string } = $props()
  let state = $state('')
  async function go() {
    state = (await copy(text)) ? 'copied ✓' : 'failed'
    setTimeout(() => (state = ''), 1200)
  }
</script>

<button class={cls} class:copied={state === 'copied ✓'} disabled={!text} onclick={go}>{state || label}</button>
