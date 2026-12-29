#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod document;
mod login;
mod platform;
mod storage;
mod tray;
use platform::Observation;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::VecDeque,
    sync::Mutex,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::Manager;
const SITE: &str = "https://zeitpal.com";
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[derive(Serialize, Deserialize, Default)]
struct Data {
    #[serde(skip)]
    files_until: u64,
    access: String,
    refresh: String,
    authorized: u64,
    id: String,
    state: String,
    seq: u64,
    boundary: u64,
    last: u64,
    elapsed: u64,
    parts: Vec<Value>,
    queue: VecDeque<Value>,
    pending_start: String,
    #[serde(default)]
    organization: String,
    #[serde(default)]
    restart: bool,
}
impl Data {
    fn files(&self) -> bool {
        now() < self.files_until
    }
    fn capture(&mut self, next: &str) {
        let files = self.files();
        self.sample(now(), next, || platform::observe(files))
    }
    fn sample(&mut self, t: u64, mut next: &str, observe: impl FnOnce() -> Observation) {
        if self.state != "running" && self.state != "paused" {
            return;
        }
        let ms = t.saturating_sub(self.last);
        let mut part = if self.state == "paused" {
            json!({"kind":"paused"})
        } else if ms > 15000 || t < self.last || t.saturating_sub(self.authorized) > 28800000 {
            if next != "stopped" {
                next = "paused"
            }
            json!({"kind":"gap"})
        } else {
            match observe() {
                Observation::Locked => {
                    if next != "stopped" {
                        next = "paused"
                    }
                    json!({"kind":"gap"})
                }
                Observation::Idle => json!({"kind":"idle"}),
                Observation::Unknown => json!({"kind":"unknown"}),
                Observation::App(name, file) => {
                    let clean: String = name
                        .chars()
                        .filter(|c| c.is_alphanumeric() || "_.()+ -".contains(*c))
                        .take(80)
                        .collect();
                    if clean.trim().is_empty() {
                        json!({"kind":"unknown"})
                    } else {
                        let mut value = json!({"kind":"app","app":clean});
                        if let Some(file) = file {
                            value["file"] = json!(file)
                        }
                        value
                    }
                }
            }
        };
        if ms > 0 {
            if part["kind"] != "paused" && part["kind"] != "gap" {
                self.elapsed += ms
            }
            if let Some(prev) = self.parts.last_mut().filter(|v| {
                v["kind"] == part["kind"]
                    && v["app"] == part["app"]
                    && v["file"] == part["file"]
                    && v["ms"].as_u64().unwrap() + ms <= 86400000
            }) {
                prev["ms"] = json!(prev["ms"].as_u64().unwrap() + ms);
            } else {
                let mut left = ms;
                while left > 0 {
                    let n = left.min(86400000);
                    part["ms"] = json!(n);
                    self.parts.push(part.clone());
                    left -= n;
                }
            }
            self.last = t;
        }
        if !next.is_empty() || self.last.saturating_sub(self.boundary) >= 10000 {
            if !next.is_empty() {
                self.state = next.into()
            }
            self.seq += 1;
            self.queue.push_back(json!({"id":self.id,"seq":self.seq,"start":self.boundary,"parts":self.parts,"state":self.state}));
            self.parts.clear();
            self.boundary = self.last;
        }
    }
}
struct App {
    store: storage::Store,
    d: Data,
    message: String,
    verifier: String,
    secret: String,
    task: String,
    attempt: u64,
    failed: bool,
}
impl App {
    fn persist(&mut self) {
        if self.store.save(&self.d).is_err() {
            self.failed = true;
            self.message = "Storage unavailable. Tracking halted.".into()
        }
    }
    fn stop(&mut self) {
        self.d.capture("stopped");
        self.persist()
    }
}
type Shared = Mutex<App>;
#[tauri::command]
fn control(action: String, handle: tauri::AppHandle, app: tauri::State<Shared>) -> Value {
    let mut a = app.lock().unwrap();
    if !a.failed {
        let ready = !a.d.access.is_empty();
        let stopped = a.d.state.is_empty() || a.d.state == "stopped";
        match action.as_str() {
            "login" if !ready && a.task.is_empty() => {
                a.task = "browser".into();
                a.message = "Finish signing in through your browser…".into();
                login::begin(handle)
            }
            "start" if ready && stopped && a.d.queue.is_empty() && a.task.is_empty() => {
                if a.d.pending_start.is_empty() {
                    a.d.pending_start = uuid::Uuid::new_v4().to_string()
                }
                a.task = "sessions".into();
                a.attempt = 0;
                a.persist()
            }
            "pause" if a.d.state == "running" => {
                a.d.restart = false;
                a.d.capture("paused");
                a.persist()
            }
            "resume"
                if a.d.state == "paused" && now().saturating_sub(a.d.authorized) < 28800000 =>
            {
                a.d.sample(now(), "running", || Observation::Unknown);
                a.persist()
            }
            "stop" => {
                a.d.restart = false;
                a.stop()
            }
            "disconnect" if ready && stopped && a.d.queue.is_empty() => {
                a.task = "revoke".into();
                a.attempt = 0
            }
            "hide" => {
                drop(a);
                if let Some(w) = handle.get_webview_window("main") {
                    let _ = w.hide();
                }
                return json!({});
            }
            #[cfg(target_os = "macos")]
            "permission" if a.d.files() => {
                let _ = open::that(
                    "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
                );
            }
            "web" => {
                let _ = open::that(format!("{SITE}/home/activity"));
            }
            _ => {}
        }
    }
    json!({"files":a.d.files(),"accessibility":a.d.files() && !document::trusted(),"ready":!a.d.access.is_empty(),"organization":a.d.organization,"message":a.message,"state":if a.failed{"halted"}else{&a.d.state},"elapsed":a.d.elapsed,"pending":a.d.queue.len(),"busy":!a.task.is_empty(),"failed":a.failed})
}
fn sync(client: &reqwest::blocking::Client, shared: &Shared) {
    let (action, body, key) = {
        let mut a = shared.lock().unwrap();
        let t = now();
        if a.failed || a.task == "browser" || t < a.attempt {
            return;
        }
        if a.d.restart
            && a.task.is_empty()
            && a.d.queue.is_empty()
            && a.d.state == "stopped"
            && !a.d.access.is_empty()
        {
            a.d.restart = false;
            a.task = "sessions".into();
            a.d.pending_start = uuid::Uuid::new_v4().to_string();
            a.persist();
        }
        let op = if !a.d.access.is_empty() && t.saturating_sub(a.d.authorized) > 720000 {
            "refresh"
        } else if !a.task.is_empty() {
            &a.task
        } else if !a.d.queue.is_empty() {
            "events"
        } else {
            return;
        }
        .to_string();
        let body = match op.as_str() {
            "token" => json!({"verifier":a.verifier}),
            "sessions" => json!({"id":a.d.pending_start}),
            "events" => a.d.queue[0].clone(),
            _ => json!({}),
        };
        let key = match op.as_str() {
            "token" => &a.secret,
            "refresh" => &a.d.refresh,
            _ => &a.d.access,
        }
        .clone();
        a.attempt = t + 5000;
        (op, body, key)
    };
    let request = client
        .post(format!("{SITE}/api/desktop/{action}"))
        .json(&body);
    let res = if key.is_empty() {
        request
    } else {
        request.bearer_auth(key)
    }
    .send();
    let mut a = shared.lock().unwrap();
    let (status, v) = match res.and_then(|r| Ok((r.status().as_u16(), r.json::<Value>()?))) {
        Ok(value) => value,
        Err(_) => {
            a.message = "Offline · retrying".into();
            if action == "sessions" {
                a.message = "Offline · press Play to retry".into();
                a.task.clear()
            }
            return;
        }
    };
    if status >= 500 || status == 429 {
        if action == "sessions" {
            a.task.clear();
            a.message = "Server busy · press Play to retry".into();
            return;
        }
        a.message = "Server busy · retrying".into();
        a.attempt = now() + 30000;
        return;
    }
    if status >= 400 {
        if status == 401 && !matches!(action.as_str(), "token" | "refresh") {
            a.d.authorized = 0;
            return;
        }
        a.message = v["error"]
            .as_str()
            .unwrap_or("Reconnect in ZeitPal")
            .to_string();
        a.task.clear();
        a.verifier.clear();
        a.secret.clear();
        if action == "refresh" || status == 403 {
            a.d = Data::default()
        } else if action == "events" {
            a.d.state = "stopped".into();
            a.d.restart = false;
            a.d.queue.clear();
            a.d.parts.clear();
            a.message.push_str(" · upload rejected. Check report.")
        } else if action == "sessions" {
            a.d.pending_start.clear()
        }
        a.persist();
        return;
    }
    a.message.clear();
    if action != "refresh" {
        a.task.clear()
    }
    a.attempt = 0;
    if matches!(action.as_str(), "sessions" | "events") {
        // Expire quickly if the workspace disables collection or the client goes offline.
        a.d.files_until = if v["files"] == true { now() + 30000 } else { 0 };
    }
    match action.as_str() {
        "token" | "refresh" => {
            a.verifier.clear();
            a.secret.clear();
            a.d.access = v["access"].as_str().unwrap().into();
            a.d.refresh = v["refresh"].as_str().unwrap().into();
            a.d.authorized = now();
            if action == "token" {
                a.d.organization = v["organization"].as_str().unwrap_or("ZeitPal").to_owned();
                a.d.pending_start = uuid::Uuid::new_v4().to_string();
                a.task = "sessions".into();
            }
        }
        "sessions" => {
            a.d.id = std::mem::take(&mut a.d.pending_start);
            a.d.state = "running".into();
            a.d.elapsed = 0;
            a.d.seq = 0;
            a.d.boundary = v["started"].as_u64().unwrap();
            a.d.last = a.d.boundary;
        }
        "events" => {
            a.d.queue.pop_front();
        }
        "revoke" => a.d = Data::default(),
        _ => {}
    }
    a.persist();
}
fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let (store, mut d) = storage::Store::load(app.path().app_data_dir()?)?;
            // A restart closes at the last local sample, never counting time while closed.
            d.sample(d.last, "stopped", || Observation::Unknown);
            store.save(&d)?;
            app.manage(Mutex::new(App {
                store,
                d,
                message: String::new(),
                verifier: String::new(),
                secret: String::new(),
                task: String::new(),
                attempt: 0,
                failed: false,
            }));
            let handle = app.handle().clone();
            let mut tray = tray::Tray::new(app)?;
            std::thread::spawn(move || {
                let client = reqwest::blocking::Client::builder()
                    .timeout(Duration::from_secs(10))
                    .build()
                    .unwrap();
                loop {
                    std::thread::sleep(Duration::from_millis(500));
                    sync(&client, &handle.state::<Shared>())
                }
            });
            let handle = app.handle().clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(Duration::from_secs(1));
                let shared = handle.state::<Shared>();
                let status = {
                    let mut a = shared.lock().unwrap();
                    if !a.failed
                        && now().abs_diff(a.d.last) >= 5000
                        && matches!(a.d.state.as_str(), "running" | "paused")
                    {
                        a.d.capture("");
                        a.persist();
                    }
                    tray::Status::from_app(&a)
                };
                tray.update(status);
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![control])
        .build(tauri::generate_context!())
        .expect("Unable to launch ZeitPal")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                tray::show(app);
            }
            if let tauri::RunEvent::ExitRequested { .. } = event {
                let state = app.state::<Shared>();
                let mut a = state.lock().unwrap();
                a.d.restart = a.d.state == "running" && !a.d.organization.is_empty();
                a.stop()
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn transitions() {
        let mut d = Data {
            state: "running".into(),
            ..Data::default()
        };
        d.sample(5000, "", || Observation::App("AutoCAD".into(), None));
        d.sample(10000, "paused", || Observation::App("AutoCAD".into(), None));
        d.sample(15000, "running", || panic!());
        d.sample(20000, "", || Observation::Locked);
        assert_eq!(d.state, "paused");
        d.sample(25000, "stopped", || panic!());
        d.sample(30000, "", || panic!());
        assert_eq!(d.elapsed, 10000);
        assert_eq!(d.queue.len(), 4);
        assert_eq!(d.queue[0]["parts"][0]["ms"], 10000);
        assert_eq!(d.queue[2]["parts"][0]["kind"], "gap");
    }
    #[test]
    fn ten_second_upload_and_final_flush() {
        let mut d = Data {
            state: "running".into(),
            ..Data::default()
        };
        d.sample(5000, "", || Observation::App("Design".into(), None));
        assert!(d.queue.is_empty());
        d.sample(10000, "", || Observation::App("Design".into(), None));
        assert_eq!(d.queue[0]["state"], "running");
        d.sample(10700, "stopped", || {
            Observation::App("Browser".into(), None)
        });
        assert_eq!(d.queue[1]["parts"][0]["ms"], 700);
        assert_eq!(d.queue[1]["state"], "stopped");
        assert_eq!(d.elapsed, 10700);
    }
    #[test]
    fn switching_drawings_preserves_each_interval() {
        let mut d = Data {
            state: "running".into(),
            ..Data::default()
        };
        d.sample(5000, "", || {
            Observation::App("AutoCAD".into(), Some("a.dwg".into()))
        });
        d.sample(10000, "stopped", || {
            Observation::App("AutoCAD".into(), Some("b.dwg".into()))
        });
        assert_eq!(d.queue[0]["parts"][0]["file"], "a.dwg");
        assert_eq!(d.queue[0]["parts"][1]["file"], "b.dwg");
        assert_eq!(d.elapsed, 10000);
    }
    #[cfg(target_os = "macos")]
    #[test]
    #[ignore = "requires the synthetic Blender fixture"]
    fn blender_fixture() {
        let pid = std::env::var("ZP_BLENDER_PID").unwrap().parse().unwrap();
        assert_eq!(
            document::focused("Blender", pid).as_deref(),
            Some("ZP42 Courtyard.blend")
        );
    }
    #[test]
    fn native_smoke() {
        let _ = platform::observe(false);
    }
}
