<script lang="ts">
  import { cn } from "$lib/utils";
  import { getTabsContext } from "./tabs.svelte";
  import type { Snippet } from "svelte";

  interface Props {
    value: string;
    children: Snippet;
    class?: string;
  }

  let { value, children, class: className }: Props = $props();

  const ctx = getTabsContext();
  let isSelected = $derived(ctx.getValue() === value);
</script>

{#if isSelected}
  <div
    role="tabpanel"
    class={cn("mt-2 focus-visible:outline-none", className)}
  >
    {@render children()}
  </div>
{/if}
