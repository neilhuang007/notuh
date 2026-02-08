<script lang="ts">
  import { cn } from "$lib/utils";
  import type { HTMLButtonAttributes } from "svelte/elements";

  interface Props extends HTMLButtonAttributes {
    variant?: "default" | "destructive" | "outline" | "secondary" | "ghost" | "link";
    size?: "default" | "sm" | "lg" | "icon";
    class?: string;
  }

  let {
    variant = "default",
    size = "default",
    class: className,
    children,
    ...restProps
  }: Props = $props();

  const baseStyles = "inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-neutral-400 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98]";

  const variants = {
    default: "bg-white text-neutral-900 shadow hover:bg-neutral-100",
    destructive: "bg-red-500/90 text-white shadow-sm hover:bg-red-500",
    outline: "border border-neutral-700 bg-transparent text-neutral-100 shadow-sm hover:bg-neutral-800 hover:border-neutral-600",
    secondary: "bg-neutral-800 text-neutral-100 shadow-sm hover:bg-neutral-700",
    ghost: "text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100",
    link: "text-neutral-100 underline-offset-4 hover:underline",
  };

  const sizes = {
    default: "h-9 px-4 py-2",
    sm: "h-8 rounded-md px-3 text-xs",
    lg: "h-10 rounded-md px-8",
    icon: "h-9 w-9",
  };
</script>

<button
  class={cn(baseStyles, variants[variant], sizes[size], className)}
  {...restProps}
>
  {#if children}
    {@render children()}
  {/if}
</button>
