use rusqlite::Connection;
use std::sync::{Arc, Mutex};
use tauri::State;

pub mod db;
pub mod http_server;
pub mod sync;
#[cfg(windows)]
mod update;

/// Repository whose GitHub releases the app updates from.
const RELEASES_REPO: &str = "webtools-dotcom/OmniVault";

use crate::db::media;
use crate::db::models::{Folder, MediaFile, VaultItem};
use crate::db::schema;
use crate::db::storage;

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Mutex<Connection>>,
    pub device_id: String,
    pub server_port: u16,
    pub base_dir: std::path::PathBuf,
    pub peer_registry: sync::discovery::PeerRegistry,
    pub pairing_session: Arc<Mutex<Option<http_server::ActivePairingSession>>>,
}

#[tauri::command]
fn get_system_status() -> String {
    "OmniVault Core Ready".into()
}

#[tauri::command]
async fn get_discovered_peers_cmd(
    state: State<'_, AppState>,
) -> Result<Vec<sync::discovery::PeerInfo>, String> {
    Ok(state.peer_registry.get_active_peers().await)
}

#[tauri::command]
async fn trigger_mesh_sync_cmd(state: State<'_, AppState>) -> Result<usize, String> {
    let peers = state.peer_registry.get_active_peers().await;
    let mut total_applied = 0;
    for peer in peers {
        let db = state.db.clone();
        let dev_id = state.device_id.clone();
        let b_dir = state.base_dir.clone();
        let p = peer.clone();
        if let Ok(applied) = tokio::task::spawn_blocking(move || {
            sync::mesh_sync::sync_with_peer(db, &dev_id, &p, &b_dir)
        })
        .await
        .unwrap_or_else(|e| Err(e.to_string()))
        {
            total_applied += applied;
        }
    }
    Ok(total_applied)
}

#[tauri::command]
async fn get_mesh_sync_status_cmd(
    state: State<'_, AppState>,
) -> Result<sync::mesh_sync::MeshSyncStatus, String> {
    let peers = state.peer_registry.get_active_peers().await;
    let (last_sync_at, paired_device_ids) = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        let last = conn
            .query_row("SELECT MAX(last_sync_at) FROM paired_devices", [], |r| {
                r.get(0)
            })
            .unwrap_or(None);
        let paired = sync::pairing::list_paired_devices(&conn)
            .unwrap_or_default()
            .into_iter()
            .map(|p| p.device_id)
            .collect();
        (last, paired)
    };
    // Same definition the HTTP status endpoint uses: mesh peers plus paired
    // devices that made a request recently.
    let present = {
        let conn = state.db.lock().map_err(|e| e.to_string())?;
        http_server::present_device_ids(&conn, &peers)
    };
    Ok(sync::mesh_sync::MeshSyncStatus {
        is_syncing: false,
        last_sync_at,
        peer_count: present.len(),
        present_device_ids: present,
        peers,
        paired_device_ids,
    })
}

