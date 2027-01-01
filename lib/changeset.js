"use strict";

class ChangeSet {
    constructor() {
        this.changesets = [];
    }

    readChangeset(bounds, start, end, autorun = false) {
        const changesets = [];
        const startTime = osmTime(start);
        let pages = 0;
        return new Promise((resolve, reject) => loadPage(end, resolve, reject));

        function loadPage(until, resolve, reject) {
            const url = Conf.default.OSMapi + '?bbox=' + bounds.join(',') + '&time=' + startTime + ',' + osmTime(until);
            const xhr = new XMLHttpRequest();
            easycs.writeComment('GET: ' + url);
            xhr.open('GET', url);
            xhr.onload = () => {
                if (xhr.status < 200 || xhr.status >= 400) {
                    reject(new Error('OSM API error: ' + xhr.status));
                    return;
                }
                if (!xhr.responseXML) {
                    reject(new Error('Invalid response from OSM API'));
                    return;
                }
                const page = Array.from(xhr.responseXML.getElementsByTagName('changeset'));
                changesets.push(...page);
                pages++;
                if (page.length >= 100) {
                    const lastCreatedAt = Date.parse(page[page.length - 1].getAttribute('created_at'));
                    if (!Number.isFinite(lastCreatedAt)) {
                        reject(new Error('Invalid changeset time from OSM API'));
                        return;
                    }
                    const next = Math.min(lastCreatedAt, until - 1000);
                    if (next >= start) {
                        if (autorun && pages >= 10) {
                            reject(new Error(LANG === 'ja'
                                ? '自動検索の取得上限に達しました。表示範囲か期間を絞って View を押してください。'
                                : 'Automatic search reached its request limit. Narrow the map area or date range and press View.'));
                            return;
                        }
                        loadPage(next, resolve, reject);
                        return;
                    }
                }
                cchange.changesets = changesets;
                resolve(changesets);
            };
            xhr.onerror = () => reject(new Error('Network error while accessing OSM API'));
            xhr.send();
        }

        function osmTime(time) {
            return new Date(time).toISOString().slice(0, 19) + 'Z';
        }
    }
}
const cchange = new ChangeSet();
