const DB_NAME = 'ssdp-store';
const DB_VERSION = 1;
let running = false;

function openDB() {
  return new Promise((resolve,reject)=>{
    const request = indexedDB.open(DB_NAME,DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('images')) db.createObjectStore('images',{keyPath:'key'});
    };
    request.onsuccess = ()=>resolve(request.result);
    request.onerror = ()=>reject(request.error);
  });
}

async function getImage(key) {
  const db = await openDB();
  return new Promise((resolve,reject)=>{
    const tx = db.transaction('images','readonly');
    const req = tx.objectStore('images').get(key);
    req.onsuccess = ()=>resolve(req.result?.blob || null);
    req.onerror = ()=>reject(req.error);
  });
}

async function putImage(key,blob) {
  const db = await openDB();
  return new Promise((resolve,reject)=>{
    const tx = db.transaction('images','readwrite');
    tx.objectStore('images').put({key,blob});
    tx.oncomplete = ()=>resolve();
    tx.onerror = ()=>reject(tx.error);
  });
}

async function deleteJobImages(jobId) {
  const db = await openDB();
  return new Promise((resolve,reject)=>{
    const tx = db.transaction('images','readwrite');
    const store = tx.objectStore('images');
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      if (String(cursor.key).startsWith(jobId + ':')) cursor.delete();
      cursor.continue();
    };
    tx.oncomplete = ()=>resolve();
    tx.onerror = ()=>reject(tx.error);
  });
}

async function status(progress) {
  await chrome.runtime.sendMessage({type:'OFFSCREEN_STATUS',progress}).catch(()=>{});
}

async function toJpeg(blob) {
  let bitmap;
  try { bitmap = await createImageBitmap(blob); }
  catch { throw new Error(`Không giải mã được ảnh (${blob.type}, ${blob.size} byte).`); }

  const {width, height} = bitmap;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';               // tránh nền đen nếu ảnh trong suốt
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();

  const jpeg = await canvas.convertToBlob({type:'image/jpeg', quality:0.95});
  return {bytes:new Uint8Array(await jpeg.arrayBuffer()), width, height};
}

