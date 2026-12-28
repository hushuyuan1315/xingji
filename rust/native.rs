// Zero-dependency native engine: adaptive resource governor + bounded-memory
// external partitioned aggregation, reusing the exact same Scanner/Engine core.
#[path = "core.rs"]
mod core;

use core::{Engine, Scanner, MAX_CAP_LOG};
use std::cell::UnsafeCell;
use std::cmp::min;
use std::env;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const MIB: u64 = 1 << 20;
const PREFIX: u64 = 64; // bytes re-read before a parallel range to complete boundary keys

// ---------------------------------------------------------------------------
// Resource detection (Win32 / Linux / macOS fallback), zero external crates
// ---------------------------------------------------------------------------

#[cfg(target_os = "windows")]
#[repr(C)]
struct MemoryStatusEx {
    dw_length: u32,
    dw_memory_load: u32,
    ull_total_phys: u64,
    ull_avail_phys: u64,
    ull_total_page_file: u64,
    ull_avail_page_file: u64,
    ull_total_virtual: u64,
    ull_avail_virtual: u64,
    ull_avail_extended_virtual: u64,
}

#[cfg(target_os = "windows")]
#[repr(C)]
#[derive(Clone, Copy)]
struct FileTime {
    low: u32,
    high: u32,
}
#[cfg(target_os = "windows")]
impl FileTime {
    fn ticks(self) -> u64 {
        ((self.high as u64) << 32) | self.low as u64
    }
}

#[cfg(target_os = "windows")]
#[link(name = "kernel32")]
extern "system" {
    fn GlobalMemoryStatusEx(buffer: *mut MemoryStatusEx) -> i32;
    fn GetSystemTimes(idle: *mut FileTime, kernel: *mut FileTime, user: *mut FileTime) -> i32;
    fn GetDiskFreeSpaceExW(
        directory: *const u16,
        free_available: *mut u64,
        total_bytes: *mut u64,
        total_free: *mut u64,
    ) -> i32;
}

#[cfg(target_os = "windows")]
fn cpu_ticks() -> Option<(u64, u64)> {
    let (mut idle, mut kernel, mut user) = (
        FileTime { low: 0, high: 0 },
        FileTime { low: 0, high: 0 },
        FileTime { low: 0, high: 0 },
    );
    if unsafe { GetSystemTimes(&mut idle, &mut kernel, &mut user) } == 0 {
        return None;
    }
    // kernel time includes idle time on Windows
    let total = kernel.ticks().saturating_sub(idle.ticks()) + user.ticks();
    Some((total, idle.ticks()))
}

#[cfg(target_os = "windows")]
fn ram() -> (u64, u64) {
    let mut m = MemoryStatusEx {
        dw_length: std::mem::size_of::<MemoryStatusEx>() as u32,
        dw_memory_load: 0,
        ull_total_phys: 0,
        ull_avail_phys: 0,
        ull_total_page_file: 0,
        ull_avail_page_file: 0,
        ull_total_virtual: 0,
        ull_avail_virtual: 0,
        ull_avail_extended_virtual: 0,
    };
    if unsafe { GlobalMemoryStatusEx(&mut m) } != 0 {
        (m.ull_total_phys, m.ull_avail_phys)
    } else {
        (8 * MIB * 1024, 4 * MIB * 1024)
    }
}

#[cfg(target_os = "windows")]
fn disk_free(path: &Path) -> Option<u64> {
    let wide: Vec<u16> = path.to_string_lossy().encode_utf16().chain(std::iter::once(0)).collect();
    let mut free = 0u64;
    let mut total = 0u64;
    let mut total_free = 0u64;
    if unsafe { GetDiskFreeSpaceExW(wide.as_ptr(), &mut free, &mut total, &mut total_free) } != 0 {
        Some(free)
    } else {
        None
    }
}

#[cfg(target_os = "linux")]
fn ram() -> (u64, u64) {
    let text = fs::read_to_string("/proc/meminfo").unwrap_or_default();
    let mut total = 0u64;
    let mut avail = 0u64;
    for line in text.lines() {
        let mut it = line.split_whitespace();
        match it.next() {
            Some("MemTotal:") => total = it.next().and_then(|s| s.parse().ok()).unwrap_or(0) * 1024,
            Some("MemAvailable:") => avail = it.next().and_then(|s| s.parse().ok()).unwrap_or(0) * 1024,
            _ => {}
        }
    }
    if total == 0 {
        total = 8 * MIB * 1024;
    }
    if avail == 0 {
        avail = total / 2;
    }
    (total, avail)
}

#[cfg(target_os = "linux")]
fn cpu_ticks() -> Option<(u64, u64)> {
    let text = fs::read_to_string("/proc/stat").ok()?;
    let line = text.lines().next()?;
    let nums: Vec<u64> = line
        .split_whitespace()
        .skip(1)
        .filter_map(|s| s.parse().ok())
        .collect();
    if nums.len() < 4 {
        return None;
    }
    let idle = nums[3] + nums.get(4).copied().unwrap_or(0);
    let total = nums.iter().sum();
    Some((total, idle))
}

