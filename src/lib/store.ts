import { load } from "@tauri-apps/plugin-store";

const STORE_PATH = "notuh-data.json";

let storeInstance: Awaited<ReturnType<typeof load>> | null = null;

async function getStore() {
  if (!storeInstance) {
    storeInstance = await load(STORE_PATH, { autoSave: true, defaults: {} });
  }
  return storeInstance;
}

export interface StoredTodo {
  id: string;
  text: string;
  completed: boolean;
  tags: string[];
  notes?: string;
  createdAt: string; // ISO string for serialization
  parentId?: string;
  deadline?: string; // ISO string for deadline
}

export interface HotkeyMap {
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

export interface StoredSettings {
  launchOnStartup: boolean;
  enableReminders: boolean;
  reminderPreference: "always" | "deadlines" | "never";
  theme: "dark" | "light";
  tagDisplayStyle: "dot" | "text";
  globalShortcut: string;
  hotkeys?: HotkeyMap;
}

export interface StoredTab {
  id: string;
  name: string;
}

export async function loadTodos(): Promise<StoredTodo[]> {
  try {
    const store = await getStore();
    const todos = await store.get<StoredTodo[]>("todos");
    return todos ?? [];
  } catch (error) {
    console.error("Failed to load todos:", error);
    return [];
  }
}

export async function saveTodos(todos: StoredTodo[]): Promise<void> {
  try {
    const store = await getStore();
    await store.set("todos", todos);
    await store.save();
  } catch (error) {
    console.error("Failed to save todos:", error);
  }
}

export async function loadTabs(): Promise<StoredTab[]> {
  try {
    const store = await getStore();
    const tabs = await store.get<StoredTab[]>("tabs");
    return tabs ?? [{ id: "focus", name: "Focus" }, { id: "backlog", name: "Backlog" }];
  } catch (error) {
    console.error("Failed to load tabs:", error);
    return [{ id: "focus", name: "Focus" }, { id: "backlog", name: "Backlog" }];
  }
}

export async function saveTabs(tabs: StoredTab[]): Promise<void> {
  try {
    const store = await getStore();
    await store.set("tabs", tabs);
    await store.save();
  } catch (error) {
    console.error("Failed to save tabs:", error);
  }
}

export async function loadSettings(): Promise<StoredSettings | null> {
  try {
    const store = await getStore();
    const settings = await store.get<StoredSettings>("settings");
    return settings ?? null;
  } catch (error) {
    console.error("Failed to load settings:", error);
    return null;
  }
}

export async function saveSettings(settings: StoredSettings): Promise<void> {
  try {
    const store = await getStore();
    await store.set("settings", settings);
    await store.save();
  } catch (error) {
    console.error("Failed to save settings:", error);
  }
}

export async function clearAllData(): Promise<void> {
  try {
    const store = await getStore();
    await store.clear();
    await store.save();
  } catch (error) {
    console.error("Failed to clear data:", error);
  }
}

export interface WindowPosition {
  x: number;
  y: number;
}

export async function loadWindowPosition(): Promise<WindowPosition | null> {
  try {
    const store = await getStore();
    const pos = await store.get<WindowPosition>("windowPosition");
    return pos ?? null;
  } catch (error) {
    console.error("Failed to load window position:", error);
    return null;
  }
}

export async function saveWindowPosition(position: WindowPosition): Promise<void> {
  try {
    const store = await getStore();
    await store.set("windowPosition", position);
    await store.save();
  } catch (error) {
    console.error("Failed to save window position:", error);
  }
}

export interface StoredTag {
  id: string;
  name: string;
  color: string;
}

export async function loadTags(): Promise<StoredTag[]> {
  try {
    const store = await getStore();
    const tags = await store.get<StoredTag[]>("tags");
    return tags ?? [];
  } catch (error) {
    console.error("Failed to load tags:", error);
    return [];
  }
}

export async function saveTags(tags: StoredTag[]): Promise<void> {
  try {
    const store = await getStore();
    await store.set("tags", tags);
    await store.save();
  } catch (error) {
    console.error("Failed to save tags:", error);
  }
}
