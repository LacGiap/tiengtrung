import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../services/api";

type ReleaseRow = {
  version_id: number; lesson_id: number; lesson_number: number; title: string;
  status: string; active_version_id: number | null; ready: boolean;
  reasons: string[]; pdf_page_range: number[];
  counts: Record<string, number>;
};
type Preview = {
  version_id: number; lesson_id: number; lesson_number: number;
  lesson_title: string; active_version_id: number | null;
  ready: boolean; blocking_reasons: string[]; token: string;
  legacy_quiz_count: number; legacy_listening_count: number;
  learner_history: Record<string, number>;
  unfinished_supplements: Array<{title?: string; source_pdf_page?: number}>;
  grammar_examples_need_pinyin_review: string[];
  proposed_counts: Record<string, number>; book_pdf_pages: number[]; notes: string[];
};
type RevertPreview = {lesson_id:number; active_version_id:number|null; token:string|null; warning:string};

const panel:CSSProperties={background:"#fff",border:"1px solid #e9dfd8",borderRadius:16,padding:18,marginBottom:16};
const muted:CSSProperties={color:"#766f6a",fontSize:13,lineHeight:1.55};
const button:CSSProperties={background:"#f65a4f",color:"white",border:0,borderRadius:10,padding:"11px 15px",fontWeight:700,cursor:"pointer"};
const errMsg=(e:unknown)=>e instanceof Error?e.message:"Thao tác thất bại. Vui lòng thử lại.";

