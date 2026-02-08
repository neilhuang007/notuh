<script lang="ts">
  import { cn } from "$lib/utils";
  import { getTabsContext } from "./tabs.svelte";
  import type { Snippet } from "svelte";

  interface Props {
    value: string;
    children: Snippet;
    class?: string;
    disabled?: boolean;
  }

  let { value, children, class: className, disabled = false }: Props = $props();

  const ctx = getTabsContext();

  function handleClick() {
    if (!disabled) {
      ctx.setValue(value);
    }
  }

  let isSelected = $derived(ctx.getValue() === value);
</script>

<button
  type="button"
  role="tab"
  aria-selected={isSelected}
  {disabled}
  class={cn(
    "inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-all",
    "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-neutral-400",
    "disabled:pointer-events-none disabled:opacity-50",
    isSelected
      ? "bg-neutral-700 text-neutral-100 shadow-sm"
      : "text-neutral-400 hover:text-neutral-200 hover:bg-neutral-700/50",
    className
  )}
  onclick={handleClick}
>
  {@render children()}
</button>