#[cfg(target_os = "linux")]
fn disk_free(path: &Path) -> Option<u64> {
    use std::os::unix::ffi::OsStrExt;
    let c = std::ffi::CString::new(path.as_os_str().as_bytes()).ok()?;
    #[repr(C)]
    struct Statvfs {
        f_bsize: u64,
        f_frsize: u64,
        f_blocks: u64,
        f_bfree: u64,
        f_bavail: u64,
        f_files: u64,
        f_ffree: u64,
        f_favail: u64,
        f_fsid: u64,
        f_flag: u64,
        f_namemax: u64,
    }
    extern "C" {
        fn statvfs(path: *const i8, buf: *mut Statvfs) -> i32;
    }
    let mut s: Statvfs = unsafe { std::mem::zeroed() };
    if unsafe { statvfs(c.as_ptr(), &mut s) } == 0 {
        Some(s.f_bavail * s.f_frsize)
    } else {
        None
    }
}

#[cfg(not(any(target_os = "windows", target_os = "linux")))]
fn ram() -> (u64, u64) {
    let total = 8 * MIB * 1024;
    (total, total / 2)
}
#[cfg(not(any(target_os = "windows", target_os = "linux")))]
fn cpu_ticks() -> Option<(u64, u64)> {
    None
}
#[cfg(not(any(target_os = "windows", target_os = "linux")))]
fn disk_free(_path: &Path) -> Option<u64> {
    None
}

struct Resources {
    logical_cpus: usize,
    total_ram: u64,
    avail_ram: u64,
    cpu_load: f64,
    disk_free: Option<u64>,
}

impl Resources {
    fn sample(disk: &Path) -> Self {
        let (total_ram, avail_ram) = ram();
        let cpu_load = match (cpu_ticks(), cpu_ticks()) {
            (Some(a), Some(b)) if a.0 > b.0 => {
                std::thread::sleep(Duration::from_millis(120));
                match cpu_ticks() {
                    Some(c) => {
                        let dt = c.0.saturating_sub(b.0);
                        let di = c.1.saturating_sub(b.1);
                        if dt > 0 {
                            (dt.saturating_sub(di) as f64 / dt as f64).clamp(0.0, 1.0)
                        } else {
                            0.0
                        }
                    }
                    None => 0.0,
                }
            }
            _ => 0.0,
        };
        Resources {
            logical_cpus: std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4),
            total_ram,
            avail_ram,
            cpu_load,
            disk_free: disk_free(disk),
        }
    }

    /// RAM reserved for the OS and other programs; never allocate into this band.
    fn reserve(&self) -> u64 {
        (512 * MIB).max(self.total_ram * 15 / 100)
    }

    /// Memory budget for the hash table (or per-partition table).
    fn budget(&self, user_mb: Option<u64>) -> u64 {
        let headroom = self.reserve();
        let usable = self.avail_ram.saturating_sub(headroom);
        let auto = min(usable * 55 / 100, self.total_ram * 50 / 100).max(192 * MIB);
        match user_mb {
            Some(mb) => min(mb.saturating_mul(MIB), self.avail_ram.saturating_sub(headroom / 2).max(32 * MIB)),
            None => auto,
        }
    }

    /// Conservative worker count: leave CPU headroom for interactive apps.
    fn base_threads(&self, user: Option<usize>) -> usize {
        if let Some(n) = user {
            return n.max(1);
        }
        let spare = (self.logical_cpus * 25 / 100).max(1);
        self.logical_cpus.saturating_sub(spare).max(1)
    }

    fn scaled_threads(&self, user: Option<usize>) -> usize {
        let base = self.base_threads(user);
        if user.is_some() {
            return base;
        }
        let factor = if self.cpu_load > 0.80 {
            0.40
        } else if self.cpu_load > 0.65 {
            0.60
        } else if self.cpu_load > 0.45 {
            0.80
        } else {
            1.0
        };
        let t = ((base as f64 * factor).ceil() as usize).max(1);
        if self.avail_ram < self.reserve() * 12 / 10 {
            return t.min(2);
        }
        t
    }
}

