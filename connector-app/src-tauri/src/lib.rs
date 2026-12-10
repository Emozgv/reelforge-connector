use serde::{Deserialize, Serialize};
use std::{
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    process::Command,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};
use tauri::{path::BaseDirectory, AppHandle, Emitter, Manager, State};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_updater::UpdaterExt;

// Resolves the Node runtime ReelForge Connector bundles with itself — VAs
// never need Node/npm/Playwright installed; this is the exact copy of the
// Node binary that built the app (see scripts/prepare-bundled-runtime.mjs),
// the same technique ReelForge Internal already ships in production.
fn resolve_node_executable(handle: &AppHandle) -> Result<PathBuf, String> {
    if let Ok(bundled) = handle.path().resolve("runtime/node", BaseDirectory::Resource) {
        if bundled.exists() {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                if let Ok(meta) = std::fs::metadata(&bundled) {
                    let mut perms = meta.permissions();
                    if perms.mode() & 0o111 == 0 {
                        perms.set_mode(0o755);
                        let _ = std::fs::set_permissions(&bundled, perms);
                    }
                }
            }
            return Ok(bundled);
        }
    }

    // Development fallback only — a packaged app always hits the branch above.
    let explicit = ["/usr/local/bin/node", "/opt/homebrew/bin/node", "/usr/bin/node"];
    for value in explicit {
        let p = PathBuf::from(value);
        if p.exists() {
            return Ok(p);
        }
    }
    if let Ok(path) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path) {
            let p = dir.join("node");
            if p.exists() {
                return Ok(p);
            }
        }
    }
    Err("ReelForge Connector's bundled Node runtime was not found.".into())
}

// On Windows, Tauri's resource path resolution canonicalizes to an
// extended-length (\\?\-prefixed) path. Most Windows APIs are fine with
// that, but Node's own CommonJS entry-point resolution chokes on it and can
// crash before any script code runs — confirmed in ReelForge Internal on a
// real Windows build (same bundled-Node-plus-resource-script shape as this
// app). Strip the verbatim prefix before handing the script path to `node`.
fn strip_windows_verbatim_prefix(path: PathBuf) -> PathBuf {
    #[cfg(windows)]
    {
        let s = path.to_string_lossy();
        if let Some(rest) = s.strip_prefix(r"\\?\") {
            return PathBuf::from(rest);
        }
    }
    path
}

fn connect_worker_path(handle: &AppHandle) -> Result<PathBuf, String> {
    let candidates = [
        handle.path().resolve("connect-worker.mjs", BaseDirectory::Resource).ok(),
        std::env::current_dir().ok().map(|p| p.join("scripts").join("connect-worker.mjs")),
        std::env::current_dir().ok().map(|p| p.join("..").join("scripts").join("connect-worker.mjs")),
    ];
    for candidate in candidates.into_iter().flatten() {
        if candidate.exists() {
            return Ok(strip_windows_verbatim_prefix(candidate));
        }
    }
    Err("ReelForge Connector's login worker script was not found.".into())
}

fn session_server_path(handle: &AppHandle) -> Result<PathBuf, String> {
    let candidates = [
        handle.path().resolve("session-server.mjs", BaseDirectory::Resource).ok(),
        std::env::current_dir().ok().map(|p| p.join("scripts").join("session-server.mjs")),
        std::env::current_dir().ok().map(|p| p.join("..").join("scripts").join("session-server.mjs")),
    ];
    for candidate in candidates.into_iter().flatten() {
        if candidate.exists() {
            return Ok(strip_windows_verbatim_prefix(candidate));
        }
    }
    Err("ReelForge Connector's session server script was not found.".into())
}

