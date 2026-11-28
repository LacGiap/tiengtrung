import {
  useEffect,
  useRef,
  useState,
} from "react";

import "./PronunciationPractice.css";


type SpeechRecognitionAlternativeLike = {
  transcript: string;
  confidence?: number;
};


type SpeechRecognitionResultLike = {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
};


type SpeechRecognitionResultListLike = {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
};


type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
};


type SpeechRecognitionErrorLike = {
  error: string;
};


type SpeechRecognitionInstance = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;

  start: () => void;
  stop: () => void;
  abort: () => void;

  onstart: (() => void) | null;
  onresult:
    | ((event: SpeechRecognitionEventLike) => void)
    | null;
  onerror:
    | ((event: SpeechRecognitionErrorLike) => void)
    | null;
  onend: (() => void) | null;
};


type SpeechRecognitionConstructor =
  new () => SpeechRecognitionInstance;


type PronunciationPracticeProps = {
  text: string;
  pinyin?: string | null;
  label?: string;
};


let stopActivePractice:
  | (() => void)
  | null = null;


function normalizeChinese(
  value: string,
) {
  return value
    .replace(
      /[，。！？、；：“”‘’（）,.!?;:'"()\s]/g,
      "",
    )
    .trim();
}


export default function PronunciationPractice({
  text,
  pinyin,
  label = "Luyện phát âm",
}: PronunciationPracticeProps) {
  const [listening, setListening] =
    useState(false);

  const [recognizedText, setRecognizedText] =
    useState("");

  const [message, setMessage] =
    useState("");

  const [success, setSuccess] =
    useState<boolean | null>(null);

  const [micLevel, setMicLevel] =
    useState(0);

  const [heardSound, setHeardSound] =
    useState(false);


  const recognitionRef =
    useRef<SpeechRecognitionInstance | null>(
      null,
    );

  const streamRef =
    useRef<MediaStream | null>(
      null,
    );

  const audioContextRef =
    useRef<AudioContext | null>(
      null,
    );

  const animationFrameRef =
    useRef<number | null>(
      null,
    );

  const stopTimerRef =
    useRef<number | null>(
      null,
    );

  const heardSoundRef =
    useRef(false);

  const gotResultRef =
    useRef(false);

  const finalTextRef =
    useRef("");


  function clearStopTimer() {
    if (
      stopTimerRef.current
      !== null
    ) {
      window.clearTimeout(
        stopTimerRef.current,
      );

      stopTimerRef.current =
        null;
    }
  }


  function stopMicMeter() {
    if (
      animationFrameRef.current
      !== null
    ) {
      cancelAnimationFrame(
        animationFrameRef.current,
      );

      animationFrameRef.current =
        null;
    }

    if (
      audioContextRef.current
    ) {
      audioContextRef.current
        .close()
        .catch(() => {});

      audioContextRef.current =
        null;
    }

    if (
      streamRef.current
    ) {
      streamRef.current
        .getTracks()
        .forEach(
          (track) =>
            track.stop(),
        );

      streamRef.current =
        null;
    }

    setMicLevel(0);
  }


  function stopCurrentPractice(
    silent = false,
  ) {
    clearStopTimer();

    if (
      recognitionRef.current
    ) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Không cần xử lý.
      }

      recognitionRef.current =
        null;
    }

    stopMicMeter();

    setListening(false);

    if (silent) {
      setMessage("");
    }
  }


  useEffect(() => {
    return () => {
      stopCurrentPractice(
        true,
      );
    };
  }, []);


  async function startMicMeter() {
    if (
      !navigator.mediaDevices
      || !navigator.mediaDevices.getUserMedia
    ) {
      throw new Error(
        "MEDIA_NOT_SUPPORTED",
      );
    }

    const stream =
      await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

    streamRef.current =
      stream;


    const AudioContextClass =
      window.AudioContext
      ?? (
        window as typeof window & {
          webkitAudioContext?:
            typeof AudioContext;
        }
      ).webkitAudioContext;

    if (!AudioContextClass) {
      throw new Error(
        "AUDIO_CONTEXT_NOT_SUPPORTED",
      );
    }


    const audioContext =
      new AudioContextClass();

    audioContextRef.current =
      audioContext;

    if (
      audioContext.state
      === "suspended"
    ) {
      await audioContext.resume();
    }


    const source =
      audioContext.createMediaStreamSource(
        stream,
      );

    const analyser =
      audioContext.createAnalyser();

    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant =
      0.78;

    source.connect(
      analyser,
    );


    const dataArray =
      new Uint8Array(
        analyser.fftSize,
      );


    const updateLevel = () => {
      analyser.getByteTimeDomainData(
        dataArray,
      );

      let sumSquares = 0;

      for (
        let index = 0;
        index < dataArray.length;
        index += 1
      ) {
        const normalized =
          (
            dataArray[index]
            - 128
          )
          / 128;

        sumSquares +=
          normalized
          * normalized;
      }


      const rms =
        Math.sqrt(
          sumSquares
          / dataArray.length,
        );


      const level =
        Math.min(
          100,
          Math.round(
            rms * 500,
          ),
        );


      setMicLevel(
        level,
      );


      if (
        level >= 6
      ) {
        heardSoundRef.current =
          true;

        setHeardSound(
          true,
        );
      }


      animationFrameRef.current =
        requestAnimationFrame(
          updateLevel,
        );
    };


    updateLevel();
  }


  function handleListen() {
    if (
      !("speechSynthesis" in window)
    ) {
      setSuccess(false);

      setMessage(
        "Trình duyệt chưa hỗ trợ đọc giọng nói.",
      );

      return;
    }

    window.speechSynthesis.cancel();

    const utterance =
      new SpeechSynthesisUtterance(
        text,
      );

    utterance.lang = "zh-CN";
    utterance.rate = 0.78;
    utterance.pitch = 1;

    const chineseVoice =
      window.speechSynthesis
        .getVoices()
        .find(
          (voice) =>
            voice.lang
              .toLowerCase()
              .startsWith("zh"),
        );

    if (chineseVoice) {
      utterance.voice =
        chineseVoice;
    }

    window.speechSynthesis.speak(
      utterance,
    );
  }


  async function handlePractice() {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        stopCurrentPractice();
      }

      return;
    }


    if (
      stopActivePractice
    ) {
      stopActivePractice();
    }


    const speechWindow =
      window as Window & {
        SpeechRecognition?:
          SpeechRecognitionConstructor;

        webkitSpeechRecognition?:
          SpeechRecognitionConstructor;
      };


    const Recognition =
      speechWindow.SpeechRecognition
      ?? speechWindow.webkitSpeechRecognition;


    if (!Recognition) {
      setSuccess(false);

      setMessage(
        "Trình duyệt chưa hỗ trợ nhận diện giọng nói. Hãy dùng Google Chrome hoặc Microsoft Edge.",
      );

      return;
    }


    stopActivePractice =
      () =>
        stopCurrentPractice(
          true,
        );


    stopCurrentPractice(
      true,
    );

    setRecognizedText("");
    setSuccess(null);
    setHeardSound(false);
    setMicLevel(0);

    heardSoundRef.current =
      false;

    gotResultRef.current =
      false;

    finalTextRef.current =
      "";

    setMessage(
      "Đang mở micro...",
    );


    try {
      await startMicMeter();
    } catch (error) {
      stopCurrentPractice();

      setSuccess(false);

      if (
        error instanceof DOMException
        && (
          error.name
          === "NotAllowedError"
          || error.name
          === "SecurityError"
        )
      ) {
        setMessage(
          "Micro đang bị chặn. Hãy cho phép Microphone cho localhost rồi tải lại trang.",
        );
      } else {
        setMessage(
          "Không thể truy cập micro. Hãy kiểm tra quyền micro trong Chrome và Windows.",
        );
      }

      return;
    }


    const recognition =
      new Recognition();

    recognitionRef.current =
      recognition;

    recognition.lang =
      "zh-CN";

    // Giữ phiên nghe lâu hơn để từ 1 âm tiết
    // không bị cắt quá sớm.
    recognition.continuous =
      true;

    recognition.interimResults =
      true;

    recognition.maxAlternatives =
      3;


    recognition.onstart = () => {
      setListening(
        true,
      );

      setMessage(
        "Hãy nói khi thanh âm thanh bắt đầu chạy.",
      );


      // Tự dừng sau 4 giây.
      stopTimerRef.current =
        window.setTimeout(
          () => {
            try {
              recognition.stop();
            } catch {
              stopCurrentPractice();
            }
          },
          4000,
        );
    };


    recognition.onresult = (
      event,
    ) => {
      let latestText =
        "";

      for (
        let index =
          event.resultIndex;
        index
        < event.results.length;
        index += 1
      ) {
        const result =
          event.results[index];

        if (
          result.length > 0
        ) {
          latestText =
            result[0]
              .transcript
              .trim();
        }
      }


      if (!latestText) {
        return;
      }


      gotResultRef.current =
        true;

      finalTextRef.current =
        latestText;

      setRecognizedText(
        latestText,
      );


      const target =
        normalizeChinese(
          text,
        );

      const recognized =
        normalizeChinese(
          latestText,
        );


      if (
        target === recognized
      ) {
        setSuccess(true);

        setMessage(
          "Phát âm khá chính xác!",
        );
      } else {
        setSuccess(false);

        setMessage(
          "Micro đã nhận giọng. Hệ thống nghe được từ khác với mẫu.",
        );
      }
    };


    recognition.onerror = (
      event,
    ) => {
      clearStopTimer();

      if (
        event.error
        === "no-speech"
      ) {
        if (
          heardSoundRef.current
        ) {
          setSuccess(null);

          setMessage(
            "✓ Micro đã nhận âm thanh. Từ 1 âm tiết đôi khi khó nhận dạng, hãy thử nói chậm và rõ hơn.",
          );
        } else {
          setSuccess(false);

          setMessage(
            "Không phát hiện âm thanh. Hãy kiểm tra micro.",
          );
        }
      } else if (
        event.error
        === "not-allowed"
        || event.error
        === "service-not-allowed"
      ) {
        setSuccess(false);

        setMessage(
          "Chrome đang chặn micro.",
        );
      } else if (
        event.error
        === "audio-capture"
      ) {
        setSuccess(false);

        setMessage(
          "Không lấy được âm thanh từ micro.",
        );
      } else if (
        event.error
        === "network"
      ) {
        setSuccess(false);

        setMessage(
          "Nhận diện giọng nói gặp lỗi mạng.",
        );
      }
    };


    recognition.onend = () => {
      clearStopTimer();

      recognitionRef.current =
        null;

      stopMicMeter();

      setListening(
        false,
      );


      if (
        !gotResultRef.current
      ) {
        if (
          heardSoundRef.current
        ) {
          setSuccess(null);

          setMessage(
            "✓ Micro đã nhận giọng nói, nhưng hệ thống chưa nhận ra chữ. Với từ ngắn, hãy thử nói lại một lần.",
          );
        } else {
          setSuccess(false);

          setMessage(
            "Không phát hiện giọng nói.",
          );
        }
      }
    };


    try {
      recognition.start();
    } catch {
      stopCurrentPractice();

      setSuccess(false);

      setMessage(
        "Không thể bắt đầu nhận diện giọng nói. Hãy tải lại trang.",
      );
    }
  }


  return (
    <div className="pronunciation-practice">

      <div className="pronunciation-heading">

        <div>
          <span className="pronunciation-title">
            {label}
          </span>

          {pinyin && (
            <small>
              {pinyin}
            </small>
          )}
        </div>


        <div
          className={
            listening
              ? "pronunciation-live-badge active"
              : "pronunciation-live-badge"
          }
        >
          <span />

          {listening
            ? "Đang thu"
            : "Sẵn sàng"}
        </div>

      </div>


      <div className="pronunciation-actions">

        <button
          type="button"
          className="pronunciation-button listen"
          onClick={handleListen}
        >
          🔊
          <span>
            Nghe mẫu
          </span>
        </button>


        <button
          type="button"
          className={
            listening
              ? "pronunciation-button speak recording"
              : "pronunciation-button speak"
          }
          onClick={
            handlePractice
          }
        >
          {listening
            ? "■"
            : "🎤"}

          <span>
            {listening
              ? "Dừng"
              : "Luyện nói"}
          </span>
        </button>

      </div>


      {listening && (
        <div className="voice-recorder">

          <div className="voice-recorder-copy">
            <strong>
              {heardSound
                ? "Đã bắt được giọng nói"
                : "Hãy bắt đầu nói..."}
            </strong>

            <span>
              Phiên thu tự dừng sau 4 giây
            </span>
          </div>


          <div className="voice-wave">
            {Array.from({
              length: 24,
            }).map(
              (
                _,
                index,
              ) => {
                const threshold =
                  (
                    index + 1
                  )
                  * (
                    100 / 24
                  );

                const active =
                  micLevel
                  >= threshold;

                return (
                  <i
                    key={
                      index
                    }
                    className={
                      active
                        ? "active"
                        : ""
                    }
                    style={{
                      height:
                        `${
                          9
                          + (
                            index
                            % 6
                          )
                          * 4
                        }px`,
                    }}
                  />
                );
              },
            )}
          </div>


          <div className="voice-level-row">

            <span>
              Micro
            </span>

            <div className="voice-level-track">
              <div
                style={{
                  width:
                    `${
                      Math.max(
                        2,
                        micLevel,
                      )
                    }%`,
                }}
              />
            </div>

            <strong>
              {micLevel}%
            </strong>

          </div>

        </div>
      )}


      {recognizedText && (
        <div className="pronunciation-recognized">
          <span>
            Hệ thống nghe được
          </span>

          <strong>
            {recognizedText}
          </strong>
        </div>
      )}


      {message && (
        <div
          className={
            success === true
              ? "pronunciation-feedback success"
              : success === false
                ? "pronunciation-feedback error"
                : "pronunciation-feedback neutral"
          }
        >
          {message}
        </div>
      )}

    </div>
  );
}
