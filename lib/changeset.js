"use strict";

class ChangeSet {
	constructor() {
		this.changesets = [];
	}

	readChangeset(searchBounds, pageLimit = Infinity) {
        const bounds = searchBounds || osmAreaLinks.boundsOf(map.getBounds());
        const offset = timezones.value;
        const toUtc = (value, seconds) => {
            const wallTime = value.replaceAll('/', '-').replace(' ', 'T');
            const date = new Date(wallTime + (wallTime.length === 16 ? seconds : '') + offset);
            return date.toISOString().slice(0, 19) + 'Z';
        };
        const start = toUtc(start_datetime.value, ':00');
        const end = toUtc(end_datetime.value, ':59');
        let pagesRead = 0;
		return new Promise((resolve, reject) => {
			xhr_get([], "", resolve, reject);
		});

		function xhr_get(changesets, edtime, resolve, reject) {
            pagesRead += 1;
            const url = Conf.default.OSMapi + '?bbox=' + bounds.join(',') + '&time=' + start + ',' + (edtime || end);
			var xhr = new XMLHttpRequest();
			easycs.writeComment("GET: " + url);
			console.log("GET: " + url);
				xhr.open('GET', url);
				xhr.send();
				xhr.onreadystatechange = function () {
					if (xhr.readyState !== 4) return;
					if (xhr.status >= 200 && xhr.status < 400) {
						var getxml = xhr.responseXML;
						if (getxml !== null) {
						let newchanges = Array.from(getxml.getElementsByTagName("changeset"));
						changesets = changesets.concat(newchanges);
						if (newchanges.length >= 100) {
							let lastCreatedAt = new Date(newchanges[newchanges.length - 1].attributes.created_at.nodeValue);
							let nextEdtime = lastCreatedAt.toISOString().slice(0, 19) + "Z";
							if (nextEdtime == edtime) {
								lastCreatedAt.setUTCSeconds(lastCreatedAt.getUTCSeconds() - 1);
								nextEdtime = lastCreatedAt.toISOString().slice(0, 19) + "Z";
							}
                                if (pagesRead >= pageLimit) {
                                    reject(new Error('自動検索の上限に達しました。範囲や期間を絞ってください。 / Search limit reached. Narrow the area or dates.'));
                                    return;
                                }
                                xhr_get(changesets, nextEdtime, resolve, reject);
						} else {
							cchange.changesets = changesets;
								resolve(changesets);
							}
						} else {
							reject(new Error("Invalid response from OSM API"));
						}
					} else {
						reject(new Error("OSM API error: " + xhr.status));
					}
				}
				xhr.onerror = function () {
					reject(new Error("Network error while accessing OSM API"));
				}
			}

		}
}
const cchange = new ChangeSet();