// Spawned once, when Connector itself launches (see .setup()) — this is the
// long-running process the web app talks to directly over
// http://127.0.0.1:PORT for an active research session's next/prev/like.
// It's cheap to have running idle (no browser opens until a session is
// actually requested), so there's no lazy-start complexity here: it's just
// always there the moment Connector is.
fn spawn_session_server(handle: &AppHandle) {
    let (worker, node) = match (session_server_path(handle), resolve_node_executable(handle)) {
        (Ok(w), Ok(n)) => (w, n),
        (Err(e), _) | (_, Err(e)) => {
            eprintln!("Could not start ReelForge Connector's session server: {e}");
            return;
        }
    };

    let mut command = Command::new(&node);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    // The session server must never outlive Connector — otherwise "quit
    // Connector" stops meaning "no live feed available" the moment this
    // child keeps running as an orphan after the parent process is gone
    // (spawn() here doesn't tie the child's lifetime to ours in any way on
    // its own). Passing our own pid lets the script poll for us instead:
    // robust against a clean quit, a force-quit, and a crash alike, since
    // it doesn't depend on us getting a chance to run any exit handler.
    command
        .arg(&worker)
        .env("PLAYWRIGHT_BROWSERS_PATH", "0")
        .env("REELFORGE_PARENT_PID", std::process::id().to_string())
        // Die eigene Fassung mitgeben, damit /health sie nennen kann. Ohne
        // das hat die Web-App keine Moeglichkeit zu erkennen, dass sie mit
        // einem veralteten Connector redet -- genau der Fall, der sich als
        // nichtssagendes "Not found" gezeigt hat, nachdem ein Update
        // stillschweigend fehlgeschlagen war und die alte Fassung
        // weiterlief. Jetzt kann die Web-App das benennen statt an einer
        // fehlenden Route zu scheitern.
        .env("REELFORGE_CONNECTOR_VERSION", handle.package_info().version.to_string());

    // Logged to a file (session start/end/timeout — see session-server.mjs)
    // rather than discarded, so a real session-lifecycle problem can
    // actually be diagnosed instead of guessed at.
    if let Ok(log_dir) = handle.path().app_log_dir() {
        let _ = std::fs::create_dir_all(&log_dir);
        let log_path = log_dir.join("session-server.log");
        if let Ok(log_file) = std::fs::OpenOptions::new().create(true).append(true).open(&log_path) {
            if let Ok(log_file_err) = log_file.try_clone() {
                command.stdout(log_file).stderr(log_file_err);
            }
        } else {
            command.stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null());
        }
    } else {
        command.stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null());
    }

    if let Err(e) = command.spawn() {
        eprintln!("Could not start ReelForge Connector's session server: {e}");
    }
}

// Appends a timestamped line to <app log dir>/updater.log, falling back to
// eprintln! if the log directory/file can't be opened. Nothing previously
// captured this process's own stdout/stderr at all (only the child
// session-server.mjs's output was ever redirected to a file, see
// spawn_session_server above) -- an update check succeeding, finding
// nothing, or failing was completely invisible after the fact. No new
// dependency for the timestamp: a plain UNIX-epoch-seconds prefix is enough
// to correlate against session-server.log's own timestamps if needed.
fn log_updater(handle: &AppHandle, msg: &str) {
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let line = format!("[{ts}] {msg}\n");
    if let Ok(log_dir) = handle.path().app_log_dir() {
        let _ = std::fs::create_dir_all(&log_dir);
        let log_path = log_dir.join("updater.log");
        if let Ok(mut log_file) = std::fs::OpenOptions::new().create(true).append(true).open(&log_path) {
            let _ = log_file.write_all(line.as_bytes());
            return;
        }
    }
    eprint!("{line}");
}

// Single-flight guard: with the update check now also triggered by every
// relaunch/deep-link wake (see the single-instance callback below), several
// wake attempts landing close together must not each start their own
// concurrent check/download/install/restart race. Reset in every exit path
// of spawn_update_check below, so a later relaunch still gets a fresh
// attempt once the in-flight one has actually finished. Deliberately held
// for the *entire* function, including the deferred-install wait below --
// that's what stops a second wake arriving mid-wait from starting its own
// redundant check/wait loop instead of just letting the first one finish.
static UPDATE_CHECK_IN_FLIGHT: AtomicBool = AtomicBool::new(false);
// Zaehlt laufende Anmeldefenster (Account verbinden). Solange eins offen
// ist, wartet ein Update -- genau wie bei einer laufenden Recherche. Am
// 10.12.2026 hat ein Update den Connector mitten in Emres Anmeldung neu
// gestartet; die Anmeldung wurde nie gespeichert, der Account blieb auf
// "connecting" stehen.
static ANMELDUNGEN_OFFEN: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

