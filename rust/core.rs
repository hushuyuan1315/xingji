// Zero-dependency core: streaming byte scanner + 64-bit open-addressing membership table.
// Shared by the browser WASM build and the native multi-threaded CLI.

// 32-bit wasm32 cannot address more than 2^28 slots (9 bytes/slot ≈ 2.4 GiB).
// 64-bit native can address up to 2^36 slots (≈ 619 GiB) when the host allows it.
#[cfg(target_pointer_width = "32")]
pub const MAX_CAP_LOG: u32 = 28;
#[cfg(target_pointer_width = "64")]
pub const MAX_CAP_LOG: u32 = 36;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum ErrKind {
    Format,
    Capacity,
}

pub struct Engine {
    pub cap: usize,
    mask: usize,
    keys: Vec<u64>,
    flags: Vec<u8>,
    pub used: usize,
    pub records: u64,
    max_cap: usize,
    pub counts: [u64; 8], // index = bitmask 1..7 (bit0 current follower, bit1 current following, bit2 old follower)
}

impl Engine {
    pub fn new(max_cap_log: u32) -> Self {
        Self::new_sized(max_cap_log, 12)
    }

    /// Pre-size the table to avoid repeated rehash passes on large archives.
    pub fn new_sized(max_cap_log: u32, init_cap_log: u32) -> Self {
        let max_log = max_cap_log.min(MAX_CAP_LOG).min(usize::BITS - 1);
        let max_cap = 1usize << max_log;
        let cap = (1usize << init_cap_log.min(max_log)).min(max_cap);
        Engine {
            cap,
            mask: cap - 1,
            keys: vec![0; cap],
            flags: vec![0; cap],
            used: 0,
            records: 0,
            max_cap,
            counts: [0; 8],
        }
    }