#[tauri::command]
async fn pair_with_peer_cmd(
    state: State<'_, AppState>,
    peer_ip: String,
    peer_port: u16,
    pin: String,
) -> Result<sync::pairing::PairedDevice, String> {
    let db = state.db.clone();
    let dev_id = state.device_id.clone();
    let dev_name = device_name(&state.base_dir, &dev_id);

    tokio::task::spawn_blocking(move || {
        sync::mesh_sync::pair_with_remote_peer(db, &dev_id, &dev_name, &peer_ip, peer_port, &pin)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn request_pair_approval_cmd(
    state: State<'_, AppState>,
    peer_ip: String,
    peer_port: u16,
    peer_name: Option<String>,
) -> Result<sync::pairing::PairedDevice, String> {
    let db = state.db.clone();
    let dev_id = state.device_id.clone();
    let dev_name = device_name(&state.base_dir, &dev_id);

    tokio::task::spawn_blocking(move || {
        sync::mesh_sync::request_pairing_approval(
            db,
            &dev_id,
            &dev_name,
            &peer_ip,
            peer_port,
            peer_name.as_deref(),
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn get_pending_pair_request_cmd() -> Option<http_server::PendingPairRequest> {
    http_server::pending_pair_request()
}

#[tauri::command]
fn answer_pair_request_cmd(
    state: State<AppState>,
    request_id: String,
    allow: bool,
) -> Result<(), String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    http_server::answer_pair_request(&conn, &request_id, allow)
}

// ---------------------------------------------------------------------------
// Folder Commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn list_folders_cmd(state: State<AppState>) -> Result<Vec<Folder>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::list_folders(&conn, false).map_err(|e| e.to_string())
}

#[tauri::command]
fn create_folder_cmd(
    state: State<AppState>,
    name: String,
    parent_id: Option<String>,
    color: Option<String>,
) -> Result<Folder, String> {
    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::create_folder(
        &mut conn,
        &name,
        parent_id.as_deref(),
        color.as_deref(),
        &state.device_id,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn rename_folder_cmd(state: State<AppState>, id: String, name: String) -> Result<Folder, String> {
    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::rename_folder(&mut conn, &id, &name, &state.device_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn move_folder_cmd(
    state: State<AppState>,
    id: String,
    parent_id: Option<String>,
) -> Result<Folder, String> {
    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::move_folder(&mut conn, &id, parent_id.as_deref(), &state.device_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_folder_cmd(state: State<AppState>, id: String) -> Result<(), String> {
    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::delete_folder(&mut conn, &id, &state.device_id).map_err(|e| e.to_string())
}

// ---------------------------------------------------------------------------
// Item Commands (Quick Inbox & Folders)
// ---------------------------------------------------------------------------

#[tauri::command]
fn list_inbox_items_cmd(state: State<AppState>) -> Result<Vec<VaultItem>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::list_inbox_items(&conn).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_folder_items_cmd(
    state: State<AppState>,
    folder_id: String,
) -> Result<Vec<VaultItem>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::list_items_by_folder(&conn, &folder_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn create_item_cmd(
    state: State<AppState>,
    folder_id: Option<String>,
    item_type: String,
    title: String,
    content: String,
    metadata: Option<String>,
) -> Result<VaultItem, String> {
    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::create_item(
        &mut conn,
        folder_id.as_deref(),
        &item_type,
        &title,
        &content,
        metadata.as_deref(),
        &state.device_id,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn update_item_cmd(
    state: State<AppState>,
    id: String,
    title: String,
    content: String,
    metadata: Option<String>,
) -> Result<VaultItem, String> {
    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::update_item(
        &mut conn,
        &id,
        &title,
        &content,
        metadata.as_deref(),
        &state.device_id,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn move_item_cmd(
    state: State<AppState>,
    id: String,
    folder_id: Option<String>,
) -> Result<VaultItem, String> {
    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::move_item(&mut conn, &id, folder_id.as_deref(), &state.device_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_pin_item_cmd(state: State<AppState>, id: String) -> Result<VaultItem, String> {
    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::toggle_pin_item(&mut conn, &id, &state.device_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_item_cmd(state: State<AppState>, id: String) -> Result<(), String> {
    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::delete_item(&mut conn, &id, &state.device_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn restore_item_cmd(state: State<AppState>, id: String) -> Result<(), String> {
    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::restore_item(&mut conn, &id, &state.device_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn search_items_cmd(state: State<AppState>, query: String) -> Result<Vec<VaultItem>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::search_items(&conn, &query).map_err(|e| e.to_string())
}

// ---------------------------------------------------------------------------
// Media Commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn save_image_media_cmd(
    state: State<AppState>,
    item_id: String,
    raw_bytes: Vec<u8>,
) -> Result<MediaFile, String> {
    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    media::save_image_media(
        &mut conn,
        &state.base_dir,
        &item_id,
        &raw_bytes,
        &state.device_id,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_item_media_cmd(state: State<AppState>, item_id: String) -> Result<Vec<MediaFile>, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    media::get_media_by_item_id(&conn, &item_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_lan_connection_info_cmd(state: State<AppState>) -> http_server::LanConnectionInfo {
    http_server::get_lan_connection_info(state.server_port)
}

/// Where a file the user wants to keep should land. On Android the public
/// Download folder if it is reachable, otherwise the app's own directory so an
/// export never silently fails for want of a path.
fn downloads_dir(base_dir: &std::path::Path) -> std::path::PathBuf {
    #[cfg(target_os = "android")]
    {
        for candidate in ["/sdcard/Download", "/storage/emulated/0/Download"] {
            let p = std::path::PathBuf::from(candidate);
            if p.exists() {
                return p;
            }
        }
        return base_dir.join("downloads");
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = base_dir;
        std::env::var("USERPROFILE")
            .map(|p| std::path::PathBuf::from(p).join("Downloads"))
            .or_else(|_| {
                std::env::var("HOME").map(|p| std::path::PathBuf::from(p).join("Downloads"))
            })
            .unwrap_or_else(|_| std::path::PathBuf::from("."))
    }
}

/// Writes the whole vault to one archive in the downloads folder.
#[tauri::command]
fn export_vault_cmd(state: State<AppState>) -> Result<db::export::ExportSummary, String> {
    let dir = downloads_dir(&state.base_dir);
    if !dir.exists() {
        std::fs::create_dir_all(&dir)
            .map_err(|e| format!("Could not open the downloads folder: {e}"))?;
    }

    let mut dest = dir.join(db::export::export_filename(chrono::Utc::now()));
    let mut n = 2;
    while dest.exists() {
        let stem = db::export::export_filename(chrono::Utc::now());
        let stem = stem.trim_end_matches(".zip").to_string();
        dest = dir.join(format!("{stem} ({n}).zip"));
        n += 1;
    }

    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    db::export::export_vault(&mut conn, &state.base_dir, &dest).map_err(|e| e.to_string())
}

/// The backups this device can see without a file picker: the ones it wrote,
/// where it writes them.
#[tauri::command]
fn list_backups_cmd(state: State<AppState>) -> Result<Vec<db::import::BackupFile>, String> {
    let dirs = vec![downloads_dir(&state.base_dir), state.base_dir.clone()];
    Ok(db::import::list_backups(&dirs))
}

/// Merges a backup into this vault. Newer local changes are never overwritten.
#[tauri::command]
fn import_vault_cmd(
    state: State<AppState>,
    path: String,
) -> Result<db::import::ImportSummary, String> {
    let archive = std::path::PathBuf::from(&path);
    if !archive.is_file() {
        return Err("That backup is no longer where it was.".to_string());
    }
    let mut conn = state.db.lock().map_err(|e| e.to_string())?;
    db::import::import_vault(&mut conn, &state.base_dir, &archive).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_media_to_downloads_cmd(
    state: State<AppState>,
    media_url_or_hash: String,
    suggested_filename: Option<String>,
) -> Result<String, String> {
    let clean_hash = media_url_or_hash
        .split('?')
        .next()
        .unwrap_or(&media_url_or_hash)
        .rsplit('/')
        .next()
        .unwrap_or(&media_url_or_hash)
        .trim_end_matches(".webp")
        .trim();

    if clean_hash.is_empty() {
        return Err("Invalid media hash or URL".into());
    }

    let src_path = http_server::find_media_file(clean_hash, None)
        .ok_or_else(|| format!("Media file for hash '{}' not found on disk", clean_hash))?;

    let downloads_dir = downloads_dir(&state.base_dir);

    if !downloads_dir.exists() {
        let _ = std::fs::create_dir_all(&downloads_dir);
    }

    let base_name = suggested_filename
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| {
            s.chars()
                .map(|c| if "<>:\"/\\|?*".contains(c) { '_' } else { c })
                .collect::<String>()
        })
        .unwrap_or_else(|| {
            let short = if clean_hash.len() > 12 {
                &clean_hash[..12]
            } else {
                clean_hash
            };
            format!("omnivault_{}", short)
        });

    // A photo is `.webp`; a document keeps the extension it was stored with.
    let ext = src_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("webp");
    let dot_ext = format!(".{}", ext);
    let stem = if base_name.to_ascii_lowercase().ends_with(&dot_ext) {
        &base_name[..base_name.len() - dot_ext.len()]
    } else {
        base_name.as_str()
    };
    let mut dest_path = downloads_dir.join(format!("{}{}", stem, dot_ext));
    let mut counter = 1;
    while dest_path.exists() {
        dest_path = downloads_dir.join(format!("{} ({}){}", stem, counter, dot_ext));
        counter += 1;
    }

    std::fs::copy(&src_path, &dest_path)
        .map_err(|e| format!("Failed to copy media file to Downloads: {}", e))?;
    // `fs::copy` keeps the source's modified time, which for a synced file can be
    // weeks old, so Explorer sorts the fresh copy far below today's downloads.
    if let Ok(f) = std::fs::OpenOptions::new().write(true).open(&dest_path) {
        let _ = f.set_modified(std::time::SystemTime::now());
    }

    Ok(dest_path.to_string_lossy().to_string())
}

#[tauri::command]
fn open_file_in_folder_cmd(file_path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        // Explorer only understands `/select,"path"`. `.arg()` quotes the whole
        // token when the path has a space, and Explorer then ignores it and
        // opens Documents instead.
        std::process::Command::new("explorer")
            .raw_arg(format!("/select,\"{}\"", file_path))
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        if let Some(parent) = std::path::Path::new(&file_path).parent() {
            let _ = std::process::Command::new("xdg-open").arg(parent).spawn();
        }
        Ok(())
    }
}

/// Installs a newer release in place and restarts the app. Windows only; the
/// Android app updates through the system installer instead.
#[tauri::command]
async fn install_update_cmd(app: tauri::AppHandle, version: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        tokio::task::spawn_blocking(move || update::install(RELEASES_REPO, &version))
            .await
            .map_err(|e| e.to_string())??;
        // Give the UI a moment to show that it is restarting.
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(400));
            app.exit(0);
        });
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = (app, version, RELEASES_REPO);
        Err("In-app updates are only available on Windows.".into())
    }
}

/// Opens a link in the system browser instead of navigating the app's webview.
/// Only `http` and `https` URLs are accepted.
#[tauri::command]
fn open_url_cmd(url: String) -> Result<(), String> {
    let url = url.trim();
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Only web links can be opened.".into());
    }
    if url.contains('"') || url.contains('\n') || url.contains('\r') {
        return Err("That link is malformed.".into());
    }

    #[cfg(target_os = "windows")]
    {
        // The shell's own URL handler. `explorer <url>` splits its argument at
        // commas and equals signs, so many real links opened a folder instead.
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", url])
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::process::Command::new("xdg-open")
            .arg(url)
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct PendingShareResult {
    pub count: usize,
    pub items: Vec<VaultItem>,
}

#[tauri::command]
fn check_and_process_pending_shares_cmd(
    state: State<AppState>,
) -> Result<PendingShareResult, String> {
    let mut processed_items = Vec::new();
    let shares_dir = state.base_dir.join("incoming_shares");
    if !shares_dir.exists() {
        return Ok(PendingShareResult {
            count: 0,
            items: processed_items,
        });
    }

    let entries = match std::fs::read_dir(&shares_dir) {
        Ok(e) => e,
        Err(_) => {
            return Ok(PendingShareResult {
                count: 0,
                items: processed_items,
            })
        }
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() && path.extension().and_then(|s| s.to_str()) == Some("json") {
            if let Ok(content) = std::fs::read_to_string(&path) {
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(&content) {
                    let share_type = v.get("type").and_then(|s| s.as_str()).unwrap_or("text");
                    let title = v
                        .get("title")
                        .and_then(|s| s.as_str())
                        .unwrap_or("Shared capture");
                    let mut conn = state.db.lock().map_err(|e| e.to_string())?;

                    if share_type == "text" {
                        let text = v.get("content").and_then(|s| s.as_str()).unwrap_or("");
                        let item_type =
                            if text.starts_with("http://") || text.starts_with("https://") {
                                "link"
                            } else {
                                "note"
                            };
                        if let Ok(item) = storage::create_item(
                            &mut conn,
                            None,
                            item_type,
                            title,
                            text,
                            None,
                            &state.device_id,
                        ) {
                            processed_items.push(item);
                        }
                    } else if share_type == "image" {
                        if let Some(bin_file) = v.get("bin_file").and_then(|s| s.as_str()) {
                            let bin_path = std::path::PathBuf::from(bin_file);
                            // The path comes out of a dropped file, so it only
                            // gets to name something inside the app's own folder,
                            // and only up to the size an upload is allowed to be.
                            let inside_vault = bin_path
                                .canonicalize()
                                .ok()
                                .zip(state.base_dir.canonicalize().ok())
                                .map(|(p, base)| p.starts_with(&base))
                                .unwrap_or(false);
                            let sane_size = std::fs::metadata(&bin_path)
                                .map(|m| m.len() <= 50 * 1024 * 1024)
                                .unwrap_or(false);
                            if inside_vault && sane_size {
                                if let Ok(raw_bytes) = std::fs::read(&bin_path) {
                                    if let Ok(item) = storage::create_item(
                                        &mut conn,
                                        None,
                                        "image",
                                        title,
                                        "",
                                        None,
                                        &state.device_id,
                                    ) {
                                        // Don't leave an empty item behind for
                                        // an image that could not be read.
                                        match media::save_image_media(
                                            &mut conn,
                                            &state.base_dir,
                                            &item.id,
                                            &raw_bytes,
                                            &state.device_id,
                                        ) {
                                            Ok(_) => processed_items.push(item),
                                            Err(e) => {
                                                eprintln!(
                                                    "[share] could not store shared image: {e:?}"
                                                );
                                                let _ = storage::delete_item(
                                                    &mut conn,
                                                    &item.id,
                                                    &state.device_id,
                                                );
                                            }
                                        }
                                    }
                                }
                            }
                            // The shared file is a copy the share sheet made for
                            // us; leaving it behind would pile up unread.
                            let _ = std::fs::remove_file(&bin_path);
                        }
                    }
                }
            }
            let _ = std::fs::remove_file(&path);
        }
    }

    Ok(PendingShareResult {
        count: processed_items.len(),
        items: processed_items,
    })
}

/// Issues a pairing PIN to this device's own window. Deliberately not an HTTP
/// endpoint: the PIN proves presence at this machine, so it must never travel
/// over the network it protects.
#[tauri::command]
fn get_pairing_session_cmd(
    state: State<AppState>,
) -> Result<http_server::ActivePairingSession, String> {
    let now = chrono::Utc::now().timestamp_millis();
    let mut session_lock = state.pairing_session.lock().map_err(|e| e.to_string())?;

    if let Some(ref current) = *session_lock {
        if current.expires_at > now + 15_000 {
            return Ok(current.clone());
        }
    }

    // Cryptographically random (UUIDv4 is backed by getrandom).
    let bytes = *uuid::Uuid::new_v4().as_bytes();
    let entropy = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as u64;
    let num = (entropy % 900_000) + 100_000;
    let pin_raw = format!("{:06}", num);
    let session = http_server::ActivePairingSession {
        pin: format!("{} {}", &pin_raw[0..3], &pin_raw[3..6]),
        expires_at: now + 120_000,
    };
    *session_lock = Some(session.clone());
    Ok(session)
}

/// Whether this device currently serves the browser client.
#[tauri::command]
fn get_browser_access_cmd() -> bool {
    http_server::browser_access_enabled()
}

/// Turns browser access on or off and persists the choice. Sync is unaffected.
#[tauri::command]
fn set_browser_access_cmd(state: State<AppState>, enabled: bool) -> Result<bool, String> {
    let conn = state.db.lock().map_err(|e| e.to_string())?;
    storage::set_meta(&conn, "browser_access", if enabled { "1" } else { "0" })
        .map_err(|e| e.to_string())?;
    http_server::set_browser_access(enabled);
    Ok(enabled)
}

/// The name other devices see for this one: the device name set in Android's
/// settings (written to `device_name` by `MainActivity`) or the Windows
/// computer name, falling back to a generic label.
pub fn device_name(base_dir: &std::path::Path, device_id: &str) -> String {
    #[cfg(target_os = "android")]
    let (named, generic) = (
        std::fs::read_to_string(base_dir.join("device_name")).ok(),
        "OmniVault Mobile",
    );
    #[cfg(not(target_os = "android"))]
    let (named, generic) = {
        let _ = base_dir;
        (std::env::var("COMPUTERNAME").ok(), "OmniVault Desktop")
    };
    named
        .map(|name| name.trim().chars().take(64).collect::<String>())
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| format!("{generic} ({})", &device_id[..6.min(device_id.len())]))
}

pub fn resolve_app_base_dir() -> std::path::PathBuf {
    #[cfg(target_os = "android")]
    {
        let primary_dir = std::path::PathBuf::from("/data/data/com.omnivault.app/files");
        if let Ok(_) = std::fs::create_dir_all(&primary_dir) {
            if primary_dir.exists() {
                return primary_dir;
            }
        }
        let fallback_user0 = std::path::PathBuf::from("/data/user/0/com.omnivault.app/files");
        if let Ok(_) = std::fs::create_dir_all(&fallback_user0) {
            if fallback_user0.exists() {
                return fallback_user0;
            }
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            if parent.join("omnivault.db").exists() || parent.join("media").exists() {
                return parent.to_path_buf();
            }
            return parent.to_path_buf();
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        let release_dir = cwd.join("release");
        if release_dir.join("omnivault.db").exists() || release_dir.join("media").exists() {
            return release_dir;
        }
        return cwd;
    }
    std::path::PathBuf::from(".")
}

/// Leaves a readable reason behind when the app cannot start at all.
fn report_fatal_startup_error(base_dir: &std::path::Path, message: &str) {
    let stamp = chrono::Utc::now().to_rfc3339();
    let body = format!(
        "OmniVault could not start.{nl}{nl}{stamp}{nl}{message}{nl}",
        nl = "
"
    );
    for dir in [base_dir.to_path_buf(), std::env::temp_dir()] {
        if std::fs::write(dir.join("omnivault-startup-error.txt"), &body).is_ok() {
            break;
        }
    }
    eprintln!("[startup] {message}");
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(windows)]
    update::clean_up_previous();

    let base_dir = resolve_app_base_dir();
    let media_dir = base_dir.join("media");
    let _ = std::fs::create_dir_all(&media_dir);

    let db_path = base_dir.join("omnivault.db");

    // Never fall back to an in-memory database: the user would see an empty
    // vault and lose anything they typed into it. Release builds have no
    // console, so the error is written next to the vault instead.
    let mut conn = match Connection::open(&db_path).or_else(|_| Connection::open("omnivault.db")) {
        Ok(c) => c,
        Err(e) => {
            report_fatal_startup_error(
                &base_dir,
                &format!(
                    "Could not open the vault database at {}: {e}",
                    db_path.display()
                ),
            );
            panic!("failed to open database: {e}");
        }
    };
    if let Err(e) = schema::initialize_schema(&conn) {
        report_fatal_startup_error(
            &base_dir,
            &format!("The vault database could not be prepared: {e}"),
        );
        panic!("failed to init schema: {e}");
    }
    let device_id = match storage::get_or_create_device_id(&conn) {
        Ok(id) => id,
        Err(e) => {
            report_fatal_startup_error(
                &base_dir,
                &format!("The vault database could not be read: {e}"),
            );
            panic!("failed to get device_id: {e}");
        }
    };
    let _ = storage::seed_defaults_if_empty(&mut conn, &device_id);

    // Move inline base64 images from older vaults onto disk. No-op when clean.
    let mut reclaimed = 0usize;
    match db::media::migrate_inline_media_to_disk(&mut conn, &base_dir, &device_id) {
        Ok(n) => reclaimed += n,
        Err(e) => eprintln!("[media] inline media migration failed: {e:?}"),
    }
    // Older revisions may still carry the inline payloads their rows had.
    match db::media::compact_inline_media_in_revisions(&mut conn, &base_dir) {
        Ok(n) => reclaimed += n,
        Err(e) => eprintln!("[media] revision compaction failed: {e:?}"),
    }
    // Collapse duplicate autosave snapshots.
    match db::media::compact_redundant_item_revisions(&mut conn) {
        Ok(0) => {}
        Ok(n) => {
            println!("[revisions] dropped {n} duplicate item revision(s)");
            reclaimed += n;
        }
        Err(e) => eprintln!("[revisions] compaction failed: {e:?}"),
    }
    // Blobs whose only item has been deleted are dead weight; a day of grace
    // keeps an in-flight upload safe from its own vault.
    match db::media::purge_orphan_media(
        &conn,
        &base_dir,
        std::time::Duration::from_secs(24 * 60 * 60),
    ) {
        Ok(0) => {}
        Ok(n) => println!("[media] removed {n} orphaned blob(s)"),
        Err(e) => eprintln!("[media] orphan sweep failed: {e:?}"),
    }

    if reclaimed > 0 {
        println!("[media] reclaimed {reclaimed} oversized or duplicate row(s)");
    }

    // Deleted rows only free pages; the file shrinks after a VACUUM. Decide on
    // measured free space so a bloated database always recovers and a healthy
    // one never pays for an unnecessary VACUUM.
    let free_ratio = {
        let free: i64 = conn
            .query_row("PRAGMA freelist_count", [], |r| r.get(0))
            .unwrap_or(0);
        let total: i64 = conn
            .query_row("PRAGMA page_count", [], |r| r.get(0))
            .unwrap_or(0);
        if total > 0 {
            free as f64 / total as f64
        } else {
            0.0
        }
    };
    if free_ratio > 0.25 {
        println!(
            "[db] {:.0}% of the database file is unused; compacting",
            free_ratio * 100.0
        );
        if let Err(e) = conn.execute_batch("VACUUM;") {
            eprintln!("[db] VACUUM failed: {e}");
        }
        // In WAL mode the VACUUM result lands in the -wal file; checkpoint it so the
        // space is actually returned to the filesystem.
        if let Err(e) = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);") {
            eprintln!("[db] WAL checkpoint after VACUUM failed: {e}");
        }
    }

    // Restore the persisted browser-access choice before the server starts.
    http_server::set_browser_access(storage::get_meta(&conn, "browser_access", "0") == "1");

    let db = Arc::new(Mutex::new(conn));

    // Start P2P Mesh Discovery on background thread with Tokio runtime
    let peer_registry = sync::discovery::PeerRegistry::new();
    let peer_reg_clone = peer_registry.clone();
    let peer_reg_sync = peer_registry.clone();
    let peer_reg_broadcaster = peer_registry.clone();

    // Start embedded HTTP server on background thread (default port 42420)
    let mut pairing_session_handle = Arc::new(Mutex::new(None));
    let server_port = match http_server::start_http_server_with_peers(
        db.clone(),
        device_id.clone(),
        42420,
        Some(peer_registry.clone()),
    ) {
        Ok(handle) => {
            pairing_session_handle = handle.pairing_session.clone();
            handle.port
        }
        Err(err) => {
            eprintln!("Warning: Failed to start embedded http server: {err}");
            42420
        }
    };

    let dev_id_broadcaster = device_id.clone();
    let dev_id_listener = device_id.clone();
    let dev_id_sync = device_id.clone();
    let db_sync = db.clone();
    let base_dir_sync = base_dir.clone();

    let dev_name = device_name(&base_dir, &device_id);

    std::thread::spawn(move || {
        let rt = match tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
        {
            Ok(r) => r,
            Err(e) => {
                eprintln!("Warning: Failed to create Tokio runtime for discovery: {e}");
                return;
            }
        };

        rt.block_on(async move {
            let (_stop_tx, stop_rx1) = tokio::sync::watch::channel(false);
            let stop_rx2 = stop_rx1.clone();
            let stop_rx3 = stop_rx1.clone();

            let b_dev_name = dev_name.clone();
            let my_beacon = sync::discovery::DiscoveryService::new(
                dev_id_listener,
                dev_name.clone(),
                server_port,
            )
            .build_beacon();
            tokio::spawn(async move {
                let _ = sync::discovery::DiscoveryService::run_broadcaster(
                    dev_id_broadcaster,
                    b_dev_name,
                    server_port,
                    5,
                    peer_reg_broadcaster,
                    stop_rx1,
                )
                .await;
            });

            tokio::spawn(async move {
                let _ = sync::discovery::DiscoveryService::run_listener(
                    my_beacon,
                    peer_reg_clone,
                    stop_rx2,
                )
                .await;
            });

            tokio::spawn(async move {
                sync::mesh_sync::run_mesh_sync_loop(
                    db_sync,
                    dev_id_sync,
                    peer_reg_sync,
                    base_dir_sync,
                    stop_rx3,
                )
                .await;
            });

            // Keep discovery runtime alive indefinitely
            std::future::pending::<()>().await;
        });
    });

    let state = AppState {
        db: db.clone(),
        device_id,
        server_port,
        base_dir,
        peer_registry,
        pairing_session: pairing_session_handle,
    };

    tauri::Builder::default()
        .manage(state)
        .setup(|app| {
            let resolver = app.asset_resolver();
            http_server::set_embedded_assets(Box::new(move |path| {
                resolver
                    .get(path.to_string())
                    .map(|asset| (asset.bytes, asset.mime_type))
            }));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_system_status,
            get_discovered_peers_cmd,
            trigger_mesh_sync_cmd,
            get_mesh_sync_status_cmd,
            pair_with_peer_cmd,
            request_pair_approval_cmd,
            get_pending_pair_request_cmd,
            answer_pair_request_cmd,
            list_folders_cmd,
            create_folder_cmd,
            rename_folder_cmd,
            move_folder_cmd,
            delete_folder_cmd,
            list_inbox_items_cmd,
            list_folder_items_cmd,
            create_item_cmd,
            update_item_cmd,
            move_item_cmd,
            toggle_pin_item_cmd,
            delete_item_cmd,
            restore_item_cmd,
            search_items_cmd,
            save_image_media_cmd,
            get_item_media_cmd,
            get_lan_connection_info_cmd,
            save_media_to_downloads_cmd,
            open_file_in_folder_cmd,
            check_and_process_pending_shares_cmd,
            get_pairing_session_cmd,
            get_browser_access_cmd,
            set_browser_access_cmd,
            export_vault_cmd,
            list_backups_cmd,
            import_vault_cmd,
            open_url_cmd,
            install_update_cmd,
        ])
        .run(tauri::generate_context!())
        .expect("error while running omnivault application");
}