// A Research session's own activeSessions count, as reported by the exact
// same /health endpoint the web app's own checkHealth() already polls (see
// useLiveResearchSession.ts) -- reusing that existing signal rather than
// inventing a new one. Fails SAFE: only a genuinely parsed
// `activeSessions === 0` counts as confirmed-idle and lets the caller
// proceed. Every other outcome -- confirmed activeSessions > 0, the client
// failing to build, the request failing/timing out, an unparsable body, or
// the field being missing/the wrong type -- returns true (keep deferring).
// An update sitting pending a while longer because a health check happened
// to fail is an acceptable cost; a restart landing mid-session because an
// ambiguous check was read as "safe" is not -- see spawn_update_check's own
// 30s retry loop, which means "unknown" here just means try again shortly,
// never a stuck update.
async fn research_session_active() -> bool {
    if ANMELDUNGEN_OFFEN.load(Ordering::SeqCst) > 0 {
        return true;
    }
    let Ok(client) = reqwest::Client::builder()
        .timeout(std::time::Duration::from_millis(1500))
        .build()
    else {
        return true;
    };
    let Ok(res) = client.get("http://127.0.0.1:48211/health").send().await else {
        return true;
    };
    let Ok(body) = res.json::<serde_json::Value>().await else {
        return true;
    };
    match body.get("activeSessions").and_then(|v| v.as_u64()) {
        Some(0) => false,
        _ => true,
    }
}

// Best-effort, fire-and-forget: the web app's own /health poll (see
// useLiveResearchSession.ts) is what actually reads this back, not this
// call's own success. A failure here (session server not up yet, e.g. a
// fresh cold launch racing this) just means the client won't see "updating"
// for this particular update -- it falls back to the existing generic
// unreachable handling, not a crash or a stuck flag.
async fn post_update_status(updating: bool) {
    post_update_state(updating, None, None).await;
}

// Wie post_update_status, nur mit Begruendung: `ziel` ist die Fassung, auf
// die aktualisiert werden sollte, `fehler` der Grund, warum es nicht
// geklappt hat. Das ist der Unterschied zwischen "Update fertig" und
// "Update gescheitert, es laeuft weiter die alte Fassung" -- vorher sah
// beides von aussen identisch aus (updating: false), weshalb die Web-App
// nach einem gescheiterten Update einfach eine Research-Session auf der
// alten Fassung gestartet hat, statt den Fehler zu zeigen.
async fn post_update_state(updating: bool, ziel: Option<String>, fehler: Option<String>) {
    let Ok(client) = reqwest::Client::builder()
        .timeout(std::time::Duration::from_millis(1500))
        .build()
    else {
        return;
    };
    // WIEDERHOLEN, BIS ES ANKOMMT (12.10.2026).
    //
    // Diese Meldung ist der einzige Weg, auf dem die Web-App erfaehrt,
    // dass gerade ein Update laeuft -- und nur daran erkennt sie, dass
    // sie jetzt KEINE Sitzung starten darf.
    //
    // Beim Kaltstart pruefte der Connector sofort auf Updates, waehrend
    // der Session-Server noch hochfuhr. Die Meldung ging damit ins Leere:
    // Die Web-App sah "kein Update", startete eine Sitzung auf der alten
    // Fassung, und der Neustart riss sie mit. Genau das ist am 12.10.2026
    // zweimal passiert.
    //
    // Der Server ist in der Regel nach ein bis zwei Sekunden da. Zehn
    // Versuche in Abstaenden von 400 ms decken das ab, ohne irgendetwas
    // aufzuhalten -- das hier laeuft neben dem Herunterladen her, und ein
    // Fehlschlag bleibt folgenlos wie bisher.
    for versuch in 0..10 {
        let antwort = client
            .post("http://127.0.0.1:48211/update-status")
            .json(&serde_json::json!({
                "updating": updating,
                "updateTarget": ziel,
                "updateError": fehler,
            }))
            .send()
            .await;
        if antwort.is_ok() {
            return;
        }
        if versuch < 9 {
            tokio::time::sleep(std::time::Duration::from_millis(400)).await;
        }
    }
}

