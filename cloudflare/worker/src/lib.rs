// 星迹 · Cloudflare Workers (worker-rs) 边缘扫描内核
// 复用 rust/core.rs：零依赖 SWAR 字节扫描 + u64 开放寻址位标志表。
// 免费额度单次请求仅 10 ms CPU，因此 /api/scan 按分片处理，客户端汇总。

#[allow(dead_code)]
#[path = "../../../rust/core.rs"]
mod core;

use core::{Engine, ErrKind, Scanner};
use serde::Serialize;
use worker::*;

const MAX_CHUNK_BYTES: usize = 2 * 1024 * 1024; // 2 MiB ≈ 17,000 条（真实 X 格式 118 B/条）
const MAX_IDS: u64 = 30_000;
const VERSION: &str = "xingji-1.0.0-rs";
const SAMPLE: &[u8] = include_bytes!("../sample.txt");

#[derive(Serialize)]
struct Info {
    name: &'static str,
    version: &'static str,
    engine: &'static str,
    max_chunk_bytes: usize,
    max_ids_per_request: u64,
    max_unique_ids: u64,
    free_cpu_ms: u32,
    free_requests_per_day: u64,
    free_records_per_day_estimate: u64,
    privacy: &'static str,
}

#[derive(Serialize)]
struct ScanResult {
    bytes: usize,
    records: u64,
    used: usize,
    counts: [u64; 8],
    ms: f64,
    ids: String,
    truncated: bool,
}

#[derive(Serialize)]
struct BenchResult {
    bytes: usize,
    records: u64,
    used: usize,
    ms: f64,
    records_per_sec: f64,
    note: &'static str,
}

fn cors() -> Result<Headers> {
    let h = Headers::new();
    h.set("Access-Control-Allow-Origin", "*")?;
    h.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")?;
    h.set("Access-Control-Allow-Headers", "Content-Type")?;
    h.set("Cache-Control", "no-store")?;
    Ok(h)
}

fn json_ok<T: Serialize>(value: &T) -> Result<Response> {
    Ok(Response::from_json(value)?.with_headers(cors()?))
}

fn json_err(status: u16, msg: &str) -> Result<Response> {
    Ok(Response::ok(format!("{{\"error\":\"{}\"}}", msg.replace('"', "'")))?
        .with_status(status)
        .with_headers(cors()?))
}

fn scan_bytes(bytes: &[u8], bit: u8, kind: u8, limit: u64) -> Result<(u64, usize, [u64; 8], f64, String, bool)> {
    let now = Date::now().as_millis() as f64;
    let mut engine = Engine::new_sized(20, 12);
    let mut records = 0u64;
    let mut scanner = Scanner::new_continuation(bit, kind);
    // 边界分片可能不含完整头尾，因此不要求 check_end；末尾记录由客户端按行边界切分。
    let mut offset = 0usize;
    let step = 64 * 1024;
    while offset < bytes.len() {
        let end = (offset + step).min(bytes.len());
        let last = end == bytes.len();
        scanner
            .feed(&mut |id, b| {
                engine.insert(id, b)?;
                records += 1;
                Ok(())
            }, &bytes[offset..end], last)
            .map_err(|e: ErrKind| match e {
                ErrKind::Format => Error::RustError("归档分片格式不符合 X 导出格式".into()),
                ErrKind::Capacity => Error::RustError("单片唯一 ID 超出容量".into()),
            })?;
        offset = end;
    }
    let ms = Date::now().as_millis() as f64 - now;
    let mut out = vec![0u8; (limit.min(MAX_IDS) * 21) as usize];
    let (n, w) = engine.export(0, 0, 0, limit, &mut out);
    let body = String::from_utf8_lossy(&out[..w as usize]).into_owned();
    let truncated = n < engine.used as u64;
    Ok((records, engine.used, engine.counts, ms, body, truncated))
}

#[worker::event(fetch)]
async fn fetch(mut req: Request, env: Env, _ctx: Context) -> Result<Response> {
    let path = req.path();
    let method = req.method();

    if path.starts_with("/api/") {
        if method == Method::Options {
            return Ok(Response::empty()?.with_headers(cors()?));
        }
        match (method, path.as_str()) {
            (Method::Get, "/api/info") => {
                return json_ok(&Info {
                    name: "星迹",
                    version: VERSION,
                    engine: "Rust/WASM (rust/core.rs)",
                    max_chunk_bytes: MAX_CHUNK_BYTES,
                    max_ids_per_request: MAX_IDS,
                    max_unique_ids: 1u64 << core::MAX_CAP_LOG,
                    free_cpu_ms: 10,
                    free_requests_per_day: 100_000,
                    // 单请求约 1.7 万条；实际受 10ms CPU 与 100MB 请求体约束
                    free_records_per_day_estimate: 100_000 * 17_000,
                    privacy: "默认完全本地处理；/api/* 仅在主动调用时接收所选分片，不落盘、不记录日志",
                });
            }
            (Method::Get, "/api/bench") => {
                let url = req.url()?;
                let q: std::collections::HashMap<String, String> = url.query_pairs().into_owned().collect();
                let want: usize = q
                    .get("bytes")
                    .and_then(|v| v.parse().ok())
                    .unwrap_or(512 * 1024)
                    .min(MAX_CHUNK_BYTES);
                let len = want.min(SAMPLE.len());
                let (records, used, _counts, ms, _ids, _tr) = scan_bytes(&SAMPLE[..len], 1, 1, 0)?;
                let rps = if ms > 0.0 { records as f64 / (ms / 1000.0) } else { 0.0 };
                return json_ok(&BenchResult {
                    bytes: len,
                    records,
                    used,
                    ms,
                    records_per_sec: rps,
                    note: "真实 CPU 限额为 10 ms/请求（Workers Free）；此处为墙钟时间边缘实测，仅作容量估算",
                });
            }
            (Method::Post, "/api/scan") => {
                let url = req.url()?;
                let q: std::collections::HashMap<String, String> = url.query_pairs().into_owned().collect();
                let kind = match q.get("kind").map(String::as_str).unwrap_or("follower") {
                    "following" => 2u8,
                    _ => 1u8,
                };
                let bit: u8 = q
                    .get("bit")
                    .and_then(|v| v.parse().ok())
                    .unwrap_or(1)
                    .min(7);
                let limit = q
                    .get("limit")
                    .and_then(|v| v.parse().ok())
                    .unwrap_or(MAX_IDS)
                    .min(MAX_IDS);
                let bytes = req.bytes().await?;
                if bytes.len() > MAX_CHUNK_BYTES {
                    return json_err(413, "单片超过 2 MiB，请按行边界拆分后分多次提交");
                }
                if bytes.is_empty() {
                    return json_err(400, "空分片");
                }
                let (records, used, counts, ms, ids, truncated) = scan_bytes(&bytes, bit, kind, limit)?;
                return json_ok(&ScanResult {
                    bytes: bytes.len(),
                    records,
                    used,
                    counts,
                    ms,
                    ids,
                    truncated,
                });
            }
            _ => return json_err(404, "未知接口"),
        }
    }

    // 静态站点、教程文档、原生引擎下载均由 Cloudflare Assets 提供
    let assets = env.assets("ASSETS")?;
    assets.fetch_request(req).await
}
