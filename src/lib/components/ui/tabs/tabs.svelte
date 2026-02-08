<script lang="ts" module>
  import { setContext, getContext } from "svelte";

  const TABS_KEY = Symbol("tabs");

  export interface TabsContext {
    getValue: () => string;
    setValue: (v: string) => void;
  }

  export function getTabsContext(): TabsContext {
    return getContext(TABS_KEY);
  }
</script>

<script lang="ts">
  import { cn } from "$lib/utils";
  import type { Snippet } from "svelte";

  interface Props {
    value?: string;
    defaultValue?: string;
    onchange?: (value: string) => void;
    children: Snippet;
    class?: string;
  }

  let {
    value = $bindable(""),
    defaultValue = "",
    onchange,
    children,
    class: className,
  }: Props = $props();

  // Initialize with defaultValue if value is not provided
  $effect(() => {
    if (!value && defaultValue) {
      value = defaultValue;
    }
  });

  const ctx: TabsContext = {
    getValue: () => value,
    setValue: (v: string) => {
      value = v;
      onchange?.(v);
    }
  };

  setContext(TABS_KEY, ctx);
</script>

<div class={cn("flex flex-col", className)}>
  {@render children()}
</div>