// Checked on real startup and on every relaunch/deep-link wake while
// already running (see the single-instance callback below) -- that reuses
// the exact same real Connector-launch moments the web app's own
// retryWithWake() already exists for (see useLiveResearchSession.ts), not
// an arbitrary background timer. Product rule: an update must never
// interrupt an active Research session, so if one's active when an update
// is found, this waits (polling the same /health signal) rather than
// restarting immediately -- the actual download_and_install + restart
// sequence itself is completely unmodified, just gated on *when* it starts.
fn spawn_update_check(handle: &AppHandle) {
    // A local `cargo tauri dev`/`pnpm tauri dev` run always uses the
    // committed dev-safe tauri.conf.json as-is -- its "version" stays the
    // "0.1.0" placeholder, since CI only ever patches that to the real
    // version for the one release-profile build it produces (`tauri build`,
    // see connector-build.yml). That means a dev build's own update check
    // always finds the real published release as "newer" and tries to
    // self-update a `tauri dev` process, which just restarts back into the
    // same unpatched "0.1.0" config and loops forever -- confirmed directly
    // via updater.log (`update 0.1.0 -> 0.1.30 found, downloading` /
    // `update installed, restarting`, repeating indefinitely). Never
    // meaningful for a dev build, so this returns before doing anything.
    // `cfg!(debug_assertions)` is true only for that local debug-profile
    // run -- CI's release-profile build (both the dev-safe and
    // production-patched identities were only ever built that way) has it
    // false, so this never affects a real shipped Connector.
    if cfg!(debug_assertions) {
        return;
    }

    if UPDATE_CHECK_IN_FLIGHT.swap(true, Ordering::SeqCst) {
        log_updater(handle, "update check already in flight, skipping duplicate trigger");
        return;
    }
    log_updater(handle, "update check starting");
    let handle = handle.clone();
    tauri::async_runtime::spawn(async move {
        let updater = match handle.updater() {
            Ok(updater) => updater,
            Err(e) => {
                log_updater(&handle, &format!("updater unavailable: {e}"));
                UPDATE_CHECK_IN_FLIGHT.store(false, Ordering::SeqCst);
                return;
            }
        };

        let update = match updater.check().await {
            Ok(Some(update)) => update,
            Ok(None) => {
                log_updater(&handle, "update check complete: already up to date");
                UPDATE_CHECK_IN_FLIGHT.store(false, Ordering::SeqCst);
                return;
            }
            Err(e) => {
                log_updater(&handle, &format!("update check failed (offline or update server unreachable): {e}"));
                UPDATE_CHECK_IN_FLIGHT.store(false, Ordering::SeqCst);
                return;
            }
        };

        if research_session_active().await {
            log_updater(
                &handle,
                &format!(
                    "update {} -> {} found, but a Research session is active -- deferring install/restart until it ends",
                    update.current_version, update.version
                ),
            );
            loop {
                tokio::time::sleep(std::time::Duration::from_secs(30)).await;
                if !research_session_active().await {
                    break;
                }
            }
            log_updater(&handle, "Research session ended, proceeding with deferred update");
        }

        log_updater(
            &handle,
            &format!("update {} -> {} found, downloading", update.current_version, update.version),
        );
        // Posted only now -- right after the "safe to update" gate above,
        // not the instant an update is merely found -- so the web app never
        // sees "updating" while an active session is intentionally still
        // being left alone during the deferred-install wait above.
        post_update_status(true).await;
        let zielfassung = update.version.clone();
        if let Err(e) = update.download_and_install(|_, _| {}, || {}).await {
            log_updater(&handle, &format!("update download/install failed: {e}"));
            // Mit Grund melden, nicht nur "nicht mehr am Aktualisieren":
            // die Web-App laesst danach bewusst keine Research-Session mehr
            // auf dieser Fassung starten, sondern zeigt den Fehler.
            post_update_state(false, Some(zielfassung), Some(e.to_string())).await;
            UPDATE_CHECK_IN_FLIGHT.store(false, Ordering::SeqCst);
            return;
        }

        // NOCHMAL nachsehen, bevor neu gestartet wird.
        //
        // Die Pruefung weiter oben lag vor dem Herunterladen, und dazwischen
        // vergehen Sekunden. Am 12.10.2026 hat genau diese Luecke
        // zugeschlagen: Beim Kaltstart fand der Connector ein Update und lud
        // es, waehrend drei Sekunden spaeter eine Research-Sitzung begann.
        // Der Neustart hat sie mitten im Lauf erschlagen -- beim Mitarbeiter
        // stand "Couldn't open the real Reels session", ohne dass je ein
        // Update angekuendigt worden waere.
        //
        // Die Produktregel war immer: ein Update unterbricht nie eine
        // laufende Sitzung. Sie wurde bisher nur zu frueh geprueft.
        // Eingespielt ist das Update an dieser Stelle laengst -- es geht
        // allein darum, WANN neu gestartet wird. Also warten, bis die
        // Sitzung vorbei ist, statt sie abzuschiessen.
        if research_session_active().await {
            log_updater(
                &handle,
                "update installiert, aber inzwischen laeuft eine Research-Sitzung -- Neustart wird aufgeschoben",
            );
            post_update_status(false).await;
            while research_session_active().await {
                tokio::time::sleep(std::time::Duration::from_secs(30)).await;
            }
            log_updater(&handle, "Sitzung beendet, Neustart wird nachgeholt");
        }

        log_updater(&handle, "update installed, restarting");
        UPDATE_CHECK_IN_FLIGHT.store(false, Ordering::SeqCst);
        handle.request_restart();
    });
}