/// Samples CPU/memory while workers run and adjusts the active worker budget.
fn governor(
    res: Resources,
    user_threads: Option<usize>,
    max_threads: usize,
    initial: usize,
    target: Arc<AtomicUsize>,
    stop: Arc<AtomicBool>,
) {
    let mut last = initial;
    let own_share = max_threads as f64 / res.logical_cpus.max(1) as f64;
    let mut warmup = 2;
    while !stop.load(Ordering::Relaxed) {
        let before = cpu_ticks();
        std::thread::sleep(Duration::from_millis(160));
        let after = cpu_ticks();
        let cpu_load = match (before, after) {
            (Some(a), Some(b)) => {
                let dt = b.0.saturating_sub(a.0);
                let di = b.1.saturating_sub(a.1);
                if dt > 0 {
                    (dt.saturating_sub(di) as f64 / dt as f64).clamp(0.0, 1.0)
                } else {
                    0.0
                }
            }
            _ => 0.0,
        };
        let now = Resources {
            logical_cpus: res.logical_cpus,
            total_ram: res.total_ram,
            avail_ram: ram().1,
            cpu_load,
            disk_free: None,
        };
        let factor = if now.cpu_load > 0.90 {
            0.40
        } else if now.cpu_load > own_share + 0.10 {
            0.70
        } else {
            1.0
        };
        let mut t = ((max_threads as f64 * factor).ceil() as usize).max(1);
        if now.avail_ram < now.reserve() * 12 / 10 {
            t = t.min(2);
        }
        if warmup > 0 {
            warmup -= 1;
            t = t.max(last);
        }
        // Smooth ramps in both directions; cut faster under memory pressure.
        let t = if t > last {
            (last + 1).min(t)
        } else if now.avail_ram < now.reserve() * 12 / 10 {
            t
        } else {
            (last.saturating_sub(2)).max(t)
        };
        if std::env::var_os("XINGJI_DEBUG").is_some() && t != last {
            eprintln!("governor: load={:.2} availRAMMB={} threads={}->{}", now.cpu_load, now.avail_ram / MIB, last, t);
        }
        target.store(t, Ordering::Release);
        last = t;
        std::thread::sleep(Duration::from_millis(200));
    }
}

// ---------------------------------------------------------------------------
// Shards and work distribution
// ---------------------------------------------------------------------------

struct Shard {
    locked: AtomicBool,
    cell: UnsafeCell<Engine>,
}
unsafe impl Sync for Shard {}

impl Shard {
    fn new(max_cap_log: u32, init_cap_log: u32) -> Self {
        Shard {
            locked: AtomicBool::new(false),
            cell: UnsafeCell::new(Engine::new_sized(max_cap_log, init_cap_log)),
        }
    }
    #[inline(always)]
    fn lock(&self) {
        while self
            .locked
            .compare_exchange_weak(false, true, Ordering::Acquire, Ordering::Relaxed)
            .is_err()
        {
            std::hint::spin_loop();
        }
    }
    #[inline(always)]
    fn unlock(&self) {
        self.locked.store(false, Ordering::Release);
    }
}

struct Job {
    path: String,
    prefix_start: u64, // start - 64 when t > 0
    start: u64,        // first byte owned by this worker
    end: u64,          // exclusive end of this worker's owned range
    read_end: u64,     // end + 64 when not last (completes straddling digits)
    bit: u8,
    kind: u8,
    first: bool,
    last: bool,
}

fn make_jobs(current: &[String], old: &[String], threads: usize) -> (Vec<Vec<Job>>, u64) {
    let mut jobs: Vec<Vec<Job>> = (0..threads).map(|_| Vec::new()).collect();
    let mut total_bytes = 0u64;
    let mut entries: Vec<(String, u8, u8)> = Vec::with_capacity(current.len() + old.len());
    for path in current {
        let name = Path::new(path)
            .file_name()
            .map(|s| s.to_string_lossy().to_ascii_lowercase())
            .unwrap_or_default();
        let kind = if name.contains("following") {
            2u8
        } else if name.contains("follower") {
            1u8
        } else {
            eprintln!("error: 无法识别名单类型: {}", path);
            process::exit(2);
        };
        entries.push((path.clone(), kind, kind));
    }
    for path in old {
        let name = Path::new(path)
            .file_name()
            .map(|s| s.to_string_lossy().to_ascii_lowercase())
            .unwrap_or_default();
        let kind = if name.contains("following") {
            2u8
        } else if name.contains("follower") {
            1u8
        } else {
            eprintln!("error: 无法识别旧档名单类型: {}", path);
            process::exit(2);
        };
        if kind == 1 {
            entries.push((path.clone(), 4, 1));
        }
    }
    for (path, bit, kind) in entries {
        let size = fs::metadata(&path)
            .unwrap_or_else(|e| {
                eprintln!("error: {}: {}", path, e);
                process::exit(2);
            })
            .len();
        total_bytes += size;
        for t in 0..threads {
            let start = size * t as u64 / threads as u64;
            let end = size * (t + 1) as u64 / threads as u64;
            if end > start {
                jobs[t].push(Job {
                    path: path.clone(),
                    prefix_start: if t > 0 { start.saturating_sub(PREFIX) } else { 0 },
                    start,
                    end,
                    read_end: end + if t + 1 < threads { PREFIX } else { 0 },
                    bit,
                    kind,
                    first: t == 0,
                    last: t + 1 == threads,
                });
            }
        }
    }
    (jobs, total_bytes)
}

