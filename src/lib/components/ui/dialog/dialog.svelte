<script lang="ts">
  import { cn } from "$lib/utils";
  import type { Snippet } from "svelte";

  interface Props {
    open?: boolean;
    onclose?: () => void;
    children: Snippet;
    class?: string;
  }

  let {
    open = $bindable(false),
    onclose,
    children,
    class: className,
  }: Props = $props();

  function handleBackdropClick(e: MouseEvent) {
    if (e.target === e.currentTarget) {
      open = false;
      onclose?.();
    }
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      open = false;
      onclose?.();
    }
  }
</script>

<svelte:window onkeydown={handleKeyDown} />

{#if open}
  <div
    class={cn(
      "fixed inset-0 z-50 flex items-center justify-center",
      className
    )}
    role="dialog"
    aria-modal="true"
  >
    <!-- Backdrop -->
    <div
      class="fixed inset-0 bg-black/60 backdrop-blur-sm animate-in fade-in-0 duration-200"
      onclick={handleBackdropClick}
      role="presentation"
    ></div>

    <!-- Content wrapper -->
    <div class="relative z-50 animate-in zoom-in-95 fade-in-0 duration-200">
      {@render children()}
    </div>
  </div>
{/if}

<style>
  @keyframes fade-in-0 {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  @keyframes zoom-in-95 {
    from { transform: scale(0.95); opacity: 0; }
    to { transform: scale(1); opacity: 1; }
  }
  .animate-in {
    animation: fade-in-0 200ms ease-out, zoom-in-95 200ms ease-out;
  }
  .fade-in-0 {
    animation: fade-in-0 200ms ease-out;
  }
</style>
