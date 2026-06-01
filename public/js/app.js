// A音乐播放器 - Main App
const App = {
  page: 'home',
  loggedIn: false,
  user: null,
  songCache: {},
  neLoggedIn: false,
  searchPlatform: "all",

  init() {
    Player.init();
    this.bindNav();
    this.bindSearch();
    this.bindSearchFilters();
    this.bindServerConfig();
    this.bindPlayer();
    this.bindModals();
    this.bindNeQR();
    this.checkAuth();
  },

  // Auth
  async checkAuth() {
    const token = API.getToken();
    if (!token) { this.showLogin(); return; }
    try {
      const data = await API.getMe();
      if (data.user) { this.loggedIn = true; this.user = data.user; this.showMain(); this.loadHome(); this.checkNeStatus(); }
      else { this.showLogin(); }
    } catch(e) { this.showLogin(); }
  },

  showLogin() {
    document.getElementById('login-screen').classList.remove('hidden');
    document.getElementById('main-screen').classList.remove('visible');
  },

  showMain() {
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('main-screen').classList.add('visible');
    document.getElementById('user-nickname').textContent = this.user.nickname || this.user.username;
  },

  async doLogin() {
    const u = document.getElementById('login-username').value.trim();
    const p = document.getElementById('login-password').value;
    const e = document.getElementById('login-error');
    if (!u || !p) { e.textContent = '请填写用户名和密码'; return; }
    try {
      const data = await API.login(u, p);
      if (data.error) { e.textContent = data.error; return; }
      API.setToken(data.token);
      this.user = data.user;
      this.loggedIn = true;
      e.textContent = '';
      this.showMain();
      this.loadHome();
    } catch(err) { e.textContent = '登录失败，请检查网络'; }
  },

  async doRegister() {
    const u = document.getElementById('reg-username').value.trim();
    const p = document.getElementById('reg-password').value;
    const n = document.getElementById('reg-nickname').value.trim();
    const e = document.getElementById('reg-error');
    if (!u || !p) { e.textContent = '请填写用户名和密码'; return; }
    if (p.length < 6) { e.textContent = '密码至少6位'; return; }
    try {
      const data = await API.register(u, p, n || u);
      if (data.error) { e.textContent = data.error; return; }
      API.setToken(data.token);
      this.user = data.user;
      this.loggedIn = true;
      e.textContent = '';
      this.showMain();
      this.loadHome();
    } catch(err) { e.textContent = '注册失败，请检查网络'; }
  },

  doLogout() {
    API.clearToken();
    this.neLoggedIn = false;
    this.loggedIn = false;
    this.user = null;
    this.showLogin();
  },

  // NetEase QR Login
  async checkNeStatus(){try{const d=await API.neStatus();this.neLoggedIn=d.loggedIn;this.updateNeBtn()}catch(e){}},
  updateNeBtn(){const btn=document.getElementById("ne-status-btn");if(btn)btn.classList.toggle("loggedin",this.neLoggedIn);const banner=document.getElementById("login-banner");if(banner)banner.style.display=this.neLoggedIn?"none":"flex"},
  bindNeQR(){document.getElementById("ne-status-btn").addEventListener("click",()=>this.showNeQR());const loginBanner=document.getElementById("login-banner");if(loginBanner)loginBanner.addEventListener("click",()=>this.showNeQR());document.getElementById("ne-qr-close").addEventListener("click",()=>document.getElementById("ne-qr-modal").style.display="none");document.getElementById("ne-qr-bg").addEventListener("click",()=>document.getElementById("ne-qr-modal").style.display="none");document.getElementById("ne-qr-refresh").addEventListener("click",()=>this.startNeQR());document.getElementById("ne-logout-btn").addEventListener("click",()=>this.doNeLogout())},
  async showNeQR(){document.getElementById("ne-qr-modal").style.display="flex";if(this.neLoggedIn){document.getElementById("ne-qr-tip").textContent="已登录网易云音乐";document.getElementById("ne-qr-tip").style.color="var(--green)";document.getElementById("ne-logout-btn").style.display="block";document.getElementById("ne-qr-refresh").style.display="none";document.getElementById("ne-qr-img").style.display="none"}else{document.getElementById("ne-qr-tip").textContent="请用网易云App扫码登录";document.getElementById("ne-qr-tip").style.color="var(--text2)";document.getElementById("ne-logout-btn").style.display="none";document.getElementById("ne-qr-refresh").style.display="block";document.getElementById("ne-qr-img").style.display="block";this.startNeQR()}},
  async startNeQR(){try{const d=await API.neQRKey();if(d.qrImage){document.getElementById("ne-qr-img").src=d.qrImage;document.getElementById("ne-qr-tip").textContent="请用网易云App扫码";this._qrKey=d.unikey;this.pollQR()}}catch(e){this.toast("获取二维码失败")}},
  async pollQR(){if(!this._qrKey)return;try{const d=await API.neQRCheck(this._qrKey);if(d.status==="success"){this.neLoggedIn=true;this.updateNeBtn();document.getElementById("ne-qr-tip").textContent="登录成功!"+(d.nickname||"");document.getElementById("ne-qr-tip").style.color="var(--green)";document.getElementById("ne-logout-btn").style.display="block";document.getElementById("ne-qr-refresh").style.display="none";document.getElementById("ne-qr-img").style.display="none";this.toast("网易云登录成功，现在可以播放完整歌曲");this._qrKey=null}else if(d.status==="expired"){document.getElementById("ne-qr-tip").textContent="二维码已过期，请刷新";document.getElementById("ne-qr-tip").style.color="var(--accent)";this._qrKey=null}else if(d.status==="scanned"){document.getElementById("ne-qr-tip").textContent="已扫描，请确认登录";setTimeout(()=>this.pollQR(),2000)}else{setTimeout(()=>this.pollQR(),2000)}}catch(e){this._qrKey=null}},
  async doNeLogout(){await API.neLogout();this.neLoggedIn=false;this.updateNeBtn();document.getElementById("ne-qr-modal").style.display="none";this.toast("已退出网易云登录")},


  // Navigation
  bindNav() {
    document.querySelectorAll('.nav-item').forEach(item => {
      item.addEventListener('click', () => this.go(item.dataset.page));
    });
  },

  go(page) {
    this.page = page;
    document.querySelectorAll('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.page === page));
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === `page-${page}`));
    if (page === 'search') setTimeout(() => document.getElementById('search-input')?.focus(), 200);
    if (page === 'library') this.loadLibrary();
    if (page === 'home') this.loadHome();
  },

  // Home
  async loadHome() {
    this.renderCategories();
    this.renderBanners();
    this.renderNewSongs();
    this.renderTopPlaylists();
  },
  async _origLoadHome() {
    this.renderBanners();
    this.renderCategories();
    this.renderNewSongs();
    this.renderTopPlaylists();
  },

  async renderBanners() {
    const el = document.getElementById('banners');
    try {
      const data = await API.getBanners();
      if (data.banners && data.banners.length) {
        el.innerHTML = `<div class="banner-slider">${data.banners.slice(0,6).map(b => `
          <div class="banner-item"><img src="${b.pic || b.imageUrl}" alt="" ><span class="banner-tag">${b.typeTitle || '推荐'}</span></div>
        `).join('')}</div>`;
        return;
      }
    } catch(e) {}
    el.innerHTML = `<div class="banner-slider"><div class="banner-item" style="background:linear-gradient(135deg,var(--accent),#8b0000);display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:700">🎵 A音乐播放器</div></div>`;
  },

  renderCategories() {
    document.getElementById('categories').innerHTML = `
      <div class="cat-grid">
        ${[
          {icon:'🔥',name:'热门推荐',kw:'热门'},
          {icon:'🆕',name:'新歌速递',kw:'最新'},
          {icon:'🇨🇳',name:'华语流行',kw:'华语'},
          {icon:'🎸',name:'欧美经典',kw:'欧美'},
          {icon:'🎹',name:'轻音乐',kw:'钢琴'},
          {icon:'🎤',name:'K歌热榜',kw:'KTV'}
        ].map(c => `<div class="cat-item" data-kw="${c.kw}"><span class="cat-icon">${c.icon}</span>${c.name}</div>`).join('')}
      </div>`;
    document.querySelectorAll('.cat-item').forEach(el => {
      el.addEventListener('click', () => { this.go('search'); document.getElementById('search-input').value = el.dataset.kw; this.doSearch(el.dataset.kw); });
    });
  },

  async renderNewSongs() {
    const el = document.getElementById('new-songs');
    el.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div><span>加载中...</span></div>';
    try {
      const data = await API.getNewSongs();
      if (data.songs && data.songs.length) this.cache(data.songs);
      el.innerHTML = `<div class="song-list">${this.songList(data.songs || [], true)}</div>`;
      this.bindSongClicks(el);
    } catch(e) { el.innerHTML = '<div class="empty"><p>加载失败</p></div>'; }
  },

  async renderTopPlaylists() {
    const el = document.getElementById('top-playlists');
    try {
      const data = await API.getPersonalized();
      if (data.playlists && data.playlists.length) {
        el.innerHTML = `<div class="h-scroll">${data.playlists.slice(0,12).map(pl => `
          <div class="h-card" data-plid="${pl.id}">
            <div class="h-card-img"><img src="${pl.cover}" alt="" loading="lazy" ></div>
            <div class="h-card-name">${this.esc(pl.name)}</div>
            <div class="h-card-sub">${(pl.playCount/10000).toFixed(0)}万次播放</div>
          </div>
        `).join('')}</div>`;
        el.querySelectorAll('.h-card').forEach(card => {
          card.addEventListener('click', () => this.openPlaylist(card.dataset.plid));
        });
        return;
      }
    } catch(e) {}
    el.innerHTML = '';
  },

  async openPlaylist(id) {
    try {
      const data = await API.getPlaylist(id);
      if (!data.songs) { this.toast('加载失败'); return; }
      this.cache(data.songs);
      this.go('home');
      const el = document.getElementById('new-songs');
      document.querySelector('#page-home .sec-head h3').textContent = `📋 ${data.name}`;
      el.innerHTML = `<div class="song-list">${this.songList(data.songs, false)}</div>`;
      this.bindSongClicks(el);
    } catch(e) { this.toast('加载失败'); }
  },

  // Search
  bindSearch() {
    const inp = document.getElementById('search-input');
    const clr = document.getElementById('search-clear');
    let timer;
    inp.addEventListener('input', () => {
      clearTimeout(timer);
      clr.style.display = inp.value ? 'flex' : 'none';
      if (inp.value.trim()) timer = setTimeout(() => this.doSearch(inp.value.trim()), 400);
    });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(timer); this.doSearch(inp.value.trim()); } });
    clr.addEventListener('click', () => { inp.value = ''; clr.style.display = 'none'; document.getElementById('search-results').innerHTML = '<div class="empty"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg><p>输入关键词搜索音乐</p></div>'; });
  },



  bindServerConfig() {
    const toggle = document.getElementById('server-toggle');
    const edit = document.getElementById('server-edit');
    const input = document.getElementById('server-url');
    const save = document.getElementById('server-save');
    if (!toggle) return;
    const current = API.getServer();
    if (current) input.value = current;
    toggle.addEventListener('click', () => {
      edit.style.display = edit.style.display === 'none' ? 'block' : 'none';
    });
    save.addEventListener('click', () => {
      const url = input.value.trim().replace(/\/+$/, '');
      if (url) {
        API.setServer(url);
        this.toast('服务器地址已保存');
        edit.style.display = 'none';
      }
    });
  },
  bindSearchFilters() {
    document.querySelectorAll('.sfilter').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.sfilter').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.searchPlatform = btn.dataset.pf;
        const kw = document.getElementById('search-input').value.trim();
        if (kw) this.doSearch(kw);
      });
    });
  },
  async doSearch(kw) {
    document.getElementById("search-results").innerHTML = "<div class=spinner-wrap><div class=spinner></div><span>搜索中...</span></div>";
    const el = document.getElementById('search-results');
    el.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div><span>搜索中...</span></div>';
    try {
      const data = await API.search(kw, 30, this.searchPlatform);
      if (data.songs && data.songs.length) this.cache(data.songs);
      el.innerHTML = data.songs && data.songs.length
        ? `<div class="song-list">${this.songList(data.songs, false)}</div>`
        : `<div class="empty"><p>未找到 "${kw}"</p></div>`;
      this.bindSongClicks(el);
    } catch(e) { el.innerHTML = '<div class="empty"><p>搜索失败</p></div>'; }
  },

  // Song helpers
  cache(songs) { songs.forEach(s => { this.songCache[s.id] = s; }); },
  getSong(id) { return this.songCache[id]; },

  songList(songs, showIdx) {
    const pnames = { netease: '网易云', qq: 'QQ音乐', kugou: '酷狗' };
    const pcolors = { netease: '#c62f2f', qq: '#31c27c', kugou: '#2a9df4' };
    return songs.map((s, i) => `
      <div class="song-item" data-sid="${s.id}">
        ${showIdx ? `<div class="song-idx">${i+1}</div>` : ''}
        <div class="song-cover">${s.cover ? `<img src="${s.cover}?param=60y60" alt="" loading="lazy">` : '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>'}</div>
        <div class="song-info">
          <div class="song-name">${this.esc(s.title)}</div>
          <span class="platform-badge ${s.platform}" style="font-size:9px;padding:1px 6px;border-radius:8px;background:${pcolors[s.platform]||"#666"}15;color:${pcolors[s.platform]||"#999"};margin-right:4px">${pnames[s.platform]||song.platformName||""}</span><div class="song-art">${this.esc(s.artist)}${s.album ? ' · '+this.esc(s.album) : ''}</div>
        </div>
        <div class="song-btns">
          <button class="song-btn" data-act="fav" data-sid="${s.id}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg></button>
          <button class="song-btn" data-act="add" data-sid="${s.id}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg></button>
        </div>
      </div>`).join('');
  },

  bindSongClicks(el) {
    el.querySelectorAll('.song-item').forEach(item => {
      item.addEventListener('click', e => {
        if (e.target.closest('.song-btn')) return;
        const song = this.getSong(item.dataset.sid);
        if (!song) return;
        const songs = [...el.querySelectorAll('.song-item')].map(i => this.getSong(i.dataset.sid)).filter(Boolean);
        Player.play(song, songs);
        this.showPlayer();
      });
      item.querySelectorAll('.song-btn').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const song = this.getSong(btn.dataset.sid);
          if (!song) return;
          if (btn.dataset.act === 'fav') this.toggleFav(btn, song);
          else this.showAddPlModal(song);
        });
      });
    });
  },

  async toggleFav(btn, song) {
    if (!this.loggedIn) { this.toast('请先登录'); return; }
    const data = await API.toggleFavorite(song.id, { title: song.title, artist: song.artist, cover: song.cover, platform: song.platform });
    btn.classList.toggle('faved', data.favorited);
    this.toast(data.favorited ? '已收藏' : '已取消');
  },

  // Player UI
  bindPlayer() {
    document.getElementById('mini-body').addEventListener('click', () => { if (Player.current) this.showPlayer(); });
    document.getElementById('mini-play').addEventListener('click', e => { e.stopPropagation(); Player.toggle(); });
    document.getElementById('pl-collapse').addEventListener('click', () => this.hidePlayer());
    document.getElementById('pl-bg').addEventListener('click', () => this.hidePlayer());
    document.getElementById('pl-play').addEventListener('click', () => Player.toggle());
    document.getElementById('pl-next').addEventListener('click', () => Player.next());
    document.getElementById('pl-prev').addEventListener('click', () => Player.prev());
    document.getElementById('pl-shuffle').addEventListener('click', () => Player.toggleShuffle());
    document.getElementById('pl-repeat').addEventListener('click', () => Player.toggleRepeat());
    document.getElementById('pl-fav').addEventListener('click', () => {
      if (!Player.current) return;
      const btn = document.getElementById('pl-fav');
      this.toggleFav(btn, Player.current);
    });
    document.getElementById('pl-add').addEventListener('click', () => {
      if (Player.current) this.showAddPlModal(Player.current);
    });

    const pb = document.getElementById('prog-bar');
    pb.addEventListener('click', e => { const r = pb.getBoundingClientRect(); Player.seek(((e.clientX-r.left)/r.width)*100); });

    document.getElementById('logout-btn').addEventListener('click', () => this.doLogout());
    document.getElementById('login-submit').addEventListener('click', () => this.doLogin());
    document.getElementById('reg-submit').addEventListener('click', () => this.doRegister());
    document.getElementById('show-reg').addEventListener('click', () => { document.getElementById('login-form').style.display='none'; document.getElementById('reg-form').style.display='flex'; });
    document.getElementById('show-login').addEventListener('click', () => { document.getElementById('reg-form').style.display='none'; document.getElementById('login-form').style.display='flex'; });
  },

  updateMini() {
    const s = Player.current;
    document.getElementById("mini-name").textContent = s ? s.title : "未选择";
    document.getElementById("mini-art").textContent = s ? s.artist + " - " + (s.platformName||"") : "";
    document.getElementById("mini-play").innerHTML = Player.playing
      ? String.raw`<svg width=22 height=22 viewBox="0 0 24 24" fill=currentColor><rect x=6 y=4 width=4 height=16/><rect x=14 y=4 width=4 height=16/></svg>`
      : String.raw`<svg width=22 height=22 viewBox="0 0 24 24" fill=currentColor><polygon points="6,3 20,12 6,21"/></svg>`;
    if (!s) { document.getElementById("mini-player").style.display = "none"; return; }
    document.getElementById("mini-player").style.display = "block";
    const cov = document.getElementById("mini-cover");
    if (s.cover) cov.innerHTML = String.raw`<img src="${s.cover}?param=50y50" alt="" style="width:36px;height:36px;border-radius:6px;object-fit:cover" >`;
    else cov.innerHTML = String.raw`<svg width=20 height=20><circle cx=10 cy=10 r=8 fill=none stroke=gray stroke-width=1.5/></svg>`;
  },

  async updatePlayer() {
    const s = Player.current;
    const show = !!s;
    document.getElementById("player-overlay").style.display = show ? "flex" : "";
    if (!s) return;
    document.getElementById("pl-name").textContent = s.title || "";
    document.getElementById("pl-art").textContent = s.artist || "";
    const pb = document.getElementById("pl-platform");
    if (pb) { pb.textContent = s.platformName || ""; pb.className = "platform-badge " + (s.platform||""); }
    document.getElementById("pl-play").innerHTML = Player.playing
      ? "<svg width=32 height=32 viewBox=\"0 0 24 24\" fill=white><rect x=6 y=4 width=4 height=16/><rect x=14 y=4 width=4 height=16/></svg>"
      : "<svg width=32 height=32 viewBox=\"0 0 24 24\" fill=white><polygon points=\"6,3 20,12 6,21\"/></svg>";
    document.getElementById("pl-shuffle").classList.toggle("active", Player.shuffled);
    const rbtn = document.getElementById("pl-repeat");
    rbtn.classList.toggle("active", Player.repeat > 0);
    if (Player.repeat === 2) rbtn.innerHTML = "<svg width=20 height=20 viewBox=\"0 0 24 24\" fill=none stroke=currentColor stroke-width=2><polyline points=\"17 1 21 5 17 9\"/><path d=\"M3 11V9a4 4 0 0 1 4-4h14\"/><polyline points=\"7 23 3 19 7 15\"/><path d=\"M21 13v2a4 4 0 0 1-4 4H3\"/></svg>";
    else rbtn.innerHTML = "<svg width=20 height=20 viewBox=\"0 0 24 24\" fill=none stroke=currentColor stroke-width=2><polyline points=\"17 1 21 5 17 9\"/><path d=\"M3 11V9a4 4 0 0 1 4-4h14\"/><polyline points=\"7 23 3 19 7 15\"/><path d=\"M21 13v2a4 4 0 0 1-4 4H3\"/></svg>";
    // Cover
    const img = document.getElementById("pl-disc-img");
    if (img && s.cover) { img.src = s.cover; img.style.display = "block"; }
    // Load lyrics
    this.loadLyrics(s.id);
  },

  async loadLyrics(id){try{const d=await API.getLyric(id);const el=document.getElementById("pl-lyric");if(d.lrc){const lines=d.lrc.split("\n").filter(l=>l.trim());el.innerHTML=lines.map(l=>{const m=l.match(/\[(\d+):(\d+)(?:\.(\d+))?\](.*)/);if(m)return"<div class=lrc-line data-t="+(parseInt(m[1])*60+parseInt(m[2]))+">"+(m[4]||"")+"</div>";return""}).join("")}else{el.innerHTML="<div class=lrc-line>暂无歌词</div>"}}catch(e){}},
  showPlayer() { document.getElementById('player-overlay').style.display = 'flex'; },
  hidePlayer() { document.getElementById('player-overlay').style.display = 'none'; },

  // Library
  async loadLibrary() {
    if (!this.loggedIn) return;
    const [favs, pls, hist] = await Promise.all([API.getFavorites(), API.getPlaylists(), API.getHistory()]);
    this.renderLibFavorites(favs.favorites || []);
    this.renderLibPlaylists(pls.playlists || []);
    this.renderLibHistory(hist.history || []);
  },

  renderLibFavorites(favs) {
    const el = document.getElementById('favs-list');
    if (!favs.length) { el.innerHTML = '<div class="empty"><p>还没有收藏</p></div>'; return; }
    const songs = favs.map(f => ({ id: f.songId, ...f.songData }));
    this.cache(songs);
    el.innerHTML = `<div class="song-list">${this.songList(songs, false)}</div>`;
    this.bindSongClicks(el);
  },

  renderLibPlaylists(pls) {
    const el = document.getElementById('pl-list');
    if (!pls.length) { el.innerHTML = '<div class="empty"><p>还没有歌单</p><span>点击新建按钮创建</span></div>'; return; }
    el.innerHTML = pls.map(pl => `
      <div class="pl-card" style="display:flex;align-items:center;gap:10px;padding:10px;background:var(--card);border-radius:var(--radius);margin-bottom:8px;cursor:pointer;transition:var(--t)">
        <div style="width:48px;height:48px;border-radius:8px;background:var(--accent);display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0">🎵</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:14px;font-weight:500">${this.esc(pl.name)}</div>
          <div style="font-size:11px;color:var(--text3)">${pl.songs ? pl.songs.length : 0} 首</div>
        </div>
        <button style="padding:6px;color:var(--text2);border-radius:6px" onclick="event.stopPropagation();App.deletePlaylist(${pl.id})">✕</button>
      </div>`).join('');
    el.querySelectorAll('.pl-card').forEach((card, i) => {
      card.addEventListener('click', () => this.openUserPlaylist(pls[i]));
    });
  },

  openUserPlaylist(pl) {
    if (!pl.songs || !pl.songs.length) { this.toast('歌单为空'); return; }
    const songs = pl.songs.map(s => ({ id: s.songId, ...s.songData }));
    this.cache(songs);
    this.go('home');
    document.querySelector('#page-home .sec-head h3').textContent = `📋 ${pl.name}`;
    const el = document.getElementById('new-songs');
    el.innerHTML = `<div class="song-list">${this.songList(songs, false)}</div>`;
    this.bindSongClicks(el);
  },

  async deletePlaylist(id) {
    if (!confirm('确定删除？')) return;
    await API.deletePlaylist(id);
    this.toast('已删除');
    this.loadLibrary();
  },

  renderLibHistory(hist) {
    const el = document.getElementById('hist-list');
    if (!hist.length) { el.innerHTML = '<div class="empty"><p>还没有播放记录</p></div>'; return; }
    const songs = hist.map(h => ({ id: h.songId, ...h.songData }));
    this.cache(songs);
    el.innerHTML = `<div class="song-list">${this.songList(songs, false)}</div>`;
    this.bindSongClicks(el);
  },

  // Modals
  bindModals() {
    document.getElementById('new-pl-btn').addEventListener('click', () => this.showCreatePl());
    document.getElementById('pl-modal-close').addEventListener('click', () => document.getElementById('pl-modal').style.display='none');
    document.getElementById('pl-modal-bg').addEventListener('click', () => document.getElementById('pl-modal').style.display='none');
    document.getElementById('pl-save').addEventListener('click', () => this.doCreatePl());
    document.getElementById('addpl-close').addEventListener('click', () => document.getElementById('addpl-modal').style.display='none');
    document.getElementById('addpl-bg').addEventListener('click', () => document.getElementById('addpl-modal').style.display='none');
    document.querySelectorAll('.lib-tab').forEach(t => {
      t.addEventListener('click', () => {
        document.querySelectorAll('.lib-tab').forEach(tt => tt.classList.toggle('active', tt === t));
        document.getElementById('favs-panel').style.display = t.dataset.tab === 'favs' ? 'block' : 'none';
        document.getElementById('pls-panel').style.display = t.dataset.tab === 'pls' ? 'block' : 'none';
        document.getElementById('hist-panel').style.display = t.dataset.tab === 'hist' ? 'block' : 'none';
      });
    });
  },

  showCreatePl() {
    document.getElementById('pl-modal').style.display = 'flex';
    document.getElementById('newpl-name').value = '';
    document.getElementById('newpl-desc').value = '';
  },

  async doCreatePl() {
    const name = document.getElementById('newpl-name').value.trim();
    if (!name) { this.toast('请输入名称'); return; }
    await API.createPlaylist(name, document.getElementById('newpl-desc').value.trim());
    document.getElementById('pl-modal').style.display = 'none';
    this.toast('创建成功');
    this.loadLibrary();
  },

  async showAddPlModal(song) {
    if (!this.loggedIn) { this.toast('请先登录'); return; }
    const data = await API.getPlaylists();
    const list = document.getElementById('addpl-list');
    const pls = data.playlists || [];
    if (!pls.length) {
      list.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text3)">还没有歌单，先去创建吧</div>';
    } else {
      list.innerHTML = pls.map(p => `<div class="pl-opt" data-pid="${p.id}">🎵 ${this.esc(p.name)} (${p.songs ? p.songs.length : 0}首)</div>`).join('');
      list.querySelectorAll('.pl-opt').forEach(opt => {
        opt.addEventListener('click', async () => {
          await API.addToPlaylist(opt.dataset.pid, song.id, { title: song.title, artist: song.artist, cover: song.cover, platform: song.platform });
          document.getElementById('addpl-modal').style.display = 'none';
          this.toast('已添加');
        });
      });
    }
    document.getElementById('addpl-modal').style.display = 'flex';
  },

  // Utils
  esc(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; },
  toast(msg) {
    const c = document.getElementById('toast-ctr');
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    c.appendChild(t); setTimeout(() => t.remove(), 2500);
  }
};

document.addEventListener('DOMContentLoaded', () => App.init());
window.App = App;