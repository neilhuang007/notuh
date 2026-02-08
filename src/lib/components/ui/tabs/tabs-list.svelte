<script lang="ts">
  import { cn } from "$lib/utils";
  import type { Snippet } from "svelte";

  interface Props {
    children: Snippet;
    class?: string;
  }

  let { children, class: className }: Props = $props();
</script>

<div
  class={cn(
    "inline-flex h-9 items-center justify-start gap-1 rounded-lg bg-neutral-800/50 p-1",
    className
  )}
  role="tablist"
>
  {@render children()}
</div>
