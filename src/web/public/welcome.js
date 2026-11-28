// welcome.js — live Discord-style preview for the welcome embed editor.
(function () {
    var form = document.getElementById('welcome-form');
    var preview = document.getElementById('welcome-preview');
    if (!form || !preview) return;

    var sample = {
        server: preview.getAttribute('data-server-name') || 'Server',
        memberCount: preview.getAttribute('data-member-count') || '1284',
        iconUrl: preview.getAttribute('data-icon-url') || '',
        today: preview.getAttribute('data-today') || 'Today at'
    };

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function fill(s) {
        return String(s || '')
            .split('{user.mention}').join('@M7MD')
            .split('{user.tag}').join('M7MD#0001')
            .split('{user.username}').join('M7MD')
            .split('{username}').join('M7MD')
            .split('{user}').join('@M7MD')
            .split('{server.name}').join(sample.server)
            .split('{server}').join(sample.server)
            .split('{memberCount}').join(sample.memberCount)
            .split('{membercount}').join(sample.memberCount)
            .split('{guild.memberCount}').join(sample.memberCount);
    }

    function letterAvatar(letter, bg) {
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
            + '<rect width="64" height="64" rx="32" fill="' + bg + '"/>'
            + '<text x="32" y="42" font-family="sans-serif" font-weight="800" font-size="28" text-anchor="middle" fill="#fff">'
            + esc(letter) + '</text></svg>';
        return 'data:image/svg+xml,' + encodeURIComponent(svg);
    }

    function val(name) {
        var el = form.elements[name];
        if (!el) return '';
        if (el.type === 'checkbox') return el.checked;
        return el.value || '';
    }

    function render() {
        var title = fill(val('embedTitle'));
        var body = fill(val('embedBody'));
        var footer = fill(val('embedFooter'));
        var outside = fill(val('contentOutside'));
        var color = val('embedColor') || '#3ddc97';
        var thumb = val('thumbnail');
        var image = val('embedImage');
        var ping = val('welcomePing');
        var showFields = val('showFields');

        var thumbUrl = null;
        if (thumb === 'server') {
            thumbUrl = sample.iconUrl || letterAvatar((sample.server || 'S')[0], '#7c6cff');
        } else if (thumb === 'user') {
            thumbUrl = letterAvatar('M', '#3a4266');
        }

        var html = '<div class="dmsg">'
            + '<img class="davatar" src="/static/logo-avatar.webp" alt="">'
            + '<div class="dbody">'
            + '<div class="dmeta"><span class="dname">𝐑𝐀𝐙𝐄・𝐒𝐘𝐒𝐓𝐄𝐌</span><span class="dbot">APP</span><span class="dtime">' + esc(sample.today) + ' 3:15</span></div>';

        var outsideText = (ping ? '@M7MD ' : '') + outside;
        if (outsideText.trim()) {
            html += '<div class="dcontent">' + esc(outsideText.trim()) + '</div>';
        }

        html += '<div class="dembed" style="border-inline-start-color:' + esc(color) + '">'
            + '<div class="dembed-main">'
            + (title ? '<div class="dembed-title">' + esc(title) + '</div>' : '')
            + (body ? '<div class="dembed-desc">' + esc(body).replace(/\n/g, '<br>') + '</div>' : '');

        if (showFields) {
            html += '<div class="dembed-fields">'
                + '<div class="dembed-field"><div class="dembed-field-name">User</div><div>M7MD#0001 (1001)</div></div>'
                + '<div class="dembed-field"><div class="dembed-field-name">Member Count</div><div>' + esc(sample.memberCount) + '</div></div>'
                + '</div>';
        }

        if (image && /^https?:\/\//i.test(image)) {
            html += '<img class="dembed-image" src="' + esc(image) + '" alt="" onerror="this.style.display=\'none\'">';
        }

        html += '<div class="dembed-footer">' + esc(footer || '') + (footer ? ' • ' : '') + esc(sample.today) + ' 3:15</div>'
            + '</div>'
            + (thumbUrl ? '<img class="dembed-thumb" src="' + esc(thumbUrl) + '" alt="">' : '')
            + '</div></div></div>';

        preview.innerHTML = html;
    }

    form.addEventListener('input', render);
    form.addEventListener('change', render);
    render();
})();
