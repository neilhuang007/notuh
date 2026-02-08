use tauri::{AppHandle, Manager, WebviewWindow};

/// Toggle window visibility. Position is managed entirely by the frontend
/// (saved/restored via the store plugin), so we just show/hide here.
pub fn toggle_window(window: &WebviewWindow) {
    if window.is_visible().unwrap_or(false) {
        let _ = window.hide();
        // Close all note windows when main window hides
        close_note_windows(window.app_handle());
    } else {
        let _ = window.show();
        let _ = window.set_focus();
        // On Windows, set_focus() focuses the native window frame but NOT the
        // WebView2 control inside it. Inject JS to force the webview to grab
        // keyboard focus, then focus the first input for immediate typing.
        let _ = window.eval("window.focus(); setTimeout(() => { const el = document.querySelector('input:not([type=hidden])'); if (el) el.focus(); else document.querySelector('main')?.focus(); }, 50);");
    }
}

/// Close all note windows (windows whose label starts with "note-")
pub fn close_note_windows(app: &AppHandle) {
    for (label, win) in app.webview_windows() {
        if label.starts_with("note-") {
            let _ = win.close();
        }
    }
}

