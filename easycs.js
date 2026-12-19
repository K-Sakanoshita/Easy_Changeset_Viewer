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
        map = L.map('mapid', {
            "zoomControl": false, "center": def.DefaultCenter, "zoom": def.Zoom, "minZoom": def.MinZoom,
            "zoomSnap": def.ZoomSnap, "zoomDelta": def.ZoomSnap
        });
        L.control.layers(layer, null, { position: 'bottomright' }).addTo(map);
        maps[0].addTo(map);
        new L.Hash(map);

        // make miniMap
        mMap = L.map('mMapid', {
            "zoomControl": false, "center": def.DefaultCenter, "zoom": def.Zoom, "minZoom": def.MinZoom,
            "zoomSnap": def.ZoomSnap, "zoomDelta": def.ZoomSnap
        });
        const toggleControl = L.control({ position: 'topright' });
        toggleControl.onAdd = () => {
            const div = L.DomUtil.create('div', 'leaflet-control-custom-button');
            div.setAttribute('data-html2canvas-ignore', '');
            div.innerHTML = `<button type="button">Screenshot</button><button type="button">Close</button>`;
            const [screenshotButton, closeButton] = div.children;
            this.screenshotButton = screenshotButton;
            screenshotButton.disabled = true;
            screenshotButton.addEventListener('click', () => this.saveDetailScreenshot(screenshotButton));
            closeButton.addEventListener('click', () => this.closeDetail());
            L.DomEvent.disableClickPropagation(div);
            return div;
        };
        toggleControl.addTo(mMap);
        // A Leaflet layer instance cannot be shared safely by two maps.
        createTileLayer(Conf.tile[def.tile], { crossOrigin: 'anonymous' }).addTo(mMap);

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

        if (params.get("sttime") !== null && params.get("edtime") !== null) {
            start_datetime.value = basic.formatDate(new Date(parseInt(params.get("sttime")) * 1000), "YYYY-MM-DDThh:mm");
            end_datetime.value = basic.formatDate(new Date(parseInt(params.get("edtime")) * 1000), "YYYY-MM-DDThh:mm");
            timezones.value = params.get("timezn");
        } else {
            let nd = new Date();
            let od = new Date(new Date().setDate(new Date().getDate() - 2));
            start_datetime.value = basic.formatDate(od, "YYYY-MM-DDThh:mm");
            end_datetime.value = basic.formatDate(nd, "YYYY-MM-DDThh:mm");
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
        let timezn = params.get("timezn");
        timezones.value = timezn == "" || timezn == null ? "+09:00" : params.get("timezn");

        this.runUrlParameters();
    }

    // 外部連携用URLパラメータを実行する
    runUrlParameters() {
        const changesetId = params.get("changeset");
        if (changesetId !== null) {
            if (/^[1-9]\d*$/.test(changesetId)) {
                this.viewDetail({ changesetId: changesetId, fitBounds: true });
            } else {
                this.writeComment("The changeset parameter must be a positive integer.");
            }
            return;
        }

        if (params.get("autorun") === "1") {
            this.viewChangeset();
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
    viewChangeset() {
        if (!start_datetime.reportValidity() || !end_datetime.reportValidity()) return;
        const startDate = basic.parseDateTime(start_datetime.value);
        const endDate = basic.parseDateTime(end_datetime.value);
        if (isNaN(startDate.getTime()) || isNaN(endDate.getTime()) || endDate < startDate) {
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
            cchange.readChangeset().then(changesets => {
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

    // 指定ユーザーの表示中ChangeSetの合同bboxを計算する（issue #9）
    // 描画対象は抽出時点で確定するため、その後のパン/ズームに依存しない。
    getDetailBbox(username) {
        const PAD = 0.0005; // 境界のオブジェクトを漏らさないための余白(約50m)
        const wrap = (lng) => ((lng + 180) % 360 + 360) % 360 - 180;
        const mapper = cmapper.getMapperbyName(username);
        const visible = mapper?.view
            ? cchange.changesets.filter((el) => el.getAttribute("user") === username)
            : [];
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
            this.busy = true;
            this.screenshotButton.disabled = true;
            let buttons = document.querySelectorAll("#buttons button");
            let spinner = document.getElementById("detailSpinner");
            const loadingOverlay = document.getElementById("detailLoading");
            const directChangeset = buttons.length === 0 && params.changesetId !== undefined;
            for (let button of buttons) { button.setAttribute("disabled", true); }
            if (spinner !== null) spinner.hidden = false;
            if (directChangeset) {
                mMapid.style.display = 'block';
                mMap.invalidateSize();
                if (loadingOverlay !== null) loadingOverlay.hidden = false;
            }
            StatusView.innerHTML = "now working..";
            const fetcher = new OSMChangesetPolygonFetcher();
            let request;
            if (params.changesetId !== undefined) {
                request = fetcher.getFullDataFromChangeset(params.changesetId);
            } else if (params.username !== undefined) {
                params.bbox = this.getDetailBbox(params.username);
                request = fetcher.getFullDataFromUserName(params);
            }
            if (request !== undefined) {
                request.then(data => {
                    easycs.writeGeoJSON(data, params.fitBounds === true);
                    this.screenshotParams = { tz: timezones.value, ...params };
                    this.screenshotButton.disabled = false;
                    this.syncChangesetUrl(params.changesetId);
                    mMap.invalidateSize();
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

        // 編集者名とラベルは同じ行に保ち、日時はまとめて折り返す。
        let x = 0;
        let row = 0;
        const layout = groups.map((labels, index) => {
            const size = labels.reduce((sum, item) => sum + item.size, 0);
            const gap = index === 1 ? 28 : 10;
            if (x && x + gap + size > width) {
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
        try {
            const tiles = Array.from(mMapid.querySelectorAll('img.leaflet-tile'));
            const [title] = await Promise.all([this.screenshotTitle(this.screenshotParams), ...tiles.map(tile => tile.decode())]);
            const canvas = await window.html2canvas(mMapid, {
                useCORS: true,
                logging: false,
                onclone: (_, detailMap) => {
                    // SVGの画像化と配置でLeafletの移動量が二重に適用されるのを防ぐ。
                    detailMap.querySelectorAll('.leaflet-overlay-pane > svg').forEach(svg => {
                        const position = new DOMMatrix(svg.style.transform || undefined);
                        svg.style.transform = 'none';
                        svg.style.left = position.m41 + 'px';
                        svg.style.top = position.m42 + 'px';
                    });
                }
            });
            const link = document.createElement('a');
            link.download = 'changeset-detail.png';
            link.href = this.addScreenshotTitle(canvas, title).toDataURL('image/png');
            link.click();
        } catch (error) {
            console.error('Could not save detail screenshot', error);
            alert(LANG === 'ja' ? 'スクリーンショットを保存できませんでした。' : 'Could not save the screenshot.');
        } finally {
            button.disabled = false;
        }
    }

    // チェンジセットの別地図表示を閉じる
    closeDetail() {
        //map.setView(mMap.getCenter());
        //map.setZoom(mMap.getZoom());
        mMap.eachLayer(function (layer) {
            if (!(layer instanceof L.TileLayer)) {
                mMap.removeLayer(layer);
            }
        });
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

    // 指定したgeoJsonを地図上に描画
    writeGeoJSON(geojsonData, fitBounds = false) {
        let polygons = L.geoJSON(geojsonData, {
            style: {
                "fillColor": "#FFCC00",
                "color": "#0033FF",
                "weight": 3,
                "fillOpacity": 0.3
            },
            pointToLayer: function (feature, latlng) {
                return L.circleMarker(latlng, {
                    radius: 4
                });
            },
            onEachFeature: function (feature, layer) {
                if (feature.properties) {
                    let result = '', obj = feature.properties;
                    for (let key in obj) {
                        if (obj.hasOwnProperty(key)) {
                            if (key == "id") {
                                result += `${key}:<a href="https://osm.org/${obj[key]}" target="_blank">${obj[key]}</a><br>`;
                            } else {
                                result += `${key}:${obj[key]}<br>`;
                            }
                        }
                    }
                    layer.bindPopup(result);
                }
            }
        });
        if (!fitBounds) {
            const center = map.getCenter();
            mMap.setView(center, map.getZoom());
        }
        polygons.addTo(mMap);
        mMapid.style.display = 'block';
        mMap.invalidateSize();
        if (fitBounds && polygons.getBounds().isValid()) {
            mMap.fitBounds(polygons.getBounds(), {
                padding: [20, 20],
                maxZoom: Math.min(18, mMap.getMaxZoom())
            });
        }
    }
}
const easycs = new EasyChangeset();
