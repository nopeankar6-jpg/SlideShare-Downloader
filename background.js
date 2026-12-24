const OFFSCREEN_URL = 'offscreen.html';
let creatingOffscreen;

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'], documentUrls:[chrome.runtime.getURL(OFFSCREEN_URL)]});
  if (contexts.length) return;
  if (creatingOffscreen) return creatingOffscreen;
  creatingOffscreen = chrome.offscreen.createDocument({
    url:OFFSCREEN_URL,
    reasons:['BLOBS'],
    justification:'Store downloaded slide images and assemble them into a PDF.'
  });
  await creatingOffscreen;
  creatingOffscreen = null;
}

async function setProgress(progress) {
  await chrome.storage.local.set({progress});
  chrome.runtime.sendMessage({type:'PROGRESS',progress}).catch(()=>{});
}

async function processJob(job, resume=false) {
  await ensureOffscreen();
  await chrome.runtime.sendMessage({type:'OFFSCREEN_PROCESS',job,resume});
}

chrome.runtime.onMessage.addListener((msg,sender,sendResponse) => {
  (async()=>{
    if (msg.type === 'START_SCAN') {
      const tab = await chrome.tabs.get(msg.tabId);
      if (!tab.url || !/https?:\/\/(www\.)?slideshare\.net\//i.test(tab.url)) throw new Error('Hãy mở trang trình chiếu SlideShare trước.');
      await chrome.scripting.executeScript({target:{tabId:msg.tabId},files:['content.js']});
      await setProgress({status:'Đang quét',done:0,total:0,detail:'Đang cuộn trang để tìm slide...',message:'Đang thu thập ảnh slide. Không đóng tab SlideShare.'});
      const response = await chrome.tabs.sendMessage(msg.tabId,{type:'SCAN_SLIDESHARE'});
      if (!response?.ok) throw new Error(response?.error || 'Không quét được slide.');
      if (!response.slides?.length) throw new Error('Không tìm thấy slide. Trang có thể chưa tải xong hoặc SlideShare đã thay đổi cấu trúc.');
      const groups = new Map();
      for (const slide of response.slides) {
        let hostPath;
        try { const u = new URL(slide.url); hostPath = u.pathname.split('/').filter(Boolean)[0] || ''; }
        catch { continue; }
        if (!groups.has(hostPath)) groups.set(hostPath,[]);
        groups.get(hostPath).push(slide);
      }
      const mainGroup = [...groups.values()].sort((a,b)=>b.length-a.length)[0] || response.slides;
      const slides = mainGroup.sort((a,b)=>a.index-b.index);
      const job = {
        id:`${Date.now()}-${Math.random().toString(36).slice(2,8)}`,
        title:response.title || msg.title || 'SlideShare presentation',
        url:response.url || msg.url,
        filename:(response.url || msg.url).split('/').filter(Boolean).pop().replace(/[^a-z0-9_-]/gi,'_') + '.pdf',
        slides,
        createdAt:Date.now()
      };
      await chrome.storage.local.set({job});
      await setProgress({status:'Đã quét xong',done:0,total:slides.length,detail:`Tìm thấy ${slides.length} slide`,message:`Đã phát hiện ${slides.length} slide. Bắt đầu tải ảnh 2048px...`});
      await processJob(job,false);
      sendResponse({ok:true,count:slides.length});
    } else if (msg.type === 'RESUME_JOB') {
      const {job} = await chrome.storage.local.get('job');
      if (!job?.slides?.length) throw new Error('Không có tác vụ trước đó để tiếp tục.');
      await processJob(job,true);
      sendResponse({ok:true});
    } else if (msg.type === 'SCAN_PROGRESS') {
      const {progress} = await chrome.storage.local.get('progress');
      await setProgress({...progress,detail:`Đã phát hiện ${msg.count} slide`});
      sendResponse({ok:true});
    } else if (msg.type === 'OFFSCREEN_STATUS') {
      await setProgress(msg.progress);
      sendResponse({ok:true});
    } else if (msg.type === 'OFFSCREEN_FINISHED') {
      const {history=[]} = await chrome.storage.local.get('history');
      const next = [{title:msg.title,filename:msg.filename,pages:msg.pages,date:Date.now(),result:msg.result},...history].slice(0,30);
      await chrome.storage.local.set({history:next});
      if (msg.clearJob) await chrome.storage.local.remove('job');
      sendResponse({ok:true});
    } else if (msg.type === 'OFFSCREEN_DOWNLOAD') {
      const id = await chrome.downloads.download({url:msg.url,filename:msg.filename,saveAs:true});
      sendResponse({ok:true,downloadId:id});
    }
  })().catch(async error=>{
    await setProgress({status:'Lỗi',done:0,total:0,detail:'Tác vụ gặp lỗi',message:error.message || String(error)});
    sendResponse({ok:false,error:error.message || String(error)});
  });
  return true;
});
