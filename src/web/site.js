// site.js — the bot's public website: home, commands, FAQ, privacy and terms.
// Mounted before the dashboard routes so "/" is this home page, not the old
// landing page. Everything is read-only: no guild data, no login required.

import { layout, esc, icon, eyebrow, sectionHead, tile } from './render.js';
import { botInviteUrl } from './invite.js';
import { isAdmin } from './auth.js';
import { COMMANDS_AR } from '../config/commands/commandLocalizations.js';

const L = (req, ar, en) => (req.locale === 'en' ? en : ar);

// Category labels for the public commands page.
// Keep in sync with CAT_AR in routes.js (the dashboard's commands page).
const CAT_AR = {
    Birthday: 'أعياد الميلاد',
    Community: 'المجتمع',
    Core: 'أساسية',
    Economy: 'الاقتصاد',
    Fun: 'ترفيه وألعاب',
    Giveaway: 'الجيف أواي',
    JoinToCreate: 'الرومات المؤقتة',
    Leveling: 'المستويات',
    Logging: 'اللوج',
    Moderation: 'الإدارة',
    Music: 'الموسيقى',
    Reaction_roles: 'رتب بالتفاعل',
    Search: 'البحث',
    ServerStats: 'إحصائيات السيرفر',
    Ticket: 'التذاكر',
    Tools: 'أدوات',
    Utility: 'خدمات',
    Verification: 'التوثيق',
    Welcome: 'الترحيب',
};

function site(req, { title, content, active = '' }) {
    return layout(req, {
        title,
        content,
        active,
        user: req.user,
        isAdminUser: isAdmin(req.user),
        siteNav: [
            ['home', '/', L(req, 'الرئيسية', 'Home')],
            ['commands', '/commands', L(req, 'الأوامر', 'Commands')],
            ['faq', '/faq', L(req, 'الأسئلة', 'FAQ')],
            ['vip', '/vip-compare', L(req, 'VIP', 'VIP')],
        ],
        flush: true,
    });
}

