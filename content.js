(() => {
  if (window.__ssdpInstalled) return;
  window.__ssdpInstalled = true;

  function extractSlides() {
    const found = new Map();
    const imgs = document.querySelectorAll('img[id^="slide-image-"]');
    for (const img of imgs) {
      const match = img.id.match(/^slide-image-(\d+)$/);
      if (!match) continue;
      const index = Number(match[1]);
      const candidates = [];
      const add = (url, width = 0) => {
        if (!url || !/^https?:\/\//i.test(url)) return;
        try {
          const u = new URL(url, location.href);
          if (!/(^|\.)slidesharecdn\.com$/i.test(u.hostname)) return;
          candidates.push({url:u.href,width});
        } catch {}
      };
      add(img.currentSrc, 0);
      add(img.getAttribute('src'), 0);
      add(img.getAttribute('data-src'), 0);
      const srcset = img.getAttribute('srcset') || '';
      srcset.split(',').forEach(part => {
        const bits = part.trim().split(/\s+/);
        const w = (bits[1] || '').match(/(\d+)w/);
        add(bits[0], w ? Number(w[1]) : 0);
      });
      if (!candidates.length) continue;
      // Prefer 2048px when offered; otherwise use the largest available image.
      candidates.sort((a,b) => {
        const a2048 = /-2048\.(jpg|jpeg)$/i.test(a.url) ? 1 : 0;
        const b2048 = /-2048\.(jpg|jpeg)$/i.test(b.url) ? 1 : 0;
        return b2048 - a2048 || b.width - a.width;
      });
      const previous = found.get(index);
      const best = candidates[0];
      if (!previous || best.width > previous.width || /-2048\./i.test(best.url)) found.set(index,best);
    }
    return [...found.entries()].sort((a,b)=>a[0]-b[0]).map(([index,item])=>({index,url:item.url}));
  }

  async function scan() {
    const collected = new Map();
    let unchangedAtBottom = 0;
    let lastCount = 0;
    let lastHeight = 0;
    const maxRounds = 1800;

    for (let round=0; round<maxRounds; round++) {
      extractSlides().forEach(slide=>collected.set(slide.index,slide.url));
      const count = collected.size;
      const metrics = await new Promise(resolve => {
        requestAnimationFrame(() => resolve({
          y: window.scrollY,
          height: document.documentElement.scrollHeight,
          viewport: window.innerHeight
        }));
      });
      const atBottom = metrics.y + metrics.viewport >= metrics.height - 120;
      if (count !== lastCount || metrics.height !== lastHeight) unchangedAtBottom = 0;
      else if (atBottom) unchangedAtBottom++;
      lastCount = count;
      lastHeight = metrics.height;
      chrome.runtime.sendMessage({type:'SCAN_PROGRESS',count}).catch(()=>{});
      if (atBottom && unchangedAtBottom >= 18) break;
      window.scrollTo(0, Math.min(metrics.y + Math.floor(metrics.viewport*0.8), metrics.height));
      await new Promise(resolve=>setTimeout(resolve,450));
    }
    extractSlides().forEach(slide=>collected.set(slide.index,slide.url));
    return [...collected.entries()].sort((a,b)=>a[0]-b[0]).map(([index,url])=>({index,url}));
  }

  chrome.runtime.onMessage.addListener((msg,sender,sendResponse) => {
    if (msg.type !== 'SCAN_SLIDESHARE') return;
    scan().then(slides=>sendResponse({ok:true,slides,title:document.title,url:location.href}))
      .catch(error=>sendResponse({ok:false,error:String(error)}));
    return true;
  });
})();
