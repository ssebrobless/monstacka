use std::path::{Path, PathBuf};
use tauri::{
  http::{header, Request, Response, StatusCode},
  webview::DownloadEvent,
  AppHandle, Manager, UriSchemeContext, WebviewUrl, WebviewWindowBuilder, Wry,
};

const SCHEME: &str = "monstacka";

#[tauri::command]
fn exit_app(app: AppHandle) {
  app.exit(0);
}

#[tauri::command]
fn set_fullscreen(window: tauri::WebviewWindow, on: bool) -> Result<(), String> {
  window.set_fullscreen(on).map_err(|e| e.to_string())
}

fn respond(status: StatusCode) -> Response<Vec<u8>> {
  Response::builder().status(status).body(Vec::new()).unwrap()
}

/// Parses a single `bytes=a-b` range against `len`; None means unsatisfiable.
fn parse_range(value: &str, len: usize) -> Option<(usize, usize)> {
  let spec = value.strip_prefix("bytes=")?.split(',').next()?.trim();
  let (a, b) = spec.split_once('-')?;
  let (start, end) = if a.is_empty() {
    let n: usize = b.parse().ok()?;
    (len.checked_sub(n.min(len))?, len.checked_sub(1)?)
  } else {
    let s: usize = a.parse().ok()?;
    let e = if b.is_empty() { len.checked_sub(1)? } else { b.parse::<usize>().ok()?.min(len.checked_sub(1)?) };
    (s, e)
  };
  (start <= end && end < len).then_some((start, end))
}

fn serve(ctx: UriSchemeContext<'_, Wry>, req: Request<Vec<u8>>) -> Response<Vec<u8>> {
  let raw = req.uri().path();
  let Ok(mut path) = percent_encoding::percent_decode_str(raw.trim_start_matches('/')).decode_utf8().map(|s| s.into_owned()) else {
    return respond(StatusCode::BAD_REQUEST);
  };
  if path.is_empty() {
    path = "index.html".into();
  }
  let Some(asset) = ctx.app_handle().asset_resolver().get(path) else {
    return respond(StatusCode::NOT_FOUND);
  };
  let len = asset.bytes.len();
  let builder = Response::builder()
    .header(header::CONTENT_TYPE, asset.mime_type.as_str())
    .header(header::ACCEPT_RANGES, "bytes")
    .header(header::CACHE_CONTROL, "no-cache");
  let range = req.headers().get(header::RANGE).and_then(|v| v.to_str().ok());
  match range {
    Some(r) => match parse_range(r, len) {
      Some((s, e)) => builder
        .status(StatusCode::PARTIAL_CONTENT)
        .header(header::CONTENT_RANGE, format!("bytes {s}-{e}/{len}"))
        .header(header::CONTENT_LENGTH, e - s + 1)
        .body(asset.bytes[s..=e].to_vec())
        .unwrap(),
      None => Response::builder()
        .status(StatusCode::RANGE_NOT_SATISFIABLE)
        .header(header::CONTENT_RANGE, format!("bytes */{len}"))
        .body(Vec::new())
        .unwrap(),
    },
    None => builder.status(StatusCode::OK).header(header::CONTENT_LENGTH, len).body(asset.bytes).unwrap(),
  }
}

/// First free `name`, `name (1).ext`, ... inside `dir`.
fn unique_path(dir: &Path, file: &std::ffi::OsStr) -> PathBuf {
  let base = Path::new(file);
  let stem = base.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "download".into());
  let ext = base.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
  let mut candidate = dir.join(file);
  let mut n = 1;
  while candidate.exists() {
    candidate = dir.join(format!("{stem} ({n}){ext}"));
    n += 1;
  }
  candidate
}

pub fn run() {
  tauri::Builder::default()
    .register_uri_scheme_protocol(SCHEME, |ctx, req| serve(ctx, req))
    .invoke_handler(tauri::generate_handler![exit_app, set_fullscreen])
    .setup(|app| {
      let url = if cfg!(debug_assertions) {
        // Dev: Vite dev server (tauri.conf.json devUrl).
        WebviewUrl::External(app.config().build.dev_url.clone().expect("devUrl"))
      } else {
        // Release: embedded dist through the range-capable local scheme.
        WebviewUrl::CustomProtocol(format!("{SCHEME}://localhost/index.html").parse().unwrap())
      };
      let downloads = app.path().download_dir().ok();
      WebviewWindowBuilder::new(app, "main", url)
        .title("MonStacka!")
        .inner_size(1280.0, 860.0)
        .min_inner_size(640.0, 480.0)
        .resizable(true)
        .center()
        .on_download(move |_, event| {
          if let DownloadEvent::Requested { destination, .. } = event {
            if let (Some(dir), Some(name)) = (downloads.as_ref(), destination.file_name()) {
              *destination = unique_path(dir, name);
            }
          }
          true
        })
        .build()?;
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running MonStacka");
}
