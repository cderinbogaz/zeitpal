// Only request window metadata for known design tools. Never return a raw title.
pub fn formats(app: &str) -> &'static [&'static str] {
    match app
        .to_ascii_lowercase()
        .split_whitespace()
        .next()
        .unwrap_or("")
    {
        "autocad" | "acad" | "acadlt" => &["dwg", "dxf"],
        "blender" => &["blend"],
        "revit" => &["rvt", "rfa"],
        "sketchup" => &["skp"],
        "rhino" | "rhinoceros" => &["3dm"],
        "archicad" => &["pln", "pla"],
        _ => &[],
    }
}

pub fn extract(app: &str, title: &str) -> Option<String> {
    let lower = title.to_ascii_lowercase();
    let ends: Vec<_> = formats(app)
        .iter()
        .flat_map(|ext| {
            lower
                .match_indices(&format!(".{ext}"))
                .map(|(i, s)| i + s.len())
                .collect::<Vec<_>>()
        })
        .collect();
    let [end] = ends.as_slice() else { return None };
    let suffix = title[*end..].trim_start_matches(['*', ' ', ')', ']', '"']);
    if !suffix.is_empty() && !suffix.starts_with(['-', '–', '—', '|']) {
        return None;
    }
    let prefix = title[..*end].trim_start_matches(['*', ' ', '"']);
    let mut name = prefix.rsplit(['/', '\\', '[']).next()?.trim_start();
    if name == prefix {
        // Autodesk products often put the product/year before the drawing.
        for sep in [" - ", " – ", " — ", " | "] {
            if let Some((product, file)) = name.split_once(sep) {
                let p = product.to_ascii_lowercase();
                if p.starts_with("autodesk ") || p.starts_with(&app.to_ascii_lowercase()) {
                    name = file;
                    break;
                }
            }
        }
    }
    let stem = name.rsplit_once('.')?.0.trim();
    if stem.is_empty()
        || name.chars().count() > 160
        || !name
            .chars()
            .all(|c| c.is_alphanumeric() || " _-.()+,&'#@".contains(c))
        || matches!(stem.to_ascii_lowercase().as_str(), "untitled" | "unsaved")
        || ["save as ", "open ", "autodesk ", "export "]
            .iter()
            .any(|s| name.to_ascii_lowercase().starts_with(s))
    {
        return None;
    }
    Some(name.to_string())
}

#[cfg(target_os = "macos")]
pub fn trusted() -> bool {
    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn AXIsProcessTrusted() -> bool;
    }
    unsafe { AXIsProcessTrusted() }
}

#[cfg(windows)]
pub fn trusted() -> bool {
    true
}

#[cfg(target_os = "macos")]
pub fn focused(app: &str, pid: i32) -> Option<String> {
    use core_foundation::{
        base::{CFType, CFTypeRef, TCFType},
        string::{CFString, CFStringRef},
    };
    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn AXUIElementCreateApplication(pid: i32) -> CFTypeRef;
        fn AXUIElementSetMessagingTimeout(element: CFTypeRef, timeout: f32) -> i32;
        fn AXUIElementCopyAttributeValue(
            element: CFTypeRef,
            key: CFStringRef,
            out: *mut CFTypeRef,
        ) -> i32;
    }
    fn attribute(element: &CFType, key: &str) -> Option<CFType> {
        let mut value = std::ptr::null();
        unsafe {
            let e = element.as_CFTypeRef();
            if AXUIElementSetMessagingTimeout(e, 0.25) != 0
                || AXUIElementCopyAttributeValue(
                    e,
                    CFString::new(key).as_concrete_TypeRef(),
                    &mut value,
                ) != 0
                || value.is_null()
            {
                return None;
            }
            Some(CFType::wrap_under_create_rule(value))
        }
    }
    if formats(app).is_empty() || !trusted() {
        return None;
    }
    let process = unsafe {
        let raw = AXUIElementCreateApplication(pid);
        if raw.is_null() {
            return None;
        }
        CFType::wrap_under_create_rule(raw)
    };
    let window = attribute(&process, "AXFocusedWindow")?;
    let field = |key| {
        attribute(&window, key)?
            .downcast::<CFString>()
            .map(|s| s.to_string())
    };
    if let Some(document) = field("AXDocument") {
        if let Ok(url) = tauri::Url::parse(&document) {
            if url.scheme() != "file" {
                return None;
            }
            let path = url.to_file_path().ok()?;
            return extract(app, path.file_name()?.to_str()?);
        }
        if let Some(name) = extract(app, &document) {
            return Some(name);
        }
    }
    extract(app, &field("AXTitle")?)
}

#[test]
fn design_titles_only() {
    assert_eq!(
        extract("AutoCAD", "Autodesk AutoCAD 2026 - [A21 Floor.dwg*]").as_deref(),
        Some("A21 Floor.dwg")
    );
    assert_eq!(
        extract("Blender", r"Blender* [C:\client\private\A21 Render.blend]").as_deref(),
        Some("A21 Render.blend")
    );
    assert_eq!(
        extract(
            "Blender",
            "* A21 Render [/Users/test/A21 Render.blend] - Blender 5.0"
        )
        .as_deref(),
        Some("A21 Render.blend")
    );
    assert_eq!(
        extract(
            "Revit",
            "Autodesk Revit 2026 - A21.rvt - Floor Plan: Level 1"
        )
        .as_deref(),
        Some("A21.rvt")
    );
    assert_eq!(
        extract("Rhino 8", "Çatı.3DM - Rhinoceros").as_deref(),
        Some("Çatı.3DM")
    );
    for (a, t) in [
        ("Chrome", "model.blend"),
        ("Blender", "Untitled.blend"),
        ("Blender", "model.blend1"),
        ("AutoCAD", "a.dwg b.dwg"),
        ("Blender", "a.dwg"),
        ("AutoCAD", "whatever.dwg.txt"),
        ("SketchUp", "private text"),
        ("Revit", "Project.rvt\nother"),
    ] {
        assert_eq!(extract(a, t), None)
    }
}
