#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod tray;
mod window;

use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            // Setup system tray
            tray::setup_tray(app)?;

            // Setup window blur handler (hide on focus loss)
            // Uses a delay to check if focus moved to another app window (e.g. note window)
            // The delay must be long enough for new windows (like note windows) to be created and focused
            let window = app.get_webview_window("main").unwrap();
            let window_clone = window.clone();
            window.on_window_event(move |event| {
                if let tauri::WindowEvent::Focused(focused) = event {
                    if !focused {
                        let w = window_clone.clone();
                        std::thread::spawn(move || {
                            std::thread::sleep(std::time::Duration::from_millis(600));
                            let app = w.app_handle();
                            let windows = app.webview_windows();
                            // If there are other windows open (e.g. note windows), don't hide
                            if windows.len() > 1 {
                                return;
                            }
                            let any_focused = windows
                                .values()
                                .any(|win| win.is_focused().unwrap_or(false));
                            if !any_focused {
                                let _ = w.hide();
                                // Close all note windows when main window hides
                                window::close_note_windows(app);
                            }
                        });
                    }
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
