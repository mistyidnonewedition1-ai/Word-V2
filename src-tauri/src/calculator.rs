//! Calculatrice scientifique BTS — analyseur maison, testable hors UI.

use serde::{Deserialize, Serialize};
use std::f64::consts::{E, PI};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalcRequest {
    pub expression: String,
    pub angle_mode: AngleMode,
    pub ans: f64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "UPPERCASE")]
pub enum AngleMode {
    Deg,
    Rad,
    Grad,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalcResult {
    pub ok: bool,
    pub value: Option<f64>,
    pub display: String,
    pub error: Option<String>,
}

pub fn evaluate(req: &CalcRequest) -> CalcResult {
    let src = req.expression.trim();
    if src.is_empty() {
        return err("Expression vide");
    }
    match Parser::new(src, req.angle_mode, req.ans).parse_expr() {
        Ok(v) if v.is_finite() => CalcResult {
            ok: true,
            value: Some(v),
            display: format_number(v),
            error: None,
        },
        Ok(_) => err("Résultat non fini (∞ ou NaN)"),
        Err(e) => err(&e),
    }
}

fn err(msg: &str) -> CalcResult {
    CalcResult {
        ok: false,
        value: None,
        display: msg.to_string(),
        error: Some(msg.to_string()),
    }
}

fn format_number(v: f64) -> String {
    if (v - v.round()).abs() < 1e-12 && v.abs() < 1e15 {
        format!("{}", v.round() as i64)
    } else {
        let s = format!("{:.10}", v);
        s.trim_end_matches('0').trim_end_matches('.').to_string()
    }
}

struct Parser {
    chars: Vec<char>,
    i: usize,
    angle: AngleMode,
    ans: f64,
}

impl Parser {
    fn new(src: &str, angle: AngleMode, ans: f64) -> Self {
        Self {
            chars: src.chars().collect(),
            i: 0,
            angle,
            ans,
        }
    }

    fn peek(&self) -> Option<char> {
        self.chars.get(self.i).copied()
    }

    fn bump(&mut self) -> Option<char> {
        let c = self.peek()?;
        self.i += 1;
        Some(c)
    }

    fn skip_ws(&mut self) {
        while matches!(self.peek(), Some(c) if c.is_whitespace()) {
            self.i += 1;
        }
    }

    fn parse_expr(&mut self) -> Result<f64, String> {
        let v = self.parse_add()?;
        self.skip_ws();
        if self.i != self.chars.len() {
            return Err(format!("Caractère inattendu près de « {} »", self.peek().unwrap_or('?')));
        }
        Ok(v)
    }

    fn parse_add(&mut self) -> Result<f64, String> {
        let mut v = self.parse_mul()?;
        loop {
            self.skip_ws();
            match self.peek() {
                Some('+') => {
                    self.bump();
                    v += self.parse_mul()?;
                }
                Some('-') => {
                    self.bump();
                    v -= self.parse_mul()?;
                }
                _ => break,
            }
        }
        Ok(v)
    }

    fn parse_mul(&mut self) -> Result<f64, String> {
        let mut v = self.parse_pow()?;
        loop {
            self.skip_ws();
            match self.peek() {
                Some('×') | Some('*') => {
                    self.bump();
                    v *= self.parse_pow()?;
                }
                Some('÷') | Some('/') => {
                    self.bump();
                    let d = self.parse_pow()?;
                    if d == 0.0 {
                        return Err("Division par zéro".into());
                    }
                    v /= d;
                }
                Some('%') => {
                    self.bump();
                    v = v * self.parse_pow()? / 100.0;
                }
                _ => break,
            }
        }
        Ok(v)
    }

    fn parse_pow(&mut self) -> Result<f64, String> {
        let base = self.parse_unary()?;
        self.skip_ws();
        if matches!(self.peek(), Some('^')) {
            self.bump();
            let exp = self.parse_unary()?;
            Ok(base.powf(exp))
        } else {
            Ok(base)
        }
    }

    fn parse_unary(&mut self) -> Result<f64, String> {
        self.skip_ws();
        match self.peek() {
            Some('+') => {
                self.bump();
                self.parse_unary()
            }
            Some('-') => {
                self.bump();
                Ok(-self.parse_unary()?)
            }
            _ => self.parse_primary(),
        }
    }

