import React, { useCallback, useEffect, useRef, useState } from "react";

/*
 * 네컷 사진관 — 아이패드 테스트용 React 컴포넌트
 * - 카메라(전면/후면)로 4장 연속 촬영 또는 사진 올리기
 * - 세로 1×4 / 격자 2×2, 프레임 색, 필터, 문구, 날짜
 * - PNG 저장: 공유 시트(사진 앱에 저장) / 다운로드 / 길게 눌러 저장
 * 색은 모두 직접 지정(hex), CSS 변수 사용 안 함.
 */

// ===== 프레임 색 =====
const FRAMES = [
  { name: "화이트", bg: "#FFFFFF", empty: "#EDEDED", text: "#222222", sub: "#888888" },
  { name: "블랙", bg: "#111111", empty: "#2E2E2E", text: "#FFFFFF", sub: "#AAAAAA" },
  { name: "핑크", bg: "#F9C9D6", empty: "#FBE2E9", text: "#6B2740", sub: "#A05671" },
  { name: "스카이", bg: "#BFE3F5", empty: "#DDF0FA", text: "#1F4E6B", sub: "#4E7D99" },
  { name: "라벤더", bg: "#D9CCF2", empty: "#ECE5F9", text: "#3F2F6B", sub: "#6D5C99" },
  { name: "민트", bg: "#C9EDDC", empty: "#E3F6EC", text: "#1E5640", sub: "#4A8268" },
  { name: "버터", bg: "#FFF1B8", empty: "#FFF8DC", text: "#5C4A12", sub: "#8C7A3E" },
  { name: "코랄", bg: "#FF8A7A", empty: "#FFB8AE", text: "#FFFFFF", sub: "#FFE5E0" },
];

const FILTERS = [
  { id: "none", label: "원본" },
  { id: "mono", label: "흑백" },
  { id: "sepia", label: "빈티지" },
  { id: "bright", label: "뽀샤시" },
];

const FONT = '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';

// ===== 레이아웃 (출력 픽셀 기준) =====
function getLayout(kind) {
  let W, P, G, cols, rows, sw, sh, F;
  if (kind === "grid") {
    W = 1800; P = 70; G = 40; cols = 2; rows = 2; sw = 810; sh = 1080; F = 300;
  } else {
    W = 1200; P = 60; G = 36; cols = 1; rows = 4; sw = 1080; sh = 810; F = 300;
  }
  const H = P + rows * sh + (rows - 1) * G + F;
  const slots = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      slots.push({ x: P + c * (sw + G), y: P + r * (sh + G), w: sw, h: sh });
    }
  }
  return { W, H, P, F, slots };
}

function srcSize(src) {
  return {
    w: src.naturalWidth || src.videoWidth || src.width,
    h: src.naturalHeight || src.videoHeight || src.height,
  };
}

