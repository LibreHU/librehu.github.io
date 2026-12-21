// LibreHU LK patcher for Autochips AC8227L head units (Jancar JCAC10003), in the browser.
// Adapted from LibreHU lkpatch.js for recovery and boot mode only (AGPL-3.0-or-later).
// The file never leaves the computer: it is read with the File API, patched in memory and given back as a download.
(function (root) {
  "use strict";
  var BASE = 0x81E00000, HDR = 0x200, MAGIC = 0x58881688;
  var MARKER = "LibreHU-LK-patch-";
  var CAVE_HEX =
    "ac46f0b46746022628b1384626a12b4b9847f8b9632600200021785004312029fbdb2748274b984778b10268" +
    "8068d30d520284b00097002101914ff400710291002103912049884704b0204b1b681e60012000e00020f0bc" +
    "1d4b184710b51d4b9847044610b100201b4b9847204610bd10b51a4b9847044682b000210091694648f22c00" +
    "164b9847bdf8001002b011f4005f06d00020134b98470c4b1b6863221a60204610bd00bf626f6f746f6e6365" +
    "2d626f6f746c6f61646572000000000000000000000000000000000000000000000000000000000000000000" +
    "00000000000000000000000000004c6962726548552d4c4b2d70617463682d310000";
  var CAVE_BCB = 0x00, CAVE_RTC = 0x5C, CAVE_FAST = 0x70, LIT_BASE = 0xBC, CAVE_ENTRY_INDEX = 90;
  var LITERALS = ["strcmp", "miscstr", "lookup", "write", "bootmode", "bcbret", "reccheck", "recset", "next", "rtcread", "fastset"];

  function hex(s) {
    var b = new Uint8Array(s.length / 2);
    for (var i = 0; i < b.length; i++) b[i] = parseInt(s.substr(i * 2, 2), 16);
    return b;
  }
  function h32(v) { return "0x" + (v >>> 0).toString(16); }
  function PatchError(en, fr) { this.en = en; this.fr = fr || en; }
  function fail(en, fr) { throw new PatchError(en, fr); }
  function sext(v, bits) { return v & (1 << (bits - 1)) ? v - (1 << bits) : v; }
  function ascii(s) { var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }

  function LK(data) {
    if (data.length < HDR + 0x1000) fail("file too small for an LK image", "fichier trop petit pour un LK");
    var dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    var size = dv.getUint32(4, true), name = "";
    for (var i = 8; i < 40 && data[i]; i++) name += String.fromCharCode(data[i]);
    if (dv.getUint32(0, true) !== MAGIC || name !== "lk")
      fail("not a MediaTek LK image", "ce n'est pas une image LK MediaTek");
    if (HDR + size > data.length) fail("LK header size is larger than the file", "taille de l'en-tête LK plus grande que le fichier");
    this.data = new Uint8Array(data);          // copy: the input stays untouched
    this.size = size;
    this.img = this.data.subarray(HDR, HDR + size);
    this.end = BASE + size;
    this.edits = [];
  }
  var P = LK.prototype;
  P.off = function (va) {
    if (va < BASE || va >= this.end) fail("address " + h32(va) + " outside the image", "adresse " + h32(va) + " hors de l'image");
    return va - BASE;
  };
  P.u16 = function (va) { var o = this.off(va); return this.img[o] | (this.img[o + 1] << 8); };
  P.u32 = function (va) { var o = this.off(va); return (this.img[o] | (this.img[o + 1] << 8) | (this.img[o + 2] << 16) | (this.img[o + 3] << 24)) >>> 0; };
  P.word = function (o) { var m = this.img; return (m[o] | (m[o + 1] << 8) | (m[o + 2] << 16) | (m[o + 3] << 24)) >>> 0; };
  P.bytesAt = function (va, n) { var o = this.off(va); return this.img.slice(o, o + n); };
  P.eq = function (va, arr) { var b = this.bytesAt(va, arr.length); for (var i = 0; i < arr.length; i++) if (b[i] !== arr[i]) return false; return true; };
  P.findAll = function (pattern, start, end) {
    var toks = pattern.split(" "), fixed = [], out = [], n = toks.length, img = this.img;
    for (var i = 0; i < n; i++) if (toks[i] !== "??") fixed.push([i, parseInt(toks[i], 16)]);
    var lo = start ? this.off(start) : 0, hi = (end ? this.off(end) : img.length) - n;
    for (var s = lo; s <= hi; s++) {
      var ok = true;
      for (var k = 0; k < fixed.length; k++) if (img[s + fixed[k][0]] !== fixed[k][1]) { ok = false; break; }
      if (ok) out.push(BASE + s);
    }
    return out;
  };
  P.findOne = function (pattern, what, start, end) {
    var h = this.findAll(pattern, start, end);
    if (h.length !== 1) fail(what + ": expected 1 match, found " + h.length);
    return h[0];
  };
  P.isBL = function (va) { var a = this.u16(va), b = this.u16(va + 2); return (a & 0xF800) === 0xF000 && (b & 0xD000) === 0xD000; };
  P.isBW = function (va) { var a = this.u16(va), b = this.u16(va + 2); return (a & 0xF800) === 0xF000 && (b & 0xD000) === 0x9000; };
  P.t32Target = function (va) {
    var h1 = this.u16(va), h2 = this.u16(va + 2), s = (h1 >> 10) & 1, j1 = (h2 >> 13) & 1, j2 = (h2 >> 11) & 1;
    var i1 = 1 - (j1 ^ s), i2 = 1 - (j2 ^ s);
    var imm = s * 0x1000000 + i1 * 0x800000 + i2 * 0x400000 + (h1 & 0x3FF) * 0x1000 + (h2 & 0x7FF) * 2;
    return va + 4 + (imm >= 0x1000000 ? imm - 0x2000000 : imm);
  };
  P.blTarget = function (va) { if (!this.isBL(va)) fail("no BL at " + h32(va)); return this.t32Target(va); };
  function encT32(va, target, link) {
    var off = target - (va + 4);
    if (off & 1 || off < -0x1000000 || off >= 0x1000000) fail("branch out of range");
    var imm = off & 0x1FFFFFF, s = (imm >> 24) & 1, i1 = (imm >> 23) & 1, i2 = (imm >> 22) & 1;
    var j1 = 1 - (i1 ^ s), j2 = 1 - (i2 ^ s);
    var h1 = 0xF000 | (s << 10) | ((imm >> 12) & 0x3FF);
    var h2 = (link ? 0xD000 : 0x9000) | (j1 << 13) | (j2 << 11) | ((imm >> 1) & 0x7FF);
    return new Uint8Array([h1 & 0xFF, h1 >> 8, h2 & 0xFF, h2 >> 8]);
  }
  P.b16Target = function (va) {
    var h = this.u16(va);
    if ((h & 0xF800) === 0xE000) return va + 4 + sext((h & 0x7FF) << 1, 12);
    if ((h & 0xF000) === 0xD000 && ((h >> 8) & 0xF) < 0xE) return va + 4 + sext((h & 0xFF) << 1, 9);
    return null;
  };
  function encB16(va, h, target) {
    var off = target - (va + 4), v;
    if ((h & 0xF800) === 0xE000) {
      if (off & 1 || off < -2048 || off >= 2048) fail("short branch out of range");
      v = 0xE000 | ((off >> 1) & 0x7FF);
    } else {
      if (off & 1 || off < -256 || off >= 256) fail("conditional branch out of range");
      v = (h & 0xFF00) | ((off >> 1) & 0xFF);
    }
    return new Uint8Array([v & 0xFF, v >> 8]);
  }
  P.funcEnd = function (va, limit) {
    limit = limit || 0x400;
    for (var a = va + 2; a < va + limit; a += 2) {
      var h = this.u16(a);
      if ((h & 0xFF00) === 0xB500 || (h === 0xE92D && (this.u16(a + 2) & 0x4000))) return a;
    }
    return va + limit;
  };
  P.funcStart = function (va, limit) {
    limit = limit || 0x400;
    for (var a = va - 2; a > va - limit; a -= 2) {
      var h = this.u16(a);
      if ((h & 0xFF00) === 0xB500) return a;
      if (h === 0xE92D && (this.u16(a + 2) & 0x4000)) return a;
    }
    fail("function start not found before " + h32(va));
  };
  P.stringVA = function (s, exact) {
    var needle = ascii(exact === false ? s : s + "\0"), img = this.img, out = [];
    for (var o = 0; o + needle.length <= img.length; o++) {
      if (img[o] !== needle[0]) continue;
      var ok = true;
      for (var k = 1; k < needle.length; k++) if (img[o + k] !== needle[k]) { ok = false; break; }
      if (ok && (o === 0 || img[o - 1] === 0)) out.push(BASE + o);
    }
    if (out.length !== 1) fail("string " + JSON.stringify(s) + ": expected 1, found " + out.length);
    return out[0];
  };
  // Literal address of a Thumb "ldr rX, [pc, #imm]" at [ldr]: unsigned, the image is above 0x80000000 and "& ~3"
  // alone gives a negative number there (a literal past the end then passed the "lit + 4 <= end" test).
  function litAddr(ldr, g) { return (((ldr + 4) & ~3) >>> 0) + (g & 0xFF) * 4; }
  P.pcValue = function (ldr, add) {
    return (this.u32(litAddr(ldr, this.u16(ldr))) + add + 4) >>> 0;
  };
  P.pcRefs = function (target) {
    var out = [], img = this.img;
    for (var o = 0; o + 1 < img.length; o += 2) {
      var h = img[o] | (img[o + 1] << 8);
      if ((h & 0xFF78) !== 0x4478) continue;
      var add = BASE + o, rd = h & 7;
      for (var k = 1; k < 13; k++) {
        var a = add - 2 * k;
        if (a < BASE) break;
        var g = this.u16(a);
        if ((g & 0xF800) === 0x4800 && ((g >> 8) & 7) === rd) {
          var lit = litAddr(a, g);
          if (lit + 4 <= this.end && ((this.u32(lit) + add + 4) >>> 0) === target) out.push([a, add]);
          break;
        }
      }
    }
    return out;
  };
  P.pcPairs = function (start, end) {
    var out = [];
    for (var add = start; add < end; add += 2) {
      var h = this.u16(add);
      if ((h & 0xFF78) !== 0x4478) continue;
      for (var k = 1; k < 13; k++) {
        var a = add - 2 * k, g = this.u16(a);
        if ((g & 0xF800) === 0x4800 && ((g >> 8) & 7) === (h & 7)) { out.push([a, add, this.pcValue(a, add)]); break; }
      }
    }
    return out;
  };
  P.cstrIs = function (va, s) {
    if (va < BASE || va + s.length + 1 > this.end) return false;
    return this.eq(va, ascii(s + "\0"));
  };
  P.refOne = function (s, what) {
    var r = this.pcRefs(this.stringVA(s));
    if (r.length !== 1) fail(what + ": expected 1 reference, found " + r.length);
    return r[0];
  };
  P.edit = function (va, nw, en, fr) {
    for (var i = 0; i < this.edits.length; i++) {
      var e = this.edits[i];
      if (e.va < va + nw.length && va < e.va + e.bytes.length) fail("overlapping edits at " + h32(va));
    }
    this.edits.push({ va: va, bytes: nw, en: en, fr: fr });
  };
  P.apply = function () {
    for (var i = 0; i < this.edits.length; i++) {
      var e = this.edits[i];
      this.data.set(e.bytes, HDR + this.off(e.va));
    }
  };

  // ---- patch sites (see lkpatch.py) --------------------------------------------------------------------------------
  function bootModeSelect(lk) {
    var refs = lk.pcRefs(lk.stringVA("close Check RTC to know if system want to reboot to Fastboot", false));
    if (refs.length !== 1) fail("boot mode selection: expected 1 reference, found " + refs.length);
    var add = refs[0][1];
    var p = lk.findOne("?? ?? ?? ?? ?? ?? ?? ?? ?? b1 ?? 4b 02 22 7b 44 1b 68 1a 60 08 bd 08 bd ?? ?? ?? ?? 00 28 ?? d1 bd e8 08 40 ?? ?? ?? ??",
      "boot mode selection tail", add, add + 0x60);
    var rtc = p + 4, counter = p + 0x18, tail = p + 0x24;
    if (!(lk.isBL(p) && lk.isBL(rtc) && lk.isBL(counter) && lk.isBW(tail))) fail("boot mode selection: unexpected instructions");
    return { rtcCall: rtc, reccheck: lk.blTarget(rtc), counterCall: counter, tail: tail, next: lk.t32Target(tail), bootmodeGot: lk.pcValue(p + 10, p + 14) };
  }
  function bcbCheck(lk) {
    var add = lk.refOne("boot-recovery", "MISC command check")[1];
    if ((lk.u16(add - 4) & 0xF800) !== 0x4800) fail("MISC command check: unexpected code");
    var mov = lk.u16(add - 2);
    if ((mov & 0xFF87) !== 0x4600) fail("MISC command check: buffer register not found");
    var strcmp = add + 2, det = add + 6, h = lk.u16(det);
    if (!lk.isBL(strcmp) || (h & 0xFD00) !== 0xB900 || (h & 7) !== 0) fail("MISC command check: strcmp / cbnz not found");
    if (!lk.eq(det + 4, hex("02220120")) || !lk.eq(det + 10, hex("1b681a60"))) fail("MISC command check: recovery mode store not found");
    if (lk.u16(det + 8) !== 0x447B) fail("MISC command check: boot mode pointer not found");
    var ret = det + 14, t = lk.b16Target(ret);
    if (t !== null && (lk.u16(ret) & 0xF800) === 0xE000) ret = t;
    return { detour: det, bufreg: (mov >> 3) & 0xF, strcmp: lk.blTarget(strcmp), bootmodeGot: lk.pcValue(det + 2, det + 8), bcbret: ret };
  }
  function miscIO(lk) {
    var refs = lk.pcRefs(lk.stringVA("[mboot_recovery_load_misc]: misc_addr is", false));
    if (refs.length !== 1) fail("MISC loader: expected 1 reference, found " + refs.length);
    var add = refs[0][1];
    refs = lk.pcPairs(add + 2, add + 0x20).filter(function (r) { return lk.cstrIs(r[2], "MISC"); });
    if (refs.length !== 1 || !lk.isBW(refs[0][1] + 2)) fail("MISC loader: partition name / load call not found");
    var load = lk.t32Target(refs[0][1] + 2), calls = [];
    for (var a = load; a < load + 0x20; a += 2) if (lk.isBL(a)) calls.push(a);
    if (calls.length < 2 || lk.u16(calls[1] - 2) !== 0x4620) fail("MISC loader: device / partition lookup not found");
    var devget = lk.blTarget(calls[0]), lookup = lk.blTarget(calls[1]);
    var w = lk.findOne("f0 b5 83 b0 0a 9c 05 46 16 46 1f 46 ?? ?? ?? ?? 01 95 32 46 00 94 3b 46 08 99 44 69 a0 47 c1 17 03 b0 f0 bd", "eMMC write helper");
    if (lk.blTarget(w + 12) !== devget) fail("eMMC write helper: wrong block device");
    return { miscstr: refs[0][2], lookup: lookup, write: w };
  }
  function rtcFuncs(lk, reccheck) {
    function setter(bit, what) {
      var hits = lk.findAll("48 f2 2c 00 ?? ?? ?? ?? bd f8 ?? 10 01 ?? 08 bf " + bit + " 04 d0").filter(function (h) { return lk.isBL(h + 4); });
      if (hits.length !== 1) fail(what + ": expected 1, found " + hits.length);
      return [lk.funcStart(hits[0], 0x30), lk.blTarget(hits[0] + 4)];
    }
    var rs = setter("41 f0 10 01", "RTC recovery flag setter"), fs = setter("41 f4 00 51", "RTC fastboot flag setter");
    var p = lk.findOne("48 f2 2c 00", "RTC recovery flag check", reccheck, reccheck + 0x20), calls = [];
    for (var a = p + 4; a < p + 0x14; a += 2) if (lk.isBL(a)) calls.push(a);
    if (!calls.length || rs[1] !== fs[1] || rs[1] !== lk.blTarget(calls[0])) fail("RTC read function mismatch");
    if (!lk.findAll("00 f0 30 00 a0 f1 10 00", reccheck, reccheck + 0x40).length) fail("RTC recovery flag check: unexpected code");
    return { recset: rs[0], fastset: fs[0], rtcread: rs[1] };
  }
  function cavePlace(lk) {
    var img = lk.img, found = [], pre = ascii("preloader\0");
    for (var o = 0; o + pre.length <= img.length; o++) {
      var ok = true;
      for (var k = 0; k < pre.length; k++) if (img[o + k] !== pre[k]) { ok = false; break; }
      if (!ok) continue;
      var n = 0;
      while (n < 128 && img[o + n * 0x50] !== 0) n++;
      var end = o + 128 * 0x50;
      if (n >= 20 && n < CAVE_ENTRY_INDEX - 8 && end <= img.length) {
        var zero = true;
        for (var z = o + n * 0x50; z < end; z++) if (img[z]) { zero = false; break; }
        if (zero) {
          var addr = (BASE + o) >>> 0, ref = false;
          for (var j = 0; j + 4 <= img.length; j++) if (lk.word(j) === addr) { ref = true; break; }
          if (ref) found.push([o, n]);
        }
      }
    }
    if (found.length !== 1) fail("partition name table: expected 1, found " + found.length);
    var lo = BASE + found[0][0] + found[0][1] * 0x50, hi = BASE + found[0][0] + 128 * 0x50;
    for (var q = 0; q + 4 <= img.length; q += 2) { var v = lk.word(q); if (v >= lo && v < hi) fail("partition name table: its free tail is referenced"); }
    var cave = ((BASE + found[0][0] + CAVE_ENTRY_INDEX * 0x50 + 15) & ~15) >>> 0;
    if (cave + CAVE_HEX.length / 2 > hi) fail("partition name table: no room for the added code");
    return cave;
  }

  function patch(lk) {
    var txt = ""; for (var i = 0; i < lk.img.length; i++) if (lk.img[i] === 0x4c && String.fromCharCode.apply(null, lk.img.subarray(i, i + MARKER.length)) === MARKER) txt = MARKER;
    if (txt) fail("this LK is already patched (use the stock LK from your backup)", "ce LK est déjà patché (prendre le LK d'origine de la sauvegarde)");
    var bms = bootModeSelect(lk), bcb = bcbCheck(lk);
    if (bms.bootmodeGot !== bcb.bootmodeGot) fail("two different boot mode variables");
    var io = miscIO(lk), rtc = rtcFuncs(lk, bms.reccheck), cave = cavePlace(lk);
    var code = hex(CAVE_HEX), dv = new DataView(code.buffer);
    dv.setUint16(CAVE_BCB, 0x4684 | (bcb.bufreg << 3), true);
    var lits = { strcmp: bcb.strcmp | 1, miscstr: io.miscstr, lookup: io.lookup | 1, write: io.write | 1, bootmode: bcb.bootmodeGot,
      bcbret: bcb.bcbret | 1, reccheck: bms.reccheck | 1, recset: rtc.recset | 1, next: bms.next | 1, rtcread: rtc.rtcread | 1, fastset: rtc.fastset | 1 };
    LITERALS.forEach(function (k, i) { dv.setUint32(LIT_BASE + 4 * i, lits[k] >>> 0, true); });
    lk.edit(cave, code, "added code (one-shot MISC command, RTC flags, fastboot)", "code ajouté (commande MISC à usage unique, drapeaux RTC, fastboot)");
    lk.edit(bcb.detour, encT32(bcb.detour, cave + CAVE_BCB, false), "MISC: \"bootonce-bootloader\" opens fastboot, command cleared once read",
      "MISC : « bootonce-bootloader » ouvre fastboot, commande effacée une fois lue");
    lk.edit(bms.rtcCall, encT32(bms.rtcCall, cave + CAVE_RTC, true), "\"reboot recovery\" flag cleared once read", "drapeau « reboot recovery » effacé une fois lu");
    lk.edit(bms.counterCall, hex("002000bf"), "MetaZone boot counter off", "compteur de démarrages MetaZone coupé");
    lk.edit(bms.tail, encT32(bms.tail, cave + CAVE_FAST, false), "\"reboot bootloader\" opens fastboot (once)", "« reboot bootloader » ouvre fastboot (une fois)");
    lk.edits.sort(function (a, b) { return a.va - b.va; });
    return { cave: cave, size: lk.size };
  }

  root.LKPatch = {LK, patch};
})(globalThis);
