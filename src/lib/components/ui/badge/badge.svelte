<script lang="ts">
  import { cn } from "$lib/utils";
  import type { HTMLAttributes } from "svelte/elements";

  interface Props extends HTMLAttributes<HTMLSpanElement> {
    variant?: "default" | "secondary" | "destructive" | "outline";
    color?: string;
    class?: string;
  }

  let {
    variant = "default",
    color,
    class: className,
    children,
    ...restProps
  }: Props = $props();

  const baseStyles = "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium transition-colors";

  const variants = {
    default: "bg-white/10 text-white",
    secondary: "bg-neutral-800 text-neutral-300",
    destructive: "bg-red-500/20 text-red-400",
    outline: "border border-neutral-600 text-neutral-300",
  };
</script>

<span
  class={cn(baseStyles, !color && variants[variant], className)}
  style={color ? `background-color: ${color}20; color: ${color}; border: 1px solid ${color}40;` : undefined}
  {...restProps}
>
  {#if children}
    {@render children()}
  {/if}
</span>
