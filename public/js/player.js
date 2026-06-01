// A音乐播放器 - Player
const Player = {
  audio: null,
  current: null,
  playing: false,
  shuffled: false,
  repeat: 0,
  queue: [],
  idx: -1,

  init() {
    this.audio = document.getElementById('audio');
    this.audio.addEventListener('timeupdate', () => this.tick());
    this.audio.addEventListener('loadedmetadata', () => this.loaded());
    this.audio.addEventListener('ended', () => this.ended());
    this.audio.addEventListener('error', () => { App.toast('音频加载失败'); this.next(); });
  },

  async play(song, queue, index) {
    if (queue) { this.queue = [...queue]; this.idx = index >= 0 ? index : queue.findIndex(s => s.id === song.id); if (this.idx < 0) this.idx = 0; }
    this.current = song;
    this.current.fullSong = undefined;
    this.current.estimatedSeconds = 0;
    App.updateMini();
    App.updatePlayer();

    try {
      const data = await API.getSongUrl(song.id, song.title, song.artist, song.albumId || '');
      this.current.fullSong = data.fullSong;
      this.current.estimatedSeconds = data.estimatedSeconds || 0;
      this.current.platform = this.current.platform || data.platform;
      let audioSrc = data.url;
      if (!audioSrc && data.proxyUrl) {
        audioSrc = data.proxyUrl;
      }
      if (data.platform === 'qq' && data.proxyUrl) {
        audioSrc = data.proxyUrl;
      }
      if (audioSrc) {
        this.audio.src = audioSrc;
        await this.audio.play();
        this.playing = true;
        if (data.altVersion || data.matched) {
          const info = data.altSong || data.matchedSong || '其他版本';
          App.toast('正在播放: ' + info);
        }
        if (data.fullSong === false) {
          App.toast('当前为试听版本（约' + (data.estimatedSeconds || 30) + '秒），登录网易云可解锁全曲');
          const badge = document.getElementById('pl-trial-badge');
          if (badge) badge.style.display = 'inline-block';
        } else {
          const badge = document.getElementById('pl-trial-badge');
          if (badge) badge.style.display = 'none';
        }
      } else {
        if (data.needLogin) {
          App.toast('请登录网易云获取全曲播放');
          App.showNeQR();
        } else {
          App.toast('无法获取播放链接');
        }
        this.playing = false;
      }
    } catch(e) {
      App.toast('播放失败');
      this.playing = false;
    }
    App.updateMini();
    App.updatePlayer();

    if (API.getToken()) {
      API.addHistory(song.id, { title: song.title, artist: song.artist, cover: song.cover, platform: song.platform }).catch(()=>{});
    }
  },

  toggle() { this.playing ? this.pause() : this.resume(); },
  async resume() { try { await this.audio.play(); this.playing = true; } catch(e) {} App.updateMini(); App.updatePlayer(); },
  pause() { this.audio.pause(); this.playing = false; App.updateMini(); App.updatePlayer(); },

  next() {
    if (this.queue.length === 0) return;
    let ni = this.shuffled ? Math.floor(Math.random() * this.queue.length) : this.idx + 1;
    if (ni >= this.queue.length) {
      if (this.repeat === 1) ni = 0; else { this.pause(); return; }
    }
    this.play(this.queue[ni], this.queue, ni);
  },

  prev() {
    if (this.queue.length === 0) return;
    if (this.audio.currentTime > 3) { this.audio.currentTime = 0; return; }
    let pi = this.idx - 1; if (pi < 0) pi = this.queue.length - 1;
    this.play(this.queue[pi], this.queue, pi);
  },

  toggleShuffle() { this.shuffled = !this.shuffled; App.updatePlayer(); },
  toggleRepeat() { this.repeat = (this.repeat + 1) % 3; App.updatePlayer(); },

  seek(pct) { if (this.audio.duration) this.audio.currentTime = pct / 100 * this.audio.duration; },

  tick() {
    if (!this.audio.duration) return;
    const pct = (this.audio.currentTime / this.audio.duration) * 100;
    const els = (s) => document.getElementById(s);
    const ce = els('cur-time'); if (ce) ce.textContent = this.fmt(this.audio.currentTime);
    const pf = els('prog-fill'); if (pf) pf.style.width = pct + '%';
    const pt = els('prog-thumb'); if (pt) pt.style.left = pct + '%';
    const mp = els('mini-prog'); if (mp) mp.style.width = pct + '%';
    // Show badge when reaching end of trial
    if (this.current && this.current.fullSong === false && this.audio.currentTime >= this.audio.duration - 2) {
      const badge = document.getElementById('pl-trial-badge');
      if (badge) badge.style.display = 'block';
    }
  },

  loaded() {
    const de = document.getElementById('dur-time');
    if (de) de.textContent = this.fmt(this.audio.duration);
  },

  ended() {
    if (this.current && this.current.fullSong === false) {
      App.toast('试听结束，登录网易云解锁全曲播放');
      setTimeout(() => App.showNeQR(), 1500);
    }
    if (this.repeat === 2) { this.audio.currentTime = 0; this.audio.play(); } else this.next();
  },

  fmt(sec) {
    if (!sec || isNaN(sec)) return '00:00';
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  }
};
window.Player = Player;