// Runs the real login (a real, visible Chromium window the VA logs into
// themselves) and streams its progress back to the window as it happens —
// this can take anywhere from a few seconds to several minutes depending on
// whether Instagram/TikTok asks for extra verification.
#[tauri::command]
async fn start_connect(
    handle: AppHandle,
    mode: String,
    platform: String,
    account: String,
    token: String,
    target_url: Option<String>,
) -> Result<(), String> {
    let worker = connect_worker_path(&handle)?;
    let node = resolve_node_executable(&handle)?;

    tauri::async_runtime::spawn_blocking(move || {
        let mut command = Command::new(&node);

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            command.creation_flags(CREATE_NO_WINDOW);
        }

        command.env("PLAYWRIGHT_BROWSERS_PATH", "0");
        command
            .arg(&worker)
            .arg(format!("--mode={mode}"))
            .arg(format!("--platform={platform}"))
            .arg(format!("--account={account}"))
            .arg(format!("--token={token}"))
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped());
        if let Some(target_url) = &target_url {
            command.arg(format!("--targetUrl={target_url}"));
        }

        let mut child = match command.spawn() {
            Ok(c) => {
                if mode == "connect" {
                    ANMELDUNGEN_OFFEN.fetch_add(1, Ordering::SeqCst);
                }
                c
            }
            Err(e) => {
                let _ = handle.emit(
                    "connect-progress",
                    serde_json::json!({ "event": "error", "message": format!("Could not start the ReelForge login helper: {e}") }),
                );
                return;
            }
        };

        if let Some(stdout) = child.stdout.take() {
            for line in BufReader::new(stdout).lines().flatten() {
                let trimmed = line.trim();
                if trimmed.starts_with('{') {
                    if let Ok(value) = serde_json::from_str::<serde_json::Value>(trimmed) {
                        let _ = handle.emit("connect-progress", value);
                    }
                }
            }
        }

        let beendet = child.wait();
        if mode == "connect" {
            ANMELDUNGEN_OFFEN.fetch_sub(1, Ordering::SeqCst);
        }
        if let Ok(status) = beendet {
            if !status.success() {
                let _ = handle.emit(
                    "connect-progress",
                    serde_json::json!({ "event": "error", "message": "The login helper closed before finishing. You can try again." }),
                );
            }
        }

        // The window is only ever shown for a real login (see
        // handle_connect_url) — once that's actually finished, there's
        // nothing left for the VA to look at, so it shouldn't keep sitting
        // on screen as leftover clutter during the research session that
        // follows.
        if mode == "connect" {
            std::thread::sleep(std::time::Duration::from_secs(4));
            if let Some(window) = handle.get_webview_window("main") {
                let _ = window.hide();
            }
        }
    });

    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct ParsedConnectUrl {
    mode: String,
    platform: String,
    account: String,
    token: String,
    #[serde(rename = "targetUrl", skip_serializing_if = "Option::is_none")]
    target_url: Option<String>,
}

