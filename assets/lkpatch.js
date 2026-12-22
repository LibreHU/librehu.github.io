// LibreHU LK patcher for Autochips AC8227L (Jancar JCAC10003, JCAC10S08) and AC8257 (UJC201) head units, in the browser.
// Same logic and same output as tools/lkpatch/lkpatch.py of android_device_alps_8227l_demo (AGPL-3.0-or-later).
// The file never leaves the computer: it is read with the File API, patched in memory and given back as a download.
(function (root) {
  "use strict";
  // SoC -> LK load address. The SoC is found by the name of its platform source file, present in every LK.
  var SOCS = { ac8227l: 0x81E00000, ac8257: 0x48000000 };
  var HDR = 0x200, MAGIC = 0x58881688;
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
  // Code of --logo-wait (logo.S), placed after CAVE.
  var LOGO_HEX =
    "f0b585b00446284b98474ff01045d5f8045905f58065002607ee3e5fbff34f8faf6840f29a239f4207d0b6f5" +
    "fa6f04d20a201e4b98470a36eee71d481d4b9847b0f5407f1fd80021002240f29a239f4205d147f20003c1f2" +
    "0043d96a1a6c0291039245f22053c1f200031b88c3f3c023019300963b4605a2c82120460e4fb8472046094b" +
    "984705b0f0bd00bf6c6962726568752e6c6f676f3d25782c25642c25642c25782c2578000000000000000000" +
    "000000000000000000000000";
  var LOGO_LITERALS = ["append", "mdelay", "cmdline", "strlen", "snprintf"], LOGO_LIT_BASE = 0xA8;
  var NOTE_8257 = "note    AC8257: experimental, no patched LK of this SoC has started on a unit yet. The LK partition also holds " +
    "a certificate with the hash of the stock LK: a unit with secure boot on would refuse this file. Write LK " +
    "only, leave LK2 as it is, and keep SP Flash Tool and your stock LK ready.";

  function hex(s) {
    var b = new Uint8Array(s.length / 2);
    for (var i = 0; i < b.length; i++) b[i] = parseInt(s.substr(i * 2, 2), 16);
    return b;
  }
  function h32(v) { return "0x" + (v >>> 0).toString(16); }
  function hx(v, width) { var s = v.toString(16); while (s.length < width - 2) s = "0" + s; return "0x" + s; }   // Python {v:#0<width>x}
  function pyrepr(s) { return "b'" + s.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n") + "'"; }   // messages as lkpatch.py prints them
  function PatchError(en, fr) { this.en = en; this.fr = fr || en; }
  function fail(en, fr) { throw new PatchError(en, fr); }
  function sext(v, bits) { return v & (1 << (bits - 1)) ? v - (1 << bits) : v; }
  function ascii(s) { var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }

  function indexOf(img, needle, from) {
    for (var o = img.indexOf(needle[0], from); o >= 0 && o + needle.length <= img.length; o = img.indexOf(needle[0], o + 1)) {
      var k = 1;
      while (k < needle.length && img[o + k] === needle[k]) k++;
      if (k === needle.length) return o;
    }
    return -1;
  }

  function LK(data) {
    if (data.length < HDR + 0x1000) fail("file too small for an LK image", "fichier trop petit pour un LK");
    var dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    var size = dv.getUint32(4, true), name = "";
    for (var i = 8; i < 40 && data[i]; i++) name += String.fromCharCode(data[i]);
    if (dv.getUint32(0, true) !== MAGIC || name !== "lk")
      fail("not a MediaTek LK image (header magic 0x58881688, name \"lk\" expected)", "ce n'est pas une image LK MediaTek (en-tête 0x58881688, nom « lk » attendus)");
    if (HDR + size > data.length) fail("LK header size is larger than the file", "taille de l'en-tête LK plus grande que le fichier");
    this.data = new Uint8Array(data);          // copy: the input stays untouched
    this.size = size;
    this.img = this.data.subarray(HDR, HDR + size);
    var img = this.img, socs = Object.keys(SOCS).filter(function (k) { return indexOf(img, ascii(k + "/platform.c"), 0) >= 0; });
    if (socs.length !== 1) fail("not the LK of an AC8227L or an AC8257", "ce n'est pas le LK d'un AC8227L ou d'un AC8257");
    this.soc = socs[0];
    this.base = SOCS[this.soc];
    this.end = this.base + size;
    this.edits = [];
  }
  var P = LK.prototype;
  P.off = function (va) {
    if (va < this.base || va >= this.end) fail("address " + h32(va) + " outside the image", "adresse " + h32(va) + " hors de l'image");
    return va - this.base;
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
      if (ok) out.push(this.base + s);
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
    if (off & 1 || off < -0x1000000 || off >= 0x1000000) fail("branch " + h32(va) + " -> " + h32(target) + " out of range");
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
      if (ok && (o === 0 || img[o - 1] === 0)) out.push(this.base + o);
    }
    if (out.length !== 1) fail("string " + pyrepr(s) + ": expected 1, found " + out.length);
    return out[0];
  };
  // literal address of 'ldr rX, [pc, #imm]' (unsigned: '&' gives a signed 32-bit number above 0x80000000)
  function litAddr(ldr, g) { return (((ldr + 4) & ~3) >>> 0) + (g & 0xFF) * 4; }
  P.pcValue = function (ldr, add) {
    return (this.u32(litAddr(ldr, this.u16(ldr))) + add + 4) >>> 0;
  };
  P.pcRefs = function (target) {
    var out = [], img = this.img;
    for (var o = 0; o + 1 < img.length; o += 2) {
      var h = img[o] | (img[o + 1] << 8);
      if ((h & 0xFF78) !== 0x4478) continue;
      var add = this.base + o, rd = h & 7;
      for (var k = 1; k < 13; k++) {
        var a = add - 2 * k;
        if (a < this.base) break;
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
    if (va < this.base || va + s.length + 1 > this.end) return false;
    return this.eq(va, ascii(s + "\0"));
  };
  P.refOne = function (s, what) {
    var r = this.pcRefs(this.stringVA(s));
    if (r.length !== 1) fail(what + ": expected 1 reference to " + pyrepr(s) + ", found " + r.length);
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
  function keyLoop(lk, label, what, en, fr) {
    var ldr = lk.refOne(label, what)[0], cands = [];
    for (var a = ldr - 2; a > ldr - 0x40; a -= 2)
      if ((lk.u16(a) & 0xF800) === 0xE000) { var t = lk.b16Target(a); if (a < t && t < ldr) cands.push(a); }
    if (cands.length !== 1) fail(what + ": key wait loop not found (" + cands.length + " candidates)");
    var b = cands[0], loop = lk.b16Target(b), call = false;
    for (var x = loop; x < ldr - 2; x += 2) if (lk.isBL(x)) call = true;
    if (!call) fail(what + ": no key read call in the wait loop");
    lk.edit(b, encB16(b, lk.u16(b), ldr), en, fr);
    return ldr;
  }
  function noErase(lk, flow, what, en, fr) {
    var refs = lk.pcPairs(flow, lk.funcEnd(flow)).filter(function (r) { return lk.cstrIs(r[2], "userdata"); });
    var calls = refs.map(function (r) { return r[1] + 2; }).filter(function (a) { return lk.isBL(a); });
    if (calls.length !== 1) fail(what + ": userdata erase call not found (" + calls.length + " candidates)");
    lk.edit(calls[0], hex("002000bf"), en, fr);
    return lk.blTarget(calls[0]);
  }
  function orange(lk) {
    var ldr = lk.refOne("Orange State\n\n", "orange state screen")[0], screen = lk.funcStart(ldr);
    var bws = lk.findAll("bd e8 08 40 ?? ?? ?? ??").filter(function (a) { return lk.isBW(a + 4) && lk.t32Target(a + 4) === screen; });
    if (bws.length !== 1) fail("orange state screen: caller not found (" + bws.length + ")");
    var pop = bws[0];
    if (!lk.eq(pop - 4, hex("002008bd"))) fail("orange state screen: no \"return 0\" before the call");
    var beqs = [];
    for (var a = pop - 2; a > pop - 0x24; a -= 2)
      if ((lk.u16(a) & 0xFF00) === 0xD000 && lk.b16Target(a) === pop) beqs.push(a);
    if (beqs.length !== 1) fail("orange state screen: state test not found");
    lk.edit(beqs[0], encB16(beqs[0], lk.u16(beqs[0]), pop - 4), "skip the 5 s Orange State screen", "écran « Orange State » de 5 s sauté");
  }
  function bootModeSelect(lk) {
    var refs = lk.pcRefs(lk.stringVA("close Check RTC to know if system want to reboot to Fastboot", false));
    if (refs.length !== 1) fail("boot mode selection: expected 1 reference, found " + refs.length);
    var add = refs[0][1];
    var head = "?? ?? ?? ?? ?? ?? ?? ?? ?? b1 ?? 4b 02 22 7b 44 1b 68 1a 60 08 bd 08 bd ";
    // V1.1.21R7 / V1.1.80R6: the MetaZone boot counter (INTO_RECOVERY_COUNT) can still send to recovery.
    // Older LKs (JCAC10S08 "CMLPLAY 9010A", 2020) have no counter: the RTC check is followed by the tail.
    var withCounter = lk.findAll(head + "?? ?? ?? ?? 00 28 ?? d1 bd e8 08 40 ?? ?? ?? ??", add, add + 0x60);
    var without = lk.findAll(head + "bd e8 08 40 ?? ?? ?? ??", add, add + 0x60);
    if (withCounter.length + without.length !== 1)
      fail("boot mode selection tail: expected 1 match, found " + (withCounter.length + without.length));
    var p, counter, tail;
    if (withCounter.length) { p = withCounter[0]; counter = p + 0x18; tail = p + 0x24; }
    else { p = without[0]; counter = null; tail = p + 0x1C; }
    var rtc = p + 4;
    if (!(lk.isBL(p) && lk.isBL(rtc) && (counter === null || lk.isBL(counter)) && lk.isBW(tail))) fail("boot mode selection: unexpected instructions");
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
  // --logo-wait: the call of boot_linux that adds "bootprof.lk_t=NNN" to the kernel command line, and the functions the
  // added code needs (see lkpatch.py and logo.S)
  function logoWait(lk) {
    var ready = lk.findOne("4f f4 80 60 08 b5 0c 21 c9 f2 00 00 ?? ?? ?? ?? ?? 4b 40 f2 9a 21", "boot logo state check");
    var waits = lk.findAll("32 20 ?? ?? ?? ?? ?? ?? ?? ??").filter(function (a) {
      return lk.isBL(a + 2) && lk.isBL(a + 6) && lk.blTarget(a + 6) === ready;
    });
    if (waits.length !== 1) fail("boot logo wait: expected 1, found " + waits.length);
    var text = lk.stringVA("bootprof.lk_t="), sites = [];
    lk.findAll("7b 44").forEach(function (add) {                                   // add r3, pc
      if (add & 1) return;
      for (var ldr = add - 4; ldr > Math.max(add - 0x18, lk.base); ldr -= 2)       // ldr.w r3, [pc, #imm12]
        if (lk.u16(ldr) === 0xF8DF && lk.u16(ldr + 2) >> 12 === 3) {
          var lit = (((ldr + 4) & ~3) >>> 0) + (lk.u16(ldr + 2) & 0xFFF);
          if (lit + 4 <= lk.end && ((lk.u32(lit) + add + 4) >>> 0) === text) sites.push(add);
          break;
        }
    });
    if (sites.length !== 1) fail("kernel command line \"bootprof.lk_t=\": expected 1, found " + sites.length);
    // movs r1, #0xc8 (size of the buffer) ; bl snprintf ; mov r0, <buffer> ; bl append
    var seq = lk.findAll("c8 21 ?? ?? ?? ?? ?? 46 ?? ?? ?? ??", sites[0] + 2, sites[0] + 0x12);
    if (seq.length !== 1 || !(lk.isBL(seq[0] + 2) && lk.isBL(seq[0] + 8)) || (lk.u16(seq[0] + 6) & 0xFF87) !== 0x4600)
      fail("kernel command line \"bootprof.lk_t=\": unexpected code");
    var call = seq[0] + 8, append = lk.blTarget(call), calls = [];
    var pairs = lk.pcPairs(append, append + 0x12).filter(function (r) { return r[2] >= lk.base && r[2] < lk.end - 8; });
    for (var a = append; a < append + 0x14; a += 2) if (lk.isBL(a)) calls.push(a);
    if (pairs.length !== 1 || !lk.eq(pairs[0][2], ascii("console=")) || !calls.length
        || !lk.findAll("c0 f5 80 65", append, append + 0x20).length)                // rsb r5, r0, #0x400
      fail("kernel command line append: unexpected code");
    return { call: call, append: append | 1, mdelay: lk.blTarget(waits[0] + 2) | 1, cmdline: pairs[0][2],
      strlen: lk.blTarget(calls[0]) | 1, snprintf: lk.blTarget(seq[0] + 2) | 1 };
  }
  // AC8257: "if (counter > 4) look for an update; else counter + 1" becomes a jump to what follows
  function bootCounter(lk) {
    var add = lk.refOne("INTO_RECOVERY_COUNT_INDEX = %d\n", "boot counter")[1], p = add + 6;
    if (!lk.isBL(add + 2) || (lk.u16(p) & 0xFF00) !== 0x9B00 || lk.u16(p + 2) !== 0x2B04) fail("boot counter: unexpected code");
    var b = p + 4, h = lk.u16(b), inc;
    if ((h & 0xFF00) === 0xDC00) inc = b + 2;                                       // bgt
    else if ((h & 0xFBC0) === 0xF300 && (lk.u16(b + 2) & 0xD000) === 0x8000) inc = b + 4;   // bgt.w
    else fail("boot counter: test not found");
    // adds r3, #1 ; write entry 0x101a2 ; flush
    lk.findOne("01 33 4f f4 d1 70 19 46 c0 f2 01 00 ?? 93 ?? ?? ?? ?? 01 20 ?? ?? ?? ??", "boot counter", inc, inc + 24);
    if (!(lk.isBL(inc + 14) && lk.isBL(inc + 20))) fail("boot counter: unexpected code");
    lk.edit(b, inc === b + 2 ? encB16(b, 0xE000, inc + 24) : encT32(b, inc + 24, false),
      "MetaZone boot counter off (no jac.upd search after 5 boots)", "compteur de démarrages MetaZone coupé (plus de recherche de jac.upd après 5 démarrages)");
  }

  function cavePlace(lk, need) {
    var img = lk.img, found = [], pre = ascii("preloader\0");
    for (var o = 0; o + pre.length <= img.length; o++) {
      var ok = true;
      for (var k = 0; k < pre.length; k++) if (img[o + k] !== pre[k]) { ok = false; break; }
      if (!ok) continue;
      var n = 0;
      while (n < 128 && o + n * 0x50 < img.length && img[o + n * 0x50] !== 0) n++;
      var end = o + 128 * 0x50;
      if (n >= 20 && n < CAVE_ENTRY_INDEX - 8 && end <= img.length) {
        var zero = true;
        for (var z = o + n * 0x50; z < end; z++) if (img[z]) { zero = false; break; }
        if (zero) {
          var addr = (lk.base + o) >>> 0, ref = false;
          for (var j = 0; j + 4 <= img.length; j++) if (lk.word(j) === addr) { ref = true; break; }
          if (ref) found.push([o, n]);
        }
      }
    }
    if (found.length !== 1) fail("partition name table: expected 1, found " + found.length);
    var lo = lk.base + found[0][0] + found[0][1] * 0x50, hi = lk.base + found[0][0] + 128 * 0x50;
    for (var q = 0; q + 4 <= img.length; q += 2) { var v = lk.word(q); if (v >= lo && v < hi) fail("partition name table: its free tail is referenced"); }
    var cave = ((lk.base + found[0][0] + CAVE_ENTRY_INDEX * 0x50 + 15) & ~15) >>> 0;
    if (cave + need > hi) fail("partition name table: no room for the added code");
    return cave;
  }

  // o: { keepOrange: --keep-orange, keepCounter: --keep-counter, logoWait: --logo-wait }
  function patch(lk, o) {
    o = o || {};
    var txt = ""; for (var i = 0; i < lk.img.length; i++) if (lk.img[i] === 0x4c && String.fromCharCode.apply(null, lk.img.subarray(i, i + MARKER.length)) === MARKER) txt = MARKER;
    if (txt) fail("this LK is already patched by lkpatch.py (use the stock LK from your backup)", "ce LK est déjà patché par lkpatch (prendre le LK d'origine de la sauvegarde)");
    if (o.logoWait && lk.soc !== "ac8227l")
      fail("--logo-wait is for the AC8227L only (the AC8257 LK draws the boot logo itself)",
        "l'attente du logo ne sert que sur l'AC8227L (le LK de l'AC8257 dessine le logo lui-même)");
    var unlock = keyLoop(lk, "Start unlock flow\n", "unlock", "unlock: confirm without volume keys", "déverrouillage : confirmé sans les touches volume");
    var lock = keyLoop(lk, "Start lock flow\n", "lock", "lock: confirm without volume keys", "verrouillage : confirmé sans les touches volume");
    var e1 = noErase(lk, unlock, "unlock", "unlock: keep userdata", "déverrouillage : données gardées");
    var e2 = noErase(lk, lock, "lock", "lock: keep userdata", "verrouillage : données gardées");
    if (e1 !== e2) fail("unlock and lock erase different functions");
    if (lk.soc === "ac8257") {
      if (!o.keepCounter) bootCounter(lk);
      lk.edits.sort(function (a, b) { return a.va - b.va; });
      return { cave: null, size: lk.size };
    }
    if (!o.keepOrange) orange(lk);
    var bms = bootModeSelect(lk), bcb = bcbCheck(lk);
    if (bms.bootmodeGot !== bcb.bootmodeGot) fail("two different boot mode variables");
    var io = miscIO(lk), rtc = rtcFuncs(lk, bms.reccheck);
    var wait = o.logoWait ? logoWait(lk) : null, logoOff = (CAVE_HEX.length / 2 + 15) & ~15;
    var cave = cavePlace(lk, wait ? logoOff + LOGO_HEX.length / 2 : CAVE_HEX.length / 2);
    var code = hex(CAVE_HEX), dv = new DataView(code.buffer);
    dv.setUint16(CAVE_BCB, 0x4684 | (bcb.bufreg << 3), true);
    var lits = { strcmp: bcb.strcmp | 1, miscstr: io.miscstr, lookup: io.lookup | 1, write: io.write | 1, bootmode: bcb.bootmodeGot,
      bcbret: bcb.bcbret | 1, reccheck: bms.reccheck | 1, recset: rtc.recset | 1, next: bms.next | 1, rtcread: rtc.rtcread | 1, fastset: rtc.fastset | 1 };
    LITERALS.forEach(function (k, i) { dv.setUint32(LIT_BASE + 4 * i, lits[k] >>> 0, true); });
    lk.edit(cave, code, "added code (one-shot MISC command, RTC flags, fastboot)", "code ajouté (commande MISC à usage unique, drapeaux RTC, fastboot)");
    lk.edit(bcb.detour, encT32(bcb.detour, cave + CAVE_BCB, false), "MISC: \"bootonce-bootloader\" opens fastboot, command cleared once read",
      "MISC : « bootonce-bootloader » ouvre fastboot, commande effacée une fois lue");
    lk.edit(bms.rtcCall, encT32(bms.rtcCall, cave + CAVE_RTC, true), "\"reboot recovery\" flag cleared once read", "drapeau « reboot recovery » effacé une fois lu");
    if (bms.counterCall !== null && !o.keepCounter) lk.edit(bms.counterCall, hex("002000bf"), "MetaZone boot counter off", "compteur de démarrages MetaZone coupé");
    lk.edit(bms.tail, encT32(bms.tail, cave + CAVE_FAST, false), "\"reboot bootloader\" opens fastboot (once)", "« reboot bootloader » ouvre fastboot (une fois)");
    if (wait) {
      var lcode = hex(LOGO_HEX), lv = new DataView(lcode.buffer);
      LOGO_LITERALS.forEach(function (k, i) { lv.setUint32(LOGO_LIT_BASE + 4 * i, wait[k] >>> 0, true); });
      lk.edit(cave + logoOff, lcode, "added code (wait for the boot logo)", "code ajouté (attente du logo de démarrage)");
      lk.edit(wait.call, encT32(wait.call, cave + logoOff, true), "boot logo: wait for the display processor (2 s at most), report in /proc/cmdline",
        "logo de démarrage : attente du processeur d'affichage (2 s au plus), compte rendu dans /proc/cmdline");
    }
    lk.edits.sort(function (a, b) { return a.va - b.va; });
    return { cave: cave, size: lk.size };
  }

  // The lines lkpatch.py prints (file names instead of paths), for help requests and to compare both tools.
  // o: { input: file name, inp: readInput() result, stockSha, lk, info: patch() result, check, output: file name, outSha }
  function report(o) {
    var inp = o.inp, lines = [];
    lines.push("input   " + o.input + ": " + (inp.kind === "lk" ? "LK image"
      : "LK partition of the eMMC backup (offset " + hx(inp.offset, 0) + ", size " + hx(inp.size, 0) + ")"));
    lines.push("        stock LK sha256 " + o.stockSha);
    if (inp.lk2 === true || inp.lk2 === false) lines.push("        LK2 partition: " + (inp.lk2 ? "same as LK" : "NOT the same as LK"));
    lines.push("LK image size " + hx(o.lk.size, 0) + ", " + (o.info.cave ? "added code at " + hx(o.info.cave, 0) : "no added code (" + o.lk.soc.toUpperCase() + ")"));
    o.lk.edits.forEach(function (e) {
      var shown = e.bytes.length <= 8 ? Array.prototype.map.call(e.bytes, function (b) { return (b < 16 ? "0" : "") + b.toString(16); }).join("")
        : e.bytes.length + " bytes";
      lines.push("  " + hx(e.va, 10) + " (file " + hx(HDR + e.va - o.lk.base, 7) + ")  " + e.en + "  [" + shown + "]");
    });
    if (o.lk.soc === "ac8257") lines.push(NOTE_8257);
    if (o.check) {
      lines.push("check OK: every patch site found once. Nothing written (--check).");
    } else {
      if (inp.kind === "backup") lines.push("stock   lk-stock.bin  (copy of your stock LK, the way back)");
      lines.push("output  " + o.output + "  sha256 " + o.outSha);
      lines.push("Flash: SP Flash Tool, Download tab, LK row only. Way back: same with your stock LK.");
    }
    return lines.join("\n");
  }

  // Input: an LK image, or a full eMMC backup starting at 0x0 (GPT). read(offset, length) -> Promise<Uint8Array>.
  function readInput(read, total) {
    return read(0, Math.min(total, 0x4400)).then(function (head) {
      var dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
      if (head.length >= 8 && dv.getUint32(0, true) === MAGIC) {
        // as Python, the whole file is the LK image; another MediaTek image (logo, boot…) is refused from its header
        // before the whole file is read, with the message LK() would give
        var name = "";
        for (var i = 8; i < 40 && i < head.length && head[i]; i++) name += String.fromCharCode(head[i]);
        if (total >= HDR + 0x1000 && name !== "lk") new LK(head);
        return read(0, total).then(function (d) { return { data: d, kind: "lk" }; });
      }
      var sig = String.fromCharCode.apply(null, head.subarray(0x200, 0x208));
      if (sig !== "EFI PART") fail("neither an LK image nor an eMMC backup starting at 0x0 (no GPT found)",
        "ni une image LK, ni une sauvegarde de l'eMMC qui commence à 0x0 (pas de table GPT)");
      if (head.length < 0x258) fail("backup file is shorter than its GPT header", "fichier de sauvegarde plus court que son en-tête GPT");
      var entLba = dv.getUint32(0x248, true) + dv.getUint32(0x24C, true) * 4294967296;
      var nEnt = dv.getUint32(0x250, true), entSize = dv.getUint32(0x254, true);
      if (nEnt * entSize > 0x100000 || entSize < 0x80) fail("GPT partition table size is not plausible", "taille de la table GPT invraisemblable");
      // as Python: a table cut by the end of the file is read as far as it goes
      var tabLen = Math.max(0, Math.min(nEnt * entSize, total - entLba * 512));
      return (tabLen ? read(entLba * 512, tabLen) : Promise.resolve(new Uint8Array(0))).then(function (tab) {
        var parts = {};
        for (var i = 0; i < nEnt; i++) {
          var e = tab.subarray(Math.min(i * entSize, tab.length), Math.min((i + 1) * entSize, tab.length)), name = "";
          for (var c = 0x38; c < Math.min(0x80, e.length); c += 2) {
            if (c + 1 >= e.length) { name += "\ufffd"; break; }   // odd last byte: Python's decode('utf-16-le', 'replace')
            var ch = e[c] | (e[c + 1] << 8);
            if (!ch) break;
            name += String.fromCharCode(ch);
          }
          name = name.toUpperCase();
          if ((name === "LK" || name === "LK2") && !parts[name]) {
            var tv = new DataView(e.buffer, e.byteOffset, e.byteLength);
            var first = tv.getUint32(0x20, true) + tv.getUint32(0x24, true) * 4294967296;
            var last = tv.getUint32(0x28, true) + tv.getUint32(0x2C, true) * 4294967296;
            var size = (last - first + 1) * 512, sane = size >= 0x1000 && size <= 0x800000;
            if (name === "LK") {
              if (!sane) fail("LK partition size " + hx(size, 0) + " is not plausible", "taille de la partition LK " + hx(size, 0) + " invraisemblable");
              if (first * 512 + size > total) fail("backup file is shorter than the LK partition", "fichier de sauvegarde plus court que la partition LK");
            }
            parts[name] = { offset: first * 512, size: size, ok: sane && first * 512 + size <= total };
          }
        }
        if (parts.LK) {
          return read(parts.LK.offset, parts.LK.size).then(function (d) {
            var out = { data: d, kind: "backup", offset: parts.LK.offset, size: parts.LK.size, lk2: null }, two = parts.LK2;
            if (!two) return out;
            out.lk2 = false;
            if (!two.ok || two.size !== d.length) return out;
            return read(two.offset, two.size).then(function (d2) {
              out.lk2 = d2.every(function (v, n) { return v === d[n]; });
              return out;
            });
          });
        }
        fail("no LK partition in the GPT of this backup", "pas de partition LK dans la table GPT de cette sauvegarde");
      });
    });
  }

  var api = { LK: LK, patch: patch, readInput: readInput, report: report, PatchError: PatchError, HDR: HDR };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.LKPatch = api;
})(typeof self !== "undefined" ? self : this);
