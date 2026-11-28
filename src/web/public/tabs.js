// tabs.js — keep the active section tab visible in the scrollable tab row.
(function () {
    var active = document.querySelector('.tabs .tab-active');
    if (active && typeof active.scrollIntoView === 'function') {
        active.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
})();
