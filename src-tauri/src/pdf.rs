//! Export PDF A4 fond clair (texte extrait + note pour équations).

use printpdf::*;
use std::fs::File;
use std::io::BufWriter;
use std::path::Path;

pub fn export_text_pdf(path: &Path, title: &str, plain_text: &str) -> Result<(), String> {
    let (doc, page1, layer1) =
        PdfDocument::new(title, Mm(210.0), Mm(297.0), "Layer 1");
    let font = doc
        .add_builtin_font(BuiltinFont::Helvetica)
        .map_err(|e| e.to_string())?;
    let font_bold = doc
        .add_builtin_font(BuiltinFont::HelveticaBold)
        .map_err(|e| e.to_string())?;

    let mut page = page1;
    let mut layer = layer1;
    let mut y = 280.0_f32;
    let left = 20.0_f32;
    let line_h = 5.5_f32;
    let max_chars = 90usize;

    {
        let layer_ref = doc.get_page(page).get_layer(layer);
        layer_ref.use_text(title, 16.0, Mm(left), Mm(y), &font_bold);
    }
    y -= 12.0;

    for paragraph in plain_text.split('\n') {
        let mut rest = paragraph;
        if rest.is_empty() {
            y -= line_h;
            continue;
        }
        while !rest.is_empty() {
            if y < 20.0 {
                let (p, l) = doc.add_page(Mm(210.0), Mm(297.0), "Layer");
                page = p;
                layer = l;
                y = 280.0;
            }
            let take = rest
                .chars()
                .take(max_chars)
                .collect::<String>()
                .len()
                .min(rest.len());
            // couper sur frontière char
            let mut end = take;
            while end > 0 && !rest.is_char_boundary(end) {
                end -= 1;
            }
            if end == 0 {
                end = rest.chars().next().map(|c| c.len_utf8()).unwrap_or(1);
            }
            let line = &rest[..end];
            let layer_ref = doc.get_page(page).get_layer(layer);
            layer_ref.use_text(line, 11.0, Mm(left), Mm(y), &font);
            rest = &rest[end..];
            y -= line_h;
        }
        y -= 2.0;
    }

    {
        let layer_ref = doc.get_page(page).get_layer(layer);
        layer_ref.use_text(
            "MathÉditeur V2 — export PDF (fond clair)",
            8.0,
            Mm(left),
            Mm(12.0),
            &font,
        );
    }

    let file = File::create(path).map_err(|e| e.to_string())?;
    doc.save(&mut BufWriter::new(file))
        .map_err(|e| e.to_string())
}
