use super::{control, now, App, Shared};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{TrayIcon, TrayIconBuilder},
    Manager, Wry,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Mode {
    Ready,
    Recording,
    Paused,
    Error,
}

// Ring with a clock hand, recording dot, pause bars or exclamation point.
// macOS applies its own foreground colour to the template's alpha channel.
fn icon(mode: Mode) -> Image<'static> {
    let mut rgba = Vec::with_capacity(32 * 32 * 4);
    let color = match mode {
        Mode::Ready => [119, 135, 152],
        Mode::Recording => [17, 193, 143],
        Mode::Paused => [244, 163, 34],
        Mode::Error => [235, 71, 75],
    };
    for y in 0..32 {
        for x in 0..32 {
            let (dx, dy) = (x as f32 - 15.5, y as f32 - 15.5);
            let r = dx.hypot(dy);
            let ring = (1.9 - (r - 13.).abs()).clamp(0., 1.);
            let core = match mode {
                Mode::Recording => (7.5 - r).clamp(0., 1.),
                Mode::Paused => {
                    if (2..=6).contains(&(dx.abs() as i32)) && dy.abs() < 7. {
                        1.
                    } else {
                        0.
                    }
                }
                Mode::Error => {
                    if dx.abs() < 2. && ((-8.0..2.0).contains(&dy) || (4.0..8.0).contains(&dy)) {
                        1.
                    } else {
                        0.
                    }
                }
                Mode::Ready => {
                    if (dx.abs() < 1.6 && (-8.0..1.0).contains(&dy))
                        || ((-1.0..6.0).contains(&dx) && (dy - 0.65 * dx).abs() < 1.8)
                    {
                        1.
                    } else {
                        0.
                    }
                }
            };
            rgba.extend_from_slice(&color);
            rgba.push((255. * ring.max(core)) as u8);
        }
    }
    Image::new_owned(rgba, 32, 32)
}

fn duration(ms: u64) -> String {
    let s = ms / 1000;
    format!("{:02}:{:02}:{:02}", s / 3600, s / 60 % 60, s % 60)
}

#[derive(PartialEq)]
pub struct Status {
    mode: Mode,
    label: String,
    timer: String,
    sync: String,
    action: &'static str,
    enabled: bool,
    active: bool,
}
impl Status {
    pub fn from_app(a: &App) -> Self {
        let ready = !a.d.access.is_empty();
        let (mode, label, action) = if a.failed {
            (Mode::Error, "Tracking halted", "Start")
        } else if !ready {
            (Mode::Ready, "Signed out", "Sign in…")
        } else {
            match a.d.state.as_str() {
                "running" => (Mode::Recording, "Recording", "Pause"),
                "paused" => (Mode::Paused, "Paused", "Resume"),
                _ => (Mode::Ready, "Stopped", "Start"),
            }
        };
        let active = matches!(mode, Mode::Recording | Mode::Paused);
        let extra = if mode == Mode::Recording {
            now().saturating_sub(a.d.last).min(5000)
        } else {
            0
        };
        let timer = duration(a.d.elapsed + extra);
        let sync = if !a.message.is_empty() {
            a.message.clone()
        } else if !a.d.queue.is_empty() {
            "Sync pending".into()
        } else if !a.task.is_empty() {
            "Connecting…".into()
        } else if !ready {
            "Open ZeitPal to sign in".into()
        } else if a.d.state == "stopped" && a.d.seq > 0 {
            "Session synced".into()
        } else if active && a.d.seq > 0 {
            format!("Synced {}s ago", now().saturating_sub(a.d.boundary) / 1000)
        } else if active {
            "Waiting for first sync".into()
        } else {
            "Ready to track".into()
        };
        let enabled = !a.failed
            && a.task.is_empty()
            && (active || a.d.queue.is_empty())
            && !(mode == Mode::Paused && now().saturating_sub(a.d.authorized) >= 28800000);
        Self {
            mode,
            label: if mode == Mode::Recording && a.d.files() && crate::document::trusted() {
                "Recording · design filenames".into()
            } else {
                label.into()
            },
            timer,
            sync,
            action,
            enabled,
            active,
        }
    }
}

