<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import { 
    format, 
    addMonths, 
    subMonths, 
    startOfMonth, 
    endOfMonth, 
    startOfWeek, 
    endOfWeek, 
    eachDayOfInterval, 
    isSameMonth, 
    isSameDay, 
    isToday,
    addDays,
    addWeeks,
    isBefore,
    isAfter,
    startOfDay
  } from 'date-fns';
  import { fly } from 'svelte/transition';

  export let value: string | undefined = undefined;
  export let open = false;
  export let align: 'left' | 'right' = 'right';

  const dispatch = createEventDispatcher();

  let viewDate = value ? new Date(value) : new Date();
  const today = startOfDay(new Date());
  
  // Keep viewDate sync if value changes externally
  $: if (value) viewDate = new Date(value);

  $: days = (() => {
    const start = startOfWeek(startOfMonth(viewDate));
    const end = endOfWeek(endOfMonth(viewDate));
    return eachDayOfInterval({ start, end });
  })();

  function selectDate(date: Date) {
    const iso = format(date, 'yyyy-MM-dd');
    value = iso;
    dispatch('change', iso);
    dispatch('close');
  }

  function nextMonth() {
    viewDate = addMonths(viewDate, 1);
  }

  function prevMonth() {
    viewDate = subMonths(viewDate, 1);
  }

  function selectPreset(daysToAdd: number) {
    selectDate(addDays(today, daysToAdd));
  }
  
  function selectNextWeek() {
    selectDate(addWeeks(today, 1));
  }
</script>

{#if open}
  <!-- Backdrop to close -->
  <div
    class="fixed inset-0 z-[100]"
    onclick={() => { dispatch('close'); }}
    role="presentation"
  ></div>

  <!-- Calendar Popup -->
  <div 
    class="absolute z-[101] top-full {align === 'right' ? 'right-0' : 'left-0'} mt-2 rounded-xl border border-[var(--border-color)] shadow-2xl w-[300px] select-none animate-in fade-in zoom-in-95 duration-200 overflow-hidden flex flex-col"
    style="background-color: var(--bg-secondary); isolation: isolate;"
    in:fly={{ y: -10, duration: 200 }}
    onclick={(e) => e.stopPropagation()}
    role="dialog"
    aria-label="Calendar"
    tabindex="-1"
    onkeydown={() => {}}
  >
    <!-- Quick Presets -->
    <div class="grid grid-cols-4 gap-1 p-2 bg-[var(--bg-tertiary)] border-b border-[var(--border-color)]">
      <button class="h-8 rounded-lg text-[10px] font-medium bg-[var(--bg-primary)] border border-[var(--border-color)] hover:border-[var(--text-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all" onclick={() => selectPreset(0)}>Today</button>
      <button class="h-8 rounded-lg text-[10px] font-medium bg-[var(--bg-primary)] border border-[var(--border-color)] hover:border-[var(--text-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all" onclick={() => selectPreset(1)}>Tmrw</button>
      <button class="h-8 rounded-lg text-[10px] font-medium bg-[var(--bg-primary)] border border-[var(--border-color)] hover:border-[var(--text-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all" onclick={() => selectPreset(3)}>3 Days</button>
      <button class="h-8 rounded-lg text-[10px] font-medium bg-[var(--bg-primary)] border border-[var(--border-color)] hover:border-[var(--text-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all" onclick={() => selectNextWeek()}>Week</button>
    </div>

    <div class="p-3">
      <!-- Header -->
      <div class="flex items-center justify-between mb-4 px-1">
        <button 
          class="h-7 w-7 flex items-center justify-center rounded-lg hover:bg-[var(--item-bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          onclick={prevMonth}
          aria-label="Previous month"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
        </button>
        
        <span class="text-sm font-semibold text-[var(--text-primary)]">
          {format(viewDate, 'MMMM yyyy')}
        </span>

        <button 
          class="h-7 w-7 flex items-center justify-center rounded-lg hover:bg-[var(--item-bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          onclick={nextMonth}
          aria-label="Next month"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
        </button>
      </div>

      <!-- Weekdays -->
      <div class="grid grid-cols-7 mb-2">
        {#each ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as day}
          <div class="text-center text-[10px] text-[var(--text-secondary)] font-bold uppercase tracking-wider opacity-60">
            {day}
          </div>
        {/each}
      </div>

      <!-- Days -->
      <div class="grid grid-cols-7 gap-y-1 gap-x-1">
        {#each days as day}
          {@const isSelected = value ? isSameDay(day, new Date(value)) : false}
          {@const isCurrentMonth = isSameMonth(day, viewDate)}
          {@const isCurrentDay = isToday(day)}
          <!-- Calculate Range: from Today to Selected (exclusive of ends for styling, but inclusive logic) -->
          {@const selectedDate = value ? new Date(value) : null}
          {@const inRange = selectedDate && isAfter(day, today) && isBefore(day, selectedDate)}
          
          <div class="relative w-full aspect-square flex items-center justify-center group">
            {#if inRange && isCurrentMonth}
               <div class="absolute inset-x-[-2px] top-1/2 -translate-y-1/2 h-[20px] bg-[var(--text-primary)]/5 z-0"></div>
            {/if}

            <button
              class="relative h-8 w-8 rounded-lg flex items-center justify-center text-xs transition-all font-medium z-10
                {!isCurrentMonth ? 'text-[var(--text-secondary)] opacity-20' : ''}
                {isSelected 
                  ? 'bg-[var(--text-primary)] text-[var(--bg-primary)] shadow-md scale-105 font-bold' 
                  : 'text-[var(--text-primary)] hover:bg-[var(--item-bg-hover)] hover:scale-110'}
                {isCurrentDay && !isSelected ? 'ring-1 ring-[var(--text-primary)] text-[var(--text-primary)]' : ''}
              "
              onclick={() => selectDate(day)}
            >
              {format(day, 'd')}
              {#if isCurrentDay && !isSelected}
                 <div class="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-[var(--text-primary)] opacity-50"></div>
              {/if}
            </button>
          </div>
        {/each}
      </div>
    </div>
  </div>
{/if}