    fn parse_primary(&mut self) -> Result<f64, String> {
        self.skip_ws();
        if self.peek() == Some('(') {
            self.bump();
            let v = self.parse_add()?;
            self.skip_ws();
            if self.bump() != Some(')') {
                return Err("Parenthèse fermante manquante".into());
            }
            return Ok(v);
        }

        if self.peek().is_some_and(|c| c.is_ascii_digit() || c == '.' || c == ',') {
            return self.parse_number();
        }

        let name = self.parse_ident()?;
        match name.as_str() {
            "pi" | "π" => Ok(PI),
            "e" => Ok(E),
            "ans" | "Ans" => Ok(self.ans),
            "sin" => {
                let x = self.call_arg()?;
                Ok(self.trig(f64::sin, x)?)
            }
            "cos" => {
                let x = self.call_arg()?;
                Ok(self.trig(f64::cos, x)?)
            }
            "tan" => {
                let x = self.call_arg()?;
                Ok(self.trig(f64::tan, x)?)
            }
            "asin" | "arcsin" => {
                let x = self.call_arg()?;
                Ok(self.inv_trig(f64::asin, x)?)
            }
            "acos" | "arccos" => {
                let x = self.call_arg()?;
                Ok(self.inv_trig(f64::acos, x)?)
            }
            "atan" | "arctan" => {
                let x = self.call_arg()?;
                Ok(self.inv_trig(f64::atan, x)?)
            }
            "sinh" => {
                let x = self.call_arg()?;
                Ok(x.sinh())
            }
            "cosh" => {
                let x = self.call_arg()?;
                Ok(x.cosh())
            }
            "tanh" => {
                let x = self.call_arg()?;
                Ok(x.tanh())
            }
            "log" | "log10" => {
                let x = self.call_arg()?;
                if x <= 0.0 {
                    return Err("log : argument ≤ 0".into());
                }
                Ok(x.log10())
            }
            "ln" | "logE" => {
                let x = self.call_arg()?;
                if x <= 0.0 {
                    return Err("ln : argument ≤ 0".into());
                }
                Ok(x.ln())
            }
            "sqrt" | "√" => {
                let x = self.call_arg()?;
                if x < 0.0 {
                    return Err("Racine d'un nombre négatif".into());
                }
                Ok(x.sqrt())
            }
            "abs" => {
                let x = self.call_arg()?;
                Ok(x.abs())
            }
            "exp" => {
                let x = self.call_arg()?;
                Ok(x.exp())
            }
            "fact" | "factorial" => {
                let x = self.call_arg()?;
                factorial(x)
            }
            "db10" => {
                let x = self.call_arg()?;
                Ok(10.0 * x.log10())
            }
            "db20" => {
                let x = self.call_arg()?;
                Ok(20.0 * x.log10())
            }
            "invdb10" => {
                let x = self.call_arg()?;
                Ok(10f64.powf(x / 10.0))
            }
            "invdb20" => {
                let x = self.call_arg()?;
                Ok(10f64.powf(x / 20.0))
            }
            "nCr" => {
                let (n, r) = self.call_two()?;
                combination(n, r)
            }
            "nPr" => {
                let (n, r) = self.call_two()?;
                permutation(n, r)
            }
            "root" => {
                let (n, x) = self.call_two()?;
                Ok(x.powf(1.0 / n))
            }
            other => Err(format!("Fonction inconnue : {other}")),
        }
    }

    fn call_arg(&mut self) -> Result<f64, String> {
        self.skip_ws();
        if self.peek() != Some('(') {
            return Err("« ( » attendue après la fonction".into());
        }
        self.bump();
        let v = self.parse_add()?;
        self.skip_ws();
        if self.bump() != Some(')') {
            return Err("« ) » manquante".into());
        }
        Ok(v)
    }

    fn call_two(&mut self) -> Result<(f64, f64), String> {
        self.skip_ws();
        if self.bump() != Some('(') {
            return Err("« ( » attendue".into());
        }
        let a = self.parse_add()?;
        self.skip_ws();
        match self.bump() {
            Some(',') | Some(';') => {}
            _ => return Err("Virgule attendue entre les arguments".into()),
        }
        let b = self.parse_add()?;
        self.skip_ws();
        if self.bump() != Some(')') {
            return Err("« ) » manquante".into());
        }
        Ok((a, b))
    }

