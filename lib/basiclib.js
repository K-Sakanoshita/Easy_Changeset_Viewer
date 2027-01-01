// Basic Closure
class Basic {
    copyLink() {	// URL共有機能
        const first = this.searchTime(start_datetime.value, false);
        const last = this.searchTime(end_datetime.value, true);
        if (Number.isFinite(first) && Number.isFinite(last) && first <= last) {
            params.set("sttime", first / 1000);
            params.set("edtime", last / 1000);
            params.set("timezn", timezones.value);
            params.set("timebasis", "utc");
        }
        let url = location.origin + location.pathname + "?" + params.toString() + location.hash;
        navigator.clipboard.writeText(url);
    };

    searchTime(value, end) {
        const time = value.replaceAll('/', '-').replace(' ', 'T');
        const seconds = time.length === 16 ? (end ? ':59' : ':00') : '';
        return Date.parse(time + seconds + timezones.value);
    }

    parseDateTime(value) {
        const match = String(value).match(/^(\d{4})[/-](\d{2})[/-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
        if (!match) return new Date(NaN);
        return new Date(
            Number(match[1]),
            Number(match[2]) - 1,
            Number(match[3]),
            Number(match[4]),
            Number(match[5]),
            Number(match[6] || 0)
        );
    }

    formatDate(date, format) {
        // date format
        if (Number.isNaN(date.getDate())) return "";
        try {
            format = format.replace(/YYYY/g, date.getFullYear());
            format = format.replace(/YY/g, date.getFullYear().toString().slice(-2));
            format = format.replace(/MM/g, ('0' + (date.getMonth() + 1)).slice(-2));
            format = format.replace(/DD/g, ('0' + date.getDate()).slice(-2));
            format = format.replace(/hh/g, ('0' + date.getHours()).slice(-2));
            format = format.replace(/mm/g, ('0' + date.getMinutes()).slice(-2));
            format = format.replace(/ss/g, ('0' + date.getSeconds()).slice(-2));
        } catch {
            format = "";
        };
        return format;
    }

    dataURItoBlob(dataURI) {                               // DataURIからBlobへ変換（ファイルサイズ2MB超過対応）
        const b64 = atob(dataURI.split(',')[1]);
        const u8 = Uint8Array.from(b64.split(""), function (e) { return e.charCodeAt() });
        return new Blob([u8], { type: "image/png" });
    }

    concatTwoDimensionalArray(array1, array2, axis) {      // 2次元配列の合成
        if (axis != 1) axis = 0;
        var array3 = [];
        if (axis == 0) {    //　縦方向の結合
            array3 = array1.slice();
            for (var i = 0; i < array2.length; i++) {
                array3.push(array2[i]);
            }
        } else {              //　横方向の結合
            for (var i = 0; i < array1.length; i++) {
                array3[i] = array1[i].concat(array2[i]);
            };
        };
        return array3;
    }

    unicodeUnescape(str) {     // \uxxx形式→文字列変換
        let result = "", strs = str.match(/\\u.{4}/ig);
        if (!strs) return '';
        for (var i = 0, len = strs.length; i < len; i++) {
            result += String.fromCharCode(strs[i].replace('\\u', '0x'));
        };
        return result;
    }

    uniq(array) {
        let elems = new Map();
        for (let elem of array) elems.set(elem, true); // 同じキーに何度も値を設定しても問題ない
        return Array.from(elems.keys()).filter(Boolean);
    }

    getWikipedia(lang, url) {      // get wikipedia contents
        return new Promise((resolve, reject) => {
            let encurl = encodeURI(url);
            encurl = "https://" + lang + "." + Conf.osm.wikipedia.api + encurl + "?origin=*";
            console.log(encurl);
            $.get({ url: encurl, dataType: "json" }, function (data) {
                console.log(data.extract);
                resolve([data.extract, data.thumbnail]);
            });
        });
    }

    isSmartPhone() {
        if (window.matchMedia && window.matchMedia('(max-device-width: 640px)').matches) {
            return true;
        } else {
            return false;
        };
    }

    convLinkTag(url) {
        return (/^(ftp|http|https):\/\/[^ "]+$/.test(url)) ? `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>` : "";
    }

    getStyleSheetValue(cssname, property) {
        let element = document.querySelector(cssname);
        if (!element || !property) return null;
        let style = window.getComputedStyle(element);
        return style.getPropertyValue(property);
    }

    async makeSHA256(text) {
        const uint8 = new TextEncoder().encode(text);
        const digest = await crypto.subtle.digest('SHA-256', uint8);
        return Array.from(new Uint8Array(digest)).map(v => v.toString(16).padStart(2, '0')).join('');
    }

    htmlspecialchars(str) {
        return String(str).replace(/&/g, "&amp;")
            .replace(/"/g, "&quot;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
    }

    //二次元配列 -> CSV形式の文字列に変換
    makeArray2CSV(arr, col = ',', row = '\n') {
        const escape = (s) => { return `"${s.replace(/\"/g, '\"\"')}"` };
        return arr.map((row) => row.map((cell) => escape(Array.isArray(cell) ? cell.join("//") : cell)).join(col)).join(row);
    }

};
