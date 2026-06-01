const express = require('express');
const router = express.Router();
const axios = require('axios');
const qrcode = require('qrcode');
const fs = require('fs');
const path = require('path');
const { authMiddleware } = require('../middleware/auth');
const db = require('../db');

// Cookie file path
const COOKIE_FILE = path.join(__dirname, '..', '..', 'netease_cookies.json');
const ANON_COOKIE_FILE = path.join(__dirname, '..', '..', 'netease_anon_cookies.json');

let neteaseApi = null;
try { neteaseApi = require('NeteaseCloudMusicApi'); } catch(e) {}

// ≡≡≡ KuGou API Helpers ≡≡≡
async function searchKuGouMusic(keyword, limit = 30, page = 1) {
  try {
    const resp = await axios.get('http://mobilecdn.kugou.com/api/v3/search/song', {
      params: { format: 'json', keyword, page, pagesize: limit, showtype: 1 },
      headers: { 'User-Agent': 'Mozilla/5.0' },
      timeout: 10000
    });
    const data = resp.data;
    if (data.status === 1 && data.data && data.data.info) {
      return data.data.info.map(song => ({
        id: 'kg_' + song.hash,
        title: song.songname || song.filename || '',
        artist: song.singername || '',
        album: song.album_name || '',
        cover: song.album_img || '',
        duration: (song.duration || 0) * 1000,
        platform: 'kugou',
        platformName: 'KuGou',
        platformColor: '#2a9df4',
        hash: song.hash,
        albumId: song.album_id || ''
      }));
    }
    return [];
  } catch(e) { console.error('KuGou search error:', e.message); return []; }
}

async function getKuGouSongUrl(hash, albumId) {
  try {
    const resp = await axios.get('http://mobilecdn.kugou.com/api/v3/track/url', {
      params: { format: 'json', hash, album_id: albumId || '' },
      headers: { 'User-Agent': 'Mozilla/5.0' },
      timeout: 10000
    });
    const data = resp.data;
    if (data.status === 1 && data.data && data.data.url) {
      return data.data.url;
    }
    return null;
  } catch(e) { return null; }
}

// ������ Cookie Management ������
function loadCookies() {
  try {
    if (fs.existsSync(COOKIE_FILE)) {
      const data = JSON.parse(fs.readFileSync(COOKIE_FILE, 'utf8'));
      if (data.cookie && data.uid) return data;
    }
  } catch(e) {}
  return { cookie: '', uid: 0, nickname: '', avatarUrl: '' };
}

function saveCookies(cookie, uid, nickname, avatarUrl) {
  fs.writeFileSync(COOKIE_FILE, JSON.stringify({ cookie, uid, nickname, avatarUrl, updatedAt: new Date().toISOString() }));
}

function clearCookies() {
  try { if (fs.existsSync(COOKIE_FILE)) fs.unlinkSync(COOKIE_FILE); } catch(e) {}
}

// ═══ Anonymous Login for Full Playback ═══
function loadAnonCookies() {
  try {
    if (fs.existsSync(ANON_COOKIE_FILE)) {
      const data = JSON.parse(fs.readFileSync(ANON_COOKIE_FILE, 'utf8'));
      if (data.cookie && data.uid) return data;
    }
  } catch(e) {}
  return { cookie: '', uid: 0 };
}

function saveAnonCookies(cookie, uid) {
  fs.writeFileSync(ANON_COOKIE_FILE, JSON.stringify({ cookie, uid, updatedAt: new Date().toISOString() }));
}

async function initAnonLogin() {
  if (!neteaseApi || !neteaseApi.register_anonimous) return;
  const existing = loadAnonCookies();
  if (existing.cookie) {
    // Check if cookie is still valid
    try {
      const status = await neteaseApi.login_status({ cookie: existing.cookie });
      if (status.body && status.body.data && status.body.data.code === 200) {
        console.log('  [OK] Anonymous login restored (uid:' + existing.uid + ')');
        return existing;
      }
    } catch(e) { /* cookie expired, will re-register */ }
  }
  
  try {
    console.log('  Generating anonymous account for full playback...');
    const result = await neteaseApi.register_anonimous();
    if (result.body && result.body.cookie) {
      const cookie = result.body.cookie;
      const uid = result.body.profile ? result.body.profile.userId : 0;
      saveAnonCookies(cookie, uid);
      console.log('  [OK] Anonymous login created (uid:' + uid + ')');
      return { cookie, uid };
    }
  } catch(e) { console.error('  [WARN] Anonymous login failed:', e.message); }
  return { cookie: '', uid: 0 };
}

// Combined cookie loading: user cookie > anonymous cookie
function getEffectiveCookie() {
  const userCk = loadCookies();
  if (userCk.cookie) return { cookie: userCk.cookie, uid: userCk.uid, source: 'user' };
  const anonCk = loadAnonCookies();
  if (anonCk.cookie) return { cookie: anonCk.cookie, uid: anonCk.uid, source: 'anon' };
  return { cookie: '', uid: 0, source: 'none' };
}

