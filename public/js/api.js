// A音乐播放器 - API Client
const API = {
  base: localStorage.getItem('amusic_server') || '',
  setServer(url) { this.base = url; localStorage.setItem('amusic_server', url); },
  getServer() { return this.base || window.location.origin; },
  token: null,

  setToken(t) { this.token = t; localStorage.setItem('amusic_token', t); },
  getToken() { return this.token || localStorage.getItem('amusic_token'); },
  clearToken() { this.token = null; localStorage.removeItem('amusic_token'); },

  headers() {
    const h = { 'Content-Type': 'application/json' };
    const t = this.getToken();
    if (t) h['Authorization'] = 'Bearer ' + t;
    return h;
  },

  async request(method, path, body = null) {
    const opts = { method, headers: this.headers() };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(this.base + '/api' + path, opts);
    return res.json();
  },

  // Auth
  async login(username, password) { return this.request('POST', '/auth/login', { username, password }); },
  async register(username, password, nickname) { return this.request('POST', '/auth/register', { username, password, nickname }); },
  async getMe() { return this.request('GET', '/auth/me'); },

  // NetEase Login
  async neQRKey() { return this.request('GET', '/music/netease/qr/key'); },
  async neQRCheck(key) { return this.request('GET', '/music/netease/qr/check/' + key); },
  async neStatus() { return this.request('GET', '/music/netease/status'); },
  async neLogout() { return this.request('POST', '/music/netease/logout'); },
  async neCellLogin(phone, password, captcha) { return this.request('POST', '/music/netease/login/cellphone', { phone, password, captcha }); },

  // Music
  async search(keywords, limit, platform) { return this.request('GET', '/music/search?keywords=' + encodeURIComponent(keywords) + '&limit=' + (limit||30) + '&platform=' + (platform||'all')); },
  async getSongUrl(id, title, artist, albumId) { 
    let url = '/music/song/url/' + id;
    let params = [];
    if (title) params.push('title=' + encodeURIComponent(title));
    if (artist) params.push('artist=' + encodeURIComponent(artist || ''));
    if (albumId) params.push('albumId=' + encodeURIComponent(albumId));
    if (params.length) url += '?' + params.join('&');
    return this.request('GET', url); 
  },
  async getSongDetail(id) { return this.request('GET', '/music/song/detail/' + id); },
  async getLyric(id) { return this.request('GET', '/music/lyric/' + id); },
  async getToplist() { return this.request('GET', '/music/toplist'); },
  async getPlaylist(id) { return this.request('GET', '/music/playlist/' + id); },
  async getPersonalized() { return this.request('GET', '/music/personalized'); },
  async getNewSongs() { return this.request('GET', '/music/personalized/newsong'); },
  async getBanners() { return this.request('GET', '/music/banner'); },

  // User data
  async getFavorites() { return this.request('GET', '/music/user/favorites'); },
  async toggleFavorite(songId, songData) { return this.request('POST', '/music/user/favorite', { songId, songData }); },
  async getPlaylists() { return this.request('GET', '/music/user/playlists'); },
  async createPlaylist(name, desc) { return this.request('POST', '/music/user/playlist', { name, description: desc }); },
  async deletePlaylist(id) { return this.request('DELETE', '/music/user/playlist/' + id); },
  async addToPlaylist(plId, songId, songData) { return this.request('POST', '/music/user/playlist/' + plId + '/song', { songId, songData }); },
  async removeFromPlaylist(plId, songId) { return this.request('DELETE', '/music/user/playlist/' + plId + '/song/' + songId); },
  async getHistory() { return this.request('GET', '/music/user/history'); },
  async addHistory(songId, songData) { return this.request('POST', '/music/user/history', { songId, songData }); },
  async getCategories() { return this.request('GET', '/music/categories'); },
  async syncExport() { return this.request('GET', '/music/sync/export'); },
  async syncImport(data) { return this.request('POST', '/music/sync/import', { data }); }
};
window.API = API;