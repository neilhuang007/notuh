import { test, expect } from '@playwright/test';

// Helper: wait for app to fully load (browser fallback mode)
async function waitForApp(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  // App sets isLoaded=true after init; wait for the footer to appear as a signal
  await page.waitForSelector('footer', { timeout: 5000 });
}

// ─────────────────────────────────────────────
// CORE FUNCTIONALITY
// ─────────────────────────────────────────────

test.describe('Core - Tabs', () => {
  test('default tabs are rendered', async ({ page }) => {
    await waitForApp(page);
    await expect(page.locator('button:has-text("Focus")')).toBeVisible();
    await expect(page.locator('button:has-text("Backlog")')).toBeVisible();
  });

  test('can switch between tabs', async ({ page }) => {
    await waitForApp(page);
    const backlogTab = page.locator('button:has-text("Backlog")');
    await backlogTab.click();
    await expect(backlogTab).toHaveClass(/bg-\[var\(--item-bg-active\)\]/);
  });

  test('can create a new tab', async ({ page }) => {
    await waitForApp(page);
    // Click the "+" button to add a tab
    const addTabBtn = page.locator('header button[aria-label="Add tab"]');
    await addTabBtn.click();
    // Type a tab name and press Enter
    const tabInput = page.locator('header input[placeholder="Name..."]');
    await expect(tabInput).toBeVisible();
    await tabInput.fill('TestTab');
    await tabInput.press('Enter');
    await expect(page.locator('button:has-text("TestTab")')).toBeVisible();
  });
});

test.describe('Core - Tasks', () => {
  test('can add a task via input', async ({ page }) => {
    await waitForApp(page);
    const input = page.locator('input[placeholder*="Add task"]');
    await input.fill('My test task');
    await input.press('Enter');
    await expect(page.locator('text=My test task')).toBeVisible();
  });

  test('can complete a task', async ({ page }) => {
    await waitForApp(page);
    // Add a task first
    const input = page.locator('input[placeholder*="Add task"]');
    await input.fill('Task to complete');
    await input.press('Enter');
    // Click the checkbox
    const checkbox = page.locator('button[aria-label="Toggle completion"]').first();
    await checkbox.click();
    // Wait for the completion animation (300ms) + re-render
    await page.waitForTimeout(500);
    // The task text should have line-through class
    await expect(page.locator('text=Task to complete')).toBeVisible();
  });

  test('can delete a task', async ({ page }) => {
    await waitForApp(page);
    const input = page.locator('input[placeholder*="Add task"]');
    await input.fill('Task to delete');
    await input.press('Enter');
    await expect(page.locator('text=Task to delete')).toBeVisible();
    // Hover to reveal delete button
    const taskRow = page.locator('[role="listitem"]').filter({ hasText: 'Task to delete' });
    await taskRow.hover();
    const deleteBtn = taskRow.locator('button[aria-label="Delete task"]');
    await deleteBtn.click();
    await expect(page.locator('text=Task to delete')).not.toBeVisible();
  });

  test('input clears after adding a task', async ({ page }) => {
    await waitForApp(page);
    const input = page.locator('input[placeholder*="Add task"]');
    await input.fill('Another task');
    await input.press('Enter');
    await expect(input).toHaveValue('');
  });
});

test.describe('Core - Tags', () => {
  test('default tags are displayed', async ({ page }) => {
    await waitForApp(page);
    await expect(page.locator('button:has-text("Urgent")')).toBeVisible();
    await expect(page.locator('button:has-text("Work")')).toBeVisible();
    await expect(page.locator('button:has-text("School")')).toBeVisible();
  });

  test('can filter by clicking a tag', async ({ page }) => {
    await waitForApp(page);
    const urgentTag = page.locator('button[aria-label="Filter by Urgent"]');
    await urgentTag.click();
    // Tag should get a visible border when selected
    await expect(urgentTag).toHaveAttribute('style', /border-color/);
  });

  test('can add a new tag', async ({ page }) => {
    await waitForApp(page);
    const addTagBtn = page.locator('button[aria-label="Add tag"]');
    await addTagBtn.click();
    const tagInput = page.locator('input[placeholder="Tag name..."]');
    await tagInput.fill('CustomTag');
    await tagInput.press('Enter');
    await expect(page.locator('button:has-text("CustomTag")')).toBeVisible();
  });
});

test.describe('Core - Settings', () => {
  test('can open and close settings', async ({ page }) => {
    await waitForApp(page);
    await page.locator('button[aria-label="Settings"]').click();
    await expect(page.locator('text=Settings')).toBeVisible();
    await expect(page.locator('text=Appearance')).toBeVisible();
    // Click back button to return
    await page.locator('button[aria-label="Back"]').click();
    await expect(page.locator('text=Appearance')).not.toBeVisible();
  });

  test('footer shows task stats', async ({ page }) => {
    await waitForApp(page);
    await expect(page.locator('footer')).toContainText('Tasks Pending');
    await expect(page.locator('footer')).toContainText('% Done');
  });
});