// ������ Netease API Call with optional cookies ������
async function callNetease(method, params = {}, useCookie = true) {
  if (!neteaseApi || !neteaseApi[method]) return { code: -1, msg: 'API not available' };
  try {
    const opts = { ...params };
    if (useCookie) {
      const ck = getEffectiveCookie();
      if (ck.cookie) opts.cookie = ck.cookie;
    }
    const r = await neteaseApi[method](opts);
    return r.body || r;
  } catch(e) {
    return { code: -1, msg: e.message };
  }
}

// ������ Song mapping helpers ������
function buildCoverUrl(picId, picUrl) {
  if (picUrl && picUrl.startsWith('http')) return picUrl;
  if (picId) {
    const id = typeof picId === 'string' ? picId : String(picId);
    return 'https://p4.music.126.net/' + id + '/' + id + '.jpg';
  }
  return '';
}

function mapSong(song) {
  const artists = song.artists || song.ar || [];
  const album = song.album || song.al || {};
  let cover = album.picUrl || album.blurPicUrl || '';
  if (!cover && album.picId) cover = buildCoverUrl(album.picId);
  if (!cover && album.pic_id_str) cover = buildCoverUrl(album.pic_id_str);
  if (!cover && album.pic) cover = album.pic + '?param=200y200';
  
  return {
    id: 'ne_' + song.id,
    title: song.name || '',
    artist: artists.map(a => a.name || '').join(' / ') || 'Unknown',
    album: album.name || '',
    cover: cover,
    duration: song.duration || song.dt || 0,
    platform: 'netease',
    platformName: 'NetEase',
    platformColor: '#c62f2f'
  };
}

function mapQQSong(song) {
  const singers = (song.singer || []).map(function(s) { return s.name || ""; }).join(" / ") || "Unknown";
  let cover = "";
  const amid = song.album ? song.album.mid : "";
  if (amid) cover = "https://y.gtimg.cn/music/photo_new/T002R300x300M000" + amid + ".jpg";
  
  return {
    id: "qq_" + (song.mid || song.id || ""),
    title: song.name || song.title || "",
    artist: singers,
    album: song.album ? song.album.name : "",
    cover: cover,
    duration: (song.interval || 0) * 1000,
    platform: "qq",
    platformName: "QQ Music",
    platformColor: "#31c27c"
  };
}

// �T�T�T�T�T�T�T�T�T�T�T�T�T�T�T NetEase Login Routes �T�T�T�T�T�T�T�T�T�T�T�T�T�T�T

