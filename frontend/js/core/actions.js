/**
 * E-SURAT KECAMATAN - EVENT ACTIONS (aman untuk CSP tanpa 'unsafe-inline')
 *
 * Pengganti atribut onclick="..." / onsubmit="..." dst. Elemen memakai atribut
 *   data-onclick | data-onsubmit | data-onchange | data-oninput = "app.navigateTo('dashboard'); return false"
 * yang dijalankan oleh interpreter mini di bawah (TANPA eval / new Function).
 *
 * Yang didukung: rangkaian pemanggilan metode `objek.metode(arg, ...)` dipisah `;`, `return`/`return false`,
 * argumen berupa string, angka, true/false/null, this, event, atau rantai properti (this.value, this.dataset.x).
 * Objek awal yang boleh diakses dibatasi daftar ROOTS; nama properti berbahaya diblokir.
 * Artinya: elemen HTML yang tersisip oleh penyerang tetap tidak bisa menjalankan JavaScript bebas.
 */
(function (root) {
    'use strict';

    const ROOTS = new Set(['app', 'adminComponent', 'trackingComponent', 'formWizardComponent', 'letterTemplateComponent', 'catalogComponent', 'qrValidatorComponent', 'notifComponent', 'adminHome', 'document', 'window']);
    const ROOT_ONLY = { document: new Set(['getElementById', 'querySelector', 'querySelectorAll']), window: new Set(['print']) };
    const BLOCKED = new Set([
        'constructor', 'prototype', '__proto__', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__',
        'eval', 'Function', 'innerHTML', 'outerHTML', 'insertAdjacentHTML', 'write', 'writeln', 'cookie', 'localStorage',
        'sessionStorage', 'fetch', 'XMLHttpRequest', 'location', 'open', 'import', 'importScripts', 'setTimeout', 'setInterval',
        'execCommand', 'srcdoc', 'ownerDocument', 'defaultView', 'contentWindow', 'parent', 'top'
    ]);

    // ---------- tokenizer ----------
    function tokenize(src) {
        const out = [];
        let i = 0;
        while (i < src.length) {
            const c = src[i];
            if (/\s/.test(c)) { i++; continue; }
            if (/[A-Za-z_$]/.test(c)) {
                let j = i + 1;
                while (j < src.length && /[\w$]/.test(src[j])) j++;
                out.push({ k: 'id', v: src.slice(i, j) });
                i = j;
                continue;
            }
            if (/\d/.test(c)) {
                let j = i + 1;
                while (j < src.length && /[\d.]/.test(src[j])) j++;
                out.push({ k: 'num', v: Number(src.slice(i, j)) });
                i = j;
                continue;
            }
            if (c === "'" || c === '"') {
                let j = i + 1, s = '';
                while (j < src.length && src[j] !== c) {
                    if (src[j] === '\\' && j + 1 < src.length) { s += src[j + 1]; j += 2; } else { s += src[j]; j++; }
                }
                if (j >= src.length) throw new Error('String tidak ditutup');
                out.push({ k: 'str', v: s });
                i = j + 1;
                continue;
            }
            if ('.(),;'.includes(c)) { out.push({ k: c }); i++; continue; }
            throw new Error('Karakter tidak didukung: ' + c);
        }
        return out;
    }

    // ---------- parser ----------
    function parse(src) {
        const t = tokenize(src);
        let p = 0;
        const peek = () => t[p];
        const next = () => t[p++];

        function parsePrimary() {
            const x = next();
            if (!x) throw new Error('Ekspresi tidak lengkap');
            if (x.k === 'id') return { t: 'id', v: x.v };
            if (x.k === 'str' || x.k === 'num') return { t: 'lit', v: x.v };
            throw new Error('Token tidak terduga');
        }

        function parseExpr() {
            let n = parsePrimary();
            for (;;) {
                const x = peek();
                if (!x) break;
                if (x.k === '.') {
                    next();
                    const id = next();
                    if (!id || id.k !== 'id') throw new Error('Nama properti diharapkan setelah "."');
                    n = { t: 'member', o: n, p: id.v };
                } else if (x.k === '(') {
                    next();
                    const args = [];
                    if (peek() && peek().k !== ')') {
                        for (;;) {
                            args.push(parseExpr());
                            if (peek() && peek().k === ',') { next(); continue; }
                            break;
                        }
                    }
                    if (!peek() || peek().k !== ')') throw new Error('")" diharapkan');
                    next();
                    n = { t: 'call', c: n, a: args };
                } else break;
            }
            return n;
        }

        const stmts = [];
        while (p < t.length) {
            if (peek().k === ';') { next(); continue; }
            if (peek().k === 'id' && peek().v === 'return') {
                next();
                const x = peek();
                stmts.push({ t: 'return', e: x && x.k !== ';' ? parseExpr() : null });
            } else {
                stmts.push(parseExpr());
            }
            if (peek() && peek().k === ';') next();
            else if (peek()) throw new Error('";" diharapkan');
        }
        return stmts;
    }

    // ---------- evaluator ----------
    function resolveRoot(name, ctx) {
        switch (name) {
            case 'this': return ctx.el;
            case 'event': return ctx.event;
            case 'true': return true;
            case 'false': return false;
            case 'null': return null;
            case 'undefined': return undefined;
        }
        if (!ROOTS.has(name)) throw new Error('Objek tidak diizinkan: ' + name);
        return root[name];
    }

    function getProp(obj, prop, objNode) {
        if (BLOCKED.has(prop)) throw new Error('Properti diblokir: ' + prop);
        if (objNode.t === 'id' && ROOT_ONLY[objNode.v] && !ROOT_ONLY[objNode.v].has(prop)) throw new Error('Properti tidak diizinkan: ' + objNode.v + '.' + prop);
        if (obj === null || obj === undefined) throw new Error('Objek kosong saat mengakses ' + prop);
        return obj[prop];
    }

    function evalNode(n, ctx) {
        switch (n.t) {
            case 'lit': return n.v;
            case 'id': return resolveRoot(n.v, ctx);
            case 'member': return getProp(evalNode(n.o, ctx), n.p, n.o);
            case 'call': {
                if (n.c.t !== 'member') throw new Error('Hanya pemanggilan metode (objek.metode()) yang didukung');
                const thisArg = evalNode(n.c.o, ctx);
                const fn = getProp(thisArg, n.c.p, n.c.o);
                if (typeof fn !== 'function') throw new Error(n.c.p + ' bukan fungsi');
                return fn.apply(thisArg, n.a.map(a => evalNode(a, ctx)));
            }
        }
        throw new Error('Node tidak dikenal');
    }

    const cache = new Map();
    function run(code, el, event) {
        let ast = cache.get(code);
        if (!ast) { ast = parse(code); cache.set(code, ast); }
        const ctx = { el, event };
        for (const s of ast) {
            if (s.t === 'return') {
                if (s.e && evalNode(s.e, ctx) === false && event) event.preventDefault();
                break;
            }
            const r = evalNode(s, ctx);
            if (r && typeof r.catch === 'function') r.catch(err => console.error('[aksi]', err));
        }
    }

    // ---------- pemasangan listener (delegasi di document) ----------
    function install() {
        ['click', 'submit', 'change', 'input'].forEach(type => {
            const attr = 'data-on' + type;
            document.addEventListener(type, (e) => {
                let el = e.target instanceof Element ? e.target : (e.target && e.target.parentElement);
                while (el && el !== document.documentElement) {
                    const code = el.getAttribute(attr);
                    if (code) {
                        try { run(code, el, e); } catch (err) { console.error('[aksi] ' + attr + '="' + code + '":', err.message); }
                        if (e.cancelBubble) break; // meniru stopPropagation
                    }
                    el = el.parentElement;
                }
            });
        });

        // <a href="#"> tanpa tujuan: jangan lompat ke atas halaman
        document.addEventListener('click', (e) => {
            const a = e.target instanceof Element ? e.target.closest('a[href="#"]') : null;
            if (a) e.preventDefault();
        });

        // Gambar cadangan (pengganti onerror="this.src='...'")
        document.addEventListener('error', (e) => {
            const img = e.target;
            if (img && img.tagName === 'IMG' && img.dataset && img.dataset.fallbackSrc && !img.dataset.fallbackDone) {
                img.dataset.fallbackDone = '1';
                img.src = img.dataset.fallbackSrc;
            }
        }, true);
    }

    if (typeof document !== 'undefined') install();
    if (typeof module === 'object' && module.exports) module.exports = { parse, ROOTS };
})(typeof window !== 'undefined' ? window : globalThis);
