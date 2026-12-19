class OSMChangesetPolygonFetcher {
    constructor() {
        this.osmBaseUrl = 'https://api.openstreetmap.org/api/0.6';
        this.overpassUrl = 'https://armd-01.sakura.ne.jp/api/interpreter';
        this.fallbackOverpassUrl = 'https://overpass-api.de/api/interpreter';
    }

    /**
    * changesetIdからnode,way,relationを取得し、Overpass APIでオブジェクトを返す
    * @param {number|string} changesetId 
    * @returns {Promise<Object>} Overpass API JSONレスポンス
    */
    async getFullDataFromChangeset(changesetId) {
        const xml = await this.fetchChangeset(changesetId);
        const { nodeIds, wayIds, relationIds } = this.extractIdsFromXML(xml);

        if (nodeIds.length === 0 && wayIds.length === 0 && relationIds.length === 0) {
            throw new Error('This changeset does not contain any OSM objects.');
        }

        const ids = [nodeIds, wayIds, relationIds].flatMap((group, type) =>
            [...new Set(group)].map(id => ({ type, id }))
        );
        const elements = new Map();
        // プロキシのURI長制限に収まるよう、200件ずつ順番に取得する。
        const batchSize = 200;
        for (let start = 0; start < ids.length; start += batchSize) {
            const batch = [[], [], []];
            for (const { type, id } of ids.slice(start, start + batchSize)) {
                batch[type].push(id);
            }
            const query = this.buildOverpassQuery(...batch);
            const result = await this.fetchOverpassData(query);
            for (const element of result.elements) {
                elements.set(`${element.type}/${element.id}`, element);
            }
        }
        return osmtogeojson({ elements: [...elements.values()] }, { flatProperties: true });
    }

    /**
    * userNameからnode,way,relationを取得し、Overpass APIでオブジェクトを返す
    * @param {number|string} userName, stdate, eddate, tz
    * @returns {Promise<Object>} Overpass API JSONレスポンス
    */
    async getFullDataFromUserName(params) {
        let user = params.username
            .replace(/\\/g, '\\\\')
            .replace(/"/g, '\\"');

        const convertToUTC = (isoDateStr) => {
            const normalized = isoDateStr.replace(
                /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}:\d{2})([+-]\d{2}:\d{2})$/,
                '$1-$2-$3T$4:00$5'
            );
            const date = new Date(normalized); // タイムゾーン付きの文字列なら正確にパースされる
            if (isNaN(date)) throw new Error("Invalid ISO date string");
            return date.toISOString(); // これは常にUTC + "Z"
        };

        const stdt = convertToUTC(params.stdate + params.tz).slice(0, 19) + "Z";
        const eddt = convertToUTC(params.eddate + params.tz).slice(0, 19) + "Z";

        // 地理範囲を制限して取得する（issue #9）
        const bbox = params.bbox ? `[bbox:${params.bbox.join(",")}];` : "";
        const query = `[out:json]${bbox}nwr(user:"${user}")(changed:"${stdt}","${eddt}");out geom;`;
        let osmxml = await this.fetchOverpassData(query);
        const dataTimestamp = Date.parse(osmxml.osm3s?.timestamp_osm_base);
        const hasNoData = Array.isArray(osmxml.elements) && osmxml.elements.length === 0;
        const periodNotCovered = Number.isFinite(dataTimestamp) && dataTimestamp < Date.parse(eddt);
        if (hasNoData || periodNotCovered) {
            osmxml = await this.fetchOverpassData(query, this.fallbackOverpassUrl);
        }
        const geojsons = osmtogeojson(osmxml, { flatProperties: true });
        return geojsons;
    }

    async fetchChangeset(changesetId) {
        const url = `${this.osmBaseUrl}/changeset/${changesetId}/download`;
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`OSM API error: ${response.status}`);
        }
        return await response.text();
    }

    extractIdsFromXML(xml) {
        const nodeIds = [...xml.matchAll(/<node id="(\d+)"/g)].map(m => m[1]);
        const wayIds = [...xml.matchAll(/<way id="(\d+)"/g)].map(m => m[1]);
        const relationIds = [...xml.matchAll(/<relation id="(\d+)"/g)].map(m => m[1]);
        return { nodeIds, wayIds, relationIds };
    }

    buildOverpassQuery(nodeIds, wayIds, relationIds) {
        // 種別ごとにIDをまとめ、Overpassプロキシに渡すクエリを短くする。
        const selectors = [
            ['node', nodeIds],
            ['way', wayIds],
            ['relation', relationIds]
        ].filter(([, ids]) => ids.length > 0)
            .map(([type, ids]) => `${type}(id:${ids.join(',')});`);
        return `[out:json];(${selectors.join('')});(._;>;);out body;`;
    }

    async fetchOverpassData(query, url = this.overpassUrl, retryDuplicate = true) {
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
