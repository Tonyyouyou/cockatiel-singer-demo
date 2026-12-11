/* Cockatiel Singer — Clean Music-Only Demo Page Logic */

(() => {
  const PLAY_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><polygon points="7,4 20,12 7,20"/></svg>';
  const PAUSE_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4.5" height="16" rx="1"/><rect x="13.5" y="4" width="4.5" height="16" rx="1"/></svg>';

  const CATEGORIES = [
    { key: "all", label: "All Tracks" },
    { key: "en_diverse", label: "English" },
    { key: "zh_diverse", label: "中文 (Mandarin)" },
    { key: "style_control", label: "Style Control (Same Lyrics)" },
    { key: "special_modes", label: "Instrumental & Lyrics-Only" },
  ];

  const data = window.COCKATIEL_SONGS || { songs: [] };
  const songs = data.songs || [];
  const songsById = new Map(songs.map((s) => [s.id, s]));

  const audio = new Audio();
  audio.preload = "metadata";
  audio.volume = 0.92;

  let currentId = null;
  let activeCategory = "all";
  let rafId = null;

  const mp = document.getElementById("mini-player");
  const mpTitle = document.getElementById("mp-title");
  const mpSub = document.getElementById("mp-sub");
  const mpPlay = document.getElementById("mp-play");
  const mpPrev = document.getElementById("mp-prev");
  const mpNext = document.getElementById("mp-next");
  const mpSeek = document.getElementById("mp-seek");
  const mpCur = document.getElementById("mp-cur");
  const mpDur = document.getElementById("mp-dur");
  const mpVol = document.getElementById("mp-vol");
  const summaryEl = document.getElementById("track-summary");

  if (summaryEl && songs.length) {
    summaryEl.textContent = `${songs.length} full-length 48 kHz stereo tracks`;
  }

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r.toString().padStart(2, "0")}`;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatLyricsHtml(lyrics) {
    if (!lyrics || !lyrics.trim()) {
      return '<span class="lyric-line"><em>Instrumental track — no vocals.</em></span>';
    }
    return lyrics
      .split("\n")
      .map((line) => {
        const trimmed = line.trim();
        if (!trimmed) return "";
        if (/^\[[^\]]+\]$/.test(trimmed)) {
          return `<span class="lyric-section-tag">${escapeHtml(trimmed)}</span>`;
        }
        return `<span class="lyric-line">${escapeHtml(trimmed)}</span>`;
      })
      .join("");
  }

  function drawWaveform(canvas, peaks, progress, isPlaying, hoverRatio = null) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, w, h);

    const n = peaks.length;
    if (!n) return;
    const gap = Math.max(1.5 * dpr, (w / n) * 0.28);
    const barW = Math.max(1.5 * dpr, (w - gap * (n - 1)) / n);
    const midY = h * 0.56;

    for (let i = 0; i < n; i++) {
      const ratio = i / n;
      const amp = Math.max(0.08, peaks[i]);
      const barH = amp * (h * 0.84);
      const x = i * (barW + gap);
      const y = midY - barH * 0.56;

      if (ratio <= progress) {
        ctx.fillStyle = isPlaying ? "#d97706" : "#1f5aa6";
      } else if (hoverRatio !== null && ratio <= hoverRatio) {
        ctx.fillStyle = "rgba(31, 90, 166, 0.35)";
      } else {
        ctx.fillStyle = "#d6d3cb";
      }

      const r = Math.min(barW / 2, 2.5 * dpr);
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(x, Math.max(1, y), barW, Math.min(h - 2, barH), r);
      } else {
        ctx.rect(x, Math.max(1, y), barW, Math.min(h - 2, barH));
      }
      ctx.fill();
    }
  }

  function redrawAllWaveforms() {
    document.querySelectorAll("canvas.waveform-canvas").forEach((canvas) => {
      const id = canvas.dataset.songId;
      const song = songsById.get(id);
      if (!song) return;
      const isCur = id === currentId;
      const dur = (isCur && Number.isFinite(audio.duration) && audio.duration > 0)
        ? audio.duration
        : song.duration_seconds;
      const prog = isCur && dur > 0 ? Math.min(1, audio.currentTime / dur) : 0;
      const playing = isCur && !audio.paused;
      const hover = canvas.dataset.hover ? parseFloat(canvas.dataset.hover) : null;
      drawWaveform(canvas, song.peaks || [], prog, playing, hover);

      const curSpan = canvas.parentElement.querySelector(".wf-cur");
      if (curSpan) {
        curSpan.textContent = isCur ? fmtTime(audio.currentTime) : "0:00";
      }
    });
  }

  function updatePlaybackUI() {
    const isPlaying = !audio.paused && currentId !== null;
    document.querySelectorAll("[data-card-id]").forEach((card) => {
      const match = card.dataset.cardId === currentId;
      card.classList.toggle("is-playing", match && isPlaying);
      const btn = card.querySelector(".play-btn");
      if (btn) {
        btn.innerHTML = match && isPlaying ? PAUSE_SVG : PLAY_SVG;
        btn.setAttribute("aria-label", match && isPlaying ? "Pause" : "Play");
      }
    });

    if (currentId) {
      const song = songsById.get(currentId);
      mp.classList.add("visible");
      mpTitle.textContent = song.title;
      mpSub.textContent = `${song.language} · ${song.genre_label}`;
      mpPlay.innerHTML = isPlaying ? PAUSE_SVG : PLAY_SVG;
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : song.duration_seconds;
      mpDur.textContent = fmtTime(dur);
      mpCur.textContent = fmtTime(audio.currentTime);
      mpSeek.value = dur > 0 ? Math.round((audio.currentTime / dur) * 1000) : 0;
    }

    redrawAllWaveforms();
  }

  function startRaf() {
    if (rafId !== null) return;
    const tick = () => {
      updatePlaybackUI();
      if (!audio.paused) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };
    rafId = requestAnimationFrame(tick);
  }

  function playSong(id, seekRatio = null) {
    const song = songsById.get(id);
    if (!song) return;

    if (currentId === id) {
      if (seekRatio !== null) {
        const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : song.duration_seconds;
        audio.currentTime = seekRatio * dur;
        if (audio.paused) audio.play().catch(() => {});
      } else if (audio.paused) {
        audio.play().catch(() => {});
      } else {
        audio.pause();
      }
      updatePlaybackUI();
      if (!audio.paused) startRaf();
      return;
    }

    currentId = id;
    audio.src = song.audio_url;
    audio.load();
    const onLoaded = () => {
      if (seekRatio !== null && Number.isFinite(audio.duration)) {
        audio.currentTime = seekRatio * audio.duration;
      }
      audio.play().catch(() => {});
      audio.removeEventListener("loadedmetadata", onLoaded);
    };
    if (seekRatio !== null) {
      audio.addEventListener("loadedmetadata", onLoaded);
    } else {
      audio.play().catch(() => {});
    }
    updatePlaybackUI();
    startRaf();
  }

  function stepTrack(delta) {
    if (!songs.length) return;
    const idx = songs.findIndex((s) => s.id === currentId);
    const nextIdx = idx < 0 ? 0 : (idx + delta + songs.length) % songs.length;
    playSong(songs[nextIdx].id);
  }

  audio.addEventListener("play", () => { updatePlaybackUI(); startRaf(); });
  audio.addEventListener("pause", updatePlaybackUI);
  audio.addEventListener("ended", updatePlaybackUI);
  audio.addEventListener("timeupdate", () => { if (audio.paused) updatePlaybackUI(); });

  mpPlay.addEventListener("click", () => { if (currentId) playSong(currentId); });
  mpPrev.addEventListener("click", () => stepTrack(-1));
  mpNext.addEventListener("click", () => stepTrack(1));
  mpSeek.addEventListener("input", () => {
    if (!currentId) return;
    const song = songsById.get(currentId);
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : song.duration_seconds;
    audio.currentTime = (parseFloat(mpSeek.value) / 1000) * dur;
    updatePlaybackUI();
  });
  mpVol.addEventListener("input", () => { audio.volume = parseFloat(mpVol.value); });

  function createSongCardHtml(song, opts = {}) {
    const isInst = !song.lyrics || !song.lyrics.trim();
    const promptHtml = song.tags && song.tags.trim()
      ? `<div class="prompt-box"><span class="prompt-label">Style Prompt</span>${escapeHtml(song.tags)}</div>`
      : `<div class="prompt-box"><span class="prompt-label">Style Prompt</span><em>Omitted (Lyrics-Only mode — style, vocals, and instrumentation inferred from lyrics)</em></div>`;

    const showLyricsBtn = !opts.sharedLyrics && !isInst;

    return `
      <article class="song-card" data-card-id="${song.id}">
        <div class="song-head">
          <button class="play-btn" type="button" data-play-id="${song.id}" aria-label="Play ${escapeHtml(song.title)}">
            ${PLAY_SVG}
          </button>
          <div class="song-meta">
            <h3 class="song-title">${escapeHtml(song.title)}</h3>
            <div class="song-badges">
              <span class="badge ${isInst ? "badge-inst" : "badge-lang"}">${escapeHtml(song.language)}</span>
              <span class="badge">${escapeHtml(song.genre_label)}</span>
              <span class="badge badge-dur">${fmtTime(song.duration_seconds)}</span>
            </div>
          </div>
        </div>

        <div class="waveform-wrap">
          <canvas class="waveform-canvas" data-song-id="${song.id}"></canvas>
          <div class="waveform-times">
            <span class="wf-cur">0:00</span>
            <span>${fmtTime(song.duration_seconds)}</span>
          </div>
        </div>

        ${promptHtml}

        ${showLyricsBtn ? `
          <div class="drawer-actions">
            <button class="drawer-btn" type="button" data-toggle="lyrics-${song.id}">Show Lyrics ▾</button>
          </div>
          <div class="drawer-panel" id="lyrics-${song.id}">
            <div class="lyrics-sheet">${formatLyricsHtml(song.lyrics)}</div>
          </div>
        ` : ""}
      </article>
    `;
  }

  function renderStyleControlBlock(ctrlSongs) {
    if (!ctrlSongs.length) return "";
    const sharedLyrics = ctrlSongs[0].lyrics || "";
    return `
      <div class="group-block">
        <div class="style-ctrl-banner">
          <h3>Same Lyrics, Three Contrasting Styles — "Chasing Paper Planes"</h3>
          <p>
            All three tracks share the exact same lyrics while varying only the style prompt.
          </p>
          <button class="drawer-btn" type="button" data-toggle="shared-ctrl-lyrics">Show Shared Lyrics ▾</button>
          <div class="drawer-panel" id="shared-ctrl-lyrics" style="margin-top:10px;">
            <div class="lyrics-sheet">${formatLyricsHtml(sharedLyrics)}</div>
          </div>
        </div>
        <div class="three-grid">
          ${ctrlSongs.map((s) => createSongCardHtml(s, { sharedLyrics: true })).join("")}
        </div>
      </div>
    `;
  }

  function renderTabs() {
    const bar = document.getElementById("category-tabs");
    bar.innerHTML = CATEGORIES.map((cat) => {
      const count = cat.key === "all"
        ? songs.length
        : songs.filter((s) => s.category === cat.key).length;
      return `
        <button class="tab-btn ${activeCategory === cat.key ? "active" : ""}" type="button" data-cat="${cat.key}" role="tab" aria-selected="${activeCategory === cat.key}">
          <span>${cat.label}</span>
          <span class="tab-count">${count}</span>
        </button>
      `;
    }).join("");

    bar.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeCategory = btn.dataset.cat;
        renderTabs();
        renderDemos();
      });
    });
  }

  function renderDemos() {
    const host = document.getElementById("demos-container");
    if (activeCategory === "style_control") {
      host.innerHTML = renderStyleControlBlock(songs.filter((s) => s.category === "style_control"));
    } else if (activeCategory === "all") {
      const enSongs = songs.filter((s) => s.category === "en_diverse");
      const zhSongs = songs.filter((s) => s.category === "zh_diverse");
      const ctrlSongs = songs.filter((s) => s.category === "style_control");
      const spSongs = songs.filter((s) => s.category === "special_modes");

      let html = "";
      if (enSongs.length) {
        html += `<div class="group-block"><h2 class="group-heading">English Multi-Genre</h2><div class="songs-grid">${enSongs.map((s) => createSongCardHtml(s)).join("")}</div></div>`;
      }
      if (zhSongs.length) {
        html += `<div class="group-block"><h2 class="group-heading">中文多风格 (Mandarin)</h2><div class="songs-grid">${zhSongs.map((s) => createSongCardHtml(s)).join("")}</div></div>`;
      }
      if (ctrlSongs.length) {
        html += renderStyleControlBlock(ctrlSongs);
      }
      if (spSongs.length) {
        const cls = spSongs.length === 3 ? "three-grid" : "songs-grid";
        html += `<div class="group-block"><h2 class="group-heading">Instrumental &amp; Lyrics-Only</h2><div class="${cls}">${spSongs.map((s) => createSongCardHtml(s)).join("")}</div></div>`;
      }
      host.innerHTML = html;
    } else if (activeCategory === "special_modes") {
      const filtered = songs.filter((s) => s.category === activeCategory);
      const cls = filtered.length === 3 ? "three-grid" : "songs-grid";
      host.innerHTML = `<div class="${cls}">${filtered.map((s) => createSongCardHtml(s)).join("")}</div>`;
    } else {
      const filtered = songs.filter((s) => s.category === activeCategory);
      host.innerHTML = `<div class="songs-grid">${filtered.map((s) => createSongCardHtml(s)).join("")}</div>`;
    }

    bindInteractiveControls();
    updatePlaybackUI();
  }

  function bindInteractiveControls() {
    document.querySelectorAll("[data-play-id]").forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => playSong(btn.dataset.playId));
    });

    document.querySelectorAll("[data-toggle]").forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => {
        const panel = document.getElementById(btn.dataset.toggle);
        if (!panel) return;
        const isOpen = panel.classList.toggle("open");
        btn.classList.toggle("open", isOpen);
        const isShared = btn.dataset.toggle === "shared-ctrl-lyrics";
        btn.textContent = isOpen
          ? (isShared ? "Hide Shared Lyrics ▴" : "Hide Lyrics ▴")
          : (isShared ? "Show Shared Lyrics ▾" : "Show Lyrics ▾");
      });
    });

    document.querySelectorAll("canvas.waveform-canvas").forEach((canvas) => {
      if (canvas.dataset.bound) return;
      canvas.dataset.bound = "1";
      canvas.addEventListener("mousemove", (e) => {
        const rect = canvas.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        canvas.dataset.hover = String(ratio);
        redrawAllWaveforms();
      });
      canvas.addEventListener("mouseleave", () => {
        delete canvas.dataset.hover;
        redrawAllWaveforms();
      });
      canvas.addEventListener("click", (e) => {
        const rect = canvas.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        playSong(canvas.dataset.songId, ratio);
      });
    });
  }

  window.addEventListener("resize", redrawAllWaveforms);

  renderTabs();
  renderDemos();
  bindInteractiveControls();
  requestAnimationFrame(redrawAllWaveforms);
})();