// Generate QR code key
router.get('/netease/qr/key', async (req, res) => {
  try {
    const data = await callNetease('login_qr_key', {}, false);
    if (data.data && data.data.unikey) {
      const qrUrl = 'https://music.163.com/login?codekey=' + data.data.unikey;
      const qrImage = await qrcode.toDataURL(qrUrl);
      res.json({ unikey: data.data.unikey, qrImage, qrUrl });
    } else {
      res.status(500).json({ error: 'Failed to get QR key' });
    }
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// Check QR code scan status
router.get('/netease/qr/check/:key', async (req, res) => {
  try {
    const data = await callNetease('login_qr_check', { key: req.params.key }, false);
    // code: 801=waiting, 802=scanned waiting confirm, 803=success, 800=expired
    if (data.code === 803 && data.cookie) {
      const profile = data.profile || {};
      saveCookies(data.cookie, profile.userId || 0, profile.nickname || '', profile.avatarUrl || '');
      res.json({ 
        status: 'success', 
        code: data.code, 
        nickname: profile.nickname || '',
        avatarUrl: profile.avatarUrl || ''
      });
    } else {
      res.json({ status: data.code === 800 ? 'expired' : data.code === 802 ? 'scanned' : 'waiting', code: data.code, message: data.message || '' });
    }
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// Check login status
router.get('/netease/status', (req, res) => {
  const ck = loadCookies();
  res.json({ 
    loggedIn: !!ck.cookie, 
    nickname: ck.nickname || '', 
    avatarUrl: ck.avatarUrl || '',
    uid: ck.uid || 0
  });
});

// Logout
router.post('/netease/logout', (req, res) => {
  clearCookies();
  res.json({ success: true });
});

// Cellphone login
router.post('/netease/login/cellphone', async (req, res) => {
  try {
    const { phone, password, captcha } = req.body;
    if (!phone || !password) return res.status(400).json({ error: 'Phone and password required' });
    const params = { phone, password, md5_password: '' };
    if (captcha) params.captcha = captcha;
    const data = await callNetease('login_cellphone', params, false);
    if (data.code === 200 && data.cookie) {
      const profile = data.profile || {};
      saveCookies(data.cookie, profile.userId || 0, profile.nickname || '', profile.avatarUrl || '');
      res.json({ success: true, nickname: profile.nickname || '', avatarUrl: profile.avatarUrl || '' });
    } else {
      res.json({ error: data.msg || data.message || 'Login failed', code: data.code });
    }
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// �T�T�T�T�T�T�T�T�T�T�T�T�T�T�T QQ Music Search Helper �T�T�T�T�T�T�T�T�T�T�T�T�T�T�T
async function searchQQMusic(keyword, limit = 30, page = 1) {
  try {
    const resp = await axios.post("https://u.y.qq.com/cgi-bin/musicu.fcg", {
      search: {
        method: "DoSearchForQQMusicDesktop",
        module: "music.search.SearchCgiService",
        param: { query: keyword, num_per_page: limit, page_num: page }
      }
    }, {
      headers: { "User-Agent": "Mozilla/5.0", "Referer": "https://y.qq.com/" },
      timeout: 10000
    });
    const data = resp.data;
    if (data.search && data.search.data && data.search.data.body && data.search.data.body.song) {
      return data.search.data.body.song.list.map(mapQQSong);
    }
    return [];
  } catch(e) {
    console.error("QQ Music search error:", e.message);
    return [];
  }
}

async function getQQSongUrl(songmid, songTitle, songArtist) {
  const platforms = ["20", "11", "h5"];
  for (const platform of platforms) {
    try {
      const resp = await axios.post("https://u.y.qq.com/cgi-bin/musicu.fcg", {
        req_0: {
          module: "vkey.GetVkeyServer",
          method: "CgiGetVkey",
          param: {
            guid: String(Math.floor(Math.random() * 1e10)),
            songmid: [songmid],
            songtype: [0],
            uin: "0",
            loginflag: 1,
            platform: platform
          }
        }
      }, {
        headers: { "User-Agent": "Mozilla/5.0", "Referer": "https://y.qq.com/" },
        timeout: 10000
      });
      const d = resp.data;
      if (d.code === 0 && d.req_0 && d.req_0.data && d.req_0.data.midurlinfo) {
        const info = d.req_0.data.midurlinfo[0];
        const sip = d.req_0.data.sip || [];
        if (info.purl && sip.length > 0) {
          return sip[0] + info.purl;
        }
        if (info.filename && sip.length > 0) {
          return sip[0] + info.filename;
        }
      }
    } catch(e) {
      continue;
    }
  }
  return null;
}

// �T�T�T�T�T�T�T�T�T�T�T�T�T�T�T API Routes �T�T�T�T�T�T�T�T�T�T�T�T�T�T�T

// Multi-platform search
router.get('/search', async (req, res) => {
  try {
    const { keywords, limit = 30, platform = 'all' } = req.query;
    if (!keywords) return res.json({ songs: [] });

    let allSongs = [];

    if (platform === 'all' || platform === 'netease') {
      const data = await callNetease('search', { keywords, limit: parseInt(limit), type: 1 });
      if (data.result && data.result.songs) {
        // For better covers, also get song details
        const neSongs = data.result.songs.map(mapSong);
        allSongs = allSongs.concat(neSongs);
      }
    }

    if (platform === 'all' || platform === 'qq') {
      const qqSongs = await searchQQMusic(keywords, parseInt(limit));
      allSongs = allSongs.concat(qqSongs);
    }

    if (platform === 'all' || platform === 'kugou') {
      const kgSongs = await searchKuGouMusic(keywords, parseInt(limit));
      allSongs = allSongs.concat(kgSongs);
    }

    // Sort by relevance, interleave platforms
    allSongs.sort((a, b) => {
      if (a.platform === 'netease' && b.platform === 'qq') return -1;
      if (a.platform === 'qq' && b.platform === 'netease') return 1;
      return 0;
    });

    res.json({ songs: allSongs.slice(0, parseInt(limit) * 2) });
  } catch(e) { res.json({ songs: [], error: e.message }); }
});

// Enhanced QQ Music URL with multiple CDN strategies
async function getQQSongUrlEnhanced(songmid) {
  // Strategy 1: vkey API with multiple platforms
  const platforms = ['20', '11', 'h5'];
  for (const platform of platforms) {
    try {
      const resp = await axios.post('https://u.y.qq.com/cgi-bin/musicu.fcg', {
        req_0: { module: 'vkey.GetVkeyServer', method: 'CgiGetVkey',
          param: { guid: String(Math.floor(Math.random() * 1e10)), songmid: [songmid], songtype: [0], uin: '0', loginflag: 1, platform }
        }
      }, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://y.qq.com/' }, timeout: 10000 });
      const d = resp.data;
      if (d.code === 0 && d.req_0 && d.req_0.data && d.req_0.data.midurlinfo) {
        const info = d.req_0.data.midurlinfo[0];
        const sip = d.req_0.data.sip || [];
        if (info.purl && info.purl !== '' && sip.length > 0) return sip[0] + info.purl;
      }
    } catch(e) { continue; }
  }
  // Strategy 2: Try alternative CDN domains directly
  const cdnPrefixes = ['http://isure.stream.qqmusic.qq.com/','http://dl.stream.qqmusic.qq.com/','http://aqqmusic.tc.qq.com/'];
  for (const prefix of cdnPrefixes) {
    try {
      const testUrl = prefix + 'C400' + songmid + '.m4a';
      const head = await axios.head(testUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://y.qq.com/' },
        timeout: 5000, validateStatus: s => s < 400
      });
      if (head.status === 200 || head.status === 302) return testUrl;
    } catch(e) { continue; }
  }
  return null;
}

// Get song URL with smart cross-platform fallback
router.get('/song/url/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const title = req.query.title || '';
    const artist = req.query.artist || '';
    const albumId = req.query.albumId || '';
    
    if (id.startsWith('ne_')) {
      const neId = id.replace('ne_', '');
      // Try to get URL for this specific song
      const levels = ['lossless', 'exhigh', 'higher', 'standard'];
      for (const level of levels) {
        const data = await callNetease('song_url_v1', { id: neId, level });
        if (data.data && data.data[0] && data.data[0].url) {
          const durCheck = await checkAudioDuration(data.data[0].url, data.data[0].br);
          return res.json({ id, url: data.data[0].url, br: data.data[0].br, type: data.data[0].type, platform: 'netease',
            fullSong: durCheck.fullSong, estimatedSeconds: durCheck.estimatedSeconds });
        }
      }
      const data = await callNetease('song_url', { id: neId });
      if (data.data && data.data[0] && data.data[0].url) {
        const durCheck2 = await checkAudioDuration(data.data[0].url, data.data[0].br);
          return res.json({ id, url: data.data[0].url, br: data.data[0].br, type: data.data[0].type, platform: 'netease',
            fullSong: durCheck2.fullSong, estimatedSeconds: durCheck2.estimatedSeconds });
      }
      
      // Song restricted - try alternative versions of same song
      if (title) {
        try {
          const altResults = await searchNeteaseMusic(title + (artist ? ' ' + artist : ''), 10);
          for (const altSong of altResults) {
            if (altSong.id === id) continue; // skip same song
            const altId = altSong.id.replace('ne_', '');
            for (const level of levels) {
              try {
                const altData = await callNetease('song_url_v1', { id: altId, level });
                if (altData.data && altData.data[0] && altData.data[0].url) {
                  const altDurCheck = await checkAudioDuration(altData.data[0].url, altData.data[0].br);
              return res.json({ 
                id, url: altData.data[0].url, br: altData.data[0].br, type: altData.data[0].type, 
                platform: 'netease', altVersion: true, altSong: altSong.title + ' - ' + altSong.artist,
                fullSong: altDurCheck.fullSong, estimatedSeconds: altDurCheck.estimatedSeconds
              });
                }
              } catch(e) { continue; }
            }
          }
        } catch(e) { /* fallback search failed */ }
      }
      
      // If still no URL, try KuGou as last resort
      if (title) {
        try {
          const kgResults = await searchKuGouMusic(title + (artist ? ' ' + artist : ''), 3);
          if (kgResults.length > 0) {
            const kgUrl = await getKuGouSongUrl(kgResults[0].hash, kgResults[0].albumId);
            if (kgUrl) {
              return res.json({ id, url: kgUrl, br: 128000, platform: 'kugou', matched: true,
                matchedSong: kgResults[0].title + ' - ' + kgResults[0].artist });
            }
          }
        } catch(e) { /* KuGou fallback failed */ }
      }
      
      return res.status(404).json({ 
        error: '请扫码登录网易云获取全曲播放，或尝试搜索其他版本',
        needLogin: true
      });
    }
    
    if (id.startsWith('qq_')) {
      const qqMid = id.replace('qq_', '');
      const title = req.query.title || '';
      const artist = req.query.artist || '';
      const qqUrl = await getQQSongUrlEnhanced(qqMid);
      if (qqUrl) return res.json({ id, url: qqUrl, br: 128000, platform: 'qq', source: 'direct', 
        proxyUrl: '/api/music/proxy/audio?id=qq_' + qqMid + '&title=' + encodeURIComponent(title) + '&artist=' + encodeURIComponent(artist) });
      const qqUrlVkey = await getQQSongUrl(qqMid, title, artist);
      
      if (title) {
        const neResults = await searchNeteaseMusic(title + ' ' + artist, 3);
        if (neResults.length > 0) {
          const neUrl = await getNeteaseUrl(neResults[0].id.replace('ne_', ''));
          if (neUrl) {
            return res.json({ 
              id, url: neUrl.url, br: neUrl.br, platform: 'netease',
              matched: true, matchedId: neResults[0].id,
              note: 'QQ Music not available, playing NetEase version'
            });
          }
        }
      }
      return res.json({ id, url: null, msg: 'Song unavailable on both platforms' });
    }
    
    if (id.startsWith('kg_')) {
      const kgHash = id.replace('kg_', '');
      const albumId = req.query.albumId || '';
      const kgUrl = await getKuGouSongUrl(kgHash, albumId);
      if (kgUrl) return res.json({ id, url: kgUrl, br: 128000, platform: 'kugou' });
      // Fallback to NetEase
      if (title) {
        const neResults = await searchNeteaseMusic(title + ' ' + artist, 3);
        if (neResults.length > 0) {
          const neUrl = await getNeteaseUrl(neResults[0].id.replace('ne_', ''));
          if (neUrl) return res.json({ id, url: neUrl.url, br: neUrl.br, platform: 'netease', matched: true });
        }
      }
      return res.json({ id, url: null, msg: 'KuGou song unavailable' });
    }
    
    return res.status(400).json({ error: 'Unknown platform' });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

async function getNeteaseUrl(neId) {
  const levels = ['lossless', 'exhigh', 'higher', 'standard'];
  for (const level of levels) {
    const data = await callNetease('song_url_v1', { id: neId, level });
    if (data.data && data.data[0] && data.data[0].url) {
      return { url: data.data[0].url, br: data.data[0].br, type: data.data[0].type };
    }
  }
  const data = await callNetease('song_url', { id: neId });
  if (data.data && data.data[0] && data.data[0].url) {
    return { url: data.data[0].url, br: data.data[0].br, type: data.data[0].type };
  }
  return null;
}

// Search NetEase by title+artist (used for cross-platform fallback)
// Check if audio URL is full song or preview by content-length
async function checkAudioDuration(url, bitrate) {
  try {
    const headResp = await axios.head(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      timeout: 5000,
      validateStatus: s => s < 400
    });
    const cl = headResp.headers['content-length'];
    if (cl) {
      const bytes = parseInt(cl);
      const br = bitrate || 128000;
      const seconds = Math.floor((bytes * 8) / br);
      return { 
        fullSong: seconds > 90, 
        estimatedSeconds: seconds,
        contentLength: bytes 
      };
    }
  } catch(e) {}
  return { fullSong: false, estimatedSeconds: 0, contentLength: 0 };
}

async function searchNeteaseMusic(keyword, limit = 5) {
  try {
    const data = await callNetease('search', { keywords: keyword, limit, type: 1 });
    if (data.result && data.result.songs) {
      return data.result.songs.map(mapSong);
    }
    return [];
  } catch(e) { return []; }
}

// Song detail
router.get('/song/detail/:id', async (req, res) => {
  try {
    const id = req.params.id;
    if (id.startsWith('ne_')) {
      const neId = id.replace('ne_', '');
      const data = await callNetease('song_detail', { ids: neId });
      if (!data.songs) return res.status(404).json({ error: 'Song not found' });
      res.json({ songs: data.songs.map(mapSong) });
    } else {
      return res.status(400).json({ error: 'Detail only available for NetEase' });
    }
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// Lyrics
router.get('/lyric/:id', async (req, res) => {
  try {
    const id = req.params.id;
    if (id.startsWith('ne_')) {
      const neId = id.replace('ne_', '');
      const data = await callNetease('lyric_new', { id: parseInt(neId) });
      res.json({ lrc: data.lrc ? data.lrc.lyric : '', tlrc: data.tlyric ? data.tlyric.lyric : '' });
    } else {
      res.json({ lrc: '', tlrc: '' });
    }
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// Toplist
router.get('/toplist', async (req, res) => {
  try {
    const data = await callNetease('toplist_detail', {});
    if (!data.list) return res.json({ lists: [] });
    res.json({ lists: data.list.map(l => ({
      id: 'ne_' + l.id, name: l.name, cover: l.coverImgUrl || '', 
      trackCount: l.trackCount || 0, playCount: l.playCount || 0
    }))});
  } catch(e) { res.json({ lists: [] }); }
});

// Playlist detail
router.get('/playlist/:id', async (req, res) => {
  try {
    const neId = req.params.id.replace('ne_', '');
    const data = await callNetease('playlist_detail', { id: neId });
    if (!data.playlist) return res.status(404).json({ error: 'Playlist not found' });
    const pl = data.playlist;
    res.json({
      id: 'ne_' + pl.id, name: pl.name, cover: pl.coverImgUrl || '',
      description: pl.description || '', songs: (pl.tracks || []).map(mapSong)
    });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// Personalized playlists
router.get('/personalized', async (req, res) => {
  try {
    const data = await callNetease('personalized', { limit: 20 });
    if (!data.result) return res.json({ playlists: [] });
    res.json({ playlists: data.result.map(p => ({
      id: 'ne_' + p.id, name: p.name, cover: p.picUrl || '', playCount: p.playCount || 0
    }))});
  } catch(e) { res.json({ playlists: [] }); }
});

// New songs
router.get('/personalized/newsong', async (req, res) => {
  try {
    const data = await callNetease('personalized_newsong', { limit: 20 });
    if (!data.result) return res.json({ songs: [] });
    res.json({ songs: data.result.map(item => mapSong(item.song || item)) });
  } catch(e) { res.json({ songs: [] }); }
});

// Banner
router.get('/banner', async (req, res) => {
  try {
    const data = await callNetease('banner', { type: 0 });
    res.json({ banners: data.banners || [] });
  } catch(e) { res.json({ banners: [] }); }
});

// ������ Protected user routes ������
router.get('/user/favorites', authMiddleware, (req, res) => {
  const favs = db.prepare('SELECT * FROM favorites WHERE userId = ? ORDER BY createdAt DESC').all(req.userId);
  res.json({ favorites: favs.map(f => ({ ...f, songData: JSON.parse(f.songData) })) });
});

router.post('/user/favorite', authMiddleware, (req, res) => {
  const { songId, songData } = req.body;
  const ex = db.prepare('SELECT id FROM favorites WHERE userId = ? AND songId = ?').get(req.userId, songId);
  if (ex) {
    db.prepare('DELETE FROM favorites WHERE id = ?').run(ex.id);
    res.json({ favorited: false });
  } else {
    db.prepare('INSERT INTO favorites (userId, songId, songData) VALUES (?, ?, ?)').run(req.userId, songId, JSON.stringify(songData));
    res.json({ favorited: true });
  }
});

router.get('/user/playlists', authMiddleware, (req, res) => {
  const pls = db.prepare('SELECT * FROM playlists WHERE userId = ? ORDER BY createdAt DESC').all(req.userId);
  res.json({ playlists: pls.map(pl => {
    const songs = db.prepare('SELECT * FROM playlist_songs WHERE playlistId = ? ORDER BY addedAt DESC').all(pl.id);
    return { ...pl, songs: songs.map(s => ({ ...s, songData: JSON.parse(s.songData) })) };
  })});
});

router.post('/user/playlist', authMiddleware, (req, res) => {
  const { name, description } = req.body;
  if (!name) return res.status(400).json({ error: 'Name required' });
  const r = db.prepare('INSERT INTO playlists (userId, name, description) VALUES (?, ?, ?)').run(req.userId, name, description || '');
  res.json({ id: r.lastInsertRowid, name, description });
});

router.delete('/user/playlist/:id', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM playlists WHERE id = ? AND userId = ?').run(req.params.id, req.userId);
  res.json({ success: true });
});

router.post('/user/playlist/:id/song', authMiddleware, (req, res) => {
  const { songId, songData } = req.body;
  try {
    db.prepare('INSERT INTO playlist_songs (playlistId, songId, songData) VALUES (?, ?, ?)').run(req.params.id, songId, JSON.stringify(songData));
    res.json({ success: true });
  } catch(e) { res.status(400).json({ error: 'Song already in playlist' }); }
});

router.delete('/user/playlist/:plId/song/:songId', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM playlist_songs WHERE playlistId = ? AND songId = ?').run(req.params.plId, req.params.songId);
  res.json({ success: true });
});

router.get('/user/history', authMiddleware, (req, res) => {
  const h = db.prepare('SELECT DISTINCT songId, songData, MAX(playedAt) as playedAt FROM history WHERE userId = ? GROUP BY songId ORDER BY playedAt DESC LIMIT 50').all(req.userId);
  res.json({ history: h.map(r => ({ songId: r.songId, songData: JSON.parse(r.songData), playedAt: r.playedAt })) });
});

router.post('/user/history', authMiddleware, (req, res) => {
  const { songId, songData } = req.body;
  db.prepare('INSERT INTO history (userId, songId, songData) VALUES (?, ?, ?)').run(req.userId, songId, JSON.stringify(songData));
  res.json({ success: true });
});

// ─── Categories ───
router.get('/categories', (req, res) => {
  res.json({
    categories: [
      { id: 'huayu', name: '华语', icon: '🎤', color: '#c62f2f' },
      { id: 'oumei', name: '欧美', icon: '🌍', color: '#2196f3' },
      { id: 'korea', name: '韩国', icon: '🇰🇷', color: '#ff9800' },
      { id: 'japan', name: '日本', icon: '🇯🇵', color: '#e91e63' },
      { id: 'rock', name: '摇滚', icon: '🎸', color: '#795548' },
      { id: 'electronic', name: '电子', icon: '🎛️', color: '#00bcd4' },
      { id: 'folk', name: '民谣', icon: '🪕', color: '#8bc34a' },
      { id: 'rap', name: '说唱', icon: '🎙️', color: '#ff5722' },
      { id: 'jazz', name: '爵士', icon: '🎷', color: '#9c27b0' },
      { id: 'classical', name: '古典', icon: '🎻', color: '#607d8b' },
      { id: 'soundtrack', name: '影视原声', icon: '🎬', color: '#3f51b5' },
      { id: 'newage', name: '轻音乐', icon: '🎹', color: '#009688' }
    ]
  });
});

// ─── Cross-device Sync ───
// Export user data for cross-device sync
router.get('/sync/export', authMiddleware, (req, res) => {
  const favs = db.prepare('SELECT * FROM favorites WHERE userId = ? ORDER BY createdAt DESC').all(req.userId);
  const pls = db.prepare('SELECT * FROM playlists WHERE userId = ? ORDER BY createdAt DESC').all(req.userId);
  const hist = db.prepare('SELECT DISTINCT songId, songData, MAX(playedAt) as playedAt FROM history WHERE userId = ? GROUP BY songId ORDER BY playedAt DESC').all(req.userId);
  
  const playlistsWithSongs = pls.map(pl => {
    const songs = db.prepare('SELECT * FROM playlist_songs WHERE playlistId = ? ORDER BY addedAt DESC').all(pl.id);
    return { ...pl, songs: songs.map(s => ({ ...s, songData: JSON.parse(s.songData) })) };
  });

  res.json({
    exportedAt: new Date().toISOString(),
    data: {
      favorites: favs.map(f => ({ ...f, songData: JSON.parse(f.songData) })),
      playlists: playlistsWithSongs,
      history: hist.map(r => ({ songId: r.songId, songData: JSON.parse(r.songData), playedAt: r.playedAt }))
    }
  });
});

// Import user data from another device
router.post('/sync/import', authMiddleware, (req, res) => {
  const { data } = req.body;
  if (!data) return res.status(400).json({ error: 'No data provided' });

  const importTransaction = db.transaction(() => {
    let imported = { favorites: 0, playlists: 0, songs: 0, history: 0 };

    if (data.favorites) {
      data.favorites.forEach(fav => {
        try {
          db.prepare('INSERT OR IGNORE INTO favorites (userId, songId, songData) VALUES (?, ?, ?)').run(req.userId, fav.songId, JSON.stringify(fav.songData));
          imported.favorites++;
        } catch(e) {}
      });
    }

    if (data.playlists) {
      data.playlists.forEach(pl => {
        const existing = db.prepare('SELECT id FROM playlists WHERE userId = ? AND name = ?').get(req.userId, pl.name);
        let plId;
        if (!existing) {
          const r = db.prepare('INSERT INTO playlists (userId, name, description) VALUES (?, ?, ?)').run(req.userId, pl.name, pl.description || '');
          plId = r.lastInsertRowid;
          imported.playlists++;
        } else {
          plId = existing.id;
        }
        if (pl.songs) {
          pl.songs.forEach(song => {
            try {
              db.prepare('INSERT OR IGNORE INTO playlist_songs (playlistId, songId, songData) VALUES (?, ?, ?)').run(plId, song.songId, JSON.stringify(song.songData));
              imported.songs++;
            } catch(e) {}
          });
        }
      });
    }

    if (data.history) {
      data.history.forEach(h => {
        try {
          db.prepare('INSERT INTO history (userId, songId, songData) VALUES (?, ?, ?)').run(req.userId, h.songId, JSON.stringify(h.songData));
          imported.history++;
        } catch(e) {}
      });
    }

    return imported;
  });

  const result = importTransaction();
  res.json({ success: true, imported: result });
});


// ═══ Audio Proxy (stream audio through server to bypass CDN restrictions) ═══
router.get('/proxy/audio', async (req, res) => {
  try {
    const { id, title, artist, albumId } = req.query;
    if (!id) return res.status(400).json({ error: 'Song id required' });
    
    let audioUrl = null;
    let contentType = 'audio/mpeg';
    let refUrl = 'https://music.163.com/';
    let fallbackNe = false;
    
    if (id.startsWith('ne_')) {
      const neId = id.replace('ne_', '');
      const levels = ['lossless', 'exhigh', 'higher', 'standard'];
      for (const level of levels) {
        try {
          const data = await callNetease('song_url_v1', { id: neId, level });
          if (data.data && data.data[0] && data.data[0].url) {
            audioUrl = data.data[0].url;
            contentType = data.data[0].type === 'flac' ? 'audio/flac' : 'audio/mpeg';
            break;
          }
        } catch(e) { continue; }
      }
      if (!audioUrl) {
        try {
          const data = await callNetease('song_url', { id: neId });
          if (data.data && data.data[0] && data.data[0].url) {
            audioUrl = data.data[0].url;
          }
        } catch(e) { /* fallback will handle */ }
      }
    } 
    
    if (id.startsWith('qq_') || (!audioUrl && (id.startsWith('qq_') || id.startsWith('kg_')))) {
      const qqMid = id.startsWith('qq_') ? id.replace('qq_', '') : null;
      if (qqMid) {
        refUrl = 'https://y.qq.com/';
        try {
          const vkeyResp = await axios.post('https://u.y.qq.com/cgi-bin/musicu.fcg', {
            req_0: { module: 'vkey.GetVkeyServer', method: 'CgiGetVkey',
              param: { guid: String(Math.floor(Math.random() * 1e10)), songmid: [qqMid], songtype: [0], uin: '0', loginflag: 1, platform: '20' }
            }
          }, { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://y.qq.com/' }, timeout: 10000 });
          const d = vkeyResp.data;
          if (d.code === 0 && d.req_0 && d.req_0.data && d.req_0.data.midurlinfo) {
            const info = d.req_0.data.midurlinfo[0];
            const sip = d.req_0.data.sip || [];
            if (info.purl && info.purl !== '' && sip.length > 0) {
              audioUrl = sip[0] + info.purl;
              contentType = 'audio/mp4';
            }
          }
        } catch(e) { /* fallback to NetEase below */ }
      }
      
      // If QQ direct URL obtained, try to fetch it server-side
      if (audioUrl) {
        try {
          const testResp = await axios.head(audioUrl, {
            headers: { 
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
              'Referer': refUrl
            },
            timeout: 5000,
            validateStatus: s => s < 500
          });
          if (testResp.status === 403 || testResp.status === 404) {
            audioUrl = null; // Mark as unavailable
          }
        } catch(e) { audioUrl = null; }
      }
    }
    
    if (id.startsWith('kg_')) {
      refUrl = 'http://m.kugou.com/';
      const kgHash = id.replace('kg_', '');
      try {
        const kgUrl = await getKuGouSongUrl(kgHash, albumId || '');
        if (kgUrl) {
          audioUrl = kgUrl;
          contentType = 'audio/mp3';
        }
      } catch(e) { /* fallback */ }
    }
    
    // Fallback: search NetEase for the song
    if (!audioUrl && title) {
      try {
        const neResults = await searchNeteaseMusic(title + (artist ? ' ' + artist : ''), 3);
        if (neResults.length > 0) {
          const neId = neResults[0].id.replace('ne_', '');
          const levels = ['lossless', 'exhigh', 'higher', 'standard'];
          for (const level of levels) {
            const data = await callNetease('song_url_v1', { id: neId, level });
            if (data.data && data.data[0] && data.data[0].url) {
              audioUrl = data.data[0].url;
              contentType = 'audio/mpeg';
              fallbackNe = true;
              refUrl = 'https://music.163.com/';
              break;
            }
          }
        }
      } catch(e) { /* no fallback */ }
    }
    
    if (!audioUrl) {
      return res.status(404).json({ error: 'No audio source available', note: 'Try logging into NetEase for better results' });
    }
    
    // Stream the audio through server
    console.log('Proxying audio from:', audioUrl.substring(0, 80) + '...', 'fallbackNe:', fallbackNe);
    
    const response = await axios.get(audioUrl, {
      responseType: 'stream',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': refUrl,
        'Accept': '*/*'
      },
      timeout: 60000,
      maxRedirects: 5
    });
    
    const respContentLength = response.headers['content-length'];
    const serverContentType = response.headers['content-type'] || contentType;
    
    res.setHeader('Content-Type', serverContentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (respContentLength) res.setHeader('Content-Length', respContentLength);
    res.setHeader('Access-Control-Allow-Origin', '*');
    
    // Handle range requests
    const range = req.headers.range;
    if (range && respContentLength) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : parseInt(respContentLength, 10) - 1;
      res.status(206);
      res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + respContentLength);
      res.setHeader('Content-Length', (end - start) + 1);
    }
    
    response.data.pipe(res);
    response.data.on('error', (err) => { 
      console.error('Proxy stream error:', err.message);
      if (!res.headersSent) res.status(500).end(); 
    });
    response.data.on('end', () => { if (!res.headersSent) res.end(); });
  } catch(e) {
    console.error('Proxy error:', e.message);
    if (!res.headersSent) res.status(500).json({ error: 'Proxy error: ' + e.message });
  }
});

// Initialize anonymous login for full playback
initAnonLogin().then(ck => {
  if (ck && ck.cookie) console.log('  Anonymous playback: enabled');
  else console.log('  Anonymous playback: unavailable - scan QR for full playback');
}).catch(() => {});

module.exports = router;