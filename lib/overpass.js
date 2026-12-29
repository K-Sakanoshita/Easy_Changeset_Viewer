class OSMChangesetPolygonFetcher {
    constructor(onRequest = () => {}) {
        this.onRequest = onRequest;
        this.osmBaseUrl = 'https://api.openstreetmap.org/api/0.6';
        this.overpassUrl = 'https://armd-01.sakura.ne.jp/api/interpreter';
        this.fallbackOverpassUrl = 'https://overpass-api.de/api/interpreter';
    }

    /**
    * changesetIdからnode,way,relationを取得し、Overpass APIでオブジェクトを返す
    * @param {number|string} changesetId 
    * @returns {Promise<Object>} 描画用GeoJSONとタグ差分用の編集情報
    */
    async getFullDataFromChangeset(changesetId) {
        const xml = await this.fetchChangeset(changesetId);
        const tagEdits = this.extractTagEdits(xml);
        const types = ['node', 'way', 'relation'];
        const ids = [...tagEdits.keys()].filter(key => !tagEdits.get(key).deleted).map(key => {
            const [type, id] = key.split('/');
            return { type: types.indexOf(type), id, key, version: tagEdits.get(key).lastVersion };
        });

        if (tagEdits.size === 0) {
            throw new Error('This changeset does not contain any OSM objects.');
        }

        const elements = new Map();
        // プロキシのURI長制限に収まるよう、200件ずつ順番に取得する。
        const batchSize = 200;
        for (let start = 0; start < ids.length; start += batchSize) {
            const batch = [[], [], []];
            const requested = ids.slice(start, start + batchSize);
            for (const { type, id } of requested) {
                batch[type].push(id);
            }
            const query = this.buildOverpassQuery(...batch);
            const result = await this.fetchDetailData(query, response => {
                const versions = new Map(response.elements.map(element =>
                    [`${element.type}/${element.id}`, element.version]
                ));
                return requested.some(({ key, version }) => (versions.get(key) ?? 0) < version);
            }, (primary, fallback) => {
                const merged = new Map();
                for (const element of [...primary.elements, ...fallback.elements]) {
                    const key = `${element.type}/${element.id}`;
                    if ((element.version ?? 0) >= (merged.get(key)?.version ?? 0)) merged.set(key, element);
                }
                return { ...fallback, elements: [...merged.values()] };
            });
            for (const element of result.elements) {
                const key = `${element.type}/${element.id}`;
                if ((element.version ?? 0) >= (elements.get(key)?.version ?? 0)) elements.set(key, element);
            }
        }
        const geojson = osmtogeojson({ elements: [...elements.values()] }, { flatProperties: true });
        geojson.features = geojson.features.filter(feature => !tagEdits.get(feature.properties.id)?.deleted);
        return {
            geojson,
            deletedFeatures: await this.getDeletedFeatures(tagEdits, batchSize),
            tagEdits
        };
    }

    async getDeletedFeatures(tagEdits, batchSize) {
        const snapshots = new Map();
        for (const [key, edit] of tagEdits) {
            const timestamp = Date.parse(edit.timestamp);
            if (!edit.deleted || edit.lastVersion < 2 || !Number.isFinite(timestamp)) continue;
            if (!snapshots.has(timestamp)) snapshots.set(timestamp, []);
            snapshots.get(timestamp).push(key);
        }
        const features = [];
        for (const [timestamp, keys] of snapshots) {
            const date = new Date(timestamp - 1000).toISOString().replace('.000Z', 'Z');
            for (let start = 0; start < keys.length; start += batchSize) {
                const batch = keys.slice(start, start + batchSize);
                const selectors = ['node', 'way', 'relation'].map(type => {
                    const ids = batch.filter(key => key.startsWith(type + '/')).map(key => key.split('/')[1]);
                    return ids.length ? `${type}(id:${ids.join(',')});` : '';
                }).join('');
                try {
                    const query = `[out:json][date:"${date}"][timeout:20];(${selectors});out meta geom;`;
                    const result = await this.fetchOverpassData(query, this.fallbackOverpassUrl);
                    for (const element of result.elements) {
                        const edit = tagEdits.get(`${element.type}/${element.id}`);
                        // Skip snapshots that cannot establish the immediately preceding version.
                        if (!edit?.deleted || element.version !== edit.lastVersion - 1) continue;
                        edit.previousTags = element.tags ?? {};
                        features.push(...osmtogeojson({ elements: [element] }, { flatProperties: true }).features);
                    }
                } catch (error) {
                    console.warn('Could not load deleted geometry', error);
                }
            }
        }
        return features;
    }

    /**
    * userNameからnode,way,relationを取得し、Overpass APIでオブジェクトを返す
    * @param {number|string} userName, stdate, eddate, tz
    * @returns {Promise<Object>} 描画用GeoJSONとタグ差分用の編集情報
    */
    async getFullDataFromUserName(params) {
        let user = params.username
            .replace(/\\/g, '\\\\')
            .replace(/"/g, '\\"');

        const convertToUTC = (value, defaultSeconds) => {
            const normalized = value.replace(
                /^(\d{4})[/-](\d{2})[/-](\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?$/,
                (_, year, month, day, time, seconds) =>
                    `${year}-${month}-${day}T${time}:${seconds ?? defaultSeconds}`
            );
            const date = new Date(normalized + params.tz);
            if (isNaN(date)) throw new Error("Invalid ISO date string");
            return date.toISOString().slice(0, 19) + 'Z';
        };

        const stdt = convertToUTC(params.stdate, '00');
        const eddt = convertToUTC(params.eddate, '59');

        // 地理範囲を制限して取得する（issue #9）
        const bbox = params.bbox ? `[bbox:${params.bbox.join(",")}];` : "";
        const query = `[out:json]${bbox}nwr(user:"${user}")(changed:"${stdt}","${eddt}");out meta geom;`;
        const latestRequired = Math.min(params.latestClosedAt ?? -Infinity, Date.parse(eddt));
        const osmxml = await this.fetchDetailData(query, response => {
            const dataTimestamp = Date.parse(response.osm3s?.timestamp_osm_base);
            return Number.isFinite(dataTimestamp) && dataTimestamp < latestRequired;
        });
        const tagEdits = new Map(osmxml.elements.filter(element => Number.isInteger(element.version))
            .map(element => [`${element.type}/${element.id}`, {
                firstVersion: element.version, lastVersion: element.version,
                before: element.version === 1 ? {} : null, after: element.tags ?? {}
            }]));
        return { geojson: osmtogeojson(osmxml, { flatProperties: true }), tagEdits };
    }

    async fetchChangeset(changesetId) {
        const url = `${this.osmBaseUrl}/changeset/${changesetId}/download`;
        this.onRequest('OSM API', url);
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`OSM API error: ${response.status}`);
        }
        return await response.text();
    }

    extractTagEdits(xml) {
        const document = new DOMParser().parseFromString(xml, 'application/xml');
        if (document.documentElement.localName !== 'osmChange') {
            throw new Error('Invalid OSM changeset data.');
        }
        const edits = new Map();
        for (const element of document.querySelectorAll('node, way, relation')) {
            const key = `${element.localName}/${element.getAttribute('id')}`;
            const version = Number(element.getAttribute('version'));
            const tags = this.readTags(element);
            const edit = edits.get(key) ?? {
                firstVersion: version, lastVersion: version, firstTags: tags, after: tags
            };
            if (version < edit.firstVersion) {
                edit.firstVersion = version;
                edit.firstTags = tags;
            }
            if (version > edit.lastVersion) {
                edit.lastVersion = version;
                edit.after = tags;
            }
            if (version === edit.lastVersion) {
                edit.deleted = element.parentElement.localName === 'delete';
                edit.timestamp = element.getAttribute('timestamp');
            }
            edit.before = edit.firstVersion === 1 ? {}
                : edit.firstVersion < edit.lastVersion ? edit.firstTags : null;
            edits.set(key, edit);
        }
        return edits;
    }

    readTags(element) {
        return Object.fromEntries([...element.querySelectorAll('tag')].map(tag =>
            [tag.getAttribute('k'), tag.getAttribute('v')]
        ));
    }

    buildOverpassQuery(nodeIds, wayIds, relationIds) {
        // 種別ごとにIDをまとめ、Overpassプロキシに渡すクエリを短くする。
        const selectors = [
            ['node', nodeIds],
            ['way', wayIds],
            ['relation', relationIds]
        ].filter(([, ids]) => ids.length > 0)
            .map(([type, ids]) => `${type}(id:${ids.join(',')});`);
        return `[out:json];(${selectors.join('')});(._;>;);out meta;`;
    }

    async fetchDetailData(query, needsFallback, combine = (_primary, fallback) => fallback) {
        const primary = await this.fetchOverpassData(query);
        if (primary.elements.length && !needsFallback(primary)) return primary;
        let fallback;
        try {
            fallback = await this.fetchOverpassData(query, this.fallbackOverpassUrl);
        } catch (error) {
            if (!primary.elements.length) throw error;
            console.warn('Overpass fallback failed; using the available detail data.', error);
            return primary;
        }
        return fallback.elements.length ? combine(primary, fallback) : primary;
    }

    async fetchOverpassData(query, url = this.overpassUrl, retryDuplicate = true) {
        this.onRequest('Overpass API', url);
        console.log("Overpass POST", url, { queryLength: query.length });
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded'
            },
            body: new URLSearchParams({ data: query }).toString()
        })
        if (!response.ok) {
            throw new Error(`Overpass API error: ${response.status}`);
        }
        const body = await response.text();
        let data;
        try {
            data = JSON.parse(body);
        } catch (error) {
            if (!(error instanceof SyntaxError)) throw error;
            if (body.includes('Dispatcher_Client::request_read_and_idx::duplicate_query')) {
                if (retryDuplicate) {
                    await new Promise(resolve => setTimeout(resolve, 1000));
                    return this.fetchOverpassData(query, url, false);
                }
                throw new Error('Overpass rejected a duplicate query. Please try again shortly.');
            }
            const type = response.headers.get('Content-Type') || 'unknown content type';
            throw new SyntaxError(`Overpass returned invalid JSON from ${new URL(url).hostname} (HTTP ${response.status}, ${type})`, { cause: error });
        }
        if (data?.remark !== undefined && /timeout|timed out|time out/i.test(data.remark)) {
            throw new Error(`Overpass API timeout: ${data.remark}`);
        }
        if (!Array.isArray(data?.elements)) {
            throw new SyntaxError(`Overpass response from ${new URL(url).hostname} contains no elements array`);
        }
        return data;
    }

}
