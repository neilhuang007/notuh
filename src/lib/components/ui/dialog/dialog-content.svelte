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
    "w-full max-w-md rounded-xl border border-neutral-800 bg-neutral-900 p-6 shadow-2xl",
    className
  )}
>
  {@render children()}
</div>