fn floor_log2(mut n: u64) -> u32 {
    let mut log = 0u32;
    while n > 1 {
        n >>= 1;
        log += 1;
    }
    log
}

fn ceil_log2(mut n: u64) -> u32 {
    if n <= 1 {
        return 0;
    }
    let mut log = 0u32;
    n -= 1;
    while n > 0 {
        n >>= 1;
        log += 1;
    }
    log
}

fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            _ => out.push(c),
        }
    }
    out
}

fn result_json(
    counts: [u64; 8],
    used: u64,
    records: u64,
    extra: &str,
) -> String {
    let [_, a, b, c, d, e, f, g] = counts;
    let mut result = format!(
        "{{\"当前粉丝\":{},\"正在关注\":{},\"待回关\":{},\"互相关注\":{},\"当前未回粉\":{}",
        a + c + e + g,
        b + c + f + g,
        a + e,
        c + g,
        b + f
    );
    if d + e + f + g > 0 {
        result.push_str(&format!(
            ",\"新增关注\":{},\"不再关注\":{},\"真爱粉\":{},\"仍关注的流失账号\":{}",
            a + c,
            d + f,
            e + g,
            f
        ));
    }
    result.push('}');
    format!("{{\"result\":{},\"records\":{},\"used\":{}{}}}", result, records, used, extra)
}

// ---------------------------------------------------------------------------
// Mode 1: in-memory sharded Engine (fastest when the budget covers the table)
// ---------------------------------------------------------------------------

fn run_memory(
    jobs: Vec<Vec<Job>>,
    total_bytes: u64,
    threads: usize,
    budget: u64,
    cap_log_override: Option<u32>,
    target: Arc<AtomicUsize>,
    stop: Arc<AtomicBool>,
    t0: Instant,
    res: &Resources,
) {
    let shards_log = ceil_log2(threads as u64).min(MAX_CAP_LOG.saturating_sub(10));
    let shards = 1usize << shards_log;
    let slots_budget = budget / 9;
    let budget_cap_log = floor_log2(slots_budget).min(MAX_CAP_LOG);
    let total_cap_log = cap_log_override
        .unwrap_or(budget_cap_log)
        .min(budget_cap_log);
    let shard_cap_log = total_cap_log.saturating_sub(shards_log).max(10);
    let est_unique = (total_bytes / 105).max(4096);
    let est_per_shard = ((est_unique * 4 / 3) as usize / shards).max(4096);
    let init_cap_log = ceil_log2(est_per_shard as u64).min(shard_cap_log).max(12);

    let shard_list: Vec<Shard> = (0..shards)
        .map(|_| Shard::new(shard_cap_log, init_cap_log))
        .collect();
    let mut counts = [0u64; 8];
    let mut used = 0u64;
    let mut records = 0u64;
    let mut table_bytes = 0usize;
    let mut failed: Option<String> = None;

    std::thread::scope(|scope| {
        let mut handles = Vec::new();
        for (tid, job_list) in jobs.iter().enumerate() {
            if tid >= target.load(Ordering::Acquire) {
                std::thread::sleep(Duration::from_millis(10));
            }
            let shards_ref = &shard_list;
            let target_ref = &target;
            handles.push(scope.spawn(move || -> Result<u64, String> {
                let mut buf = vec![0u8; 4 << 20];
                let mut local_records = 0u64;
                for job in job_list {
                    let mut f = File::open(&job.path).map_err(|e| format!("{}: {}", job.path, e))?;
                    let mut scanner = if job.first {
                        Scanner::new(job.bit, job.kind)
                    } else {
                        Scanner::new_continuation_at(job.bit, job.kind, job.prefix_start, 0, u64::MAX)
                    };
                    scanner.set_range(job.start, job.end);
                    let mut cur = job.prefix_start;
                    while cur < job.read_end {
                        // Cooperative throttling between chunks when resources tighten.
                        while tid >= target_ref.load(Ordering::Acquire) {
                            std::thread::sleep(Duration::from_millis(8));
                        }
                        let want = (buf.len() as u64).min(job.read_end - cur) as usize;
                        f.seek(SeekFrom::Start(cur))
                            .map_err(|e| format!("{}: {}", job.path, e))?;
                        let mut got = 0;
                        while got < want {
                            let n = f.read(&mut buf[got..want])
                                .map_err(|e| format!("{}: {}", job.path, e))?;
                            if n == 0 {
                                return Err(format!("{}: 文件意外截断", job.path));
                            }
                            got += n;
                        }
                        let is_last = job.last && cur + got as u64 >= job.read_end;
                        scanner
                            .feed(
                                &mut |id, bit| {
                                    let shard = &shards_ref[Engine::route(id, shards_log)];
                                    shard.lock();
                                    let r = unsafe { (*shard.cell.get()).insert(id, bit) };
                                    shard.unlock();
                                    r
                                },
                                &buf[..want],
                                is_last,
                            )
                            .map_err(|e| format!("{}: 格式错误 {:?} (线程 {})", job.path, e, tid))?;
                        cur += got as u64;
                    }
                    local_records += scanner.records;
                }
                Ok(local_records)
            }));
        }
        for h in handles {
            match h.join() {
                Ok(Ok(r)) => records += r,
                Ok(Err(e)) => {
                    if failed.is_none() {
                        failed = Some(e);
                    }
                }
                Err(_) => {
                    if failed.is_none() {
                        failed = Some("工作线程异常（可能内存不足）".to_string());
                    }
                }
            }
        }
    });
    stop.store(true, Ordering::Relaxed);
    if let Some(e) = failed {
        eprintln!("error: {}", e);
        process::exit(1);
    }
    for s in &shard_list {
        let e = unsafe { &*s.cell.get() };
        for k in 1..8 {
            counts[k] += e.counts[k];
        }
        used += e.used as u64;
        table_bytes += e.total_bytes();
    }
    let extra = format!(
        ",\"mode\":\"memory\",\"threads\":{},\"budgetMB\":{},\"tableMB\":{},\"cpuLoad\":{:.2},\"availRAMMB\":{},\"ms\":{:.1}",
        threads,
        budget / MIB,
        table_bytes / MIB as usize,
        res.cpu_load,
        res.avail_ram / MIB,
        t0.elapsed().as_secs_f64() * 1000.0
    );
    println!("{}", result_json(counts, used, records, &extra));
}

