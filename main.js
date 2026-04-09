const REGION_CONFIGS = [
    { id: 0, name: "訂單編號", defaultCoords: { x: 362, y: 69, w: 214, h: 26 } },
    { id: 1, name: "收件人姓名", defaultCoords: { x: 268, y: 143, w: 212, h: 25 } },
    { id: 2, name: "聯絡電話", defaultCoords: { x: 347, y: 187, w: 132, h: 22 } },
    { id: 3, name: "包裹查詢碼", defaultCoords: { x: 351, y: 209, w: 130, h: 28 } },
    { id: 4, name: "收件地址", defaultCoords: { x: 268, y: 233, w: 347, h: 49 } }
];

let globalPdfDoc = null;
let currentPage1CanvasParams = null; // scale, rotation, etc.
let boxes = []; // Current boxes rect state
let draggedBox = null;
let resizedBox = null;
let startX, startY;

const fileInput = document.getElementById('pdfFileInput');
const processBtn = document.getElementById('processBtn');
const exportBtn = document.getElementById('exportBtn');
const canvasContainer = document.getElementById('canvasContainer');
const tbody = document.querySelector('#resultTable tbody');
const statusMsg = document.getElementById('statusMsg');

let parsedResults = [];

// Initialize PDF.js loading
fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (file && file.type === 'application/pdf') {
        const reader = new FileReader();
        reader.onload = async function () {
            statusMsg.innerText = "⏳ 正在載入 PDF 中，請稍候...";
            processBtn.innerText = '開始解析全檔';
            const typedarray = new Uint8Array(this.result);
            try {
                globalPdfDoc = await pdfjsLib.getDocument(typedarray).promise;
                statusMsg.innerText = "⚙️ PDF 已載入，正在準備預覽畫面...";
                processBtn.disabled = false;
                await renderFirstPage();
                statusMsg.innerText = `✅ 讀取完成！共 ${globalPdfDoc.numPages} 頁。請拖拉下方方塊對準目標區域後，按「開始解析全檔」。`;
            } catch (err) {
                statusMsg.innerText = "";
                alert("無法讀取 PDF 檔案：" + err.message);
            }
        };
        reader.readAsArrayBuffer(file);
    }
});

processBtn.addEventListener('click', processAllPages);
exportBtn.addEventListener('click', exportCSV);

async function renderFirstPage() {
    const page = await globalPdfDoc.getPage(1);
    const scale = 1.5;

    // We want to visually rotate the page by 270 degrees (or -90deg)
    const originalRotation = page.rotate;
    const targetRotation = (originalRotation + 270) % 360;

    const viewport = page.getViewport({ scale: scale, rotation: targetRotation });

    canvasContainer.innerHTML = ''; // clear
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.height = viewport.height;
    canvas.width = viewport.width;
    canvasContainer.appendChild(canvas);

    currentPage1CanvasParams = { scale, viewport, targetRotation };

    await page.render({ canvasContext: ctx, viewport: viewport }).promise;

    initInteractiveBoxes(canvas.width, canvas.height);
}

async function renderPage(pageNum) {
    if (!globalPdfDoc) return;
    const page = await globalPdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: currentPage1CanvasParams.scale, rotation: currentPage1CanvasParams.targetRotation });

    let canvas = canvasContainer.querySelector('canvas');
    if (!canvas) return; // safety

    const ctx = canvas.getContext('2d');
    canvas.height = viewport.height;
    canvas.width = viewport.width;

    await page.render({ canvasContext: ctx, viewport: viewport }).promise;
}

function initInteractiveBoxes(canvasWidth, canvasHeight) {
    boxes = REGION_CONFIGS.map(conf => ({ ...conf, ...conf.defaultCoords }));

    boxes.forEach(box => {
        const boxEl = document.createElement('div');
        boxEl.className = 'bounding-box';
        boxEl.style.left = box.x + 'px';
        boxEl.style.top = box.y + 'px';
        boxEl.style.width = box.w + 'px';
        boxEl.style.height = box.h + 'px';
        boxEl.style.backgroundColor = `var(--box-color-${box.id})`;
        boxEl.style.borderColor = `var(--box-border-${box.id})`;

        const label = document.createElement('div');
        label.className = 'bounding-box-label';
        label.innerText = box.name;
        label.style.backgroundColor = `var(--box-border-${box.id})`;

        const resizeHandle = document.createElement('div');
        resizeHandle.className = 'resize-handle';

        boxEl.appendChild(label);
        boxEl.appendChild(resizeHandle);
        canvasContainer.appendChild(boxEl);

        boxEl.addEventListener('mousedown', (e) => {
            if (e.target === resizeHandle) {
                resizedBox = { el: boxEl, box: box };
            } else {
                draggedBox = { el: boxEl, box: box };
            }
            startX = e.clientX;
            startY = e.clientY;
            e.stopPropagation();
            e.preventDefault();
        });
    });

    updateCoordsDisplay();
}