// Same shape the dashboard uses for its command list (services/commandAdmin.js).
function usageOf(json, subName = null) {
    const opts = subName
        ? (json.options || []).find((o) => o.type === 1 && o.name === subName)?.options || []
        : (json.options || []).filter((o) => o.type !== 1 && o.type !== 2);
    const parts = opts.map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`));
    return `/${json.name}${subName ? ` ${subName}` : ''}${parts.length ? ` ${parts.join(' ')}` : ''}`;
}

// Reads the live slash-command registry the bot registered with Discord, so the
// public page never drifts from what the bot actually has.
function catalogue(client) {
    const cats = new Map();
    const commands = client?.commands;
    if (!commands || typeof commands.values !== 'function') return { cats, total: 0 };
    for (const c of commands.values()) {
        if (!c?.data?.toJSON || c.custom) continue;
        const json = c.data.toJSON();
        if (client.removedCommands?.has?.(json.name)) continue;
        const cat = c.category || 'Core';
        if (!cats.has(cat)) cats.set(cat, []);
        cats.get(cat).push({
            name: json.name,
            ar: COMMANDS_AR[json.name],
            description: json.description || '',
            subs: (json.options || []).filter((o) => o.type === 1).map((o) => ({
                name: o.name,
                ar: COMMANDS_AR[`${json.name}/${o.name}`],
                description: o.description || '',
                usage: usageOf(json, o.name),
            })),
            usage: (json.options || []).some((o) => o.type === 1) ? '' : usageOf(json),
        });
    }
    let total = 0;
    for (const list of cats.values()) total += list.length;
    return { cats, total };
}

function inviteButton(req, { big = false, label = null } = {}) {
    const text = label || L(req, 'أضف البوت لسيرفرك', 'Add to server');
    return `<a class="btn btn-discord ${big ? 'btn-lg' : ''}" href="${esc(botInviteUrl())}" rel="noopener">${icon('discord', 20)}<span>${esc(text)}</span></a>`;
}

function dashButton(req, { big = false } = {}) {
    return `<a class="btn ${big ? 'btn-lg' : ''}" href="/dashboard">${esc(L(req, 'لوحة التحكم', 'Dashboard'))}${icon('chev', 16)}</a>`;
}

// ---------- home ----------

function homePage(req, res) {
    const bot = req.app.locals.botClient;
    const nGuilds = bot?.guilds?.cache?.size ?? 0;
    const nMembers = bot?.guilds?.cache ? [...bot.guilds.cache.values()].reduce((n, g) => n + (g.memberCount || 0), 0) : 0;
    const { total: nCmds } = catalogue(bot);
    const stat = (v, label) => `<div class="landing-stat"><div class="landing-stat-v">${esc(v)}</div><div class="landing-stat-l">${esc(label)}</div></div>`;

    const feats = [
        ['shield', L(req, 'إشراف كامل', 'Moderation'), L(req, 'بان، كيك، تايم أوت، تحذيرات، ومسح رسايل — وكل حالة متسجلة.', 'Ban, kick, timeouts, warnings and purge, with every case recorded.')],
        ['chart', L(req, 'لوج لكل حاجة', 'Logs'), L(req, 'أعضاء، رتب، رومات، صلاحيات، فويس — وتقدر تقفل أو تفتح كل نوع لوحده.', 'Members, roles, channels, permissions and voice, with a toggle for every type.')],
        ['bolt', L(req, 'ألعاب', 'Games'), L(req, 'إكس أو، حجرة ورقة مقص، خمن الرقم، وسؤال سريع — جوه ديسكورد.', 'Tic-tac-toe, rock-paper-scissors, guess the number and a quick quiz, inside Discord.')],
        ['tag', L(req, 'رتب بالضغط', 'Role panels'), L(req, 'لوحة فيها لحد 25 زرار رتبة، بالألوان والإيموجي، من غير أوامر.', 'Up to 25 role buttons on one message, with colours and emoji. No commands needed.')],
        ['cup', L(req, 'بطولات', 'Tournaments'), L(req, 'صفحة بطولة، لينك تسجيل للفرق، وكل التسجيلات بتيجي في لستة مع CSV.', 'A public tournament page, a signup link for teams, and every entry in one list with CSV.')],
        ['send', L(req, 'إيمبد بيلدر', 'Embed builder'), L(req, 'اعمل إيمبد بمعاينة لايف، ارفع صور من تليفونك، واحفظه وابعته تاني في أي وقت.', 'Build an embed with a live preview, upload images from your phone, save it and send it again later.')],
        ['tool', L(req, 'كل الأوامر بالعربي', 'Every command in Arabic'), L(req, 'أكتر من 100 أمر بأسماء عربية وشرح قصير، وتقدر تقفل أي أمر مش عايزه.', 'Over 100 commands with Arabic names and short descriptions, and you can switch any of them off.')],
        ['crown', L(req, 'VIP', 'VIP'), L(req, 'مميزات زيادة للسيرفرات الكبيرة: رومات صوت مؤقتة وتخصيص هوية البوت.', 'Extra features for bigger servers: temporary voice rooms and per-server bot identity.')],
    ];

    const steps = [
        ['1', L(req, 'ضيف البوت', 'Add the bot'), L(req, 'دوس «أضف البوت» واختار سيرفرك، ووافق على الصلاحيات. مش محتاج كارت.', 'Press "Add to server", pick your server and approve the permissions. No card needed.')],
        ['2', L(req, 'ادخل بحساب ديسكورد', 'Sign in with Discord'), L(req, 'سجّل دخول في لوحة التحكم. أي حد عنده Manage Server بيشوف سيرفره.', 'Sign in to the dashboard. Anyone with Manage Server sees the servers they manage.')],
        ['3', L(req, 'ظبط من تليفونك', 'Set it up from your phone'), L(req, 'اختار الرومات والرتب من قوايم جوه اللوحة، من غير ما تكتب IDs.', 'Pick channels and roles from lists inside the dashboard, without typing IDs.')],
    ];

    const faq = [
        [L(req, 'البوت مجاني؟', 'Is the bot free?'), L(req, 'أيوه. كل الأساسي مجاني بالكامل، وVIP بيضيف مميزات زيادة وبيتفعّل يدوي عن طريق المطور.', 'Yes. Everything core is free. VIP adds extra features and is switched on manually by the developer.')],
        [L(req, 'محتاج كارت بنك؟', 'Do I need a bank card?'), L(req, 'لأ. مفيش أي دفع مطلوب علشان تضيف البوت أو تستخدم لوحة التحكم.', 'No. Nothing needs to be paid to add the bot or use the dashboard.')],
        [L(req, 'بيخزن إيه عن سيرفري؟', 'What does it store about my server?'), L(req, 'إعدادات السيرفر، التحذيرات، التذاكر، والاقتصاد — كل ده على قاعدة بيانات البوت. التفاصيل في صفحة الخصوصية.', 'Server settings, warnings, tickets and economy data, kept in the bot\'s own database. The details are on the privacy page.')],
        [L(req, 'إزاي أشيل البوت؟', 'How do I remove it?'), L(req, 'اطرده من السيرفر عادي. لو عايز بياناتك تتمسح خالص، كلم المطور من صفحة الخصوصية.', 'Kick it from the server. If you want the stored data deleted too, the privacy page says how to ask.')],
    ];

    const content = `
    <section class="hero">
        <div class="hero-inner hero-xl">
            ${eyebrow(L(req, 'بوت مجتمع متكامل', 'An all-in-one community bot'))}
            <h1 class="hero-title">${esc(L(req, 'بوت واحد يدير سيرفرك كله', 'One bot runs your whole server'))}</h1>
            <p class="hero-sub">${esc(
                L(
                    req,
                    'إشراف، لوج، ألعاب، رتب بالضغط، بطولات، إيمبد بيلدر، وأكتر من 100 أمر بالعربي — ولوحة تحكم كاملة من تليفونك.',
                    'Moderation, logs, games, button roles, tournaments, an embed builder and over 100 commands in Arabic, with a full dashboard on your phone.',
                ),
            )}</p>
            <div class="hero-actions">
                ${inviteButton(req, { big: true })}
                ${dashButton(req, { big: true })}
            </div>
            <p class="hero-note">${esc(L(req, 'الأساسي مجاني بالكامل. مش محتاج كارت.', 'The core is completely free. No card needed.'))}</p>
        </div>
    </section>

    <section class="section" style="border-top:none;padding-block:34px">
        <div class="section-inner">
            <div class="landing-stats">
                ${stat(nGuilds, L(req, 'سيرفر', 'servers'))}${stat(nMembers.toLocaleString('en'), L(req, 'عضو', 'members'))}${stat(nCmds ? `${nCmds}+` : '100+', L(req, 'أمر', 'commands'))}
            </div>
        </div>
    </section>

    <section class="section">
        <div class="section-inner">
            ${sectionHead(
                L(req, 'المميزات', 'Features'),
                L(req, 'كل حاجة سيرفرك محتاجها', 'Everything your server needs'),
                L(req, 'من الإشراف للبطولات، كله في بوت واحد ولوحة تحكم واحدة.', 'From moderation to tournaments, in one bot and one dashboard.'),
            )}
            <div class="grid feat-grid">
                ${feats.map(([ic, title, body]) => `<div class="card feat-card">${tile(ic)}<h3>${esc(title)}</h3><p>${esc(body)}</p></div>`).join('')}
            </div>
        </div>
    </section>

    <section class="section">
        <div class="section-inner">
            ${sectionHead(L(req, 'البداية', 'Getting started'), L(req, '3 خطوات وخلاص', 'Three steps and you are done'))}
            <div class="grid grid-3">
                ${steps.map(([n, title, body]) => `<div class="card step-card"><div class="step-num">${n}</div><h3>${esc(title)}</h3><p>${esc(body)}</p></div>`).join('')}
            </div>
        </div>
    </section>

    <section class="section">
        <div class="section-inner">
            <div class="band">
                <div class="band-main">
                    ${eyebrow(L(req, 'الأوامر', 'Commands'))}
                    <h2>${esc(L(req, 'شوف كل أمر قبل ما تضيف البوت', 'See every command before you add it'))}</h2>
                    <p>${esc(L(req, 'قايمة كاملة بأسماء الأوامر بالعربي وشرح قصير لكل واحد، مقسومة على أقسام.', 'The full list with Arabic names and a short description for each, grouped by category.'))}</p>
                </div>
                <a class="btn btn-primary" href="/commands">${esc(L(req, 'كل الأوامر', 'All commands'))}${icon('chev', 16)}</a>
            </div>
        </div>
    </section>

    <section class="section">
        <div class="section-inner">
            <div class="band band-vip">
                <div class="band-main">
                    ${eyebrow(L(req, 'VIP', 'VIP'))}
                    <h2>${esc(L(req, 'مميزات زيادة للسيرفرات الكبيرة', 'Extra features for bigger servers'))}</h2>
                    <p>${esc(L(req, 'رومات صوت مؤقتة، تخصيص هوية البوت، ومميزات بتتضاف مع الوقت. الأساسي فضل مجاني.', 'Temporary voice rooms, a custom bot identity, and more over time. The core stays free.'))}</p>
                </div>
                <a class="btn" href="/vip-compare">${esc(L(req, 'قارن VIP', 'Compare VIP'))}${icon('chev', 16)}</a>
            </div>
        </div>
    </section>

    <section class="section">
        <div class="section-inner">
            ${sectionHead(L(req, 'أسئلة', 'FAQ'), L(req, 'أسئلة بتتكرر', 'Common questions'))}
            <div class="grid" style="gap:10px">
                ${faq.map(([q, a]) => `<details class="card" style="padding:16px 18px"><summary style="cursor:pointer;font-weight:800">${esc(q)}</summary><p class="page-sub" style="margin:10px 0 0">${esc(a)}</p></details>`).join('')}
            </div>
            <p style="margin-top:18px"><a class="link-arrow" href="/faq">${esc(L(req, 'كل الأسئلة', 'All questions'))}</a></p>
        </div>
    </section>

    <section class="section">
        <div class="section-inner">
            <div class="cta-bottom">
                <h2>${esc(L(req, 'جاهز تضيف البوت؟', 'Ready to add the bot?'))}</h2>
                <p>${esc(L(req, 'دقيقة واحدة وتكون شغالة على سيرفرك.', 'One minute and it is running on your server.'))}</p>
                <div class="cta-actions">
                    ${inviteButton(req, { big: true })}
                    ${dashButton(req)}
                </div>
            </div>
        </div>
    </section>`;
    res.send(site(req, { title: L(req, 'بوت مجتمع متكامل', 'All-in-one community bot'), content, active: 'home' }));
}

// ---------- commands ----------

function commandsPagePublic(req, res) {
    const bot = req.app.locals.botClient;
    const { cats, total } = catalogue(bot);
    const order = [...cats.keys()].sort((a, b) => {
        if (a === 'Core') return -1;
        if (b === 'Core') return 1;
        return a.localeCompare(b);
    });

    const blocks = order
        .map((cat) => {
            const label = req.locale === 'en' ? cat.replace(/_/g, ' ') : CAT_AR[cat] || cat;
            const items = cats
                .get(cat)
                .slice()
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((c) => {
                    const nm = req.locale === 'en' ? `/${c.name}` : c.ar?.[0] || c.name;
                    const desc = (req.locale === 'en' ? c.description : c.ar?.[1] || c.description) || '';
                    const row = (name, usage, d, sub) => `<div class="cmd-row ${sub ? 'cmd-sub' : ''}" data-q="${esc(
                        `${c.name} ${name} ${d}`.toLowerCase(),
                    )}">
                        <div class="cmd-main"><div class="cmd-name">${esc(name)}</div>${usage ? `<div class="cmd-use">${esc(usage)}</div>` : ''}<div class="cmd-desc">${esc(d)}</div></div>
                    </div>`;
                    const subRows = c.subs
                        .map((s) => {
                            const sn = req.locale === 'en' ? s.name : s.ar?.[0] || s.name;
                            const sd = (req.locale === 'en' ? s.description : s.ar?.[1] || s.description) || '';
                            return row(`${nm} · ${sn}`, s.usage, sd, true);
                        })
                        .join('');
                    return row(nm, c.usage, desc, false) + subRows;
                })
                .join('');
            return `<section class="card cmd-block" data-cat="${esc(cat)}">
                <div class="cmd-block-head"><h2 class="card-title">${esc(label)}</h2><span class="muted-inline">${cats.get(cat).length}</span></div>
                ${items}
            </section>`;
        })
        .join('');

    const chips = order
        .map((cat) => {
            const label = req.locale === 'en' ? cat.replace(/_/g, ' ') : CAT_AR[cat] || cat;
            return `<button class="chip" type="button" data-cat="${esc(cat)}">${esc(label)}</button>`;
        })
        .join('');

    const content = `
    <section class="section" style="border-top:none">
        <div class="section-inner">
            <h1 class="page-title">${esc(L(req, 'الأوامر', 'Commands'))}</h1>
            <p class="page-sub">${esc(
                L(
                    req,
                    `قايمة كاملة بأوامر البوت — ${total} أمر بأسماء عربية وشرح قصير. ابحث بالعربي أو الإنجليزي، أو اختار قسم.`,
                    `The full command list — ${total} commands with Arabic names and a short description. Search in Arabic or English, or pick a category.`,
                ),
            )}</p>
            <div class="cmd-tools">
                <input class="input" id="cmdSearch" type="search" placeholder="${esc(L(req, 'ابحث عن أمر...', 'Search commands...'))}" aria-label="${esc(L(req, 'بحث', 'Search'))}">
                <div class="chips" id="cmdChips">
                    <button class="chip chip-all active" type="button" data-cat="">${esc(L(req, 'الكل', 'All'))}</button>
                    ${chips}
                </div>
            </div>
            <p class="cmd-empty" id="cmdEmpty" hidden>${esc(L(req, 'مفيش أمر بالاسم ده.', 'No command matches that.'))}</p>
            <div id="cmdList">${blocks || `<div class="card">${esc(L(req, 'قايمة الأوامر بتحمّل مع البوت، جرّب تحديث الصفحة بعد لحظات.', 'The command list loads with the bot; try refreshing in a moment.'))}</div>`}</div>
            <div class="cta-bottom">
                <h2>${esc(L(req, 'جرّبهم على سيرفرك', 'Try them on your server'))}</h2>
                <p>${esc(L(req, 'أضف البوت، وبعدها تقدر تقفل أو تفتح أي أمر من لوحة التحكم.', 'Add the bot, then switch any command on or off from the dashboard.'))}</p>
                <div class="cta-actions">${inviteButton(req)}${dashButton(req)}</div>
            </div>
        </div>
    </section>
    <script>
    (function () {
        var search = document.getElementById('cmdSearch');
        var chips = document.getElementById('cmdChips');
        var blocks = Array.prototype.slice.call(document.querySelectorAll('.cmd-block'));
        var empty = document.getElementById('cmdEmpty');
        var activeCat = '';
        function apply() {
            var q = (search.value || '').trim().toLowerCase();
            var shown = 0;
            blocks.forEach(function (block) {
                var catOk = !activeCat || block.getAttribute('data-cat') === activeCat;
                var rows = block.querySelectorAll('.cmd-row[data-q]');
                var visible = 0;
                rows.forEach(function (row) {
                    var ok = catOk && (!q || row.getAttribute('data-q').indexOf(q) > -1);
                    row.style.display = ok ? '' : 'none';
                    if (ok) visible++;
                });
                block.style.display = visible ? '' : 'none';
                shown += visible;
            });
            empty.hidden = shown > 0;
        }
        search.addEventListener('input', apply);
        chips.addEventListener('click', function (e) {
            var btn = e.target.closest('.chip');
            if (!btn) return;
            activeCat = btn.getAttribute('data-cat') || '';
            chips.querySelectorAll('.chip').forEach(function (c) { c.classList.toggle('active', c === btn); });
            apply();
        });
    })();
    </script>`;
    res.send(site(req, { title: L(req, 'الأوامر', 'Commands'), content, active: 'commands' }));
}

// ---------- FAQ ----------

function faqPage(req, res) {
    const groups = [
        [
            L(req, 'البداية', 'Getting started'),
            [
                [L(req, 'إزاي أضيف البوت؟', 'How do I add the bot?'), L(req, 'دوس «أضف البوت لسيرفرك»، اختار السيرفر، ووافق على الصلاحيات اللي طالبها. لازم تكون عندك صلاحية Manage Server في السيرفر.', 'Press "Add to server", pick the server and approve the permissions it asks for. You need the Manage Server permission on that server.')],
                [L(req, 'البوت بيطلب صلاحيات ليه؟', 'Why does it ask for permissions?'), L(req, 'علشان الإشراف (بان وكيك وتايم أوت)، مسح الرسايل، إدارة الرومات والرتب، واللوج. من غيرها نص المميزات مش هتشتغل.', 'For moderation (ban, kick, timeouts), message management, channels and roles, and logging. Without them most features cannot work.')],
                [L(req, 'لوحة التحكم بتفتح إزاي؟', 'How do I open the dashboard?'), L(req, 'من زرار «لوحة التحكم» فوق، وبعدها سجّل دخول بحساب ديسكورد. بتشوف بس السيرفرات اللي عندك فيها Manage Server.', 'From the Dashboard button at the top, then sign in with Discord. You only see servers where you have Manage Server.')],
                [L(req, 'الأوامر بتظهر بالعربي ليه؟', 'Why do the commands look Arabic?'), L(req, 'أسماء الأوامر ليها نسخة عربية بتظهر للعضو لو لغة ديسكورد بتاعته عربي. لو إنجليزي، هيشوف الأسماء الإنجليزية عادي.', 'Each command has an Arabic name that shows to a member whose Discord language is Arabic. Everyone else sees the English names.')],
            ],
        ],
        [
            L(req, 'المميزات', 'Features'),
            [
                [L(req, 'البوت بيعمل إيه بالظبط؟', 'What does the bot actually do?'), L(req, 'إشراف، لوج، تذاكر، جيف أواي، مستويات، اقتصاد، ألعاب، رتب بالضغط، رومات صوت مؤقتة، بطولات، إيمبد بيلدر، وأوامر خاصة بالسيرفر.', 'Moderation, logs, tickets, giveaways, leveling, economy, games, role panels, temporary voice rooms, tournaments, an embed builder and per-server custom commands.')],
                [L(req, 'التسجيل في البطولات بيشتغل إزاي؟', 'How do tournament signup work?'), L(req, 'كل بطولة ليها لينك تسجيل، الفريق بيملا استمارة (اسم الفريق، الكابتن، تاج ديسكورد، الدولة، IDs اللاعبين، وصورة حساب اختيارية). التسجيلات بتتجمع في لوحة التحكم ومعاها تصدير CSV.', 'Each tournament has a signup link. A team fills a form (team name, captain, Discord tag, country, player IDs and an optional account screenshot). Entries collect in the dashboard with a CSV export.')],
                [L(req, 'الإيمبد بيلدر بيعمل إيه؟', 'What is the embed builder?'), L(req, 'بتبني رسالة إيمبد بمعاينة لايف، ترفع صور من تليفونك، وتحفظها وتبعتها تاني في أي وقت.', 'It builds an embed with a live preview, lets you upload images from your phone, and saves the message so you can send it again later.')],
            ],
        ],
        [
            L(req, 'VIP', 'VIP'),
            [
                [L(req, 'الفري بيشمل إيه؟', 'What is included for free?'), L(req, 'كل الأساسي: الإشراف، اللوج، التذاكر، المستويات، الاقتصاد، الجيف أواي، الألعاب، الرتب بالضغط، البطولات، والإيمبد بيلدر.', 'All the core: moderation, logs, tickets, leveling, economy, giveaways, games, role panels, tournaments and the embed builder.')],
                [L(req, 'VIP بيضيف إيه؟', 'What does VIP add?'), L(req, 'مميزات زيادة زي الرومات الصوتية المؤقتة وتخصيص هوية البوت. صفحة المقارنة فيها القايمة كاملة.', 'Extra features such as temporary voice rooms and per-server bot identity. The comparison page has the full list.')],
                [L(req, 'بدفع إزاي؟', 'How do I pay?'), L(req, 'مفيش بوابة دفع على الموقع دلوقتي. VIP بيتفعّل يدوي عن طريق المطور — كلمه في سيرفر RAZE.', 'There is no payment gateway on the site right now. VIP is switched on manually by the developer — reach him in the RAZE server.')],
            ],
        ],
        [
            L(req, 'البيانات', 'Data'),
            [
                [L(req, 'البوت بيخزن إيه؟', 'What does the bot store?'), L(req, 'إعدادات السيرفر، التحذيرات، التذاكر، بيانات المستويات والاقتصاد، والتسجيلات في البطولات. التفاصيل في صفحة الخصوصية.', 'Server settings, warnings, tickets, leveling and economy data, and tournament entries. The details are on the privacy page.')],
                [L(req, 'إزاي أشيل البوت؟', 'How do I remove the bot?'), L(req, 'اطرده من السيرفر. لو عايز البيانات تتمسح كمان، اطلبها من المطور زي ما صفحة الخصوصية بتقول.', 'Kick it from the server. To have the stored data deleted too, ask the developer as the privacy page describes.')],
            ],
        ],
    ];

    const content = `
    <section class="section" style="border-top:none">
        <div class="section-inner">
            <h1 class="page-title">${esc(L(req, 'الأسئلة الشائعة', 'FAQ'))}</h1>
            <p class="page-sub">${esc(L(req, 'أكتر حاجة بتتسأل عن البوت ولوحة التحكم.', 'The things people ask most about the bot and the dashboard.'))}</p>
            ${groups
                .map(
                    ([title, items]) => `<section class="faq-group">
                ${sectionHead('', title)}
                <div class="grid" style="gap:10px">
                    ${items
                        .map(
                            ([q, a]) => `<details class="card" style="padding:16px 18px"><summary style="cursor:pointer;font-weight:800">${esc(q)}</summary><p class="page-sub" style="margin:10px 0 0">${esc(a)}</p></details>`,
                        )
                        .join('')}
                </div>
            </section>`,
                )
                .join('')}
            <div class="cta-bottom">
                <h2>${esc(L(req, 'لسه في سؤال؟', 'Still have a question?'))}</h2>
                <p>${esc(L(req, 'افتح تذكرة مع البوت في سيرفرك، أو كلم المطور في سيرفر RAZE.', 'Open a ticket with the bot in your server, or reach the developer in the RAZE server.'))}</p>
                <div class="cta-actions">${inviteButton(req)}<a class="btn" href="/privacy">${esc(L(req, 'الخصوصية', 'Privacy'))}${icon('chev', 16)}</a></div>
            </div>
        </div>
    </section>`;
    res.send(site(req, { title: L(req, 'الأسئلة الشائعة', 'FAQ'), content, active: 'faq' }));
}

// ---------- privacy ----------

const UPDATED = { ar: '16 ديسمبر 2026', en: '16 December 2026' };

function legalPage(req, { title, sections }) {
    const body = sections
        .map(
            ([h, paragraphs]) => `<section class="legal-block">
            <h2>${esc(h)}</h2>
            ${paragraphs.map((p) => `<p>${esc(p)}</p>`).join('')}
        </section>`,
        )
        .join('');
    return `<section class="section" style="border-top:none">
        <div class="section-inner legal">
            <h1 class="page-title">${esc(title)}</h1>
            <p class="page-sub">${esc(L(req, `آخر تحديث: ${UPDATED.ar}`, `Last updated: ${UPDATED.en}`))}</p>
            ${body}
        </div>
    </section>`;
}

function privacyPage(req, res) {
    const sections = [
        [
            L(req, 'البوت بيخزن إيه', 'What the bot stores'),
            [
                L(req, 'إعدادات السيرفر اللي بتظبطها من لوحة التحكم: الرومات والرتب المختارة، اللغات، الألوان، الأوامر اللي قفلتها.', 'The server settings you set in the dashboard: chosen channels and roles, languages, colours, and the commands you switched off.'),
                L(req, 'بيانات الأعضاء اللازمة للمميزات: التحذيرات، الملاحظات، نقاط المستويات، رصيد الاقتصاد، أعياد الميلاد لو سجلتها، والتذاكر اللي فتحتها.', 'Member data the features need: warnings, notes, level points, economy balance, birthdays you registered, and the tickets you opened.'),
                L(req, 'بيانات البطولات: اسم الفريق، الكابتن، تاج ديسكورد، الدولة، IDs اللاعبين، والصورة اللي ترفعها اختياري.', 'Tournament data: team name, captain, Discord tag, country, player IDs, and any screenshot you choose to upload.'),
                L(req, 'معرّفات ديسكورد (IDs) للسيرفرات والأعضاء والرومات — مفيش إيميلات ولا أرقام تليفون ولا بيانات دفع.', 'Discord IDs for servers, members and channels. No emails, phone numbers or payment data.'),
            ],
        ],
        [
            L(req, 'ليه بنخزنها', 'Why it is stored'),
            [
                L(req, 'علشان المميزات تشتغل بعد ما البوت يعيد التشغيل، ولكل سيرفر إعداداته لوحده.', 'So the features keep working after the bot restarts, and so each server keeps its own settings.'),
            ],
        ],
        [
            L(req, 'مين بيشوفها', 'Who can see it'),
            [
                L(req, 'إعدادات سيرفرك بتظهر للأشخاص اللي عندهم Manage Server في السيرفر ده. مفيش سيرفر بيشوف بيانات سيرفر تاني.', 'Your server settings are visible to people who have Manage Server on that server. No server can see another server\'s data.'),
                L(req, 'مفيش بيع ولا تأجير ولا مشاركة للبيانات مع جهات إعلانية.', 'Nothing is sold, rented or shared with advertisers.'),
            ],
        ],
        [
            L(req, 'الكوكيز', 'Cookies'),
            [
                L(req, 'كوكي تسجيل الدخول (علشان تفضل داخل لوحة التحكم) وكوكي اللغة. مفيش كوكيز إعلانات ولا تتبع.', 'A login cookie so you stay signed in to the dashboard, and a language cookie. No advertising or tracking cookies.'),
            ],
        ],
        [
            L(req, 'حذف البيانات', 'Deleting your data'),
            [
                L(req, 'لو طردت البوت من السيرفر، إعداداته بتفضل متخزنة لو رجّعته. لو عايز تمسحها خالص: افتح تذكرة مع البوت في سيرفرك أو كلم المطور في سيرفر RAZE، وقوله اسم السيرفر أو ID بتاعه، وهنمسح بياناته.', 'If you kick the bot, its settings stay stored in case you add it back. To have them deleted completely, open a ticket with the bot in your server or reach the developer in the RAZE server, and give the server name or ID.'),
                L(req, 'الحذف بيشمل إعدادات السيرفر، التحذيرات، المستويات، الاقتصاد، والتذاكر المرتبطة بالسيرفر.', 'Deletion covers the server settings, warnings, levels, economy data and the tickets belonging to that server.'),
            ],
        ],
        [
            L(req, 'الأطفال', 'Children'),
            [
                L(req, 'البوت لسيرفرات ديسكورد، وديسكورد نفسه بيطلب 13 سنة على الأقل (أو السن القانوني في بلدك).', 'The bot runs on Discord servers, and Discord itself requires users to be at least 13 (or the legal age where you live).'),
            ],
        ],
        [
            L(req, 'التغييرات والتواصل', 'Changes and contact'),
            [
                L(req, 'لو الصفحة دي اتغيرت، تاريخ آخر تحديث فوق بيتغير. لأي سؤال عن بياناتك، كلم المطور من سيرفر RAZE أو افتح تذكرة مع البوت.', 'If this page changes, the date at the top changes with it. For any question about your data, reach the developer in the RAZE server or open a ticket with the bot.'),
            ],
        ],
    ];
    res.send(site(req, { title: L(req, 'الخصوصية', 'Privacy'), content: legalPage(req, { title: L(req, 'سياسة الخصوصية', 'Privacy policy'), sections }), active: '' }));
}

// ---------- terms ----------

function termsPage(req, res) {
    const sections = [
        [
            L(req, 'الخدمة', 'The service'),
            [
                L(req, 'البوت ولوحة التحكم بيقدموا مجانًا وبشكل «زي ما هو». الأساسي مجاني، ومفيش أي دفع مطلوب علشان تضيف البوت أو تستخدم لوحة التحكم.', 'The bot and dashboard are provided free of charge, as they are. The core is free and nothing needs to be paid to add the bot or use the dashboard.'),
                L(req, 'إحنا بنحاول نخلي البوت شغال دايمًا، بس مش بنضمن إنه هيبقى متاح من غير توقف أو من غير أخطاء.', 'We try to keep the bot running, but we cannot promise it will always be available or free of errors.'),
            ],
        ],
        [
            L(req, 'استخدام مقبول', 'Acceptable use'),
            [
                L(req, 'ممنوع تستخدم البوت في سبام، إزعاج، أو أي حاجة تخالف قوانين ديسكورد أو قوانين بلدك.', 'Do not use the bot for spam, harassment, or anything that breaks the Discord terms or the law where you live.'),
                L(req, 'لو الاستخدام سبب ضرر لسيرفرات أو أعضاء تانيين، ممكن يتوقف الوصول للبوت للسيرفر ده.', 'If that use harms other servers or members, access for that server can be stopped.'),
            ],
        ],
        [
            L(req, 'VIP', 'VIP'),
            [
                L(req, 'VIP مميزات زيادة اختيارية، وبيتفعّل يدوي عن طريق المطور. مفيش بوابة دفع على الموقع دلوقتي.', 'VIP is an optional extra tier, switched on manually by the developer. There is no payment gateway on the site right now.'),
            ],
        ],
        [
            L(req, 'المسؤولية', 'Responsibility'),
            [
                L(req, 'انت المسؤول عن إعدادات سيرفرك وعن الصلاحيات اللي بتديها للبوت. البوت بيتصرف حسب الإعدادات دي.', 'You are responsible for your server settings and for the permissions you give the bot. The bot acts according to those settings.'),
                L(req, 'مش بنتحمل مسؤولية أي خسارة ناتجة عن استخدام البوت أو عن توقف الخدمة.', 'We are not responsible for any loss caused by using the bot or by the service being unavailable.'),
            ],
        ],
        [
            L(req, 'التغييرات', 'Changes'),
            [
                L(req, 'ممكن المميزات تتغير أو تتوقف مع الوقت، والصفحة دي بتتحدث لما يحصل كده. تاريخ آخر تحديث فوق.', 'Features may change or be retired over time, and this page is updated when they do. The date at the top is the latest version.'),
            ],
        ],
        [
            L(req, 'التواصل', 'Contact'),
            [
                L(req, 'لأي سؤال، كلم المطور في سيرفر RAZE أو افتح تذكرة مع البوت في سيرفرك.', 'For any question, reach the developer in the RAZE server or open a ticket with the bot in your server.'),
            ],
        ],
    ];
    res.send(site(req, { title: L(req, 'الشروط', 'Terms'), content: legalPage(req, { title: L(req, 'شروط الاستخدام', 'Terms of use'), sections }), active: '' }));
}

export function registerSite(app) {
    app.get('/', homePage);
    app.get('/commands', commandsPagePublic);
    app.get('/faq', faqPage);
    app.get('/privacy', privacyPage);
    app.get('/terms', termsPage);
}

export { homePage, commandsPagePublic, faqPage, privacyPage, termsPage };
