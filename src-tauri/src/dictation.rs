//! Dictée vocale — Web Speech côté front ; natif Apple Speech sur macOS.

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

static LISTENING: AtomicBool = AtomicBool::new(false);
static APP: Mutex<Option<AppHandle>> = Mutex::new(None);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DictationPayload {
    text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

#[tauri::command]
pub fn dictation_available() -> bool {
    #[cfg(target_os = "macos")]
    {
        unsafe { mathed_speech_available() == 1 }
    }
    #[cfg(not(target_os = "macos"))]
    {
        true
    }
}

#[tauri::command]
pub fn dictation_is_listening() -> bool {
    LISTENING.load(Ordering::SeqCst)
}

#[tauri::command]
pub fn dictation_start(app: AppHandle, lang: Option<String>) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let locale = lang.unwrap_or_else(|| "fr-FR".into());
        if LISTENING.load(Ordering::SeqCst) {
            unsafe { mathed_speech_stop() };
        }
        LISTENING.store(true, Ordering::SeqCst);
        *APP.lock().map_err(|e| e.to_string())? = Some(app.clone());

        let rc = unsafe { mathed_speech_start(c_str(&locale).as_ptr(), Some(speech_callback)) };
        if rc != 0 {
            LISTENING.store(false, Ordering::SeqCst);
            return Err("Impossible de démarrer la dictée native.".into());
        }
        let _ = app.emit(
            "dictation-status",
            DictationPayload {
                text: "listening".into(),
                error: None,
            },
        );
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, lang);
        Err("Utilise la dictée Web Speech sur cette plateforme.".into())
    }
}

#[tauri::command]
pub fn dictation_stop(app: AppHandle) -> Result<(), String> {
    LISTENING.store(false, Ordering::SeqCst);
    #[cfg(target_os = "macos")]
    unsafe {
        mathed_speech_stop();
    }
    let _ = app.emit(
        "dictation-status",
        DictationPayload {
            text: "stopped".into(),
            error: None,
        },
    );
    Ok(())
}

#[cfg(target_os = "macos")]
fn c_str(s: &str) -> std::ffi::CString {
    std::ffi::CString::new(s.replace('\0', "")).unwrap_or_default()
}

#[cfg(target_os = "macos")]
extern "C" {
    fn mathed_speech_start(
        locale: *const std::os::raw::c_char,
        callback: Option<
            unsafe extern "C" fn(*const std::os::raw::c_char, i32, *const std::os::raw::c_char),
        >,
    ) -> i32;
    fn mathed_speech_stop();
    fn mathed_speech_available() -> i32;
}

#[cfg(target_os = "macos")]
unsafe extern "C" fn speech_callback(
    text: *const std::os::raw::c_char,
    is_final: i32,
    error: *const std::os::raw::c_char,
) {
    use std::ffi::CStr;

    let err = if error.is_null() {
        None
    } else {
        Some(CStr::from_ptr(error).to_string_lossy().into_owned())
    };
    let txt = if text.is_null() {
        String::new()
    } else {
        CStr::from_ptr(text).to_string_lossy().into_owned()
    };

    let app = match APP.lock() {
        Ok(guard) => guard.clone(),
        Err(_) => None,
    };
    let Some(app) = app else { return };

    if let Some(e) = err {
        LISTENING.store(false, Ordering::SeqCst);
        let _ = app.emit(
            "dictation-error",
            DictationPayload {
                text: String::new(),
                error: Some(e),
            },
        );
        let _ = app.emit(
            "dictation-status",
            DictationPayload {
                text: "stopped".into(),
                error: None,
            },
        );
        return;
    }
    if txt.is_empty() {
        return;
    }
    let event = if is_final != 0 {
        "dictation-final"
    } else {
        "dictation-interim"
    };
    let _ = app.emit(
        event,
        DictationPayload {
            text: txt,
            error: None,
        },
    );
}
