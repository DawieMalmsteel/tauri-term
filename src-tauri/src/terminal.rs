use portable_pty::{native_pty_system, CommandBuilder, PtySize};
use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::sync::{Arc, Mutex};
use std::thread;
use tauri::{AppHandle, Emitter, State};

pub struct TerminalState {
    pub pty_master: Arc<Mutex<Box<dyn portable_pty::MasterPty + Send>>>,
    pub pty_writer: Arc<Mutex<Box<dyn std::io::Write + Send>>>,
}

#[derive(Serialize, Deserialize)]
pub struct PtySizeData {
    pub rows: u16,
    pub cols: u16,
}

#[tauri::command]
pub fn write_to_pty(state: State<'_, TerminalState>, data: String) -> Result<(), String> {
    println!("Writing to PTY: {:?}", data);
    let mut writer = state.pty_writer.lock().map_err(|e| e.to_string())?;
    writer
        .write_all(data.as_bytes())
        .map_err(|e| e.to_string())?;
    writer.flush().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn resize_pty(state: State<'_, TerminalState>, size: PtySizeData) -> Result<(), String> {
    let master = state.pty_master.lock().map_err(|e| e.to_string())?;
    master
        .resize(PtySize {
            rows: size.rows,
            cols: size.cols,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn setup_terminal(app: &AppHandle) -> Result<TerminalState, Box<dyn std::error::Error>> {
    let pty_system = native_pty_system();
    let pair = pty_system.openpty(PtySize {
        rows: 24,
        cols: 80,
        pixel_width: 0,
        pixel_height: 0,
    })?;

    // Default to shell based on platform
    let shell = if cfg!(windows) { "powershell.exe" } else { "bash" };
    let cmd = CommandBuilder::new(shell);
    let _child = pair.slave.spawn_command(cmd)?;

    let master = pair.master;
    let mut reader = master.try_clone_reader()?;
    let writer = master.take_writer()?;
    let app_handle = app.clone();

    // Spawn a thread to read from PTY and emit to frontend
    thread::spawn(move || {
        let mut buffer = [0u8; 1024];
        loop {
            match reader.read(&mut buffer) {
                Ok(n) if n > 0 => {
                    let data = String::from_utf8_lossy(&buffer[..n]).to_string();
                    let _ = app_handle.emit("terminal-data", data);
                }
                Ok(_) => break, // EOF
                Err(_) => break,
            }
        }
    });

    Ok(TerminalState {
        pty_master: Arc::new(Mutex::new(master)),
        pty_writer: Arc::new(Mutex::new(writer)),
    })
}
