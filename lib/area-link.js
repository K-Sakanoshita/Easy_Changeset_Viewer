"use strict";

const AREA_DAY = 86400000;
const AREA_JST_OFFSET = 9 * 3600000;

function areaDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return NaN;
    const date = Date.parse(value);
    return Number.isFinite(date) && new Date(date).toISOString().slice(0, 10) === value ? date : NaN;
}

function areaTimezoneOffset(value) {
    const match = /^([+-])(0\d|1[0-4]):([0-5]\d)$/.exec(value ?? '');
    if (!match) return NaN;
    const minutes = Number(match[2]) * 60 + Number(match[3]);
    if (minutes > (match[1] === '-' ? 720 : 840)) return NaN;
    return (match[1] === '-' ? -1 : 1) * minutes * 60000;
}

function areaInputTime(value, zone, end = false) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value)) return NaN;
    if (!Number.isFinite(areaDate(value.slice(0, 10)))) return NaN;
    const clock = value.length === 16 ? value + (end ? ':59' : ':00') : value;
    return Date.parse(clock + 'Z') - areaTimezoneOffset(zone);
}

function areaUrlPeriod(query) {
    const zone = query.get('timezn') || '+09:00';
    const offset = areaTimezoneOffset(zone);
    if (Number.isFinite(offset)) {
        const utc = query.get('timebasis') === 'utc';
        const inputs = ['sttime', 'edtime'].map(key => {
            const value = query.get(key);
            if (!/^-?\d{1,12}$/.test(value ?? '')) return '';
            const date = new Date(Number(value) * 1000 + (utc ? offset : 0));
            if (!Number.isFinite(date.getTime()) || date.getFullYear() < 1000 || date.getFullYear() > 9999) return '';
            return utc
                ? date.toISOString().slice(0, 19)
                : basic.formatDate(date, 'YYYY-MM-DDThh:mm');
        });
        const first = Number(query.get('sttime'));
        const last = Number(query.get('edtime'));
        if (inputs[0] && inputs[1] && first <= last && last - first <= 366 * AREA_DAY / 1000) {
            return { start: inputs[0], end: inputs[1], zone, exactEnd: utc ? last * 1000 : null };
        }
    }
    const from = query.get('from');
    const to = query.get('to');
    if (areaDate(from) <= areaDate(to)) {
        return { start: from + 'T00:00', end: to + 'T23:59', zone: '+09:00' };
    }
    return null;
}

function canAutorunArea(bounds, start, end) {
    if (!bounds || !Number.isFinite(start) || !Number.isFinite(end) || end < start) return false;
    const [west, south, east, north] = bounds;
    return east - west <= 0.5 && north - south <= 0.5 && end - start < 31 * AREA_DAY;
}


// A conservative date handoff requires the completed search to cover whole
// JST calendar days within the destination's published recent-date window.
function recentAreaSearchDates(period, now = Date.now()) {
    if (!period) return {};
    const { start, end } = period;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start ||
        (start + AREA_JST_OFFSET) % AREA_DAY !== 0 ||
        (end + AREA_JST_OFFSET + 1000) % AREA_DAY !== 0) return {};
    const from = osmAreaLinks.japanDate(start);
    const to = osmAreaLinks.japanDate(end);
    const [allowedFrom, allowedTo] = osmAreaLinks.recentDates(from, to, now);
    return from === allowedFrom && to === allowedTo ? { from, to, source: 'ecv' } : {};
}

function addAreaSearchMenu(targetMap, getPeriod, detail = false) {
    const getView = () => {
        const view = osmAreaLinks.viewOf(targetMap, true);
        // Detail views carry the area visible after the user's latest pan or zoom.
        if (detail) view.bbox = osmAreaLinks.boundsOf(targetMap.getBounds());
        return view;
    };
    const title = LANG === 'ja' ? 'この地域をもっと調べる（日本）' : 'Explore this area (Japan)';
    const menu = osmAreaLinks.menu(['whats', 'building', 'time'], getView, {
        language: LANG, title,
        extras: name => name === 'whats' ? recentAreaSearchDates(getPeriod()) : {}
    });
    menu.classList.add('explore-area');
    osmAreaLinks.leafletControl(targetMap, menu, 'bottomleft');

    const update = () => {
        const { lat, lon } = getView();
        const lng = ((lon + 180) % 360 + 360) % 360 - 180;
        // Broad service coverage, including Okinawa and the Ogasawara Islands.
        const coverage = [[129, 30, 146, 46], [122, 24, 132, 30], [139, 24, 143, 30]];
        menu.hidden = targetMap.getZoom() < 5 ||
            !coverage.some(([west, south, east, north]) => lng >= west && lng <= east && lat >= south && lat <= north);
        if (menu.hidden) menu.open = false;
    };
    targetMap.on('moveend', update);
    update();
}