export default function TeacherHSK1ReleasePage(){
  const [rows,setRows]=useState<ReleaseRow[]>([]);
  const [selected,setSelected]=useState<number|null>(null);
  const [preview,setPreview]=useState<Preview|null>(null);
  const [checks,setChecks]=useState([false,false,false,false]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [revertData,setRevertData]=useState<RevertPreview|null>(null);
  const [revertConfirm,setRevertConfirm]=useState(false);
  async function loadRows(){
    const r=await apiRequest("/teacher/hsk1-releases") as {versions:ReleaseRow[]};
    setRows(r.versions);
  }
  useEffect(()=>{void loadRows().catch(e=>setError(errMsg(e)));},[]);
  async function open(id:number){
    setBusy(true);setError("");setNotice("");setChecks([false,false,false,false]);setRevertData(null);
    try {
      const result=await apiRequest(`/teacher/hsk1-releases/versions/${id}/preview`) as Preview;
      setPreview(result);setSelected(id);
    } catch(e){setError(errMsg(e));}finally{setBusy(false);}
  }
  async function activate(){
    if(!preview||!preview.ready||!checks.every(Boolean)||busy) return;
    setBusy(true);setError("");setNotice("");
    try{
      const r=await apiRequest(`/teacher/hsk1-releases/versions/${preview.version_id}/activate`,{
        method:"POST",body:JSON.stringify({token:preview.token,confirmed_review:checks[0],
          confirmed_legacy_quiz:checks[1],confirmed_progress:checks[2],confirmed_incomplete_parts:checks[3]})
      }) as {active_version_id:number};
      await loadRows();await open(r.active_version_id);
      setNotice("Đã phát hành bản đã đối chiếu cho học viên. Bài tập, nội dung cũ và tiến độ vẫn nguyên vẹn.");
    }catch(e){setError(errMsg(e));}finally{setBusy(false);}
  }
  async function showRevert(lessonId:number){
    setBusy(true);setError("");setRevertConfirm(false);
    try {setRevertData(await apiRequest(`/teacher/hsk1-releases/lessons/${lessonId}/revert-preview`) as RevertPreview);}
    catch(e){setError(errMsg(e));}finally{setBusy(false);}
  }
  async function revert(){
    if(!revertData?.token||!revertConfirm||busy) return;
    setBusy(true);setError("");setNotice("");
    try{
      await apiRequest(`/teacher/hsk1-releases/lessons/${revertData.lesson_id}/revert`,{
        method:"POST",body:JSON.stringify({token:revertData.token,confirmed_revert:true})
      });
      await loadRows();
      if(selected){const p=await apiRequest(`/teacher/hsk1-releases/versions/${selected}/preview`) as Preview;setPreview(p);}
      setRevertData(null);setRevertConfirm(false);
      setNotice("Đã chuyển về nội dung bài cũ. Không xóa lịch sử học hoặc bài tập.");
    }catch(e){setError(errMsg(e));}finally{setBusy(false);}
  }
  return <main style={{maxWidth:1120,margin:"32px auto",padding:"0 20px 75px",color:"#29262a"}}>
    <p style={muted}><Link to="/teacher/hsk1-versions">← Đối chiếu học liệu HSK 1</Link> / Phát hành V15.7</p>
    <h1>🐨 HSK 1 · Phát hành phiên bản theo sách</h1>
    <div style={{...panel,background:"#fff7ee"}}>
      <strong>Quy trình hai lớp bảo vệ:</strong> Chỉ bản nháp đã Teacher duyệt mới được phát hành.
      Trang học viên sẽ đọc từ vựng, bài khóa và ngữ pháp của phiên bản này; dữ liệu cũ, điểm quiz và tiến độ vẫn giữ nguyên.
      <p style={muted}>Những phần chưa trích xuất hoặc chưa có đáp án chính thức sẽ không được nhận là đã hoàn thiện theo sách.</p>
    </div>
    {error&&<div role="alert" style={{...panel,background:"#fff0f0",color:"#a12727"}}>{error}</div>}
    {notice&&<div role="status" style={{...panel,background:"#f0fff4"}}>{notice}</div>}
    <h2>Phiên bản đã lưu</h2>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(270px,1fr))",gap:12,marginBottom:22}}>
      {rows.map(r=><div key={r.version_id} style={{...panel,borderColor:r.active_version_id===r.version_id?"#238a66":"#e9dfd8",margin:0}}>
        <strong>Bài {r.lesson_number} · Phiên bản #{r.version_id}</strong>
        <p style={{fontSize:14}}>{r.title}</p>
        <p style={muted}>PDF {r.pdf_page_range.join("–")} · {r.counts.vocabulary} từ · {r.counts.dialogue_lines} lượt thoại</p>
        <p style={{fontSize:13}}>{r.active_version_id===r.version_id?"✅ ĐANG PHÁT HÀNH":r.status==="approved"?"✅ Đã Teacher đối chiếu":"⏳ Chưa duyệt"}</p>
        {r.reasons.length>0&&r.active_version_id!==r.version_id&&<p style={{...muted,color:"#9f392d"}}>{r.reasons.join(" ")}</p>}
        <button style={button} disabled={busy} onClick={()=>void open(r.version_id)}>Xem điều kiện phát hành</button>
      </div>)}
    </div>
    {!rows.length&&<div style={panel}>Chưa có phiên bản. Hãy tạo và đối chiếu trước tại <Link to="/teacher/hsk1-versions">trang V15.6</Link>.</div>}
    {preview&&<section style={panel}>
      <h2>Bài {preview.lesson_number} · Kiểm tra trước phát hành</h2>
      <p style={muted}>Trang PDF {preview.book_pdf_pages.join("–")} · {preview.proposed_counts.vocabulary} từ · {preview.proposed_counts.dialogue_lines} lượt thoại · {preview.proposed_counts.grammar_points} ngữ pháp</p>
      <p><strong>Trạng thái: </strong>{preview.active_version_id===preview.version_id?"Đang phát hành":preview.ready?"Đủ điều kiện kỹ thuật để phát hành":"Đang bị chặn"}</p>
      {preview.blocking_reasons.map((item,i)=><p key={i} style={{color:"#ac3c2c"}}>⚠ {item}</p>)}
      <p>Quiz cũ: <strong>{preview.legacy_quiz_count}</strong> · Luyện nghe cũ: <strong>{preview.legacy_listening_count}</strong></p>
      <p style={muted}>Lịch sử học viên: {Object.keys(preview.learner_history).length?Object.entries(preview.learner_history).map(([k,v])=>`${k}: ${v}`).join(" · "):"Chưa có bản ghi"}</p>
      {preview.unfinished_supplements.length>0&&<><strong>Phần trong sách chưa hoàn thiện:</strong><ul>{preview.unfinished_supplements.map((s,i)=><li key={i}>{s.title} (PDF {s.source_pdf_page})</li>)}</ul></>}
      {preview.grammar_examples_need_pinyin_review.length>0&&<p style={{color:"#9f392d"}}>Ví dụ ngữ pháp chưa đối chiếu Pinyin: {preview.grammar_examples_need_pinyin_review.join(", ")}. Không được tự bổ sung Pinyin rồi nhận là nguyên văn sách.</p>}
      <ul style={{...muted}}>{preview.notes.map((s,i)=><li key={i}>{s}</li>)}</ul>
      {preview.ready&&<div style={{borderTop:"1px solid #eadfd7",paddingTop:15}}>
        <h3>Xác nhận của Teacher</h3>
        {[
          "Tôi đã đối chiếu nội dung phiên bản này với trang PDF thật.",
          "Tôi hiểu quiz/luyện nghe cũ chỉ là bài luyện bổ trợ, chưa được nhận là nguyên văn sách.",
          "Tôi đồng ý giữ nguyên kết quả và tiến độ học viên; bài đã hoàn thành không bắt học lại.",
          "Tôi đã xem danh sách phần sách chưa trích và không tuyên bố học liệu đã đầy đủ 100%."
        ].map((t,i)=><label key={i} style={{display:"block",marginBottom:12,lineHeight:1.6}}>
          <input type="checkbox" checked={checks[i]} onChange={e=>setChecks(a=>a.map((x,j)=>i===j?e.target.checked:x))} style={{marginRight:8}}/>{t}
        </label>)}
        <button style={{...button,opacity:checks.every(Boolean)&&!busy?1:.5}} disabled={!checks.every(Boolean)||busy} onClick={()=>void activate()}>{busy?"Đang kiểm tra…":"Xác nhận PHÁT HÀNH bản giáo trình"}</button>
      </div>}
      {preview.active_version_id===preview.version_id&&<div style={{marginTop:20}}>
        <button style={{...button,background:"#465063"}} disabled={busy} onClick={()=>void showRevert(preview.lesson_id)}>Xem trước quay về bản cũ</button>
      </div>}
    </section>}
    {revertData?.token&&<section style={{...panel,background:"#fff6ec"}}>
      <h3>Quay về bài đang lưu trong database · Bài #{revertData.lesson_id}</h3>
      <p>{revertData.warning}</p>
      <label style={{display:"block",marginBottom:14}}><input type="checkbox" checked={revertConfirm} onChange={e=>setRevertConfirm(e.target.checked)}/> Tôi xác nhận đưa nội dung học viên về bản cũ.</label>
      <button style={{...button,background:"#9e4034"}} disabled={!revertConfirm||busy} onClick={()=>void revert()}>Xác nhận quay về bản cũ</button>
    </section>}
  </main>;
}
