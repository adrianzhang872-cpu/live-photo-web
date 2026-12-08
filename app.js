(() => {
  const Meta = window.LivePhotoMetadata;

  const state = {
    videoFile: null,
    videoUrl: null,
    duration: 0,
    width: 0,
    height: 0,
    startTime: 0,
    endTime: 3,
    coverMode: "video_frame", // 'video_frame' | 'custom_image'
    coverTimestamp: 0,
    customCoverFile: null,
    customCoverUrl: null,
    exportFormat: "both",
    isSimulatingLive: false,
    ffmpeg: null,
    ffmpegLoaded: false,
    generatedUrls: [],
  };

  const $ = (id) => document.getElementById(id);
  const dropzone = $("dropzone");
  const playerArea = $("playerArea");
  const video = $("videoPlayer");
  const liveBadge = $("liveBadge");
  const btnHoldLive = $("btnHoldLive");

  const videoNameLabel = $("videoNameLabel");
  const videoMetaLabel = $("videoMetaLabel");
  const btnExport = $("btnExport");
  const btnExportText = $("btnExportText");

  const btnPlayPause = $("btnPlayPause");
  const timecodeDisplay = $("timecodeDisplay");
  const timelineTrack = $("timelineTrack");
  const timelineSelection = $("timelineSelection");
  const handleLeft = $("handleLeft");
  const handleRight = $("handleRight");
  const coverPin = $("coverPin");
  const playhead = $("playhead");

  const inputStart = $("inputStart");
  const inputEnd = $("inputEnd");
  const segmentDurationBadge = $("segmentDurationBadge");
  const chkLoopSegment = $("chkLoopSegment");

  const coverPreviewImg = $("coverPreviewImg");
  const coverPlaceholder = $("coverPlaceholder");
  const coverTimeTag = $("coverTimeTag");
  const coverVideoControls = $("coverVideoControls");
  const coverCustomControls = $("coverCustomControls");
  const selectCoverFit = $("selectCoverFit");

  const selectSpeedMode = $("selectSpeedMode");
  const selectAudio = $("selectAudio");
  const selectResolution = $("selectResolution");
  const inputOutputName = $("inputOutputName");

  selectResolution.addEventListener("change", () => {
    if (selectResolution.value) {
      selectSpeedMode.value = "precise";
    }
  });
  selectSpeedMode.addEventListener("change", () => {
    if (selectSpeedMode.value === "fast") {
      selectResolution.value = "";
    }
  });

  const progressSection = $("progressSection");
  const progressTitle = $("progressTitle");
  const progressPct = $("progressPct");
  const progressBarFill = $("progressBarFill");

  const errorSection = $("errorSection");
  const errorText = $("errorText");
  const resultSection = $("resultSection");
  const resultList = $("resultList");
  const videoFileInput = $("videoFileInput");
  const coverFileInput = $("coverFileInput");
  const toastEl = $("toast");

  let toastTimer = null;
  function showToast(msg, ms = 2600) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), ms);
  }

  function formatTime(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(mins).padStart(2, "0")}:${rem.toFixed(2).padStart(5, "0")}`;
  }

  function setProgress(pct, title) {
    if (title) progressTitle.textContent = title;
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    progressPct.textContent = `${clamped}%`;
    progressBarFill.style.width = `${clamped}%`;
  }

  function loadVideoFile(file) {
    if (state.videoUrl) URL.revokeObjectURL(state.videoUrl);
    state.videoFile = file;
    state.videoUrl = URL.createObjectURL(file);

    const baseName = file.name.replace(/\.[^.]+$/, "");
    inputOutputName.value = `IMG_${baseName}`;
    videoNameLabel.textContent = file.name;
    resultSection.classList.add("hidden");

    video.src = state.videoUrl;
    video.load();
  }

  video.addEventListener("loadedmetadata", () => {
    state.duration = Math.max(0.2, video.duration || 0);
    state.width = video.videoWidth || 1280;
    state.height = video.videoHeight || 720;
    state.startTime = 0;
    state.endTime = state.duration <= 10 ? state.duration : Math.min(5, state.duration);
    state.coverTimestamp = 0;

    videoMetaLabel.textContent = `${state.width}×${state.height} · ${formatTime(state.duration)}`;
    dropzone.classList.add("hidden");
    playerArea.classList.remove("hidden");
    btnExport.disabled = false;

    video.currentTime = 0;
    syncRangeUI();
    refreshCoverPreview();
  });

  function syncRangeUI() {
    if (!state.duration) return;
    state.startTime = Math.max(0, Math.min(state.startTime, state.duration - 0.1));
    state.endTime = Math.max(state.startTime + 0.1, Math.min(state.endTime, state.duration));
    state.coverTimestamp = Math.max(0, Math.min(state.coverTimestamp, state.duration));

    inputStart.value = state.startTime.toFixed(2);
    inputEnd.value = state.endTime.toFixed(2);
    inputStart.max = state.duration.toFixed(2);
    inputEnd.max = state.duration.toFixed(2);

    segmentDurationBadge.textContent = `${(state.endTime - state.startTime).toFixed(2)} s`;

    const leftPct = (state.startTime / state.duration) * 100;
    const rightPct = (state.endTime / state.duration) * 100;
    timelineSelection.style.left = `${leftPct}%`;
    timelineSelection.style.width = `${Math.max(0.5, rightPct - leftPct)}%`;

    coverPin.style.left = `${(state.coverTimestamp / state.duration) * 100}%`;
    coverPin.classList.toggle("hidden", state.coverMode !== "video_frame");
  }

  function updatePlayhead() {
    if (!state.duration) return;
    const cur = video.currentTime || 0;
    playhead.style.left = `${Math.max(0, Math.min(100, (cur / state.duration) * 100))}%`;
    timecodeDisplay.textContent = `${formatTime(cur)} / ${formatTime(state.duration)}`;
  }

  async function captureFrameDataUrl(timestamp) {
    return new Promise((resolve, reject) => {
      const helper = document.createElement("video");
      helper.muted = true;
      helper.playsInline = true;
      helper.preload = "auto";
      helper.src = state.videoUrl;
      helper.onloadedmetadata = () => {
        helper.currentTime = Math.max(0, Math.min(timestamp, helper.duration || timestamp));
      };
      helper.onseeked = () => {
        const canvas = document.createElement("canvas");
        canvas.width = helper.videoWidth || state.width;
        canvas.height = helper.videoHeight || state.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(helper, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.92));
      };
      helper.onerror = () => reject(new Error("读取视频帧失败"));
    });
  }

  async function refreshCoverPreview() {
    if (!state.videoFile) return;
    if (state.coverMode === "custom_image") {
      if (state.customCoverUrl) {
        coverPreviewImg.src = state.customCoverUrl;
        coverPreviewImg.classList.remove("hidden");
        coverPlaceholder.classList.add("hidden");
        coverTimeTag.textContent = "自定义图片";
        coverTimeTag.classList.remove("hidden");
      } else {
        coverPreviewImg.classList.add("hidden");
        coverPlaceholder.textContent = "请选择本地图片作为封面";
        coverPlaceholder.classList.remove("hidden");
        coverTimeTag.classList.add("hidden");
      }
      return;
    }

    try {
      const dataUrl = await captureFrameDataUrl(state.coverTimestamp);
      coverPreviewImg.src = dataUrl;
      coverPreviewImg.classList.remove("hidden");
      coverPlaceholder.classList.add("hidden");
      coverTimeTag.textContent = `${state.coverTimestamp.toFixed(2)} s`;
      coverTimeTag.classList.remove("hidden");
    } catch (e) {
      showToast(e.message);
    }
  }

  async function renderCoverJpegBytes(targetW, targetH) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");

    if (state.coverMode === "custom_image" && state.customCoverUrl) {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error("加载自定义封面失败"));
        i.src = state.customCoverUrl;
      });
      const fit = selectCoverFit.value;
      if (fit === "original" || !targetW || !targetH) {
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        ctx.drawImage(img, 0, 0);
      } else if (fit === "contain") {
        canvas.width = targetW;
        canvas.height = targetH;
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, targetW, targetH);
        const scale = Math.min(targetW / img.naturalWidth, targetH / img.naturalHeight);
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        ctx.drawImage(img, (targetW - dw) / 2, (targetH - dh) / 2, dw, dh);
      } else {
        // cover
        canvas.width = targetW;
        canvas.height = targetH;
        const scale = Math.max(targetW / img.naturalWidth, targetH / img.naturalHeight);
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        ctx.drawImage(img, (targetW - dw) / 2, (targetH - dh) / 2, dw, dh);
      }
    } else {
      // Reuse already-captured preview image if available, or seek safely on iOS Safari
      const helper = document.createElement("video");
      helper.muted = true;
      helper.playsInline = true;
      helper.preload = "auto";
      helper.src = state.videoUrl;
      await new Promise((resolve, reject) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve();
        };
        const timer = setTimeout(() => finish(), 4000);
        helper.onloadeddata = () => {
          const targetT = Math.max(0.01, Math.min(state.coverTimestamp, (helper.duration || 1) - 0.01));
          if (Math.abs((helper.currentTime || 0) - targetT) < 0.02) {
            clearTimeout(timer);
            finish();
          } else {
            helper.currentTime = targetT;
          }
        };
        helper.onseeked = () => {
          clearTimeout(timer);
          finish();
        };
        helper.onerror = () => {
          clearTimeout(timer);
          reject(new Error("截取封面帧失败"));
        };
        helper.load();
      });
      canvas.width = targetW || helper.videoWidth || state.width;
      canvas.height = targetH || helper.videoHeight || state.height;
      ctx.drawImage(helper, 0, 0, canvas.width, canvas.height);
    }

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) throw new Error("封面图像编码失败（可能是手机内存不足）");
    return new Uint8Array(await blob.arrayBuffer());
  }

  // Drag & Drop
  document.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("drag-over");
  });
  document.addEventListener("dragleave", () => dropzone.classList.remove("drag-over"));
  document.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("drag-over");
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    if (file.type.startsWith("image/")) {
      setCustomCoverFile(file);
    } else {
      loadVideoFile(file);
    }
  });

  function setCustomCoverFile(file) {
    if (state.customCoverUrl) URL.revokeObjectURL(state.customCoverUrl);
    state.customCoverFile = file;
    state.customCoverUrl = URL.createObjectURL(file);
    setCoverMode("custom_image");
    refreshCoverPreview();
  }

  $("btnPickVideoTop").addEventListener("click", () => videoFileInput.click());
  $("btnPickVideoEmpty").addEventListener("click", () => videoFileInput.click());
  videoFileInput.addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    if (f) loadVideoFile(f);
    e.target.value = "";
  });

  $("btnPickCoverImage").addEventListener("click", () => coverFileInput.click());
  coverFileInput.addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    if (f) setCustomCoverFile(f);
    e.target.value = "";
  });

  // Transport
  function togglePlay() {
    if (!state.videoFile) return;
    if (video.paused) {
      if (chkLoopSegment.checked && (video.currentTime < state.startTime || video.currentTime >= state.endTime)) {
        video.currentTime = state.startTime;
      }
      video.play();
    } else {
      video.pause();
    }
  }
  video.addEventListener("play", () => (btnPlayPause.textContent = "❚❚"));
  video.addEventListener("pause", () => (btnPlayPause.textContent = "▶"));
  video.addEventListener("timeupdate", () => {
    if (state.isSimulatingLive) {
      if (video.currentTime >= state.endTime) video.currentTime = state.startTime;
    } else if (chkLoopSegment.checked && !video.paused && video.currentTime >= state.endTime) {
      video.currentTime = state.startTime;
    }
    updatePlayhead();
  });

  btnHoldLive.addEventListener("pointerdown", () => {
    if (!state.videoFile) return;
    state.isSimulatingLive = true;
    liveBadge.classList.remove("hidden");
    video.currentTime = state.startTime;
    video.play();
  });
  window.addEventListener("pointerup", () => {
    if (!state.isSimulatingLive) return;
    state.isSimulatingLive = false;
    video.pause();
    liveBadge.classList.add("hidden");
  });

  // Pointer-based Timeline Dragging (supports mouse + touch!)
  let dragMode = null;
  let dragStartX = 0;
  let dragInitStart = 0;
  let dragInitEnd = 0;

  function clientXToTime(clientX) {
    const rect = timelineTrack.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * state.duration;
  }

  handleLeft.addEventListener("pointerdown", (e) => { e.stopPropagation(); dragMode = "left"; });
  handleRight.addEventListener("pointerdown", (e) => { e.stopPropagation(); dragMode = "right"; });
  coverPin.addEventListener("pointerdown", (e) => { e.stopPropagation(); dragMode = "cover"; });
  timelineSelection.addEventListener("pointerdown", (e) => {
    if (e.target === handleLeft || e.target === handleRight) return;
    e.stopPropagation();
    dragMode = "range";
    dragStartX = e.clientX;
    dragInitStart = state.startTime;
    dragInitEnd = state.endTime;
  });
  timelineTrack.addEventListener("pointerdown", (e) => {
    dragMode = "scrub";
    video.currentTime = clientXToTime(e.clientX);
    updatePlayhead();
  });

  window.addEventListener("pointermove", (e) => {
    if (!dragMode || !state.duration) return;
    const t = clientXToTime(e.clientX);
    if (dragMode === "left") {
      state.startTime = Math.min(t, state.endTime - 0.1);
      video.currentTime = state.startTime;
      syncRangeUI();
    } else if (dragMode === "right") {
      state.endTime = Math.max(t, state.startTime + 0.1);
      video.currentTime = state.endTime;
      syncRangeUI();
    } else if (dragMode === "range") {
      const rect = timelineTrack.getBoundingClientRect();
      const dt = ((e.clientX - dragStartX) / rect.width) * state.duration;
      const span = dragInitEnd - dragInitStart;
      state.startTime = Math.max(0, Math.min(state.duration - span, dragInitStart + dt));
      state.endTime = state.startTime + span;
      syncRangeUI();
    } else if (dragMode === "cover") {
      state.coverTimestamp = t;
      video.currentTime = t;
      syncRangeUI();
    } else if (dragMode === "scrub") {
      video.currentTime = t;
      updatePlayhead();
    }
  });

  window.addEventListener("pointerup", () => {
    if (dragMode === "cover") refreshCoverPreview();
    dragMode = null;
  });

  inputStart.addEventListener("change", () => {
    state.startTime = parseFloat(inputStart.value) || 0;
    syncRangeUI();
  });
  inputEnd.addEventListener("change", () => {
    state.endTime = parseFloat(inputEnd.value) || 0.1;
    syncRangeUI();
  });

  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!state.duration) return;
      const dur = btn.dataset.dur;
      if (dur === "all") {
        state.startTime = 0;
        state.endTime = state.duration;
      } else {
        const len = parseFloat(dur);
        if (state.startTime + len <= state.duration) {
          state.endTime = state.startTime + len;
        } else {
          state.endTime = state.duration;
          state.startTime = Math.max(0, state.duration - len);
        }
      }
      syncRangeUI();
    });
  });

  document.querySelectorAll("#formatSegmented .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#formatSegmented .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.exportFormat = btn.dataset.format;
    });
  });

  function setCoverMode(mode) {
    state.coverMode = mode;
    document.querySelectorAll("#coverModeSegmented .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.mode === mode);
    });
    coverVideoControls.classList.toggle("hidden", mode !== "video_frame");
    coverCustomControls.classList.toggle("hidden", mode !== "custom_image");
    syncRangeUI();
    refreshCoverPreview();
  }
  document.querySelectorAll("#coverModeSegmented .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => setCoverMode(btn.dataset.mode));
  });

  $("btnPlayPause").addEventListener("click", togglePlay);
  $("btnPrevFrame").addEventListener("click", () => {
    video.pause();
    video.currentTime = Math.max(0, video.currentTime - 1 / 30);
    updatePlayhead();
  });
  $("btnNextFrame").addEventListener("click", () => {
    video.pause();
    video.currentTime = Math.min(state.duration, video.currentTime + 1 / 30);
    updatePlayhead();
  });
  $("btnSetStart").addEventListener("click", () => {
    state.startTime = Math.min(video.currentTime, state.endTime - 0.1);
    syncRangeUI();
  });
  $("btnSetEnd").addEventListener("click", () => {
    state.endTime = Math.max(video.currentTime, state.startTime + 0.1);
    syncRangeUI();
  });

  function setCurrentAsCover() {
    if (!state.videoFile) return;
    state.coverTimestamp = video.currentTime || 0;
    setCoverMode("video_frame");
    showToast(`已将 ${state.coverTimestamp.toFixed(2)}s 设为封面帧`);
  }
  $("btnSetCoverFrame").addEventListener("click", setCurrentAsCover);
  $("btnUseCurrentFrame").addEventListener("click", setCurrentAsCover);
  $("btnJumpToCover").addEventListener("click", () => {
    video.pause();
    video.currentTime = state.coverTimestamp;
    updatePlayhead();
  });

  window.addEventListener("keydown", (e) => {
    if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
    if (!state.videoFile) return;
    if (e.code === "Space") { e.preventDefault(); togglePlay(); }
    else if (e.key.toLowerCase() === "i") $("btnSetStart").click();
    else if (e.key.toLowerCase() === "o") $("btnSetEnd").click();
    else if (e.key.toLowerCase() === "c") setCurrentAsCover();
  });

  // FFmpeg.wasm loader (same-origin worker + multi-CDN fallback + real streaming progress)
  async function fetchBlobURLWithProgress(urls, mime, labelPrefix) {
    let lastErr = null;
    for (const url of urls) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const total = parseInt(res.headers.get("content-length") || "0", 10);
        if (!res.body || !res.body.getReader) {
          const buf = await res.arrayBuffer();
          return URL.createObjectURL(new Blob([buf], { type: mime }));
        }
        const reader = res.body.getReader();
        const chunks = [];
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          received += value.byteLength;
          if (total > 0) {
            const mbNow = (received / 1048576).toFixed(1);
            const mbTot = (total / 1048576).toFixed(1);
            setProgress(5 + (received / total) * 15, `${labelPrefix} ${mbNow}/${mbTot} MB`);
          } else {
            const mbNow = (received / 1048576).toFixed(1);
            setProgress(12, `${labelPrefix} ${mbNow} MB...`);
          }
        }
        return URL.createObjectURL(new Blob(chunks, { type: mime }));
      } catch (e) {
        lastErr = e;
      }
    }
    throw new Error(`引擎下载失败 (${lastErr?.message || "网络超时"})`);
  }

  async function ensureFFmpeg() {
    if (state.ffmpegLoaded && state.ffmpeg) return state.ffmpeg;
    if (!window.FFmpegWASM || !window.FFmpegWASM.FFmpeg) {
      throw new Error("转码组件未加载，请刷新页面重试");
    }
    setProgress(5, "正在连接转码引擎...");
    const ffmpeg = new window.FFmpegWASM.FFmpeg();
    state.ffmpegLogs = [];
    ffmpeg.on("log", ({ message }) => {
      if (message) {
        state.ffmpegLogs.push(message);
        if (state.ffmpegLogs.length > 20) state.ffmpegLogs.shift();
      }
    });
    ffmpeg.on("progress", ({ progress }) => {
      const pct = 30 + Math.min(60, Math.max(0, progress * 60));
      setProgress(pct, "正在本地处理实况视频...");
    });

    const coreBases = [
      "https://fastly.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd",
      "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd",
      "https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd",
    ];
    const coreURL = await fetchBlobURLWithProgress(
      coreBases.map((b) => `${b}/ffmpeg-core.js`),
      "text/javascript",
      "下载引擎脚本"
    );
    const wasmURL = await fetchBlobURLWithProgress(
      coreBases.map((b) => `${b}/ffmpeg-core.wasm`),
      "application/wasm",
      "下载转码核心"
    );

    setProgress(22, "正在初始化本地转码核心...");
    // Do NOT pass classWorkerURL: omitting it lets ./vendor/ffmpeg.js spawn ./vendor/814.ffmpeg.js
    // as a classic same-origin Worker where importScripts(coreURL) works natively on iOS Safari!
    await ffmpeg.load({ coreURL, wasmURL });
    state.ffmpeg = ffmpeg;
    state.ffmpegLoaded = true;
    return ffmpeg;
  }

  function addDownloadItem(filename, blob) {
    const url = URL.createObjectURL(blob);
    state.generatedUrls.push(url);
    const li = document.createElement("li");
    li.className = "result-item";
    const span = document.createElement("span");
    span.className = "result-item-name";
    span.textContent = filename;
    const a = document.createElement("a");
    a.className = "dl-btn";
    a.href = url;
    a.download = filename;
    a.textContent = "保存";
    li.appendChild(span);
    li.appendChild(a);
    resultList.appendChild(li);
  }

  btnExport.addEventListener("click", async () => {
    if (!state.videoFile) return;
    if (state.coverMode === "custom_image" && !state.customCoverUrl) {
      showToast("请先选择自定义封面图片");
      return;
    }

    btnExport.disabled = true;
    btnExportText.textContent = "正在生成...";
    progressSection.classList.remove("hidden");
    errorSection.classList.add("hidden");
    resultSection.classList.add("hidden");
    state.generatedUrls.forEach((u) => URL.revokeObjectURL(u));
    state.generatedUrls = [];
    resultList.innerHTML = "";

    try {
      const ffmpeg = await ensureFFmpeg();
      setProgress(15, "正在准备封面与视频数据...");

      const t0 = performance.now();
      const safeName = (inputOutputName.value.trim() || "IMG_LivePhoto").replace(/[\\/:*?"<>|]+/g, "_");
      const speedMode = selectSpeedMode.value; // 'fast' | 'precise'
      const maxH = speedMode === "precise" && selectResolution.value ? parseInt(selectResolution.value, 10) : 0;
      const keepAudio = selectAudio.value === "1";

      let outW = state.width;
      let outH = state.height;
      if (maxH > 0 && outH > maxH) {
        const scale = maxH / outH;
        outH = Math.floor(maxH / 2) * 2;
        outW = Math.floor((outW * scale) / 2) * 2;
      } else {
        outW = Math.floor(outW / 2) * 2;
        outH = Math.floor(outH / 2) * 2;
      }

      const baseJpegBytes = await renderCoverJpegBytes(outW, outH);
      const contentId = Meta.generateAppleUUID();

      const inputExt = (state.videoFile.name.split(".").pop() || "mp4").toLowerCase();
      const inName = `input.${inputExt}`;
      state.ffmpegLogs = [];
      try { await ffmpeg.deleteFile("out.mp4"); } catch {}
      try { await ffmpeg.deleteFile("out.mov"); } catch {}
      try { await ffmpeg.deleteFile(inName); } catch {}

      setProgress(18, "正在读入视频到浏览器内存...");
      let videoBytes = new Uint8Array(await state.videoFile.arrayBuffer());
      await ffmpeg.writeFile(inName, videoBytes);
      videoBytes = null; // Free JS heap copy ASAP for iOS Safari memory limits

      const dur = Math.max(0.1, state.endTime - state.startTime);
      let usedFastCopy = false;

      const needApple = state.exportFormat === "apple" || state.exportFormat === "both";
      const needAndroid = state.exportFormat === "android" || state.exportFormat === "both";

      const runPreciseEncode = async (forceMaxH = 0) => {
        const effMaxH = forceMaxH || maxH;
        const vf = effMaxH > 0 ? `scale=-2:'min(${effMaxH},ih)'` : "scale=trunc(iw/2)*2:trunc(ih/2)*2";
        const args = [
          "-ss", state.startTime.toFixed(3),
          "-i", inName,
          "-t", dur.toFixed(3),
          "-map", "0:v:0",
          "-sn", "-dn",
          "-vf", vf,
          "-c:v", "libx264",
          "-preset", "ultrafast",
          "-crf", "22",
          "-pix_fmt", "yuv420p",
        ];
        if (keepAudio) {
          args.push("-map", "0:a:0?", "-c:a", "aac", "-b:a", "128k");
        } else {
          args.push("-an");
        }
        args.push("-movflags", "+faststart", "out.mp4");
        setProgress(28, "正在重编码实况视频...");
        const rc = await ffmpeg.exec(args);
        if (rc !== 0) {
          throw new Error(`重编码失败 (exit=${rc})`);
        }
      };

      let movDirectBytes = null;
      let mp4Bytes = null;

      // Fast path when ONLY Apple Live Photo is needed: cut directly to MOV (supports ProRes/HEVC/PCM natively!)
      if (speedMode === "fast" && needApple && !needAndroid) {
        setProgress(45, "极速无损切分 MOV 中...");
        const movArgs = [
          "-ss", state.startTime.toFixed(3),
          "-i", inName,
          "-t", dur.toFixed(3),
          "-map", "0:v:0",
          "-sn", "-dn",
          "-c:v", "copy",
        ];
        if (keepAudio) {
          movArgs.push("-map", "0:a:0?", "-c:a", "copy");
        } else {
          movArgs.push("-an");
        }
        movArgs.push(
          "-movflags", "+faststart+use_metadata_tags",
          "-metadata", `com.apple.quicktime.content.identifier=${contentId}`,
          "-avoid_negative_ts", "make_zero",
          "-f", "mov",
          "out.mov"
        );
        const rc = await ffmpeg.exec(movArgs);
        if (rc === 0) {
          try {
            const b = await ffmpeg.readFile("out.mov");
            if (b && b.length > 1024) {
              movDirectBytes = b;
              usedFastCopy = true;
            }
          } catch {}
        }
      }

      if (!movDirectBytes) {
        if (speedMode === "fast") {
          setProgress(45, "极速无损切分视频流中...");
          const fastArgs = [
            "-ss", state.startTime.toFixed(3),
            "-i", inName,
            "-t", dur.toFixed(3),
            "-map", "0:v:0",
            "-sn", "-dn",
            "-c:v", "copy",
          ];
          if (keepAudio) {
            fastArgs.push("-map", "0:a:0?", "-c:a", "copy");
          } else {
            fastArgs.push("-an");
          }
          fastArgs.push("-movflags", "+faststart", "-avoid_negative_ts", "make_zero", "out.mp4");

          let exitCode = await ffmpeg.exec(fastArgs);
          if (exitCode !== 0 && keepAudio) {
            const fastVideoOnlyAudioAac = [
              "-ss", state.startTime.toFixed(3),
              "-i", inName,
              "-t", dur.toFixed(3),
              "-map", "0:v:0",
              "-map", "0:a:0?",
              "-sn", "-dn",
              "-c:v", "copy",
              "-c:a", "aac",
              "-b:a", "128k",
              "-movflags", "+faststart",
              "-avoid_negative_ts", "make_zero",
              "out.mp4",
            ];
            exitCode = await ffmpeg.exec(fastVideoOnlyAudioAac);
          }

          let okFast = exitCode === 0;
          if (okFast) {
            try {
              const testBytes = await ffmpeg.readFile("out.mp4");
              if (!testBytes || testBytes.length < 1024) okFast = false;
              else mp4Bytes = testBytes;
            } catch {
              okFast = false;
            }
          }
          if (okFast) {
            usedFastCopy = true;
          } else {
            showToast("当前视频编码不支持无损直出，自动切换为 1080p 重编码...", 3000);
            await runPreciseEncode(1080);
            mp4Bytes = await ffmpeg.readFile("out.mp4");
          }
        } else {
          await runPreciseEncode();
          mp4Bytes = await ffmpeg.readFile("out.mp4");
        }
      }

      // Apple Live Photo (JPG + MOV)
      if (needApple) {
        setProgress(92, "正在封装苹果实况 (JPG + MOV)...");
        let movBytes = movDirectBytes;
        if (!movBytes) {
          const rcMov = await ffmpeg.exec([
            "-i", "out.mp4",
            "-map", "0:v:0",
            "-map", "0:a:0?",
            "-c", "copy",
            "-movflags", "+faststart+use_metadata_tags",
            "-metadata", `com.apple.quicktime.content.identifier=${contentId}`,
            "-f", "mov",
            "out.mov",
          ]);
          if (rcMov !== 0) throw new Error(`封装 MOV 失败 (exit=${rcMov})`);
          movBytes = await ffmpeg.readFile("out.mov");
        }
        const appleExif = Meta.buildAppleExifApp1(contentId);
        const appleJpgBytes = Meta.injectJpegApp1Segments(baseJpegBytes, [appleExif]);

        addDownloadItem(`${safeName}.JPG`, new Blob([appleJpgBytes], { type: "image/jpeg" }));
        addDownloadItem(`${safeName}.MOV`, new Blob([movBytes], { type: "video/quicktime" }));
        try { await ffmpeg.deleteFile("out.mov"); } catch {}
      }

      // Android Motion Photo (Single JPG)
      if (needAndroid && mp4Bytes) {
        setProgress(96, "正在封装安卓动态照片...");
        const relSec =
          state.coverMode === "custom_image"
            ? 0
            : Math.max(0, Math.min(state.coverTimestamp - state.startTime, dur));
        const presentationUs = Math.round(relSec * 1_000_000);
        const appleExif = Meta.buildAppleExifApp1(contentId);
        const androidXmp = Meta.buildAndroidXmpApp1(mp4Bytes.length, presentationUs);
        const androidJpgBytes = Meta.concatBytes(
          Meta.injectJpegApp1Segments(baseJpegBytes, [appleExif, androidXmp]),
          mp4Bytes
        );
        const suffix = state.exportFormat === "both" ? "_MotionPhoto" : "";
        addDownloadItem(`${safeName}${suffix}.jpg`, new Blob([androidJpgBytes], { type: "image/jpeg" }));
      }

      try { await ffmpeg.deleteFile(inName); } catch {}
      try { await ffmpeg.deleteFile("out.mp4"); } catch {}

      const elapsed = ((performance.now() - t0) / 1000).toFixed(1);
      setProgress(100, `完成（耗时 ${elapsed}s）`);
      resultSection.classList.remove("hidden");
      showToast(`${usedFastCopy ? "极速无损直出" : "重编码"}成功，耗时 ${elapsed}s！`);
    } catch (err) {
      const logTail = state.ffmpegLogs && state.ffmpegLogs.length ? state.ffmpegLogs.slice(-5).join("\n") : "";
      const rawMsg =
        (err && err.message) ||
        (typeof err === "string" ? err : "") ||
        String(err);
      errorText.textContent = logTail ? `${rawMsg}\n\n[FFmpeg 日志]\n${logTail}` : rawMsg;
      errorSection.classList.remove("hidden");
      showToast(`生成失败: ${rawMsg}`, 5500);
    } finally {
      btnExport.disabled = false;
      btnExportText.textContent = "生成实况";
      setTimeout(() => progressSection.classList.add("hidden"), 1000);
    }
  });
})();
