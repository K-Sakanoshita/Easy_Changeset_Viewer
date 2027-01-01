/*	Main Process */
"use strict";

// Global Variable
var map, mMap;				// leaflet map object
var Conf = {};			// Config Praams
var basic = new Basic();
const LANG = (window.navigator.userLanguage || window.navigator.language || window.navigator.browserLanguage).substr(0, 2) == "ja" ? "ja" : "en";
const params = new URLSearchParams(window.location.search);

// initialize leaflet
window.onload = function () {
    console.log("Welcome to Easy Changeset Viewer.")
    var url = "./data/config.json"
    var xhr = new XMLHttpRequest()
    xhr.open('GET', url)
    xhr.send()
    xhr.onreadystatechange = function () {
        if (xhr.readyState === 4 && xhr.status === 200) {
            let arg = JSON.parse(xhr.responseText)
            Object.keys(arg).forEach(key1 => {
                Conf[key1] = {};
                Object.keys(arg[key1]).forEach((key2) => Conf[key1][key2] = arg[key1][key2]);
            })
            easycs.init()
        }
    }
}

// classic scripts で共有するDOM参照を、各要素の生成後に init() で代入する
var mapid, mMapid, basemenu, view_btn, start_datetime, end_datetime, timezones, StatusView, comments;
const DETAIL_EDIT_COLORS = { created: '#79B800', modified: '#FF00EA', deleted: '#FF0000' };

function detailEditAction(edit) {
    if (!edit) return 'edited';
    if (edit.deleted) return 'deleted';
    return edit.firstVersion === 1 ? 'created' : 'modified';
}

function detailFeatureStyle(feature, tagEdits) {
    const color = DETAIL_EDIT_COLORS[detailEditAction(tagEdits.get(feature.properties?.id))];
    return { color: color ?? '#0033FF', fillColor: color ?? '#FFCC00', weight: 3, fillOpacity: 0.3 };
}

function buildDetailHeader(title) {
    const heading = document.createElement('div');
    heading.className = 'detail-playback-heading';
    const appName = document.createElement('strong');
    appName.textContent = title.app;
    const mapping = document.createElement('span');
    mapping.className = 'mapping';
    if (title.fallback) {
        mapping.textContent = title.fallback;
    } else {
        const mapper = document.createElement('strong');
        mapper.textContent = title.username;
        mapping.append('Mapping by ', mapper);
    }
    heading.append(appName, mapping);
    if (title.period) {
        const period = document.createElement('span');
        period.className = 'period';
        period.textContent = title.period;
        heading.append(period);
    }
    return heading;
}

function startSavedDetailAnimation(viewer) {
    const data = JSON.parse(document.getElementById('animation-data').textContent);
    mMapid = document.getElementById('mMapid');
    mMap = L.map(mMapid, {
        preferCanvas: true, zoomControl: false, minZoom: 1, maxZoom: 21,
        center: data.center, zoom: data.zoom, zoomSnap: 0.25, zoomDelta: 0.25
    });
    mMap.attributionControl.addAttribution('<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>');
    viewer.savedAnimation = true;
    if (data.animationPhoto) {
        const photo = data.animationPhoto;
        viewer.animationPhotoConfig = photo;
        viewer.animationBasemap = L.tileLayer(photo.url, {
            attribution: photo.copyright, minZoom: photo.minZoom, maxNativeZoom: photo.maxNativeZoom, maxZoom: 21
        });
        viewer.animationPhotoCoverage = new Map();
    }
    viewer.detailTagEdits = new Map(data.edits);
    viewer.detailChangesetTags = new Map(data.changesetTags);
    viewer.screenshotParams = { changesetId: data.changesetId };
    viewer.screenshotButton = {};
    const pointToLayer = (_feature, latlng) => L.circleMarker(latlng, { radius: 4 });
    viewer.detailLayer = L.geoJSON(data.geometry, {
        pointToLayer, style: feature => detailFeatureStyle(feature, viewer.detailTagEdits)
    }).addTo(mMap);
    viewer.deletedDetailLayer = L.geoJSON(data.deletedGeometry, { pointToLayer });
    const button = L.control({ position: 'topright' });
    button.onAdd = () => {
        viewer.animationButton = document.createElement('button');
        viewer.animationButton.type = 'button';
        viewer.animationButton.textContent = 'Animation';
        viewer.animationButton.addEventListener('click', () => viewer.toggleDetailAnimation());
        L.DomEvent.disableClickPropagation(viewer.animationButton);
        return viewer.animationButton;
    };
    button.addTo(mMap);
    const legend = L.control({ position: 'bottomright' });
    legend.onAdd = () => document.getElementById('legend').content.firstElementChild.cloneNode(true);
    legend.addTo(mMap);
    viewer.toggleDetailAnimation();
}

/**
 * Helper that retrieves a required element by id.
 * Throws a clear error if the element is not found.
 * @param {string} id - element id
 * @returns {HTMLElement}
 */
function getRequiredElement(id) {
    const el = document.getElementById(id);
    if (!el) {
        throw new Error(`Required element with id '${id}' not found`);
    }
    return el;
}

class EasyChangeset {
    constructor() {
        this.busy = false;
    }

