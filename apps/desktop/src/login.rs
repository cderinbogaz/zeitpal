// A single-use grant goes to the browser's own computer. Only this process has
// the matching verifier. No session cookies or long-lived credentials in URLs.
use super::{Shared, SITE};
use sha2::{Digest, Sha256};
use std::{
    io::{Read, Write},
    net::TcpListener,
    time::{Duration, Instant},
};
use tauri::Manager;

pub fn begin(handle: tauri::AppHandle) {
    std::thread::spawn(move || {
        let outcome = receive();
        let state = handle.state::<Shared>();
        let mut app = state.lock().unwrap();
        if app.task != "browser" {
            return;
        }
        match outcome {
            Ok((grant, verifier)) => {
                app.secret = grant;
                app.verifier = verifier;
                app.task = "token".into();
                app.attempt = 0;
                app.message = "Signing in…".into()
            }
            Err(_) => {
                app.task.clear();
                app.message = "Sign-in expired or unavailable. Try again.".into()
            }
        }
    });
}
fn receive() -> std::io::Result<(String, String)> {
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    listener.set_nonblocking(true)?;
    let port = listener.local_addr()?.port();
    let verifier = format!("{}{}", uuid::Uuid::new_v4(), uuid::Uuid::new_v4());
    let challenge = Sha256::digest(verifier.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect::<String>();
    let platform = std::env::consts::OS;
    open::that(format!(
        "{SITE}/desktop/connect?port={port}&challenge={challenge}&platform={platform}"
    ))?;
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(300) {
        let (mut stream, _) = match listener.accept() {
            Ok(c) => c,
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(120));
                continue;
            }
            Err(e) => return Err(e),
        };
        stream.set_nonblocking(false)?;
        stream.set_read_timeout(Some(Duration::from_secs(2)))?;
        let mut bytes = [0; 8192];
        let Ok(len) = stream.read(&mut bytes) else {
            continue;
        };
        let Ok(req) = std::str::from_utf8(&bytes[..len]) else {
            continue;
        };
        let Some(grant) = parse(req, port, &challenge) else {
            let _ = stream.write_all(b"HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
            continue;
        };
        let _=stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\nConnection: close\r\n\r\n<title>ZeitPal</title><main style='max-width:32em;margin:15vh auto;padding:30px;font:18px system-ui;color:#154d46'><b>ZeitPal</b><h1>Return to the desktop app</h1>Check the timer for the recording indicator. You can close this tab.</main>");
        return Ok((grant.to_owned(), verifier));
    }
    Err(std::io::ErrorKind::TimedOut.into())
}
fn parse<'a>(req: &'a str, port: u16, challenge: &str) -> Option<&'a str> {
    if !req
        .lines()
        .any(|line| line.eq_ignore_ascii_case(&format!("Host: 127.0.0.1:{port}")))
    {
        return None;
    }
    let grant = req
        .lines()
        .next()?
        .strip_prefix(&format!("GET /finish/{challenge}?grant="))?
        .strip_suffix(" HTTP/1.1")?;
    (grant.len() == 72 && grant.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-'))
        .then_some(grant)
}
#[test]
fn local_callback() {
    let request = format!(
        "GET /finish/test?grant={} HTTP/1.1\r\nHost: 127.0.0.1:54432\r\n\r\n",
        "a".repeat(72)
    );
    assert!(parse(&request, 54432, "test").is_some());
    assert!(parse(&request, 54432, "other").is_none());
    assert!(parse(&request, 54431, "test").is_none());
}
