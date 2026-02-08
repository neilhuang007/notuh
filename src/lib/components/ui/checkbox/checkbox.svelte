<script lang="ts">
  import { cn } from "$lib/utils";

  interface Props {
    checked?: boolean;
    disabled?: boolean;
    class?: string;
    onchange?: (checked: boolean) => void;
    id?: string;
  }

  let {
    checked = $bindable(false),
    disabled = false,
    class: className,
    onchange,
    id,
  }: Props = $props();

  function handleClick() {
    if (!disabled) {
      checked = !checked;
      onchange?.(checked);
    }
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      handleClick();
    }
  }
</script>

<button
  type="button"
  role="checkbox"
  aria-checked={checked}
  {disabled}
  {id}
  class={cn(
    "peer h-4 w-4 shrink-0 rounded border border-neutral-600 bg-transparent transition-all duration-200",
    "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-neutral-400",
    "disabled:cursor-not-allowed disabled:opacity-50",
    "hover:border-neutral-500",
    checked && "bg-white border-white",
    className
  )}
  onclick={handleClick}
  onkeydown={handleKeyDown}
>
  {#if checked}
    <svg
      class="h-full w-full text-neutral-900"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="2.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="M4 8l3 3 5-6" />
    </svg>
  {/if}
</button>
