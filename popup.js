const $ = (id) => document.getElementById(id);
let activeTab = null;

function renderProgress(p = {}) {
  const total = Number(p.total || 0);
  const done = Number(p.done || 0);
  const percent = total ? Math.min(100, Math.round(done / total * 100)) : 0;
  $('status').textContent = p.status || 'Sẵn sàng';
  $('percent').textContent = `${percent}%`;
  $('bar').style.width = `${percent}%`;
  $('count').textContent = `${done} / ${total} slide`;
  $('detail').textContent = p.detail || 'Chưa bắt đầu';
  if (p.message) $('message').textContent = p.message;
}

async function refresh() {
  const tabs = await chrome.tabs.query({active:true,currentWindow:true});
  activeTab = tabs[0];
  if (activeTab?.url && /slideshare\.net/.test(activeTab.url)) {
    $('pageTitle').textContent = activeTab.title || 'SlideShare presentation';
    $('pageUrl').textContent = activeTab.url;
  } else {
    $('pageTitle').textContent = 'Không phải trang SlideShare';
    $('pageUrl').textContent = 'Hãy mở một trang trình chiếu SlideShare.';
    $('start').disabled = true;
  }
  const data = await chrome.storage.local.get(['progress','history','job']);
  renderProgress(data.progress || {});
  $('resume').disabled = !data.job?.slides?.length;
  renderHistory(data.history || []);
}

function renderHistory(items) {
  const root = $('history');
  if (!items.length) { root.innerHTML = '<div class="empty">Chưa có lịch sử tải.</div>'; return; }
  root.innerHTML = '';
  items.slice(0,10).forEach(item => {
    const div = document.createElement('div');
    div.className = 'history-item';
    const title = document.createElement('strong'); title.textContent = item.title || item.filename;
    const meta = document.createElement('span');
    meta.textContent = `${item.pages} trang · ${new Date(item.date).toLocaleString('vi-VN')} · ${item.result}`;
    div.append(title,meta); root.append(div);
  });
}

async function send(message) {
  try { return await chrome.runtime.sendMessage(message); }
  catch (e) { $('message').textContent = e.message; }
}

$('start').addEventListener('click', async () => {
  if (!activeTab?.id) return;
  $('start').disabled = true;
  $('message').textContent = 'Đang quét các slide trên trang...';
  const result = await send({type:'START_SCAN', tabId:activeTab.id, url:activeTab.url, title:activeTab.title});
  if (!result?.ok) $('message').textContent = result?.error || 'Không thể bắt đầu.';
  $('start').disabled = false;
  await refresh();
});

$('resume').addEventListener('click', async () => {
  $('resume').disabled = true;
  const result = await send({type:'RESUME_JOB'});
  if (!result?.ok) $('message').textContent = result?.error || 'Không có tác vụ để tiếp tục.';
  await refresh();
});

$('clearHistory').addEventListener('click', async () => {
  await chrome.storage.local.set({history:[]});
  renderHistory([]);
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'PROGRESS') renderProgress(msg.progress);
  if (msg.type === 'SCAN_DONE') $('message').textContent = msg.message;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.progress) renderProgress(changes.progress.newValue);
  if (area === 'local' && changes.history) renderHistory(changes.history.newValue || []);
  if (area === 'local' && changes.job) $('resume').disabled = !changes.job.newValue?.slides?.length;
});

refresh();
