(() => {
  const { FILTERS, FilterProcessor } = window.NegativeCamFilters;

  // DOM Elements
  const video = document.getElementById("camera-video");
  const sampleVideo = document.getElementById("sample-video");
  const outputCanvas = document.getElementById("output-canvas");
  const outputCtx = outputCanvas.getContext("2d", { alpha: false });
  const flashOverlay = document.getElementById("flash-overlay");
  const toastEl = document.getElementById("toast");

  const stateOverlay = document.getElementById("state-overlay");
  const stateTitle = document.getElementById("state-title");
  const stateDesc = document.getElementById("state-desc");
  const btnStartCamera = document.getElementById("btn-start-camera");
  const inputTestMedia = document.getElementById("input-test-media");
  const inputUploadMedia = document.getElementById("input-upload-media");
  const btnReturnCamera = document.getElementById("btn-return-camera");

  const videoBar = document.getElementById("video-bar");
  const btnVideoPlay = document.getElementById("btn-video-play");
  const iconVidPlay = document.getElementById("icon-vid-play");
  const iconVidPause = document.getElementById("icon-vid-pause");
  const videoSeek = document.getElementById("video-seek");
  const videoTime = document.getElementById("video-time");

  const statusDot = document.getElementById("camera-status-dot");
  const recIndicator = document.getElementById("rec-indicator");
  const recTimer = document.getElementById("rec-timer");

  const btnAutoDownload = document.getElementById("btn-autodownload");
  const btnTimestamp = document.getElementById("btn-timestamp");
  const btnMic = document.getElementById("btn-mic");
  const iconMicOn = document.getElementById("icon-mic-on");
  const iconMicOff = document.getElementById("icon-mic-off");
  const btnMirror = document.getElementById("btn-mirror");

  const btnFilterToggle = document.getElementById("btn-filter-toggle");
  const filterToggleLabel = document.getElementById("filter-toggle-label");
  const filterStrip = document.getElementById("filter-strip");

  const modePhotoBtn = document.getElementById("mode-photo");
  const modeVideoBtn = document.getElementById("mode-video");
  const btnShutter = document.getElementById("btn-shutter");
  const btnSwitchCam = document.getElementById("btn-switch-cam");

  const btnGallery = document.getElementById("btn-gallery");
  const galleryThumbImg = document.getElementById("gallery-thumb-img");
  const galleryThumbPlaceholder = document.getElementById("gallery-thumb-placeholder");
  const galleryCount = document.getElementById("gallery-count");
  const galleryModal = document.getElementById("gallery-modal");
  const galleryBackdrop = document.getElementById("gallery-backdrop");
  const btnCloseGallery = document.getElementById("btn-close-gallery");
  const galleryGrid = document.getElementById("gallery-grid");
  const galleryEmpty = document.getElementById("gallery-empty");

  const previewModal = document.getElementById("preview-modal");
  const previewMeta = document.getElementById("preview-meta");
  const previewBody = document.getElementById("preview-body");
  const btnClosePreview = document.getElementById("btn-close-preview");
  const btnPreviewDownload = document.getElementById("btn-preview-download");
  const btnPreviewShare = document.getElementById("btn-preview-share");
  const btnPreviewDelete = document.getElementById("btn-preview-delete");

  // State
  const processor = new FilterProcessor();
  const exportCanvas = document.createElement("canvas");
  const exportCtx = exportCanvas.getContext("2d", { alpha: false });
  let stream = null;
  let sampleImage = null;
  let sampleVideoUrl = null;
  let isVideoLoaded = false;
  let rafId = null;

  let facingMode = "environment";
  let mirrorEnabled = false;
  let autoDownload = true;
  let timestampEnabled = false;
  let micEnabled = true;
  let captureMode = "photo"; // "photo" | "video"
  let activeFilter = FILTERS[0]; // Default: negative (색반전)
  let filterEnabled = true;
  let saveCounter = 0;

  let mediaRecorder = null;
  let recordedChunks = [];
  let isRecording = false;
  let recordStartTime = 0;
  let recordTimerInterval = null;

  let galleryItems = []; // { id, type, url, blob, filename, filterName, createdAt, durationText }
  let activePreviewId = null;
  let toastTimeout = null;

  // Helpers
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      toastEl.classList.add("hidden");
    }, 2200);
  }

  function formatTimestamp(date = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(
      date.getHours()
    )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  }

  function makeFilename(ext) {
    saveCounter += 1;
    const num = String(saveCounter).padStart(2, "0");
    return `media_${num}.${ext}`;
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const s = String(totalSec % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function triggerDownload(url, filename) {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 150);
  }

  function syncCanvasSize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(window.innerWidth * dpr));
    const h = Math.max(1, Math.round(window.innerHeight * dpr));
    if (outputCanvas.width !== w || outputCanvas.height !== h) {
      outputCanvas.width = w;
      outputCanvas.height = h;
    }
  }

  function drawCoverImage(ctx, src, srcW, srcH, dstW, dstH, mirror) {
    const srcRatio = srcW / srcH;
    const dstRatio = dstW / dstH;
    let drawW = dstW;
    let drawH = dstH;
    let offsetX = 0;
    let offsetY = 0;

    if (srcRatio > dstRatio) {
      drawH = dstH;
      drawW = dstH * srcRatio;
      offsetX = (dstW - drawW) / 2;
    } else {
      drawW = dstW;
      drawH = dstW / srcRatio;
      offsetY = (dstH - drawH) / 2;
    }

    ctx.save();
    if (mirror) {
      ctx.translate(dstW, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(src, dstW - offsetX - drawW, offsetY, drawW, drawH);
    } else {
      ctx.drawImage(src, offsetX, offsetY, drawW, drawH);
    }
    ctx.restore();
  }

  function drawContainImage(ctx, src, srcW, srcH, dstW, dstH, mirror) {
    const srcRatio = srcW / srcH;
    const dstRatio = dstW / dstH;
    let drawW = dstW;
    let drawH = dstH;
    let offsetX = 0;
    let offsetY = 0;

    if (srcRatio > dstRatio) {
      drawW = dstW;
      drawH = dstW / srcRatio;
      offsetY = (dstH - drawH) / 2;
    } else {
      drawH = dstH;
      drawW = dstH * srcRatio;
      offsetX = (dstW - drawW) / 2;
    }

    ctx.save();
    if (mirror) {
      ctx.translate(dstW, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(src, dstW - offsetX - drawW, offsetY, drawW, drawH);
    } else {
      ctx.drawImage(src, offsetX, offsetY, drawW, drawH);
    }
    ctx.restore();
  }

  function drawRetroTimestamp(ctx, dstW, dstH, isExport = false) {
    if (!timestampEnabled) return;
    const fontSize = Math.max(18, Math.round(Math.min(dstW, dstH) * 0.036));
    const text = formatTimestamp();
    const padX = Math.round(dstW * 0.045);
    // Keep timestamp clear of the bottom control bar on live view, near corner on file export
    const padY = Math.round(dstH * (isExport ? 0.05 : 0.25));

    ctx.save();
    ctx.font = `700 ${fontSize}px "Share Tech Mono", monospace`;
    ctx.textBaseline = "bottom";
    ctx.textAlign = "left";
    ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.16));
    ctx.strokeStyle = "rgba(0, 0, 0, 0.72)";
    ctx.strokeText(text, padX, dstH - padY);
    ctx.fillStyle = "#f7d44c";
    ctx.fillText(text, padX, dstH - padY);
    ctx.restore();
  }

  function renderFrame() {
    syncCanvasSize();
    const dstW = outputCanvas.width;
    const dstH = outputCanvas.height;

    let src = null;
    let srcW = 0;
    let srcH = 0;
    let isUploaded = false;

    if (stream && video.readyState >= 2 && video.videoWidth > 0) {
      src = video;
      srcW = video.videoWidth;
      srcH = video.videoHeight;
    } else if (isVideoLoaded && sampleVideo.readyState >= 2 && sampleVideo.videoWidth > 0) {
      src = sampleVideo;
      srcW = sampleVideo.videoWidth;
      srcH = sampleVideo.videoHeight;
      isUploaded = true;
    } else if (sampleImage && sampleImage.complete && sampleImage.naturalWidth > 0) {
      src = sampleImage;
      srcW = sampleImage.naturalWidth;
      srcH = sampleImage.naturalHeight;
      isUploaded = true;
    }

    if (src) {
      // Cap processing resolution slightly for smooth mobile performance
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
      const procW = Math.max(1, Math.round(srcW * scale));
      const procH = Math.max(1, Math.round(srcH * scale));

      const filtered = processor.process(
        src,
        procW,
        procH,
        filterEnabled ? activeFilter.code : 0,
        filterEnabled ? 1.0 : 0.0
      );

      if (isUploaded) {
        if (exportCanvas.width !== procW || exportCanvas.height !== procH) {
          exportCanvas.width = procW;
          exportCanvas.height = procH;
        }
        exportCtx.save();
        if (mirrorEnabled) {
          exportCtx.translate(procW, 0);
          exportCtx.scale(-1, 1);
        }
        exportCtx.drawImage(filtered, 0, 0, procW, procH);
        exportCtx.restore();
        drawRetroTimestamp(exportCtx, procW, procH, true);
      }

      outputCtx.fillStyle = "#000";
      outputCtx.fillRect(0, 0, dstW, dstH);
      if (isUploaded) {
        drawContainImage(outputCtx, exportCanvas, procW, procH, dstW, dstH, false);
      } else {
        drawCoverImage(outputCtx, filtered, procW, procH, dstW, dstH, mirrorEnabled);
        drawRetroTimestamp(outputCtx, dstW, dstH, false);
      }
    }

    rafId = requestAnimationFrame(renderFrame);
  }

  function clearSampleMedia() {
    sampleImage = null;
    isVideoLoaded = false;
    sampleVideo.pause();
    sampleVideo.removeAttribute("src");
    sampleVideo.load();
    if (sampleVideoUrl) {
      URL.revokeObjectURL(sampleVideoUrl);
      sampleVideoUrl = null;
    }
    videoBar.classList.add("hidden");
    btnReturnCamera.classList.add("hidden");
  }

  function syncVideoPlayUI() {
    const paused = sampleVideo.paused;
    iconVidPlay.classList.toggle("hidden", !paused);
    iconVidPause.classList.toggle("hidden", paused);
  }

  function stopStream() {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
    }
    video.srcObject = null;
  }

  async function startCamera(requestedFacing = facingMode) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      statusDot.classList.remove("live");
      stateOverlay.classList.remove("hidden");
      stateTitle.textContent = "카메라를 지원하지 않는 환경입니다";
      stateDesc.textContent = "HTTPS 주소로 접속하거나 최신 Chrome/Safari 브라우저를 사용해주세요.";
      return;
    }

    stateTitle.textContent = "카메라를 연결하는 중...";
    stateDesc.innerHTML = "브라우저에서 카메라 권한 요청이 뜨면 <strong>허용</strong>을 눌러주세요.";
    stateOverlay.classList.remove("hidden");

    stopStream();

    try {
      const constraints = {
        video: {
          facingMode: { ideal: requestedFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: micEnabled,
      };

      let newStream;
      try {
        newStream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch (audioErr) {
        // Retry without audio if microphone is denied or unavailable
        newStream = await navigator.mediaDevices.getUserMedia({
          video: constraints.video,
          audio: false,
        });
        if (micEnabled) {
          showToast("마이크 권한이 없어 무음으로 촬영됩니다");
        }
      }

      stream = newStream;
      clearSampleMedia();
      facingMode = requestedFacing;

      // Mirror front camera by default for natural video-call feel
      mirrorEnabled = facingMode === "user";
      btnMirror.classList.toggle("active", mirrorEnabled);
      btnMirror.setAttribute("aria-pressed", String(mirrorEnabled));

      video.srcObject = stream;
      await video.play();

      statusDot.classList.remove("sample");
      statusDot.classList.add("live");
      stateOverlay.classList.add("hidden");

      if (!rafId) {
        renderFrame();
      }
    } catch (err) {
      console.warn("Camera access error:", err);
      statusDot.classList.remove("live");
      stateOverlay.classList.remove("hidden");

      if (err && err.name === "NotAllowedError") {
        stateTitle.textContent = "카메라 권한이 필요합니다";
        stateDesc.textContent = "브라우저 주소창의 카메라 아이콘에서 권한을 허용한 뒤 다시 시도해주세요.";
      } else if (err && err.name === "NotFoundError") {
        stateTitle.textContent = "사용 가능한 카메라가 없습니다";
        stateDesc.textContent = "카메라가 연결된 기기에서 접속하거나 아래 버튼으로 사진에 필터를 테스트해보세요.";
      } else {
        stateTitle.textContent = "카메라를 열 수 없습니다";
        stateDesc.textContent = "다른 앱이 카메라를 사용 중인지 확인한 뒤 다시 시도해주세요.";
      }
    }
  }

  function syncFilterToggleUI() {
    btnFilterToggle.classList.toggle("active", filterEnabled);
    btnFilterToggle.setAttribute("aria-pressed", String(filterEnabled));
    filterToggleLabel.textContent = filterEnabled ? `필터 ON · ${activeFilter.name}` : "필터 OFF";
  }

  // Filter Strip UI
  function buildFilterStrip() {
    filterStrip.innerHTML = "";
    FILTERS.forEach((f) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "filter-chip" + (f.id === activeFilter.id ? " active" : "");
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", String(f.id === activeFilter.id));
      btn.dataset.filterId = f.id;

      const swatch = document.createElement("span");
      swatch.className = "filter-swatch";
      swatch.style.background = f.swatch;

      const label = document.createElement("span");
      label.textContent = f.name;

      btn.appendChild(swatch);
      btn.appendChild(label);
      btn.addEventListener("click", () => {
        activeFilter = f;
        filterEnabled = true;
        document.querySelectorAll(".filter-chip").forEach((el) => {
          const isActive = el.dataset.filterId === f.id;
          el.classList.toggle("active", isActive);
          el.setAttribute("aria-checked", String(isActive));
        });
        syncFilterToggleUI();
        showToast(`${f.name} 필터 적용`);
      });

      filterStrip.appendChild(btn);
    });
    syncFilterToggleUI();
  }

  // Capture Photo
  function capturePhoto() {
    if (!stream && !sampleImage && !isVideoLoaded) {
      showToast("먼저 카메라를 시작하거나 파일을 열어주세요");
      return;
    }

    flashOverlay.classList.add("flash");
    setTimeout(() => flashOverlay.classList.remove("flash"), 90);

    const sourceCanvas = sampleImage || isVideoLoaded ? exportCanvas : outputCanvas;
    sourceCanvas.toBlob(
      (blob) => {
        if (!blob) {
          showToast("사진 저장에 실패했습니다");
          return;
        }
        const url = URL.createObjectURL(blob);
        const filename = makeFilename("jpg");

        addToGallery({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type: "photo",
          url,
          blob,
          filename,
          filterName: filterEnabled ? activeFilter.name : "기본",
          createdAt: new Date(),
          durationText: "",
        });

        if (autoDownload) {
          triggerDownload(url, filename);
          showToast("사진을 촬영해 저장했습니다");
        } else {
          showToast("사진이 보관함에 저장되었습니다");
        }
      },
      "image/jpeg",
      0.93
    );
  }

  // Pick best supported MediaRecorder MIME type (Safari MP4 first, then WebM)
  function getSupportedMimeType() {
    const candidates = [
      "video/mp4;codecs=avc1,mp4a.40.2",
      "video/mp4",
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ];
    for (const mime of candidates) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    }
    return "";
  }

  function startRecording() {
    if (!stream && !sampleImage && !isVideoLoaded) {
      showToast("먼저 카메라를 시작하거나 파일을 열어주세요");
      return;
    }
    const targetCanvas = isVideoLoaded || sampleImage ? exportCanvas : outputCanvas;
    if (!window.MediaRecorder || typeof targetCanvas.captureStream !== "function") {
      showToast("이 브라우저는 영상 녹화를 지원하지 않습니다");
      return;
    }

    const canvasStream = targetCanvas.captureStream(30);
    const combinedTracks = [...canvasStream.getVideoTracks()];

    if (isVideoLoaded) {
      // Restart loaded video from beginning and stop automatically when it ends
      sampleVideo.loop = false;
      sampleVideo.currentTime = 0;
      const vidCapture =
        typeof sampleVideo.captureStream === "function"
          ? sampleVideo.captureStream()
          : typeof sampleVideo.mozCaptureStream === "function"
          ? sampleVideo.mozCaptureStream()
          : null;
      if (vidCapture) {
        vidCapture.getAudioTracks().forEach((track) => {
          if (track.readyState === "live") {
            combinedTracks.push(track);
          }
        });
      }
      sampleVideo.onended = () => {
        if (isRecording) {
          stopRecording();
        }
      };
      sampleVideo.play().catch(() => {});
      syncVideoPlayUI();
      showToast("영상 처음부터 필터를 입혀 저장합니다");
    } else if (stream && micEnabled) {
      stream.getAudioTracks().forEach((track) => {
        if (track.enabled && track.readyState === "live") {
          combinedTracks.push(track);
        }
      });
    }

    const recordStream = new MediaStream(combinedTracks);
    const mimeType = getSupportedMimeType();
    const options = mimeType ? { mimeType, videoBitsPerSecond: 4_000_000 } : {};

    try {
      mediaRecorder = new MediaRecorder(recordStream, options);
    } catch (err) {
      console.warn("MediaRecorder init failed:", err);
      if (isVideoLoaded) {
        sampleVideo.loop = true;
        sampleVideo.onended = null;
      }
      showToast("영상 녹화를 시작할 수 없습니다");
      return;
    }

    recordedChunks = [];
    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        recordedChunks.push(e.data);
      }
    };

    mediaRecorder.onstop = () => {
      if (isVideoLoaded) {
        sampleVideo.loop = true;
        sampleVideo.onended = null;
      }
      const actualMime = mediaRecorder.mimeType || mimeType || "video/webm";
      const ext = actualMime.includes("mp4") ? "mp4" : "webm";
      const blob = new Blob(recordedChunks, { type: actualMime });
      const url = URL.createObjectURL(blob);
      const filename = makeFilename(ext);
      const durationText = formatDuration(Date.now() - recordStartTime);

      addToGallery({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: "video",
        url,
        blob,
        filename,
        filterName: filterEnabled ? activeFilter.name : "기본",
        createdAt: new Date(),
        durationText,
      });

      if (autoDownload) {
        triggerDownload(url, filename);
        showToast("영상이 자동으로 다운로드됩니다");
      } else {
        showToast("영상이 보관함에 저장되었습니다");
      }
    };

    mediaRecorder.start(250);
    isRecording = true;
    recordStartTime = Date.now();
    btnShutter.classList.add("recording");
    recIndicator.classList.remove("hidden");
    recTimer.textContent = "00:00";

    clearInterval(recordTimerInterval);
    recordTimerInterval = setInterval(() => {
      recTimer.textContent = formatDuration(Date.now() - recordStartTime);
    }, 500);
  }

  function stopRecording() {
    if (!isRecording || !mediaRecorder) return;
    isRecording = false;
    clearInterval(recordTimerInterval);
    btnShutter.classList.remove("recording");
    recIndicator.classList.add("hidden");
    if (isVideoLoaded) {
      sampleVideo.loop = true;
      sampleVideo.onended = null;
    }
    if (mediaRecorder.state !== "inactive") {
      mediaRecorder.stop();
    }
  }

  // Gallery
  function addToGallery(item) {
    galleryItems.unshift(item);
    updateGalleryUI();
  }

  function updateGalleryUI() {
    const count = galleryItems.length;
    galleryCount.textContent = String(count);
    galleryCount.classList.toggle("hidden", count === 0);

    const latestPhoto = galleryItems.find((i) => i.type === "photo");
    if (latestPhoto) {
      galleryThumbImg.src = latestPhoto.url;
      galleryThumbImg.classList.remove("hidden");
      galleryThumbPlaceholder.classList.add("hidden");
    } else {
      galleryThumbImg.classList.add("hidden");
      galleryThumbPlaceholder.classList.remove("hidden");
    }

    galleryGrid.innerHTML = "";
    if (count === 0) {
      galleryGrid.appendChild(galleryEmpty);
      return;
    }

    galleryItems.forEach((item) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "gallery-item";
      card.addEventListener("click", () => openPreview(item.id));

      if (item.type === "photo") {
        const img = document.createElement("img");
        img.src = item.url;
        img.alt = `${item.filterName} 사진`;
        card.appendChild(img);
      } else {
        const vid = document.createElement("video");
        vid.src = item.url;
        vid.muted = true;
        vid.playsInline = true;
        vid.preload = "metadata";
        card.appendChild(vid);
      }

      const badge = document.createElement("span");
      badge.className = "item-badge";
      badge.textContent = item.type === "video" ? `영상 ${item.durationText}` : item.filterName;
      card.appendChild(badge);

      galleryGrid.appendChild(card);
    });
  }

  function openPreview(id) {
    const item = galleryItems.find((i) => i.id === id);
    if (!item) return;
    activePreviewId = id;
    previewBody.innerHTML = "";

    const label = item.type === "video" ? "영상" : "사진";
    previewMeta.textContent = `${item.filterName} · ${label} (${item.filename})`;

    if (item.type === "photo") {
      const img = document.createElement("img");
      img.src = item.url;
      img.alt = item.filename;
      previewBody.appendChild(img);
    } else {
      const vid = document.createElement("video");
      vid.src = item.url;
      vid.controls = true;
      vid.autoplay = true;
      vid.playsInline = true;
      previewBody.appendChild(vid);
    }

    const canShare =
      typeof navigator.canShare === "function" &&
      typeof File === "function" &&
      navigator.canShare({
        files: [new File([item.blob], item.filename, { type: item.blob.type })],
      });
    btnPreviewShare.classList.toggle("hidden", !canShare);

    previewModal.classList.remove("hidden");
  }

  function closePreview() {
    previewModal.classList.add("hidden");
    previewBody.innerHTML = "";
    activePreviewId = null;
  }

  // Event Listeners
  btnStartCamera.addEventListener("click", () => startCamera(facingMode));

  function handleMediaFile(file) {
    if (!file) return;
    if (isRecording) stopRecording();

    if (file.type.startsWith("video/")) {
      stopStream();
      clearSampleMedia();
      sampleVideoUrl = URL.createObjectURL(file);
      sampleVideo.src = sampleVideoUrl;
      sampleVideo.loop = true;
      sampleVideo.muted = false;
      isVideoLoaded = true;
      mirrorEnabled = false;
      btnMirror.classList.remove("active");
      btnMirror.setAttribute("aria-pressed", "false");

      sampleVideo.onloadedmetadata = () => {
        videoSeek.max = String(sampleVideo.duration || 100);
        videoSeek.value = "0";
        videoTime.textContent = formatDuration((sampleVideo.duration || 0) * 1000);
      };

      sampleVideo.play().then(syncVideoPlayUI).catch(() => {
        // Fallback muted autoplay if browser blocks audio autoplay
        sampleVideo.muted = true;
        sampleVideo.play().then(syncVideoPlayUI).catch(() => syncVideoPlayUI());
      });

      videoBar.classList.remove("hidden");
      btnReturnCamera.classList.remove("hidden");
      statusDot.classList.remove("live");
      statusDot.classList.add("sample");
      stateOverlay.classList.add("hidden");
      setMode("video");
      showToast("영상을 불러왔습니다 · 빨간 버튼을 눌러 저장");
      if (!rafId) renderFrame();
      return;
    }

    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          stopStream();
          clearSampleMedia();
          sampleImage = img;
          mirrorEnabled = false;
          btnMirror.classList.remove("active");
          btnMirror.setAttribute("aria-pressed", "false");
          btnReturnCamera.classList.remove("hidden");
          statusDot.classList.remove("live");
          statusDot.classList.add("sample");
          stateOverlay.classList.add("hidden");
          setMode("photo");
          showToast("사진을 불러왔습니다 · 셔터를 눌러 저장");
          if (!rafId) renderFrame();
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
      return;
    }

    showToast("사진 또는 영상 파일만 선택해주세요");
  }

  inputTestMedia.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    handleMediaFile(file);
    e.target.value = "";
  });

  if (inputUploadMedia) {
    inputUploadMedia.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      handleMediaFile(file);
      e.target.value = "";
    });
  }

  if (btnReturnCamera) {
    btnReturnCamera.addEventListener("click", () => {
      if (isRecording) stopRecording();
      clearSampleMedia();
      startCamera(facingMode);
    });
  }

  if (btnVideoPlay) {
    btnVideoPlay.addEventListener("click", () => {
      if (!isVideoLoaded) return;
      if (sampleVideo.paused) {
        sampleVideo.play().then(syncVideoPlayUI).catch(() => {});
      } else {
        sampleVideo.pause();
        syncVideoPlayUI();
      }
    });
  }

  if (videoSeek) {
    videoSeek.addEventListener("input", () => {
      if (!isVideoLoaded) return;
      sampleVideo.currentTime = Number(videoSeek.value);
    });
  }

  sampleVideo.addEventListener("timeupdate", () => {
    if (!isVideoLoaded) return;
    videoSeek.value = String(sampleVideo.currentTime || 0);
    videoTime.textContent = formatDuration((sampleVideo.currentTime || 0) * 1000);
  });

  sampleVideo.addEventListener("play", syncVideoPlayUI);
  sampleVideo.addEventListener("pause", syncVideoPlayUI);

  btnAutoDownload.addEventListener("click", () => {
    autoDownload = !autoDownload;
    btnAutoDownload.classList.toggle("active", autoDownload);
    btnAutoDownload.setAttribute("aria-pressed", String(autoDownload));
    showToast(autoDownload ? "촬영 시 자동 다운로드 켜짐" : "자동 다운로드 꺼짐 (보관함에 저장)");
  });

  btnTimestamp.addEventListener("click", () => {
    timestampEnabled = !timestampEnabled;
    btnTimestamp.classList.toggle("active", timestampEnabled);
    btnTimestamp.setAttribute("aria-pressed", String(timestampEnabled));
    showToast(timestampEnabled ? "레트로 날짜 표시 켜짐" : "날짜 표시 꺼짐");
  });

  btnMic.addEventListener("click", () => {
    micEnabled = !micEnabled;
    btnMic.classList.toggle("active", micEnabled);
    btnMic.setAttribute("aria-pressed", String(micEnabled));
    iconMicOn.classList.toggle("hidden", !micEnabled);
    iconMicOff.classList.toggle("hidden", micEnabled);
    if (stream) {
      stream.getAudioTracks().forEach((t) => {
        t.enabled = micEnabled;
      });
    }
    showToast(micEnabled ? "녹음 마이크 켜짐" : "녹음 마이크 꺼짐 (무음)");
  });

  btnMirror.addEventListener("click", () => {
    mirrorEnabled = !mirrorEnabled;
    btnMirror.classList.toggle("active", mirrorEnabled);
    btnMirror.setAttribute("aria-pressed", String(mirrorEnabled));
    showToast(mirrorEnabled ? "좌우 반전 켜짐" : "좌우 반전 꺼짐");
  });

  if (btnFilterToggle) {
    btnFilterToggle.addEventListener("click", () => {
      filterEnabled = !filterEnabled;
      syncFilterToggleUI();
      showToast(filterEnabled ? `${activeFilter.name} 필터 켜짐` : "필터 꺼짐 (원본)");
    });
  }

  function setMode(mode) {
    if (isRecording) stopRecording();
    captureMode = mode;
    modePhotoBtn.classList.toggle("active", mode === "photo");
    modePhotoBtn.setAttribute("aria-selected", String(mode === "photo"));
    modeVideoBtn.classList.toggle("active", mode === "video");
    modeVideoBtn.setAttribute("aria-selected", String(mode === "video"));
    btnShutter.classList.toggle("video-mode", mode === "video");
    btnShutter.setAttribute("aria-label", mode === "video" ? "영상 녹화 시작/중지" : "사진 촬영");
  }

  modePhotoBtn.addEventListener("click", () => setMode("photo"));
  modeVideoBtn.addEventListener("click", () => setMode("video"));

  btnShutter.addEventListener("click", () => {
    if (captureMode === "photo") {
      capturePhoto();
    } else if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  });

  btnSwitchCam.addEventListener("click", () => {
    if (isRecording) {
      showToast("녹화 중에는 카메라를 바꿀 수 없습니다");
      return;
    }
    const nextFacing = facingMode === "environment" ? "user" : "environment";
    startCamera(nextFacing);
  });

  btnGallery.addEventListener("click", () => {
    galleryModal.classList.remove("hidden");
  });
  btnCloseGallery.addEventListener("click", () => {
    galleryModal.classList.add("hidden");
  });
  galleryBackdrop.addEventListener("click", () => {
    galleryModal.classList.add("hidden");
  });

  btnClosePreview.addEventListener("click", closePreview);
  btnPreviewDownload.addEventListener("click", () => {
    const item = galleryItems.find((i) => i.id === activePreviewId);
    if (!item) return;
    triggerDownload(item.url, item.filename);
    showToast("다운로드를 시작했습니다");
  });

  btnPreviewShare.addEventListener("click", async () => {
    const item = galleryItems.find((i) => i.id === activePreviewId);
    if (!item) return;
    try {
      const file = new File([item.blob], item.filename, { type: item.blob.type });
      await navigator.share({ files: [file], title: item.filename });
    } catch (err) {
      if (err && err.name !== "AbortError") {
        showToast("공유를 취소했거나 지원되지 않습니다");
      }
    }
  });

  btnPreviewDelete.addEventListener("click", () => {
    const idx = galleryItems.findIndex((i) => i.id === activePreviewId);
    if (idx === -1) return;
    const [removed] = galleryItems.splice(idx, 1);
    URL.revokeObjectURL(removed.url);
    closePreview();
    updateGalleryUI();
    showToast("보관함에서 삭제했습니다");
  });

  // Init
  buildFilterStrip();
  btnMic.classList.add("active");
  startCamera(facingMode);
})();
