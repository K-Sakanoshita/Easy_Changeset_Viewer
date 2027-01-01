(() => {
  'use strict';

  const services = {
    whats: ['https://armd-02.github.io/osm-whatsnew-japan/', 'この地域の最近の更新を見る', 'See recent updates', 'OSM What’s New Japan'],
    ecv: ['https://k-sakanoshita.github.io/Easy_Changeset_Viewer/', 'この地域の編集内容を調べる', 'Explore edits', 'Easy Changeset Viewer'],
    building: ['https://armd-02.github.io/osm-building-completeness/mesh-coverage.html', '建物の登録状況を調べる', 'Check building coverage', '建物カバー率マップ'],
    time: ['https://timemap.openacrossbase.net/', '昔の地図と見比べる', 'Compare historical maps', '少し昔の地図を見てみよう'],
  };

  function parseBounds(value) {
    if (typeof value !== 'string') return null;
    const parts = value.split(',');
    if (parts.length !== 4 || parts.some(part => !/^-?\d+(?:\.\d+)?$/.test(part))) return null;
    const [west, south, east, north] = parts.map(Number);
    return west >= -180 && east <= 180 && south >= -85.051129 && north <= 85.051129
      && west < east && south < north ? [west, south, east, north] : null;
  }

  function boundsOf(bounds) {
    return [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
  }

  function fit(map, bbox, leaflet = false) {
    const [west, south, east, north] = bbox;
    if (leaflet) map.fitBounds([[south, west], [north, east]], {padding: [16, 16], animate: false});
    else map.fitBounds([[west, south], [east, north]], {padding: 16, duration: 0});
  }

  function viewOf(map, leaflet = false, selection = null) {
    const center = selection ? selection.getCenter() : map.getCenter();
    const zoom = selection ? map.getBoundsZoom(selection) : map.getZoom();
    return {lat: center.lat, lon: center.lng, zoom: zoom - Number(leaflet),
      bbox: selection ? boundsOf(selection) : null};
  }

  function urlFor(name, view, extras = {}) {
    const url = new URL(services[name][0]);
    if (view && Number.isFinite(view.zoom) && Number.isFinite(view.lat)
        && Number.isFinite(view.lon) && Math.abs(view.lat) <= 85.051129) {
      const lat = view.lat.toFixed(6);
      const lon = (((view.lon + 180) % 360 + 360) % 360 - 180).toFixed(6);
      const zoom = Math.max(0, Math.min(22, view.zoom + Number(name === 'ecv' || name === 'building'))).toFixed(2);
      if (name === 'whats') {
        url.searchParams.set('lat', lat);
        url.searchParams.set('lon', lon);
        url.searchParams.set('zoom', zoom);
      } else {
        url.hash = [zoom, lat, lon].join('/');
      }
      const bbox = view.bbox?.map(value => Number(value.toFixed(7))).join(',');
      if (parseBounds(bbox)) url.searchParams.set('bbox', bbox);
    }
    for (const [key, value] of Object.entries(extras)) url.searchParams.set(key, value);
    return url;
  }

  function link(name, getView, {language = 'ja', about = false, extras = () => ({})} = {}) {
    const anchor = document.createElement('a');
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.textContent = about ? services[name][3] : services[name][language === 'ja' ? 1 : 2];
    const update = () => { anchor.href = urlFor(name, getView(), extras(name)); };
    update();
    anchor.addEventListener('pointerdown', update);
    anchor.addEventListener('focus', update);
    anchor.addEventListener('click', update);
    anchor.addEventListener('auxclick', update);
    return anchor;
  }

  function menu(names, getView, {language = 'ja', about = false, extras, title} = {}) {
    const menu = document.createElement('details');
    menu.className = 'osm-area-links';
    const summary = document.createElement('summary');
    summary.textContent = title || (about
      ? (language === 'ja' ? '関連サービス' : 'Related services')
      : (language === 'ja' ? 'この地域をもっと調べる' : 'Explore this area'));
    const list = document.createElement('div');
    for (const name of names) list.append(link(name, getView, {language, about, extras}));
    if (about) {
      const descriptions = {
        whats: ['最近のOSM地物の追加・更新', 'Recent additions and updates in Japan'],
        ecv: ['チェンジセットごとの編集内容', 'Inspect changesets in detail'],
        building: ['建物の登録状況（日本）', 'Building coverage in Japan'],
        time: ['年代別の地図（日本）', 'Historical maps of Japan'],
      };
      [...list.children].forEach((anchor, index) => {
        const description = document.createElement('small');
        description.textContent = descriptions[names[index]][language === 'ja' ? 0 : 1];
        anchor.append(description);
      });
    }
    menu.append(summary, list);
    return menu;
  }

  function leafletControl(map, menu, position = 'topleft') {
    const control = L.control({position});
    control.onAdd = () => {
      L.DomEvent.disableClickPropagation(menu);
      L.DomEvent.disableScrollPropagation(menu);
      menu.setAttribute('data-html2canvas-ignore', '');
      return menu;
    };
    control.addTo(map);
  }

  const japanDate = timestamp => new Date(timestamp + 9 * 3600000).toISOString().slice(0, 10);
  const day = 86400000;

  function recentDates(from, to, now = Date.now()) {
    const today = japanDate(now);
    const minimum = japanDate(now - 365 * day);
    const maximum = japanDate(now - day);
    const end = to < today ? to : maximum;
    return [from < minimum ? minimum : from, end];
  }

  function ecvDates(from, to) {
    const [start, end] = recentDates(from, to);
    if (start > end) return {};
    const seconds = (date, time) => Date.parse(date + 'T' + time + '+09:00') / 1000;
    const sttime = seconds(start, '00:00:00');
    const edtime = seconds(end, '23:59:59');
    return Number.isFinite(sttime) && Number.isFinite(edtime)
      ? {sttime, edtime, timezn: '+09:00', timebasis: 'utc'} : {};
  }

  window.osmAreaLinks = {parseBounds, boundsOf, fit, viewOf, urlFor, link, menu, leafletControl,
    japanDate, recentDates, ecvDates};
})();