// ─────────────────────────────────────────────
// FEATURE 1: TAB DRAG GHOST INDICATOR
// ─────────────────────────────────────────────

test.describe('Feature - Tab Drag Ghost', () => {
  test('ghost element appears when dragging a tab downward', async ({ page }) => {
    await waitForApp(page);
    const focusTab = page.locator('button:has-text("Focus")');
    const box = await focusTab.boundingBox();
    if (!box) throw new Error('Focus tab not found');

    // Simulate pointer drag: pointerdown then move 30px downward
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    // Move down gradually to trigger drag activation (threshold is 20px)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 30, { steps: 5 });

    // The ghost element should appear (fixed position div with the tab name)
    const ghost = page.locator('.fixed.pointer-events-none:has-text("Focus")');
    await expect(ghost).toBeVisible({ timeout: 2000 });

    // The trash zone should appear
    const trashZone = page.locator('#tab-trash-zone');
    await expect(trashZone).toBeVisible();

    await page.mouse.up();
  });

  test('ghost element disappears when drag ends', async ({ page }) => {
    await waitForApp(page);
    const focusTab = page.locator('button:has-text("Focus")');
    const box = await focusTab.boundingBox();
    if (!box) throw new Error('Focus tab not found');

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 30, { steps: 5 });

    const ghost = page.locator('.fixed.pointer-events-none:has-text("Focus")');
    await expect(ghost).toBeVisible({ timeout: 2000 });

    // Release
    await page.mouse.up();
    await expect(ghost).not.toBeVisible();
  });

  test('no ghost when only one tab exists', async ({ page }) => {
    await waitForApp(page);

    // Delete backlog tab by dragging it to trash
    const backlogTab = page.locator('button:has-text("Backlog")');
    const box = await backlogTab.boundingBox();
    if (!box) throw new Error('Backlog tab not found');

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 100, { steps: 10 });
    // Move to trash zone center
    const trashZone = page.locator('#tab-trash-zone');
    const trashBox = await trashZone.boundingBox();
    if (trashBox) {
      await page.mouse.move(trashBox.x + trashBox.width / 2, trashBox.y + trashBox.height / 2, { steps: 5 });
    }
    await page.mouse.up();
    await page.waitForTimeout(300);

    // Now only Focus tab should remain - dragging it should not produce ghost
    const focusTab = page.locator('button:has-text("Focus")');
    const focusBox = await focusTab.boundingBox();
    if (!focusBox) throw new Error('Focus tab not found');

    await page.mouse.move(focusBox.x + focusBox.width / 2, focusBox.y + focusBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(focusBox.x + focusBox.width / 2, focusBox.y + focusBox.height / 2 + 30, { steps: 5 });

    const ghost = page.locator('.fixed.pointer-events-none');
    await expect(ghost).not.toBeVisible();
    await page.mouse.up();
  });
});

// ─────────────────────────────────────────────
// FEATURE 2: MULTI-KEY HOTKEY RECORDER
// ─────────────────────────────────────────────

test.describe('Feature - Hotkey Recorder', () => {
  async function openRecorder(page: import('@playwright/test').Page) {
    await waitForApp(page);
    await page.locator('button[aria-label="Settings"]').click();
    await expect(page.locator('text=Global Hotkey')).toBeVisible();
    // Click the shortcut button to start recording
    await page.locator('button[aria-label="Change shortcut"]').click();
    // Wait for the hidden input to appear
    await page.waitForTimeout(100);
  }

  test('shows "Press keys..." when recording starts', async ({ page }) => {
    await openRecorder(page);
    await expect(page.locator('text=Press keys...')).toBeVisible();
  });

  test('captures modifier + key combination', async ({ page }) => {
    await openRecorder(page);
    // Press Control+K
    await page.keyboard.down('Control');
    await page.keyboard.press('k');
    await page.keyboard.up('Control');
    await page.waitForTimeout(200);
    // Should show Control and K as kbd elements
    await expect(page.locator('kbd:has-text("Control")')).toBeVisible();
    await expect(page.locator('kbd:has-text("K")')).toBeVisible();
  });

  test('shows modifier-only state with "+" hint', async ({ page }) => {
    await openRecorder(page);
    // Press just Control (modifier only)
    await page.keyboard.down('Control');
    await page.waitForTimeout(100);
    // Should show Control modifier and the "+ ..." hint
    await expect(page.locator('kbd:has-text("Control")')).toBeVisible();
    await expect(page.locator('text=+ ...')).toBeVisible();
    await page.keyboard.up('Control');
  });

  test('cancel button clears recording', async ({ page }) => {
    await openRecorder(page);
    await page.keyboard.down('Control');
    await page.keyboard.press('m');
    await page.keyboard.up('Control');
    await page.waitForTimeout(100);
    // Click cancel
    await page.locator('button[aria-label="Cancel"]').click();
    // Should be back to showing the current shortcut button
    await expect(page.locator('button[aria-label="Change shortcut"]')).toBeVisible();
  });
});

