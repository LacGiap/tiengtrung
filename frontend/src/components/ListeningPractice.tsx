import {
  useEffect,
  useMemo,
  useState,
} from "react";

import "./ListeningPractice.css";


type ListeningVocabulary = {
  id: number;
  hanzi: string;
  pinyin: string;
  meaning_vi: string;
  example_hanzi: string | null;
  example_pinyin: string | null;
  example_meaning_vi: string | null;
};


type ListeningPracticeProps = {
  vocabularies: ListeningVocabulary[];
  completed?: boolean;
  initialScore?: number | null;
  onComplete: (
    score: number,
  ) => Promise<void>;
};


type ListeningItem = {
  id: number;
  example_hanzi: string;
  example_pinyin: string;
  example_meaning_vi: string;
};


type PracticeMode =
  | "meaning"
  | "dictation";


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


function shuffle<T>(
  items: T[],
) {
  const result = [...items];

  for (
    let index =
      result.length - 1;
    index > 0;
    index -= 1
  ) {
    const randomIndex =
      Math.floor(
        Math.random()
        * (index + 1),
      );

    [
      result[index],
      result[randomIndex],
    ] = [
      result[randomIndex],
      result[index],
    ];
  }

  return result;
}


function speakChinese(
  text: string,
  rate: number,
) {
  if (
    !("speechSynthesis" in window)
  ) {
    return false;
  }

  window.speechSynthesis.cancel();

  const utterance =
    new SpeechSynthesisUtterance(
      text,
    );

  utterance.lang = "zh-CN";
  utterance.rate = rate;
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

  return true;
}