pub struct Tray {
    icon: TrayIcon<Wry>,
    status: MenuItem<Wry>,
    sync: MenuItem<Wry>,
    toggle: MenuItem<Wry>,
    stop: MenuItem<Wry>,
    previous: Option<Status>,
}
pub fn show(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}
impl Tray {
    pub fn new(app: &tauri::App) -> tauri::Result<Self> {
        let item = |id: &str, label: &str, enabled| {
            MenuItem::with_id(app, id, label, enabled, None::<&str>)
        };
        let status = item("status", "ZeitPal", false)?;
        let sync = item("sync", "Starting…", false)?;
        let toggle = item("toggle", "Start", false)?;
        let stop = item("stop", "Stop", false)?;
        let open = item("show", "Open ZeitPal", true)?;
        let web = item("report", "View app report…", true)?;
        let quit = item("quit-zeitpal", "Quit ZeitPal", true)?;
        let menu = Menu::with_items(
            app,
            &[
                &status,
                &sync,
                &PredefinedMenuItem::separator(app)?,
                &toggle,
                &stop,
                &PredefinedMenuItem::separator(app)?,
                &web,
                &open,
                &quit,
            ],
        )?;
        let icon = TrayIconBuilder::new()
            .icon_templated(icon(Mode::Ready))
            .tooltip("ZeitPal")
            .menu(&menu)
            .show_menu_on_left_click(true)
            .on_menu_event(|app, event| {
                let state = app.state::<Shared>();
                let action = match event.id.as_ref() {
                    "show" => return show(app),
                    "quit-zeitpal" => return app.exit(0),
                    "report" => "web",
                    "stop" => "stop",
                    "toggle" => {
                        let next = {
                            let a = state.lock().unwrap();
                            if a.d.access.is_empty() {
                                None
                            } else {
                                Some(match a.d.state.as_str() {
                                    "running" => "pause",
                                    "paused" => "resume",
                                    _ => "start",
                                })
                            }
                        };
                        let Some(next) = next else { return show(app) };
                        next
                    }
                    _ => return,
                };
                control(action.into(), app.clone(), state);
            })
            .build(app)?;
        Ok(Self {
            icon,
            status,
            sync,
            toggle,
            stop,
            previous: None,
        })
    }
    // These calls can block on the UI thread. Never hold the app mutex here.
    pub fn update(&mut self, s: Status) {
        let old = self.previous.as_ref();
        if old == Some(&s) {
            return;
        }
        if old.map(|p| p.mode) != Some(s.mode) {
            let _ = self.icon.set_icon_templated(Some(icon(s.mode)));
        }
        let header = format!("ZeitPal · {} · {}", s.label, s.timer);
        let _ = self.status.set_text(&header);
        let _ = self
            .icon
            .set_tooltip(Some(format!("{} · {}", header, s.sync)));
        #[cfg(target_os = "macos")]
        let _ = self
            .icon
            .set_title(Some(if s.active { s.timer.as_str() } else { "" }));
        if old.map(|p| &p.sync) != Some(&s.sync) {
            let _ = self.sync.set_text(&s.sync);
        }
        if old.map(|p| p.action) != Some(s.action) {
            let _ = self.toggle.set_text(s.action);
        }
        if old.map(|p| p.enabled) != Some(s.enabled) {
            let _ = self.toggle.set_enabled(s.enabled);
        }
        if old.map(|p| p.active) != Some(s.active) {
            let _ = self.stop.set_enabled(s.active);
        }
        self.previous = Some(s);
    }
}

#[test]
fn menu_clock_and_indicators() {
    assert_eq!(duration(3723500), "01:02:03");
    assert_ne!(icon(Mode::Recording).rgba(), icon(Mode::Paused).rgba());
    assert_ne!(icon(Mode::Ready).rgba(), icon(Mode::Error).rgba());
}