    init() {
        // set window size
        let height = window.innerHeight;
        document.documentElement.style.setProperty('--vh', height / 100 + 'px');
        this.initDetailsResize();
        this.initMappersResize();
        // Initialize static DOM elements using required element lookup
        mapid = getRequiredElement('mapid');
        mMapid = getRequiredElement('mMapid');
        comments = getRequiredElement('comments');
        const rect = mapid.getBoundingClientRect();
        mMapid.style.top = rect.top + window.scrollY + 'px';
        const loadingOverlay = document.getElementById("detailLoading");
        if (loadingOverlay !== null) loadingOverlay.style.top = rect.top + window.scrollY + 'px';

        // set map layer
        let def = Conf.default;
        let maps = [], layer = {};
        const createTileLayer = function(tileConfig, options = {}) {
            let params = { "attribution": tileConfig.copyright, maxZoom: def.MaxZoom, "maxNativeZoom": tileConfig.maxNativeZoom, ...options };
            if (tileConfig.filter !== void 0) {
                params.filter = tileConfig.filter;
                return L.tileLayer.colorFilter(tileConfig.url, params);
            }
            return L.tileLayer(tileConfig.url, params);
        };
        Object.keys(Conf.tile).forEach(key => {
            layer[Conf.tile[key].name] = createTileLayer(Conf.tile[key]);
            maps.push(layer[Conf.tile[key].name]);
        });
        if (Conf.animationPhoto) {
            const photo = Conf.animationPhoto;
            layer[photo.name] = createTileLayer(photo, { minZoom: photo.minZoom });
        }
        map = L.map('mapid', {
            "zoomControl": false, "center": def.DefaultCenter, "zoom": def.Zoom, "minZoom": def.MinZoom,
            "zoomSnap": def.ZoomSnap, "zoomDelta": def.ZoomSnap
        });
        L.control.layers(layer, null, { position: 'bottomright' }).addTo(map);
        maps[0].addTo(map);
        new L.Hash(map);
        const requestedBounds = osmAreaLinks.parseBounds(params.get('bbox'));
        if (requestedBounds) {
            osmAreaLinks.fit(map, requestedBounds, true);
            this.requestedBounds = requestedBounds;
            map.on('moveend', () => {
                this.requestedBounds = null;
                if (!params.has('bbox')) return;
                params.delete('bbox');
                history.replaceState(history.state, '', location.pathname + '?' + params + location.hash);
            });
        }

        // make miniMap
        mMap = L.map('mMapid', {
            // 保存時も詳細地図のベクターを同じ位置に描画する。
            "preferCanvas": true,
            "zoomControl": false, "center": def.DefaultCenter, "zoom": def.Zoom, "minZoom": def.MinZoom,
            "zoomSnap": def.ZoomSnap, "zoomDelta": def.ZoomSnap
        });
        const toggleControl = L.control({ position: 'topright' });
        toggleControl.onAdd = () => {
            const div = L.DomUtil.create('div', 'leaflet-control-custom-button');
            div.setAttribute('data-html2canvas-ignore', '');
            div.innerHTML = `<button type="button">Screenshot</button><button type="button">Animation</button><button type="button">Save</button><button type="button">Close</button>`;
            const [screenshotButton, animationButton, saveButton, closeButton] = div.children;
            this.screenshotButton = screenshotButton;
            this.animationButton = animationButton;
            this.animationSaveButton = saveButton;
            saveButton.disabled = true;
            saveButton.addEventListener('click', () => this.saveDetailAnimation());
            animationButton.disabled = true;
            animationButton.addEventListener('click', () => this.toggleDetailAnimation());
            screenshotButton.disabled = true;
            screenshotButton.addEventListener('click', () => this.saveDetailScreenshot(screenshotButton));
            closeButton.addEventListener('click', () => this.closeDetail());
            L.DomEvent.disableClickPropagation(div);
            return div;
        };
        toggleControl.addTo(mMap);
        const legendControl = L.control({ position: 'bottomright' });
        legendControl.onAdd = () => {
            const legend = L.DomUtil.create('div', 'detail-animation-legend');
            for (const [action, label] of [['created', 'Created'], ['modified', 'Modified']]) {
                const row = document.createElement('div');
                const swatch = document.createElement('span');
                swatch.style.backgroundColor = DETAIL_EDIT_COLORS[action];
                row.append(swatch, label);
                legend.append(row);
            }
            return legend;
        };
        legendControl.addTo(mMap);
        // A Leaflet layer instance cannot be shared safely by two maps.
        createTileLayer(Conf.tile[def.tile], { crossOrigin: 'anonymous' }).addTo(mMap);
        if (def.tile !== 'OSM_Standard' && Conf.tile.OSM_Standard) {
            this.animationStreetMap = createTileLayer(Conf.tile.OSM_Standard, { zIndex: 2 });
        }
        if (Conf.animationPhoto) {
            this.animationPhotoConfig = Conf.animationPhoto;
            this.animationBasemap = createTileLayer(this.animationPhotoConfig, {
                zIndex: 3, minZoom: this.animationPhotoConfig.minZoom
            });
            this.animationPhotoCoverage = new Map();
        }

        // set datetime window
        let control = L.control({ position: "topleft" });			// Add BaseMenu
        control.onAdd = function () {
            this.ele = L.DomUtil.create('div', "info datetime-menu");
            this.ele.id = "basemenu";
            return this.ele;
        };
        control.addTo(map);
        // After Leaflet creates the element, retrieve it explicitly
        basemenu = getRequiredElement('basemenu');
        basemenu.innerHTML = Conf.basemenu.html;
        // Elements created by the Leaflet control
        view_btn = getRequiredElement('view_btn');
        start_datetime = getRequiredElement('start_datetime');
        end_datetime = getRequiredElement('end_datetime');
        timezones = getRequiredElement('timezones');
        StatusView = getRequiredElement('StatusView');

        // イベント登録
        let dom = document.getElementById("basemenu");
        if (!basic.isSmartPhone()) {
            dom.addEventListener("mouseover", function () { map.scrollWheelZoom.disable(); map.dragging.disable(); }, false);
            dom.addEventListener("mouseleave", function () { map.scrollWheelZoom.enable(); map.dragging.enable(); }, false);
            view_btn.addEventListener("click", (e) => { this.viewChangeset() });
        } else {
            dom.addEventListener("touchmove", (e) => { map.scrollWheelZoom.disable(); map.dragging.disable() });
            dom.addEventListener("touchend", (e) => { map.scrollWheelZoom.enable(); map.dragging.enable() });
            view_btn.addEventListener("touchstart", (e) => { this.viewChangeset() });
        };

        const allowedOffset = /^(?:-(?:0[0-9]|1[0-2])|\+(?:0[0-9]|1[0-3])):00$/;
        const timezn = allowedOffset.test(params.get('timezn')) ? params.get('timezn') : '+09:00';
        const offset = Number(timezn.slice(0, 3)) * 3600000;
        const start = Number(params.get('sttime'));
        const end = Number(params.get('edtime'));
        const validPeriod = /^\d+$/.test(params.get('sttime')) && /^\d+$/.test(params.get('edtime'))
            && start <= end && end <= Math.ceil(Date.now() / 1000) && end - start <= 366 * 86400;
        start_datetime.step = end_datetime.step = '1';
        if (validPeriod && params.get('timebasis') === 'utc') {
            const localValue = seconds => new Date(seconds * 1000 + offset).toISOString().slice(0, 19);
            start_datetime.value = localValue(start);
            end_datetime.value = localValue(end);
        } else if (validPeriod) {
            start_datetime.value = basic.formatDate(new Date(parseInt(params.get("sttime")) * 1000), "YYYY-MM-DDThh:mm");
            end_datetime.value = basic.formatDate(new Date(parseInt(params.get("edtime")) * 1000), "YYYY-MM-DDThh:mm");
            timezones.value = params.get("timezn");
        } else {
            const wallNow = Date.now() + offset;
            start_datetime.value = new Date(wallNow - 2 * 86400000).toISOString().slice(0, 16);
            end_datetime.value = new Date(wallNow).toISOString().slice(0, 16);
        }
        const updateDatetimeLimits = () => {
            start_datetime.max = end_datetime.value;
            end_datetime.min = start_datetime.value;
        };
        start_datetime.addEventListener("change", updateDatetimeLimits);
        end_datetime.addEventListener("change", updateDatetimeLimits);
        updateDatetimeLimits();

        // timezone
        const addSelect = function(domid, text, value) {
            let dom = document.getElementById(domid);
            let newopt = document.createElement("option");
            var optlst = Array.prototype.slice.call(dom.options);
            let already = false;
            newopt.text = text;
            newopt.value = value;
            already = optlst.some(opt => opt.value == value);
            if (!already) dom.appendChild(newopt);
        }

        for (let i = -12; i < 14; i++) {
            let num = ("0" + Math.abs(i) + ":00").slice(-5);
            num = (i < 0 ? "-" : "+") + num;
            addSelect("timezones", num, num);
        };
        timezones.value = timezn;
        this.invalidLinkedPeriod = (params.has('sttime') || params.has('edtime')) && !validPeriod;

        const language = (params.get('lang') || navigator.language).startsWith('ja') ? 'ja' : 'en';
        const names = ['whats', 'building', 'time'];
        const extras = service => service === 'whats' ? this.recentUpdatesDates() : {};
        for (const instance of [map, mMap]) {
            const menu = osmAreaLinks.menu(names, () => osmAreaLinks.viewOf(instance, true), {
                language, extras,
                title: language === 'ja' ? 'この地域をもっと調べる（日本）' : 'Explore this area (Japan)',
            });
            osmAreaLinks.leafletControl(instance, menu, 'bottomleft');
        }
        document.querySelector('header').after(osmAreaLinks.menu(names, () => null, {language, about: true}));
        this.runUrlParameters();
    }