    #[inline(always)]
    fn hash(id: u64) -> usize {
        let mut h = id.wrapping_add(0x9e37_79b9_7f4a_7c15);
        h = (h ^ (h >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        h = (h ^ (h >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        (h ^ (h >> 31)) as usize
    }

    #[inline(always)]
    pub fn route(id: u64, shards_log: u32) -> usize {
        Self::hash(id) & ((1usize << shards_log) - 1)
    }

    #[inline(always)]
    fn place(&mut self, id: u64, bit: u8) {
        let mut p = Self::hash(id) & self.mask;
        loop {
            let prev = self.flags[p];
            if prev == 0 {
                self.keys[p] = id;
                self.used += 1;
                self.flags[p] = bit;
                self.counts[bit as usize] += 1;
                return;
            }
            if self.keys[p] == id {
                self.flags[p] = prev | bit;
                self.counts[prev as usize] -= 1;
                self.counts[(prev | bit) as usize] += 1;
                return;
            }
            p = (p + 1) & self.mask;
        }
    }

    #[cold]
    fn grow(&mut self) -> Result<(), ErrKind> {
        if self.cap >= self.max_cap {
            return Err(ErrKind::Capacity);
        }
        let new_cap = (self.cap * 2).min(self.max_cap);
        let mut nk = vec![0u64; new_cap];
        let mut nf = vec![0u8; new_cap];
        let nm = new_cap - 1;
        let old_k = std::mem::replace(&mut self.keys, Vec::new());
        let old_f = std::mem::replace(&mut self.flags, Vec::new());
        for i in 0..old_f.len() {
            let f = old_f[i];
            if f == 0 {
                continue;
            }
            let id = old_k[i];
            let mut p = Self::hash(id) & nm;
            while nf[p] != 0 {
                p = (p + 1) & nm;
            }
            nk[p] = id;
            nf[p] = f;
        }
        self.cap = new_cap;
        self.mask = nm;
        self.keys = nk;
        self.flags = nf;
        Ok(())
    }

    #[inline(always)]
    pub fn insert(&mut self, id: u64, bit: u8) -> Result<(), ErrKind> {
        if self.used * 4 >= self.cap * 3 {
            self.grow()?;
        }
        self.place(id, bit);
        Ok(())
    }

    /// Export IDs with `(flags & require) == require && (flags & forbid) == 0`
    /// as decimal ASCII + '\n' into `out`. Returns (ids_written, bytes_written).
    pub fn export(&self, require: u8, forbid: u8, skip: u64, limit: u64, out: &mut [u8]) -> (u64, u64) {
        let mut buf = [0u8; 20];
        let mut skipped = 0u64;
        let mut ids = 0u64;
        let mut bytes = 0usize;
        for p in 0..self.cap {
            let f = self.flags[p];
            if f == 0 || (f & require) != require || (f & forbid) != 0 {
                continue;
            }
            if skipped < skip {
                skipped += 1;
                continue;
            }
            if ids >= limit {
                break;
            }
            let mut n = 0;
            let mut v = self.keys[p];
            loop {
                buf[n] = b'0' + (v % 10) as u8;
                n += 1;
                v /= 10;
                if v == 0 {
                    break;
                }
            }
            let need = n + 1;
            if bytes + need > out.len() {
                break;
            }
            for j in (0..n).rev() {
                out[bytes] = buf[j];
                bytes += 1;
            }
            out[bytes] = b'\n';
            bytes += 1;
            ids += 1;
        }
        (ids, bytes as u64)
    }

    /// Export raw u64 IDs matching `(flags & require) == require && (flags & forbid) == 0`
    /// into `out` as little-endian bytes. Returns (ids_written, bytes_written).
    pub fn export_u64(&self, require: u8, forbid: u8, skip: u64, limit: u64, out: &mut [u8]) -> (u64, u64) {
        let mut skipped = 0u64;
        let mut ids = 0u64;
        let mut bytes = 0usize;
        for p in 0..self.cap {
            let f = self.flags[p];
            if f == 0 || (f & require) != require || (f & forbid) != 0 {
                continue;
            }
            if skipped < skip {
                skipped += 1;
                continue;
            }
            if ids >= limit || bytes + 8 > out.len() {
                break;
            }
            out[bytes..bytes + 8].copy_from_slice(&self.keys[p].to_le_bytes());
            bytes += 8;
            ids += 1;
        }
        (ids, bytes as u64)
    }

    pub fn total_bytes(&self) -> usize {
        self.keys.len() * 8 + self.flags.len()
    }

    pub fn flags_at(&self, slot: usize) -> u8 {
        self.flags[slot]
    }

    pub fn key_at(&self, slot: usize) -> u64 {
        self.keys[slot]
    }

    /// Reuse allocated capacity for the next independent partition.
    pub fn clear(&mut self) {
        self.flags.fill(0);
        self.used = 0;
        self.records = 0;
        self.counts = [0; 8];
    }
}

// Key literal; whitespace around the colon is tolerated (X archives vary by export version).
const KEY: &[u8; 11] = b"\"accountId\"";

#[cfg(target_arch = "x86_64")]
#[target_feature(enable = "avx2")]
unsafe fn find_quote_avx2(b: &[u8], mut i: usize) -> usize {
    use core::arch::x86_64::*;
    let needle = _mm256_set1_epi8(b'"' as i8);
    while i + 32 <= b.len() {
        let v = _mm256_loadu_si256(b.as_ptr().add(i) as *const __m256i);
        let mask = _mm256_movemask_epi8(_mm256_cmpeq_epi8(v, needle)) as u32;
        if mask != 0 {
            return i + (mask.trailing_zeros() as usize);
        }
        i += 32;
    }
    usize::MAX
}

#[inline(always)]
fn find_quote(b: &[u8], from: usize) -> usize {
    #[cfg(target_arch = "x86_64")]
    if std::is_x86_feature_detected!("avx2") {
        let p = unsafe { find_quote_avx2(b, from) };
        if p != usize::MAX {
            return p;
        }
        let mut k = from;
        while k < b.len() {
            if b[k] == b'"' {
                return k;
            }
            k += 1;
        }
        return b.len();
    }
    let mut i = from;
    while i + 8 <= b.len() {
        let mut w = u64::from_le_bytes([
            b[i], b[i + 1], b[i + 2], b[i + 3], b[i + 4], b[i + 5], b[i + 6], b[i + 7],
        ]);
        // Zero the high bit of every byte so the subtraction cannot borrow across bytes.
        w &= 0x7f7f_7f7f_7f7f_7f7f;
        let x = w ^ 0x2222_2222_2222_2222;
        let hit = x.wrapping_sub(0x0101_0101_0101_0101) & !x & 0x8080_8080_8080_8080;
        if hit != 0 {
            return i + ((hit.trailing_zeros() as usize) >> 3);
        }
        i += 8;
    }
    while i < b.len() {
        if b[i] == b'"' {
            return i;
        }
        i += 1;
    }
    b.len()
}

pub struct Scanner {
    bit: u8,
    expected_type: u8, // 1 = follower, 2 = following
    started: bool,
    check_end: bool,
    header: Vec<u8>,
    phase: u8, // 0 = key, 1 = colon, 2 = opening quote, 3 = digits
    val: u64,
    digits: u32,
    carry: [u8; 12],
    carry_len: usize,
    abs_offset: u64,   // absolute file offset of the first byte of the next feed()
    accept_from: u64,  // minimum absolute key-start offset to emit (parallel ranges)
    accept_until: u64, // exclusive upper bound for key-start offset
    emitting: bool,    // whether the current digit run belongs to this worker's range
    pub records: u64,
}

impl Scanner {
    pub fn new(bit: u8, expected_type: u8) -> Self {
        Scanner {
            bit,
            expected_type,
            started: false,
            check_end: true,
            header: Vec::with_capacity(96),
            phase: 0,
            val: 0,
            digits: 0,
            carry: [0; 12],
            carry_len: 0,
            abs_offset: 0,
            accept_from: 0,
            accept_until: u64::MAX,
            emitting: true,
            records: 0,
        }
    }

    /// Start in the middle of a file (parallel byte range) without header/footer checks.
    pub fn new_continuation(bit: u8, expected_type: u8) -> Self {
        let mut s = Self::new(bit, expected_type);
        s.started = true;
        s.check_end = false;
        s
    }

    /// Parallel range with absolute offset tracking: bytes outside `[from, until)` are
    /// read only to complete keys straddling the range boundary, never double-counted.
    pub fn new_continuation_at(
        bit: u8,
        expected_type: u8,
        abs_offset: u64,
        from: u64,
        until: u64,
    ) -> Self {
        let mut s = Self::new_continuation(bit, expected_type);
        s.abs_offset = abs_offset;
        s.accept_from = from;
        s.accept_until = until;
        s
    }

    /// Restrict emitted keys to `[from, until)` in absolute file coordinates.
    pub fn set_range(&mut self, from: u64, until: u64) {
        self.accept_from = from;
        self.accept_until = until;
    }

    /// Verify `window.YTD.<type>.part<n> = ` or plain whitespace before `[`.
    fn check_header(&self) -> Result<(), ErrKind> {
        let s = std::str::from_utf8(&self.header).map_err(|_| ErrKind::Format)?;
        let s = s.trim();
        if s.is_empty() {
            return Ok(());
        }
        let rest = s
            .strip_prefix("window.YTD.")
            .ok_or(ErrKind::Format)?;
        let dot = rest.find('.').ok_or(ErrKind::Format)?;
        let (kind, tail) = rest.split_at(dot);
        let want = if self.expected_type == 1 { "follower" } else { "following" };
        if kind != want {
            return Err(ErrKind::Format);
        }
        let part = tail
            .strip_prefix(".part")
            .ok_or(ErrKind::Format)?
            .strip_suffix(" =")
            .ok_or(ErrKind::Format)?
            .trim();
        if part.is_empty() || !part.bytes().all(|c| c.is_ascii_digit()) {
            return Err(ErrKind::Format);
        }
        Ok(())
    }

    pub fn feed<F>(&mut self, sink: &mut F, b: &[u8], is_last: bool) -> Result<(), ErrKind>
    where
        F: FnMut(u64, u8) -> Result<(), ErrKind>,
    {
        let base = self.abs_offset;
        self.abs_offset = base.wrapping_add(b.len() as u64);
        self.feed_at(base, sink, b, is_last)
    }

    fn feed_at<F>(&mut self, base: u64, sink: &mut F, b: &[u8], is_last: bool) -> Result<(), ErrKind>
    where
        F: FnMut(u64, u8) -> Result<(), ErrKind>,
    {
        let mut pos = 0usize;
        if !self.started {
            while pos < b.len() {
                if b[pos] == b'[' {
                    self.check_header()?;
                    self.started = true;
                    pos += 1;
                    break;
                }
                if self.header.len() >= 256 {
                    return Err(ErrKind::Format);
                }
                self.header.push(b[pos]);
                pos += 1;
            }
            if !self.started {
                if is_last {
                    return Err(ErrKind::Format);
                }
                return Ok(());
            }
        }

        let mut phase = self.phase;
        let mut val = self.val;
        let mut digits = self.digits;

        // Detect `"accountId"` straddling the previous chunk boundary.
        if self.carry_len > 0 && phase == 0 {
            let take = 12usize.min(b.len());
            let mut cross = [0u8; 24];
            cross[..self.carry_len].copy_from_slice(&self.carry[..self.carry_len]);
            cross[self.carry_len..self.carry_len + take].copy_from_slice(&b[..take]);
            let total = self.carry_len + take;
            let mut p = 0usize;
            while p < self.carry_len {
                let q = find_quote(&cross[..total], p);
                if q >= self.carry_len {
                    break;
                }
                let mut k = 1;
                while k < KEY.len() && q + k < total && cross[q + k] == KEY[k] {
                    k += 1;
                }
                if k == KEY.len() {
                    phase = 1;
                    let key_abs = base.saturating_sub(self.carry_len as u64).wrapping_add(q as u64);
                    self.emitting = key_abs >= self.accept_from && key_abs < self.accept_until;
                    pos = q + KEY.len() - self.carry_len;
                    break;
                }
                p = q + 1;
            }
        }

        while pos < b.len() {
            match phase {
                0 => {
                    // Jump to the next quote, then try to match `"accountId"`.
                    pos = find_quote(b, pos);
                    if pos >= b.len() {
                        break;
                    }
                    let key_abs = base.wrapping_add(pos as u64);
                    self.emitting = key_abs >= self.accept_from && key_abs < self.accept_until;
                    pos += 1;
                    let mut k = 1;
                    while k < KEY.len() && pos < b.len() && b[pos] == KEY[k] {
                        k += 1;
                        pos += 1;
                    }
                    if k == KEY.len() {
                        // Fast path for the common `"accountId":"` layout.
                        if pos + 2 < b.len() && b[pos] == b':' && b[pos + 1] == b'"' {
                            phase = 3;
                            val = 0;
                            digits = 0;
                            pos += 2;
                        } else {
                            phase = 1;
                        }
                    }
                    // On mismatch, leave the byte unconsumed so it can start a new quote match.
                }
                1 => {
                    let c = b[pos];
                    if c.is_ascii_whitespace() {
                        pos += 1;
                    } else if c == b':' {
                        phase = 2;
                        pos += 1;
                    } else {
                        phase = 0;
                    }
                }
                2 => {
                    let c = b[pos];
                    if c.is_ascii_whitespace() {
                        pos += 1;
                    } else if c == b'"' {
                        phase = 3;
                        val = 0;
                        digits = 0;
                        pos += 1;
                    } else {
                        phase = 0;
                    }
                }
                _ => {
                    let c = b[pos];
                    if c == b'"' {
                        if digits == 0 || digits > 19 {
                            return Err(ErrKind::Format);
                        }
                        if self.emitting {
                            sink(val, self.bit)?;
                            self.records += 1;
                        }
                        phase = 0;
                        val = 0;
                        digits = 0;
                        pos += 1;
                    } else if c.is_ascii_digit() {
                        val = val * 10 + (c - b'0') as u64;
                        digits += 1;
                        if digits > 19 {
                            return Err(ErrKind::Format);
                        }
                        pos += 1;
                    } else {
                        return Err(ErrKind::Format);
                    }
                }
            }
        }

        self.phase = phase;
        self.val = val;
        self.digits = digits;
        if b.len() >= 12 {
            self.carry.copy_from_slice(&b[b.len() - 12..]);
            self.carry_len = 12;
        } else {
            let old = self.carry_len;
            let keep = 12 - b.len();
            let from = old.saturating_sub(keep);
            let copied = old - from;
            self.carry.copy_within(from..old, 0);
            self.carry[copied..copied + b.len()].copy_from_slice(b);
            self.carry_len = copied + b.len();
        }

        if is_last && self.check_end {
            if phase != 0 {
                return Err(ErrKind::Format);
            }
            let mut end = b.len();
            while end > 0 && (b[end - 1].is_ascii_whitespace() || b[end - 1] == b';') {
                end -= 1;
            }
            if end == 0 || b[end - 1] != b']' {
                return Err(ErrKind::Format);
            }
        }
        Ok(())
    }
}