function drawCover(ctx, src, x, y, w, h) {
  const s = srcSize(src);
  const scale = Math.max(w / s.w, h / s.h);
  const dw = s.w * scale;
  const dh = s.h * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(src, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

// Safari는 ctx.filter 지원이 불안정 → 픽셀 직접 처리
function applyFilter(ctx, x, y, w, h, kind) {
  if (kind === "none") return;
  const img = ctx.getImageData(x, y, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (kind === "mono") {
      const v = (0.299 * r + 0.587 * g + 0.114 * b - 128) * 1.12 + 128;
      d[i] = d[i + 1] = d[i + 2] = v;
    } else if (kind === "sepia") {
      d[i] = 0.393 * r + 0.769 * g + 0.189 * b;
      d[i + 1] = 0.349 * r + 0.686 * g + 0.168 * b;
      d[i + 2] = 0.272 * r + 0.534 * g + 0.131 * b;
    } else if (kind === "bright") {
      d[i] = r * 1.06 + 22;
      d[i + 1] = g * 1.04 + 20;
      d[i + 2] = b * 1.04 + 24;
    }
  }
  ctx.putImageData(img, x, y);
}

const pad = (n) => (n < 10 ? "0" : "") + n;
function todayText() {
  const d = new Date();
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}
function fileName() {
  const d = new Date();
  return `4cut_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(
    d.getMinutes()
  )}${pad(d.getSeconds())}.png`;
}

function drawStrip(canvas, s, guides) {
  const L = getLayout(s.layout);
  const fr = FRAMES[s.frame];
  canvas.width = L.W;
  canvas.height = L.H;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = fr.bg;
  ctx.fillRect(0, 0, L.W, L.H);

  L.slots.forEach((sl, i) => {
    const photo = s.photos[i];
    if (photo) {
      drawCover(ctx, photo, sl.x, sl.y, sl.w, sl.h);
      applyFilter(ctx, sl.x, sl.y, sl.w, sl.h, s.filter);
    } else {
      ctx.fillStyle = fr.empty;
      ctx.fillRect(sl.x, sl.y, sl.w, sl.h);
      if (guides) {
        ctx.fillStyle = fr.sub;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `bold 120px ${FONT}`;
        ctx.fillText(String(i + 1), sl.x + sl.w / 2, sl.y + sl.h / 2 - 30);
        ctx.font = `40px ${FONT}`;
        ctx.fillText("탭해서 사진 넣기", sl.x + sl.w / 2, sl.y + sl.h / 2 + 70);
      }
    }
    if (guides && i === s.selected) {
      ctx.save();
      ctx.strokeStyle = "#FF5A7A";
      ctx.lineWidth = 12;
      ctx.setLineDash([36, 20]);
      ctx.strokeRect(sl.x + 6, sl.y + 6, sl.w - 12, sl.h - 12);
      ctx.restore();
    }
  });

  const footTop = L.H - L.F;
  const cx = L.W / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const cap = s.caption.trim();
  if (cap) {
    ctx.fillStyle = fr.text;
    let size = 84;
    ctx.font = `bold ${size}px ${FONT}`;
    while (ctx.measureText(cap).width > L.W - L.P * 2 && size > 30) {
      size -= 4;
      ctx.font = `bold ${size}px ${FONT}`;
    }
    ctx.fillText(cap, cx, footTop + (s.showDate ? L.F * 0.42 : L.F * 0.5));
  }
  if (s.showDate) {
    ctx.fillStyle = fr.sub;
    ctx.font = `40px ${FONT}`;
    ctx.fillText(todayText(), cx, footTop + (cap ? L.F * 0.72 : L.F * 0.5));
  }
}

// dataURL → Blob (동기 처리: iPad 공유 시트의 사용자 제스처 유지용)
function dataURLToBlob(dataURL) {
  const [head, b64] = dataURL.split(",");
  const mime = head.match(/:(.*?);/)[1];
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("이미지를 읽을 수 없어요"));
    };
    img.src = url;
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ===== 스타일 (색 직접 지정) =====
const S = {
  page: {
    minHeight: "100vh",
    background: "#FFF7F2",
    color: "#2B2B2B",
    fontFamily: FONT,
    padding: "20px 20px 40px",
    boxSizing: "border-box",
    WebkitTapHighlightColor: "transparent",
  },
  title: { margin: "0 0 4px", fontSize: 26, letterSpacing: -0.5, color: "#2B2B2B" },
  subtitle: { margin: "0 0 16px", fontSize: 14, color: "#8A7F7A" },
  stage: {
    background: "#F3E8E2",
    border: "1px solid #EADCD6",
    borderRadius: 18,
    padding: 18,
    display: "flex",
    justifyContent: "center",
    alignItems: "flex-start",
  },
  canvas: {
    display: "block",
    maxWidth: "100%",
    width: "auto",
    height: "auto",
    boxShadow: "0 10px 30px rgba(60,30,20,0.18)",
    background: "#FFFFFF",
    touchAction: "manipulation",
  },
  card: {
    background: "#FFFFFF",
    border: "1px solid #EADCD6",
    borderRadius: 16,
    padding: 16,
  },
  cardTitle: {
    margin: "0 0 12px",
    fontSize: 16,
    fontWeight: "bold",
    color: "#2B2B2B",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  small: { fontWeight: "normal", color: "#8A7F7A", fontSize: 12 },
  row: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 },
  label: { display: "block", fontSize: 13, color: "#6E625D", margin: "14px 0 6px" },
  cameraBox: {
    position: "relative",
    background: "#111111",
    borderRadius: 12,
    overflow: "hidden",
    aspectRatio: "4 / 3",
  },
  video: { width: "100%", height: "100%", objectFit: "cover", display: "block" },
  overlayCenter: {
    position: "absolute",
    inset: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    pointerEvents: "none",
  },
  countdown: { fontSize: 120, fontWeight: "bold", color: "#FFFFFF", textShadow: "0 4px 20px rgba(0,0,0,0.6)" },
  badge: {
    position: "absolute",
    top: 10,
    left: 10,
    background: "#FF5A7A",
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "bold",
    padding: "4px 10px",
    borderRadius: 999,
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    fontFamily: FONT,
    fontSize: 16, // 16px 이상이어야 iPad에서 자동 확대 안 됨
    padding: "12px 12px",
    border: "1px solid #E2D3CC",
    borderRadius: 10,
    background: "#FFFFFF",
    color: "#2B2B2B",
    outline: "none",
  },
  toast: {
    position: "fixed",
    left: "50%",
    bottom: 28,
    transform: "translateX(-50%)",
    background: "#2B2B2B",
    color: "#FFFFFF",
    padding: "12px 20px",
    borderRadius: 999,
    fontSize: 15,
    zIndex: 50,
  },
  modalBack: {
    position: "fixed",
    inset: 0,
    background: "rgba(20,10,5,0.72)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    zIndex: 40,
  },
  modal: {
    background: "#FFFFFF",
    borderRadius: 20,
    padding: 20,
    maxWidth: 560,
    width: "100%",
    maxHeight: "92vh",
    display: "flex",
    flexDirection: "column",
    gap: 12,
    boxSizing: "border-box",
  },
  resultImg: {
    display: "block",
    maxWidth: "100%",
    maxHeight: "58vh",
    margin: "0 auto",
    objectFit: "contain",
    boxShadow: "0 6px 20px rgba(60,30,20,0.2)",
    WebkitTouchCallout: "default",
  },
};

function btn(kind = "default", extra = {}) {
  const base = {
    fontFamily: FONT,
    fontSize: 15,
    minHeight: 48,
    padding: "10px 14px",
    borderRadius: 12,
    border: "1px solid #E2D3CC",
    background: "#FFFFFF",
    color: "#2B2B2B",
    cursor: "pointer",
    flex: 1,
    touchAction: "manipulation",
  };
  const kinds = {
    default: {},
    primary: { background: "#FF5A7A", borderColor: "#FF5A7A", color: "#FFFFFF", fontWeight: "bold" },
    dark: { background: "#2B2B2B", borderColor: "#2B2B2B", color: "#FFFFFF" },
    on: { background: "#2B2B2B", borderColor: "#2B2B2B", color: "#FFFFFF" },
  };
  return { ...base, ...kinds[kind], ...extra };
}
const disabledStyle = { opacity: 0.45, cursor: "not-allowed" };

// ===== 컴포넌트 =====
export default function FourCut() {
  const [layout, setLayout] = useState("strip");
  const [frame, setFrame] = useState(0);
  const [filter, setFilter] = useState("none");
  const [caption, setCaption] = useState("LIFE FOUR CUTS");
  const [showDate, setShowDate] = useState(true);
  const [photos, setPhotos] = useState([null, null, null, null]);
  const [selected, setSelected] = useState(0);

  const [camOn, setCamOn] = useState(false);
  const [facing, setFacing] = useState("user");
  const [timer, setTimer] = useState(5);
  const [shooting, setShooting] = useState(false);
  const [count, setCount] = useState(0);
  const [badge, setBadge] = useState("");
  const [flash, setFlash] = useState(false);

  const [toastMsg, setToastMsg] = useState("");
  const [result, setResult] = useState(null); // { url, file }
  const [wide, setWide] = useState(typeof window !== "undefined" ? window.innerWidth >= 900 : true);

  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileOneRef = useRef(null);
  const fileManyRef = useRef(null);
  const cancelRef = useRef(0);
  const toastTimer = useRef(null);

  const snapshot = { layout, frame, filter, caption, showDate, photos, selected };

  // 화면 방향/크기
  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= 900);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // 미리보기 다시 그리기
  useEffect(() => {
    if (canvasRef.current) drawStrip(canvasRef.current, snapshot, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, frame, filter, caption, showDate, photos, selected]);

  const toast = useCallback((msg) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(""), 2200);
  }, []);

  // ===== 카메라 =====
  const stopCamera = useCallback(() => {
    if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamOn(false);
  }, []);

  const startCamera = useCallback(
    async (mode = facing) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        toast("이 환경에서는 카메라를 쓸 수 없어요");
        return;
      }
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: mode, width: { ideal: 1920 }, height: { ideal: 1440 } },
          audio: false,
        });
        streamRef.current = s;
        const v = videoRef.current;
        v.srcObject = s;
        await v.play();
        setCamOn(true);
      } catch (err) {
        streamRef.current = null;
        setCamOn(false);
        toast(err?.name === "NotAllowedError" ? "카메라 권한이 거부됐어요" : "카메라를 켤 수 없어요");
      }
    },
    [facing, toast]
  );

  useEffect(() => () => stopCamera(), [stopCamera]);

  const flipCamera = () => {
    const next = facing === "user" ? "environment" : "user";
    setFacing(next);
    if (camOn) startCamera(next);
  };

  const capture = () => {
    const v = videoRef.current;
    const w = v.videoWidth;
    const h = v.videoHeight;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (facing === "user") {
      // 전면 카메라는 화면에 보이는 대로(거울 모드) 저장
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(v, 0, 0, w, h);
    return c;
  };

  const shoot = async (indices) => {
    if (!camOn || shooting) return;
    setShooting(true);
    const token = ++cancelRef.current;
    try {
      for (let n = 0; n < indices.length; n++) {
        const idx = indices[n];
        setSelected(idx);
        setBadge(indices.length > 1 ? `${n + 1} / ${indices.length}컷` : `${idx + 1}번 칸`);
        for (let t = timer; t > 0; t--) {
          setCount(t);
          await sleep(1000);
          if (token !== cancelRef.current) return;
        }
        setCount(0);
        const shot = capture();
        setPhotos((p) => p.map((x, i) => (i === idx ? shot : x)));
        setFlash(true);
        setTimeout(() => setFlash(false), 60);
        if (n < indices.length - 1) await sleep(700);
      }
      toast(indices.length > 1 ? "4컷 촬영 완료!" : "촬영 완료!");
    } finally {
      setCount(0);
      setBadge("");
      setShooting(false);
    }
  };

  // ===== 사진 =====
  const setPhoto = (i, img) => setPhotos((p) => p.map((x, k) => (k === i ? img : x)));

  const nextEmpty = (arr, from) => {
    for (let k = 1; k <= 4; k++) {
      const n = (from + k) % 4;
      if (!arr[n]) return n;
    }
    return from;
  };

  const onFileOne = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    try {
      const img = await loadImage(f);
      const next = photos.map((x, k) => (k === selected ? img : x));
      setPhotos(next);
      setSelected(nextEmpty(next, selected));
    } catch (err) {
      toast(err.message);
    }
  };

  const onFileMany = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    const results = await Promise.allSettled(files.slice(0, 4).map(loadImage));
    const imgs = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
    setPhotos((p) => {
      const targets = [];
      for (let i = 0; i < 4; i++) if (!p[i]) targets.push(i);
      for (let i = 0; targets.length < imgs.length && i < 4; i++) if (!targets.includes(i)) targets.push(i);
      const next = [...p];
      imgs.forEach((img, k) => (next[targets[k]] = img));
      return next;
    });
    if (imgs.length < Math.min(files.length, 4)) toast("일부 사진을 불러오지 못했어요");
    else if (files.length > 4) toast("4장까지만 넣었어요");
  };

  const clearAll = () => {
    if (!photos.some(Boolean)) return;
    if (!window.confirm("모든 사진을 지울까요?")) return;
    setPhotos([null, null, null, null]);
    setSelected(0);
  };

  // 미리보기 탭 → 칸 선택
  const onCanvasClick = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const L = getLayout(layout);
    const k = L.W / rect.width;
    const px = (e.clientX - rect.left) * k;
    const py = (e.clientY - rect.top) * k;
    const i = L.slots.findIndex((s) => px >= s.x && px <= s.x + s.w && py >= s.y && py <= s.y + s.h);
    if (i < 0) return;
    setSelected(i);
    if (!camOn && !photos[i]) fileOneRef.current?.click();
  };

  // ===== 저장 =====
  const save = async () => {
    const filled = photos.filter(Boolean).length;
    if (filled === 0) {
      toast("사진을 먼저 넣어주세요");
      return;
    }
    if (filled < 4 && !window.confirm(`빈 칸이 ${4 - filled}개 있어요. 그래도 저장할까요?`)) return;

    const out = document.createElement("canvas");
    drawStrip(out, snapshot, false);
    const dataURL = out.toDataURL("image/png");
    const blob = dataURLToBlob(dataURL);
    const name = fileName();
    let file = null;
    try {
      file = new File([blob], name, { type: "image/png" });
    } catch (_) {
      file = null;
    }
    setResult({ url: dataURL, file, blob, name });
  };

  const canShareFile = (file) => {
    try {
      return !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
    } catch (_) {
      return false;
    }
  };

  const shareResult = async () => {
    if (!result) return;
    try {
      await navigator.share({ files: [result.file], title: "네컷 사진" });
    } catch (err) {
      if (err?.name !== "AbortError") toast("공유에 실패했어요. 이미지를 길게 눌러 저장해보세요");
    }
  };

  const downloadResult = () => {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = result.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  // ===== 렌더 =====
  const filledCount = photos.filter(Boolean).length;
  const camDisabled = !camOn || shooting;

  const preview = (
    <div style={S.stage}>
      <canvas
        ref={canvasRef}
        onClick={onCanvasClick}
        style={{ ...S.canvas, maxHeight: wide ? "calc(100vh - 140px)" : "70vh" }}
      />
    </div>
  );

  const controls = (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* 카메라 */}
      <div style={S.card}>
        <div style={S.cardTitle}>
          카메라 <span style={S.small}>{camOn ? (facing === "user" ? "전면" : "후면") : "꺼짐"}</span>
        </div>
        <div style={S.cameraBox}>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            style={{ ...S.video, transform: facing === "user" ? "scaleX(-1)" : "none" }}
          />
          {!camOn && (
            <div style={{ ...S.overlayCenter, color: "#BBBBBB", fontSize: 14, textAlign: "center", padding: 20 }}>
              카메라 켜기를 누르면
              <br />
              여기에 화면이 보여요
            </div>
          )}
          {badge && <div style={S.badge}>{badge}</div>}
          {count > 0 && (
            <div style={S.overlayCenter}>
              <span style={S.countdown}>{count}</span>
            </div>
          )}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "#FFFFFF",
              pointerEvents: "none",
              opacity: flash ? 1 : 0,
              transition: flash ? "none" : "opacity 0.35s ease-out",
            }}
          />
        </div>
        <div style={S.row}>
          <button
            style={btn("dark", shooting ? disabledStyle : {})}
            disabled={shooting}
            onClick={() => (camOn ? stopCamera() : startCamera())}
          >
            {camOn ? "카메라 끄기" : "카메라 켜기"}
          </button>
          <button style={btn("default", shooting ? disabledStyle : {})} disabled={shooting} onClick={flipCamera}>
            전면/후면 전환
          </button>
        </div>
        <div style={S.row}>
          {[3, 5, 10].map((t) => (
            <button key={t} style={btn(timer === t ? "on" : "default")} onClick={() => setTimer(t)}>
              {t}초
            </button>
          ))}
        </div>
        <div style={S.row}>
          <button
            style={btn("primary", camDisabled ? disabledStyle : {})}
            disabled={camDisabled}
            onClick={() => shoot([0, 1, 2, 3])}
          >
            4컷 연속 촬영
          </button>
          <button
            style={btn("default", camDisabled ? disabledStyle : {})}
            disabled={camDisabled}
            onClick={() => shoot([selected])}
          >
            선택 칸만 촬영
          </button>
        </div>
        {shooting && (
          <div style={S.row}>
            <button
              style={btn()}
              onClick={() => {
                cancelRef.current++;
                toast("촬영을 취소했어요");
              }}
            >
              촬영 취소
            </button>
          </div>
        )}
      </div>

      {/* 사진 */}
      <div style={S.card}>
        <div style={S.cardTitle}>
          사진 <span style={S.small}>사진 앱 · 파일에서 선택</span>
        </div>
        <div style={{ fontSize: 14, color: "#6E625D" }}>
          선택한 칸: <b style={{ color: "#FF5A7A" }}>{selected + 1}번</b> · 채운 칸 {filledCount} / 4
        </div>
        <div style={S.row}>
          <button style={btn()} onClick={() => fileManyRef.current?.click()}>
            여러 장 올리기
          </button>
          <button style={btn()} onClick={() => fileOneRef.current?.click()}>
            선택 칸에 올리기
          </button>
        </div>
        <div style={S.row}>
          <button style={btn()} onClick={() => setPhoto(selected, null)}>
            선택 칸 지우기
          </button>
          <button style={btn()} onClick={clearAll}>
            전체 지우기
          </button>
        </div>
        <input ref={fileManyRef} type="file" accept="image/*" multiple hidden onChange={onFileMany} />
        <input ref={fileOneRef} type="file" accept="image/*" hidden onChange={onFileOne} />
      </div>

      {/* 꾸미기 */}
      <div style={S.card}>
        <div style={S.cardTitle}>꾸미기</div>

        <span style={{ ...S.label, marginTop: 0 }}>레이아웃</span>
        <div style={{ ...S.row, marginTop: 0 }}>
          <button style={btn(layout === "strip" ? "on" : "default")} onClick={() => setLayout("strip")}>
            세로 1×4
          </button>
          <button style={btn(layout === "grid" ? "on" : "default")} onClick={() => setLayout("grid")}>
            격자 2×2
          </button>
        </div>

        <span style={S.label}>프레임 색</span>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
          {FRAMES.map((f, i) => (
            <button
              key={f.name}
              title={f.name}
              aria-label={f.name}
              onClick={() => setFrame(i)}
              style={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                padding: 0,
                background: f.bg,
                border: `2px solid ${i === frame ? "#FF5A7A" : "#E2D3CC"}`,
                boxShadow: i === frame ? "0 0 0 3px #FFD3DD" : "none",
                cursor: "pointer",
              }}
            />
          ))}
        </div>

        <span style={S.label}>필터</span>
        <div style={{ ...S.row, marginTop: 0 }}>
          {FILTERS.map((f) => (
            <button key={f.id} style={btn(filter === f.id ? "on" : "default")} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>

        <span style={S.label}>문구</span>
        <input
          type="text"
          maxLength={24}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          style={S.input}
        />
        <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 15, marginTop: 12 }}>
          <input
            type="checkbox"
            checked={showDate}
            onChange={(e) => setShowDate(e.target.checked)}
            style={{ width: 22, height: 22 }}
          />
          날짜 넣기
        </label>
      </div>

      <button style={btn("primary", { minHeight: 58, fontSize: 17, flex: "none" })} onClick={save}>
        PNG로 저장하기
      </button>
    </div>
  );

  return (
    <div style={S.page}>
      <h1 style={S.title}>📸 네컷 사진관</h1>
      <p style={S.subtitle}>카메라로 찍거나 사진을 올려서 네컷 사진을 만들고 PNG로 저장하세요.</p>

      {wide ? (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 380px", gap: 20, alignItems: "start" }}>
          {preview}
          {controls}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {preview}
          {controls}
        </div>
      )}

      {result && (
        <div style={S.modalBack} onClick={() => setResult(null)}>
          <div style={S.modal} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 18, fontWeight: "bold", color: "#2B2B2B" }}>완성! 🎉</div>
            <img src={result.url} alt="네컷 사진 결과" style={S.resultImg} />
            <div style={{ fontSize: 13, color: "#8A7F7A", textAlign: "center" }}>
              이미지를 길게 누르면 ‘사진 앱에 저장’할 수도 있어요
            </div>
            <div style={{ ...S.row, marginTop: 0 }}>
              {canShareFile(result.file) && (
                <button style={btn("primary")} onClick={shareResult}>
                  공유 · 사진 앱에 저장
                </button>
              )}
              <button style={btn("dark")} onClick={downloadResult}>
                PNG 다운로드
              </button>
            </div>
            <button style={btn("default", { flex: "none" })} onClick={() => setResult(null)}>
              닫기
            </button>
          </div>
        </div>
      )}

      {toastMsg && <div style={S.toast}>{toastMsg}</div>}
    </div>
  );
}
