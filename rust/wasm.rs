#[path = "core.rs"]
mod core;

use core::{Engine, ErrKind, Scanner};

static mut ENGINE: Option<Engine> = None;
static mut SCANNER: Option<Scanner> = None;
static mut SCRATCH: Vec<u8> = Vec::new();
static mut ERR: [u8; 256] = [0u8; 256];
static mut ERR_LEN: usize = 0;

unsafe fn set_err(s: &str) {
    let b = s.as_bytes();
    let n = b.len().min(ERR.len());
    ERR[..n].copy_from_slice(&b[..n]);
    ERR_LEN = n;
}

fn fail(e: ErrKind) -> i32 {
    unsafe {
        match e {
            ErrKind::Format => set_err("归档格式不符合预期"),
            ErrKind::Capacity => set_err("唯一 ID 超过浏览器内存上限，请用原生引擎 --disk 模式处理超大规模归档"),
        }
    }
    -1
}

#[no_mangle]
pub extern "C" fn bulk_init(max_cap_log: u32) -> i32 {
    unsafe {
        ERR_LEN = 0;
        SCANNER = None;
        ENGINE = Some(Engine::new(max_cap_log));
    }
    0
}

#[no_mangle]
pub extern "C" fn bulk_begin(bit: u32, expected_type: u32) -> i32 {
    unsafe {
        let engine = match ENGINE.as_mut() {
            Some(e) => e,
            None => return -1,
        };
        if let Some(old) = SCANNER.take() {
            engine.records += old.records;
        }
        SCANNER = Some(Scanner::new(bit as u8, expected_type as u8));
    }
    0
}

#[no_mangle]
pub extern "C" fn bulk_scratch(len: usize) -> *mut u8 {
    unsafe {
        SCRATCH = vec![0u8; len];
        SCRATCH.as_mut_ptr()
    }
}

#[no_mangle]
pub extern "C" fn bulk_feed_scratch(len: usize, is_last: u32) -> i32 {
    unsafe {
        let engine = match ENGINE.as_mut() {
            Some(e) => e,
            None => return -1,
        };
        let scanner = match SCANNER.as_mut() {
            Some(s) => s,
            None => return fail(ErrKind::Format),
        };
        if len > SCRATCH.len() {
            return fail(ErrKind::Format);
        }
        match scanner.feed(&mut |id, bit| engine.insert(id, bit), &SCRATCH[..len], is_last != 0) {
            Ok(()) => 0,
            Err(e) => fail(e),
        }
    }
}

#[no_mangle]
pub extern "C" fn bulk_counts(out: *mut u64) {
    unsafe {
        if let Some(e) = ENGINE.as_ref() {
            std::ptr::copy_nonoverlapping(e.counts.as_ptr(), out, 8);
        }
    }
}

#[no_mangle]
pub extern "C" fn bulk_stats(out: *mut u64) {
    unsafe {
        if let Some(e) = ENGINE.as_ref() {
            let s = [
                e.used as u64,
                e.records + SCANNER.as_ref().map_or(0, |s| s.records),
                e.cap as u64,
                e.total_bytes() as u64,
            ];
            std::ptr::copy_nonoverlapping(s.as_ptr(), out, 4);
        }
    }
}

#[no_mangle]
pub extern "C" fn bulk_list(
    require: u32,
    forbid: u32,
    skip: u64,
    limit: u64,
    out: *mut u8,
    cap: usize,
    counts: *mut u32,
) {
    unsafe {
        if let Some(e) = ENGINE.as_ref() {
            let slice = std::slice::from_raw_parts_mut(out, cap);
            let (ids, bytes) = e.export(require as u8, forbid as u8, skip, limit, slice);
            *counts = ids as u32;
            *counts.add(1) = bytes as u32;
        }
    }
}

#[no_mangle]
pub extern "C" fn bulk_error_ptr() -> *const u8 {
    unsafe { ERR.as_ptr() }
}

#[no_mangle]
pub extern "C" fn bulk_error_len() -> usize {
    unsafe { ERR_LEN }
}

#[no_mangle]
pub extern "C" fn bulk_memory() -> usize {
    ::core::arch::wasm32::memory_size(0) * 65536
}
