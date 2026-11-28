import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import StudentAppLayout from "../components/StudentAppLayout";
import { API_URL, apiRequest } from "../services/api";
import koalaListen from "../assets/koala/listen.webp";
import koalaCelebrate from "../assets/koala/celebrate.webp";
import "./VideoLibraryPage.css";

export type VocabNoteItem = {
  word: string;
  pinyin: string;
  meaning_vi: string;
  note?: string;
};

export type VideoSegment = {
  index: number;
  start_sec: number;
  end_sec: number;
  speaker: string;
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
  highlight?: string;
  notes?: VocabNoteItem[];
};

export type VideoLesson = {
  id: string;
  title_vi: string;
  summary_vi: string;
  level: string;
  topic: string;
  category: string;
  duration_label: string;
  stored_filename: string | null;
  original_filename?: string;
  ai_source?: string;
  created_at: string;
  segments: VideoSegment[];
  vocabulary_notes?: VocabNoteItem[];
};

function formatTime(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = String(s % 60).padStart(2, "0");
  return `${m}:${rem}`;
}

function normalizeChinese(str: string) {
  return str.replace(/[\s，。！？、,.!?;；:："'“”‘’（）()]/g, "").toLowerCase();
}

function renderHighlightedHanzi(hanzi: string, highlight?: string) {
  if (!highlight || !hanzi.includes(highlight)) return hanzi;
  const idx = hanzi.indexOf(highlight);
  return (
    <>
      {hanzi.slice(0, idx)}
      <em className="vl-hanzi-highlight">{highlight}</em>
      {hanzi.slice(idx + highlight.length)}
    </>
  );
}

export default function VideoLibraryPage() {
  const [videos, setVideos] = useState<VideoLesson[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Upload state (supports selecting 1 or 2+ videos at once)
  const [showUpload, setShowUpload] = useState(false);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [customTitle, setCustomTitle] = useState("");
  const [customTopic, setCustomTopic] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState("");

  // Player controls matching the reference design
  const [activeIndex, setActiveIndex] = useState(0);
  const [showTranslation, setShowTranslation] = useState(true);
  const [showPinyin, setShowPinyin] = useState(true);
  const [showTranscript, setShowTranscript] = useState(true);
  const [hideVideo, setHideVideo] = useState(false);
  const [typingMode, setTypingMode] = useState(false);
  const [typingInput, setTypingInput] = useState("");
  const [autoPause, setAutoPause] = useState(false);
  const [loopSentence, setLoopSentence] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(60);

  // Transcript editor state so user can tweak AI translations if needed
  const [editingTranscript, setEditingTranscript] = useState(false);
  const [draftSegments, setDraftSegments] = useState<VideoSegment[]>([]);
  const [savingSegments, setSavingSegments] = useState(false);
  const [showNotesPanel, setShowNotesPanel] = useState(true);
  const [newNoteWord, setNewNoteWord] = useState("");
  const [newNotePinyin, setNewNotePinyin] = useState("");
  const [newNoteMeaning, setNewNoteMeaning] = useState("");
  const [newNoteHint, setNewNoteHint] = useState("");
  const [addingNote, setAddingNote] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const simTimerRef = useRef<number | null>(null);
  const transcriptListRef = useRef<HTMLDivElement | null>(null);
  const transcriptCardRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  const loadVideos = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = (await apiRequest("/videos")) as VideoLesson[];
      const list = Array.isArray(res) ? res : [];
      setVideos(list);
      setSelectedId((prev) => (prev && list.some((v) => v.id === prev) ? prev : list[0]?.id ?? null));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải thư viện video.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVideos();
  }, [loadVideos]);

  const currentVideo = useMemo(
    () => videos.find((v) => v.id === selectedId) ?? videos[0] ?? null,
    [videos, selectedId]
  );

  const segments = currentVideo?.segments ?? [];
  const activeSegment = segments[activeIndex] ?? segments[0] ?? null;
  const hasRealVideo = Boolean(currentVideo?.stored_filename);
  const videoStreamUrl = hasRealVideo && currentVideo ? `${API_URL}/videos/${currentVideo.id}/stream` : "";

  function speakChinese(text: string) {
    if (!("speechSynthesis" in window) || !text) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "zh-CN";
    u.rate = 0.84;
    window.speechSynthesis.speak(u);
  }

  // Stop playback when switching video
  useEffect(() => {
    setActiveIndex(0);
    setCurrentTime(0);
    setIsPlaying(false);
    setTypingInput("");
    setEditingTranscript(false);
    if (simTimerRef.current) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
    window.speechSynthesis?.cancel();
  }, [currentVideo?.id]);

  // Simulated timeline for animated scene cards (when video is a built-in scene or audio-driven card)
  useEffect(() => {
    if (hasRealVideo || !isPlaying || !segments.length) {
      if (simTimerRef.current) {
        window.clearInterval(simTimerRef.current);
        simTimerRef.current = null;
      }
      return;
    }
    const totalDuration = Math.max(18, segments[segments.length - 1]?.end_sec || 18);
    setDuration(totalDuration);

    simTimerRef.current = window.setInterval(() => {
      setCurrentTime((prev) => {
        const next = prev + 0.25;
        const seg = segments[activeIndex];
        if (seg && next >= seg.end_sec) {
          if (loopSentence) {
            speakChinese(seg.hanzi);
            return seg.start_sec;
          }
          if (autoPause) {
            setIsPlaying(false);
            return seg.end_sec;
          }
          if (activeIndex + 1 < segments.length) {
            const nextSeg = segments[activeIndex + 1];
            setActiveIndex(activeIndex + 1);
            speakChinese(nextSeg.hanzi);
            return nextSeg.start_sec;
          }
          setIsPlaying(false);
          return 0;
        }
        return next > totalDuration ? 0 : next;
      });
    }, 250);

    return () => {
      if (simTimerRef.current) {
        window.clearInterval(simTimerRef.current);
        simTimerRef.current = null;
      }
    };
  }, [hasRealVideo, isPlaying, segments, activeIndex, loopSentence, autoPause]);

  // Real <video> timeupdate synchronization + smooth requestAnimationFrame polling
  const syncVideoTime = useCallback(() => {
    const el = videoRef.current;
    if (!el || !segments.length) return;
    const t = el.currentTime;
    setCurrentTime(t);

    // Find segment containing timestamp t; if past the last segment end, keep nearest
    let foundIdx = -1;
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i];
      const nextStart = i + 1 < segments.length ? segments[i + 1].start_sec : Math.max(s.end_sec, duration + 1);
      if (t >= s.start_sec && t < Math.max(s.end_sec, nextStart)) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx === -1 && t >= segments[segments.length - 1].start_sec) {
      foundIdx = segments.length - 1;
    }

    setActiveIndex((prevIdx) => {
      const currentSeg = segments[prevIdx];
      if (currentSeg && t >= currentSeg.end_sec - 0.08) {
        if (loopSentence) {
          el.currentTime = currentSeg.start_sec;
          void el.play();
          return prevIdx;
        }
        if (autoPause && foundIdx !== prevIdx) {
          el.pause();
          setIsPlaying(false);
          return prevIdx;
        }
      }
      return foundIdx !== -1 ? foundIdx : prevIdx;
    });
  }, [segments, duration, loopSentence, autoPause]);

  useEffect(() => {
    if (!hasRealVideo || !isPlaying) return;
    const id = window.setInterval(syncVideoTime, 120);
    return () => window.clearInterval(id);
  }, [hasRealVideo, isPlaying, syncVideoTime]);

  // Auto-scroll transcript list so the active subtitle card is always centered & visible
  useEffect(() => {
    const card = transcriptCardRefs.current[activeIndex];
    const container = transcriptListRef.current;
    if (!card || !container) return;
    const targetTop =
      card.offsetTop - container.offsetTop - container.clientHeight / 2 + card.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
  }, [activeIndex]);

  function jumpToSegment(idx: number, autoPlay = true) {
    const seg = segments[idx];
    if (!seg) return;
    setActiveIndex(idx);
    setTypingInput("");
    setCurrentTime(seg.start_sec);
    if (hasRealVideo && videoRef.current) {
      videoRef.current.currentTime = seg.start_sec;
      if (autoPlay) {
        void videoRef.current.play();
        setIsPlaying(true);
      }
    } else if (autoPlay) {
      setIsPlaying(true);
      speakChinese(seg.hanzi);
    }
  }

  function togglePlay() {
    if (hasRealVideo && videoRef.current) {
      if (videoRef.current.paused) {
        void videoRef.current.play();
        setIsPlaying(true);
      } else {
        videoRef.current.pause();
        setIsPlaying(false);
      }
    } else {
      if (!isPlaying && activeSegment) {
        speakChinese(activeSegment.hanzi);
      } else {
        window.speechSynthesis?.cancel();
      }
      setIsPlaying((p) => !p);
    }
  }

  function replayCurrentSegment() {
    jumpToSegment(activeIndex, true);
  }

  function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    setUploadFiles(files.slice(0, 4));
  }

  async function handleUploadSubmit(event: FormEvent) {
    event.preventDefault();
    if (!uploadFiles.length || uploading) return;
    setUploading(true);
    setError("");
    const token = localStorage.getItem("access_token");
    const uploadedItems: VideoLesson[] = [];

    try {
      for (let i = 0; i < uploadFiles.length; i++) {
        const file = uploadFiles[i];
        setUploadProgressText(
          `Đang tải & nhờ 小语 AI dịch video ${i + 1}/${uploadFiles.length}: ${file.name}...`
        );
        const formData = new FormData();
        formData.append("file", file);
        if (uploadFiles.length === 1 && customTitle.trim()) {
          formData.append("title_vi", customTitle.trim());
        } else if (customTitle.trim()) {
          formData.append("title_vi", `${customTitle.trim()} (#${i + 1})`);
        }
        if (customTopic.trim()) {
          formData.append("topic", customTopic.trim());
        }

        const response = await fetch(`${API_URL}/videos/upload`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          body: formData,
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.detail || `Không thể xử lý video ${file.name}`);
        }
        uploadedItems.push(data as VideoLesson);
      }

      if (uploadedItems.length) {
        setVideos((prev) => [...uploadedItems, ...prev]);
        setSelectedId(uploadedItems[0].id);
        setNotice(`Đã tải lên và dịch thành công ${uploadedItems.length} video!`);
        setShowUpload(false);
        setUploadFiles([]);
        setCustomTitle("");
        setCustomTopic("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi khi tải video lên.");
    } finally {
      setUploading(false);
      setUploadProgressText("");
    }
  }

  function startEditSegments() {
    if (!currentVideo) return;
    setDraftSegments(currentVideo.segments.map((s) => ({ ...s })));
    setEditingTranscript(true);
  }

  async function saveEditedSegments() {
    if (!currentVideo || savingSegments) return;
    setSavingSegments(true);
    try {
      const updated = (await apiRequest(`/videos/${currentVideo.id}/segments`, {
        method: "PUT",
        body: JSON.stringify({ segments: draftSegments }),
      })) as VideoLesson;
      setVideos((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
      setEditingTranscript(false);
      setNotice("Đã lưu bản chép lời.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu bản chép.");
    } finally {
      setSavingSegments(false);
    }
  }

  async function handleAddVocabNote(event: FormEvent) {
    event.preventDefault();
    if (!currentVideo || !newNoteWord.trim() || !newNoteMeaning.trim()) return;
    const existingNotes = currentVideo.vocabulary_notes ?? [];
    const nextNotes: VocabNoteItem[] = [
      {
        word: newNoteWord.trim(),
        pinyin: newNotePinyin.trim(),
        meaning_vi: newNoteMeaning.trim(),
        note: newNoteHint.trim() || `Từ mới ở Câu #${activeIndex + 1}`,
      },
      ...existingNotes,
    ];
    try {
      const updated = (await apiRequest(`/videos/${currentVideo.id}/segments`, {
        method: "PUT",
        body: JSON.stringify({
          segments: currentVideo.segments,
          vocabulary_notes: nextNotes,
        }),
      })) as VideoLesson;
      setVideos((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
      setNewNoteWord("");
      setNewNotePinyin("");
      setNewNoteMeaning("");
      setNewNoteHint("");
      setAddingNote(false);
      setNotice(`Đã lưu từ "${newNoteWord.trim()}" vào sổ ghi chú từ mới!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu ghi chú từ mới.");
    }
  }

  async function handleRemoveVocabNote(wordToRemove: string) {
    if (!currentVideo) return;
    const nextNotes = (currentVideo.vocabulary_notes ?? []).filter((n) => n.word !== wordToRemove);
    try {
      const updated = (await apiRequest(`/videos/${currentVideo.id}/segments`, {
        method: "PUT",
        body: JSON.stringify({
          segments: currentVideo.segments,
          vocabulary_notes: nextNotes,
        }),
      })) as VideoLesson;
      setVideos((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
    } catch {
      // ignore
    }
  }

  const allVocabNotes = useMemo(() => {
    if (!currentVideo) return [];
    const explicit = currentVideo.vocabulary_notes ?? [];
    if (explicit.length > 0) return explicit;
    const collected: VocabNoteItem[] = [];
    const seen = new Set<string>();
    for (const seg of currentVideo.segments) {
      for (const n of seg.notes ?? []) {
        if (n.word && !seen.has(n.word)) {
          seen.add(n.word);
          collected.push({ ...n, note: `Xuất hiện ở câu #${seg.index}` });
        }
      }
    }
    return collected;
  }, [currentVideo]);

  const typingMatches =
    activeSegment &&
    typingInput.trim().length > 0 &&
    (normalizeChinese(typingInput) === normalizeChinese(activeSegment.hanzi) ||
      normalizeChinese(typingInput) === normalizeChinese(activeSegment.pinyin));

  return (
    <StudentAppLayout>
      <main className="vl-page">
        {/* Top Library Bar & Upload Trigger */}
        <div className="vl-topbar">
          <div className="vl-video-switcher" role="tablist" aria-label="Danh sách video">
            {videos.map((v, idx) => (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={v.id === currentVideo?.id}
                className={`vl-switch-pill ${v.id === currentVideo?.id ? "active" : ""}`}
                onClick={() => setSelectedId(v.id)}
              >
                <span className="vl-pill-num">#{idx + 1}</span>
                <span>{v.title_vi}</span>
                {v.stored_filename && <small className="vl-pill-tag">Video tải lên</small>}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="vl-upload-trigger"
            onClick={() => setShowUpload((s) => !s)}
          >
            + Tải video lên & Dịch AI
          </button>
        </div>

        {notice && (
          <div className="vl-notice" role="status">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice("")}>×</button>
          </div>
        )}
        {error && (
          <div className="vl-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")}>×</button>
          </div>
        )}

        {/* Upload Drawer for 1 or 2+ Videos */}
        {showUpload && (
          <section className="vl-upload-panel" aria-label="Tải video lên để AI dịch">
            <div className="vl-upload-header">
              <div>
                <strong>Tải video tiếng Trung lên để 小语 AI tự động dịch</strong>
                <p>Bạn có thể chọn 1 hoặc 2 video (.mp4, .webm, .mov) cùng lúc. AI sẽ tự tách từng câu chữ Hán, Pinyin, nghĩa tiếng Việt và mốc thời gian.</p>
              </div>
              <button type="button" className="vl-close-btn" onClick={() => setShowUpload(false)}>✕</button>
            </div>
            <form className="vl-upload-form" onSubmit={handleUploadSubmit}>
              <div className="vl-upload-fields">
                <label className="vl-file-drop">
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    multiple
                    onChange={handleFileSelect}
                    disabled={uploading}
                  />
                  <strong>
                    {uploadFiles.length
                      ? `Đã chọn ${uploadFiles.length} video: ${uploadFiles.map((f) => f.name).join(", ")}`
                      : "Bấm để chọn 1 hoặc 2 file video (.mp4 / .webm)"}
                  </strong>
                  <small>Tối đa 60 MB mỗi video · Hỗ trợ chọn nhiều video cùng lúc</small>
                </label>
                <div className="vl-upload-inputs">
                  <input
                    type="text"
                    placeholder="Tiêu đề tiếng Việt (để trống AI tự đặt)"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    disabled={uploading}
                  />
                  <input
                    type="text"
                    placeholder="Chủ đề (ví dụ: Mua sắm, Giao tiếp...)"
                    value={customTopic}
                    onChange={(e) => setCustomTopic(e.target.value)}
                    disabled={uploading}
                  />
                </div>
              </div>
              {uploadProgressText && <p className="vl-upload-progress">{uploadProgressText}</p>}
              <div className="vl-upload-actions">
                <button type="submit" className="vl-btn-primary" disabled={!uploadFiles.length || uploading}>
                  {uploading ? "Đang phân tích bằng AI..." : "Bắt đầu tải lên & Dịch bằng AI"}
                </button>
              </div>
            </form>
          </section>
        )}

        {loading ? (
          <div className="vl-loading">Đang tải thư viện video...</div>
        ) : currentVideo ? (
          <>
            {/* Lesson Header exactly like Himi reference image */}
            <header className="vl-header">
              <div className="vl-header-title">
                <h1>{currentVideo.title_vi}</h1>
                <p>{currentVideo.summary_vi}</p>
              </div>
              <div className="vl-header-tags">
                <span className="vl-tag">{currentVideo.level}</span>
                <span className="vl-tag">{currentVideo.topic}</span>
                <span className="vl-tag">{currentVideo.category}</span>
                <span className="vl-tag">{currentVideo.duration_label}</span>
              </div>
            </header>

            {/* Two-column Workspace: Video Stage Left + Transcript Panel Right */}
            <div className={`vl-workspace ${showTranscript ? "" : "vl-workspace-single"}`}>
              <section className="vl-stage-column" aria-label="Trình phát video học tập">
                <div className="vl-player-frame">
                  {/* Top Bar inside video frame */}
                  <div className="vl-frame-topbar">
                    <div className="vl-frame-brand">
                      <span className="vl-frame-seal">小语</span>
                      <strong>Koala Chinese</strong>
                    </div>
                    <span className="vl-frame-counter">
                      Câu {Math.min(activeIndex + 1, Math.max(1, segments.length))} / {segments.length}
                    </span>
                  </div>

                  {/* Real uploaded video OR interactive dialogue card stage */}
                  {hasRealVideo ? (
                    <div className="vl-real-video-wrap">
                      <video
                        ref={videoRef}
                        src={videoStreamUrl}
                        className={`vl-real-video ${hideVideo ? "is-blurred" : ""}`}
                        onTimeUpdate={syncVideoTime}
                        onSeeked={syncVideoTime}
                        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 60)}
                        onPlay={() => setIsPlaying(true)}
                        onPause={() => setIsPlaying(false)}
                        onEnded={() => setIsPlaying(false)}
                        onClick={togglePlay}
                        playsInline
                      />
                    </div>
                  ) : (
                    <div className={`vl-scene-stage ${hideVideo ? "is-blurred" : ""}`}>
                      {activeSegment && (
                        <div className="vl-center-card">
                          <span className="vl-speaker-chip">● {activeSegment.speaker}</span>
                          <div className="vl-card-hanzi" lang="zh">
                            {renderHighlightedHanzi(activeSegment.hanzi, activeSegment.highlight)}
                          </div>
                          {showPinyin && <div className="vl-card-pinyin">{activeSegment.pinyin}</div>}
                          {showTranslation && <div className="vl-card-meaning">{activeSegment.meaning_vi}</div>}
                          <button
                            type="button"
                            className="vl-sample-audio-btn"
                            onClick={() => speakChinese(activeSegment.hanzi)}
                          >
                            🔊 Nghe câu mẫu
                          </button>
                        </div>
                      )}

                      <div className="vl-corner-avatar vl-avatar-left">
                        <img src={koalaListen} alt="Nhân vật 1" />
                      </div>
                      <div className="vl-corner-avatar vl-avatar-right is-active">
                        <img src={koalaCelebrate} alt="Nhân vật đang nói" />
                        <small>{activeSegment?.speaker || "顾客 · Khách hàng"}</small>
                      </div>
                    </div>
                  )}

                  {hideVideo && (
                    <div className="vl-blind-overlay">
                      <p>Đang bật chế độ Che video để tập trung luyện nghe</p>
                      <button type="button" onClick={() => setHideVideo(false)}>Hiện lại video</button>
                    </div>
                  )}

                  {/* Bottom Dark Video Control Bar with Segmented Timeline */}
                  <div className="vl-player-controls">
                    <div className="vl-player-controls-top">
                      <button type="button" className="vl-play-btn" onClick={togglePlay} aria-label={isPlaying ? "Tạm dừng" : "Phát"}>
                        {isPlaying ? "❚❚" : "▶"}
                      </button>
                      <span className="vl-time-display">
                        {formatTime(currentTime)} / {formatTime(duration)}
                      </span>
                      <div className="vl-controls-spacer" />
                      <button
                        type="button"
                        className="vl-speak-btn"
                        onClick={() => activeSegment && speakChinese(activeSegment.hanzi)}
                        title="Đọc câu hiện tại"
                      >
                        🔊
                      </button>
                    </div>
                    <div className="vl-segmented-bar" role="group" aria-label="Tiến độ các câu trong video">
                      {segments.map((seg, idx) => (
                        <button
                          key={seg.index}
                          type="button"
                          className={`vl-bar-segment ${idx <= activeIndex ? "is-filled" : ""}`}
                          onClick={() => jumpToSegment(idx, true)}
                          title={`Câu ${idx + 1}: ${seg.hanzi}`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Action Pills Bar & Auto-stop / Loop Toggles below player */}
                <div className="vl-action-toolbar">
                  <div className="vl-action-pills">
                    <button
                      type="button"
                      className={`vl-action-pill ${showTranslation ? "active" : ""}`}
                      onClick={() => setShowTranslation((v) => !v)}
                    >
                      <span>文A</span> Dịch
                    </button>
                    <button
                      type="button"
                      className={`vl-action-pill ${showTranscript ? "active" : ""}`}
                      onClick={() => setShowTranscript((v) => !v)}
                    >
                      <span>☰</span> Bản chép
                    </button>
                    <button type="button" className="vl-action-pill" onClick={replayCurrentSegment}>
                      <span>↻</span> Phát lại
                    </button>
                    <button
                      type="button"
                      className={`vl-action-pill ${hideVideo ? "active" : ""}`}
                      onClick={() => setHideVideo((v) => !v)}
                    >
                      <span>◡</span> Che video
                    </button>
                    <button
                      type="button"
                      className={`vl-action-pill ${typingMode ? "active" : ""}`}
                      onClick={() => setTypingMode((v) => !v)}
                    >
                      <span>✎</span> Luyện gõ
                    </button>
                    <button
                      type="button"
                      className={`vl-action-pill ${showNotesPanel ? "active" : ""}`}
                      onClick={() => setShowNotesPanel((v) => !v)}
                    >
                      <span>📌</span> Ghi chú từ mới ({allVocabNotes.length})
                    </button>
                  </div>

                  <div className="vl-switches-row">
                    <label className="vl-toggle-label">
                      <input
                        type="checkbox"
                        checked={autoPause}
                        onChange={(e) => setAutoPause(e.target.checked)}
                      />
                      <span className="vl-toggle-slider" />
                      <span>Tự động dừng</span>
                    </label>
                    <label className="vl-toggle-label">
                      <input
                        type="checkbox"
                        checked={loopSentence}
                        onChange={(e) => setLoopSentence(e.target.checked)}
                      />
                      <span className="vl-toggle-slider" />
                      <span>Lặp câu</span>
                    </label>
                  </div>
                </div>

                {/* Inline Typing Practice Box when "Luyện gõ" is toggled */}
                {typingMode && activeSegment && (
                  <div className="vl-typing-box">
                    <div className="vl-typing-head">
                      <strong>Luyện gõ câu #{activeIndex + 1}</strong>
                      <span>Gõ chữ Hán hoặc Pinyin cho câu: “{activeSegment.meaning_vi}”</span>
                    </div>
                    <div className="vl-typing-row">
                      <input
                        type="text"
                        value={typingInput}
                        onChange={(e) => setTypingInput(e.target.value)}
                        placeholder={`Gõ "${activeSegment.hanzi}" hoặc "${activeSegment.pinyin}"...`}
                      />
                      <button type="button" onClick={() => speakChinese(activeSegment.hanzi)}>🔊 Nghe lại</button>
                    </div>
                    {typingInput.trim() && (
                      <p className={typingMatches ? "vl-typing-ok" : "vl-typing-pending"}>
                        {typingMatches ? "✓ Chính xác! Bạn đã gõ khớp câu thoại." : "Đang gõ... Hãy đối chiếu với mẫu câu."}
                      </p>
                    )}
                  </div>
                )}

                {/* Vocabulary Notes Section ("SỔ GHI CHÚ TỪ MỚI TRONG VIDEO") */}
                {showNotesPanel && (
                  <section className="vl-notes-box" aria-label="Ghi chú từ vựng mới trong video">
                    <div className="vl-notes-header">
                      <div>
                        <strong>📌 SỔ GHI CHÚ TỪ MỚI ({allVocabNotes.length} từ)</strong>
                        <p>Các từ vựng quan trọng trong video được AI bóc tách sẵn & từ bạn tự ghi chú thêm.</p>
                      </div>
                      <button
                        type="button"
                        className="vl-add-note-btn"
                        onClick={() => setAddingNote((v) => !v)}
                      >
                        {addingNote ? "Đóng" : "+ Note thêm từ mới"}
                      </button>
                    </div>

                    {addingNote && (
                      <form className="vl-add-note-form" onSubmit={handleAddVocabNote}>
                        <input
                          type="text"
                          placeholder="Chữ Hán (VD: 原谅)"
                          value={newNoteWord}
                          onChange={(e) => setNewNoteWord(e.target.value)}
                          required
                        />
                        <input
                          type="text"
                          placeholder="Pinyin (VD: yuánliàng)"
                          value={newNotePinyin}
                          onChange={(e) => setNewNotePinyin(e.target.value)}
                        />
                        <input
                          type="text"
                          placeholder="Nghĩa tiếng Việt (VD: tha thứ)"
                          value={newNoteMeaning}
                          onChange={(e) => setNewNoteMeaning(e.target.value)}
                          required
                        />
                        <input
                          type="text"
                          placeholder="Ghi chú cách dùng (tùy chọn)"
                          value={newNoteHint}
                          onChange={(e) => setNewNoteHint(e.target.value)}
                        />
                        <button type="submit" className="vl-btn-primary">Lưu từ</button>
                      </form>
                    )}

                    <div className="vl-notes-grid">
                      {allVocabNotes.map((item, idx) => {
                        const inActiveSentence = activeSegment?.hanzi.includes(item.word);
                        return (
                          <article
                            key={`${item.word}-${idx}`}
                            className={`vl-note-card ${inActiveSentence ? "is-current-word" : ""}`}
                          >
                            <div className="vl-note-card-top">
                              <div>
                                <strong lang="zh">{item.word}</strong>
                                {item.pinyin && <span className="vl-note-pinyin">{item.pinyin}</span>}
                              </div>
                              <div className="vl-note-actions">
                                <button
                                  type="button"
                                  onClick={() => speakChinese(item.word)}
                                  title="Nghe phát âm từ này"
                                >
                                  🔊
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveVocabNote(item.word)}
                                  title="Xóa ghi chú"
                                >
                                  ×
                                </button>
                              </div>
                            </div>
                            <div className="vl-note-meaning">{item.meaning_vi}</div>
                            {item.note && <small className="vl-note-hint">💡 {item.note}</small>}
                          </article>
                        );
                      })}
                    </div>
                  </section>
                )}
              </section>

              {/* Right Column: Interactive Transcript ("BẢN CHÉP") */}
              {showTranscript && (
                <aside className="vl-transcript-panel" aria-label="Bản chép lời">
                  <div className="vl-transcript-header">
                    <div>
                      <strong>BẢN CHÉP</strong>
                      <span className="vl-transcript-count">
                        {Math.min(activeIndex + 1, Math.max(1, segments.length))} / {segments.length}
                      </span>
                    </div>
                    <div className="vl-transcript-toggles">
                      <button
                        type="button"
                        className={`vl-mini-toggle ${showPinyin ? "active" : ""}`}
                        onClick={() => setShowPinyin((v) => !v)}
                      >
                        👁 Pinyin
                      </button>
                      <button
                        type="button"
                        className={`vl-mini-toggle ${showTranslation ? "active" : ""}`}
                        onClick={() => setShowTranslation((v) => !v)}
                      >
                        👁 Dịch
                      </button>
                      <button
                        type="button"
                        className="vl-mini-toggle"
                        onClick={() => (editingTranscript ? setEditingTranscript(false) : startEditSegments())}
                        title="Chỉnh sửa bản dịch AI"
                      >
                        {editingTranscript ? "Đóng sửa" : "✎ Sửa"}
                      </button>
                    </div>
                  </div>

                  <div className="vl-transcript-progress">
                    <span
                      style={{
                        width: `${segments.length ? Math.round(((activeIndex + 1) / segments.length) * 100) : 0}%`,
                      }}
                    />
                  </div>

                  {editingTranscript ? (
                    <div className="vl-transcript-editor">
                      {draftSegments.map((seg, idx) => (
                        <div key={idx} className="vl-edit-card">
                          <small>Câu #{idx + 1} ({seg.start_sec}s – {seg.end_sec}s)</small>
                          <input
                            value={seg.hanzi}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftSegments((list) =>
                                list.map((item, i) => (i === idx ? { ...item, hanzi: val } : item))
                              );
                            }}
                            placeholder="Chữ Hán"
                          />
                          <input
                            value={seg.pinyin}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftSegments((list) =>
                                list.map((item, i) => (i === idx ? { ...item, pinyin: val } : item))
                              );
                            }}
                            placeholder="Pinyin"
                          />
                          <input
                            value={seg.meaning_vi}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftSegments((list) =>
                                list.map((item, i) => (i === idx ? { ...item, meaning_vi: val } : item))
                              );
                            }}
                            placeholder="Nghĩa tiếng Việt"
                          />
                        </div>
                      ))}
                      <button
                        type="button"
                        className="vl-btn-primary"
                        disabled={savingSegments}
                        onClick={() => void saveEditedSegments()}
                      >
                        {savingSegments ? "Đang lưu..." : "Lưu bản dịch"}
                      </button>
                    </div>
                  ) : (
                    <div className="vl-transcript-list" ref={transcriptListRef}>
                      {segments.map((seg, idx) => {
                        const selected = idx === activeIndex;
                        return (
                          <button
                            key={seg.index}
                            ref={(el) => {
                              transcriptCardRefs.current[idx] = el;
                            }}
                            type="button"
                            className={`vl-transcript-card ${selected ? "is-active" : ""}`}
                            onClick={() => jumpToSegment(idx, true)}
                          >
                            <div className="vl-transcript-card-top">
                              <span className="vl-transcript-num">#{idx + 1}</span>
                              <span className="vl-transcript-time">
                                {formatTime(seg.start_sec)} – {formatTime(seg.end_sec)}
                              </span>
                            </div>
                            <strong className="vl-transcript-hanzi" lang="zh">
                              {seg.hanzi}
                            </strong>
                            {showPinyin && <span className="vl-transcript-pinyin">{seg.pinyin}</span>}
                            {showTranslation && <p className="vl-transcript-meaning">{seg.meaning_vi}</p>}
                            {seg.notes && seg.notes.length > 0 && (
                              <div className="vl-seg-notes">
                                {seg.notes.map((n, nIdx) => (
                                  <span
                                    key={nIdx}
                                    className="vl-seg-note-chip"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      speakChinese(n.word);
                                    }}
                                    title="Bấm để nghe phát âm từ mới này"
                                  >
                                    <b>{n.word}</b> {n.pinyin ? `(${n.pinyin})` : ""}: {n.meaning_vi} 🔊
                                  </span>
                                ))}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </aside>
              )}
            </div>
          </>
        ) : null}
      </main>
    </StudentAppLayout>
  );
}
