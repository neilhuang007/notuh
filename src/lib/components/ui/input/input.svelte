<script lang="ts">
  import { cn } from "$lib/utils";
  import type { HTMLInputAttributes } from "svelte/elements";

  interface Props extends HTMLInputAttributes {
    class?: string;
    value?: string;
    ref?: HTMLInputElement | null;
  }

  let {
    class: className,
    value = $bindable(""),
    ref = $bindable(null),
    ...restProps
  }: Props = $props();
</script>

<input
  bind:this={ref}
  bind:value
  class={cn(
    "flex h-9 w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2 text-sm text-[var(--text-primary)]",
    "placeholder:text-[var(--text-secondary)]",
    "focus:outline-none focus:ring-1 focus:ring-[var(--text-primary)]/20 focus:border-[var(--text-primary)]/30",
    "disabled:cursor-not-allowed disabled:opacity-50",
    "transition-all duration-150",
    className
  )}
  {...restProps}
/>