    fn parse_number(&mut self) -> Result<f64, String> {
        let start = self.i;
        while self
            .peek()
            .is_some_and(|c| c.is_ascii_digit() || c == '.' || c == ',')
        {
            self.i += 1;
        }
        // scientific EXP
        if matches!(self.peek(), Some('e') | Some('E')) {
            self.i += 1;
            if matches!(self.peek(), Some('+') | Some('-')) {
                self.i += 1;
            }
            while self.peek().is_some_and(|c| c.is_ascii_digit()) {
                self.i += 1;
            }
        }
        let raw: String = self.chars[start..self.i]
            .iter()
            .map(|c| if *c == ',' { '.' } else { *c })
            .collect();
        raw.parse::<f64>()
            .map_err(|_| format!("Nombre invalide : {raw}"))
    }

    fn parse_ident(&mut self) -> Result<String, String> {
        self.skip_ws();
        let start = self.i;
        while self
            .peek()
            .is_some_and(|c| c.is_alphabetic() || c == '_' || c == '√' || c == 'π')
        {
            self.i += 1;
        }
        if start == self.i {
            return Err("Expression inattendue".into());
        }
        Ok(self.chars[start..self.i].iter().collect())
    }

    fn trig(&self, f: fn(f64) -> f64, x: f64) -> Result<f64, String> {
        Ok(f(to_rad(x, self.angle)))
    }

    fn inv_trig(&self, f: fn(f64) -> f64, x: f64) -> Result<f64, String> {
        Ok(from_rad(f(x), self.angle))
    }
}

fn to_rad(x: f64, mode: AngleMode) -> f64 {
    match mode {
        AngleMode::Rad => x,
        AngleMode::Deg => x * PI / 180.0,
        AngleMode::Grad => x * PI / 200.0,
    }
}

fn from_rad(x: f64, mode: AngleMode) -> f64 {
    match mode {
        AngleMode::Rad => x,
        AngleMode::Deg => x * 180.0 / PI,
        AngleMode::Grad => x * 200.0 / PI,
    }
}

fn factorial(x: f64) -> Result<f64, String> {
    if x < 0.0 || (x - x.round()).abs() > 1e-9 {
        return Err("Factorielle : entier ≥ 0 requis".into());
    }
    let n = x.round() as u64;
    if n > 170 {
        return Err("Factorielle trop grande".into());
    }
    let mut r = 1.0;
    for i in 2..=n {
        r *= i as f64;
    }
    Ok(r)
}

fn combination(n: f64, r: f64) -> Result<f64, String> {
    let n = n.round() as u64;
    let r = r.round() as u64;
    if r > n {
        return Err("nCr : r > n".into());
    }
    Ok(permutation(n as f64, r as f64)? / factorial(r as f64)?)
}

fn permutation(n: f64, r: f64) -> Result<f64, String> {
    let n = n.round() as u64;
    let r = r.round() as u64;
    if r > n {
        return Err("nPr : r > n".into());
    }
    let mut out = 1.0;
    for i in 0..r {
        out *= (n - i) as f64;
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn calc(expr: &str, mode: AngleMode) -> f64 {
        let r = evaluate(&CalcRequest {
            expression: expr.into(),
            angle_mode: mode,
            ans: 0.0,
        });
        assert!(r.ok, "{:?} => {:?}", expr, r.error);
        r.value.unwrap()
    }

    #[test]
    fn float_add() {
        let v = calc("0.1+0.2", AngleMode::Deg);
        assert!((v - 0.3).abs() < 1e-12);
    }

    #[test]
    fn sin_30() {
        let v = calc("sin(30)", AngleMode::Deg);
        assert!((v - 0.5).abs() < 1e-12);
    }

    #[test]
    fn sin_pi() {
        let v = calc("sin(pi)", AngleMode::Rad);
        assert!(v.abs() < 1e-12);
    }

    #[test]
    fn precedence() {
        assert!((calc("2+3*4", AngleMode::Deg) - 14.0).abs() < 1e-12);
    }

    #[test]
    fn factorial_5() {
        assert!((calc("fact(5)", AngleMode::Deg) - 120.0).abs() < 1e-12);
    }

    #[test]
    fn log_1000() {
        assert!((calc("log(1000)", AngleMode::Deg) - 3.0).abs() < 1e-12);
    }

    #[test]
    fn div_zero() {
        let r = evaluate(&CalcRequest {
            expression: "10/0".into(),
            angle_mode: AngleMode::Deg,
            ans: 0.0,
        });
        assert!(!r.ok);
    }
}