// ---------------------------------------------------------------------------
// Mode 2: disk-backed partitioned aggregation (bounded RAM, 100亿+ records)
// ---------------------------------------------------------------------------

struct PartitionWriter {
    file: File,
    buf: Vec<u8>,
}
impl PartitionWriter {
    fn write(&mut self, id: u64, bit: u8) -> std::io::Result<()> {
        self.buf.extend_from_slice(&id.to_le_bytes());
        self.buf.push(bit);
        if self.buf.len() >= self.buf.capacity().min(1 << 20) {
            self.file.write_all(&self.buf)?;
            self.buf.clear();
        }
        Ok(())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        if !self.buf.is_empty() {
            self.file.write_all(&self.buf)?;
            self.buf.clear();
        }
        self.file.flush()
    }
}

struct TempDir {
    path: PathBuf,
    keep: bool,
}
impl Drop for TempDir {
    fn drop(&mut self) {
        if !self.keep {
            let _ = fs::remove_dir_all(&self.path);
        }
    }
}

fn run_disk(
    jobs: Vec<Vec<Job>>,
    total_bytes: u64,
    threads: usize,
    budget: u64,
    work: Option<&str>,
    keep_index: bool,
    target: Arc<AtomicUsize>,
    stop: Arc<AtomicBool>,
    t0: Instant,
    res: &Resources,
) {
    let est_unique = (total_bytes / 105).max(4096);
    // 9 bytes/ID at 75% load factor ≈ 12 bytes/unique per partition
    let needed_parts = (est_unique.saturating_mul(12) / budget.max(1)).max(16);
    let parts_log = ceil_log2(needed_parts).clamp(4, 9); // 16..512 partitions
    let parts = 1usize << parts_log;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let base = match work {
        Some(dir) => PathBuf::from(dir),
        None => env::temp_dir().join(format!("xingji-{}-{}", process::id(), stamp)),
    };
    let dir = base.join(format!("p{:02}", parts));
    if let Err(e) = fs::create_dir_all(&dir) {
        eprintln!("error: 无法创建临时目录 {}: {}", dir.display(), e);
        process::exit(1);
    }
    let mut temp = TempDir {
        path: base.clone(),
        keep: keep_index,
    };
    let est_temp = est_unique * 9;
    if let Some(free) = res.disk_free {
        if est_temp > free * 9 / 10 {
            eprintln!(
                "error: 临时磁盘空间不足：需要约 {} GiB，可用 {} GiB。请用 --work 指定更大磁盘或减少单次归档。",
                est_temp / (MIB * 1024),
                free / (MIB * 1024)
            );
            process::exit(1);
        }
    }

    let buf_cap = (128 * MIB / parts as u64).clamp(64 * 1024, 1 << 20) as usize;
    let mut writers: Vec<Arc<Mutex<PartitionWriter>>> = Vec::with_capacity(parts);
    for p in 0..parts {
        let path = dir.join(format!("part-{:03}.bin", p));
        let file = File::create(&path).unwrap_or_else(|e| {
            eprintln!("error: 无法创建分区 {}: {}", path.display(), e);
            process::exit(1);
        });
        writers.push(Arc::new(Mutex::new(PartitionWriter {
            file,
            buf: Vec::with_capacity(buf_cap),
        })));
    }

    let mut records = 0u64;
    let mut failed: Option<String> = None;
    std::thread::scope(|scope| {
        let mut handles = Vec::new();
        for (tid, job_list) in jobs.iter().enumerate() {
            let writers_ref = &writers;
            let target_ref = &target;
            handles.push(scope.spawn(move || -> Result<u64, String> {
                let mut buf = vec![0u8; 4 << 20];
                let mut local_records = 0u64;
                for job in job_list {
                    let mut f = File::open(&job.path).map_err(|e| format!("{}: {}", job.path, e))?;
                    let mut scanner = if job.first {
                        Scanner::new(job.bit, job.kind)
                    } else {
                        Scanner::new_continuation_at(job.bit, job.kind, job.prefix_start, 0, u64::MAX)
                    };
                    scanner.set_range(job.start, job.end);
                    let mut cur = job.prefix_start;
                    while cur < job.read_end {
                        while tid >= target_ref.load(Ordering::Acquire) {
                            std::thread::sleep(Duration::from_millis(8));
                        }
                        let want = (buf.len() as u64).min(job.read_end - cur) as usize;
                        f.seek(SeekFrom::Start(cur))
                            .map_err(|e| format!("{}: {}", job.path, e))?;
                        let mut got = 0;
                        while got < want {
                            let n = f.read(&mut buf[got..want])
                                .map_err(|e| format!("{}: {}", job.path, e))?;
                            if n == 0 {
                                return Err(format!("{}: 文件意外截断", job.path));
                            }
                            got += n;
                        }
                        let is_last = job.last && cur + got as u64 >= job.read_end;
                        scanner
                            .feed(
                                &mut |id, bit| {
                                    let w = &writers_ref[Engine::route(id, parts_log)];
                                    let mut lock = w.lock().map_err(|_| core::ErrKind::Format)?;
                                    lock.write(id, bit).map_err(|_| core::ErrKind::Format)
                                },
                                &buf[..want],
                                is_last,
                            )
                            .map_err(|e| format!("{}: 格式错误 {:?} (线程 {})", job.path, e, tid))?;
                        cur += got as u64;
                    }
                    local_records += scanner.records;
                }
                Ok(local_records)
            }));
        }
        for h in handles {
            match h.join() {
                Ok(Ok(r)) => records += r,
                Ok(Err(e)) => {
                    if failed.is_none() {
                        failed = Some(e);
                    }
                }
                Err(_) => {
                    if failed.is_none() {
                        failed = Some("分区工作线程异常".to_string());
                    }
                }
            }
        }
    });
    for w in &writers {
        if let Err(e) = w.lock().unwrap().flush() {
            if failed.is_none() {
                failed = Some(format!("写入分区失败: {}", e));
            }
        }
    }
    stop.store(true, Ordering::Relaxed);
    if let Some(e) = failed {
        eprintln!("error: {}", e);
        process::exit(1);
    }

    // Pass 2: aggregate each partition with one reused Engine within the RAM budget.
    let part_cap_log = floor_log2(budget / 9).min(MAX_CAP_LOG);
    let est_per_part = est_unique / parts as u64;
    let init_cap_log = ceil_log2(est_per_part.saturating_mul(4) / 3)
        .min(part_cap_log)
        .max(12);
    let mut engine = Engine::new_sized(part_cap_log, init_cap_log);
    let mut counts = [0u64; 8];
    let mut used = 0u64;
    let mut part_bytes = 0u64;
    let mut read_buf = vec![0u8; 4 << 20];

    for p in 0..parts {
        engine.clear();
        let src = dir.join(format!("part-{:03}.bin", p));
        let mut f = File::open(&src).unwrap_or_else(|e| {
            eprintln!("error: {}: {}", src.display(), e);
            process::exit(1);
        });
        loop {
            let n = f.read(&mut read_buf).unwrap_or_else(|e| {
                eprintln!("error: {}: {}", src.display(), e);
                process::exit(1);
            });
            if n == 0 {
                break;
            }
            part_bytes += n as u64;
            let complete = (n / 9) * 9;
            let mut off = 0;
            while off < complete {
                let mut id_bytes = [0u8; 8];
                id_bytes.copy_from_slice(&read_buf[off..off + 8]);
                let bit = read_buf[off + 8];
                if let Err(e) = engine.insert(u64::from_le_bytes(id_bytes), bit) {
                    eprintln!("error: 分区 {} 超出内存预算，请增加 --mem-mb 或增大磁盘分区数", p);
                    let _ = e;
                    process::exit(1);
                }
                off += 9;
            }
            if complete < n {
                // A record may straddle the 4 MiB read boundary: seek back to its start.
                let pos = f.stream_position().unwrap_or(0);
                f.seek(SeekFrom::Start(pos - (n - complete) as u64)).ok();
            }
        }
        for k in 1..8 {
            counts[k] += engine.counts[k];
        }
        used += engine.used as u64;
        if keep_index {
            let idx = base.join(format!("idx-{:03}.bin", p));
            let mut out = File::create(&idx).unwrap_or_else(|e| {
                eprintln!("error: {}: {}", idx.display(), e);
                process::exit(1);
            });
            let mut chunk = Vec::with_capacity(1 << 20);
            for slot in 0..engine.cap {
                let flags = engine.flags_at(slot);
                if flags != 0 {
                    chunk.extend_from_slice(&engine.key_at(slot).to_le_bytes());
                    chunk.push(flags);
                    if chunk.len() >= 1 << 20 {
                        out.write_all(&chunk).ok();
                        chunk.clear();
                    }
                }
            }
            if !chunk.is_empty() {
                out.write_all(&chunk).ok();
            }
        }
        drop(f);
        let _ = fs::remove_file(&src);
    }
    let index_note = if keep_index {
        // Keep only index files; drop the empty partition subdir.
        let _ = fs::remove_dir(&dir);
        format!(",\"indexDir\":\"{}\"", json_escape(&base.display().to_string()))
    } else {
        temp.keep = false;
        String::new()
    };
    let extra = format!(
        ",\"mode\":\"disk\",\"threads\":{},\"parts\":{},\"budgetMB\":{},\"tempMB\":{},\"ms\":{:.1}{}",
        threads,
        parts,
        budget / MIB,
        part_bytes / MIB,
        t0.elapsed().as_secs_f64() * 1000.0,
        index_note
    );
    println!("{}", result_json(counts, used, records, &extra));
}

