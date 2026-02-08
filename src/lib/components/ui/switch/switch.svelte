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
</script>

<button
  type="button"
  role="switch"
  aria-checked={checked}
  aria-label="Toggle switch"
  {disabled}
  {id}
  class={cn(
    "peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-900",
    "disabled:cursor-not-allowed disabled:opacity-50",
    checked ? "bg-white" : "bg-neutral-700",
    className
  )}
  onclick={handleClick}
>
  <span
    class={cn(
      "pointer-events-none block h-4 w-4 rounded-full shadow-lg ring-0 transition-transform",
      checked ? "translate-x-4 bg-neutral-900" : "translate-x-0 bg-neutral-400"
    )}
  ></span>
</button>