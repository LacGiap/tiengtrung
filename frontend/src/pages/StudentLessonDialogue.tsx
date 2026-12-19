import { useEffect, useState } from "react";
import { API_URL, apiRequest } from "../services/api";
import koalaListen from "../assets/koala/listen.webp";
import { normalizePracticeText, type PracticeFeedback } from "./lessonPracticeFeedback";
import { speakChineseSequence, stopChineseAudio } from "../utils/chineseTts";
import LessonAiDialoguePanel from "../components/LessonAiDialoguePanel";

type Line = {id:number;speaker:string|null;hanzi:string;pinyin:string|null;meaning_vi:string|null};
type Section = {id:number;title:string|null;section_type:string;image_url?:string|null;lines:Line[]};
type Feedback = {
  feedback_source:string; is_text_match:boolean; feedback_vi:string;
  issues:string[]; practice_tip_vi:string; disclaimer_vi:string;
};
type Props = {lessonId:number;section:Section;play:(hanzi:string)=>void;onPracticeFeedback:(feedback:PracticeFeedback | null)=>void};
const errText = (error:unknown) => error instanceof Error ? error.message : "Không thể kết nối. Bạn hãy thử lại.";
function normalize(str:string) {return str.replace(/[\s，。！？、,.!?;；:："'“”‘’（）()]/g,"").toLowerCase();}
export default function StudentLessonDialogue({lessonId,section,play,onPracticeFeedback}:Props){
  const people = [...new Set(section.lines.map(l=>l.speaker).filter((s):s is string=>!!s))];
  const [role,setRole]=useState(people[0]||"");
  const [turn,setTurn]=useState(0);
  const [transcript,setTranscript]=useState("");
  const [listening,setListening]=useState(false);
  const [feedback,setFeedback]=useState<Feedback|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [practice,setPractice]=useState(false);
  const [zoomImage,setZoomImage]=useState(false);
  const resolvedImageUrl = section.image_url
    ? (section.image_url.startsWith("http://") || section.image_url.startsWith("https://")
        ? section.image_url
        : `${API_URL}${section.image_url}`)
    : null;
  const line=section.lines[turn];
  const isMine=!!line && line.speaker===role;
  const reset=()=>{setTranscript("");setFeedback(null);setError("");};
  useEffect(()=>{setTurn(0);reset();setPractice(false);},[section.id]);
  useEffect(()=>{return()=>{stopChineseAudio();};},[]);
  const nextTurn=()=>{if(turn<section.lines.length-1){setTurn(t=>t+1);reset();}else{setPractice(false);setTurn(0);reset();}};
  const readAll=()=>{speakChineseSequence(section.lines.map(row=>row.hanzi), { rate: 0.86 });};
  const checkSpokenLine = (spoken: string) => {
    if (!line || !normalizePracticeText(spoken)) return;
    onPracticeFeedback(normalizePracticeText(spoken) === normalizePracticeText(line.hanzi) ? null : {
      skill: "speaking",
      corrections: [{
        prompt: `Luyện nói theo vai ${line.speaker || "trong hội thoại"}`,
        actual: spoken,
        expected: line.hanzi,
        detail: [line.pinyin, line.meaning_vi].filter(Boolean).join(" · "),
      }],
    });
  };
  const record=()=>{
    const w=window as unknown as {SpeechRecognition?:new()=>any;webkitSpeechRecognition?:new()=>any};
    const Recognition=w.SpeechRecognition||w.webkitSpeechRecognition;
    if(!Recognition){setError("Trình duyệt không hỗ trợ nhận diện giọng nói. Bạn có thể gõ câu vào ô bên dưới.");return;}
    try{
      const recognizer=new Recognition();recognizer.lang="zh-CN";recognizer.interimResults=false;recognizer.maxAlternatives=1;
      recognizer.onresult=(event:any)=>{
        const spoken = String(event.results?.[0]?.[0]?.transcript || "");
        setTranscript(spoken);
        setFeedback(null);
        checkSpokenLine(spoken);
      };
      recognizer.onerror=()=>setError("Không nhận diện được giọng nói. Hãy kiểm tra quyền micro hoặc nhập câu thủ công.");
      recognizer.onend=()=>setListening(false);
      setError("");setListening(true);recognizer.start();
    }catch(e){setListening(false);setError(errText(e));}
  };
  const askFeedback=async()=>{
    if(!line || !transcript.trim() || busy)return;
    setBusy(true);setError("");setFeedback(null);
    if (line.id < 0) {
      // The textbook version stores lines inside a sealed JSON snapshot, not
      // in legacy lesson_section_lines. Never send synthetic line IDs to AI.
      const matches = normalize(transcript) === normalize(line.hanzi);
      setFeedback({
        feedback_source: "local_text_match",
        is_text_match: matches,
        feedback_vi: matches ? "Văn bản bạn nhập trùng câu mẫu theo sách." : "Văn bản chưa trùng câu mẫu theo sách.",
        issues: matches ? [] : ["So sánh lại chữ Hán với câu trong bài khóa."],
        practice_tip_vi: "Nghe mẫu và đọc lại. Đây chỉ là đối chiếu văn bản, không đánh giá phát âm hoặc thanh điệu.",
        disclaimer_vi: "Kiểm tra văn bản tại trình duyệt; không phải đánh giá AI hay âm thanh.",
      });
      setBusy(false);
      return;
    }
    try{
      const res=await apiRequest(`/ai-tutor/lessons/${lessonId}/roleplay-feedback`,{
        method:"POST",body:JSON.stringify({line_id:line.id,transcript:transcript.trim()})
      }) as Feedback;
      setFeedback(res);
    }catch(e){setError(errText(e));}finally{setBusy(false);}
  };
  return <section className="si-dialogue">
    <div className="si-dialogue-heading"><div><span className="sj-chip">BÀI KHÓA THEO GIÁO TRÌNH</span><h2>{section.title||"Hội thoại"}</h2><p>Nghe, đọc theo và phân vai cùng 小语.</p></div><img src={koalaListen} alt="Koala nghe tiếng Trung"/></div>
    {resolvedImageUrl && (
      <figure style={{ margin: "0 0 16px", borderRadius: 16, overflow: "hidden", border: "1px solid #eadfd6", background: "#faf7f4", textAlign: "center" }}>
        <img
          src={resolvedImageUrl}
          alt={section.title || "Minh họa bài khóa"}
          onClick={() => setZoomImage(true)}
          style={{ width: "100%", maxHeight: 340, objectFit: "contain", display: "block", margin: "0 auto", cursor: "zoom-in", background: "#fff" }}
        />
        <figcaption style={{ fontSize: 12, color: "#78716c", padding: "6px 12px" }}>
          Ảnh minh họa bối cảnh bài khóa (bấm vào ảnh để phóng to)
        </figcaption>
      </figure>
    )}
    {zoomImage && resolvedImageUrl && (
      <div
        role="dialog"
        aria-modal="true"
        onClick={() => setZoomImage(false)}
        style={{
          position: "fixed", inset: 0, zIndex: 1200, background: "rgba(15,23,42,0.78)",
          display: "flex", alignItems: "center", justifyContent: "center", padding: 24, cursor: "zoom-out"
        }}
      >
        <img
          src={resolvedImageUrl}
          alt={section.title || "Minh họa bài khóa"}
          style={{ maxWidth: "92vw", maxHeight: "88vh", borderRadius: 14, boxShadow: "0 20px 50px rgba(0,0,0,0.45)", background: "#fff" }}
        />
      </div>
    )}
    <div className="si-dialogue-list">{section.lines.map((item)=><article key={item.id} className="si-dialogue-row"><div className="si-speaker">{item.speaker||"Nhân vật"}</div><div><strong>{item.hanzi}</strong><p>{item.pinyin}</p><small>{item.meaning_vi}</small></div><button type="button" aria-label="Nghe câu" onClick={()=>play(item.hanzi)}>🔊</button></article>)}</div>
    <div className="si-dialogue-controls"><button type="button" onClick={readAll}>▶ Nghe cả đoạn</button><button type="button" className="si-coral" onClick={()=>{setPractice(p=>!p);setTurn(0);reset();}}>🎭 {practice?"Đóng luyện phân vai":"Luyện phân vai cùng 小语"}</button></div>
    {practice&&<div className="si-roleplay"><h3>🎭 Luyện hội thoại phân vai</h3><div className="si-role-buttons"><span>Bạn đóng vai:</span>{people.map(person=><button key={person} className={role===person?"selected":""} type="button" onClick={()=>{setRole(person);setTurn(0);reset();}}>{person}</button>)}</div>
      {line&&<div className="si-role-current"><span>Câu {turn+1}/{section.lines.length} · {line.speaker||"Nhân vật"}</span><h3>{line.hanzi}</h3><p>{line.pinyin} · {line.meaning_vi}</p>{isMine?<><div className="si-role-actions"><button type="button" onClick={()=>play(line.hanzi)}>🔊 Nghe mẫu</button><button type="button" onClick={record} disabled={listening}>🎙 {listening?"Đang nghe...":"Nói câu này"}</button></div><label htmlFor="si-transcript">Câu được nhận diện / câu bạn nhập</label><input id="si-transcript" value={transcript} onChange={e=>{setTranscript(e.target.value);setFeedback(null);}} placeholder="Nói vào micro hoặc gõ chữ Hán"/>
          {transcript.trim()&&<p className="si-match">{normalize(transcript)===normalize(line.hanzi)?"✓ Văn bản trùng câu mẫu":"Văn bản chưa trùng câu mẫu"} — đây không phải điểm thanh điệu.</p>}
          <button type="button" disabled={!transcript.trim()||busy} onClick={()=>void askFeedback()} className="si-coral">{busy?"Đang kiểm tra...":line.id<0?"✓ Kiểm tra văn bản theo sách":"✨ Nhờ 小语 nhận xét"}</button>
          {feedback&&<div className="si-ai-feedback"><strong>小语 góp ý</strong><p>{feedback.feedback_vi}</p>{feedback.issues?.length>0&&<ul>{feedback.issues.map((s,i)=><li key={i}>{s}</li>)}</ul>}<p>{feedback.practice_tip_vi}</p><small>{feedback.disclaimer_vi}</small></div>}
          </>:<button type="button" onClick={()=>play(line.hanzi)}>🔊 Nghe 小语 đọc câu này</button>}
          {error&&<p className="si-warning" role="alert">{error}</p>}
          <button type="button" className="si-turn-next" onClick={nextTurn}>{turn<section.lines.length-1?"Câu tiếp theo →":"Luyện lại từ đầu ↻"}</button></div>}
    </div>}
    <LessonAiDialoguePanel lessonId={lessonId} play={play} />
  </section>;
}
