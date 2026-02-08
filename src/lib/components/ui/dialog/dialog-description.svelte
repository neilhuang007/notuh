<script lang="ts">
  import { cn } from "$lib/utils";
  import type { Snippet } from "svelte";

  interface Props {
    children: Snippet;
    class?: string;
  }

  let { children, class: className }: Props = $props();
</script>

<p class={cn("text-sm text-neutral-400 mt-1.5", className)}>
  {@render children()}
</p>
