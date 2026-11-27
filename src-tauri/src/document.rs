//! Format de fichier .mathed (JSON versionné, images incluses).

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::Path;

pub const FORMAT_VERSION: u32 = 2;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MathedDocument {
    pub version: u32,
    pub title: String,
    pub html: String,
    pub paper: String,
    pub theme: String,
    #[serde(default)]
    pub page_white: bool,
    pub zoom: f64,
    pub images: HashMap<String, String>,
    pub created_at: String,
    pub modified_at: String,
}

impl MathedDocument {
    pub fn new(html: String) -> Self {
        let now = chrono::Local::now().to_rfc3339();
        Self {
            version: FORMAT_VERSION,
            title: "Document sans titre".into(),
            html,
            paper: "seyes".into(),
            theme: "light".into(),
            page_white: false,
            zoom: 1.0,
            images: HashMap::new(),
            created_at: now.clone(),
            modified_at: now,
        }
    }
}

pub fn save_document(path: &Path, doc: &MathedDocument) -> Result<(), String> {
    let mut d = doc.clone();
    d.version = FORMAT_VERSION;
    d.modified_at = chrono::Local::now().to_rfc3339();
    let json = serde_json::to_string_pretty(&d).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
}

pub fn load_document(path: &Path) -> Result<MathedDocument, String> {
    let raw = fs::read_to_string(path).map_err(|e| e.to_string())?;
    if path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("html"))
    {
        return Ok(import_html_v1(&raw));
    }
    serde_json::from_str(&raw).map_err(|e| format!("Fichier .mathed invalide : {e}"))
}

pub fn import_html_v1(html: &str) -> MathedDocument {
    // Extraire le contenu #doc si présent
    let body = if let Some(start) = html.find("id=\"doc\"") {
        let after = &html[start..];
        if let Some(gt) = after.find('>') {
            let rest = &after[gt + 1..];
            if let Some(end) = rest.find("</div>") {
                rest[..end].to_string()
            } else {
                rest.to_string()
            }
        } else {
            html.to_string()
        }
    } else {
        html.to_string()
    };
    let mut doc = MathedDocument::new(body);
    doc.title = "Import V1".into();
    if html.contains("seyes") {
        doc.paper = "seyes".into();
    }
    doc
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;

    #[test]
    fn roundtrip() {
        let dir = env::temp_dir().join("mathed_test.mathed");
        let doc = MathedDocument::new("<p>Bonjour</p>".into());
        save_document(&dir, &doc).unwrap();
        let loaded = load_document(&dir).unwrap();
        assert_eq!(loaded.html, "<p>Bonjour</p>");
        let _ = fs::remove_file(dir);
    }
}
