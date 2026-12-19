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

        const query = this.buildOverpassQuery(nodeIds, wayIds, relationIds);
        let osmxml = await this.fetchOverpassData(query);
        let geojsons = osmtogeojson(osmxml, { flatProperties: true });
        return geojsons;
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

    async fetchOverpassData(query, url = this.overpassUrl) {
        console.log(url + "?data=" + query)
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
        const data = await response.json();
        if (data.remark !== undefined && /timeout|timed out|time out/i.test(data.remark)) {
            throw new Error(`Overpass API timeout: ${data.remark}`);
        }
        return data;
    }

}
