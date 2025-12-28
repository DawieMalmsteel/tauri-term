mod terminal;

use tauri::Manager;
use terminal::{resize_pty, setup_terminal, write_to_pty};

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let terminal_state = setup_terminal(app.handle())?;
            app.manage(terminal_state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![greet, write_to_pty, resize_pty])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
