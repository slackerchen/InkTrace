(() => {
    "use strict";

    const config = window.FONT_DATA_CONFIG;
    const gallery = document.getElementById("gallery");
    const statusText = document.getElementById("statusText");
    const statusDetail = document.getElementById("statusDetail");
    const categorySelect = document.getElementById("categorySelect");
    const selectionCount = document.getElementById("selectionCount");

    // 改自 selinaphantom/Morphing 5eddaa3，依 InkTrace 稿紙順序載入成對的原始輪廓。
    let currentPage = 1, isLoading = false;
    const PAGE_SIZE = config.itemsPerCategory;
    const SVG_NS = "http://www.w3.org/2000/svg";
    const $ = id => document.getElementById(id);
    const fontSelect = $("fontSelect");
    const pages = window.INK_PAGES = Object.create(null);
    const motions = new Map();
    let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // 建立分頁區域，放在字體展示區下方
    const paginationNav = document.createElement("nav");
    paginationNav.className = "pagination";
    paginationNav.setAttribute("aria-label", "字體分頁");
    gallery.insertAdjacentElement("afterend", paginationNav);

    function setStatus(message, detail = "") {
        statusText.textContent = message;
        statusDetail.textContent = detail;
    }

    // 只更新進入視窗的筆畫。每組的 SVG 路徑順序和上傳時相同。
    const observer = new IntersectionObserver(entries => {
        for (const {target, isIntersecting} of entries) {
            const motion = motions.get(target);
            if (!motion) continue;
            motion.visible = isIntersecting;
            motion.tween.paused(paused || !isIntersecting);
        }
    }, {rootMargin: "70px"});
    function animate(svg, sourcePaths, targetPaths) {
        const tween = gsap.to(sourcePaths, {
            morphSVG: i => targetPaths[i].getAttribute("d"),
            duration: 2.3, ease: "power2.inOut", repeat: -1,
            repeatDelay: .85, yoyo: true, paused: true
        });
        motions.set(svg, {tween, visible: false});
        observer.observe(svg);
    }
    function updatePlayback() {
        $("play").textContent = paused ? "播放變形" : "暫停變形";
        for (const motion of motions.values()) motion.tween.paused(paused || !motion.visible);
    }
    $("play").onclick = () => { paused = !paused; updatePlayback(); };

    // 原始字稿只用 M/L/Z。直接映射所有輪廓，不把筆畫的孔洞連成實心。
    function normalizeSvgForMorph(paths, span) {
        const points = paths.map(d => d.match(/-?\d+(?:\.\d+)?/g).map(Number));
        let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
        for (const coords of points) {
            for (let i = 0; i < coords.length; i += 2) {
                left = Math.min(left, coords[i]); right = Math.max(right, coords[i]);
                top = Math.min(top, coords[i+1]); bottom = Math.max(bottom, coords[i+1]);
            }
        }
        const scale = Math.min(1.6, span / Math.max(right-left, bottom-top, 1));
        const center = [(left+right)/2, (top+bottom)/2];
        const svg = document.createElementNS(SVG_NS, "svg");
        svg.setAttribute("viewBox", "0 0 300 300");
        for (const d of paths) {
            let index = 0;
            const path = document.createElementNS(SVG_NS, "path");
            const adjusted = d.replace(/-?\d+(?:\.\d+)?/g, n =>
                (150 + (Number(n) - center[index++ % 2]) * scale).toFixed(2));
            path.setAttribute("d", adjusted);
            svg.append(path);
        }
        return svg;
    }

    function renderOriginalShowcase() {
        for (const line of document.querySelectorAll(".phrase-line")) {
            line.replaceChildren();
            line.setAttribute("aria-label", line.dataset.phrase);
            for (const char of line.dataset.phrase) {
                const [, neat, rough] = window.INK_HERO[char];
                const svg = normalizeSvgForMorph(neat, 232);
                const target = normalizeSvgForMorph(rough, 276);
                svg.setAttribute("aria-hidden", "true");
                line.append(svg);
                animate(svg, Array.from(svg.children), target.children);
            }
        }
    }
    function createCard(pair, sourceSvg, targetSvg) {
        const sourcePaths = [...sourceSvg.querySelectorAll("path")];
        const targetPaths = [...targetSvg.querySelectorAll("path")];
        if (!sourcePaths.length || sourcePaths.length !== targetPaths.length) {
            throw new Error(`${pair.category}/${pair.label}.svg 正規化後的工整與潦草筆畫數量不一致（${sourcePaths.length} / ${targetPaths.length}），目前無法逐筆畫變形。`);
        }
        const card = document.createElement("figure");
        card.className = "svg-card";
        const caption = document.createElement("figcaption");
        caption.textContent = pair.label;
        sourceSvg.setAttribute("role", "img");
        sourceSvg.setAttribute("aria-label", `${pair.label}字體變形動畫`);
        sourceSvg.classList.add("glyph-svg");
        card.append(caption, sourceSvg);
        gallery.append(card);

        animate(sourceSvg, sourcePaths, targetPaths);
    }
    function renderPagination(totalPages) {
        paginationNav.replaceChildren();

        function addPageButton(label, page, disabled = false, active = false) {
            const button = document.createElement("button");

            button.type = "button";
            button.className = "page-button";
            button.textContent = label;
            button.disabled = disabled;

            if (active) {
                button.classList.add("active");
                button.setAttribute("aria-current", "page");
            }

            button.addEventListener("click", () => {
                loadSelectedCategory(page, true);
            });

            paginationNav.append(button);
        }

        addPageButton("«", 1, currentPage === 1);

        addPageButton("<", currentPage - 1, currentPage === 1);

        for (let page = 1; page <= totalPages; page++) {
            addPageButton(
                String(page),
                page,
                false,
                page === currentPage
            );
        }

        addPageButton(">", currentPage + 1, currentPage === totalPages);

        addPageButton("»", totalPages, currentPage === totalPages);
    }


    async function getPage(index, page) {
        const key = "p" + (index + 1) + "-" + String(page).padStart(2, "0");
        if (!pages[key]) {
            await new Promise((resolve, reject) => {
                const script = document.createElement("script");
                script.src = "./data/" + key + ".js";
                script.onload = resolve;
                script.onerror = () => reject(new Error("無法讀取 " + key + ".js，請確認 data 資料夾完整。"));
                document.head.append(script);
            });
        }
        return pages[key];
    }

    async function loadSelectedCategory(page = 1, scroll = false) {
        if (isLoading) return;
        const index = categorySelect.selectedIndex;
        const [category, total] = config.papers[index];
        const totalPages = Math.ceil(total / PAGE_SIZE);
        currentPage = Math.max(1, Math.min(page, totalPages));
        isLoading = categorySelect.disabled = true;
        $("prev").disabled = $("next").disabled = true;
        paginationNav.replaceChildren();
        for (const svg of gallery.querySelectorAll("svg")) {
            observer.unobserve(svg);
            motions.get(svg)?.tween.kill();
            motions.delete(svg);
        }
        gallery.replaceChildren();
        statusText.parentElement.classList.remove("error");
        setStatus("正在載入" + category + "…");
        $("pageText").textContent = currentPage + " / " + totalPages;
        if (scroll) document.querySelector(".selection-panel").scrollIntoView();
        try {
            const pairs = await getPage(index, currentPage);
            const start = (currentPage - 1) * PAGE_SIZE;
            if (!pairs || pairs.length !== Math.min(PAGE_SIZE, total - start)) throw Error("稿紙配對數量不符");
            for (const [label, neat, rough] of pairs) {
                createCard({category, label}, normalizeSvgForMorph(neat, 211), normalizeSvgForMorph(rough, 258));
            }
            selectionCount.textContent = "第 " + (start+1) + "–" + (start+pairs.length) + " 字，共 " + total.toLocaleString("en-US") + " 字";
            setStatus("");
        } catch (err) {
            statusText.parentElement.classList.add("error");
            setStatus("載入失敗", err.message);
            console.error(err);
        } finally {
            isLoading = categorySelect.disabled = false;
            $("prev").disabled = currentPage === 1;
            $("next").disabled = currentPage === totalPages;
            renderPagination(totalPages);
        }
    }

    async function initialize() {
        try {
            gsap.registerPlugin(MorphSVGPlugin);
            updatePlayback();
            const faces = [config.neatFont, "Merge"];
            await Promise.all(faces.map(async name => {
                const face = new FontFace(name, 'url("./fonts/' + name + '.ttf")');
                await face.load();
                document.fonts.add(face);
            }));
            fontSelect.addEventListener("change", () => {
                for (const el of document.querySelectorAll(".verses")) {
                    el.style.fontFamily = '"' + fontSelect.value + '", sans-serif';
                }
            });
            document.querySelectorAll(".passages button").forEach(btn => btn.onclick = () => {
                document.querySelectorAll(".passages button").forEach(other =>
                    other.setAttribute("aria-pressed", String(btn === other)));
                for (const el of document.querySelectorAll(".verses")) el.hidden = el.id !== btn.dataset.text;
                $("fallback").hidden = btn.dataset.text !== "example";
            });
            renderOriginalShowcase();
            for (const [name] of config.papers) categorySelect.add(new Option(name,name));
            categorySelect.addEventListener("change", () => loadSelectedCategory());
            $("prev").onclick = () => loadSelectedCategory(currentPage - 1);
            $("next").onclick = () => loadSelectedCategory(currentPage + 1);
            await loadSelectedCategory();
        } catch (err) {
            setStatus("展示載入失敗，請確認已完整解壓縮。", err.message);
            console.error(err);
        }
    }
    initialize();
})();
