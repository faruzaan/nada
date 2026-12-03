use std::sync::atomic::{AtomicBool, Ordering};

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, WindowEvent};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_updater::UpdaterExt;

static MINI: AtomicBool = AtomicBool::new(false);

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
            return;
        };
        let Ok(Some(update)) = updater.check().await else {
            return;
        };
        if update
            .download_and_install(|_, _| {}, || {})
            .await
            .is_ok()
        {
            handle.restart();
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_window(app);
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let handle = app.handle().clone();

            let show = MenuItem::with_id(app, "show", "Show Nada", true, None::<&str>)?;
            let play = MenuItem::with_id(app, "play", "Play / Pause", true, None::<&str>)?;
            let next = MenuItem::with_id(app, "next", "Next", true, None::<&str>)?;
            let previous =
                MenuItem::with_id(app, "previous", "Previous", true, None::<&str>)?;
            let mini = MenuItem::with_id(app, "mini", "Mini Player", true, None::<&str>)?;
            let normal = MenuItem::with_id(app, "normal", "Normal Window", true, None::<&str>)?;
            let update = MenuItem::with_id(app, "update", "Check for Updates", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[&show, &play, &next, &previous, &mini, &normal, &update, &quit],
            )?;

            let icon = app
                .default_window_icon()
                .cloned()
                .ok_or("Nada: missing default window icon")?;

            TrayIconBuilder::with_id("main-tray")
                .icon(icon)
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
                })
                .build(app)?;

            if let Err(error) = app.global_shortcut().on_shortcut(
                Shortcut::new(None, Code::MediaPlayPause),
                |app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        media(app, "toggle");
                    }
                },
            ) {
                eprintln!("Nada: media play/pause shortcut unavailable: {error}");
            }
            if let Err(error) = app.global_shortcut().on_shortcut(
                Shortcut::new(None, Code::MediaTrackNext),
                |app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        media(app, "next");
                    }
                },
            ) {
                eprintln!("Nada: media next shortcut unavailable: {error}");
            }
            if let Err(error) = app.global_shortcut().on_shortcut(
                Shortcut::new(None, Code::MediaTrackPrevious),
                |app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        media(app, "prev");
                    }
                },
            ) {
                eprintln!("Nada: media previous shortcut unavailable: {error}");
            }
            if let Err(error) = app.global_shortcut().on_shortcut(
                Shortcut::new(
                    Some(Modifiers::CONTROL | Modifiers::SHIFT),
                    Code::KeyM,
                ),
                |app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        toggle_mini(app);
                    }
                },
            ) {
                eprintln!("Nada: mini player shortcut unavailable: {error}");
            }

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
