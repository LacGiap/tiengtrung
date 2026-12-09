import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import StudentAppLayout from "../components/StudentAppLayout";
import { API_URL, apiRequest } from "../services/api";
import {
  addCustomYouTubeVideo,
  deleteVideoLessonLocal,
  extractYouTubeId,
  getYouTubeEmbedUrl,
  mergeWithFixedHsk1Videos,
  readDeletedVideoIds,
  restoreDeletedDefaultVideos,
  saveVideoOverride,
  type VideoLesson,
  type VideoSegment,
  type VocabNoteItem,
} from "../utils/hsk1VideoLessons";
import koalaListen from "../assets/koala/listen.webp";
import koalaCelebrate from "../assets/koala/celebrate.webp";
import { speakChineseAudio, stopChineseAudio } from "../utils/chineseTts";
import "./VideoLibraryPage.css";

export type { VocabNoteItem, VideoSegment, VideoLesson };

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
  const [searchParams] = useSearchParams();
  const [videos, setVideos] = useState<VideoLesson[]>(() => mergeWithFixedHsk1Videos([]));
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const lessonParam = Number(searchParams.get("lesson"));
    if (lessonParam >= 1 && lessonParam <= 15) {
      return `hsk1-lesson-${lessonParam}`;
    }
    return "hsk1-lesson-1";
  });
  const [filterCategory, setFilterCategory] = useState<"hsk1" | "situational" | "all">("hsk1");
  const [stageMode, setStageMode] = useState<"youtube" | "scene">("youtube");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // YouTube link editor state (supports updating any of the 15 fixed lessons or adding a new YouTube lesson)
  const [showYoutubeEditor, setShowYoutubeEditor] = useState(false);
  const [ytUrlInput, setYtUrlInput] = useState("");
  const [ytTargetMode, setYtTargetMode] = useState<"current" | "new">("current");
  const [ytNewTitle, setYtNewTitle] = useState("");
  const [ytNewSummary, setYtNewSummary] = useState("");

  // Upload state (supports selecting 1 or 2+ videos at once)
  const [showUpload, setShowUpload] = useState(false);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [customTitle, setCustomTitle] = useState("");
  const [customTopic, setCustomTopic] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState("");
  const [reanalyzing, setReanalyzing] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<"hsk1" | "situational" | null>(null);
  const categoryBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openDropdown) return;
    const onPointerDown = (e: PointerEvent) => {
      if (categoryBarRef.current && !categoryBarRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [openDropdown]);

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
  const [volume, setVolume] = useState<number>(() => {
    const saved = Number(localStorage.getItem("vl-player-volume"));
    return Number.isFinite(saved) && saved >= 0 && saved <= 100 ? saved : 85;
  });
  const [muted, setMuted] = useState(false);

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

  // Personal vocabulary decks integration (save video new words straight to chosen deck)
  const [personalDecks, setPersonalDecks] = useState<Array<{ id: number; name: string; card_count: number }>>([]);
  const [selectedDeckId, setSelectedDeckId] = useState<number | "">("");
  const [creatingDeck, setCreatingDeck] = useState(false);
  const [newDeckName, setNewDeckName] = useState("");
  const [savingToDeckKey, setSavingToDeckKey] = useState<string | null>(null);
  const [savedCardKeys, setSavedCardKeys] = useState<Record<string, boolean>>({});
  const [deckNotice, setDeckNotice] = useState("");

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
      const merged = mergeWithFixedHsk1Videos(list);
      setVideos(merged);
      setSelectedId((prev) => (prev && merged.some((v) => v.id === prev) ? prev : merged[0]?.id ?? null));
    } catch {
      const fallback = mergeWithFixedHsk1Videos([]);
      setVideos(fallback);
      setSelectedId((prev) => (prev && fallback.some((v) => v.id === prev) ? prev : fallback[0]?.id ?? null));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVideos();
  }, [loadVideos]);

  const loadPersonalDecks = useCallback(async () => {
    try {
      const list = (await apiRequest("/vocabulary-decks")) as Array<{ id: number; name: string; card_count: number }>;
      if (Array.isArray(list)) {
        setPersonalDecks(list);
        setSelectedDeckId((prev) => (prev && list.some((d) => d.id === prev) ? prev : list[0]?.id ?? ""));
      }
    } catch {
      /* optional when logged out */
    }
  }, []);

  useEffect(() => {
    void loadPersonalDecks();
  }, [loadPersonalDecks]);

  async function handleCreateQuickDeck(e: FormEvent) {
    e.preventDefault();
    if (!newDeckName.trim()) return;
    setSavingToDeckKey("__create__");
    setDeckNotice("");
    try {
      const created = (await apiRequest("/vocabulary-decks", {
        method: "POST",
        body: JSON.stringify({ name: newDeckName.trim() }),
      })) as { id: number; name: string; card_count: number };
      setPersonalDecks((prev) => [created, ...prev]);
      setSelectedDeckId(created.id);
      setNewDeckName("");
      setCreatingDeck(false);
      setDeckNotice(`✓ Đã tạo bộ thẻ "${created.name}". Bây giờ bạn có thể thêm từ mới vào bộ thẻ này!`);
    } catch (err) {
      setDeckNotice(err instanceof Error ? err.message : "Không thể tạo bộ thẻ mới.");
    } finally {
      setSavingToDeckKey(null);
    }
  }

  function findExampleForWord(word: string): string {
    const match = segments.find((s) => s.hanzi.includes(word));
    if (!match) return "";
    return [match.hanzi, match.pinyin, match.meaning_vi].filter(Boolean).join(" · ").slice(0, 950);
  }

  async function handleSaveWordToDeck(item: VocabNoteItem) {
    if (!selectedDeckId) {
      setCreatingDeck(true);
      setDeckNotice("Hãy chọn hoặc tạo nhanh một bộ thẻ trước khi lưu từ.");
      return;
    }
    const key = `${selectedDeckId}:${item.word}`;
    if (savingToDeckKey) return;
    setSavingToDeckKey(key);
    setDeckNotice("");
    try {
      await apiRequest(`/vocabulary-decks/${selectedDeckId}/cards`, {
        method: "POST",
        body: JSON.stringify({
          hanzi: item.word,
          pinyin: item.pinyin || "",
          meaning_vi: item.meaning_vi || item.note || item.word,
          group_name: (currentVideo?.title_vi || "Video AI").slice(0, 100),
          example: findExampleForWord(item.word) || item.note || "",
          word_type: "Từ vựng video",
        }),
      });
      setSavedCardKeys((prev) => ({ ...prev, [key]: true }));
      setPersonalDecks((prev) =>
        prev.map((d) => (d.id === selectedDeckId ? { ...d, card_count: d.card_count + 1 } : d))
      );
      const deckName = personalDecks.find((d) => d.id === selectedDeckId)?.name || "bộ thẻ";
      setDeckNotice(`✓ Đã lưu "${item.word}" vào bộ thẻ "${deckName}"!`);
    } catch (err) {
      setDeckNotice(err instanceof Error ? err.message : "Không thể lưu từ vào bộ thẻ.");
    } finally {
      setSavingToDeckKey(null);
    }
  }

  async function handleSaveAllWordsToDeck() {
    if (!selectedDeckId) {
      setCreatingDeck(true);
      setDeckNotice("Hãy chọn hoặc tạo nhanh một bộ thẻ trước khi lưu tất cả từ.");
      return;
    }
    const unsaved = allVocabNotes.filter((item) => !savedCardKeys[`${selectedDeckId}:${item.word}`]);
    if (!unsaved.length) {
      setDeckNotice("Tất cả từ mới trong video này đã được lưu vào bộ thẻ đã chọn.");
      return;
    }
    setSavingToDeckKey("__all__");
    setDeckNotice("");
    let added = 0;
    try {
      for (const item of unsaved) {
        await apiRequest(`/vocabulary-decks/${selectedDeckId}/cards`, {
          method: "POST",
          body: JSON.stringify({
            hanzi: item.word,
            pinyin: item.pinyin || "",
            meaning_vi: item.meaning_vi || item.note || item.word,
            group_name: (currentVideo?.title_vi || "Video AI").slice(0, 100),
            example: findExampleForWord(item.word) || item.note || "",
            word_type: "Từ vựng video",
          }),
        });
        added += 1;
        setSavedCardKeys((prev) => ({ ...prev, [`${selectedDeckId}:${item.word}`]: true }));
      }
      setPersonalDecks((prev) =>
        prev.map((d) => (d.id === selectedDeckId ? { ...d, card_count: d.card_count + added } : d))
      );
      const deckName = personalDecks.find((d) => d.id === selectedDeckId)?.name || "bộ thẻ";
      setDeckNotice(`✓ Đã lưu thành công ${added} từ mới vào bộ thẻ "${deckName}"!`);
    } catch (err) {
      setDeckNotice(err instanceof Error ? err.message : `Đã lưu ${added} từ trước khi gặp lỗi.`);
    } finally {
      setSavingToDeckKey(null);
    }
  }

  useEffect(() => {
    const lessonParam = Number(searchParams.get("lesson"));
    if (lessonParam >= 1 && lessonParam <= 15) {
      setFilterCategory("hsk1");
      setSelectedId(`hsk1-lesson-${lessonParam}`);
    }
  }, [searchParams]);

  const hsk1VideosCount = useMemo(
    () => videos.filter((v) => v.category === "15 Bài cố định" || Boolean(v.lesson_number)).length,
    [videos]
  );

  const situationalVideosCount = useMemo(
    () => videos.filter((v) => v.category !== "15 Bài cố định" && !v.lesson_number).length,
    [videos]
  );

  const filteredVideos = useMemo(() => {
    if (filterCategory === "hsk1") {
      return videos.filter((v) => v.category === "15 Bài cố định" || Boolean(v.lesson_number));
    }
    if (filterCategory === "situational") {
      return videos.filter((v) => v.category !== "15 Bài cố định" && !v.lesson_number);
    }
    return videos;
  }, [videos, filterCategory]);

  const currentVideo = useMemo(
    () =>
      videos.find((v) => v.id === selectedId) ??
      filteredVideos[0] ??
      videos[0] ??
      null,
    [videos, filteredVideos, selectedId]
  );

  const segments = currentVideo?.segments ?? [];
  const activeSegment = segments[activeIndex] ?? segments[0] ?? null;
  const hasRealVideo = Boolean(currentVideo?.stored_filename);
  const youtubeEmbedUrl = getYouTubeEmbedUrl(currentVideo?.youtube_url);
  const hasYoutubeVideo = Boolean(youtubeEmbedUrl);
  const videoStreamUrl = hasRealVideo && currentVideo ? `${API_URL}/videos/${currentVideo.id}/stream` : "";

  const effectiveVolume = muted ? 0 : volume / 100;

  const updateVolume = useCallback((nextVal: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVal)));
    setVolume(clamped);
    if (clamped > 0) setMuted(false);
    localStorage.setItem("vl-player-volume", String(clamped));
    if (videoRef.current) {
      videoRef.current.volume = clamped / 100;
      videoRef.current.muted = clamped === 0;
    }
  }, []);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = effectiveVolume;
      videoRef.current.muted = muted || volume === 0;
    }
  }, [effectiveVolume, muted, volume, selectedId]);

  function speakChinese(text: string) {
    if (!text || effectiveVolume <= 0) return;
    speakChineseAudio(text, { rate: 0.86, volume: effectiveVolume });
  }

  // Stop playback when switching video
  useEffect(() => {
    setActiveIndex(0);
    setCurrentTime(0);
    setIsPlaying(false);
    setTypingInput("");
    setEditingTranscript(false);
    setError("");
    stopChineseAudio();
    if (simTimerRef.current) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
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
        stopChineseAudio();
      }
      setIsPlaying((p) => !p);
    }
  }

  function replayCurrentSegment() {
    jumpToSegment(activeIndex, true);
  }

  async function handleReanalyzeVideo() {
    if (!currentVideo?.stored_filename || reanalyzing) return;
    setReanalyzing(true);
    setError("");
    try {
      const updated = (await apiRequest(`/videos/${currentVideo.id}/reanalyze`, {
        method: "POST",
      })) as VideoLesson;
      setVideos((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
      setActiveIndex(0);
      setEditingTranscript(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI chưa thể phân tích lại video này.");
    } finally {
      setReanalyzing(false);
    }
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
    saveVideoOverride(currentVideo.id, { segments: draftSegments });
    setVideos((prev) =>
      prev.map((v) => (v.id === currentVideo.id ? { ...v, segments: draftSegments } : v))
    );
    try {
      const updated = (await apiRequest(`/videos/${currentVideo.id}/segments`, {
        method: "PUT",
        body: JSON.stringify({
          title_vi: currentVideo.title_vi,
          summary_vi: currentVideo.summary_vi,
          youtube_url: currentVideo.youtube_url,
          segments: draftSegments,
        }),
      })) as VideoLesson;
      setVideos((prev) => prev.map((v) => (v.id === updated.id ? { ...v, ...updated } : v)));
    } catch {
      // localStorage override already saved
    } finally {
      setEditingTranscript(false);
      setNotice("Đã lưu bản chép lời.");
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
    saveVideoOverride(currentVideo.id, { vocabulary_notes: nextNotes });
    setVideos((prev) =>
      prev.map((v) => (v.id === currentVideo.id ? { ...v, vocabulary_notes: nextNotes } : v))
    );
    setNewNoteWord("");
    setNewNotePinyin("");
    setNewNoteMeaning("");
    setNewNoteHint("");
    setAddingNote(false);
    setNotice(`Đã lưu từ "${newNoteWord.trim()}" vào sổ ghi chú từ mới!`);

    try {
      await apiRequest(`/videos/${currentVideo.id}/segments`, {
        method: "PUT",
        body: JSON.stringify({
          title_vi: currentVideo.title_vi,
          segments: currentVideo.segments,
          vocabulary_notes: nextNotes,
        }),
      });
    } catch {
      // persisted in localStorage
    }
  }

  async function handleRemoveVocabNote(wordToRemove: string) {
    if (!currentVideo) return;
    const nextNotes = (currentVideo.vocabulary_notes ?? []).filter((n) => n.word !== wordToRemove);
    saveVideoOverride(currentVideo.id, { vocabulary_notes: nextNotes });
    setVideos((prev) =>
      prev.map((v) => (v.id === currentVideo.id ? { ...v, vocabulary_notes: nextNotes } : v))
    );
    try {
      await apiRequest(`/videos/${currentVideo.id}/segments`, {
        method: "PUT",
        body: JSON.stringify({
          segments: currentVideo.segments,
          vocabulary_notes: nextNotes,
        }),
      });
    } catch {
      // ignore
    }
  }

  function openYouTubeEditor(mode: "current" | "new" = "current") {
    setYtTargetMode(mode);
    setYtUrlInput(mode === "current" ? currentVideo?.youtube_url || "" : "");
    setYtNewTitle("");
    setYtNewSummary("");
    setShowYoutubeEditor(true);
    setShowUpload(false);
  }

  async function handleDeleteVideo(targetVideo: VideoLesson) {
    if (!targetVideo) return;
    const confirmed = window.confirm(
      `Bạn có chắc muốn xóa bài video "${targetVideo.title_vi}" không?`
    );
    if (!confirmed) return;

    deleteVideoLessonLocal(targetVideo.id);
    setVideos((prev) => {
      const remaining = prev.filter((v) => v.id !== targetVideo.id);
      if (selectedId === targetVideo.id) {
        setSelectedId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
    setNotice(`Đã xóa bài "${targetVideo.title_vi}".`);

    try {
      await apiRequest(`/videos/${targetVideo.id}`, { method: "DELETE" });
    } catch {
      // already deleted locally
    }
  }

  async function handleRestoreDefaultVideos() {
    restoreDeletedDefaultVideos();
    await loadVideos();
    setNotice("Đã khôi phục đầy đủ danh sách 15 bài video HSK 1 mặc định!");
  }

  async function handleSaveYouTubeLink(event: FormEvent) {
    event.preventDefault();
    const ytId = extractYouTubeId(ytUrlInput);
    if (!ytId) {
      setError("Link YouTube không hợp lệ. Hãy dán link dạng https://www.youtube.com/watch?v=... hoặc https://youtu.be/...");
      return;
    }
    const normalizedUrl = `https://www.youtube.com/watch?v=${ytId}`;
    setError("");

    if (ytTargetMode === "new") {
      const newVideo: VideoLesson = {
        id: `yt-custom-${Date.now()}`,
        title_vi: ytNewTitle.trim() || "Bài giảng tiếng Trung YouTube",
        summary_vi: ytNewSummary.trim() || "Video bài học tiếng Trung từ YouTube kèm bản chép lời tương tác.",
        level: "HSK 1",
        topic: "Bài giảng YouTube",
        category: "15 Bài cố định",
        duration_label: "YouTube",
        stored_filename: null,
        youtube_url: normalizedUrl,
        created_at: new Date().toISOString(),
        segments: currentVideo?.segments?.length
          ? currentVideo.segments
          : [
              {
                index: 1,
                start_sec: 0,
                end_sec: 6,
                speaker: "老师 · Giáo viên",
                hanzi: "大家好，欢迎来到今天的汉语课！",
                pinyin: "dàjiā hǎo, huānyíng láidào jīntiān de Hànyǔ kè!",
                meaning_vi: "Chào mọi người, chào mừng đến với buổi học tiếng Trung hôm nay!",
                highlight: "汉语课",
              },
            ],
      };
      addCustomYouTubeVideo(newVideo);
      setVideos((prev) => [newVideo, ...prev]);
      setSelectedId(newVideo.id);
      setStageMode("youtube");
      setShowYoutubeEditor(false);
      setNotice(`Đã thêm bài học YouTube "${newVideo.title_vi}"!`);
      return;
    }

    if (!currentVideo) return;
    saveVideoOverride(currentVideo.id, { youtube_url: normalizedUrl });
    setVideos((prev) =>
      prev.map((v) => (v.id === currentVideo.id ? { ...v, youtube_url: normalizedUrl } : v))
    );
    setStageMode("youtube");
    setShowYoutubeEditor(false);
    setNotice(`Đã cập nhật link YouTube cho "${currentVideo.title_vi}"!`);

    try {
      await apiRequest(`/videos/${currentVideo.id}/segments`, {
        method: "PUT",
        body: JSON.stringify({
          title_vi: currentVideo.title_vi,
          summary_vi: currentVideo.summary_vi,
          youtube_url: normalizedUrl,
          segments: currentVideo.segments,
        }),
      });
    } catch {
      // already saved locally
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
        {/* Compact Hover & Tap Dropdown Bar: 15 Fixed HSK 1 Lessons & Situational Videos */}
        <div className="vl-category-bar" ref={categoryBarRef}>
          <div className="vl-category-tabs" role="menubar" aria-label="Chọn bài học video">
            {/* Dropdown 1: 15 Fixed HSK 1 Lessons */}
            <div className={`vl-dropdown-group ${openDropdown === "hsk1" ? "is-open" : ""}`}>
              <button
                type="button"
                className={`vl-cat-tab ${
                  currentVideo?.category === "15 Bài cố định" || Boolean(currentVideo?.lesson_number)
                    ? "active"
                    : ""
                }`}
                aria-expanded={openDropdown === "hsk1"}
                onClick={() => {
                  setFilterCategory("hsk1");
                  setOpenDropdown((prev) => (prev === "hsk1" ? null : "hsk1"));
                }}
              >
                <span>📺 15 Bài cố định HSK 1 ({hsk1VideosCount})</span>
                <span className="vl-caret">▾</span>
              </button>
              <div className="vl-dropdown-menu" role="menu" aria-label="Danh sách 15 bài cố định HSK 1">
                <div className="vl-dropdown-head">
                  <span>Chọn bài giảng HSK 1 (Bài 1 – Bài 15)</span>
                  {readDeletedVideoIds().length > 0 && (
                    <button
                      type="button"
                      className="vl-restore-btn"
                      onClick={() => void handleRestoreDefaultVideos()}
                    >
                      ↺ Khôi phục bài đã xóa
                    </button>
                  )}
                </div>
                <div className="vl-dropdown-list">
                  {videos
                    .filter((v) => v.category === "15 Bài cố định" || Boolean(v.lesson_number))
                    .map((v, idx) => (
                      <div
                        key={v.id}
                        className={`vl-dropdown-item ${v.id === currentVideo?.id ? "active" : ""}`}
                      >
                        <button
                          type="button"
                          role="menuitem"
                          className="vl-dropdown-select-btn"
                          onClick={(e) => {
                            setFilterCategory("hsk1");
                            setSelectedId(v.id);
                            setOpenDropdown(null);
                            (e.currentTarget as HTMLButtonElement).blur();
                          }}
                        >
                          <span className="vl-drop-badge">
                            {v.lesson_number ? `Bài ${v.lesson_number}` : `#${idx + 1}`}
                          </span>
                          <span className="vl-drop-title">
                            {v.title_vi.replace(/^Bài \d+\s*·\s*/, "")}
                          </span>
                          {v.youtube_url && <small className="vl-pill-tag vl-pill-yt">YouTube</small>}
                        </button>
                        <button
                          type="button"
                          className="vl-drop-del-btn"
                          title={`Xóa bài ${v.title_vi}`}
                          aria-label={`Xóa bài ${v.title_vi}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteVideo(v);
                          }}
                        >
                          🗑️
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            </div>

            {/* Dropdown 2: Situational & Uploaded Videos */}
            <div className={`vl-dropdown-group ${openDropdown === "situational" ? "is-open" : ""}`}>
              <button
                type="button"
                className={`vl-cat-tab ${
                  currentVideo &&
                  currentVideo.category !== "15 Bài cố định" &&
                  !currentVideo.lesson_number
                    ? "active"
                    : ""
                }`}
                aria-expanded={openDropdown === "situational"}
                onClick={() => {
                  setFilterCategory("situational");
                  setOpenDropdown((prev) => (prev === "situational" ? null : "situational"));
                }}
              >
                <span>🎬 Tình huống & Tải lên ({situationalVideosCount})</span>
                <span className="vl-caret">▾</span>
              </button>
              <div className="vl-dropdown-menu vl-dropdown-narrow" role="menu" aria-label="Danh sách video tình huống">
                <div className="vl-dropdown-head">
                  <span>Video tình huống & AI dịch</span>
                  <button
                    type="button"
                    className="vl-dropdown-close-btn"
                    onClick={() => setOpenDropdown(null)}
                    aria-label="Đóng danh sách"
                  >
                    ✕
                  </button>
                </div>
                <div className="vl-dropdown-list vl-dropdown-single-col">
                  {videos
                    .filter((v) => v.category !== "15 Bài cố định" && !v.lesson_number)
                    .map((v, idx) => (
                      <div
                        key={v.id}
                        className={`vl-dropdown-item ${v.id === currentVideo?.id ? "active" : ""}`}
                      >
                        <button
                          type="button"
                          role="menuitem"
                          className="vl-dropdown-select-btn"
                          onClick={(e) => {
                            setFilterCategory("situational");
                            setSelectedId(v.id);
                            setOpenDropdown(null);
                            (e.currentTarget as HTMLButtonElement).blur();
                          }}
                        >
                          <span className="vl-drop-badge">#{idx + 1}</span>
                          <span className="vl-drop-title">{v.title_vi}</span>
                          {v.stored_filename && <small className="vl-pill-tag">Tải lên</small>}
                        </button>
                        <button
                          type="button"
                          className="vl-drop-del-btn"
                          title={`Xóa bài ${v.title_vi}`}
                          aria-label={`Xóa bài ${v.title_vi}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteVideo(v);
                          }}
                        >
                          🗑️
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            </div>

            {/* Active Lesson Quick Indicator */}
            {currentVideo && (
              <div className="vl-active-lesson-chip" title={currentVideo.title_vi}>
                <span className="vl-active-dot" />
                <strong>Đang mở:</strong>
                <span>{currentVideo.title_vi}</span>
              </div>
            )}
          </div>

          <div className="vl-top-actions">
            {currentVideo && (
              <button
                type="button"
                className="vl-delete-trigger"
                onClick={() => void handleDeleteVideo(currentVideo)}
                title={`Xóa bài "${currentVideo.title_vi}"`}
              >
                🗑️ Xóa bài
              </button>
            )}
            <button
              type="button"
              className="vl-yt-trigger"
              onClick={() => openYouTubeEditor("current")}
            >
              🔗 Gắn / Đổi link YouTube
            </button>
            <button
              type="button"
              className="vl-upload-trigger"
              onClick={() => {
                setShowUpload((s) => !s);
                setShowYoutubeEditor(false);
              }}
            >
              + Tải file Video & Dịch AI
            </button>
          </div>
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

        {/* YouTube Link Editor Panel (for updating any of the 15 fixed lessons or adding a new YouTube lesson) */}
        {showYoutubeEditor && (
          <section className="vl-upload-panel" aria-label="Gắn hoặc đổi link YouTube">
            <div className="vl-upload-header">
              <div>
                <strong>🔗 Quản lý link YouTube cho bài học (Giáo viên / Học viên)</strong>
                <p>
                  Dán link YouTube (ví dụ: <code>https://www.youtube.com/watch?v=...</code> hoặc <code>https://youtu.be/...</code>) để gắn trực tiếp vào bài học hiện tại hoặc thêm bài mới.
                </p>
              </div>
              <button type="button" className="vl-close-btn" onClick={() => setShowYoutubeEditor(false)}>✕</button>
            </div>
            <form className="vl-upload-form" onSubmit={handleSaveYouTubeLink}>
              <div className="vl-yt-mode-row">
                <label className="vl-yt-radio">
                  <input
                    type="radio"
                    name="ytMode"
                    checked={ytTargetMode === "current"}
                    onChange={() => {
                      setYtTargetMode("current");
                      setYtUrlInput(currentVideo?.youtube_url || "");
                    }}
                  />
                  <span>Đổi link YouTube cho bài đang chọn: <strong>{currentVideo?.title_vi}</strong></span>
                </label>
                <label className="vl-yt-radio">
                  <input
                    type="radio"
                    name="ytMode"
                    checked={ytTargetMode === "new"}
                    onChange={() => {
                      setYtTargetMode("new");
                      setYtUrlInput("");
                    }}
                  />
                  <span>+ Thêm một bài video YouTube mới</span>
                </label>
              </div>
              <div className="vl-upload-inputs">
                <input
                  type="text"
                  placeholder="Dán link YouTube vào đây (VD: https://www.youtube.com/watch?v=FmldJqW1Hd4)"
                  value={ytUrlInput}
                  onChange={(e) => setYtUrlInput(e.target.value)}
                  required
                />
                {ytTargetMode === "new" && (
                  <>
                    <input
                      type="text"
                      placeholder="Tiêu đề bài học (VD: Bài bổ trợ · Giao tiếp sân bay)"
                      value={ytNewTitle}
                      onChange={(e) => setYtNewTitle(e.target.value)}
                      required
                    />
                    <input
                      type="text"
                      placeholder="Mô tả ngắn nội dung bài học"
                      value={ytNewSummary}
                      onChange={(e) => setYtNewSummary(e.target.value)}
                    />
                  </>
                )}
              </div>
              <div className="vl-upload-actions">
                <button type="submit" className="vl-btn-primary">
                  Lưu link YouTube
                </button>
              </div>
            </form>
          </section>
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
                    {hasYoutubeVideo && !hasRealVideo && (
                      <div className="vl-stage-mode-pills">
                        <button
                          type="button"
                          className={`vl-mode-pill ${stageMode === "youtube" ? "active" : ""}`}
                          onClick={() => setStageMode("youtube")}
                        >
                          ▶️ Video YouTube
                        </button>
                        <button
                          type="button"
                          className={`vl-mode-pill ${stageMode === "scene" ? "active" : ""}`}
                          onClick={() => setStageMode("scene")}
                        >
                          🎭 Hoạt cảnh & Luyện từng câu
                        </button>
                        <button
                          type="button"
                          className="vl-mode-pill"
                          onClick={() => openYouTubeEditor("current")}
                          title="Đổi link YouTube cho bài học này"
                        >
                          🔗 Đổi link
                        </button>
                        {currentVideo.youtube_url && (
                          <a
                            href={currentVideo.youtube_url}
                            target="_blank"
                            rel="noreferrer"
                            className="vl-mode-pill"
                            title="Mở video trực tiếp trên YouTube"
                          >
                            ↗ Mở YouTube
                          </a>
                        )}
                      </div>
                    )}
                    <span className="vl-frame-counter">
                      Câu {Math.min(activeIndex + 1, Math.max(1, segments.length))} / {segments.length}
                    </span>
                  </div>

                  {/* Real uploaded video OR YouTube iframe OR interactive dialogue card stage */}
                  {hasRealVideo ? (
                    <div className="vl-real-video-wrap">
                      <video
                        key={videoStreamUrl}
                        ref={videoRef}
                        src={videoStreamUrl}
                        className={`vl-real-video ${hideVideo ? "is-blurred" : ""}`}
                        controls
                        preload="auto"
                        playsInline
                        onTimeUpdate={syncVideoTime}
                        onSeeked={syncVideoTime}
                        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 60)}
                        onPlay={() => setIsPlaying(true)}
                        onPause={() => setIsPlaying(false)}
                        onEnded={() => setIsPlaying(false)}
                        onError={() => setError("Không tải được luồng video trên thiết bị này. Hãy thử tải lại trang hoặc kiểm tra kết nối máy chủ.")}
                      />
                    </div>
                  ) : hasYoutubeVideo && stageMode === "youtube" && youtubeEmbedUrl ? (
                    <div className={`vl-youtube-wrap ${hideVideo ? "is-blurred" : ""}`}>
                      <iframe
                        key={youtubeEmbedUrl}
                        src={youtubeEmbedUrl}
                        title={currentVideo.title_vi}
                        className="vl-youtube-iframe"
                        referrerPolicy="strict-origin-when-cross-origin"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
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
                      <div className="vl-volume-control" aria-label="Điều chỉnh âm lượng video">
                        <button
                          type="button"
                          className="vl-vol-icon-btn"
                          onClick={() => setMuted((m) => !m)}
                          title={muted || volume === 0 ? "Bật âm thanh" : `Âm lượng ${volume}% (Bấm để tắt tiếng)`}
                        >
                          {muted || volume === 0 ? "🔇" : volume < 50 ? "🔉" : "🔊"}
                        </button>
                        <div className="vl-vol-drawer">
                          <input
                            type="range"
                            className="vl-vol-slider"
                            min={0}
                            max={100}
                            step={5}
                            value={muted ? 0 : volume}
                            onChange={(e) => updateVolume(Number(e.target.value))}
                            aria-label="Thanh trượt âm lượng"
                          />
                          <span className="vl-vol-percent">{muted ? 0 : volume}%</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="vl-speak-btn"
                        onClick={() => activeSegment && speakChinese(activeSegment.hanzi)}
                        title="Đọc câu hiện tại"
                      >
                        🗣️ Đọc câu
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

                    {/* Save video words to personal vocabulary deck bar */}
                    <div className="vl-deck-bar">
                      <div className="vl-deck-bar-row">
                        <span className="vl-deck-label">🗂 Lưu vào bộ thẻ:</span>
                        <select
                          className="vl-deck-select"
                          value={selectedDeckId}
                          onChange={(e) => setSelectedDeckId(e.target.value ? Number(e.target.value) : "")}
                          aria-label="Chọn bộ thẻ từ vựng cá nhân"
                        >
                          {personalDecks.length === 0 && <option value="">— Chưa có bộ thẻ nào —</option>}
                          {personalDecks.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name} ({d.card_count} thẻ)
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="vl-deck-btn"
                          onClick={() => setCreatingDeck((v) => !v)}
                        >
                          {creatingDeck ? "Đóng" : "+ Tạo bộ thẻ"}
                        </button>
                        {allVocabNotes.length > 0 && (
                          <button
                            type="button"
                            className="vl-deck-btn vl-deck-btn-primary"
                            disabled={savingToDeckKey !== null}
                            onClick={() => void handleSaveAllWordsToDeck()}
                          >
                            {savingToDeckKey === "__all__"
                              ? "⏳ Đang lưu..."
                              : `📥 Lưu tất cả (${allVocabNotes.length} từ)`}
                          </button>
                        )}
                        {selectedDeckId && (
                          <Link className="vl-deck-link" to={`/vocabulary?deck=${selectedDeckId}`}>
                            Mở bộ thẻ →
                          </Link>
                        )}
                      </div>

                      {creatingDeck && (
                        <form className="vl-deck-create-form" onSubmit={(e) => void handleCreateQuickDeck(e)}>
                          <input
                            type="text"
                            maxLength={100}
                            placeholder="Nhập tên bộ thẻ mới (VD: Từ vựng Video TikTok)"
                            value={newDeckName}
                            onChange={(e) => setNewDeckName(e.target.value)}
                            required
                          />
                          <button
                            type="submit"
                            className="vl-deck-btn vl-deck-btn-primary"
                            disabled={savingToDeckKey === "__create__" || !newDeckName.trim()}
                          >
                            {savingToDeckKey === "__create__" ? "Đang tạo..." : "Tạo ngay"}
                          </button>
                        </form>
                      )}

                      {deckNotice && <div className="vl-deck-notice" role="status">{deckNotice}</div>}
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
                        const saveKey = selectedDeckId ? `${selectedDeckId}:${item.word}` : "";
                        const isSaved = Boolean(saveKey && savedCardKeys[saveKey]);
                        const isSavingThis = Boolean(saveKey && savingToDeckKey === saveKey);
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
                                  className={`vl-save-deck-chip ${isSaved ? "is-saved" : ""}`}
                                  disabled={isSaved || savingToDeckKey !== null}
                                  onClick={() => void handleSaveWordToDeck(item)}
                                  title="Thêm từ này vào bộ thẻ đã chọn"
                                >
                                  {isSaved ? "✓ Đã lưu" : isSavingThis ? "…" : "+ Bộ thẻ"}
                                </button>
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
                      {currentVideo?.stored_filename && (
                        <button
                          type="button"
                          className="vl-mini-toggle"
                          disabled={reanalyzing}
                          onClick={() => void handleReanalyzeVideo()}
                          title="Nhờ Gemini AI nghe/đọc phụ đề và dịch lại toàn bộ video"
                        >
                          {reanalyzing ? "⏳ Đang dịch..." : "✨ AI dịch lại"}
                        </button>
                      )}
                    </div>
                  </div>

                  {currentVideo?.ai_source === "fallback" && currentVideo.stored_filename && (
                    <div
                      style={{
                        margin: "10px 14px 4px",
                        padding: "10px 12px",
                        borderRadius: 10,
                        background: "#fffbeb",
                        border: "1px solid #fde68a",
                        color: "#92400e",
                        fontSize: 12.5,
                        lineHeight: 1.45,
                      }}
                    >
                      <strong>⚠️ Video này đang dùng bản chép tạm.</strong> Lần tải trước AI chưa tách được lời thoại
                      {currentVideo.ai_error ? ` (${currentVideo.ai_error})` : ""}. Bấm{" "}
                      <b>✨ AI dịch lại</b> ở góc trên để AI bóc tách và dịch đúng nội dung video!
                    </div>
                  )}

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