// ---------------------------------------------------------------------------
// Export subcommand: stream a compact index with O(1) memory
// ---------------------------------------------------------------------------

fn run_export(args: &[String]) {
    let mut index_dir: Option<String> = None;
    let mut require = 0xffu8;
    let mut forbid = 0u8;
    let mut skip = 0u64;
    let mut limit = u64::MAX;
    let mut out_file: Option<String> = None;
    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--index" => {
                i += 1;
                index_dir = args.get(i).cloned();
            }
            "--require" => {
                i += 1;
                require = args.get(i).and_then(|s| s.parse().ok()).unwrap_or(0xff);
            }
            "--forbid" => {
                i += 1;
                forbid = args.get(i).and_then(|s| s.parse().ok()).unwrap_or(0);
            }
            "--skip" => {
                i += 1;
                skip = args.get(i).and_then(|s| s.parse().ok()).unwrap_or(0);
            }
            "--limit" => {
                i += 1;
                limit = args.get(i).and_then(|s| s.parse().ok()).unwrap_or(u64::MAX);
            }
            "--out" => {
                i += 1;
                out_file = args.get(i).cloned();
            }
            _ => {}
        }
        i += 1;
    }
    let dir = match index_dir {
        Some(d) => PathBuf::from(d),
        None => {
            eprintln!("error: 导出模式需要 --index DIR");
            process::exit(2);
        }
    };
    let stdout = std::io::stdout();
    let mut sink: Box<dyn Write> = match out_file {
        Some(p) => Box::new(File::create(&p).unwrap_or_else(|e| {
            eprintln!("error: {}: {}", p, e);
            process::exit(1);
        })),
        None => Box::new(stdout.lock()),
    };
    let mut entries: Vec<PathBuf> = fs::read_dir(&dir)
        .unwrap_or_else(|e| {
            eprintln!("error: {}: {}", dir.display(), e);
            process::exit(1);
        })
        .filter_map(|r| r.ok().map(|e| e.path()))
        .filter(|p| {
            p.file_name()
                .and_then(|s| s.to_str())
                .map(|s| s.starts_with("idx-") && s.ends_with(".bin"))
                .unwrap_or(false)
        })
        .collect();
    entries.sort();
    let mut seen = 0u64;
    let mut emitted = 0u64;
    let mut buf = vec![0u8; 1 << 20];
    'outer: for path in entries {
        let mut f = File::open(&path).unwrap_or_else(|e| {
            eprintln!("error: {}: {}", path.display(), e);
            process::exit(1);
        });
        loop {
            let n = f.read(&mut buf).unwrap_or(0);
            if n == 0 {
                break;
            }
            let complete = (n / 9) * 9;
            let mut off = 0;
            while off < complete {
                let mut id_bytes = [0u8; 8];
                id_bytes.copy_from_slice(&buf[off..off + 8]);
                let flags = buf[off + 8];
                off += 9;
                if flags == 0 || (flags & require) != require || (flags & forbid) != 0 {
                    continue;
                }
                if seen < skip {
                    seen += 1;
                    continue;
                }
                if emitted >= limit {
                    break 'outer;
                }
                writeln!(sink, "{}", u64::from_le_bytes(id_bytes)).ok();
                emitted += 1;
            }
            if complete < n {
                let pos = f.stream_position().unwrap_or(0);
                f.seek(SeekFrom::Start(pos - (n - complete) as u64)).ok();
            }
        }
    }
    let _ = sink.flush();
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let mut user_threads: Option<usize> = None;
    let mut user_mem_mb: Option<u64> = None;
    let mut cap_log: Option<u32> = None;
    let mut after_old = false;
    let mut force_disk = false;
    let mut work: Option<String> = None;
    let mut keep_index = false;
    let mut status = false;
    let mut files: Vec<String> = Vec::new();
    let mut old_files: Vec<String> = Vec::new();
    let mut i = 0;
    while i < args.len() {
        match args[i].as_str() {
            "--threads" => {
                i += 1;
                user_threads = args.get(i).and_then(|s| s.parse().ok());
            }
            "--mem-mb" => {
                i += 1;
                user_mem_mb = args.get(i).and_then(|s| s.parse().ok());
            }
            "--cap-log" => {
                i += 1;
                cap_log = args.get(i).and_then(|s| s.parse().ok());
            }
            "--old" => after_old = true,
            "--current" => after_old = false,
            "--disk" => force_disk = true,
            "--work" => {
                i += 1;
                work = args.get(i).cloned();
            }
            "--keep-index" => keep_index = true,
            "--status" => status = true,
            "--index" => {
                run_export(&args[i..]);
                return;
            }
            "-h" | "--help" => {
                println!(
                    "星迹 · 自适应海量归档引擎\n\
                     用法: bulk-native [选项] follower*.js [following*.js]\n\
                     导出: bulk-native --index DIR [--require MASK] [--forbid MASK] [--skip N] [--limit N] [--out FILE]\n\
                     选项:\n\
                       --threads N      覆盖自动线程数（默认按 CPU 核数/负载动态调节）\n\
                       --mem-mb M       覆盖自动内存预算（默认保留系统余量，只占可用内存一部分）\n\
                       --cap-log L      内存模式最大哈希表 log2 容量\n\
                       --old            之后的文件视为旧档 follower*.js（一次算完两档对比）\n\
                       --disk           强制磁盘分区外部聚合模式（100 亿级）\n\
                       --work DIR       指定临时分区目录\n\
                       --keep-index     保留紧凑索引，供后续 --index 导出\n\
                       --status         仅输出本机资源探测结果\n\
                       --index DIR      从保留的索引流式导出 ID（O(1) 内存）"
                );
                return;
            }
            s => {
                if after_old {
                    old_files.push(s.to_string())
                } else {
                    files.push(s.to_string())
                }
            }
        }
        i += 1;
    }

    let probe_dir = work.as_deref().map(PathBuf::from).unwrap_or_else(env::temp_dir);
    let res = Resources::sample(&probe_dir);
    let budget = res.budget(user_mem_mb);
    let base_threads = res.base_threads(user_threads);
    let initial_threads = res.scaled_threads(user_threads).min(base_threads).max(1);
    if status {
        println!(
            "{{\"logicalCPUs\":{},\"totalRAMMB\":{},\"availRAMMB\":{},\"cpuLoad\":{:.2},\"diskFreeGB\":{},\"baseThreads\":{},\"initialThreads\":{},\"budgetMB\":{},\"reserveMB\":{}}}",
            res.logical_cpus,
            res.total_ram / MIB,
            res.avail_ram / MIB,
            res.cpu_load,
            res.disk_free.map(|d| d / (MIB * 1024)).unwrap_or(0),
            base_threads,
            initial_threads,
            budget / MIB,
            res.reserve() / MIB
        );
        return;
    }
    if files.is_empty() && old_files.is_empty() {
        eprintln!("error: 请提供 follower.js / following.js 文件路径");
        process::exit(2);
    }
    let t0 = Instant::now();
    let (jobs, total_bytes) = make_jobs(&files, &old_files, base_threads);
    let target = Arc::new(AtomicUsize::new(initial_threads));
    let stop = Arc::new(AtomicBool::new(false));
    let gov_res = Resources {
        logical_cpus: res.logical_cpus,
        total_ram: res.total_ram,
        avail_ram: res.avail_ram,
        cpu_load: res.cpu_load,
        disk_free: None,
    };
    let monitor = if user_threads.is_none() {
        let t = Arc::clone(&target);
        let s = Arc::clone(&stop);
        Some(std::thread::spawn(move || governor(gov_res, None, base_threads, initial_threads, t, s)))
    } else {
        None
    };

    // Estimated unique IDs (X archives: ~105-130 bytes/record; assume some duplicates).
    let est_unique = (total_bytes / 105).max(4096);
    let need_bytes = est_unique.saturating_mul(12);
    let use_disk = force_disk || need_bytes > budget;
    if use_disk {
        run_disk(
            jobs,
            total_bytes,
            base_threads,
            budget,
            work.as_deref(),
            keep_index,
            target,
            stop,
            t0,
            &res,
        );
    } else {
        run_memory(
            jobs,
            total_bytes,
            base_threads,
            budget,
            cap_log,
            target,
            stop,
            t0,
            &res,
        );
    }
    if let Some(m) = monitor {
        let _ = m.join();
    }
}