document.addEventListener('mousemove', (e) => {
    if (draggedBox) {
        let dx = e.clientX - startX;
        let dy = e.clientY - startY;
        draggedBox.box.x += dx;
        draggedBox.box.y += dy;
        draggedBox.el.style.left = draggedBox.box.x + 'px';
        draggedBox.el.style.top = draggedBox.box.y + 'px';
        startX = e.clientX;
        startY = e.clientY;
    } else if (resizedBox) {
        let dx = e.clientX - startX;
        let dy = e.clientY - startY;
        resizedBox.box.w = Math.max(20, resizedBox.box.w + dx);
        resizedBox.box.h = Math.max(20, resizedBox.box.h + dy);
        resizedBox.el.style.width = resizedBox.box.w + 'px';
        resizedBox.el.style.height = resizedBox.box.h + 'px';
        startX = e.clientX;
        startY = e.clientY;
    }

    if (draggedBox || resizedBox) {
        updateCoordsDisplay();
    }
});

document.addEventListener('mouseup', () => {
    draggedBox = null;
    resizedBox = null;
});

function updateCoordsDisplay() {
    boxes.forEach(box => {
        const el = document.getElementById(`coord-${box.id}`);
        if (el) {
            el.innerHTML = `<strong style="color: var(--box-border-${box.id})">${box.name}</strong><br>x: ${Math.round(box.x)}, y: ${Math.round(box.y)}, w: ${Math.round(box.w)}, h: ${Math.round(box.h)}`;
        }
    });
}

