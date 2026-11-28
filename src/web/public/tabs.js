// tabs.js — slide-in navigation drawer.
(function () {
    var d = document.getElementById('drawer'), b = document.getElementById('drawerBackdrop');
    if (!d) return;
    function set(o) { d.classList.toggle('open', o); b.classList.toggle('open', o); document.body.classList.toggle('no-scroll', o); }
    document.getElementById('menuBtn').addEventListener('click', function () { set(!d.classList.contains('open')); });
    document.getElementById('drawerClose').addEventListener('click', function () { set(false); });
    b.addEventListener('click', function () { set(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') set(false); });
})();
