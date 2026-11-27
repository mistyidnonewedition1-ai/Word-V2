//! Références dB et outils audiovisuels (calculs côté Rust).

use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DbLevels {
    pub volts: f64,
    pub dbu: f64,
    pub dbv: f64,
    pub dbm_600: f64,
}

pub fn from_volts(u: f64) -> DbLevels {
    let dbu = if u > 0.0 {
        20.0 * (u / 0.775).log10()
    } else {
        f64::NEG_INFINITY
    };
    let dbv = if u > 0.0 {
        20.0 * u.log10()
    } else {
        f64::NEG_INFINITY
    };
    let dbm_600 = if u > 0.0 {
        10.0 * ((u * u / 600.0) / 0.001).log10()
    } else {
        f64::NEG_INFINITY
    };
    DbLevels {
        volts: u,
        dbu,
        dbv,
        dbm_600,
    }
}

pub fn from_dbu(dbu: f64) -> DbLevels {
    from_volts(0.775 * 10f64.powf(dbu / 20.0))
}

pub fn sum_levels(levels: &[f64]) -> f64 {
    let sum: f64 = levels.iter().map(|l| 10f64.powf(l / 10.0)).sum();
    10.0 * sum.log10()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolRequest {
    pub id: String,
    pub inputs: Vec<f64>,
    pub text_inputs: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolResult {
    pub ok: bool,
    pub text: String,
    pub formula: Option<String>,
}

fn ok(text: impl Into<String>, formula: &str) -> ToolResult {
    ToolResult {
        ok: true,
        text: text.into(),
        formula: Some(formula.into()),
    }
}

fn fail(msg: &str) -> ToolResult {
    ToolResult {
        ok: false,
        text: msg.into(),
        formula: None,
    }
}

pub fn run_tool(req: &ToolRequest) -> ToolResult {
    match req.id.as_str() {
        "sum_db" => {
            let levels = if let Some(t) = &req.text_inputs {
                t.first()
                    .unwrap_or(&String::new())
                    .split([';', ';', ' '])
                    .filter(|s| !s.is_empty())
                    .filter_map(|s| s.replace(',', ".").parse().ok())
                    .collect::<Vec<f64>>()
            } else {
                req.inputs.clone()
            };
            if levels.is_empty() {
                return fail("Indiquez des niveaux (ex. 80;83)");
            }
            ok(
                format!("L = {:.1} dB", sum_levels(&levels)),
                "L = 10·log(Σ 10^(Li/10))",
            )
        }
        "diff_db" => match req.inputs.as_slice() {
            [a, b, ..] => ok(format!("ΔL = {:.2} dB", a - b), "ΔL = L1 − L2"),
            _ => fail("2 paramètres requis"),
        },
        "voltage_db" => match req.inputs.as_slice() {
            [k, ..] => ok(format!("{:.2} dB", 20.0 * k.log10()), "20·log(U2/U1)"),
            _ => fail("Paramètre manquant"),
        },
        "power_db" => match req.inputs.as_slice() {
            [k, ..] => ok(format!("{:.2} dB", 10.0 * k.log10()), "10·log(P2/P1)"),
            _ => fail("Paramètre manquant"),
        },
        "spl_distance" => match req.inputs.as_slice() {
            [l, d, ..] => ok(
                format!("L({d} m) = {:.1} dB SPL", l - 20.0 * d.log10()),
                "L(d) = L(1 m) − 20·log(d)",
            ),
            _ => fail("2 paramètres requis"),
        },
        "wavelength" => match req.inputs.as_slice() {
            [f, ..] => ok(
                format!("λ = {:.3} m (c = 343 m/s)", 343.0 / f),
                "λ = c / f",
            ),
            _ => fail("Paramètre manquant"),
        },
        "nyquist" => match req.inputs.as_slice() {
            [fe, ..] => ok(format!("f max = {} Hz", fe / 2.0), "fmax = fe / 2"),
            _ => fail("Paramètre manquant"),
        },
        "audio_pcm" => match req.inputs.as_slice() {
            [fs, bits, ch, min, ..] => {
                let mo = fs * bits * ch * min * 60.0 / 8.0 / 1e6;
                ok(
                    format!("{:.1} Mo", mo),
                    "taille = fe × bits × canaux × durée / 8",
                )
            }
            _ => fail("4 paramètres requis"),
        },
        "video_size" => match req.inputs.as_slice() {
            [mbps, min, ..] => ok(
                format!("{:.2} Go", mbps * min * 60.0 / 8.0 / 1e3),
                "Go = débit(Mb/s) × s / 8 / 1000",
            ),
            _ => fail("2 paramètres requis"),
        },
        "timecode" => match req.inputs.as_slice() {
            [fps, secs, ..] => {
                let f = fps.round() as i64;
                let frames = f * (secs.round() as i64);
                let h = frames / (f * 3600);
                let m = (frames / (f * 60)) % 60;
                let s = (frames / f) % 60;
                let fr = frames % f;
                ok(
                    format!(
                        "{frames} images, timecode {:02}:{:02}:{:02}:{:02}",
                        h, m, s, fr
                    ),
                    "TC = images / fps",
                )
            }
            _ => fail("2 paramètres requis"),
        },
        "sabine" => match req.inputs.as_slice() {
            [v, a, ..] => ok(
                format!("TR = {:.2} s", 0.161 * v / a),
                "TR = 0,161 × V / A",
            ),
            _ => fail("2 paramètres requis"),
        },
        "delay_ms_m" => match req.inputs.as_slice() {
            [ms, ..] => ok(
                format!("{:.2} m (à 343 m/s)", ms * 0.343),
                "d = t(ms) × 0,343",
            ),
            _ => fail("Paramètre manquant"),
        },
        "delay_m_ms" => match req.inputs.as_slice() {
            [m, ..] => ok(format!("{:.2} ms", m / 0.343), "t(ms) = d / 0,343"),
            _ => fail("Paramètre manquant"),
        },
        "note_freq" => match req.inputs.as_slice() {
            [n, ..] => {
                let f = 440.0 * 2f64.powf((n - 69.0) / 12.0);
                ok(format!("{:.2} Hz", f), "f = 440 × 2^((n−69)/12)")
            }
            _ => fail("Paramètre manquant"),
        },
        "room_modes" => match req.inputs.as_slice() {
            [lx, ly, lz, ..] => {
                let c = 343.0;
                let fx = c / (2.0 * lx);
                let fy = c / (2.0 * ly);
                let fz = c / (2.0 * lz);
                ok(
                    format!(
                        "Modes axiaux : fx={:.1} Hz, fy={:.1} Hz, fz={:.1} Hz",
                        fx, fy, fz
                    ),
                    "f = c/(2L) · √(nx²+ny²+nz²)",
                )
            }
            _ => fail("3 paramètres requis"),
        },
        "snr" => match req.inputs.as_slice() {
            [sig, noise, ..] => ok(
                format!("SNR = {:.1} dB", sig - noise),
                "SNR = Lsignal − Lbruit",
            ),
            _ => fail("2 paramètres requis"),
        },
        "dynamic_bits" => match req.inputs.as_slice() {
            [bits, ..] => ok(format!("{:.1} dB", 6.02 * bits), "D ≈ 6,02 × N bits"),
            _ => fail("Paramètre manquant"),
        },
        "ohm" => match req.inputs.as_slice() {
            [u, r, ..] => ok(format!("I = {:.4} A", u / r), "I = U / R"),
            _ => fail("2 paramètres requis"),
        },
        "power_elec" => match req.inputs.as_slice() {
            [u, i, ..] => ok(format!("P = {:.3} W", u * i), "P = U × I"),
            _ => fail("2 paramètres requis"),
        },
        "cable_att" => match req.inputs.as_slice() {
            [db_per_100m, len, ..] => ok(
                format!("Atténuation = {:.2} dB", db_per_100m * len / 100.0),
                "A = (dB/100 m) × L / 100",
            ),
            _ => fail("2 paramètres requis"),
        },
        "dof_approx" => match req.inputs.as_slice() {
            [f, n, _d, ..] => {
                let c = 0.03;
                let f_m = f / 1000.0;
                let h = (f_m * f_m) / (n * c / 1000.0);
                ok(format!("Hyperfocale ≈ {:.2} m", h), "H ≈ f² / (N × c)")
            }
            _ => fail("3 paramètres requis"),
        },
        "fov" => match req.inputs.as_slice() {
            [f, sensor, ..] => {
                let fov = 2.0 * ((sensor / (2.0 * f)).atan()) * 180.0 / PI;
                ok(
                    format!("Champ horizontal ≈ {:.1}°", fov),
                    "FOV = 2·arctan(capteur/(2f))",
                )
            }
            _ => fail("2 paramètres requis"),
        },
        "exposure_ev" => match req.inputs.as_slice() {
            [n, t, iso, ..] => {
                let ev = n.log2() - t.log2() - (iso / 100.0).log2();
                ok(
                    format!("EV ≈ {:.2}", ev),
                    "EV = log2(N²) − log2(t) − log2(ISO/100)",
                )
            }
            _ => fail("3 paramètres requis"),
        },
        "disk_rushes" => match req.inputs.as_slice() {
            [mbps, hours, ..] => ok(
                format!("{:.1} Go", mbps * hours * 3600.0 / 8.0 / 1e3),
                "espace = débit × durée",
            ),
            _ => fail("2 paramètres requis"),
        },
        "budget_tva" => match req.inputs.as_slice() {
            [ht, tva, ..] => {
                let ttc = ht * (1.0 + tva / 100.0);
                ok(
                    format!("TTC = {:.2} € (TVA {:.2} €)", ttc, ttc - ht),
                    "TTC = HT × (1 + TVA%)",
                )
            }
            _ => fail("2 paramètres requis"),
        },
        "convert_level" => match req.inputs.as_slice() {
            [u, ..] => {
                let l = from_volts(*u);
                ok(
                    format!(
                        "{:.4} V → {:.2} dBu | {:.2} dBV | {:.2} dBm (600 Ω)",
                        l.volts, l.dbu, l.dbv, l.dbm_600
                    ),
                    "dBu=20·log(U/0,775) ; dBV=20·log(U/1)",
                )
            }
            _ => fail("Paramètre manquant"),
        },
        other => fail(&format!("Outil inconnu : {other}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dbu_plus4() {
        let l = from_dbu(4.0);
        assert!((l.volts - 1.228).abs() < 0.01);
    }

    #[test]
    fn sum_two() {
        let s = sum_levels(&[80.0, 80.0]);
        assert!((s - 83.0).abs() < 0.1);
    }
}