    recentUpdatesDates() {
        const start = basic.searchTime(start_datetime.value, false);
        const end = basic.searchTime(end_datetime.value, true);
        if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) return {};
        const from = osmAreaLinks.japanDate(start);
        const to = osmAreaLinks.japanDate(end);
        if (start !== Date.parse(from + 'T00:00:00+09:00')
            || end !== Date.parse(to + 'T23:59:59+09:00')) return {};
        const [minimum, maximum] = osmAreaLinks.recentDates(from, to);
        return minimum === from && maximum === to ? {from, to, source: 'ecv'} : {};
    }

    // 外部連携用URLパラメータを実行する
    runUrlParameters() {
        const changesetId = params.get("changeset");
        if (changesetId !== null) {
            if (/^[1-9]\d{0,15}$/.test(changesetId) && Number.isSafeInteger(Number(changesetId))) {
                this.viewDetail({ changesetId: changesetId, fitBounds: true });
            } else {
                this.writeComment("The changeset parameter must be a positive integer.");
            }
            return;
        }

        if (params.get("autorun") === "1") {
            const bounds = this.requestedBounds || osmAreaLinks.boundsOf(map.getBounds());
            const [west, south, east, north] = bounds;
            if (!osmAreaLinks.parseBounds(bounds.join(',')) || east - west > 0.5 || north - south > 0.5
                || this.invalidLinkedPeriod) {
                const message = '自動検索には有効な期間と狭い地図範囲が必要です。 / Zoom in and check dates before searching.';
                this.writeComment(message);
                StatusView.textContent = message;
                return;
            }
            this.viewChangeset(true);
        }
    }

    // 表示中のチェンジセット詳細とURLを同期する
    syncChangesetUrl(changesetId) {
        if (changesetId === null || changesetId === undefined) {
            params.delete("changeset");
        } else {
            params.set("changeset", String(changesetId));
        }
        const query = params.toString();
        const url = location.pathname + (query === "" ? "" : "?" + query) + location.hash;
        history.replaceState(history.state, "", url);
    }

    // 画面下部の一覧・コメント欄を上下ドラッグでリサイズする
    initDetailsResize() {
        const details = document.getElementById("details");
        const handle = document.getElementById("detailsResizeHandle");
        const header = document.querySelector("header");
        const minDetailsHeight = 96;
        const minMapHeight = 120;
        let activePointerId = null;

        const updateAriaRange = () => {
            const headerHeight = header.getBoundingClientRect().height;
            handle.setAttribute("aria-valuemin", Math.round(minDetailsHeight / window.innerHeight * 100));
            handle.setAttribute("aria-valuemax", Math.round((window.innerHeight - headerHeight - minMapHeight) / window.innerHeight * 100));
        };
        updateAriaRange();

        const resize = (height) => {
            const headerHeight = header.getBoundingClientRect().height;
            const maxDetailsHeight = Math.max(minDetailsHeight, window.innerHeight - headerHeight - minMapHeight);
            const nextHeight = Math.min(maxDetailsHeight, Math.max(minDetailsHeight, height));
            document.body.style.setProperty("--details-height", nextHeight + "px");
            const percent = Math.round(nextHeight / window.innerHeight * 100);
            handle.setAttribute("aria-valuenow", percent);
            map.invalidateSize({ pan: false });
            if (mMap !== undefined) mMap.invalidateSize({ pan: false });
        };

        handle.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) return;
            activePointerId = event.pointerId;
            handle.classList.add("is-dragging");
            document.body.classList.add("is-resizing-details");
            event.preventDefault();
        });
        window.addEventListener("pointermove", (event) => {
            if (event.pointerId !== activePointerId) return;
            resize(window.innerHeight - event.clientY);
        });
        const stopResize = (event) => {
            if (event.pointerId !== activePointerId) return;
            activePointerId = null;
            handle.classList.remove("is-dragging");
            document.body.classList.remove("is-resizing-details");
        };
        window.addEventListener("pointerup", stopResize);
        window.addEventListener("pointercancel", stopResize);
        handle.addEventListener("keydown", (event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            const step = event.shiftKey ? 40 : 10;
            const direction = event.key === "ArrowUp" ? 1 : -1;
            resize(details.getBoundingClientRect().height + step * direction);
            event.preventDefault();
        });
        window.addEventListener("resize", () => {
            updateAriaRange();
            resize(details.getBoundingClientRect().height);
        });
    }

    // マッパー一覧の右端を左右ドラッグでリサイズする
    initMappersResize() {
        const details = document.getElementById("details");
        const mappers = document.getElementById("mappers");
        const handle = document.getElementById("mappersResizeHandle");
        const minMappersWidth = 10;
        const minCommentsWidth = 120;
        let activePointerId = null;

        const updateAriaRange = () => {
            const maxWidth = Math.max(minMappersWidth, details.clientWidth - handle.offsetWidth - minCommentsWidth);
            handle.setAttribute("aria-valuemin", minMappersWidth);
            handle.setAttribute("aria-valuemax", maxWidth);
            handle.setAttribute("aria-valuenow", Math.round(mappers.getBoundingClientRect().width));
        };

        const resize = (width) => {
            const maxWidth = Math.max(minMappersWidth, details.clientWidth - handle.offsetWidth - minCommentsWidth);
            const nextWidth = Math.min(maxWidth, Math.max(minMappersWidth, width));
            mappers.style.width = nextWidth + "px";
            handle.setAttribute("aria-valuenow", Math.round(nextWidth));
        };
        updateAriaRange();

        handle.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) return;
            activePointerId = event.pointerId;
            handle.classList.add("is-dragging");
            document.body.classList.add("is-resizing-mappers");
            event.preventDefault();
        });
        window.addEventListener("pointermove", (event) => {
            if (event.pointerId !== activePointerId) return;
            resize(event.clientX - mappers.getBoundingClientRect().left);
        });
        const stopResize = (event) => {
            if (event.pointerId !== activePointerId) return;
            activePointerId = null;
            handle.classList.remove("is-dragging");
            document.body.classList.remove("is-resizing-mappers");
        };
        window.addEventListener("pointerup", stopResize);
        window.addEventListener("pointercancel", stopResize);
        handle.addEventListener("keydown", (event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            const step = event.shiftKey ? 40 : 10;
            const direction = event.key === "ArrowRight" ? 1 : -1;
            resize(mappers.getBoundingClientRect().width + step * direction);
            event.preventDefault();
        });
        window.addEventListener("resize", () => {
            updateAriaRange();
            if (mappers.style.width !== "") resize(mappers.getBoundingClientRect().width);
        });
    }

    // チェンジセットを取得して表示する
    viewChangeset(automatic = false) {
        const searchBounds = this.requestedBounds;
        if (!start_datetime.reportValidity() || !end_datetime.reportValidity()) return;
        const startDate = basic.searchTime(start_datetime.value, false);
        const endDate = basic.searchTime(end_datetime.value, true);
        if (!Number.isFinite(startDate) || !Number.isFinite(endDate) || endDate < startDate) {
            this.writeComment("The end date/time must be later than the start date/time. Please check the inputs.");
            return;
        }
        if (!this.busy) {
            this.busy = true;
            view_btn.setAttribute("disabled", true);
            StatusView.innerHTML = "now working..";
            let ll = map.getCenter();
            map.setView({ lat: ll.lat, lng: calcLng(ll.lng) });
            cmapper.clearMapper();
            cmarker.clearMarker();
            cchange.readChangeset(searchBounds, automatic ? 10 : Infinity).then(changesets => {
                cmapper.makeMappers(changesets);
                cmarker.writeMarkers(changesets);
                cmapper.writeMappers();
                map.scrollWheelZoom.enable(); map.dragging.enable();
            }).catch(error => {
                this.writeComment(error.message);
            }).finally(() => {
                view_btn.removeAttribute("disabled");
                StatusView.innerHTML = "";
                this.busy = false;
            });
        }

        function calcLng(lng) {
            if (lng >= 180) return (lng % 360) - 360;
            if (lng < -180) return (lng % 360) + 360;
            return lng;
        }
    }

    getVisibleMapperChangesets(username) {
        return cmapper.getMapperbyName(username)?.view
            ? cchange.changesets.filter((el) => el.getAttribute("user") === username)
            : [];
    }

    // 指定ユーザーの表示中ChangeSetの合同bboxを計算する（issue #9）
    // 描画対象は抽出時点で確定するため、その後のパン/ズームに依存しない。
    getDetailBbox(visible) {
        const PAD = 0.0005; // 境界のオブジェクトを漏らさないための余白(約50m)
        const wrap = (lng) => ((lng + 180) % 360 + 360) % 360 - 180;
        let bbox;
        if (visible.length > 0) {
            // 経度を現在地の中心基準で正規化し、反経線をまたぐ場合も正しく合同する
            const ref = wrap(map.getCenter().lng);
            const norm = (lng) => ref + ((((lng - ref) % 360) + 540) % 360 - 180);
            let s = Infinity, n = -Infinity, w = Infinity, e = -Infinity;
            visible.forEach((el) => {
                s = Math.min(s, parseFloat(el.getAttribute("min_lat")));
                n = Math.max(n, parseFloat(el.getAttribute("max_lat")));
                let wl = norm(parseFloat(el.getAttribute("min_lon")));
                let el2 = norm(parseFloat(el.getAttribute("max_lon")));
                let lo = wl, hi = el2;
                if (el2 - wl > 180) { lo = el2 - 360; hi = wl; }
                else if (wl - el2 > 180) { lo = wl; hi = el2 + 360; }
                w = Math.min(w, lo);
                e = Math.max(e, hi);
            });
            bbox = [s - PAD, w - PAD, n + PAD, e + PAD];
            bbox[0] = Math.max(bbox[0], -90);
            bbox[2] = Math.min(bbox[2], 90);
            if (bbox[3] > 180) bbox[3] -= 360;
            if (bbox[1] < -180) bbox[1] += 360;
        } else {
            const b = map.getBounds();
            bbox = [b.getSouth() - PAD, b.getWest() - PAD, b.getNorth() + PAD, b.getEast() + PAD];
        }
        return bbox;
    }

    // チェンジセットの詳細を別地図上で表示する
    viewDetail(params) {
        if (!this.busy) {
            this.stopDetailAnimation();
            this.busy = true;
            this.screenshotButton.disabled = true;
            this.animationButton.disabled = true;
            this.animationSaveButton.disabled = true;
            let buttons = document.querySelectorAll("#buttons button");
            const spinner = document.getElementById("detailSpinner");
            const loadingOverlay = document.getElementById("detailLoading");
            const directChangeset = buttons.length === 0 && params.changesetId !== undefined;
            const serverLabel = document.getElementById(directChangeset ? 'detailLoadingServer' : 'detailPopupServer');
            if (serverLabel) serverLabel.textContent = 'Loading changeset details...';
            for (let button of buttons) { button.setAttribute("disabled", true); }
            if (spinner !== null) spinner.hidden = false;
            if (directChangeset) {
                mMapid.style.display = 'block';
                mMap.invalidateSize();
                if (loadingOverlay !== null) loadingOverlay.hidden = false;
            }
            StatusView.innerHTML = "now working..";
            const fetcher = new OSMChangesetPolygonFetcher((api, url) => {
                if (serverLabel) serverLabel.textContent = `${api} · ${new URL(url).host}`;
            });
            let request;
            if (params.changesetId !== undefined) {
                request = fetcher.getFullDataFromChangeset(params.changesetId);
            } else if (params.username !== undefined) {
                const visible = this.getVisibleMapperChangesets(params.username);
                params.bbox = this.getDetailBbox(visible);
                params.latestClosedAt = visible.reduce((latest, changeset) => {
                    if (changeset.getAttribute('open') !== 'false') return latest;
                    const closedAt = Date.parse(changeset.getAttribute('closed_at'));
                    return Number.isFinite(closedAt) ? Math.max(latest, closedAt) : latest;
                }, -Infinity);
                request = fetcher.getFullDataFromUserName(params);
            }
            if (request !== undefined) {
                request.then(({ geojson, deletedFeatures = [], tagEdits }) => {
                    this.detailLayer?.remove();
                    this.detailLayer = this.createDetailLayer(geojson, tagEdits);
                    this.deletedDetailLayer = L.geoJSON({ type: 'FeatureCollection', features: deletedFeatures }, {
                        pointToLayer: this.detailLayer.options.pointToLayer
                    });
                    this.showDetailLayers(params.fitBounds === true);
                    this.detailTagEdits = tagEdits;
                    const ids = new Set(geojson.features.map(feature => String(feature.properties?.changeset)));
                    if (params.changesetId !== undefined) ids.add(String(params.changesetId));
                    this.detailChangesetTags = new Map(cchange.changesets.filter(changeset => ids.has(changeset.getAttribute('id')))
                        .map(changeset => [changeset.getAttribute('id'), Object.fromEntries(
                            Array.from(changeset.querySelectorAll('tag'))
                                .filter(tag => ['comment', 'created_by'].includes(tag.getAttribute('k')))
                                .map(tag => [tag.getAttribute('k'), tag.getAttribute('v')])
                        )]));
                    this.screenshotParams = { tz: timezones.value, ...params };
                    this.screenshotButton.disabled = false;
                    this.syncChangesetUrl(params.changesetId);
                }).catch(error => {
                    const message = error?.message || String(error);
                    if (/(timeout|timed out|time out|504|524)/i.test(`${error?.name || ""} ${message}`)) {
                        alert("The detail request timed out.\nPlease try again later or use a shorter time range.");
                    }
                    this.writeComment(message);
                    if (directChangeset) mMapid.style.display = 'none';
                }).finally(() => {
                    for (let button of buttons) { button.removeAttribute("disabled"); }
                    if (spinner !== null) spinner.hidden = true;
                    if (directChangeset && loadingOverlay !== null) loadingOverlay.hidden = true;
                    this.busy = false;
                    this.animationButton.disabled = !this.hasDetailAnimation();
                    this.animationSaveButton.disabled = this.animationButton.disabled;
                    StatusView.innerHTML = "";
                });
            } else {
                for (let button of buttons) { button.removeAttribute("disabled"); }
                if (spinner !== null) spinner.hidden = true;
                if (directChangeset && loadingOverlay !== null) loadingOverlay.hidden = true;
                this.busy = false;
                StatusView.innerHTML = "";
            }
        }
    }

    async screenshotTitle({ username, stdate, eddate, changesetId, tz }) {
        const app = 'Easy Changeset Viewer';
        if (changesetId !== undefined) {
            const cached = cchange.changesets.find(el => el.getAttribute('id') === String(changesetId));
            let info;
            if (cached) {
                info = Object.fromEntries(['user', 'created_at', 'closed_at'].map(key => [key, cached.getAttribute(key)]));
            } else {
                try {
                    const response = await fetch(`https://api.openstreetmap.org/api/0.6/changeset/${changesetId}.json`);
                    if (!response.ok) throw new Error(response.statusText);
                    info = (await response.json()).changeset;
                } catch (error) {
                    console.warn('Could not load changeset title', error);
                    return { app, fallback: `Changeset #${changesetId}` };
                }
            }
            username = info.user;
            const offset = (tz[0] === '-' ? -1 : 1) * (Number(tz.slice(1, 3)) * 60 + Number(tz.slice(4)));
            const localTime = value => new Date(Date.parse(value) + offset * 60000).toISOString();
            stdate = localTime(info.created_at);
            eddate = info.closed_at ? localTime(info.closed_at) : '';
        }
        const format = value => value.slice(0, 16).replaceAll('-', '/').replace('T', ' ');
        return { app, username, period: `(${format(stdate)} - ${eddate ? format(eddate) : 'open'})` };
    }

    addScreenshotTitle(mapCanvas, title) {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const scale = window.devicePixelRatio || 1;
        const width = mapCanvas.width / scale - 24;
        const label = (text, font, color) => {
            ctx.font = font;
            return { text, font, color, size: ctx.measureText(text).width };
        };
        const muted = '#c7c9d6';
        const groups = [
            [label(title.app, 'bold 20px sans-serif', '#fff')],
            title.fallback ? [label(title.fallback, '14px sans-serif', muted)] : [
                label('Mapping by ', '14px sans-serif', muted),
                label(title.username, 'bold 14px sans-serif', '#83d9ff')
            ]
        ];
        if (title.period) groups.push([label(title.period, '13px sans-serif', muted)]);

        const sizes = groups.map(labels => labels.reduce((sum, item) => sum + item.size, 0));
        const singleRowWidth = sizes.reduce((sum, size) => sum + size, 0) + 28 + (title.period ? 10 : 0);

        // 1行に収まらない場合は、まずアプリ名の直後で折り返す。
        let x = 0;
        let row = 0;
        const layout = groups.map((labels, index) => {
            const size = sizes[index];
            const gap = index === 1 ? 28 : 10;
            if (x && ((index === 1 && singleRowWidth > width) || x + gap + size > width)) {
                row++;
                x = 0;
            }
            if (x) x += gap;
            const group = { labels, x: 12 + x, y: 22 + row * 22, divider: index === 1 && x > 0 };
            x += size;
            return group;
        });
        const height = Math.ceil((44 + row * 22) * scale);
        canvas.width = mapCanvas.width;
        canvas.height = mapCanvas.height + height;
        ctx.fillStyle = '#222233';
        ctx.fillRect(0, 0, canvas.width, height);
        ctx.save();
        ctx.scale(scale, scale);
        ctx.textBaseline = 'middle';
        for (const group of layout) {
            if (group.divider) {
                ctx.fillStyle = '#676779';
                ctx.fillRect(group.x - 14, group.y - 10, 1, 20);
            }
            let left = group.x;
            for (const item of group.labels) {
                ctx.font = item.font;
                ctx.fillStyle = item.color;
                ctx.fillText(item.text, left, group.y, width + 12 - left);
                left += item.size;
            }
        }
        ctx.restore();
        ctx.drawImage(mapCanvas, 0, height);
        return canvas;
    }

    async saveDetailScreenshot(button) {
        button.disabled = true;
        this.animationButton.disabled = true;
        const image = (async () => {
            const tiles = Array.from(mMapid.querySelectorAll('img.leaflet-tile'));
            const [title] = await Promise.all([this.screenshotTitle(this.screenshotParams), ...tiles.map(tile => tile.decode())]);
            const canvas = await window.html2canvas(mMapid, {
                useCORS: true,
                logging: false
            });
            return this.addScreenshotTitle(canvas, title);
        })();
        // Start the clipboard write while the click still has user activation.
        const copy = navigator.clipboard?.write && typeof ClipboardItem !== 'undefined'
            ? navigator.clipboard.write([new ClipboardItem({
                'image/png': image.then(canvas => new Promise((resolve, reject) => {
                    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG conversion failed')), 'image/png');
                }))
            })]).then(() => true, error => {
                console.error('Could not copy detail screenshot', error);
                return false;
            })
            : Promise.resolve(false);
        try {
            const canvas = await image;
            const link = document.createElement('a');
            link.download = 'changeset-detail.png';
            link.href = canvas.toDataURL('image/png');
            link.click();
            if (!await copy) {
                alert(LANG === 'ja' ? '画像をダウンロードしましたが、クリップボードにコピーできませんでした。' : 'The image was downloaded, but could not be copied to the clipboard.');
            }
        } catch (error) {
            console.error('Could not save detail screenshot', error);
            alert(LANG === 'ja' ? 'スクリーンショットを保存できませんでした。' : 'Could not save the screenshot.');
        } finally {
            button.disabled = this.busy || !this.detailLayer || !!this.detailAnimation;
            this.animationButton.disabled = this.busy || !this.hasDetailAnimation();
        }
    }

    hasDetailAnimation() {
        return !!(this.detailLayer?.getLayers().length || this.deletedDetailLayer?.getLayers().length);
    }

    async saveDetailAnimation() {
        if (!this.hasDetailAnimation()) return;
        this.animationSaveButton.disabled = true;
        const view = this.detailAnimationView ?? { center: mMap.getCenter(), zoom: mMap.getZoom() };
        const params = this.screenshotParams;
        const changesetId = params.changesetId;
        const data = JSON.stringify({
            geometry: this.detailLayer.toGeoJSON(false),
            deletedGeometry: this.deletedDetailLayer.toGeoJSON(false),
            edits: [...this.detailTagEdits],
            changesetTags: [...this.detailChangesetTags],
            changesetId,
            center: view.center,
            zoom: view.zoom,
            animationPhoto: this.animationPhotoConfig
        }).replaceAll('<', '\\u003c');
        const methods = ['toggleDetailAnimation', 'enableAnimationSpeedControls', 'focusAnimationFeature', 'updateAnimationBasemap',
            'detailAnimationOutlines', 'stopDetailAnimation'].map(name => this[name].toString()).join(',\n');
        const legend = mMapid.querySelector('.detail-animation-legend').outerHTML;
        try {
            const leafletBase = 'https://unpkg.com/leaflet@1.9.4/dist/';
            const leafletAssets = ['leaflet.js', 'leaflet.css'].map(async asset => {
                const response = await fetch(leafletBase + asset);
                if (!response.ok) throw new Error(`Could not load ${asset}`);
                return response.text();
            });
            const [title, leafletJs, leafletCss] = await Promise.all([this.screenshotTitle(params), ...leafletAssets]);
            const heading = buildDetailHeader(title);
            const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Easy Changeset Viewer — Animation</title>
<style>
${leafletCss.replace(/<\/style/gi, '<\\/style')}
body {
    margin:0; display:flex; flex-direction:column; height:100vh; height:100dvh;
    background:#222233; color:white; font:16px system-ui,sans-serif;
}
.detail-playback-heading {
    display:flex; flex-wrap:wrap; align-items:baseline; align-content:center; gap:4px 10px; box-sizing:border-box;
    min-height:44px; padding:7px 12px; color:#c7c9d6; overflow-wrap:anywhere;
}
.detail-playback-heading > strong { color:#fff; font-size:20px; }
.detail-playback-heading .mapping { margin-left:4px; padding-left:13px; border-left:1px solid #676779; font-size:14px; }
.detail-playback-heading .mapping strong { color:#83d9ff; }
.detail-playback-heading .period { font-size:13px; }
#mMapid { flex:1; min-height:0; background:#222233; }
button { font:inherit; padding:5px 10px; }
.detail-animation-caption, .detail-animation-legend {
    background:rgba(20,24,32,.9); color:white; padding:6px 10px; border-radius:4px;
}
.leaflet-bottom .detail-animation-caption {
    margin-bottom:34px; max-width:min(32rem,calc(100vw - 40px));
    max-height:25vh; overflow:hidden; overflow-wrap:anywhere; font-size:16px; line-height:1.4;
}
.detail-animation-legend { font-size:12px; }
.detail-animation-legend span {
    display:inline-block; width:8px; height:8px; margin-right:5px; border-radius:50%;
}
</style>
<header>${heading.outerHTML}</header>
<div id="mMapid" aria-label="Changeset animation"></div>
<template id="legend">${legend}</template>
<script id="animation-data" type="application/json">${data}</script>
<script>${leafletJs.replace(/<\/script/gi, '<\\/script')}</script>
<script>
let mMap, mMapid, mapid;
const DETAIL_EDIT_COLORS = ${JSON.stringify(DETAIL_EDIT_COLORS)};
${detailEditAction.toString()}
${detailFeatureStyle.toString()}
const viewer = { ${methods} };
${startSavedDetailAnimation.toString()}
startSavedDetailAnimation(viewer);
</script>
</html>`;
            const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = changesetId === undefined ? 'changeset-animation.html' : `changeset-${changesetId}-animation.html`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) {
            console.error('Could not save animation', error);
            alert('Could not save the animation.');
        } finally {
            this.animationSaveButton.disabled = this.busy || !this.hasDetailAnimation();
        }
    }

    toggleDetailAnimation() {
        if (this.detailAnimation) {
            this.stopDetailAnimation();
            return;
        }
        const timestamp = layer => {
            const { id, timestamp } = layer.feature.properties;
            return Date.parse(this.detailTagEdits.get(id)?.timestamp ?? timestamp) || Infinity;
        };
        const layers = [...this.detailLayer.getLayers(), ...this.deletedDetailLayer.getLayers()]
            .sort((a, b) => timestamp(a) - timestamp(b));
        const changesets = new Map();
        for (const layer of layers) {
            const key = this.screenshotParams.changesetId ?? layer.feature.properties?.changeset ?? this.detailLayer;
            if (!changesets.has(key)) changesets.set(key, []);
            changesets.get(key).push(layer);
        }
        const frames = [];
        for (const [changeset, group] of changesets) {
            const id = this.screenshotParams.changesetId ?? changeset;
            const tags = this.detailChangesetTags.get(String(id));
            const comment = [tags?.comment, tags?.created_by && `in ${tags.created_by}`].filter(Boolean).join(' ');
            const caption = comment || (typeof id !== 'object' ? `Changeset #${id}` : '');
            for (const layer of group) frames.push({ layer, caption });
        }
        const captionPanel = L.DomUtil.create('div', 'detail-animation-caption');
        captionPanel.setAttribute('data-html2canvas-ignore', '');
        const captionTitle = document.createElement('strong');
        const captionComment = document.createElement('div');
        captionPanel.append(captionTitle, captionComment);
        this.animationCaption = L.control({ position: 'bottomleft' });
        this.animationCaption.onAdd = () => captionPanel;
        this.animationCaption.addTo(mMap);
        this.animationStreetMap?.addTo(mMap);
        const animation = L.layerGroup().addTo(mMap);
        this.detailAnimation = animation;
        mapid?.classList.add('animation-background-hidden');
        mMapid.classList.add('detail-animation-playing');
        this.showAnimationHeader?.(animation);
        this.enableAnimationSpeedControls?.();
        const zoom = mMap.getZoom();
        const handlers = ['dragging', 'touchZoom', 'doubleClickZoom', 'scrollWheelZoom', 'boxZoom', 'keyboard', 'tapHold']
            .map(name => mMap[name]).filter(handler => handler?.enabled());
        this.detailAnimationView = { center: mMap.getCenter(), zoom, handlers };
        for (const handler of handlers) handler.disable();
        this.detailLayer.remove();
        this.animationButton.textContent = 'Stop';
        this.screenshotButton.disabled = true;

        let frame = 0;
        const draw = () => {
            const current = frames[frame++];
            this.focusAnimationFeature(current.layer);
            const properties = current.layer.feature.properties;
            const edit = this.detailTagEdits.get(properties.id);
            const tags = (edit?.deleted ? edit.previousTags : edit?.after) ?? {};
            const key = ['highway', 'building', 'amenity', 'railway', 'waterway', 'landuse', 'natural', 'name']
                .find(key => tags[key]) ?? Object.keys(tags)[0];
            const action = detailEditAction(edit);
            const color = DETAIL_EDIT_COLORS[action] ?? '#FFFFFF';
            captionTitle.textContent = `${action} ${key ? `${key}=${tags[key]}` : properties.id}`;
            captionComment.textContent = current.caption;
            const outlines = this.detailAnimationOutlines(current.layer, animation, color);
            const point = current.layer.getLatLng?.();
            const pulse = point ? L.circleMarker(point, {
                radius: 4,
                color,
                weight: 3,
                fillColor: color,
                fillOpacity: 0.6,
                interactive: false
            }).addTo(animation) : null;
            const duration = 2000;
            let previousTime = performance.now();
            let elapsed = 0;
            if (!outlines.length && !pulse) animation.addLayer(current.layer);
            const render = now => {
                // A frame timestamp can precede the start of a segment scheduled in that frame.
                const frameTime = Math.max(previousTime, now);
                const delta = frameTime - previousTime;
                const boost = this.animationSpeedBoost?.(previousTime, frameTime) ?? 0;
                elapsed += delta + boost;
                previousTime = frameTime;
                const progress = Math.min(1, elapsed / duration);
                if (progress < 1) {
                    const fade = edit?.deleted ? Math.min(1, 3 * (1 - progress)) : 1;
                    if (pulse) {
                        pulse.setRadius(4 + 9 * Math.sin(2 * Math.PI * progress) ** 2);
                        pulse.setStyle({ opacity: fade, fillOpacity: fade * 0.6 });
                    }
                    for (const { line, points } of outlines) {
                        const edge = Math.min(1, edit?.deleted ? progress * 1.5 : progress) * (points.length - 1);
                        const index = Math.min(points.length - 2, Math.floor(edge));
                        const from = points[index];
                        const to = points[index + 1];
                        const fraction = edge - index;
                        line.setLatLngs([...points.slice(0, index + 1), [
                            from.lat + (to.lat - from.lat) * fraction,
                            from.lng + (to.lng - from.lng) * fraction
                        ]]);
                        if (edit?.deleted) line.setStyle({ opacity: fade });
                    }
                    this.detailAnimationFrame = requestAnimationFrame(render);
                    return;
                }
                for (const { line } of outlines) animation.removeLayer(line);
                if (pulse) animation.removeLayer(pulse);
                animation.removeLayer(current.layer);
                const finishedStyle = {
                    color, fillColor: color, opacity: 0.5, fillOpacity: 0.15, interactive: false
                };
                if (!edit?.deleted) L.geoJSON(current.layer.feature, {
                    style: finishedStyle,
                    pointToLayer: (_feature, latlng) => L.circleMarker(latlng, {
                        ...finishedStyle, radius: 4, fillOpacity: 0.5
                    })
                }).addTo(animation);
                if (frame === frames.length) {
                    this.detailAnimationTimer = setTimeout(() => this.stopDetailAnimation(), 900);
                } else {
                    draw();
                }
            };
            this.detailAnimationFrame = requestAnimationFrame(render);
        };
        draw();
    }

    enableAnimationSpeedControls() {
        const listeners = new AbortController();
        const options = { signal: listeners.signal };
        let shiftHeld = false;
        let touchStart;
        let boostStart = 0;
        let boostEnd = 0;
        const updateShift = event => {
            if (event.key === 'Shift') shiftHeld = event.shiftKey;
        };
        window.addEventListener('keydown', updateShift, options);
        window.addEventListener('keyup', updateShift, options);
        window.addEventListener('blur', () => { shiftHeld = false; }, options);
        mMapid.addEventListener('pointerdown', event => {
            if (event.pointerType !== 'touch' || !event.isPrimary || event.target.closest('.leaflet-control')) return;
            touchStart = { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now() };
        }, options);
        mMapid.addEventListener('pointerup', event => {
            if (touchStart?.id !== event.pointerId) return;
            const { x, y, time } = touchStart;
            touchStart = null;
            const now = performance.now();
            if (event.target.closest('.leaflet-control') || now - time > 400 ||
                Math.hypot(event.clientX - x, event.clientY - y) > 12) return;
            if (now >= boostEnd) boostStart = now;
            boostEnd = now + 2000;
        }, options);
        mMapid.addEventListener('pointercancel', () => { touchStart = null; }, options);
        this.animationSpeedBoost = (from, to) => {
            const boostedTime = shiftHeld ? to - from
                : Math.max(0, Math.min(to, boostEnd) - Math.max(from, boostStart));
            return 3 * boostedTime;
        };
        this.disableAnimationSpeedControls = () => {
            listeners.abort();
            this.animationSpeedBoost = null;
        };
    }

    async showAnimationHeader(animation) {
        const title = await this.screenshotTitle(this.screenshotParams);
        if (this.detailAnimation !== animation) return;
        const header = document.querySelector('body > header');
        const original = [...header.childNodes];
        const top = mMapid.style.top;
        header.replaceChildren(buildDetailHeader(title));
        const observer = new ResizeObserver(() => resize());
        const resize = () => {
            const height = header.getBoundingClientRect().height;
            document.body.style.setProperty('--animation-header-height', `${height}px`);
            mMapid.style.top = `${mapid.getBoundingClientRect().top + window.scrollY}px`;
            mMap.invalidateSize({ pan: false });
        };
        observer.observe(header);
        resize();
        this.restoreAnimationHeader = () => {
            observer.disconnect();
            header.replaceChildren(...original);
            document.body.style.removeProperty('--animation-header-height');
            mMapid.style.top = top;
            mMap.invalidateSize({ pan: false });
        };
    }

    focusAnimationFeature(layer) {
        const point = layer.getLatLng?.();
        const bounds = layer.getBounds?.();
        const target = point ?? (bounds?.isValid() ? bounds.getCenter() : null);
        if (!target) return;
        const maxZoom = Math.min(20, mMap.getMaxZoom());
        const fitZoom = point ? maxZoom : mMap.getBoundsZoom(bounds, false, mMap.getSize().multiplyBy(0.35));
        const zoom = Math.max(mMap.getMinZoom(), Math.min(maxZoom, fitZoom));
        this.updateAnimationBasemap(target, zoom);
        if (zoom === mMap.getZoom()) mMap.panTo(target, { animate: true, duration: 0.35 });
        else mMap.flyTo(target, zoom, { duration: 0.35 });
    }

    updateAnimationBasemap(target, zoom) {
        if (!this.animationBasemap) return;
        const { url, minZoom, maxNativeZoom } = this.animationPhotoConfig;
        const tileZoom = Math.round(zoom);
        if (tileZoom < minZoom) {
            this.animationPhotoTarget = null;
            this.animationBasemap.remove();
            return;
        }
        const z = Math.min(tileZoom, maxNativeZoom);
        const tile = mMap.project(mMap.wrapLatLng(target), z).divideBy(256).floor();
        const key = L.Util.template(url, { z, x: tile.x, y: tile.y });
        if (!this.animationPhotoCoverage.has(key)) {
            this.animationPhotoCoverage.set(key, new Promise(resolve => {
                const image = new Image();
                image.onload = () => resolve(true);
                image.onerror = () => resolve(false);
                image.src = key;
            }));
        }
        const animation = this.detailAnimation;
        this.animationPhotoTarget = key;
        this.animationPhotoCoverage.get(key).then(available => {
            if (this.detailAnimation !== animation || this.animationPhotoTarget !== key) return;
            if (available) this.animationBasemap.addTo(mMap);
            else this.animationBasemap.remove();
        });
    }

    detailAnimationOutlines(layer, animation, color) {
        if (layer instanceof L.LayerGroup) {
            return layer.getLayers().flatMap(child => this.detailAnimationOutlines(child, animation, color));
        }
        if (!(layer instanceof L.Polyline)) return [];
        const makeOutlines = latlngs => {
            if (latlngs.length < 1) return [];
            if (Array.isArray(latlngs[0])) return latlngs.flatMap(makeOutlines);
            if (latlngs.length < 2) return [];
            const points = layer instanceof L.Polygon ? [...latlngs, latlngs[0]] : latlngs;
            const line = L.polyline([], {
                color,
                weight: layer.options.weight + 1,
                interactive: false
            });
            animation.addLayer(line);
            return [{ line, points }];
        };
        return makeOutlines(layer.getLatLngs());
    }

    stopDetailAnimation() {
        if (!this.detailAnimation) return;
        clearTimeout(this.detailAnimationTimer);
        cancelAnimationFrame(this.detailAnimationFrame);
        this.disableAnimationSpeedControls?.();
        this.disableAnimationSpeedControls = null;
        this.detailAnimation.remove();
        this.animationCaption.remove();
        this.animationCaption = null;
        if (!this.savedAnimation) this.animationBasemap?.remove();
        this.animationStreetMap?.remove();
        this.detailAnimation = null;
        mapid?.classList.remove('animation-background-hidden');
        mMapid.classList.remove('detail-animation-playing');
        this.restoreAnimationHeader?.();
        this.restoreAnimationHeader = null;
        const { center, zoom, handlers } = this.detailAnimationView;
        mMap.stop().setView(center, zoom, { animate: false });
        if (this.savedAnimation) this.updateAnimationBasemap(center, zoom);
        for (const handler of handlers) handler.enable();
        this.detailAnimationView = null;
        this.detailLayer.addTo(mMap);
        this.animationButton.textContent = 'Animation';
        this.screenshotButton.disabled = false;
    }

    // チェンジセットの別地図表示を閉じる
    closeDetail() {
        this.stopDetailAnimation();
        mMap.closePopup();
        // Keep Leaflet's Canvas renderer attached across detail views.
        this.detailLayer?.remove();
        this.detailLayer = null;
        this.deletedDetailLayer = null;
        this.animationButton.disabled = true;
        this.animationSaveButton.disabled = true;
        mMapid.style.display = 'none';
        this.syncChangesetUrl(null);
    }

    // 指定したmappersリストをフィルタ表示
    filterMM(fmappers) {
        console.log("filterMM");
        cmarker.clearMarker();
        cmapper.clearComment();
        if (fmappers[0] !== undefined) {
            document.getElementById("comments").innerHTML = "";
            cmarker.writeMarkers(cchange.changesets);
            let already = [];
            fmappers.forEach(mapper => {
                if (mapper !== undefined) {
                    if (already.indexOf(mapper.name) == -1 && cmapper.getMapperbyName(mapper.name) != undefined) {
                        cmapper.writeComments(mapper.name);
                        already.push(mapper.name);
                    }
                }
            });
        }
    };

    // クリックしたマッパーを表示/非表示
    toggleMapper(rank) {
        console.log("toggleMapper");
        let line = document.getElementById(`mapper_${rank}`);
        line.classList.toggle("selected");
        let mapper = cmapper.getMapperByRank(rank);
        mapper.view = !(mapper.view);										// 表示・非表示を切り替え
        this.filterMM(cmapper.getMappersByView(true));	// 表示のみでフィルタ
    }

    // All check & clear
    controlCheck(view) {
        console.log("controlCheck");
        cmapper.mappers.forEach(mapper => {
            mapper.view = view;
            let line = document.getElementById(`mapper_${mapper.rank}`);
            line.classList[view ? "add" : "remove"]("selected");
        });
        this.filterMM(view ? cmapper.mappers : [undefined]);
    }

    // write Status in comments
    writeComment(message) {
        comments.innerHTML += message + "<br>";
        comments.scrollTo(0, comments.scrollHeight - comments.clientHeight);
    }

    buildTagDiff(edit) {
        const panel = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = 'Tag changes';
        panel.append(title);
        if (!edit || edit.before === null) {
            panel.append(document.createElement('br'), 'Previous tags are unavailable in the loaded data.');
            return panel;
        }

        const { before, after, firstVersion, lastVersion } = edit;
        title.textContent = firstVersion === 1 ? `Tags on new object (v${lastVersion})`
            : `Tag changes within this changeset (v${firstVersion} → v${lastVersion})`;
        const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
        for (const key of keys) {
            const oldValue = Object.hasOwn(before, key) ? before[key] : undefined;
            const newValue = Object.hasOwn(after, key) ? after[key] : undefined;
            if (oldValue === newValue) continue;
            const row = document.createElement('div');
            if (oldValue === undefined) row.textContent = `+ ${key}: ${newValue}`;
            else if (newValue === undefined) row.textContent = `− ${key}: ${oldValue}`;
            else row.textContent = `${key}: ${oldValue} → ${newValue}`;
            panel.append(row);
        }
        if (panel.childElementCount === 1) {
            panel.append(document.createElement('br'), 'No tag changes between these versions.');
        }
        return panel;
    }

    createDetailLayer(geojsonData, tagEdits) {
        return L.geoJSON(geojsonData, {
            style: feature => detailFeatureStyle(feature, tagEdits),
            pointToLayer: function (feature, latlng) {
                return L.circleMarker(latlng, {
                    radius: 4
                });
            },
            onEachFeature: function (feature, layer) {
                if (feature.properties) {
                    const popup = document.createElement('div');
                    const id = feature.properties.id;
                    const edit = tagEdits.get(id);
                    for (const [key, value] of Object.entries(feature.properties)) {
                        const row = document.createElement('div');
                        row.textContent = `${key}:`;
                        if (key === 'id' && /^(node|way|relation)\/\d+$/.test(value)) {
                            const link = document.createElement('a');
                            link.href = `https://osm.org/${value}`;
                            link.target = '_blank';
                            link.rel = 'noopener';
                            link.textContent = value;
                            row.append(link);
                        } else {
                            row.append(String(value));
                        }
                        popup.append(row);
                    }
                    layer.bindPopup(() => {
                        const content = document.createElement('div');
                        content.append(this.buildTagDiff(edit), document.createElement('hr'), popup);
                        return content;
                    }, { maxHeight: 280 });
                }
            }
        });
    }

    showDetailLayers(fitBounds) {
        mMapid.style.display = 'block';
        // Canvas needs the visible container size and final view before layers are attached.
        mMap.invalidateSize({ pan: false });
        if (fitBounds) {
            const bounds = this.detailLayer.getBounds().extend(this.deletedDetailLayer.getBounds());
            if (bounds.isValid()) {
                mMap.fitBounds(bounds, {
                    padding: [20, 20], maxZoom: Math.min(18, mMap.getMaxZoom()), animate: false
                });
            }
        } else {
            mMap.setView(map.getCenter(), map.getZoom(), { animate: false });
        }
        this.detailLayer.addTo(mMap);
    }
}
const easycs = new EasyChangeset();
