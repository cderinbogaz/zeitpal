pub enum Observation {
    Locked,
    Idle,
    App(String, Option<String>),
    Unknown,
}

#[cfg(target_os = "macos")]
pub fn observe(files: bool) -> Observation {
    use core_foundation::{
        base::{CFType, TCFType},
        boolean::CFBoolean,
        dictionary::{CFDictionary, CFDictionaryRef},
        string::CFString,
    };
    use objc2_app_kit::NSWorkspace;
    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(state: i32, event: u32) -> f64;
        fn CGSessionCopyCurrentDictionary() -> CFDictionaryRef;
    }
    unsafe {
        let raw = CGSessionCopyCurrentDictionary();
        if raw.is_null() {
            return Observation::Locked;
        }
        let session = CFDictionary::<CFString, CFType>::wrap_under_create_rule(raw);
        if session
            .find(&CFString::new("CGSSessionScreenIsLocked"))
            .and_then(|v| v.downcast::<CFBoolean>())
            .is_some_and(bool::from)
        {
            return Observation::Locked;
        }
        if CGEventSourceSecondsSinceLastEventType(0, u32::MAX) >= 300. {
            return Observation::Idle;
        }
    }
    objc2::rc::autoreleasepool(|_| {
        NSWorkspace::sharedWorkspace()
            .frontmostApplication()
            .and_then(|app| {
                let name = app.localizedName()?.to_string();
                let file = if files {
                    crate::document::focused(&name, app.processIdentifier())
                } else {
                    None
                };
                Some(Observation::App(name, file))
            })
            .unwrap_or(Observation::Unknown)
    })
}

#[cfg(windows)]
pub fn observe(files: bool) -> Observation {
    use windows_sys::Win32::{
        Foundation::CloseHandle,
        System::{StationsAndDesktops::*, SystemInformation::GetTickCount, Threading::*},
        UI::{Input::KeyboardAndMouse::*, WindowsAndMessaging::*},
    };
    unsafe {
        let desktop = OpenInputDesktop(0, 0, DESKTOP_SWITCHDESKTOP);
        if desktop.is_null() {
            return Observation::Locked;
        }
        CloseDesktop(desktop);
        let mut input = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        if GetLastInputInfo(&mut input) != 0 && GetTickCount().wrapping_sub(input.dwTime) >= 300000
        {
            return Observation::Idle;
        }
        let mut pid = 0;
        let window = GetForegroundWindow();
        GetWindowThreadProcessId(window, &mut pid);
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if h.is_null() {
            return Observation::Unknown;
        }
        let mut path = [0u16; 1024];
        let mut size = path.len() as u32;
        let ok = QueryFullProcessImageNameW(h, 0, path.as_mut_ptr(), &mut size);
        CloseHandle(h);
        if ok == 0 {
            return Observation::Unknown;
        }
        let path = String::from_utf16_lossy(&path[..size as usize]);
        let exe = path.rsplit('\\').next().unwrap_or("").to_lowercase();
        let name = match exe.as_str() {
            "acad.exe" | "acadlt.exe" => "AutoCAD",
            "blender.exe" => "Blender",
            "rhino.exe" => "Rhino",
            "archicad.exe" => "Archicad",
            "sketchup.exe" => "SketchUp",
            "revit.exe" => "Revit",
            "chrome.exe" => "Google Chrome",
            "whatsapp.exe" => "WhatsApp",
            "msedge.exe" => "Microsoft Edge",
            other => other.trim_end_matches(".exe"),
        };
        let file = if files
            && !crate::document::formats(name).is_empty()
            && GetForegroundWindow() == window
        {
            let mut buf = [0u16; 2048];
            let n = GetWindowTextW(window, buf.as_mut_ptr(), buf.len() as i32);
            if n > 0 && n < 2047 {
                crate::document::extract(name, &String::from_utf16_lossy(&buf[..n as usize]))
            } else {
                None
            }
        } else {
            None
        };
        Observation::App(name.to_owned(), file)
    }
}
