// picker.js — searchable dropdown / chips multi-select enhancing <select data-picker>.
(function () {
    function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }
    function init(sel) {
        var multi = sel.multiple, kind = sel.getAttribute('data-picker'), ph = sel.getAttribute('data-ph') || '';
        var prefix = kind === 'channel' && !sel.querySelector('option[value=""]') ? '' : '';
        var opts = [].slice.call(sel.options).filter(function (o) { return o.value !== ''; }).map(function (o) {
            return { v: o.value, l: o.textContent, c: o.getAttribute('data-color') || '', g: o.parentNode.tagName === 'OPTGROUP' ? o.parentNode.label : '' };
        });
        var wrap = el('div', 'pk'), box = el('div', 'pk-box'), chips = el('div', 'pk-chips'), input = el('input', 'pk-input');
        input.type = 'text'; input.placeholder = ph; input.setAttribute('autocomplete', 'off');
        var clear = el('button', 'pk-clear', '\u00d7'); clear.type = 'button';
        var caret = el('span', 'pk-caret');
        var list = el('div', 'pk-list');
        box.appendChild(chips); box.appendChild(clear); box.appendChild(caret);
        wrap.appendChild(box); wrap.appendChild(list);
        sel.style.display = 'none'; sel.parentNode.insertBefore(wrap, sel.nextSibling);
        function selected() { return [].slice.call(sel.options).filter(function (o) { return o.selected && o.value !== ''; }).map(function (o) { return o.value; }); }
        function find(v) { for (var i = 0; i < opts.length; i++) if (opts[i].v === v) return opts[i]; return { v: v, l: v, c: '', g: '' }; }
        function dot(c) { var d = el('span', 'pk-dot'); if (c) d.style.background = c; return d; }
        function label(o) { return (kind === 'channel' ? (o.g || sel.dataset.picker === 'channel' ? '' : '') : '') + o.l; }
        function render() {
            chips.textContent = '';
            var s = selected();
            s.forEach(function (v) {
                var o = find(v), chip = el('span', 'pk-chip');
                if (kind === 'role') chip.appendChild(dot(o.c));
                chip.appendChild(el('span', '', o.l));
                if (multi || true) { var x = el('button', 'pk-x', '\u00d7'); x.type = 'button'; x.addEventListener('click', function (e) { e.stopPropagation(); toggle(v, false); }); chip.appendChild(x); }
                chips.appendChild(chip);
            });
            chips.appendChild(input);
            input.placeholder = s.length ? '' : ph;
            clear.style.display = s.length ? '' : 'none';
        }
        function toggle(v, on) {
            if (!multi) { [].forEach.call(sel.options, function (o) { o.selected = (on && o.value === v); }); if (!on) { var e = sel.querySelector('option[value=""]'); if (e) e.selected = true; } close(); }
            else [].forEach.call(sel.options, function (o) { if (o.value === v) o.selected = on; });
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            render(); if (multi) buildList(); 
        }
        function buildList() {
            list.textContent = '';
            var q = input.value.trim().toLowerCase(), sv = selected(), lastG = null, n = 0;
            opts.forEach(function (o) {
                if (q && o.l.toLowerCase().indexOf(q) < 0) return;
                if (o.g !== lastG) { lastG = o.g; if (o.g) list.appendChild(el('div', 'pk-group', o.g)); }
                var on = sv.indexOf(o.v) >= 0, row = el('div', 'pk-opt' + (on ? ' on' : ''));
                if (kind === 'role') row.appendChild(dot(o.c)); else row.appendChild(el('span', 'pk-hash', sel.dataset.voice ? '' : '#'));
                row.appendChild(el('span', '', o.l));
                row.addEventListener('mousedown', function (e) { e.preventDefault(); toggle(o.v, multi ? !on : true); });
                list.appendChild(row); n++;
            });
            if (!n) list.appendChild(el('div', 'pk-empty', '\u2014'));
        }
        function open() { wrap.classList.add('open'); buildList(); }
        function close() { wrap.classList.remove('open'); input.value = ''; }
        box.addEventListener('click', function () { input.focus(); });
        input.addEventListener('focus', open);
        input.addEventListener('input', buildList);
        input.addEventListener('blur', function () { setTimeout(close, 120); });
        clear.addEventListener('click', function (e) { e.stopPropagation(); [].forEach.call(sel.options, function (o) { o.selected = (o.value === '' && !multi); }); render(); });
        render();
    }
    [].forEach.call(document.querySelectorAll('select[data-picker]'), init);
})();