async function processAllPages() {
    processBtn.disabled = true;
    processBtn.innerText = '處理中...';
    tbody.innerHTML = '';
    parsedResults = [];

    // Process page by page
    for (let i = 1; i <= globalPdfDoc.numPages; i++) {
        const page = await globalPdfDoc.getPage(i);
        const textContent = await page.getTextContent();

        // We need to map the text coordinates to our rotated viewport coordinates
        const viewport = page.getViewport({ scale: currentPage1CanvasParams.scale, rotation: currentPage1CanvasParams.targetRotation });

        let extracted = { 0: [], 1: [], 2: [], 3: [], 4: [] };

        textContent.items.forEach(item => {
            // pdf.js transform is [scaleX, skewY, skewX, scaleY, translateX, translateY]
            // We can convert PDF item point to Viewport point
            const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);

            // X and Y are text bottom-left baseline typically.
            const textX = tx[4];
            const textY = tx[5];
            // Width and height estimation in viewport space
            const textW = item.width * viewport.scale;
            const textH = item.height * viewport.scale;

            // Text Y in PDF logic is bottom up, but viewport transform maps it to top down.
            // Using a simple center point to check intersection ensures robustness
            const cx = textX + (textW / 2);
            const cy = textY - (textH / 2); // usually translateY is baseline, so center is up

            boxes.forEach(box => {
                // simple box intersection
                if (cx >= box.x && cx <= box.x + box.w &&
                    cy >= box.y && cy <= box.y + box.h) {
                    extracted[box.id].push(item.str);
                }
            });
        });

        const rowData = {
            pageNo: i,
            orderId: extracted[0].join(""),
            name: extracted[1].join(" "),
            phone: extracted[2].join(""),
            tracking: extracted[3].join(""),
            address: extracted[4].join(""),
            customPhone: "",
            customDeliveryDate: "",
            customTimeSlot: ""
        };
        parsedResults.push(rowData);

        // Append row
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${rowData.pageNo}</td>
            <td>${rowData.orderId}</td>
            <td>${rowData.name}</td>
            <td>${rowData.phone}#${rowData.tracking}</td>
            <td>${rowData.address}</td>
        `;

        // Add check button
        const tdAction = document.createElement('td');
        const btn = document.createElement('button');
        btn.className = "btn primary-btn";
        btn.style = "padding: 0.3rem 0.6rem; font-size: 0.8rem; background: #3b82f6;";
        btn.innerText = "👀 查看";
        btn.onclick = async () => {
            document.querySelectorAll('#resultTable tbody tr').forEach(r => r.classList.remove('active-row'));
            tr.classList.add('active-row');
            statusMsg.innerText = `🔍 正在查看第 ${rowData.pageNo} 頁，可對照提取結果`;
            await renderPage(rowData.pageNo);
        };
        tdAction.appendChild(btn);
        tr.appendChild(tdAction);

        const createCustomInput = (fieldKey) => {
            const td = document.createElement('td');
            const input = document.createElement('input');
            input.type = 'text';
            input.style.width = '80px';
            input.style.padding = '4px';
            input.style.boxSizing = 'border-box';
            input.style.border = '1px solid #ccc';
            input.style.borderRadius = '4px';
            input.style.color = '#000';
            input.oninput = (e) => {
                const val = e.target.value.trim();
                rowData[fieldKey] = val;
                if (val !== "") {
                    td.style.backgroundColor = '#fed7aa'; // tailwind orange-200
                    input.style.backgroundColor = '#ffedd5'; // tailwind orange-100
                    td.style.color = '#000'; // Make text legible
                } else {
                    td.style.backgroundColor = '';
                    input.style.backgroundColor = '';
                }
                updateExportCount();
            };
            td.appendChild(input);
            return td;
        };

        tr.appendChild(createCustomInput('customPhone'));
        tr.appendChild(createCustomInput('customDeliveryDate'));
        tr.appendChild(createCustomInput('customTimeSlot'));

        tbody.appendChild(tr);
    }

    processBtn.innerText = '解析完成';
    exportBtn.disabled = false;
    updateExportCount();
}

function updateExportCount() {
    let count = 0;
    parsedResults.forEach(r => {
        if (r.customPhone !== "") count++;
        if (r.customDeliveryDate !== "") count++;
        if (r.customTimeSlot !== "") count++;
    });
    if (count > 0) {
        exportBtn.innerText = `異動${count}處資料，匯出CSV`;
    } else {
        exportBtn.innerText = `匯出 CSV`;
    }
}

function exportCSV() {
    const d = new Date();
    const t = new Date(d);
    t.setDate(d.getDate() + 1);
    const fmt = x => x.getFullYear() + String(x.getMonth() + 1).padStart(2, '0') + String(x.getDate()).padStart(2, '0');
    const todayStr = fmt(d);
    const tmrStr = fmt(t);

    // 訂單編號,溫層,距離,規格,代收貨款,收件人姓名,收件人電話,收件人手機,收件地址,寄件人姓名,寄件人手機,寄件人地址,出貨日期,希望配達日,希望配合時段,品類代碼,易碎物品,精密儀器,託運備註
    let csvContent = "\uFEFF訂單編號,溫層,距離,規格,代收貨款,收件人姓名,收件人電話,收件人手機,收件地址,寄件人姓名,寄件人手機,寄件人地址,出貨日期,希望配達日,希望配合時段,品類代碼,易碎物品,精密儀器,託運備註\n";

    parsedResults.forEach(r => {
        const row = [
            `"${r.orderId.replace(/"/g, '""')}"`, // 訂單編號
            "3", // 溫層
            '', // 距離
            '', // 規格
            '', // 代收貨款
            `"${r.name.replace(/"/g, '""')}"`, // 收件人姓名
            r.customPhone !== "" ? r.customPhone : '', // 收件人電話
            `"${r.phone}#${r.tracking}"`, // 收件人手機 (合併結果)
            `"${r.address.replace(/"/g, '""')}"`, // 收件地址
            "日禾堂企業社(純粹鮮)", // 寄件人姓名
            "03-542-0010", // 寄件人手機
            "新竹市西濱路一段292-2號", // 寄件人地址
            todayStr, // 出貨日期
            r.customDeliveryDate !== "" ? r.customDeliveryDate : tmrStr, // 希望配達日
            r.customTimeSlot !== "" ? r.customTimeSlot : "", // 希望配合時段
            "0005", // 品類代碼
            "N", // 易碎物品
            "N", // 精密儀器
            ''  // 託運備註
        ];
        csvContent += row.join(",") + "\n";
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    const yymmdd = String(d.getFullYear()).slice(-2) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    link.setAttribute("download", `蝦皮訂單出貨轉出-黑貓宅急便${yymmdd}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}
