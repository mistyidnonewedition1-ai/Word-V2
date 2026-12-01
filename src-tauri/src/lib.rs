mod calculator;
mod db;
mod dictation;
mod document;
mod pdf;

use calculator::{evaluate, CalcRequest, CalcResult};
use db::{from_dbu, from_volts, run_tool, DbLevels, ToolRequest, ToolResult};
use document::{load_document, save_document, MathedDocument};
use pdf::export_text_pdf;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::Manager;

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SavePayload {
    path: String,
    document: MathedDocument,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PdfPayload {
    path: String,
    title: String,
    text: String,
}

#[tauri::command]
fn calc_evaluate(req: CalcRequest) -> CalcResult {
    evaluate(&req)
}

#[tauri::command]
fn tool_run(req: ToolRequest) -> ToolResult {
    run_tool(&req)
}

#[tauri::command]
fn db_from_volts(volts: f64) -> DbLevels {
    from_volts(volts)
}

#[tauri::command]
fn db_from_dbu(dbu: f64) -> DbLevels {
    from_dbu(dbu)
}

#[tauri::command]
fn document_save(payload: SavePayload) -> Result<(), String> {
    save_document(PathBuf::from(payload.path).as_path(), &payload.document)
}

#[tauri::command]
fn document_load(path: String) -> Result<MathedDocument, String> {
    load_document(PathBuf::from(path).as_path())
}

#[tauri::command]
fn document_new() -> MathedDocument {
    MathedDocument::new(
        "<h2>Nouveau document</h2><p>Écrivez votre texte ici. Alt+= pour une équation.</p>".into(),
    )
}

#[tauri::command]
fn export_pdf(payload: PdfPayload) -> Result<(), String> {
    export_text_pdf(
        PathBuf::from(payload.path).as_path(),
        &payload.title,
        &payload.text,
    )
}

#[tauri::command]
fn write_binary_file(path: String, data_base64: String) -> Result<(), String> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    let bytes = STANDARD
        .decode(data_base64.trim())
        .map_err(|e| format!("Base64 invalide : {e}"))?;
    if let Some(parent) = PathBuf::from(&path).parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    std::fs::write(&path, bytes).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    if let Some(parent) = PathBuf::from(&path).parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    std::fs::write(&path, contents).map_err(|e| e.to_string())
}

#[tauri::command]
fn app_version() -> String {
    env!("CARGO_PKG_VERSION").into()
}

#[tauri::command]
fn autosave_path(app: tauri::AppHandle) -> Result<String, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("autosave.mathed").to_string_lossy().into())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            calc_evaluate,
            tool_run,
            db_from_volts,
            db_from_dbu,
            document_save,
            document_load,
            document_new,
            export_pdf,
            write_binary_file,
            write_text_file,
            app_version,
            autosave_path,
            dictation::dictation_available,
            dictation::dictation_is_listening,
            dictation::dictation_start,
            dictation::dictation_stop,
        ])
        .run(tauri::generate_context!())
        .expect("erreur au démarrage de MathÉditeur");
}