// The web app opens one of:
//   reelforge-connect://connect?platform=..&account=..&token=..              (real login)
//   reelforge-connect://resync?account=..&token=..                          (resync — reuses the existing session)
//   reelforge-connect://like?account=..&token=..&targetUrl=..               (real Like on the real reel)
//   reelforge-connect://wake?account=wake&token=wake                        (just ensure Connector is running)
//
// A live research session itself (next/prev/like while actively swiping)
// doesn't go through this deep-link mechanism at all — see
// scripts/session-server.mjs, which the web app talks to directly over
// http://127.0.0.1 once Connector is confirmed running. "wake" exists only
// to get Connector's process alive (and therefore its session server
// listening) when it isn't already, the same way opening any other link
// would as a side effect — it deliberately does nothing else.
fn parse_connect_url(raw: &str) -> Option<ParsedConnectUrl> {
    let url = url::Url::parse(raw).ok()?;
    let mode = url.host_str().unwrap_or("connect").to_string();
    let mut platform = None;
    let mut account = None;
    let mut token = None;
    let mut target_url = None;
    for (k, v) in url.query_pairs() {
        match k.as_ref() {
            "platform" => platform = Some(v.into_owned()),
            "account" => account = Some(v.into_owned()),
            "token" => token = Some(v.into_owned()),
            "targetUrl" => target_url = Some(v.into_owned()),
            _ => {}
        }
    }
    Some(ParsedConnectUrl {
        mode,
        platform: platform.unwrap_or_default(),
        account: account?,
        token: token?,
        target_url,
    })
}

