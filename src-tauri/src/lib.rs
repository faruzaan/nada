use std::io::Write;
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Manager, WindowEvent};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_updater::UpdaterExt;

static MINI: AtomicBool = AtomicBool::new(false);

/// Append a line to the desktop log file.
///
/// On Windows GUI-subsystem builds there is no console, so runtime failures are
/// invisible. Everything important is written to
/// `%LOCALAPPDATA%\Nada\nada.log` so the app can be diagnosed after the fact.
fn log_line(message: &str) {
    let dir = std::env::var_os("LOCALAPPDATA")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("Nada");
    let _ = std::fs::create_dir_all(&dir);
    let path = dir.join("nada.log");
    if let Ok(mut file) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
    {
        let _ = writeln!(file, "{message}");
    }
}

fn install_panic_hook() {
    std::panic::set_hook(Box::new(|info| {
        log_line(&format!("panic: {info}"));
    }));
}

/// Clear the WebView cache and service worker once per desktop version.
///
/// The desktop shell loads the remote web app. Without this, WebView2 can keep
/// serving an old app bundle after a web release and hide newly added settings
/// such as theme and language. Cookies and localStorage are intentionally kept,
/// so the user stays signed in and their preferences survive.
fn cache_refresh_script() -> String {
    let version = env!("CARGO_PKG_VERSION");
    format!(
        r#"
(function () {{
  const version = "{version}";
  const key = "nada.desktopCacheVersion";
  let previous = null;
  try {{ previous = localStorage.getItem(key); }} catch {{}}
  if (previous === version) return;
  try {{ localStorage.setItem(key, version); }} catch {{}}
  (async () => {{
    try {{
      if ("serviceWorker" in navigator) {{
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((registration) => registration.unregister()));
      }}
    }} catch {{}}
    try {{
      if ("caches" in window) {{
        const keys = await caches.keys();
        await Promise.all(keys.map((cache) => caches.delete(cache)));
      }}
    }} catch {{}}
    window.location.reload();
  }})();
}})();
"#
    )
}

fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn eval(app: &AppHandle, event: &str, detail: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let script = format!(
            "window.dispatchEvent(new CustomEvent('{event}', {{ detail: '{detail}' }}));"
        );
        let _ = window.eval(&script);
    }
}

fn media(app: &AppHandle, action: &str) {
    eval(app, "nada:media", action);
}

fn set_mini(app: &AppHandle, mini: bool) {
    MINI.store(mini, Ordering::SeqCst);
    if let Some(window) = app.get_webview_window("main") {
        if mini {
            let _ = window.set_always_on_top(true);
            let _ = window.set_resizable(false);
            let _ = window.set_size(tauri::LogicalSize::new(420.0, 168.0));
        } else {
            let _ = window.set_always_on_top(false);
            let _ = window.set_resizable(true);
            let _ = window.set_size(tauri::LogicalSize::new(1280.0, 800.0));
            let _ = window.center();
        }
        eval(app, "nada:mini", if mini { "true" } else { "false" });
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn toggle_mini(app: &AppHandle) {
    set_mini(app, !MINI.load(Ordering::SeqCst));
}

fn check_updates(app: &AppHandle) {
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        let Ok(updater) = handle.updater() else {
            log_line("updater: unavailable");
            return;
        };
        let Ok(Some(update)) = updater.check().await else {
            log_line("updater: no update");
            return;
        };
        log_line(&format!("updater: installing {}", update.version));
        if update
            .download_and_install(|_, _| {}, || {})
            .await
            .is_ok()
        {
            log_line("updater: installed, restarting");
            handle.restart();
        } else {
            log_line("updater: install failed");
        }
    });
}

fn register_shortcut(
    app: &AppHandle,
    label: &str,
    shortcut: Shortcut,
    action: impl Fn(&AppHandle) + Send + Sync + 'static,
) {
    if let Err(error) = app.global_shortcut().on_shortcut(shortcut, move |app, _s, event| {
        if event.state == ShortcutState::Pressed {
            action(app);
        }
    }) {
        log_line(&format!("shortcut {label} unavailable: {error}"));
    } else {
        log_line(&format!("shortcut {label} registered"));
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    install_panic_hook();
    log_line("nada: starting");

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_window(app);
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_page_load(|webview, payload| {
            if payload.event() == PageLoadEvent::Finished {
                let _ = webview.eval(cache_refresh_script());
            }
        })
        .setup(|app| {
            let handle = app.handle().clone();
            log_line("nada: setup start");

            // Make sure the window is visible even if window-state restored a
            // hidden/minimized state from a previous close-to-tray session.
            let default_icon = app.default_window_icon().cloned();
            if let Some(window) = app.get_webview_window("main") {
                if let Some(icon) = default_icon.clone() {
                    let _ = window.set_icon(icon);
                }
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }

            let show = MenuItem::with_id(app, "show", "Show Nada", true, None::<&str>)?;
            let play = MenuItem::with_id(app, "play", "Play / Pause", true, None::<&str>)?;
            let next = MenuItem::with_id(app, "next", "Next", true, None::<&str>)?;
            let previous = MenuItem::with_id(app, "previous", "Previous", true, None::<&str>)?;
            let mini = MenuItem::with_id(app, "mini", "Mini Player", true, None::<&str>)?;
            let normal = MenuItem::with_id(app, "normal", "Normal Window", true, None::<&str>)?;
            let update = MenuItem::with_id(app, "update", "Check for Updates", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[&show, &play, &next, &previous, &mini, &normal, &update, &quit],
            )?;

            let icon = default_icon;

            let mut tray = TrayIconBuilder::with_id("main-tray")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_window(app),
                    "play" => media(app, "toggle"),
                    "next" => media(app, "next"),
                    "previous" => media(app, "prev"),
                    "mini" => set_mini(app, true),
                    "normal" => set_mini(app, false),
                    "update" => check_updates(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_window(tray.app_handle());
                    }
                });
            if let Some(icon) = icon {
                tray = tray.icon(icon);
            } else {
                log_line("tray: no icon available");
            }
            match tray.build(app) {
                Ok(_) => log_line("tray: ready"),
                Err(error) => log_line(&format!("tray: failed to build: {error}")),
            }

            register_shortcut(
                &handle,
                "play/pause",
                Shortcut::new(None, Code::MediaPlayPause),
                |app| media(app, "toggle"),
            );
            register_shortcut(
                &handle,
                "next",
                Shortcut::new(None, Code::MediaTrackNext),
                |app| media(app, "next"),
            );
            register_shortcut(
                &handle,
                "previous",
                Shortcut::new(None, Code::MediaTrackPrevious),
                |app| media(app, "prev"),
            );
            register_shortcut(
                &handle,
                "mini (Ctrl+Shift+M)",
                Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyM),
                |app| toggle_mini(app),
            );

            log_line("nada: setup done");
            check_updates(&handle);
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Nada");
}
