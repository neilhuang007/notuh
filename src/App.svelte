<script lang="ts">
  import { onMount } from "svelte";
  import { getCurrentWebviewWindow, WebviewWindow } from "@tauri-apps/api/webviewWindow";
  import { register, unregister, isRegistered } from "@tauri-apps/plugin-global-shortcut";
  import { enable as enableAutostart, disable as disableAutostart, isEnabled as isAutostartEnabled } from "@tauri-apps/plugin-autostart";
  import { listen, emit } from "@tauri-apps/api/event";

  // Components
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { Switch } from "$lib/components/ui/switch";
  import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogFooter,
    DialogTitle,
    DialogDescription,
  } from "$lib/components/ui/dialog";

  // Store
  import {
    loadTodos,
    saveTodos,
    loadSettings,
    saveSettings,
    loadTabs,
    saveTabs,
    clearAllData,
    loadWindowPosition,
    saveWindowPosition,
    loadTags,
    saveTags,
    type StoredTodo,
  } from "$lib/store";

  // Types
  interface Tag {
    id: string;
    name: string;
    color: string;
  }

  interface TodoItem {
    id: string;
    text: string;
    completed: boolean;
    tags: string[];
    tabId: string;
    createdAt: Date;
    notes?: string;
    parentId?: string;
    deadline?: string;
  }

  interface UserTab {
    id: string;
    name: string;
  }

  interface HotkeyMap {
    navigate_down: string;
    navigate_up: string;
    open_notes: string;
    add_subitem: string;
    toggle_complete: string;
    delete_item: string;
    tag_item: string;
    focus_input: string;
    deselect: string;
    tab_left: string;
    tab_right: string;
    open_settings: string;
    new_tab: string;
  }

  const DEFAULT_HOTKEYS: HotkeyMap = {
    navigate_down: "ArrowDown",
    navigate_up: "ArrowUp",
    open_notes: "Enter",
    add_subitem: "Shift+Enter",
    toggle_complete: " ",
    delete_item: "Delete",
    tag_item: "t",
    focus_input: "n",
    deselect: "Escape",
    tab_left: "ArrowLeft",
    tab_right: "ArrowRight",
    open_settings: ",",
    new_tab: "Ctrl+t",
  };

  // Labels for display in settings
  const HOTKEY_LABELS: Record<keyof HotkeyMap, string> = {
    navigate_down: "Navigate Down",
    navigate_up: "Navigate Up",
    open_notes: "Open Notes",
    add_subitem: "Add Sub-item",
    toggle_complete: "Toggle Complete",
    delete_item: "Delete Item",
    tag_item: "Tag Item",
    focus_input: "New Task",
    deselect: "Deselect",
    tab_left: "Previous Tab",
    tab_right: "Next Tab",
    open_settings: "Open Settings",
    new_tab: "New Tab",
  };

  interface Settings {
    launchOnStartup: boolean;
    enableReminders: boolean;
    reminderPreference: "always" | "deadlines" | "never";
    theme: "dark" | "light";
    tagDisplayStyle: "dot" | "text";
    globalShortcut: string;
    hotkeys: HotkeyMap;
  }

  const DEFAULT_SHORTCUT = "Control+Shift+Space";

  // Auto-color palette for new tags
  const TAG_COLORS = [
    "#ef4444", "#3b82f6", "#22c55e", "#f97316", "#a855f7",
    "#ec4899", "#14b8a6", "#f59e0b", "#6366f1", "#84cc16",
    "#06b6d4", "#e11d48", "#8b5cf6", "#10b981", "#f43f5e",
  ];

  function getNextTagColor(existingTags: Tag[]): string {
    const usedColors = new Set(existingTags.map(t => t.color));
    for (const color of TAG_COLORS) {
      if (!usedColors.has(color)) return color;
    }
    return TAG_COLORS[existingTags.length % TAG_COLORS.length];
  }

  // Default tags (used on first launch)
  const DEFAULT_TAGS: Tag[] = [
    { id: "urgent", name: "Urgent", color: "#ef4444" },
    { id: "work", name: "Work", color: "#3b82f6" },
    { id: "school", name: "School", color: "#22c55e" },
    { id: "later", name: "Later", color: "#f97316" },
    { id: "deep", name: "Deep Work", color: "#a855f7" },
  ];

  import { eachDayOfInterval, subYears, startOfWeek, endOfWeek, format, isSameDay, addDays, startOfDay, parseISO, differenceInDays } from "date-fns";
  import { fly } from 'svelte/transition';
  import DatePicker from "$lib/components/ui/date-picker.svelte";

  // State
  let timelineViewDate = $state(new Date());
  let isDatePickerOpen = $state(false);
  let timelineZoom = $state<number>(7); // days to show: 3, 5, or 7
  
  let isLoaded = $state(false);
  let tags = $state<Tag[]>([]);
  let userTabs = $state<UserTab[]>([]);
  let activeTabId = $state("");
  let lastActiveTabId = $state("focus");
  let tabDirection = $state(1); // 1 for right, -1 for left
  let todos = $state<TodoItem[]>([]);
  let selectedFilterTags = $state<string[]>([]);

  // New tag input state
  let isAddingTag = $state(false);
  let newTagName = $state("");
  let newTagInputRef: HTMLInputElement | null = $state(null);

  // Tag drag-to-delete state (from filter bar) - pointer-based for Tauri
  let draggedFilterTag = $state<string | null>(null);
  let isOverTagTrash = $state(false);
  let filterTagDragActive = $state(false);
  let filterTagDragX = $state(0);
  let filterTagDragY = $state(0);
  let filterTagDragStartX = $state(0);
  let filterTagDragStartY = $state(0);

  // Task tag drag state - pointer-based for Tauri
  let taskTagDragActive = $state(false);
  let taskTagDragX = $state(0);
  let taskTagDragY = $state(0);
  let taskTagDragInfo = $state<{ taskId: string; tagId: string; tagName: string; tagColor: string } | null>(null);

  // Input state
  let inputValue = $state("");
  let inputRef: HTMLInputElement | null = $state(null);

  // Dialog & UI state
  let showClearConfirmDialog = $state(false);
  
  // Note Panel State
  let editingTodoId = $state<string | null>(null);
  let editNotes = $state("");
  let editText = $state("");
  let textareaRef: HTMLTextAreaElement | null = $state(null);
  
  // Tab creation & Dragging state
  let isEditingNewTab = $state(false);
  let newTabName = $state("");
  let newTabInputRef: HTMLInputElement | null = $state(null);
  let isDraggingTab = $state(false);
  let draggedTabId = $state<string | null>(null);
  let isOverTrash = $state(false);

  // Pointer-based tab drag state (replaces HTML5 DnD for Tauri compat)
  let pointerDragStartY = $state(0);
  let pointerDragActive = $state(false);
  let pointerDragX = $state(0);
  let pointerDragY = $state(0);

  // Tab scroll state
  let tabScrollRef: HTMLDivElement | null = $state(null);
  let canScrollLeft = $state(false);
  let canScrollRight = $state(false);

  // Shortcut recording ref
  let shortcutRecorderRef: HTMLInputElement | null = $state(null);

  // Note window debounce
  let noteDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  let skipTodosUpdateCount = 0;

  let hoveredTodo = $state<string | null>(null);

  // Sub-item creation state
  let addingSubItemParentId = $state<string | null>(null);
  let newSubItemText = $state("");
  let subItemInputRef: HTMLInputElement | null = $state(null);

  // Keyboard navigation state
  let focusedIndex = $state(-1); // -1 = nothing focused
  let taskListRef: HTMLElement | null = $state(null);

  // Hotkey rebind state
  let rebindingAction = $state<keyof HotkeyMap | null>(null);
  let rebindInputRef: HTMLInputElement | null = $state(null);

  // Completion animation state
  let justCompletedId = $state<string | null>(null);

  // Enhanced task drag state with ghost element and nesting support
  let taskDragId = $state<string | null>(null);
  let taskDragIndex = $state(-1);
  let taskDropIndex = $state(-1);
  let taskDragY = $state(0);
  let taskDragX = $state(0);
  let taskDragActive = $state(false);
  let taskDragGhostText = $state("");
  let taskDragGhostTags = $state<string[]>([]);
  let taskDragGhostCompleted = $state(false);
  let taskDragGhostIsChild = $state(false);
  let taskDragStartX = $state(0);
  let taskDragStartY = $state(0);
  let taskDragNestTarget = $state<string | null>(null); // ID of task to nest under
  let taskDragUnnest = $state(false); // true when dragging to left to un-nest
  let taskDragGhostRotation = $state(0);
  let taskDragVelocityY = $state(0);
  let lastDragY = $state(0);
  let taskDragSourceParentId = $state<string | undefined>(undefined);

  // Tag picker state
  let taggingTaskId = $state<string | null>(null);
  let draggedTag = $state<{ taskId: string; tagId: string } | null>(null);

  // Note Window State
  let noteWindowId = $state<string | null>(null);
  let isNoteWindow = $state(false);
  let isTimelinePopout = $state(false);

  // Keybinding recorder state
  let isRecordingShortcut = $state(false);
  let recordedKeys = $state<string>("");
  let currentShortcut = $state(DEFAULT_SHORTCUT);
  let recorderHasKey = $state(false);

  let settings = $state<Settings>({
    launchOnStartup: false,
    enableReminders: true,
    reminderPreference: "deadlines",
    theme: "dark",
    tagDisplayStyle: "dot",
    globalShortcut: DEFAULT_SHORTCUT,
    hotkeys: { ...DEFAULT_HOTKEYS },
  });

  // Detect Tauri vs browser environment
  const isTauri = typeof window !== 'undefined' && !!(window as any).__TAURI_INTERNALS__;

  // Computed - filter and sort todos
  const visibleTodos = $derived.by(() => {
    if (activeTabId === 'settings') return [];

    // 1. Filter by tab
    let filtered = todos.filter((t) => t.tabId === activeTabId);

    // 2. Filter by selected tags (if any)
    if (selectedFilterTags.length > 0) {
      filtered = filtered.filter((t) =>
        selectedFilterTags.every((tagId) => t.tags.includes(tagId)) || t.parentId
      );
    }

    // 3. Separate parents and children
    const parents = filtered.filter(t => !t.parentId);
    const childrenMap = new Map<string, TodoItem[]>();
    for (const t of filtered) {
      if (t.parentId) {
        const arr = childrenMap.get(t.parentId) || [];
        arr.push(t);
        childrenMap.set(t.parentId, arr);
      }
    }

    // 4. Sort parents: incomplete first, then completed
    parents.sort((a, b) => Number(a.completed) - Number(b.completed));

    // 5. Interleave: parent followed by its children
    const result: TodoItem[] = [];
    for (const parent of parents) {
      result.push(parent);
      const children = childrenMap.get(parent.id) || [];
      children.sort((a, b) => Number(a.completed) - Number(b.completed));
      result.push(...children);
    }
    return result;
  });

  const pendingCount = $derived(todos.filter((t) => !t.completed).length);
  const completedCount = $derived(todos.filter((t) => t.completed).length);
  const completionPercent = $derived(
    todos.length > 0 ? Math.round((completedCount / todos.length) * 100) : 0
  );

  const heatmapData = $derived.by(() => {
    const today = startOfDay(new Date());
    const startDate = subYears(today, 1);
    
    // Generate all days for the grid (approx 52 weeks)
    // Align start date to Sunday/Monday to make the grid nice
    const gridStart = startOfWeek(startDate);
    const gridEnd = endOfWeek(today);
    
    const days = eachDayOfInterval({ start: gridStart, end: gridEnd });
    
    // Calculate intensity for each day
    const dayData = days.map(day => {
       // Count active tasks for this day
       // A task is active if: created <= day <= deadline
       // If no deadline, we count it only on creation day? Or maybe if created <= day and not completed?
       // User requirement: "length of a task is when it is created vs when it is the deadline"
       // So we strictly filter tasks with deadlines.
       
       const count = todos.filter(t => {
          const created = startOfDay(t.createdAt);
          return isSameDay(day, created);
       }).length;
       
       return { date: day, count };
    });
    
    // Group by weeks for rendering (weeks are columns)
    const weeks: { days: { date: Date, count: number }[] }[] = [];
    let currentWeek: { date: Date, count: number }[] = [];
    
    dayData.forEach((d) => {
       currentWeek.push(d);
       if (currentWeek.length === 7) {
          weeks.push({ days: currentWeek });
          currentWeek = [];
       }
    });
    // Push last partial week if any
    if (currentWeek.length > 0) weeks.push({ days: currentWeek });
    
    return weeks;
  });

  const schedulerData = $derived.by(() => {
    // Timeline window based on zoom level
    const start = timelineZoom === 7 ? startOfWeek(timelineViewDate) : startOfDay(timelineViewDate);
    const end = addDays(start, timelineZoom - 1);
    const days = eachDayOfInterval({ start, end });
    const totalDays = timelineZoom;

    // Group tasks by Tab (Row)
    const rows = userTabs.map(tab => {
      let tasks = todos.filter(t => t.tabId === tab.id).map(t => {
        // Calculate position
        const created = startOfDay(t.createdAt);
        const deadline = t.deadline ? startOfDay(parseISO(t.deadline)) : addDays(created, 0); // default 1 day width if no deadline
        
        // Clamp to view
        if (deadline < start || created > end) return null;

        const effectiveStart = created < start ? start : created;
        const effectiveEnd = deadline > end ? end : deadline;
        
        const offsetDays = differenceInDays(effectiveStart, start);
        const durationDays = differenceInDays(effectiveEnd, effectiveStart) + 1;
        
        return {
          ...t,
          leftPct: (offsetDays / totalDays) * 100,
          widthPct: (durationDays / totalDays) * 100,
          offsetDays,
          durationDays,
          laneIndex: 0
        };
      }).filter(t => t !== null) as (TodoItem & { leftPct: number, widthPct: number, offsetDays: number, durationDays: number, laneIndex: number })[];

      // Sort by start date first, then by priority (position in todos array)
      tasks.sort((a, b) => {
          if (a.offsetDays !== b.offsetDays) return a.offsetDays - b.offsetDays;
          // Same start date: higher priority (earlier in array) first
          const aIdx = todos.findIndex(t => t.id === a.id);
          const bIdx = todos.findIndex(t => t.id === b.id);
          return aIdx - bIdx;
      });

      // Calculate vertical layout (lanes)
      const lanes: number[] = []; // stores the end day (exclusive) of the last task in this lane

      for (const task of tasks) {
          let placed = false;
          // Try to fit in existing lanes
          for (let i = 0; i < lanes.length; i++) {
              if (lanes[i] <= task.offsetDays) {
                  task.laneIndex = i;
                  lanes[i] = task.offsetDays + task.durationDays;
                  placed = true;
                  break;
              }
          }
          // If not placed, create new lane
          if (!placed) {
              task.laneIndex = lanes.length;
              lanes.push(task.offsetDays + task.durationDays);
          }
      }

      return { tab, tasks, laneCount: Math.max(1, lanes.length) };
    });

    return { start, end, days, rows };
  });

  const totalSchedulerHeight = $derived(40 + schedulerData.rows.reduce((acc, r) => acc + Math.max(56, r.laneCount * 32 + 16), 0));

  // Timeline Drag State
  let timelineDragId = $state<string | null>(null);
  let timelineDragOverTabId = $state<string | null>(null);
  let timelineDragX = $state(0);
  let timelineDragY = $state(0);
  let timelineDragTask = $derived(timelineDragId ? todos.find(t => t.id === timelineDragId) : null);
  
  // Date Picker State for Task List
  let activeDateTaskId = $state<string | null>(null);

  function handleTimelineTaskPointerDown(e: PointerEvent, taskId: string) {
    e.stopPropagation(); // prevent triggering other clicks
    const startX = e.clientX;
    const startY = e.clientY;
    let isDragging = false;

    const onPointerMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      
      if (!isDragging && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
        isDragging = true;
        timelineDragId = taskId;
      }

      if (isDragging) {
        timelineDragX = ev.clientX;
        timelineDragY = ev.clientY;

        // Detect hover over tab rows manually
        const elements = document.elementsFromPoint(ev.clientX, ev.clientY);
        const row = elements.find(el => el.hasAttribute('data-tab-id'));
        if (row) {
           timelineDragOverTabId = row.getAttribute('data-tab-id');
        } else {
           timelineDragOverTabId = null;
        }
      }
    };

    const onPointerUp = () => {
      if (isDragging && timelineDragId && timelineDragOverTabId) {
        todos = todos.map(t => t.id === timelineDragId ? { ...t, tabId: timelineDragOverTabId! } : t);
      }
      
      timelineDragId = null;
      timelineDragOverTabId = null;
      isDragging = false;
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerup', onPointerUp);
    };

    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
  }

  // Persistence & Effects
  $effect(() => {
    if (!isLoaded || !isTauri) return;
    const storedTodos: StoredTodo[] = todos.map((t) => ({
      ...t,
      createdAt: t.createdAt.toISOString(),
      deadline: t.deadline,
    }));
    saveTodos(storedTodos).then(() => {
       if (!isNoteWindow) {
         emit('todos-updated');
       }
    });
  });

  $effect(() => {
    if (!isLoaded || isNoteWindow) return;
    if (isTauri) {
      // Spread to plain object to ensure Svelte 5 proxy serializes correctly
      saveSettings({ ...settings, hotkeys: { ...settings.hotkeys } });
      // Notify note windows of theme changes
      emit('theme-changed', { theme: settings.theme });
    }

    // Apply theme class to body for global variable switching
    if (settings.theme === 'light') {
      document.body.classList.add('light');
    } else {
      document.body.classList.remove('light');
    }
  });

  // Effect to apply theme immediately when settings change
  $effect(() => {
    if (settings.theme === 'light') {
      document.body.classList.add('light');
    } else {
      document.body.classList.remove('light');
    }
  });

  $effect(() => {
    if (!isLoaded || !isTauri || isNoteWindow) return;
    saveTabs(userTabs);
  });

  $effect(() => {
    if (!isLoaded || !isTauri || isNoteWindow) return;
    saveTags(tags);
  });

  // Update tab scroll chevrons whenever tabs change
  $effect(() => {
    userTabs; // dependency
    setTimeout(updateTabScrollState, 50);
  });

  // Tag management functions
  function addTag() {
    if (!newTagName.trim()) {
      isAddingTag = false;
      return;
    }
    const newTag: Tag = {
      id: Date.now().toString(),
      name: newTagName.trim(),
      color: getNextTagColor(tags),
    };
    tags = [...tags, newTag];
    newTagName = "";
    isAddingTag = false;
  }

  function handleNewTagKeydown(e: KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      addTag();
    } else if (e.key === "Escape") {
      isAddingTag = false;
      newTagName = "";
    }
  }

  function deleteTag(tagId: string) {
    tags = tags.filter(t => t.id !== tagId);
    // Remove from all todos
    todos = todos.map(t => ({
      ...t,
      tags: t.tags.filter(id => id !== tagId),
    }));
    // Remove from filter
    selectedFilterTags = selectedFilterTags.filter(id => id !== tagId);
  }

  function handleFilterTagPointerDown(e: PointerEvent, tagId: string) {
    filterTagDragStartX = e.clientX;
    filterTagDragStartY = e.clientY;
    filterTagDragActive = false;
    const startTag = tagId;

    const onPointerMove = (ev: PointerEvent) => {
      const dx = ev.clientX - filterTagDragStartX;
      const dy = ev.clientY - filterTagDragStartY;
      if (!filterTagDragActive && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
        filterTagDragActive = true;
        draggedFilterTag = startTag;
      }
      if (filterTagDragActive) {
        filterTagDragX = ev.clientX;
        filterTagDragY = ev.clientY;
        // Check if over trash zone
        const trashEl = document.getElementById('tag-trash-zone');
        if (trashEl) {
          const rect = trashEl.getBoundingClientRect();
          isOverTagTrash = ev.clientX >= rect.left && ev.clientX <= rect.right && ev.clientY >= rect.top && ev.clientY <= rect.bottom;
        }
      }
    };

    const onPointerUp = () => {
      if (filterTagDragActive && isOverTagTrash && draggedFilterTag) {
        deleteTag(draggedFilterTag);
      }
      draggedFilterTag = null;
      filterTagDragActive = false;
      isOverTagTrash = false;
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerup', onPointerUp);
    };

    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
  }

  // Functions
  function getTagById(id: string): Tag | undefined {
    return tags.find((t) => t.id === id);
  }

  function toggleFilterTag(tagId: string) {
    if (selectedFilterTags.includes(tagId)) {
      selectedFilterTags = selectedFilterTags.filter((t) => t !== tagId);
    } else {
      selectedFilterTags = [...selectedFilterTags, tagId];
    }
  }

  function handleToggleComplete(id: string) {
    const todo = todos.find((t) => t.id === id);
    if (!todo) return;

    if (!todo.completed) {
      // Reward sequence - show animation first
      justCompletedId = id;

      // Delay the actual completion to allow user to see the reward
      // FASTER ANIMATION: 300ms instead of 600ms
      setTimeout(() => {
        todos = todos.map((t) => {
          // Complete the task itself
          if (t.id === id) return { ...t, completed: true };
          // If completing a parent, also complete all its children
          if (!todo.parentId && t.parentId === id) return { ...t, completed: true };
          return t;
        });
        justCompletedId = null;
      }, 300);
    } else {
      // Unchecking is instant
      todos = todos.map((t) => {
        if (t.id === id) return { ...t, completed: false };
        // If unchecking a parent, also uncheck all its children
        if (!todo.parentId && t.parentId === id) return { ...t, completed: false };
        return t;
      });
    }
  }

  function deleteTodo(id: string) {
    // Also delete any sub-items that belong to this task
    todos = todos.filter((t) => t.id !== id && t.parentId !== id);
    if (editingTodoId === id) editingTodoId = null;
  }

  function addTodo() {
    if (!inputValue.trim()) return;

    const newTodo: TodoItem = {
      id: Date.now().toString(),
      text: inputValue.trim(),
      completed: false,
      tags: [...selectedFilterTags], // Auto-assign current filter tags
      tabId: activeTabId,
      createdAt: new Date(),
      notes: ""
    };

    todos = [newTodo, ...todos];
    inputValue = "";
  }

  function addSubItem(parentId: string) {
    addingSubItemParentId = parentId;
    newSubItemText = "";
    setTimeout(() => subItemInputRef?.focus(), 50);
  }

  function submitSubItem() {
    if (!newSubItemText.trim() || !addingSubItemParentId) {
      addingSubItemParentId = null;
      newSubItemText = "";
      return;
    }
    const parent = todos.find(t => t.id === addingSubItemParentId);
    if (!parent) return;

    const newTodo: TodoItem = {
      id: Date.now().toString(),
      text: newSubItemText.trim(),
      completed: false,
      tags: [],
      tabId: parent.tabId,
      createdAt: new Date(),
      notes: "",
      parentId: addingSubItemParentId,
    };

    // Insert after the parent and its existing children
    const parentIndex = todos.findIndex(t => t.id === addingSubItemParentId);
    let insertIndex = parentIndex + 1;
    while (insertIndex < todos.length && todos[insertIndex].parentId === addingSubItemParentId) {
      insertIndex++;
    }
    todos = [...todos.slice(0, insertIndex), newTodo, ...todos.slice(insertIndex)];
    addingSubItemParentId = null;
    newSubItemText = "";
  }

  function handleSubItemKeydown(e: KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      submitSubItem();
      taskListRef?.focus();
    } else if (e.key === "Escape") {
      addingSubItemParentId = null;
      newSubItemText = "";
      taskListRef?.focus();
    }
  }

  // Display-friendly name for a hotkey string
  function formatHotkeyDisplay(hotkey: string): string {
    return hotkey
      .replace("ArrowDown", "↓")
      .replace("ArrowUp", "↑")
      .replace("ArrowLeft", "←")
      .replace("ArrowRight", "→")
      .replace("Shift", "⇧")
      .replace("Ctrl", "⌃")
      .replace("Alt", "⌥")
      .replace("Meta", "⌘")
      .replace("Enter", "⏎")
      .replace("Escape", "Esc")
      .replace("Delete", "Del")
      .replace("Backspace", "⌫")
      .replace(" ", "Space")
      .replace(/\+/g, " ");
  }

      function handleRebindKeydown(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();
      // Ignore modifier-only presses
      if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return;
      const captured = eventToHotkeyString(e);
      if (rebindingAction && captured) {
        settings.hotkeys[rebindingAction] = captured;
        rebindingAction = null;
      }
    }
  function startRebind(action: keyof HotkeyMap) {
    rebindingAction = action;
    setTimeout(() => rebindInputRef?.focus(), 50);
  }

  function cancelRebind() {
    rebindingAction = null;
  }

  function resetHotkey(action: keyof HotkeyMap) {
    settings.hotkeys[action] = DEFAULT_HOTKEYS[action];
  }

  // Convert a KeyboardEvent into a hotkey string like "Shift+Enter", "ArrowDown", "t"
  function eventToHotkeyString(e: KeyboardEvent): string {
    const parts: string[] = [];
    if (e.ctrlKey) parts.push("Ctrl");
    if (e.altKey) parts.push("Alt");
    if (e.shiftKey) parts.push("Shift");
    if (e.metaKey) parts.push("Meta");
    // Don't add modifier-only keys to the parts
    if (!["Control", "Alt", "Shift", "Meta"].includes(e.key)) {
      parts.push(e.key);
    }
    return parts.join("+");
  }

  // Check if a keydown event matches a hotkey string
  function matchesHotkey(e: KeyboardEvent, hotkey: string): boolean {
    return eventToHotkeyString(e) === hotkey;
  }

  function handleTaskReorderPointerDown(e: PointerEvent, todoId: string, index: number) {
    e.stopPropagation();
    e.preventDefault();

    const startX = e.clientX;
    const startY = e.clientY;
    let isDragging = false;
    let lastTime = performance.now();
    let lastY = startY;

    const todo = visibleTodos[index];
    if (!todo) return;

    // For unnest detection, use the task content area as reference (not drag handle position)
    // The drag handle is at left-0, but content starts at pl-7 (28px) for sub-items
    const taskEl = document.querySelector(`[data-todo-id="${todoId}"]`) as HTMLElement | null;
    const unnestRefX = taskEl ? taskEl.getBoundingClientRect().left + 28 : startX;

    const onPointerMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const distance = Math.sqrt(dx * dx + dy * dy);

      if (!isDragging && distance > 8) {
        isDragging = true;
        taskDragId = todoId;
        taskDragIndex = index;
        taskDragActive = true;
        taskDragStartX = startX;
        taskDragStartY = startY;
        taskDragGhostText = todo.text;
        taskDragGhostTags = [...todo.tags];
        taskDragGhostCompleted = todo.completed;
        taskDragGhostIsChild = !!todo.parentId;
        taskDragSourceParentId = todo.parentId;

        // Add dragging class to body to disable text selection
        document.body.classList.add('is-dragging-task');
      }

      if (isDragging) {
        taskDragX = ev.clientX;
        taskDragY = ev.clientY;

        // Calculate velocity for rotation effect
        const now = performance.now();
        const dt = now - lastTime;
        if (dt > 0) {
          const vy = (ev.clientY - lastY) / dt;
          taskDragVelocityY = vy;
          // Rotation based on horizontal movement and velocity
          taskDragGhostRotation = Math.max(-6, Math.min(6, dx * 0.015 + vy * 2));
        }
        lastTime = now;
        lastY = ev.clientY;
        lastDragY = ev.clientY;

        // Check if we're in the "unnest zone" (dragging far left of content area)
        const unnestThreshold = 60;
        if (todo.parentId && ev.clientX < unnestRefX - unnestThreshold) {
          taskDragUnnest = true;
          taskDragNestTarget = null;
          taskDropIndex = -1;
        } else {
          taskDragUnnest = false;

          // Find which task item we're hovering over
          const elements = document.elementsFromPoint(ev.clientX, ev.clientY);
          const item = elements.find(el => el.hasAttribute('data-todo-index'));

          if (item) {
            const hoverIndex = parseInt(item.getAttribute('data-todo-index')!);
            const hoverTodo = visibleTodos[hoverIndex];

            if (hoverTodo && hoverTodo.id !== todoId) {
              const itemRect = item.getBoundingClientRect();
              const relY = (ev.clientY - itemRect.top) / itemRect.height;

              // Zone-based detection:
              // - Top 30% (0-0.30): reorder — drop BEFORE this item
              // - Center 40% (0.30-0.70): nest as subitem (if eligible)
              // - Bottom 30% (0.70-1): reorder — drop AFTER this item
              const canNest = !hoverTodo.parentId && !todo.parentId && hoverIndex !== index;

              if (canNest && relY > 0.30 && relY < 0.70) {
                // Center zone: nest as subitem
                taskDragNestTarget = hoverTodo.id;
                taskDropIndex = -1;
              } else {
                // Edge zones: reorder
                taskDragNestTarget = null;
                if (relY < 0.5) {
                  // Top half: insert BEFORE this item
                  taskDropIndex = hoverIndex;
                } else {
                  // Bottom half: insert AFTER this item
                  taskDropIndex = hoverIndex + 1;
                }
              }
            }
          } else {
            taskDragNestTarget = null;
          }
        }
      }
    };

    const onPointerUp = () => {
      document.body.classList.remove('is-dragging-task');

      if (isDragging && taskDragId) {
        const draggedTodo = visibleTodos[taskDragIndex];

        if (draggedTodo) {
          // Handle un-nesting (drag left to remove from parent)
          if (taskDragUnnest && draggedTodo.parentId) {
            const parentTodo = todos.find(t => t.id === draggedTodo.parentId);
            if (parentTodo) {
              // Find position right after parent
              const parentIdx = todos.findIndex(t => t.id === parentTodo.id);
              const newTodos = todos.filter(t => t.id !== draggedTodo.id);
              const unnested = { ...draggedTodo, parentId: undefined };
              newTodos.splice(parentIdx + 1, 0, unnested);
              todos = newTodos;
            }
          }
          // Handle nesting (drop on right zone of another task)
          else if (taskDragNestTarget && !draggedTodo.parentId) {
            todos = todos.map(t =>
              t.id === draggedTodo.id
                ? { ...t, parentId: taskDragNestTarget! }
                : t
            );
          }
          // Handle reordering
          else if (taskDropIndex >= 0 && taskDragIndex !== taskDropIndex) {
            // Determine target level from drop position
            const targetTodo = visibleTodos[taskDropIndex] || visibleTodos[taskDropIndex - 1];
            const dropOnTopLevel = !targetTodo?.parentId;

            if (draggedTodo.parentId && dropOnTopLevel) {
              // Child dropped between top-level items → unnest and reorder
              const unnested = { ...draggedTodo, parentId: undefined };
              const newTodos = todos.filter(t => t.id !== draggedTodo.id);

              // Find insert position in the master todos array
              let insertBeforeTodo: typeof draggedTodo | undefined;
              if (taskDropIndex < visibleTodos.length) {
                for (let di = taskDropIndex; di < visibleTodos.length; di++) {
                  if (!visibleTodos[di].parentId && visibleTodos[di].id !== draggedTodo.id) {
                    insertBeforeTodo = visibleTodos[di];
                    break;
                  }
                }
              }

              if (insertBeforeTodo) {
                const toIdx = newTodos.findIndex(t => t.id === insertBeforeTodo!.id);
                newTodos.splice(toIdx >= 0 ? toIdx : newTodos.length, 0, unnested);
              } else {
                newTodos.push(unnested);
              }
              todos = newTodos;
            } else {
              // Same-level reorder (or top-level to top-level)
              const fromIdx = todos.findIndex(t => t.id === draggedTodo.id);
              if (fromIdx >= 0) {
                let insertBeforeTodo: typeof draggedTodo | undefined;

                if (taskDropIndex < visibleTodos.length) {
                  for (let di = taskDropIndex; di < visibleTodos.length; di++) {
                    if (visibleTodos[di].parentId === draggedTodo.parentId && visibleTodos[di].id !== draggedTodo.id) {
                      insertBeforeTodo = visibleTodos[di];
                      break;
                    }
                  }
                }

                const newTodos = todos.filter(t => t.id !== draggedTodo.id);
                if (insertBeforeTodo) {
                  const toIdx = newTodos.findIndex(t => t.id === insertBeforeTodo!.id);
                  newTodos.splice(toIdx >= 0 ? toIdx : newTodos.length, 0, draggedTodo);
                } else {
                  let lastIdx = -1;
                  for (let li = newTodos.length - 1; li >= 0; li--) {
                    if (newTodos[li].parentId === draggedTodo.parentId) {
                      lastIdx = li;
                      break;
                    }
                  }
                  newTodos.splice(lastIdx >= 0 ? lastIdx + 1 : newTodos.length, 0, draggedTodo);
                }
                todos = newTodos;
              }
            }
          }
        }
      }

      // Reset all drag state
      taskDragId = null;
      taskDragIndex = -1;
      taskDropIndex = -1;
      taskDragActive = false;
      taskDragGhostText = "";
      taskDragGhostTags = [];
      taskDragGhostCompleted = false;
      taskDragGhostIsChild = false;
      taskDragNestTarget = null;
      taskDragUnnest = false;
      taskDragGhostRotation = 0;
      taskDragVelocityY = 0;
      taskDragSourceParentId = undefined;

      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerup', onPointerUp);
    };

    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
  }

  // Global keyboard navigation for task list
  function handleListKeydown(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    if (el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || isRecordingShortcut) return;

    const hk = settings.hotkeys;

    if (activeTabId === 'settings') return;

    const items = visibleTodos;

    // When tag picker is open, allow number keys 1-9 to toggle tags
    if (taggingTaskId && e.key >= '1' && e.key <= '9') {
      e.preventDefault();
      const tagIndex = parseInt(e.key) - 1;
      if (tagIndex < tags.length) {
        const todo = todos.find(t => t.id === taggingTaskId);
        if (todo) {
          const tagId = tags[tagIndex].id;
          if (todo.tags.includes(tagId)) {
            todos = todos.map(t => t.id === taggingTaskId ? { ...t, tags: t.tags.filter(id => id !== tagId) } : t);
          } else {
            todos = todos.map(t => t.id === taggingTaskId ? { ...t, tags: [...t.tags, tagId] } : t);
          }
        }
      }
      return;
    }

    if (items.length === 0 && !matchesHotkey(e, hk.focus_input)) return;

    if (matchesHotkey(e, hk.navigate_down)) {
      e.preventDefault();
      if (focusedIndex < items.length - 1) focusedIndex = focusedIndex + 1;
      scrollFocusedIntoView();
    } else if (matchesHotkey(e, hk.navigate_up)) {
      e.preventDefault();
      if (focusedIndex > 0) {
        focusedIndex = focusedIndex - 1;
        scrollFocusedIntoView();
      } else if (focusedIndex === 0) {
        focusedIndex = -1;
        inputRef?.focus();
      }
    } else if (matchesHotkey(e, hk.add_subitem)) {
      // Must check add_subitem BEFORE open_notes since Shift+Enter contains Enter
      e.preventDefault();
      if (focusedIndex >= 0 && focusedIndex < items.length) {
        const item = items[focusedIndex];
        if (!item.parentId) addSubItem(item.id);
      }
    } else if (matchesHotkey(e, hk.open_notes)) {
      e.preventDefault();
      if (focusedIndex >= 0 && focusedIndex < items.length) {
        openTaskDetails(items[focusedIndex].id);
      }
    } else if (matchesHotkey(e, hk.toggle_complete)) {
      e.preventDefault();
      if (focusedIndex >= 0 && focusedIndex < items.length) {
        handleToggleComplete(items[focusedIndex].id);
      }
    } else if (matchesHotkey(e, hk.delete_item)) {
      if (focusedIndex >= 0 && focusedIndex < items.length) {
        e.preventDefault();
        deleteTodo(items[focusedIndex].id);
        const newLen = visibleTodos.length;
        if (focusedIndex >= newLen) focusedIndex = newLen - 1;
      }
    } else if (matchesHotkey(e, hk.tag_item)) {
      if (focusedIndex >= 0 && focusedIndex < items.length) {
        e.preventDefault();
        const id = items[focusedIndex].id;
        taggingTaskId = taggingTaskId === id ? null : id;
      }
    } else if (matchesHotkey(e, hk.focus_input)) {
      e.preventDefault();
      focusedIndex = -1;
      inputRef?.focus();
    } else if (matchesHotkey(e, hk.deselect)) {
      e.preventDefault();
      if (addingSubItemParentId) {
        addingSubItemParentId = null;
        newSubItemText = "";
        taskListRef?.focus();
      } else if (taggingTaskId) {
        taggingTaskId = null;
      } else {
        focusedIndex = -1;
      }
    } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
      // Printable character that didn't match any hotkey — forward to input
      inputRef?.focus();
      // Don't preventDefault — let the character reach the now-focused input
    }
  }

  function scrollFocusedIntoView() {
    setTimeout(() => {
      const el = document.querySelector(`[data-todo-index="${focusedIndex}"]`);
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 10);
  }

  // Reset focus index when switching tabs
  $effect(() => {
    activeTabId;
    focusedIndex = -1;
  });

  function handleInputKeydown(e: KeyboardEvent) {
    // Arrow down from input moves focus to first task
    if (e.key === 'ArrowDown' && visibleTodos.length > 0) {
      e.preventDefault();
      focusedIndex = 0;
      inputRef?.blur();
      taskListRef?.focus();
      scrollFocusedIntoView();
      return;
    }
    // Escape from input deselects and focuses main
    if (e.key === 'Escape') {
      e.preventDefault();
      focusedIndex = -1;
      inputRef?.blur();
      taskListRef?.focus();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      addTodo();
    }
  }

  function toggleTagOnTask(taskId: string, tagId: string) {
    todos = todos.map((t) => {
      if (t.id !== taskId) return t;
      const newTags = t.tags.includes(tagId)
        ? t.tags.filter((id) => id !== tagId)
        : [...t.tags, tagId];
      return { ...t, tags: newTags };
    });
  }

  function updateDeadline(taskId: string, date: string) {
    todos = todos.map(t => t.id === taskId ? { ...t, deadline: date } : t);
  }


  // Task Details Functions
  async function openTaskDetails(id: string) {
    if (taggingTaskId) {
      taggingTaskId = null;
      return;
    }

    // Spawn a new window for the note
    const todo = todos.find((t) => t.id === id);
    if (!todo) return;

    // Use hash routing to tell the new window it's a note editor
    const label = `note-${id}`;

    // Check if window already exists
    try {
      const existing = await WebviewWindow.getByLabel(label);
      if (existing) {
        await existing.setFocus();
        return;
      }
    } catch {}

    const webview = new WebviewWindow(label, {
      url: `index.html#/note?id=${id}`,
      title: `Note: ${todo.text}`,
      width: 400,
      height: 500,
      resizable: true,
      alwaysOnTop: true,
      decorations: false,
      shadow: true,
      transparent: true,
    });

    webview.once('tauri://created', function () {
      // webview window successfully created
    });

    webview.once('tauri://error', function (e) {
      console.error('Error creating window', e);
    });
  }

  function closeTaskDetails() {
    // This is now handled by closing the window
  }

  function insertFormatting(format: 'bold' | 'italic' | 'list' | 'todo') {
    if (!textareaRef) return;
    const start = textareaRef.selectionStart;
    const end = textareaRef.selectionEnd;
    const selected = editNotes.substring(start, end);
    let insert = '';
    let cursorOffset = 0;

    switch (format) {
      case 'bold':
        insert = `**${selected || 'text'}**`;
        cursorOffset = selected ? insert.length : 2;
        break;
      case 'italic':
        insert = `*${selected || 'text'}*`;
        cursorOffset = selected ? insert.length : 1;
        break;
      case 'list':
        insert = `\n- ${selected || 'item'}`;
        cursorOffset = insert.length;
        break;
      case 'todo':
        insert = `\n- [ ] ${selected || 'task'}`;
        cursorOffset = insert.length;
        break;
    }

    editNotes = editNotes.substring(0, start) + insert + editNotes.substring(end);
    debouncedNoteSave();
    // Restore cursor position after Svelte re-renders
    setTimeout(() => {
      if (textareaRef) {
        textareaRef.focus();
        const pos = start + cursorOffset;
        textareaRef.setSelectionRange(pos, pos);
      }
    }, 10);
  }

  async function popOutTimeline() {
    try {
      const existing = await WebviewWindow.getByLabel('timeline-view');
      if (existing) {
        await existing.setFocus();
        return;
      }
    } catch {}

    new WebviewWindow('timeline-view', {
      url: `index.html#/timeline`,
      title: `Schedule Timeline`,
      width: 1000,
      height: 700,
      resizable: true,
      alwaysOnTop: false,
      decorations: false,
      shadow: true,
    });
  }

  // Tab Management
  function startAddingTab() {
    isEditingNewTab = true;
    newTabName = "";
    setTimeout(() => newTabInputRef?.focus(), 50);
  }

  function submitNewTab() {
    if (!newTabName.trim()) {
      isEditingNewTab = false;
      return;
    }
    const newTab: UserTab = {
      id: Date.now().toString(),
      name: newTabName.trim(),
    };
    userTabs = [...userTabs, newTab];
    activeTabId = newTab.id;
    newTabName = "";
    isEditingNewTab = false;
  }

  function handleNewTabKeydown(e: KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      submitNewTab();
    } else if (e.key === "Escape") {
      isEditingNewTab = false;
      newTabName = "";
    }
  }

  function deleteTab(tabId: string) {
    if (userTabs.length <= 1) return;
    const firstRemainingTab = userTabs.find((t) => t.id !== tabId);
    if (firstRemainingTab) {
      todos = todos.map((t) =>
        t.tabId === tabId ? { ...t, tabId: firstRemainingTab.id } : t
      );
    }
    userTabs = userTabs.filter((t) => t.id !== tabId);
    if (activeTabId === tabId && firstRemainingTab) {
      activeTabId = firstRemainingTab.id;
    }
  }

  // Pointer-based drag for Tabs (works in Tauri unlike HTML5 DnD)
  function handleTabPointerDown(e: PointerEvent, tabId: string) {
    if (userTabs.length <= 1) return;
    pointerDragStartY = e.clientY;
    pointerDragActive = false;
    const startX = e.clientX;
    
    // Auto-scroll interval
    let autoScrollInterval: ReturnType<typeof setInterval> | null = null;

    const onPointerMove = (ev: PointerEvent) => {
      const deltaX = ev.clientX - startX;
      const deltaY = ev.clientY - pointerDragStartY;
      
      if (!pointerDragActive && (Math.abs(deltaX) > 10 || Math.abs(deltaY) > 10)) {
        pointerDragActive = true;
        isDraggingTab = true;
        draggedTabId = tabId;
      }
      
      if (pointerDragActive) {
        pointerDragX = ev.clientX;
        pointerDragY = ev.clientY;

        // Check for reordering
        const elements = document.elementsFromPoint(ev.clientX, ev.clientY);
        // Find the tab button under the cursor
        const targetTabButton = elements.find(el => 
          el.tagName === 'BUTTON' && 
          el.getAttribute('data-tab-id') && 
          el.getAttribute('data-tab-id') !== draggedTabId
        );
        
        if (targetTabButton) {
          const targetId = targetTabButton.getAttribute('data-tab-id');
          if (targetId) {
            const oldIndex = userTabs.findIndex(t => t.id === draggedTabId);
            const newIndex = userTabs.findIndex(t => t.id === targetId);
            
            if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
               // Reorder
               const newTabs = [...userTabs];
               const [movedTab] = newTabs.splice(oldIndex, 1);
               newTabs.splice(newIndex, 0, movedTab);
               userTabs = newTabs;
            }
          }
        }
        
        // Auto-scroll logic when dragging near edges
        if (tabScrollRef) {
           const rect = tabScrollRef.getBoundingClientRect();
           const edgeThreshold = 50;
           
           if (ev.clientX < rect.left + edgeThreshold) {
              if (!autoScrollInterval) {
                 autoScrollInterval = setInterval(() => scrollTabsLeft(), 50);
              }
           } else if (ev.clientX > rect.right - edgeThreshold) {
              if (!autoScrollInterval) {
                 autoScrollInterval = setInterval(() => scrollTabsRight(), 50);
              }
           } else {
              if (autoScrollInterval) {
                 clearInterval(autoScrollInterval);
                 autoScrollInterval = null;
              }
           }
        }

        // Check if pointer is over trash zone
        const trashEl = document.getElementById('tab-trash-zone');
        if (trashEl) {
          const rect = trashEl.getBoundingClientRect();
          isOverTrash = ev.clientX >= rect.left && ev.clientX <= rect.right && ev.clientY >= rect.top && ev.clientY <= rect.bottom;
        }
      }
    };

    const onPointerUp = () => {
      if (autoScrollInterval) {
        clearInterval(autoScrollInterval);
        autoScrollInterval = null;
      }

      if (pointerDragActive && isOverTrash && draggedTabId) {
        deleteTab(draggedTabId);
      }
      pointerDragActive = false;
      isDraggingTab = false;
      draggedTabId = null;
      isOverTrash = false;
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerup', onPointerUp);
    };

    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
  }

  function handleTaskTagPointerDown(e: PointerEvent, taskId: string, tagId: string) {
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const tag = getTagById(tagId);
    let activated = false;

    const onPointerMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!activated && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
        activated = true;
        taskTagDragActive = true;
        isDraggingTab = true;
        draggedTag = { taskId, tagId };
        taskTagDragInfo = { taskId, tagId, tagName: tag?.name || '', tagColor: tag?.color || '#888' };
      }
      if (activated) {
        taskTagDragX = ev.clientX;
        taskTagDragY = ev.clientY;
        // Check if over trash zone
        const trashEl = document.getElementById('tab-trash-zone');
        if (trashEl) {
          const rect = trashEl.getBoundingClientRect();
          isOverTrash = ev.clientX >= rect.left && ev.clientX <= rect.right && ev.clientY >= rect.top && ev.clientY <= rect.bottom;
        }
      }
    };

    const onPointerUp = () => {
      if (activated && isOverTrash && draggedTag) {
        toggleTagOnTask(draggedTag.taskId, draggedTag.tagId);
      }
      taskTagDragActive = false;
      isDraggingTab = false;
      draggedTag = null;
      taskTagDragInfo = null;
      isOverTrash = false;
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerup', onPointerUp);
    };

    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
  }

  // Tab scroll functions
  function updateTabScrollState() {
    if (!tabScrollRef) return;
    canScrollLeft = tabScrollRef.scrollLeft > 0;
    canScrollRight = tabScrollRef.scrollLeft < tabScrollRef.scrollWidth - tabScrollRef.clientWidth - 1;
  }

  function scrollTabsLeft() {
    tabScrollRef?.scrollBy({ left: -100, behavior: 'smooth' });
  }

  function scrollTabsRight() {
    tabScrollRef?.scrollBy({ left: 100, behavior: 'smooth' });
  }

  // Note window debounced save
  function debouncedNoteSave() {
    if (noteDebounceTimer) clearTimeout(noteDebounceTimer);
    noteDebounceTimer = setTimeout(() => {
      skipTodosUpdateCount++;
      todos = todos.map(t => t.id === noteWindowId ? { ...t, text: editText, notes: editNotes } : t);
    }, 400);
  }

  async function handleClearAllData() {
    await clearAllData();
    todos = [];
    tags = [...DEFAULT_TAGS];
    settings = {
      launchOnStartup: false,
      enableReminders: true,
      reminderPreference: "deadlines",
      theme: "dark",
      tagDisplayStyle: "dot",
      globalShortcut: DEFAULT_SHORTCUT,
      hotkeys: { ...DEFAULT_HOTKEYS },
    };
    userTabs = [{ id: "focus", name: "Focus" }, { id: "backlog", name: "Backlog" }];
    activeTabId = "focus";
    showClearConfirmDialog = false;
    await registerGlobalShortcut(DEFAULT_SHORTCUT);
  }

  // Keybindings Logic
  function codeToTauriKey(code: string, key: string): string | null {
    if (["Control", "Shift", "Alt", "Meta"].includes(key)) return null;
    if (code.startsWith("Key")) return code.slice(3);
    if (code.startsWith("Digit")) return code.slice(5);
    if (code.startsWith("Numpad")) return "Num" + code.slice(6);
    const specialMap: Record<string, string> = {
      Space: "Space", Enter: "Enter", Escape: "Escape", Backspace: "Backspace",
      Tab: "Tab", Delete: "Delete", ArrowUp: "ArrowUp", ArrowDown: "ArrowDown"
    };
    return specialMap[code] || key;
  }

  function buildShortcutString(e: KeyboardEvent): string | null {
    const tauriKey = codeToTauriKey(e.code, e.key);
    if (!tauriKey) return null;
    const parts: string[] = [];
    if (e.ctrlKey) parts.push("Control");
    if (e.shiftKey) parts.push("Shift");
    if (e.altKey) parts.push("Alt");
    if (e.metaKey) parts.push("Super");
    parts.push(tauriKey);
    return parts.join("+");
  }

  function formatShortcutDisplay(shortcut: string): string[] {
    return shortcut.split("+");
  }

  function handleShortcutKeydown(e: KeyboardEvent) {
    e.preventDefault();
    e.stopPropagation();

    // Use buildShortcutString for full combination (handles simultaneous presses)
    const shortcut = buildShortcutString(e);
    if (shortcut) {
      // Non-modifier key pressed - full combination captured
      recordedKeys = shortcut;
      recorderHasKey = true;
    } else {
      // Modifier-only press - show current modifiers as intermediate state
      const parts: string[] = [];
      if (e.ctrlKey) parts.push("Control");
      if (e.shiftKey) parts.push("Shift");
      if (e.altKey) parts.push("Alt");
      if (e.metaKey) parts.push("Super");
      if (parts.length > 0) {
        recordedKeys = parts.join("+");
        recorderHasKey = false;
      }
    }
  }

  async function confirmShortcut() {
    if (!recordedKeys || !recorderHasKey) return;
    await registerGlobalShortcut(recordedKeys);
    settings.globalShortcut = recordedKeys;
    currentShortcut = recordedKeys;
    isRecordingShortcut = false;
    recordedKeys = "";
    recorderHasKey = false;
  }

  async function resetShortcut() {
    await registerGlobalShortcut(DEFAULT_SHORTCUT);
    settings.globalShortcut = DEFAULT_SHORTCUT;
    currentShortcut = DEFAULT_SHORTCUT;
    isRecordingShortcut = false;
    recordedKeys = "";
  }

  function cancelRecording() {
    isRecordingShortcut = false;
    recordedKeys = "";
    recorderHasKey = false;
  }

  async function registerGlobalShortcut(shortcut: string) {
    const appWindow = getCurrentWebviewWindow();
    try {
      if (currentShortcut) {
        try {
          const wasRegistered = await isRegistered(currentShortcut);
          if (wasRegistered) await unregister(currentShortcut);
        } catch { /* ignore */ }
      }
      await register(shortcut, async (event) => {
        if (event.state === "Pressed") {
          const visible = await appWindow.isVisible();
          if (visible) await appWindow.hide();
          else {
            await appWindow.show();
            await appWindow.setFocus();
            // Force webview to grab keyboard focus (set_focus only focuses native window on Windows)
            window.focus();
            setTimeout(() => {
              window.focus();
              if (activeTabId !== 'settings' && !editingTodoId && inputRef) {
                inputRef.focus();
              } else {
                taskListRef?.focus();
              }
            }, 100);
          }
        }
      });
      currentShortcut = shortcut;
    } catch (err) { console.error("Failed to register shortcut:", err); }
  }

  async function handleAutostartToggle(enabled: boolean) {
    try {
      if (enabled) await enableAutostart();
      else await disableAutostart();
    } catch (err) { console.error("Failed to toggle autostart:", err); }
  }

  onMount(() => {
    let unlistenFocus: () => void;
    let unlistenMove: () => void;

    const handleKeyDown = async (e: KeyboardEvent) => {
      if (isRecordingShortcut || rebindingAction) return;

      const el = e.target as HTMLElement;
      const inTextInput = el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA';
      const hk = settings.hotkeys;

      // Global hotkeys — work from any focus state
      // For arrow-based tab switching, skip if actively editing text in an input with content
      const inputHasText = inTextInput && (el as HTMLInputElement).value?.length > 0;

      if (matchesHotkey(e, hk.tab_left) && !inputHasText) {
        e.preventDefault();
        const tabIds = userTabs.map(t => t.id);
        const currentIdx = tabIds.indexOf(activeTabId);
        if (currentIdx > 0) {
          tabDirection = -1;
          activeTabId = tabIds[currentIdx - 1];
          lastActiveTabId = activeTabId;
        }
        return;
      } else if (matchesHotkey(e, hk.tab_right) && !inputHasText) {
        e.preventDefault();
        const tabIds = userTabs.map(t => t.id);
        const currentIdx = tabIds.indexOf(activeTabId);
        if (currentIdx < tabIds.length - 1) {
          tabDirection = 1;
          activeTabId = tabIds[currentIdx + 1];
          lastActiveTabId = activeTabId;
        }
        return;
      } else if (matchesHotkey(e, hk.open_settings) && !inTextInput) {
        e.preventDefault();
        if (activeTabId === 'settings') {
          activeTabId = lastActiveTabId;
        } else {
          lastActiveTabId = activeTabId;
          activeTabId = 'settings';
        }
        return;
      } else if (matchesHotkey(e, hk.new_tab) && !inTextInput) {
        e.preventDefault();
        startAddingTab();
        return;
      }

      if (e.key === "Escape") {
        if (editingTodoId) closeTaskDetails();
        else if (showClearConfirmDialog) showClearConfirmDialog = false;
        else if (isEditingNewTab) isEditingNewTab = false;
        else if (taggingTaskId) taggingTaskId = null;
        else if (isTauri) {
          try { await getCurrentWebviewWindow().hide(); } catch { /* ignore */ }
        }
      }
    };

    const init = async () => {
      if (isTauri) {
        // 1. Check if we are a note window
        const currentWindow = getCurrentWebviewWindow();
        const label = currentWindow.label;
        if (label.startsWith('note-')) {
          isNoteWindow = true;
          noteWindowId = label.replace('note-', '');
          document.getElementById('app')?.classList.add('note-window');

          await loadTodos().then(loadedTodos => {
            todos = loadedTodos.map((t) => ({ ...t, tabId: (t as any).tabId || "focus", createdAt: new Date(t.createdAt), deadline: t.deadline }));
            // Initialize edit fields from loaded data
            const todo = todos.find(t => t.id === noteWindowId);
            if (todo) {
              editText = todo.text;
              editNotes = todo.notes || "";
            }
          });

          isLoaded = true;
          const savedSettings = await loadSettings();
          if (savedSettings) {
             settings = { ...settings, ...savedSettings, hotkeys: { ...DEFAULT_HOTKEYS, ...(savedSettings as any).hotkeys } };
             if (settings.theme === 'light') document.body.classList.add('light');
          }

          await listen('todos-updated', async () => {
             if (skipTodosUpdateCount > 0) {
                skipTodosUpdateCount--;
                return;
             }
             const updated = await loadTodos();
             todos = updated.map((t) => ({ ...t, tabId: (t as any).tabId || "focus", createdAt: new Date(t.createdAt), deadline: t.deadline }));
             const todo = todos.find(t => t.id === noteWindowId);
             if (todo) {
                // Only update fields if they differ from current editing state
                // to avoid cursor jumps and input interruptions during active typing
                if (editText !== todo.text) editText = todo.text;
                if (editNotes !== (todo.notes || "")) editNotes = todo.notes || "";
             }
          });

          // Listen for theme changes from main window
          await listen('theme-changed', (event: any) => {
             const theme = event.payload?.theme;
             if (theme) {
                settings.theme = theme;
                if (theme === 'light') {
                   document.body.classList.add('light');
                } else {
                   document.body.classList.remove('light');
                }
             }
          });

          return;
        }

        if (label === 'timeline-view') {
           activeTabId = 'timeline';
           isTimelinePopout = true;
           document.getElementById('app')?.classList.add('note-window');
           
           const [storedTodos, storedSettings, storedTabs, storedTags] = await Promise.all([
             loadTodos(), loadSettings(), loadTabs(), loadTags()
           ]);
           
           userTabs = storedTabs.length > 0 ? storedTabs : [{ id: "focus", name: "Focus" }, { id: "backlog", name: "Backlog" }];
           tags = storedTags.length > 0 ? storedTags : DEFAULT_TAGS;
           todos = storedTodos.map((t) => ({ ...t, tabId: (t as any).tabId || "focus", createdAt: new Date(t.createdAt), deadline: t.deadline }));
           
           if (storedSettings) {
             settings = { ...settings, ...storedSettings, hotkeys: { ...DEFAULT_HOTKEYS, ...(storedSettings as any).hotkeys } };
             if (settings.theme === 'light') document.body.classList.add('light');
           }
           
           isLoaded = true;

           // Listen for updates
           await listen('todos-updated', async () => {
              const updated = await loadTodos();
              todos = updated.map((t) => ({ ...t, tabId: (t as any).tabId || "focus", createdAt: new Date(t.createdAt), deadline: t.deadline }));
           });
           
           // Listen for theme
           await listen('theme-changed', (event: any) => {
             const theme = event.payload?.theme;
             if (theme) {
                settings.theme = theme;
                if (theme === 'light') document.body.classList.add('light');
                else document.body.classList.remove('light');
             }
           });
           
           return;
        }

        const [storedTodos, storedSettings, savedPosition, storedTabs, storedTags] = await Promise.all([
          loadTodos(), loadSettings(), loadWindowPosition(), loadTabs(), loadTags()
        ]);

        userTabs = storedTabs.length > 0 ? storedTabs : [{ id: "focus", name: "Focus" }, { id: "backlog", name: "Backlog" }];
        if (!activeTabId && userTabs.length > 0) activeTabId = userTabs[0].id;

        tags = storedTags.length > 0 ? storedTags : DEFAULT_TAGS;

        todos = storedTodos.map((t) => ({ ...t, tabId: (t as any).tabId || "focus", createdAt: new Date(t.createdAt), deadline: t.deadline }));
        if (storedSettings) {
          settings = { ...settings, ...storedSettings, hotkeys: { ...DEFAULT_HOTKEYS, ...(storedSettings as any).hotkeys } };
        }

        if (savedPosition) await currentWindow.setPosition(new (await import("@tauri-apps/api/dpi")).PhysicalPosition(savedPosition.x, savedPosition.y));

        const shortcutToRegister = settings.globalShortcut || DEFAULT_SHORTCUT;
        currentShortcut = shortcutToRegister;
        await registerGlobalShortcut(shortcutToRegister);

        try {
          const autostartState = await isAutostartEnabled();
          if (settings.launchOnStartup !== autostartState) await handleAutostartToggle(settings.launchOnStartup);
        } catch { /* autostart not available on dev */ }

        unlistenFocus = await currentWindow.onFocusChanged(({ payload: focused }) => {
          if (focused) {
            // When the window regains focus, ensure the webview has keyboard focus
            // Focus the input for immediate typing, or the main container for hotkeys
            setTimeout(() => {
              if (activeTabId !== 'settings' && !editingTodoId && inputRef) {
                inputRef.focus();
              } else {
                taskListRef?.focus();
              }
            }, 50);
          }
        });

        unlistenMove = await currentWindow.onMoved(async ({ payload: position }) => {
          await saveWindowPosition({ x: position.x, y: position.y });
        });
      } else {
        // Browser fallback for web testing
        userTabs = [{ id: "focus", name: "Focus" }, { id: "backlog", name: "Backlog" }];
        activeTabId = "focus";
        tags = [...DEFAULT_TAGS];
      }

      isLoaded = true;
      if (inputRef && activeTabId !== 'settings') inputRef.focus();
    };

    init();
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (unlistenFocus) unlistenFocus();
      if (unlistenMove) unlistenMove();
    };
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<!-- NOTE WINDOW UI -->
{#if isNoteWindow && noteWindowId}
  <main class="h-screen w-screen bg-[var(--bg-secondary)] flex flex-col overflow-hidden text-[var(--text-primary)] rounded-lg">
    <!-- Custom Title Bar -->
    <div class="flex-none h-9 flex items-center justify-between px-3 bg-[var(--bg-secondary)] border-b border-[var(--border-color)]" data-tauri-drag-region>
      <span class="text-[10px] text-[var(--text-secondary)] font-medium pointer-events-none" data-tauri-drag-region>Note</span>
      <button
        class="h-6 w-6 flex items-center justify-center rounded-md hover:bg-red-500/20 text-[var(--text-secondary)] hover:text-red-400 transition-colors"
        onclick={async () => { const w = getCurrentWebviewWindow(); await w.close(); }}
        aria-label="Close"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
    </div>

    <!-- Header -->
    <div class="flex-none p-4 border-b border-[var(--border-color)] flex flex-col gap-2">
      <input
        bind:value={editText}
        oninput={debouncedNoteSave}
        class="bg-transparent text-lg font-medium text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none border-none w-full"
        placeholder="Task title..."
      />
      <!-- Toolbar -->
      <div class="flex items-center gap-1">
        <Button variant="ghost" size="sm" class="h-7 w-7 p-0" onclick={() => insertFormatting('bold')} aria-label="Bold">
          <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"></path><path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"></path></svg>
        </Button>
        <Button variant="ghost" size="sm" class="h-7 w-7 p-0" onclick={() => insertFormatting('italic')} aria-label="Italic">
          <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><line x1="19" y1="4" x2="10" y2="4"></line><line x1="14" y1="20" x2="5" y2="20"></line><line x1="15" y1="4" x2="9" y2="20"></line></svg>
        </Button>
        <Button variant="ghost" size="sm" class="h-7 w-7 p-0" onclick={() => insertFormatting('list')} aria-label="List">
          <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
        </Button>
        <div class="w-[1px] h-4 bg-[var(--border-color)] mx-1"></div>
        <span class="text-[10px] text-[var(--text-secondary)] ml-auto">Markdown Supported</span>
      </div>
    </div>

    <!-- Body -->
    <div class="flex-1 p-4 bg-[var(--bg-tertiary)] overflow-hidden">
      <textarea
        bind:this={textareaRef}
        bind:value={editNotes}
        oninput={debouncedNoteSave}
        class="w-full h-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] resize-none outline-none font-mono leading-relaxed"
        placeholder="Add notes..."
      ></textarea>
    </div>
  </main>
{:else}
<main
  bind:this={taskListRef}
  tabindex="-1"
  class="h-screen w-screen bg-[var(--bg-primary)] flex flex-col overflow-hidden select-none font-sans text-[var(--text-primary)] transition-colors duration-300 outline-none"
  role="application"
  aria-label="Notuh Application"
  onclick={() => (taggingTaskId = null)}
  onkeydown={handleListKeydown}
>
    <!-- HEADER -->
    <header
      class="flex-none h-14 border-b border-[var(--border-color)] flex items-center px-2 bg-[var(--bg-secondary)] backdrop-blur-sm z-50 relative"
      data-tauri-drag-region
    >
      {#if isTimelinePopout}
        <!-- Popout timeline header (no tabs, just title + controls) -->
        <div class="flex-1 flex items-center gap-3 px-1" data-tauri-drag-region>
          <h2 class="text-sm font-semibold" data-tauri-drag-region>Schedule</h2>
          <div class="flex-1" data-tauri-drag-region></div>
          <div class="flex items-center gap-2">
            <div class="relative">
              <button
                class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] text-[10px] text-[var(--text-primary)] transition-colors"
                onclick={() => isDatePickerOpen = !isDatePickerOpen}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                <span>{format(timelineViewDate, 'MMM yyyy')}</span>
                <svg class="w-2.5 h-2.5 text-[var(--text-secondary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><polyline points="6 9 12 15 18 9"></polyline></svg>
              </button>
              <DatePicker
                bind:open={isDatePickerOpen}
                value={format(timelineViewDate, 'yyyy-MM-dd')}
                on:change={(e) => { timelineViewDate = parseISO(e.detail); }}
                on:close={() => { isDatePickerOpen = false; }}
              />
            </div>
            <div class="flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] overflow-hidden">
              {#each [{days: 3, label: '3D'}, {days: 5, label: '5D'}, {days: 7, label: '1W'}, {days: 14, label: '2W'}, {days: 30, label: '1M'}] as opt}
                <button
                  class="px-2 py-1 text-[10px] font-medium transition-colors {timelineZoom === opt.days ? 'bg-[var(--text-primary)] text-[var(--bg-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
                  onclick={() => timelineZoom = opt.days}
                >{opt.label}</button>
              {/each}
            </div>
          </div>
          <button
            class="h-7 w-7 rounded-lg hover:bg-red-500/10 text-[var(--text-secondary)] hover:text-red-500 flex items-center justify-center transition-colors ml-1"
            onclick={async () => { const win = getCurrentWebviewWindow(); await win.close(); }}
            aria-label="Close window"
          >
            <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      {:else}
        <!-- Normal tab bar (same for all views including inline timeline) -->
        <!-- Chevron left -->
        {#if canScrollLeft}
          <button
            class="h-7 w-6 flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0 transition-colors"
            onclick={scrollTabsLeft}
            aria-label="Scroll tabs left"
          >
            <svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/></svg>
          </button>
        {/if}

        <div
          bind:this={tabScrollRef}
          onscroll={updateTabScrollState}
          class="flex-1 flex gap-1 overflow-x-auto no-scrollbar items-center"
          data-tauri-drag-region
        >
          {#each userTabs as tab}
            <button
              data-tab-id={tab.id}
              class="group relative px-3 py-1.5 rounded-md text-sm font-medium transition-all whitespace-nowrap flex items-center gap-2 touch-none
                {activeTabId === tab.id
                  ? 'bg-[var(--item-bg-active)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}
                {draggedTabId === tab.id ? 'opacity-50' : ''}"
              onpointerdown={(e) => handleTabPointerDown(e, tab.id)}
              onclick={() => {
                if (pointerDragActive) return;
                const oldIndex = userTabs.findIndex(t => t.id === activeTabId);
                const newIndex = userTabs.findIndex(t => t.id === tab.id);
                tabDirection = newIndex > oldIndex ? 1 : -1;
                activeTabId = tab.id;
                lastActiveTabId = tab.id;
              }}
            >
              {tab.name}
            </button>
          {/each}

          {#if isEditingNewTab}
            <div class="relative animate-in fade-in zoom-in duration-200 ml-1">
              <input
                bind:this={newTabInputRef}
                bind:value={newTabName}
                onkeydown={handleNewTabKeydown}
                onblur={() => {
                   if (!newTabName.trim()) isEditingNewTab = false;
                   else submitNewTab();
                }}
                placeholder="Name..."
                class="h-7 w-24 rounded-md border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
              />
            </div>
          {:else}
            <button
              class="h-7 w-7 flex items-center justify-center rounded-md hover:bg-[var(--item-bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors ml-1 shrink-0"
              onclick={startAddingTab}
              aria-label="Add tab"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
              </svg>
            </button>
          {/if}
        </div>

        <!-- Chevron right -->
        {#if canScrollRight}
          <button
            class="h-7 w-6 flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] shrink-0 transition-colors"
            onclick={scrollTabsRight}
            aria-label="Scroll tabs right"
          >
            <svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
          </button>
        {/if}

        <!-- Back chevron (only visible when timeline is active, LEFT of divider) -->
        {#if activeTabId === 'timeline'}
          <button
            class="h-7 w-7 rounded-lg hover:bg-[var(--item-bg-hover)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors shrink-0"
            onclick={() => activeTabId = lastActiveTabId}
            aria-label="Back from timeline"
          >
            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
        {/if}

        <div class="w-[1px] h-6 bg-[var(--border-color)] mx-2 shrink-0"></div>

        <button
          class="h-8 w-8 flex items-center justify-center rounded-md hover:bg-[var(--item-bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors shrink-0 {activeTabId === 'timeline' ? 'bg-[var(--item-bg-active)] text-[var(--text-primary)]' : ''}"
          onclick={() => {
            if (activeTabId === 'timeline') {
              activeTabId = lastActiveTabId;
            } else {
              lastActiveTabId = activeTabId === 'settings' ? lastActiveTabId : activeTabId;
              activeTabId = 'timeline';
            }
          }}
          aria-label="Timeline"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/><path d="M16 18h.01"/></svg>
        </button>

        <button
          class="h-8 w-8 flex items-center justify-center rounded-md hover:bg-[var(--item-bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors shrink-0"
          onclick={() => {
            if (activeTabId === 'settings') {
              activeTabId = lastActiveTabId;
            } else {
              lastActiveTabId = activeTabId;
              activeTabId = 'settings';
            }
          }}
          aria-label="Settings"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="3"></circle>
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
          </svg>
        </button>
      {/if}
    </header>

    {#if activeTabId === 'settings'}
      <!-- SETTINGS TAB -->
      <div class="flex-1 overflow-y-auto p-6 animate-in slide-in-from-bottom-2 duration-300">
        <div class="max-w-md mx-auto space-y-8">
          <div class="flex items-center gap-2">
            <button 
              class="h-6 w-6 rounded hover:bg-[var(--item-bg-hover)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
              onclick={() => activeTabId = lastActiveTabId}
              aria-label="Back"
            >
              <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <div class="space-y-0.5">
              <h2 class="text-lg font-medium leading-none">Settings</h2>
              <p class="text-xs text-[var(--text-secondary)]">Manage your preferences and application data.</p>
            </div>
          </div>

          <div class="space-y-4">
            <h3 class="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">Appearance</h3>
            <div class="flex items-center justify-between p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]">
               <div class="space-y-0.5">
                 <span class="text-xs font-medium block">Theme</span>
                 <span class="text-[10px] text-[var(--text-secondary)] block">Select your preferred interface theme</span>
               </div>
               <button
                  class="h-8 px-3 rounded-md bg-[var(--item-bg-active)] text-xs hover:bg-[var(--item-bg-hover)] transition-colors flex items-center gap-2 border border-[var(--border-color)]"
                  onclick={() => (settings.theme = settings.theme === "dark" ? "light" : "dark")}
                  aria-label="Toggle theme"
               >
                  {#if settings.theme === "dark"}
                    <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg> Dark
                  {:else}
                    <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/></svg> Light
                  {/if}
               </button>
            </div>
            
            <div class="flex items-center justify-between p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]">
               <div class="space-y-0.5">
                 <span class="text-xs font-medium block">Tag Display</span>
                 <span class="text-[10px] text-[var(--text-secondary)] block">Choose how tags appear in the list</span>
               </div>
               <div class="flex bg-[var(--item-bg-active)] p-0.5 rounded-lg border border-[var(--border-color)]">
                 <button
                   class="px-3 py-1 text-[10px] rounded-md transition-all {settings.tagDisplayStyle === 'dot' ? 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] shadow-sm' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
                   onclick={() => (settings.tagDisplayStyle = 'dot')}
                   aria-label="Dot style"
                 >
                   Dot
                 </button>
                 <button
                   class="px-3 py-1 text-[10px] rounded-md transition-all {settings.tagDisplayStyle === 'text' ? 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] shadow-sm' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
                   onclick={() => (settings.tagDisplayStyle = 'text')}
                   aria-label="Text style"
                 >
                   Text
                 </button>
               </div>
            </div>
          </div>

          <div class="space-y-4">
            <h3 class="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">Shortcuts</h3>
            <div class="flex items-center justify-between p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]">
               <div class="space-y-0.5">
                 <span class="text-xs font-medium block">Global Hotkey</span>
                 <span class="text-[10px] text-[var(--text-secondary)] block">Toggle window visibility</span>
               </div>
               {#if isRecordingShortcut}
                 <div class="flex items-center gap-2">
                   <div class="relative h-8 min-w-[120px]">
                     <!-- Hidden input to capture keystrokes reliably -->
                     <input
                       bind:this={shortcutRecorderRef}
                       type="text"
                       readonly
                       class="absolute inset-0 opacity-0 cursor-default"
                       onkeydown={handleShortcutKeydown}
                     />
                     <div class="h-8 px-3 rounded-md bg-[var(--bg-tertiary)] text-xs flex items-center gap-1.5 border-2 border-[var(--text-primary)]/30 min-w-[120px] justify-center pointer-events-none">
                       {#if recordedKeys}
                         {#each formatShortcutDisplay(recordedKeys) as key}
                           <kbd class="px-1.5 py-0.5 rounded bg-[var(--item-bg-active)] text-[10px] font-mono border border-[var(--border-color)]">{key}</kbd>
                         {/each}
                         {#if !recorderHasKey}
                           <span class="text-[var(--text-secondary)] text-[10px] animate-pulse">+ ...</span>
                         {/if}
                       {:else}
                         <span class="text-[var(--text-secondary)] text-[10px] animate-pulse">Press keys...</span>
                       {/if}
                     </div>
                   </div>
                   <button
                     class="h-7 px-2 rounded-md bg-green-500/20 text-green-400 text-[10px] hover:bg-green-500/30 transition-colors disabled:opacity-30"
                     onclick={confirmShortcut}
                     disabled={!recordedKeys || !recorderHasKey}
                     aria-label="Confirm shortcut"
                   >
                     <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                   </button>
                   <button
                     class="h-7 px-2 rounded-md bg-red-500/20 text-red-400 text-[10px] hover:bg-red-500/30 transition-colors"
                     onclick={cancelRecording}
                     aria-label="Cancel"
                   >
                     <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                   </button>
                 </div>
               {:else}
                 <div class="flex items-center gap-2">
                   <button
                     class="h-8 px-3 rounded-md bg-[var(--item-bg-active)] text-xs hover:bg-[var(--item-bg-hover)] transition-colors flex items-center gap-1.5 border border-[var(--border-color)]"
                     onclick={() => { isRecordingShortcut = true; recordedKeys = ""; recorderHasKey = false; setTimeout(() => shortcutRecorderRef?.focus(), 50); }}
                     aria-label="Change shortcut"
                   >
                     {#each formatShortcutDisplay(currentShortcut) as key}
                       <kbd class="px-1.5 py-0.5 rounded bg-[var(--bg-tertiary)] text-[10px] font-mono border border-[var(--border-color)]">{key}</kbd>
                     {/each}
                   </button>
                   {#if currentShortcut !== DEFAULT_SHORTCUT}
                     <button
                       class="h-7 px-2 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[10px] hover:bg-[var(--item-bg-hover)] transition-colors"
                       onclick={resetShortcut}
                       aria-label="Reset to default"
                     >Reset</button>
                   {/if}
                 </div>
               {/if}
            </div>

            <!-- Task List Hotkeys -->
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-[10px] text-[var(--text-secondary)]">Task list keyboard shortcuts</span>
              </div>
              {#each Object.entries(HOTKEY_LABELS) as [action, label]}
                <div class="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]">
                  <span class="text-[11px] font-medium">{label}</span>
                  {#if rebindingAction === action}
                    <div class="flex items-center gap-1.5">
                      <div class="relative">
                        <input
                          bind:this={rebindInputRef}
                          type="text"
                          readonly
                          class="absolute inset-0 opacity-0 cursor-default"
                          onkeydown={handleRebindKeydown}
                          onblur={cancelRebind}
                        />
                        <div class="h-7 px-2.5 rounded-md bg-[var(--bg-tertiary)] text-[10px] flex items-center border-2 border-[var(--text-primary)]/30 font-mono animate-pulse">
                          Press key...
                        </div>
                      </div>
                      <button
                        class="h-6 px-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[10px] hover:bg-[var(--item-bg-hover)]"
                        onmousedown={(ev) => { ev.preventDefault(); cancelRebind(); }}
                        aria-label="Cancel rebind"
                      >
                        <svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                      </button>
                    </div>
                  {:else}
                    <div class="flex items-center gap-1.5">
                      <button
                        class="h-7 px-2.5 rounded-md bg-[var(--item-bg-active)] text-[10px] font-mono hover:bg-[var(--item-bg-hover)] transition-colors border border-[var(--border-color)]"
                        onclick={() => startRebind(action as keyof HotkeyMap)}
                      >
                        {formatHotkeyDisplay(settings.hotkeys[action as keyof HotkeyMap])}
                      </button>
                      {#if settings.hotkeys[action as keyof HotkeyMap] !== DEFAULT_HOTKEYS[action as keyof HotkeyMap]}
                        <button
                          class="h-6 px-1.5 rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[10px] hover:bg-[var(--item-bg-hover)]"
                          onclick={() => resetHotkey(action as keyof HotkeyMap)}
                          aria-label="Reset to default"
                        >
                          <svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
                        </button>
                      {/if}
                    </div>
                  {/if}
                </div>
              {/each}
            </div>
          </div>

          <div class="space-y-4">
            <h3 class="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">Startup</h3>
            <div class="flex items-center justify-between p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]">
               <div class="space-y-0.5">
                 <span class="text-xs font-medium block">Launch on Startup</span>
                 <span class="text-[10px] text-[var(--text-secondary)] block">Start app when you log in</span>
               </div>
               <Switch
                 checked={settings.launchOnStartup}
                 onchange={(checked) => { settings.launchOnStartup = checked; handleAutostartToggle(checked); }}
               />
            </div>
          </div>

          <div class="pt-3 border-t border-[var(--border-color)]">
             <Button variant="destructive" size="sm" class="h-7 text-xs" onclick={() => (showClearConfirmDialog = true)}>Clear All Data</Button>
          </div>
        </div>
      </div>
    {:else if activeTabId === 'timeline'}
      <!-- TIMELINE / HEATMAP TAB -->
      <div class="flex-1 {isTimelinePopout ? 'overflow-hidden p-4' : 'overflow-y-auto p-6'} animate-in slide-in-from-bottom-2 duration-300 bg-[var(--bg-primary)]">
        <div class="{isTimelinePopout ? 'w-full gap-4 h-full flex flex-col' : 'max-w-4xl mx-auto space-y-8'}">

          {#if !isTimelinePopout}
          <!-- Schedule header with controls (inline view only) -->
          <div class="flex items-center gap-3">
            <h2 class="text-sm font-semibold">Schedule</h2>
            <div class="flex-1"></div>
            <div class="flex items-center gap-2">
              <div class="relative">
                <button
                  class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] text-[10px] text-[var(--text-primary)] transition-colors"
                  onclick={() => isDatePickerOpen = !isDatePickerOpen}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                  <span>{format(timelineViewDate, 'MMM yyyy')}</span>
                  <svg class="w-2.5 h-2.5 text-[var(--text-secondary)]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><polyline points="6 9 12 15 18 9"></polyline></svg>
                </button>
                <DatePicker
                  bind:open={isDatePickerOpen}
                  value={format(timelineViewDate, 'yyyy-MM-dd')}
                  on:change={(e) => { timelineViewDate = parseISO(e.detail); }}
                  on:close={() => { isDatePickerOpen = false; }}
                />
              </div>
              <div class="flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] overflow-hidden">
                {#each [{days: 3, label: '3D'}, {days: 5, label: '5D'}, {days: 7, label: '1W'}] as opt}
                  <button
                    class="px-2 py-1 text-[10px] font-medium transition-colors {timelineZoom === opt.days ? 'bg-[var(--text-primary)] text-[var(--bg-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
                    onclick={() => timelineZoom = opt.days}
                  >{opt.label}</button>
                {/each}
              </div>
              <button
                class="h-7 w-7 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors flex items-center justify-center"
                onclick={popOutTimeline}
                title="Open timeline in new window"
                aria-label="Pop out timeline"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
              </button>
            </div>
          </div>
          {/if}

          <!-- 1. HEATMAP (Contribution Graph) -->
          <div class="border border-[var(--border-color)] rounded-xl bg-[var(--bg-secondary)] p-3 overflow-hidden {isTimelinePopout ? 'shrink-0' : ''}" style="{isTimelinePopout ? 'flex: 382;' : ''}">
             <div class="flex items-center justify-between mb-2">
               <h3 class="text-[10px] font-bold uppercase tracking-widest text-[var(--text-secondary)]">Activity Heatmap</h3>
             </div>
             
             <div class="overflow-x-auto pb-1 no-scrollbar">
                <div class="flex gap-0.5 min-w-max">
                   <!-- Day labels -->
                   <div class="flex flex-col gap-0.5 pt-3 text-[8px] text-[var(--text-secondary)] font-mono leading-[8px] mr-1.5 opacity-50">
                      <span class="h-[8px]"></span>
                      <span class="h-[8px]">M</span>
                      <span class="h-[8px]"></span>
                      <span class="h-[8px]">W</span>
                      <span class="h-[8px]"></span>
                      <span class="h-[8px]">F</span>
                      <span class="h-[8px]"></span>
                   </div>
                   
                   <!-- Weeks -->
                   {#each heatmapData as week}
                      <div class="flex flex-col gap-0.5">
                         {#each week.days as day}
                            {@const intensity = day.count === 0 ? 0 : day.count <= 1 ? 1 : day.count <= 3 ? 2 : day.count <= 5 ? 3 : 4}
                            {@const colorClass = 
                               intensity === 0 ? 'bg-[var(--bg-tertiary)]' :
                               intensity === 1 ? 'bg-green-900/40 border-green-800/30' :
                               intensity === 2 ? 'bg-green-700/60 border-green-600/30' :
                               intensity === 3 ? 'bg-green-500/80 border-green-400/30' :
                               'bg-green-400 border-green-300/30'
                            }
                            <div 
                               class="w-[8px] h-[8px] rounded-[1px] {colorClass} border border-transparent transition-all hover:ring-1 hover:ring-[var(--text-primary)] relative group cursor-default"
                            >
                               <div class="opacity-0 group-hover:opacity-100 transition-opacity absolute bottom-full left-1/2 -translate-x-1/2 mb-1 px-2 py-1 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded shadow-xl text-[9px] whitespace-nowrap z-50 pointer-events-none">
                                  <span class="font-bold">{day.count} started</span>
                                  <span class="text-[var(--text-secondary)] block">{format(day.date, 'MMM do')}</span>
                               </div>
                            </div>
                         {/each}
                      </div>
                   {/each}
                </div>
             </div>
          </div>

          <!-- 2. SCHEDULER TIMELINE (Drag & Drop) -->
          <div class="border border-[var(--border-color)] rounded-xl bg-[var(--bg-secondary)] overflow-hidden flex flex-col shadow-sm {isTimelinePopout ? 'min-h-0' : ''}" style="{isTimelinePopout ? 'flex: 618;' : `height: ${totalSchedulerHeight}px;`}">
             <!-- Scrollable Container -->
             <div class="overflow-auto flex-1 relative scroll-container no-scrollbar">
                <div class="relative {isTimelinePopout ? 'flex flex-col h-full' : ''}" style="min-width: {timelineZoom * 120}px; {isTimelinePopout ? 'min-height: 100%;' : ''}">
                   
                   <!-- Header Row (Sticky Top) -->
                   <div class="h-10 border-b border-[var(--border-color)] flex sticky top-0 z-20 bg-[var(--bg-tertiary)] shadow-sm">
                      <!-- Sticky Corner -->
                      <div class="w-24 shrink-0 border-r border-[var(--border-color)] flex items-center px-3 text-[10px] font-semibold text-[var(--text-secondary)] bg-[var(--bg-tertiary)] sticky left-0 z-30">
                         TAB
                      </div>
                      <!-- Days -->
                      <div class="flex-1 flex">
                         {#each schedulerData.days as day}
                            <div class="flex-1 border-r border-[var(--border-color)] last:border-r-0 flex flex-col items-center justify-center min-w-[40px]">
                               <span class="text-[8px] uppercase {isSameDay(day, new Date()) ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)] opacity-50'}">{format(day, 'EEE')}</span>
                               <span class="text-[10px] font-medium {isSameDay(day, new Date()) ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)] opacity-50'}">{format(day, 'd')}</span>
                            </div>
                         {/each}
                      </div>
                   </div>
                   
                   <!-- Body Rows -->
                   <div class="{isTimelinePopout ? 'flex flex-col flex-1' : ''}">
                      {#each schedulerData.rows as row}
                         <div
                           class="flex border-b border-[var(--border-color)] last:border-b-0 relative group/row transition-colors {timelineDragOverTabId === row.tab.id ? 'bg-[var(--item-bg-active)]' : ''} {isTimelinePopout ? 'flex-1' : ''}"
                           style="{isTimelinePopout ? `min-height: ${Math.max(56, row.laneCount * 32 + 16)}px` : `height: ${Math.max(56, row.laneCount * 32 + 16)}px`}"
                           data-tab-id={row.tab.id}
                         >
                            <!-- Row Header (Sticky Left) -->
                            <div class="w-24 shrink-0 border-r border-[var(--border-color)] bg-[var(--bg-secondary)] z-10 flex items-center px-3 text-xs font-medium truncate sticky left-0 group-hover/row:text-[var(--text-primary)] transition-colors shadow-[1px_0_5px_-2px_rgba(0,0,0,0.1)]">
                               {row.tab.name}
                            </div>
                            
                            <!-- Track -->
                            <div class="flex-1 relative bg-[var(--bg-primary)] pointer-events-none">
                               <!-- Grid lines -->
                               <div class="absolute inset-0 flex">
                                  {#each schedulerData.days as _}
                                     <div class="flex-1 border-r border-[var(--border-color)]/30 last:border-r-0"></div>
                                  {/each}
                               </div>
                               
                               <!-- Tasks -->
                               {#each row.tasks as task (task.id)}
                                  <div
                                     onpointerdown={(e) => handleTimelineTaskPointerDown(e, task.id)}
                                     ondblclick={() => openTaskDetails(task.id)}
                                     class="absolute rounded-md border text-[10px] flex items-center px-2 shadow-sm cursor-grab active:cursor-grabbing hover:brightness-110 transition-all overflow-hidden pointer-events-auto {timelineDragId === task.id ? 'opacity-30' : ''}"
                                     style="left: {task.leftPct}%; width: {task.widthPct}%; top: {task.laneIndex * 32 + 8}px; height: 28px; background-color: {task.tags.length > 0 && getTagById(task.tags[0]) ? getTagById(task.tags[0])?.color + '40' : 'var(--bg-tertiary)'}; border-color: {task.tags.length > 0 && getTagById(task.tags[0]) ? getTagById(task.tags[0])?.color : 'var(--border-color)'}; color: {task.tags.length > 0 && getTagById(task.tags[0]) ? getTagById(task.tags[0])?.color : 'var(--text-primary)'};"
                                  >
                                     <span class="truncate font-medium">{task.text}</span>
                                  </div>
                               {/each}
                            </div>
                         </div>
                      {/each}
                   </div>
                </div>
             </div>
          </div>
          
          {#if !isTimelinePopout}
          <div class="text-[10px] text-[var(--text-secondary)] italic text-center">
             Scroll horizontally to see more days. Drag tasks between rows to move them.
          </div>
          {/if}

          <!-- Ghost Task -->
          {#if timelineDragId && timelineDragTask}
            <div 
               class="fixed z-[200] pointer-events-none h-8 px-2 rounded-md border text-[10px] flex items-center shadow-xl opacity-90"
               style="left: {timelineDragX + 10}px; top: {timelineDragY + 10}px; width: 120px; background-color: {timelineDragTask.tags.length > 0 && getTagById(timelineDragTask.tags[0]) ? getTagById(timelineDragTask.tags[0])?.color + '40' : 'var(--bg-tertiary)'}; border-color: {timelineDragTask.tags.length > 0 && getTagById(timelineDragTask.tags[0]) ? getTagById(timelineDragTask.tags[0])?.color : 'var(--border-color)'}; color: {timelineDragTask.tags.length > 0 && getTagById(timelineDragTask.tags[0]) ? getTagById(timelineDragTask.tags[0])?.color : 'var(--text-primary)'};"
            >
               <span class="truncate font-medium">{timelineDragTask.text}</span>
            </div>
          {/if}

        </div>
      </div>
    {:else}
          <!-- TAG FILTERS & INPUT -->
          <div class="flex-none p-5 space-y-4 border-b border-[var(--border-color)]">
            <div class="relative">
              <div class="flex flex-wrap gap-2.5 items-center">
                {#each tags as tag}
                  {@const isSelected = selectedFilterTags.includes(tag.id)}
                  <button
                    class="inline-flex items-center rounded-md border px-3 py-1 text-[10px] font-semibold font-mono transition-all duration-300 whitespace-nowrap cursor-grab active:cursor-grabbing touch-none {selectedFilterTags.length > 0 && !isSelected ? 'opacity-30 scale-95' : 'opacity-100'} {draggedFilterTag === tag.id ? 'opacity-50' : ''}"
                    style="background-color: {tag.color}20; color: {tag.color}; border-color: {isSelected ? tag.color : 'transparent'}"
                    onpointerdown={(e) => handleFilterTagPointerDown(e, tag.id)}
                    onclick={() => { if (!filterTagDragActive) toggleFilterTag(tag.id); }}
                    aria-label="Filter by {tag.name}"
                  >{tag.name}</button>
                {/each}

                {#if isAddingTag}
                  <input
                    bind:this={newTagInputRef}
                    bind:value={newTagName}
                    onkeydown={handleNewTagKeydown}
                    onblur={() => { if (!newTagName.trim()) isAddingTag = false; else addTag(); }}
                    placeholder="Tag name..."
                    class="h-6 w-20 rounded-md border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-2 text-[10px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--text-primary)] placeholder:text-[var(--text-secondary)] font-mono"
                  />
                {:else}
                  <button
                    class="inline-flex items-center justify-center h-6 w-6 rounded-md border border-dashed border-[var(--border-color)] hover:border-[var(--text-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all"
                    onclick={() => { isAddingTag = true; setTimeout(() => newTagInputRef?.focus(), 50); }}
                    aria-label="Add tag"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                      <line x1="12" y1="5" x2="12" y2="19"></line>
                      <line x1="5" y1="12" x2="19" y2="12"></line>
                    </svg>
                  </button>
                {/if}
              </div>

              {#if draggedFilterTag}
                <div
                  id="tag-trash-zone"
                  class="absolute -bottom-10 left-0 right-0 h-8 flex items-center justify-center rounded-lg border-2 border-dashed transition-all z-10 {isOverTagTrash ? 'border-red-500 bg-red-500/10' : 'border-[var(--border-color)] bg-[var(--bg-tertiary)]/80'}"
                >
                  <span class="text-[10px] font-medium {isOverTagTrash ? 'text-red-400' : 'text-[var(--text-secondary)]'}">Drop to delete tag</span>
                </div>
              {/if}
            </div>

            <div class="relative group">
              <Input
                type="text"
                bind:ref={inputRef}
                bind:value={inputValue}
                onkeydown={handleInputKeydown}
                placeholder={`Add task to "${userTabs.find(t => t.id === activeTabId)?.name || 'Active'}"...`}
                class="h-11 rounded-lg bg-[var(--bg-primary)] px-4 py-2.5 text-xs pr-12"
              />
              <div class="absolute right-3 top-2.5 text-sm text-[var(--text-secondary)] border border-[var(--border-color)] px-2 rounded bg-[var(--bg-secondary)] h-6 flex items-center justify-center font-sans">↵</div>
            </div>
          </div>

          <!-- TASK LIST -->
          <div class="flex-1 overflow-y-auto p-3 space-y-1.5 relative overflow-x-hidden" data-task-list>
            {#key activeTabId}
            <div
              in:fly={{ x: 300 * tabDirection, duration: 300, opacity: 0 }}
              out:fly={{ x: -300 * tabDirection, duration: 300, opacity: 0 }}
              class="absolute inset-0 p-3 w-full task-list-container"
            >
            {#if isDraggingTab}
              <div id="tab-trash-zone" class="absolute inset-0 z-[60] flex flex-col items-center justify-center bg-[var(--bg-primary)]/90 backdrop-blur-sm border-2 border-dashed m-4 rounded-xl {isOverTrash ? 'border-red-500 bg-red-500/10' : 'border-[var(--border-color)]'}">
                 <div class="flex flex-col items-center gap-3 {isOverTrash ? 'text-red-500 scale-110' : 'text-[var(--text-secondary)]'} transition-all">
                    <svg class="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    <span class="text-sm font-medium">{draggedTag ? 'Drop tag to remove' : 'Drop tab to delete'}</span>
                 </div>
              </div>
            {/if}

            {#if visibleTodos.length === 0}
              <div class="h-full flex flex-col items-center justify-center text-[var(--text-secondary)] text-xs opacity-60"><p>No tasks found</p></div>
            {:else}
              {#each visibleTodos as todo, i (todo.id)}
                {#if taskDragActive && !taskDragNestTarget && !taskDragUnnest && taskDropIndex === i && taskDragIndex !== i}
                  <div class="drop-placeholder" role="presentation">
                    <div class="drop-placeholder-inner"></div>
                  </div>
                {/if}

                <!-- Task item with optional sub-item indentation -->
                <div
                  data-todo-index={i}
                  data-todo-id={todo.id}
                  class="task-item group relative flex items-center justify-between gap-3 {todo.parentId ? 'p-2.5 pl-7' : 'p-3.5 pl-5'} rounded-lg border transition-all {todo.completed ? 'opacity-40' : ''} {justCompletedId === todo.id ? 'task-success scale-[1.01]' : ''} cursor-pointer {focusedIndex === i ? 'border-[var(--text-primary)]' : 'border-transparent hover:border-[var(--border-color)]'} {taskDragId === todo.id ? 'dragging-source' : ''} {taskDragActive && taskDragId !== todo.id ? 'drag-active-sibling' : ''} {taskDragNestTarget === todo.id ? 'nest-target' : ''} {activeDateTaskId === todo.id ? 'z-[102]' : ''}"
                  style=""
                  role="listitem"
                  onmouseenter={() => hoveredTodo = todo.id}
                  onmouseleave={() => hoveredTodo = null}
                  onclick={() => { focusedIndex = i; taskListRef?.focus(); }}
                  ondblclick={() => openTaskDetails(todo.id)}
                >
                  {#if todo.parentId}
                    <!-- Sub-item corner indicator (hides on hover when drag handle shows) -->
                    <div class="sub-indent-icon absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] opacity-30 transition-opacity">
                      <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1 0 L1 5 L9 5" stroke-linecap="round" stroke-linejoin="round"/></svg>
                    </div>
                  {/if}
                  <div class="flex items-center gap-3 min-w-0 flex-1">
                    {#if justCompletedId === todo.id}
                      <div class="absolute inset-0 pointer-events-none animate-burst">
                        <div class="absolute top-0 left-1/2 w-1 h-1 bg-green-400 rounded-full transform -translate-x-1/2 -translate-y-4"></div>
                        <div class="absolute bottom-0 left-1/2 w-1 h-1 bg-green-400 rounded-full transform -translate-x-1/2 translate-y-4"></div>
                        <div class="absolute left-0 top-1/2 w-1 h-1 bg-green-400 rounded-full transform -translate-x-4 -translate-y-1/2"></div>
                        <div class="absolute right-0 top-1/2 w-1 h-1 bg-green-400 rounded-full transform translate-x-4 -translate-y-1/2"></div>
                      </div>
                    {/if}
                    <!-- Drag handle (three dots, left edge) -->
                    <div
                      class="task-drag-handle absolute left-0 top-0 bottom-0 w-5 flex items-center justify-center cursor-grab active:cursor-grabbing text-[var(--text-secondary)] transition-opacity z-10"
                      onpointerdown={(e) => { e.stopPropagation(); handleTaskReorderPointerDown(e, todo.id, i); }}
                      title={todo.parentId ? "Drag to reorder or un-nest" : "Drag to reorder, drop on item to nest"}
                    >
                      <svg width="4" height="14" viewBox="0 0 4 14" fill="currentColor" opacity="0.7">
                        <circle cx="2" cy="2" r="1"/>
                        <circle cx="2" cy="7" r="1"/>
                        <circle cx="2" cy="12" r="1"/>
                      </svg>
                    </div>
                    <!-- Checkbox (always visible) -->
                    <div class="shrink-0 {todo.parentId ? 'h-4 w-4' : 'h-5 w-5'}">
                      <button
                        class="w-full h-full rounded-md border border-[var(--text-secondary)] flex items-center justify-center transition-all {todo.completed || justCompletedId === todo.id ? 'bg-[var(--text-primary)] text-[var(--bg-primary)] border-[var(--text-primary)]' : 'bg-[var(--bg-tertiary)] hover:border-[var(--text-primary)]'}"
                        onclick={(e) => { e.stopPropagation(); handleToggleComplete(todo.id); }}
                        aria-label="Toggle completion"
                      >
                        {#if todo.completed || justCompletedId === todo.id}<svg class="w-3 h-3 stroke-[3]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><polyline points="20 6 9 17 4 12" /></svg>{/if}
                      </button>
                    </div>
                    <span class="{todo.parentId ? 'text-[11px]' : 'text-xs'} font-medium truncate {todo.completed ? 'line-through text-[var(--text-secondary)]' : ''}">{todo.text}</span>
                  </div>
                  <div class="relative flex items-center justify-end w-32 h-6 flex-none">
                    <div class="absolute right-0 flex items-center gap-1.5 transition-all {hoveredTodo === todo.id || taggingTaskId === todo.id || activeDateTaskId === todo.id ? 'opacity-0 scale-95 pointer-events-none' : 'opacity-100 scale-100'}">
                      {#if todo.deadline}
                        <span class="text-[9px] text-[var(--text-secondary)] font-mono flex items-center gap-1 mr-1" title={todo.deadline}>
                          <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                          {new Date(todo.deadline).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                        </span>
                      {/if}
                      {#each todo.tags as tagId}{@const tag = getTagById(tagId)}{#if tag}
                        {#if settings.tagDisplayStyle === 'text'}
                          <span
                            class="text-[9px] px-2 py-0.5 rounded-md font-medium border whitespace-nowrap cursor-grab active:cursor-grabbing touch-none"
                            style="background-color: {tag.color}20; color: {tag.color}; border-color: {tag.color}40"
                            onpointerdown={(e) => handleTaskTagPointerDown(e, todo.id, tagId)}
                          >
                            {tag.name}
                          </span>
                        {:else}
                          <span
                            class="w-2 h-2 rounded-full ring-2 ring-[var(--bg-primary)] cursor-grab active:cursor-grabbing touch-none"
                            style="background-color: {tag.color}"
                            onpointerdown={(e) => handleTaskTagPointerDown(e, todo.id, tagId)}
                          ></span>
                        {/if}
                      {/if}{/each}
                    </div>
                    <div class="absolute right-0 flex items-center gap-1 transition-all {hoveredTodo === todo.id || taggingTaskId === todo.id || activeDateTaskId === todo.id ? 'opacity-100' : 'opacity-0 translate-x-2 pointer-events-none'}">
                      {#if !todo.parentId}
                      <button class="h-7 w-7 rounded-lg hover:bg-[var(--item-bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors" onclick={(e) => { e.stopPropagation(); addSubItem(todo.id); }} aria-label="Add sub-item">
                         <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                      </button>
                      {/if}
                      <div class="relative">
                        <button class="h-7 w-7 rounded-lg hover:bg-[var(--item-bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors" onclick={(e) => { e.stopPropagation(); taggingTaskId = taggingTaskId === todo.id ? null : todo.id; }} aria-label="Tag task">
                           <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>
                        </button>
                        {#if taggingTaskId === todo.id}
                          <div class="absolute right-0 top-8 bg-[var(--bg-tertiary)] border border-[var(--border-color)] shadow-2xl rounded-lg p-1.5 z-[100] w-32 flex flex-col gap-0.5 animate-in slide-in-from-top-1 duration-200" onclick={(e) => e.stopPropagation()}>
                            {#each tags as tag}
                              <button class="text-[10px] text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between {todo.tags.includes(tag.id) ? 'bg-[var(--item-bg-active)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--item-bg-hover)]'}" onclick={() => toggleTagOnTask(todo.id, tag.id)} aria-label="Toggle {tag.name}">
                                <span class="flex items-center gap-2"><span class="w-2 h-2 rounded-full" style="background-color: {tag.color}"></span>{tag.name}</span>
                                {#if todo.tags.includes(tag.id)}<svg class="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>{/if}
                              </button>
                            {/each}
                          </div>
                        {/if}
                      </div>
                      <div class="relative">
                        <button 
                          class="h-7 w-7 rounded-lg hover:bg-[var(--item-bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center transition-colors {activeDateTaskId === todo.id ? 'bg-[var(--item-bg-active)] text-[var(--text-primary)]' : ''}" 
                          aria-label="Set deadline"
                          onclick={(e) => { e.stopPropagation(); activeDateTaskId = activeDateTaskId === todo.id ? null : todo.id; }}
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                        </button>
                        <DatePicker
                          open={activeDateTaskId === todo.id}
                          value={todo.deadline}
                          on:change={(e) => { updateDeadline(todo.id, e.detail); activeDateTaskId = null; }}
                          on:close={() => { activeDateTaskId = null; }}
                        />
                      </div>
                      <button class="h-7 w-7 rounded-lg hover:bg-red-500/10 text-[var(--text-secondary)] hover:text-red-500 flex items-center justify-center transition-colors" onclick={(e) => { e.stopPropagation(); deleteTodo(todo.id); }} aria-label="Delete task"><svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
                    </div>
                  </div>
                </div>
                <!-- Inline sub-item input (appears below the parent task, styled like a sub-item) -->
                {#if addingSubItemParentId === todo.id && !todo.parentId}
                  <div class="relative flex items-center gap-3 p-2.5 pl-7 rounded-lg border border-[var(--border-color)] bg-[var(--item-bg-hover)]">
                    <div class="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] opacity-30">
                      <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1 0 L1 5 L9 5" stroke-linecap="round" stroke-linejoin="round"/></svg>
                    </div>
                    <input
                      bind:this={subItemInputRef}
                      bind:value={newSubItemText}
                      onkeydown={handleSubItemKeydown}
                      onblur={() => { if (!newSubItemText.trim()) { addingSubItemParentId = null; newSubItemText = ""; } else submitSubItem(); taskListRef?.focus(); }}
                      placeholder="Add sub-item..."
                      class="flex-1 h-5 bg-transparent text-[11px] font-medium text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none border-none"
                    />
                  </div>
                {/if}
              {/each}
              {#if taskDragActive && !taskDragNestTarget && !taskDragUnnest && taskDropIndex === visibleTodos.length}
                <div class="drop-placeholder" role="presentation">
                  <div class="drop-placeholder-inner"></div>
                </div>
              {/if}
            {/if}
            </div>
            {/key}
          </div>
    {/if}

  <!-- Drag ghost indicator: Tab -->
  {#if pointerDragActive && draggedTabId}
    {@const draggedTab = userTabs.find(t => t.id === draggedTabId)}
    {#if draggedTab}
      <div
        class="fixed z-[200] pointer-events-none px-3 py-1.5 rounded-md text-sm font-medium bg-[var(--item-bg-active)] text-[var(--text-primary)] shadow-lg border border-[var(--border-color)] opacity-90"
        style="left: {pointerDragX + 12}px; top: {pointerDragY - 14}px;"
      >
        {draggedTab.name}
      </div>
    {/if}
  {/if}

  <!-- Drag ghost indicator: Filter Tag -->
  {#if filterTagDragActive && draggedFilterTag}
    {@const ghostTag = tags.find(t => t.id === draggedFilterTag)}
    {#if ghostTag}
      <div
        class="fixed z-[200] pointer-events-none px-3 py-1 rounded-md text-[10px] font-semibold font-mono border shadow-lg opacity-90"
        style="left: {filterTagDragX + 12}px; top: {filterTagDragY - 10}px; background-color: {ghostTag.color}20; color: {ghostTag.color}; border-color: {ghostTag.color}40;"
      >
        {ghostTag.name}
      </div>
    {/if}
  {/if}

  <!-- Drag ghost indicator: Task Tag -->
  {#if taskTagDragActive && taskTagDragInfo}
    <div
      class="fixed z-[200] pointer-events-none px-3 py-1 rounded-md text-[10px] font-semibold font-mono border shadow-lg opacity-90"
      style="left: {taskTagDragX + 12}px; top: {taskTagDragY - 10}px; background-color: {taskTagDragInfo.tagColor}20; color: {taskTagDragInfo.tagColor}; border-color: {taskTagDragInfo.tagColor}40;"
    >
      {taskTagDragInfo.tagName}
    </div>
  {/if}

  <!-- Drag ghost indicator: Task Item -->
  {#if taskDragActive && taskDragGhostText}
    <div
      class="task-drag-ghost"
      style="
        left: {taskDragX}px;
        top: {taskDragY}px;
        transform: translate(-50%, -50%) rotate({taskDragGhostRotation}deg);
      "
    >
      <div class="task-drag-ghost-inner {taskDragGhostIsChild ? 'is-child' : ''} {taskDragNestTarget ? 'will-nest' : ''}">
        <div class="task-drag-ghost-grip">
          <svg width="8" height="12" viewBox="0 0 8 12" fill="currentColor">
            <circle cx="2" cy="2" r="1.5"/>
            <circle cx="6" cy="2" r="1.5"/>
            <circle cx="2" cy="6" r="1.5"/>
            <circle cx="6" cy="6" r="1.5"/>
            <circle cx="2" cy="10" r="1.5"/>
            <circle cx="6" cy="10" r="1.5"/>
          </svg>
        </div>
        <div class="task-drag-ghost-checkbox {taskDragGhostCompleted ? 'completed' : ''}">
          {#if taskDragGhostCompleted}
            <svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>
          {/if}
        </div>
        <span class="task-drag-ghost-text">{taskDragGhostText}</span>
        {#if taskDragGhostTags.length > 0}
          <div class="task-drag-ghost-tags">
            {#each taskDragGhostTags.slice(0, 3) as tagId}
              {@const tag = getTagById(tagId)}
              {#if tag}
                <span class="task-drag-ghost-tag" style="background-color: {tag.color}"></span>
              {/if}
            {/each}
          </div>
        {/if}
      </div>
      <!-- Action indicator -->
      {#if taskDragNestTarget}
        <div class="task-drag-action nest">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M9 18l6-6-6-6"/>
          </svg>
          <span>Nest</span>
        </div>
      {/if}
    </div>
  {/if}

  <footer class="flex-none px-4 py-2.5 border-t border-[var(--border-color)] text-[10px] text-[var(--text-secondary)] flex justify-between items-center font-mono uppercase {isTimelinePopout ? 'hidden' : ''}">
    <span>{pendingCount} Tasks Pending</span>
    {#if focusedIndex >= 0}
      <span class="flex items-center gap-2 text-[8px] opacity-60">
        <span>↑↓ nav</span>
        <span>←→ tabs</span>
        <span>⏎ open</span>
        <span>⇧⏎ sub</span>
        <span>␣ done</span>
        <span>t tag</span>
      </span>
    {:else}
      <span class="flex items-center gap-2 text-[8px] opacity-60">
        <span>←→ tabs</span>
        <span>n new</span>
      </span>
    {/if}
    <span>{completionPercent}% Done</span>
  </footer>
</main>
{/if}

<Dialog bind:open={showClearConfirmDialog}>
  <DialogContent class="bg-[var(--bg-tertiary)] border-[var(--border-color)]">
    <DialogHeader><DialogTitle class="text-[var(--text-primary)]">Clear All Data?</DialogTitle><DialogDescription class="text-[var(--text-secondary)]">Permanently delete all tasks and reset settings.</DialogDescription></DialogHeader>
    <DialogFooter><Button variant="ghost" onclick={() => showClearConfirmDialog = false}>Cancel</Button><Button variant="destructive" onclick={handleClearAllData}>Clear All</Button></DialogFooter>
  </DialogContent>
</Dialog>

<!-- TASK DETAILS DIALOG -->
{#if editingTodoId !== null}
<Dialog open={true} onclose={closeTaskDetails}>
  <DialogContent class="bg-[var(--bg-secondary)] border-[var(--border-color)] max-w-2xl h-[80vh] flex flex-col p-0 gap-0 overflow-hidden">
    <!-- Header -->
    <div class="flex-none p-4 border-b border-[var(--border-color)] flex flex-col gap-2">
      <input 
        bind:value={editText}
        class="bg-transparent text-lg font-medium text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] outline-none border-none w-full"
        placeholder="Task title..."
      />
      <!-- Toolbar -->
      <div class="flex items-center gap-1">
        <Button variant="ghost" size="sm" class="h-7 w-7 p-0" onclick={() => insertFormatting('bold')} aria-label="Bold">
          <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"></path><path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"></path></svg>
        </Button>
        <Button variant="ghost" size="sm" class="h-7 w-7 p-0" onclick={() => insertFormatting('italic')} aria-label="Italic">
          <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><line x1="19" y1="4" x2="10" y2="4"></line><line x1="14" y1="20" x2="5" y2="20"></line><line x1="15" y1="4" x2="9" y2="20"></line></svg>
        </Button>
        <Button variant="ghost" size="sm" class="h-7 w-7 p-0" onclick={() => insertFormatting('list')} aria-label="List">
          <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
        </Button>
        <div class="w-[1px] h-4 bg-[var(--border-color)] mx-1"></div>
        <span class="text-[10px] text-[var(--text-secondary)] ml-auto">Markdown Supported</span>
      </div>
    </div>
    
    <!-- Body -->
    <div class="flex-1 p-4 bg-[var(--bg-tertiary)] overflow-hidden">
      <textarea
        bind:this={textareaRef}
        bind:value={editNotes}
        class="w-full h-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] resize-none outline-none font-mono leading-relaxed"
        placeholder="Add notes..."
      ></textarea>
    </div>

    <!-- Footer -->
    <div class="flex-none p-3 border-t border-[var(--border-color)] flex justify-end gap-2 bg-[var(--bg-secondary)]">
      <Button variant="ghost" size="sm" class="h-8" onclick={closeTaskDetails}>Close</Button>
    </div>
  </DialogContent>
</Dialog>
{/if}

<style>
  :global(body) {
    margin: 0; padding: 0; overflow: hidden;
    font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    /* Dark theme (default) - oklch based */
    --bg-primary: oklch(0.145 0 0);
    --bg-secondary: oklch(0.205 0 0);
    --bg-tertiary: oklch(0.205 0 0);
    --border-color: oklch(1 0 0 / 10%);
    --text-primary: oklch(0.985 0 0);
    --text-secondary: oklch(0.708 0 0);
    --item-bg-hover: oklch(0.269 0 0);
    --item-bg-active: oklch(0.269 0 0);
    --accent: oklch(0.488 0.243 264.376);
    --destructive: oklch(0.704 0.191 22.216);
    --ring: oklch(0.556 0 0);
    --radius: 0.625rem;
    background-color: var(--bg-primary);
    transition: background-color 0.3s ease, color 0.3s ease;

    /* Center the app in larger windows (like browsers) */
    display: flex;
    justify-content: center;
    align-items: center;
    height: 100vh;
    width: 100vw;
  }

  /* Restrict Main App to 420x660 (only for main window, note windows are flexible) */
  :global(#app) {
    width: 420px;
    height: 660px;
    position: relative;
    overflow: hidden;
    box-shadow: 0 0 20px rgba(0,0,0,0.5);
  }

  :global(#app.note-window) {
    width: 100%;
    height: 100%;
    box-shadow: none;
  }

  :global(*) {
    transition: background-color 0.3s ease, border-color 0.3s ease, color 0.3s ease;
  }

  /* Disable global transition on inputs/textareas to prevent typing lag */
  :global(input), :global(textarea) {
    transition: none !important;
  }
  :global(input:focus), :global(textarea:focus) {
    transition: border-color 0.15s ease, box-shadow 0.15s ease !important;
  }

  :global(body.light) {
    --bg-primary: oklch(1 0 0);
    --bg-secondary: oklch(0.97 0 0);
    --bg-tertiary: oklch(0.985 0 0);
    --border-color: oklch(0.922 0 0);
    --text-primary: oklch(0.145 0 0);
    --text-secondary: oklch(0.556 0 0);
    --item-bg-hover: oklch(0.97 0 0);
    --item-bg-active: oklch(0.922 0 0);
    --accent: oklch(0.205 0 0);
    --destructive: oklch(0.577 0.245 27.325);
    --ring: oklch(0.708 0 0);
  }

  :global(::-webkit-scrollbar) { width: 4px; height: 4px; }
  :global(::-webkit-scrollbar-thumb) { background: var(--border-color); border-radius: 2px; }
  .no-scrollbar::-webkit-scrollbar { display: none; }
  .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
  
  :global(.task-success) { background-color: rgba(34, 197, 94, 0.1) !important; border-color: rgba(34, 197, 94, 0.4) !important; }
  
  /* FASTER ANIMATION */
  @keyframes burst {
    0% { transform: scale(0.8); opacity: 0; }
    50% { opacity: 1; }
    100% { transform: scale(1.5); opacity: 0; }
  }
  :global(.animate-burst) { animation: burst 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards; }
  
  :global(.animate-in) { animation: animateIn 0.2s ease-out; }
  @keyframes animateIn {
    0% { opacity: 0; transform: scale(0.98); }
    100% { opacity: 1; transform: scale(1); }
  }

  /* ===== ENHANCED TASK DRAG & DROP SYSTEM ===== */

  /* Prevent text selection while dragging */
  :global(body.is-dragging-task) {
    user-select: none !important;
    cursor: grabbing !important;
  }
  :global(body.is-dragging-task *) {
    cursor: grabbing !important;
  }

  /* Task list container */
  .task-list-container {
    display: flex;
    flex-direction: column;
    gap: 6px;
    position: relative;
  }

  /* Task item transitions */
  .task-item {
    transition:
      transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1),
      opacity 0.15s ease,
      border-color 0.15s ease,
      background-color 0.15s ease,
      box-shadow 0.2s ease;
    will-change: transform;
  }

  /* Source item being dragged */
  .task-item.dragging-source {
    opacity: 0.3;
    transform: scale(0.98);
    border-color: transparent !important;
  }

  /* Siblings shift smoothly when drag is active */
  .task-item.drag-active-sibling {
    transition: transform 0.3s cubic-bezier(0.25, 1, 0.5, 1), opacity 0.2s ease;
  }

  /* Nesting target highlight - full item glow when dropping onto it */
  .task-item.nest-target {
    background: oklch(0.6 0.15 250 / 10%);
    border-color: oklch(0.6 0.15 250 / 60%) !important;
    box-shadow:
      0 0 0 1px oklch(0.6 0.15 250 / 40%),
      0 0 16px oklch(0.6 0.15 250 / 20%);
    transform: scale(1.01);
  }

  /* Drop position placeholder — dashed outline between items */
  .drop-placeholder {
    padding: 2px 0;
  }

  .drop-placeholder-inner {
    height: 36px;
    border: 2px dashed oklch(0.65 0.2 250 / 50%);
    border-radius: 8px;
    background: oklch(0.65 0.2 250 / 5%);
    transition: all 0.2s ease;
  }

  /* Hide sub-item indent icon on hover (replaced by drag handle) */
  .group:hover .sub-indent-icon {
    opacity: 0 !important;
  }

  /* Drag handle (dot grip at left edge) */
  .task-drag-handle {
    opacity: 0;
    pointer-events: none;
  }

  .group:hover .task-drag-handle {
    opacity: 0.4;
    pointer-events: auto;
  }

  .task-drag-handle:hover {
    opacity: 1 !important;
  }

  :global(body.is-dragging-task) .task-drag-handle {
    opacity: 0.5;
    pointer-events: auto;
  }

  /* ===== TASK DRAG GHOST ===== */
  .task-drag-ghost {
    position: fixed;
    z-index: 9999;
    pointer-events: none;
    transition: transform 0.05s ease-out;
  }

  .task-drag-ghost-inner {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 16px;
    background: var(--bg-secondary);
    border: 1px solid var(--border-color);
    border-radius: 10px;
    box-shadow:
      0 20px 40px -10px rgba(0, 0, 0, 0.4),
      0 10px 20px -5px rgba(0, 0, 0, 0.3),
      0 0 0 1px var(--border-color);
    backdrop-filter: blur(12px);
    min-width: 200px;
    max-width: 320px;
    transform-origin: center center;
    animation: ghostAppear 0.15s cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .task-drag-ghost-inner.is-child {
    padding-left: 28px;
  }

  .task-drag-ghost-inner.will-nest {
    border-color: oklch(0.6 0.15 250);
    box-shadow:
      0 20px 40px -10px rgba(0, 0, 0, 0.4),
      0 10px 20px -5px rgba(0, 0, 0, 0.3),
      0 0 0 2px oklch(0.6 0.15 250 / 60%),
      0 0 30px oklch(0.6 0.15 250 / 30%);
  }

  @keyframes ghostAppear {
    0% {
      opacity: 0;
      transform: scale(0.9);
    }
    100% {
      opacity: 1;
      transform: scale(1);
    }
  }

  .task-drag-ghost-grip {
    color: var(--text-secondary);
    opacity: 0.5;
    flex-shrink: 0;
  }

  .task-drag-ghost-checkbox {
    width: 18px;
    height: 18px;
    border-radius: 5px;
    border: 1.5px solid var(--text-secondary);
    background: var(--bg-tertiary);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    color: var(--bg-primary);
  }

  .task-drag-ghost-checkbox.completed {
    background: var(--text-primary);
    border-color: var(--text-primary);
  }

  .task-drag-ghost-text {
    font-size: 12px;
    font-weight: 500;
    color: var(--text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex: 1;
  }

  .task-drag-ghost-tags {
    display: flex;
    gap: 4px;
    flex-shrink: 0;
  }

  .task-drag-ghost-tag {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    box-shadow: 0 0 4px currentColor;
  }

  /* Action indicator badges */
  .task-drag-action {
    position: absolute;
    bottom: -8px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px 10px;
    border-radius: 12px;
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    animation: actionBadgeAppear 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
    white-space: nowrap;
  }

  .task-drag-action.nest {
    background: oklch(0.6 0.15 250);
    color: white;
    box-shadow: 0 4px 12px oklch(0.6 0.15 250 / 50%);
  }


  @keyframes actionBadgeAppear {
    0% {
      opacity: 0;
      transform: translateX(-50%) translateY(8px) scale(0.8);
    }
    100% {
      opacity: 1;
      transform: translateX(-50%) translateY(0) scale(1);
    }
  }

  /* Light theme adjustments */
  :global(body.light) .task-drag-ghost-inner {
    box-shadow:
      0 20px 40px -10px rgba(0, 0, 0, 0.15),
      0 10px 20px -5px rgba(0, 0, 0, 0.1),
      0 0 0 1px var(--border-color);
  }

  :global(body.light) .task-item.nest-target {
    background: oklch(0.6 0.2 250 / 8%);
    border-color: oklch(0.6 0.2 250 / 50%) !important;
  }

  :global(body.light) .drop-placeholder-inner {
    border-color: oklch(0.5 0.2 250 / 50%);
    background: oklch(0.5 0.2 250 / 5%);
  }
</style>