export default function ListeningPractice({
  vocabularies,
  completed = false,
  initialScore = null,
  onComplete,
}: ListeningPracticeProps) {
  const sourceItems =
    useMemo(
      () =>
        vocabularies
          .filter(
            (
              word,
            ): word is ListeningVocabulary & {
              example_hanzi: string;
              example_pinyin: string;
              example_meaning_vi: string;
            } =>
              Boolean(
                word.example_hanzi
                && word.example_pinyin
                && word.example_meaning_vi,
              ),
          )
          .map(
            (word): ListeningItem => ({
              id: word.id,
              example_hanzi:
                word.example_hanzi,
              example_pinyin:
                word.example_pinyin,
              example_meaning_vi:
                word.example_meaning_vi,
            }),
          ),
      [vocabularies],
    );


  // Bộ 5 câu được cố định trong suốt lượt luyện.
  // Không shuffle lại mỗi khi state thay đổi.
  const [practiceItems, setPracticeItems] =
    useState<ListeningItem[]>([]);


  useEffect(() => {
    setPracticeItems(
      shuffle(
        sourceItems,
      ).slice(
        0,
        Math.min(
          5,
          sourceItems.length,
        ),
      ),
    );
  }, [sourceItems]);


  const [mode, setMode] =
    useState<PracticeMode>(
      "meaning",
    );

  const [currentIndex, setCurrentIndex] =
    useState(0);

  const [
    selectedMeaning,
    setSelectedMeaning,
  ] = useState("");

  const [
    dictationText,
    setDictationText,
  ] = useState("");

  const [checked, setChecked] =
    useState(false);

  const [correct, setCorrect] =
    useState(false);

  const [
    correctCount,
    setCorrectCount,
  ] = useState(0);

  const [message, setMessage] =
    useState("");

  const [finished, setFinished] =
    useState(completed);

  const [finalScore, setFinalScore] =
    useState<number | null>(
      initialScore,
    );

  const [saving, setSaving] =
    useState(false);


  const currentItem =
    practiceItems[
      currentIndex
    ];


  const meaningOptions =
    useMemo(
      () => {
        if (!currentItem) {
          return [];
        }

        const otherMeanings =
          shuffle(
            sourceItems
              .filter(
                (item) =>
                  item.id
                  !== currentItem.id,
              )
              .map(
                (item) =>
                  item.example_meaning_vi,
              )
              .filter(
                (
                  meaning,
                  index,
                  all,
                ) =>
                  all.indexOf(
                    meaning,
                  )
                  === index,
              ),
          ).slice(
            0,
            3,
          );

        return shuffle([
          currentItem
            .example_meaning_vi,
          ...otherMeanings,
        ]);
      },
      [
        currentItem,
        sourceItems,
      ],
    );


  useEffect(() => {
    setSelectedMeaning("");
    setDictationText("");
    setChecked(false);
    setCorrect(false);
    setMessage("");
  }, [
    currentIndex,
    mode,
  ]);


  function playAudio(
    slow = false,
  ) {
    if (!currentItem) {
      return;
    }

    const supported =
      speakChinese(
        currentItem
          .example_hanzi,
        slow
          ? 0.55
          : 0.82,
      );

    if (!supported) {
      setMessage(
        "Trình duyệt chưa hỗ trợ đọc giọng nói.",
      );
    }
  }


  function checkMeaning() {
    if (
      !currentItem
      || !selectedMeaning
    ) {
      setMessage(
        "Hãy chọn một đáp án trước.",
      );

      return;
    }

    const isCorrect =
      selectedMeaning
      === currentItem
        .example_meaning_vi;

    setCorrect(
      isCorrect,
    );

    setChecked(true);

    setMessage(
      isCorrect
        ? "Chính xác!"
        : "Chưa đúng. Hãy xem đáp án rồi tiếp tục.",
    );
  }


  function checkDictation() {
    if (
      !currentItem
      || !dictationText.trim()
    ) {
      setMessage(
        "Hãy nhập câu tiếng Trung bạn nghe được.",
      );

      return;
    }

    const isCorrect =
      normalizeChinese(
        dictationText,
      )
      === normalizeChinese(
        currentItem
          .example_hanzi,
      );

    setCorrect(
      isCorrect,
    );

    setChecked(true);

    setMessage(
      isCorrect
        ? "Chính xác!"
        : "Chưa khớp hoàn toàn. Hãy xem câu đúng rồi tiếp tục.",
    );
  }


  async function goNext() {
    if (
      practiceItems.length
      === 0
    ) {
      return;
    }

    const nextCorrectCount =
      correctCount
      + (
        correct
          ? 1
          : 0
      );

    const isLastQuestion =
      currentIndex
      === practiceItems.length - 1;

    if (isLastQuestion) {
      const score =
        Math.round(
          (
            nextCorrectCount
            / practiceItems.length
          )
          * 100,
        );

      try {
        setSaving(true);

        await onComplete(
          score,
        );

        setCorrectCount(
          nextCorrectCount,
        );

        setFinalScore(
          score,
        );

        setFinished(true);

      } catch {
        setMessage(
          "Không thể lưu kết quả luyện nghe. Hãy thử lại.",
        );
      } finally {
        setSaving(false);
      }

      return;
    }

    setCorrectCount(
      nextCorrectCount,
    );

    setCurrentIndex(
      (previous) =>
        previous + 1,
    );
  }


  function restartPractice() {
    setPracticeItems(
      shuffle(
        sourceItems,
      ).slice(
        0,
        Math.min(
          5,
          sourceItems.length,
        ),
      ),
    );

    setCurrentIndex(0);
    setSelectedMeaning("");
    setDictationText("");
    setChecked(false);
    setCorrect(false);
    setCorrectCount(0);
    setMessage("");
    setFinished(false);
    setFinalScore(null);
  }


  if (
    practiceItems.length === 0
  ) {
    return (
      <div className="listening-empty">
        Bài học chưa có đủ
        câu ví dụ để luyện nghe.
      </div>
    );
  }


  if (finished) {
    return (
      <div className="listening-completed">

        <div className="listening-completed-icon">
          ✓
        </div>

        <div>
          <h3>
            Đã hoàn thành phần Luyện nghe
          </h3>

          <p>
            Điểm nghe:{" "}
            <strong>
              {finalScore
                ?? initialScore
                ?? 0}
              %
            </strong>
          </p>
        </div>


        <button
          type="button"
          onClick={
            restartPractice
          }
        >
          ↻ Luyện lại
        </button>

      </div>
    );
  }


  return (
    <div className="listening-practice">

      <div className="listening-toolbar">

        <div className="listening-mode-tabs">

          <button
            type="button"
            className={
              mode
              === "meaning"
                ? "active"
                : ""
            }
            onClick={() =>
              setMode(
                "meaning",
              )
            }
          >
            Chọn nghĩa
          </button>

          <button
            type="button"
            className={
              mode
              === "dictation"
                ? "active"
                : ""
            }
            onClick={() =>
              setMode(
                "dictation",
              )
            }
          >
            Nghe & gõ câu
          </button>

        </div>


        <div className="listening-counter">
          Câu{" "}
          {currentIndex + 1}
          /
          {practiceItems.length}
        </div>

      </div>


      <div className="listening-card">

        <div className="listening-icon">
          🎧
        </div>

        <div className="listening-prompt">
          {mode === "meaning"
            ? "Nghe câu và chọn nghĩa đúng"
            : "Nghe và nhập lại câu tiếng Trung"}
        </div>


        <div className="listening-audio-actions">

          <button
            type="button"
            onClick={() =>
              playAudio(false)
            }
          >
            🔊 Nghe
          </button>

          <button
            type="button"
            onClick={() =>
              playAudio(true)
            }
          >
            🐢 Nghe chậm
          </button>

        </div>


        {mode === "meaning"
          ? (
          <div className="listening-options">

            {meaningOptions.map(
              (option) => {
                const selected =
                  selectedMeaning
                  === option;

                const isRight =
                  checked
                  && option
                  === currentItem
                    .example_meaning_vi;

                const isWrong =
                  checked
                  && selected
                  && !isRight;

                let className =
                  "listening-option";

                if (selected) {
                  className +=
                    " selected";
                }

                if (isRight) {
                  className +=
                    " correct";
                }

                if (isWrong) {
                  className +=
                    " wrong";
                }

                return (
                  <button
                    type="button"
                    key={option}
                    className={
                      className
                    }
                    disabled={
                      checked
                    }
                    onClick={() =>
                      setSelectedMeaning(
                        option,
                      )
                    }
                  >
                    <span>
                      {selected
                        ? "●"
                        : "○"}
                    </span>

                    {option}
                  </button>
                );
              },
            )}

          </div>
        ) : (
          <div className="listening-dictation">

            <textarea
              value={
                dictationText
              }
              disabled={
                checked
              }
              onChange={
                (event) =>
                  setDictationText(
                    event.target.value,
                  )
              }
              placeholder="Nhập câu tiếng Trung bạn nghe được..."
              rows={3}
            />

          </div>
        )}


        {message && (
          <div
            className={
              checked
                ? correct
                  ? "listening-message success"
                  : "listening-message error"
                : "listening-message info"
            }
          >
            {checked
              ? correct
                ? "✓ "
                : "↻ "
              : ""}

            {message}
          </div>
        )}


        {checked && (
          <div className="listening-answer">

            <div className="listening-answer-label">
              Câu vừa nghe
            </div>

            <strong>
              {
                currentItem
                  .example_hanzi
              }
            </strong>

            <span>
              {
                currentItem
                  .example_pinyin
              }
            </span>

            <small>
              {
                currentItem
                  .example_meaning_vi
              }
            </small>

          </div>
        )}


        <div className="listening-footer">

          {!checked ? (
            <button
              type="button"
              className="listening-check-button"
              onClick={
                mode
                === "meaning"
                  ? checkMeaning
                  : checkDictation
              }
            >
              Kiểm tra
            </button>
          ) : (
            <button
              type="button"
              className="listening-next-button"
              onClick={
                goNext
              }
              disabled={
                saving
              }
            >
              {saving
                ? "Đang lưu..."
                : currentIndex
                  === practiceItems.length - 1
                  ? "Hoàn thành Luyện nghe ✓"
                  : "Câu tiếp theo →"}
            </button>
          )}

        </div>

      </div>

    </div>
  );
}