// On a cold start (the app launched *by* the deep link) the OS delivers the
// URL — and this fires — before the webview has finished loading main.js,
// so a plain fire-and-forget event gets emitted into the void with no
// listener attached yet and is lost forever. Confirmed as the real cause of
// a live test where Connector opened but never received the connection
// request: the window painted its default idle state because that's
// genuinely all it ever received. Storing the URL here and having the
// frontend *pull* it once on load (see take_pending_connect_url) makes this
// correct regardless of load timing. The live event stays too, for the
// already-running-app case where the frontend is definitely already loaded
// and listening by the time a second link arrives.
fn handle_connect_url(app: &AppHandle, raw: &str) {
    let Some(parsed) = parse_connect_url(raw) else { return };

    if let Some(state) = app.try_state::<Mutex<Option<ParsedConnectUrl>>>() {
        if let Ok(mut guard) = state.lock() {
            *guard = Some(parsed.clone());
        }
    }
    let _ = app.emit("reelforge-connect-url", &parsed);

    // A real login is the one case that genuinely needs the VA's attention
    // (a real browser window they have to interact with) — everything else
    // (resync, like) runs a real but headless browser and should never pull
    // focus or even become visible. Confirmed as a real product complaint:
    // Connector's window popping up during ordinary background prefetching
    // interrupted research sessions that had nothing for the VA to do.
    if parsed.mode == "connect" {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

#[tauri::command]
fn take_pending_connect_url(state: State<Mutex<Option<ParsedConnectUrl>>>) -> Option<ParsedConnectUrl> {
    state.lock().ok().and_then(|mut guard| guard.take())
}

// Ohne AppHandle protokollieren -- beim Umziehen gibt es noch keinen.
// Schreibt in dieselbe updater.log, die auch spawn_update_check benutzt.
#[cfg(target_os = "macos")]
fn log_umzug(msg: &str) {
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let line = format!("[{ts}] {msg}\n");
    if let Some(home) = std::env::var_os("HOME") {
        let dir = std::path::Path::new(&home).join("Library/Logs/net.reelforge.connector");
        let _ = std::fs::create_dir_all(&dir);
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(dir.join("updater.log")) {
            let _ = f.write_all(line.as_bytes());
            return;
        }
    }
    eprint!("{line}");
}

// Sich selbst nach /Applications umziehen -- und erst von dort arbeiten.
//
// WARUM DAS SEIN MUSS: Startet man die App aus dem Download-Ordner oder
// direkt aus dem DMG, sperrt macOS sie in einen zufaelligen,
// SCHREIBGESCHUETZTEN Pfad (/private/var/.../AppTranslocation/...). Der
// Selbst-Updater findet dort zwar die neue Fassung, kann sie aber nicht
// installieren -- "Read-only file system". Nach aussen sah das aus wie ein
// laufendes Update, das einfach nie fertig wurde: die Web-App zeigte
// "updating", danach lief weiter die alte Fassung, und die neue
// Research-Buehne antwortete mit "Not found", weil der alte Connector ihre
// Adressen gar nicht kennt (Emre, 11.10.2026).
//
// Von einem Menschen zu verlangen, die App vorher in den richtigen Ordner
// zu ziehen, ist keine Loesung. Also macht sie es selbst: einmal kopieren,
// Quarantaene entfernen, von dort neu starten, diese Fassung beenden.
//
// Gibt true zurueck, wenn ein Neustart angestossen wurde -- dann darf der
// Aufrufer nichts weiter tun als sich zu beenden.
#[cfg(target_os = "macos")]
fn in_programme_umziehen() -> bool {
    // Eine Entwicklungsfassung zieht nirgendwohin um.
    if cfg!(debug_assertions) {
        return false;
    }
    let Ok(exe) = std::env::current_exe() else { return false };
    // Vom Programm aus nach oben, bis das .app-Buendel gefunden ist.
    let Some(buendel) = exe.ancestors().find(|p| p.extension().is_some_and(|e| e == "app")) else {
        return false;
    };
    let pfad = buendel.to_string_lossy().to_string();

    // Nur die beiden Faelle anfassen, in denen sich die App NICHT selbst
    // aktualisieren kann:
    //   - macOS hat sie in einen schreibgeschuetzten Zufallspfad gesperrt
    //     (Start aus Download-Ordner oder DMG)
    //   - sie laeuft direkt aus einem eingehaengten Abbild (/Volumes/...)
    // Liegt sie sonstwo -- /Applications, ~/Applications, ein eigener
    // Ordner --, funktioniert der Updater, und dann wird nichts verschoben.
    // Eine App gegen den Willen ihres Besitzers umzuraeumen waere
    // uebergriffig.
    let gesperrt = pfad.contains("/AppTranslocation/") || pfad.starts_with("/Volumes/");
    if !gesperrt {
        return false;
    }
    let Some(name) = buendel.file_name() else { return false };
    let ziel = std::path::Path::new("/Applications").join(name);

    log_umzug(&format!("App laeuft aus {pfad} -- Umzug nach {}", ziel.display()));

    // Eine alte Fassung am Zielort weicht. Geht das nicht, wird sie einfach
    // gestartet -- immer noch besser als eine, die sich nie aktualisieren kann.
    if ziel.exists() {
        if std::fs::remove_dir_all(&ziel).is_err() {
            log_umzug("Zielordner nicht ersetzbar -- starte die vorhandene Fassung von dort");
            let _ = std::process::Command::new("/usr/bin/open").arg("-n").arg(&ziel).spawn();
            return true;
        }
    }

    // ditto statt cp: es erhaelt Rechte, Symlinks und die Signatur.
    let kopiert = std::process::Command::new("/usr/bin/ditto")
        .arg(buendel)
        .arg(&ziel)
        .status()
        .map(|s| s.success())
        .unwrap_or(false);
    if !kopiert {
        log_umzug("Umzug fehlgeschlagen -- die App laeuft weiter, kann sich aber nicht selbst aktualisieren");
        return false;
    }

    // Ohne das bleibt die Kopie in Quarantaene und wuerde erneut gesperrt.
    let _ = std::process::Command::new("/usr/bin/xattr")
        .args(["-dr", "com.apple.quarantine"])
        .arg(&ziel)
        .status();

    // Von dort neu starten und alle Aufrufargumente mitgeben, damit ein
    // Start ueber den Verbindungs-Link nicht verlorengeht.
    let mut start = std::process::Command::new("/usr/bin/open");
    start.arg("-n").arg(&ziel);
    let args: Vec<String> = std::env::args().skip(1).collect();
    if !args.is_empty() {
        start.arg("--args");
        for a in &args {
            start.arg(a);
        }
    }
    match start.spawn() {
        Ok(_) => {
            log_umzug("Umzug fertig, starte aus /Applications neu");
            true
        }
        Err(e) => {
            log_umzug(&format!("Neustart nach dem Umzug fehlgeschlagen: {e}"));
            false
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Erst den Platz klaeren, dann alles andere. Laeuft die App aus einem
    // schreibgeschuetzten Pfad, zieht sie sich nach /Applications um und
    // startet von dort neu -- diese Fassung hat dann nichts mehr zu tun.
    #[cfg(target_os = "macos")]
    if in_programme_umziehen() {
        std::process::exit(0);
    }

    tauri::Builder::default()
        .manage(Mutex::new(None::<ParsedConnectUrl>))
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(url) = argv.iter().find(|a| a.starts_with("reelforge-connect://")) {
                handle_connect_url(app, url);
            }
            // .setup() (and thus the update check normally spawned from it)
            // never runs again for a relaunch while already running -- this
            // plugin's whole purpose is forwarding argv to the existing
            // instance instead of starting a second one. Without this call,
            // an already-running Connector could go arbitrarily long without
            // ever getting another chance to notice a new version, since
            // every real "launch" it ever sees again is exactly this path
            // (most commonly the web app's own wake deep link).
            spawn_update_check(app);
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            // Als Erstes ins Protokoll: welche Fassung hier wirklich
            // laeuft. Am 11.10.2026 war genau das die Frage, die sich von
            // aussen nur muehsam beantworten liess -- die App meldete
            // "Updating", danach lief weiter die alte Fassung, und im
            // Protokoll stand nirgends, welche. Eine Zeile pro Start, und
            // die Frage stellt sich nie wieder.
            log_updater(
                app.handle(),
                &format!("gestartet als {}", app.handle().package_info().version),
            );
            spawn_session_server(app.handle());
            spawn_update_check(app.handle());

            let handle = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                for url in event.urls() {
                    handle_connect_url(&handle, url.as_str());
                }
            });

            // Cold start: the app was launched *by* the deep link itself.
            if let Ok(Some(urls)) = app.deep_link().get_current() {
                for url in urls {
                    handle_connect_url(app.handle(), url.as_str());
                }
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![start_connect, take_pending_connect_url])
        .run(tauri::generate_context!())
        .expect("error while running ReelForge Connector");
}