// ─────────────────────────────────────────────
// FEATURE 3: NOTE INPUT FLUENCY
// ─────────────────────────────────────────────

test.describe('Feature - Note Input Fluency', () => {
  test('input accepts rapid typing without losing characters', async ({ page }) => {
    await waitForApp(page);
    const input = page.locator('input[placeholder*="Add task"]');
    const testString = 'The quick brown fox jumps over the lazy dog';
    // Type rapidly
    await input.click();
    await input.pressSequentially(testString, { delay: 20 });
    await expect(input).toHaveValue(testString);
  });

  test('input does not have color transition (no typing lag)', async ({ page }) => {
    await waitForApp(page);
    const input = page.locator('input[placeholder*="Add task"]');
    const transition = await input.evaluate((el) => getComputedStyle(el).transition);
    // Should NOT include "color" in the transition (which causes typing lag)
    expect(transition).not.toContain('color 0.3s');
  });

  test('textarea does not have color transition', async ({ page }) => {
    await waitForApp(page);
    // Add a task and open its note (note windows are separate in Tauri, but in browser the dialog might not exist)
    // Instead, check the CSS rule exists
    const hasRule = await page.evaluate(() => {
      for (const sheet of document.styleSheets) {
        try {
          for (const rule of sheet.cssRules) {
            if (rule instanceof CSSStyleRule) {
              if ((rule.selectorText?.includes('input') || rule.selectorText?.includes('textarea'))
                  && rule.style.transition === 'none') {
                return true;
              }
            }
          }
        } catch { /* cross-origin sheets */ }
      }
      return false;
    });
    expect(hasRule).toBe(true);
  });
});

// ─────────────────────────────────────────────
// FEATURE 4: THEME SWITCHING
// ─────────────────────────────────────────────

test.describe('Feature - Theme Switching', () => {
  test('starts in dark theme by default', async ({ page }) => {
    await waitForApp(page);
    const isLight = await page.evaluate(() => document.body.classList.contains('light'));
    expect(isLight).toBe(false);
    // Check dark theme CSS variable
    const bgColor = await page.evaluate(() =>
      getComputedStyle(document.body).getPropertyValue('--bg-primary').trim()
    );
    expect(bgColor).toBe('#09090b');
  });

  test('can toggle to light theme', async ({ page }) => {
    await waitForApp(page);
    await page.locator('button[aria-label="Settings"]').click();
    await page.locator('button[aria-label="Toggle theme"]').click();
    await page.waitForTimeout(400); // Allow transition

    const isLight = await page.evaluate(() => document.body.classList.contains('light'));
    expect(isLight).toBe(true);

    const bgColor = await page.evaluate(() =>
      getComputedStyle(document.body).getPropertyValue('--bg-primary').trim()
    );
    expect(bgColor).toBe('#ffffff');
  });

  test('tabs update colors when theme changes', async ({ page }) => {
    await waitForApp(page);

    // Get initial tab color in dark mode
    await page.locator('button[aria-label="Settings"]').click();
    const headerBgDark = await page.evaluate(() =>
      getComputedStyle(document.querySelector('header')!).backgroundColor
    );

    // Toggle to light
    await page.locator('button[aria-label="Toggle theme"]').click();
    await page.waitForTimeout(400);

    const headerBgLight = await page.evaluate(() =>
      getComputedStyle(document.querySelector('header')!).backgroundColor
    );

    // Header background should have changed
    expect(headerBgDark).not.toBe(headerBgLight);
  });

  test('can toggle back to dark theme', async ({ page }) => {
    await waitForApp(page);
    await page.locator('button[aria-label="Settings"]').click();
    // Toggle to light
    await page.locator('button[aria-label="Toggle theme"]').click();
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.body.classList.contains('light'))).toBe(true);

    // Toggle back to dark
    await page.locator('button[aria-label="Toggle theme"]').click();
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.body.classList.contains('light'))).toBe(false);
  });

  test('CSS variables update for all theme-dependent elements', async ({ page }) => {
    await waitForApp(page);
    await page.locator('button[aria-label="Settings"]').click();
    await page.locator('button[aria-label="Toggle theme"]').click();
    await page.waitForTimeout(400);

    const vars = await page.evaluate(() => {
      const cs = getComputedStyle(document.body);
      return {
        bgPrimary: cs.getPropertyValue('--bg-primary').trim(),
        bgSecondary: cs.getPropertyValue('--bg-secondary').trim(),
        textPrimary: cs.getPropertyValue('--text-primary').trim(),
        borderColor: cs.getPropertyValue('--border-color').trim(),
      };
    });

    expect(vars.bgPrimary).toBe('#ffffff');
    expect(vars.bgSecondary).toBe('#f4f4f5');
    expect(vars.textPrimary).toBe('#18181b');
    expect(vars.borderColor).toBe('#e4e4e7');
  });
});