function bytesFromString(str) { return new TextEncoder().encode(str); }
function concat(parts) {
  const size = parts.reduce((sum,p)=>sum+p.length,0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { out.set(part,offset); offset += part.length; }
  return out;
}

async function buildPdf(blobs) {
  const objects = [];
  const pageRefs = [];
  objects[1] = bytesFromString('<< /Type /Catalog /Pages 2 0 R >>');
  for (let i=0;i<blobs.length;i++) {
    const {bytes,width,height} = await toJpeg(blobs[i]);
    const imageId = 3 + i*3;
    const contentId = imageId + 1;
    const pageId = imageId + 2;
    const pageW = width * 72 / 300;
    const pageH = height * 72 / 300;
    const imageHeader = bytesFromString(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`);
    const imageFooter = bytesFromString('\nendstream');
    objects[imageId] = concat([imageHeader,bytes,imageFooter]);
    const content = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
    const contentBytes = bytesFromString(content);
    objects[contentId] = bytesFromString(`<< /Length ${contentBytes.length} >>\nstream\n${content}endstream`);
    objects[pageId] = bytesFromString(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageRefs.push(`${pageId} 0 R`);
  }
  objects[2] = bytesFromString(`<< /Type /Pages /Kids [${pageRefs.join(' ')}] /Count ${blobs.length} >>`);
  const maxId = objects.length - 1;
  const parts = [bytesFromString('%PDF-1.4\n%âãÏÓ\n')];
  const offsets = [0];
  let position = parts[0].length;
  for (let id=1;id<=maxId;id++) {
    const start = bytesFromString(`${id} 0 obj\n`);
    const end = bytesFromString('\nendobj\n');
    offsets[id] = position;
    parts.push(start,objects[id],end);
    position += start.length + objects[id].length + end.length;
  }
  const xrefOffset = position;
  let xref = `xref\n0 ${maxId+1}\n0000000000 65535 f \n`;
  for (let id=1;id<=maxId;id++) xref += `${String(offsets[id]).padStart(10,'0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${maxId+1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  parts.push(bytesFromString(xref));
  return new Blob([concat(parts)],{type:'application/pdf'});
}

async function runJob(job) {
  if (running) return;
  running = true;
  try {
    const slides = [...job.slides].sort((a,b)=>a.index-b.index);
    const downloaded = new Map();
    let done = 0;
    for (let n=0;n<slides.length;n++) {
      const slide = slides[n];
      const key = `${job.id}:${slide.index}`;
      let blob = await getImage(key);
      if (!blob) {
        let lastError;
        for (let attempt=1;attempt<=3;attempt++) {
          try {
            await status({status:'Đang tải ảnh',done,total:slides.length,detail:`Slide ${slide.index} · lần thử ${attempt}/3`,message:`Đang tải slide ${slide.index}/${slides.length}...`});
            const response = await fetch(slide.url,{credentials:'omit',referrer:job.url});
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const type = response.headers.get('content-type') || '';
            if (!type.startsWith('image/')) throw new Error('Máy chủ không trả về ảnh.');
            blob = await response.blob();
            if (blob.size < 1000) throw new Error('Ảnh tải về không hợp lệ.');
            await putImage(key,blob);
            lastError = null;
            break;
          } catch (error) {
            lastError = error;
            await new Promise(resolve=>setTimeout(resolve,700*attempt));
          }
        }
        if (lastError) throw new Error(`Không tải được slide ${slide.index} sau 3 lần: ${lastError.message}`);
      }
      downloaded.set(slide.index,blob);
      done++;
      await status({status:'Đang tải ảnh',done,total:slides.length,detail:`Đã tải ${done}/${slides.length}`,message:`Đã tải ${done}/${slides.length} slide.`});
    }
    const ordered = slides.map(s=>downloaded.get(s.index));
    await status({status:'Đang tạo PDF',done:slides.length,total:slides.length,detail:'Đang ghép ảnh thành PDF...',message:'Đã tải đủ ảnh. Đang tạo PDF...'});
    const pdf = await buildPdf(ordered);
    const blobUrl = URL.createObjectURL(pdf);
    const download = await chrome.runtime.sendMessage({type:'OFFSCREEN_DOWNLOAD',url:blobUrl,filename:job.filename});
    if (!download?.ok) throw new Error('Chrome không thể bắt đầu tải PDF.');
    await chrome.runtime.sendMessage({type:'OFFSCREEN_FINISHED',title:job.title,filename:job.filename,pages:slides.length,result:'Hoàn tất',clearJob:true});
    await status({status:'Hoàn tất',done:slides.length,total:slides.length,detail:`PDF gồm ${slides.length} trang`,message:`Đã tạo ${job.filename}. Kiểm tra danh sách tải xuống của Chrome.`});
    // Keep cached images for a short period so a user can inspect/retry if needed.
    setTimeout(()=>URL.revokeObjectURL(blobUrl),10*60*1000);
    await deleteJobImages(job.id);
  } catch (error) {
    await status({status:'Tạm dừng / lỗi',done:0,total:job.slides.length,detail:'Có thể nhấn Tiếp tục tải để thử lại',message:error.message || String(error)});
    await chrome.runtime.sendMessage({type:'OFFSCREEN_FINISHED',title:job.title,filename:job.filename,pages:0,result:'Lỗi / có thể tiếp tục',clearJob:false}).catch(()=>{});
  } finally { running = false; }
}

chrome.runtime.onMessage.addListener((msg,sender,sendResponse)=>{
  if (msg.type === 'OFFSCREEN_PROCESS') {
    runJob(msg.job);
    sendResponse({ok:true});
  }
});
