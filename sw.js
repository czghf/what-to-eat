/* 今天吃什么 · Service Worker
 * 策略：
 *  - 预缓存核心静态资源，安装后即可离线打开
 *  - 导航请求：网络优先，失败回退缓存；只缓存成功响应（404 不污染首页）
 *  - 静态资源：缓存优先，后台静默更新（stale-while-revalidate）
 */

/* 版本号变更会清理旧缓存：v3 用来清掉早期可能被 404 页面污染的 index.html */
var CACHE = 'what-to-eat-v3';
var PRECACHE = [
  './',
  './index.html',
  './manifest.json',
  './favicon-64.png',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', function(e){
  e.waitUntil(
    caches.open(CACHE).then(function(cache){
      /* 逐个添加，单个资源失败不影响其余预缓存 */
      return Promise.all(PRECACHE.map(function(url){
        return cache.add(url).catch(function(){});
      }));
    }).then(function(){
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.map(function(key){
        if(key !== CACHE) return caches.delete(key);
      }));
    }).then(function(){
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function(e){
  var req = e.request;
  if(req.method !== 'GET') return;

  var url = new URL(req.url);
  if(url.origin !== self.location.origin) return;

  /* 页面导航：网络优先，离线时回退到缓存的 index.html */
  if(req.mode === 'navigate'){
    e.respondWith(
      fetch(req).then(function(resp){
        /* 只有成功响应才能当首页缓存：否则访问一次 404，
           离线时打开应用就会显示那个 404 页面 */
        if(resp && resp.ok){
          var copy = resp.clone();
          e.waitUntil(caches.open(CACHE).then(function(cache){
            return cache.put('./index.html', copy);
          }));
        }
        return resp;
      }).catch(function(){
        return caches.match('./index.html').then(function(r){
          return r || caches.match('./');
        });
      })
    );
    return;
  }

  /* 静态资源：缓存优先，后台更新 */
  e.respondWith(
    caches.match(req).then(function(cached){
      var network = fetch(req).then(function(resp){
        if(resp && resp.status === 200){
          var copy = resp.clone();
          /* 后台写缓存交给 waitUntil，避免 SW 被提前终止导致更新丢失 */
          e.waitUntil(caches.open(CACHE).then(function(cache){
            return cache.put(req, copy);
          }));
        }
        return resp;
      }).catch(function(){
        return cached;
      });
      return cached || network;
    })
  );
});
