import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../services/api";
import "./TeacherTopicV15Page.css";

type Word = { hanzi:string; pinyin:string; meaning_vi:string };
type Row = { course_code:string;lesson_number:number;lesson_id:number|null;title:string;kind:"supplement"|"new_lesson";status:string;current_vocabulary:number;target_vocabulary:number;proposed_words:Word[];is_published:boolean };
type Preview = { data_version:string;courses_detected:number;items:Row[];summary:{create_draft:number;already_exists:number;can_supplement:number;needs_review:number;blocked_or_other:number};notice:string };
const desc=(e:unknown)=>e instanceof Error?e.message:"Không thể thực hiện thao tác.";
const statusText:Record<string,string>={create_draft:"Sẵn sàng nhập nháp",already_exists:"Bài đã tồn tại",can_supplement:"Có thể bổ sung từ",needs_review:"Đang xuất bản — cần đưa về nháp",already_sufficient:"Đã đủ từ",missing_course:"Thiếu khóa chủ đề gốc",missing_lesson:"Thiếu bài gốc",title_mismatch:"Tên bài đã chỉnh sửa — kiểm tra thủ công"};
export default function TeacherTopicV15Page(){
  const navigate=useNavigate();
  const [data,setData]=useState<Preview|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [course,setCourse]=useState("all");
  const [expanded,setExpanded]=useState<string|null>(null);
  const reload=useCallback(async()=>{
    setLoading(true);setError("");
    try{setData(await apiRequest("/teacher/topic-v15/preview") as Preview);}catch(e){setError(desc(e));}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{void reload();},[reload]);
  const groups=useMemo(()=>Array.from(new Set((data?.items||[]).map(x=>x.course_code))),[data]);
  const rows=useMemo(()=>(data?.items||[]).filter(r=>course==="all"||r.course_code===course),[data,course]);
  async function create(){
    if(!window.confirm("Nhập bài 6–10 của 6 khóa chủ đề thành bản NHÁP?\n\nKhông sửa Bài 1–5, không xuất bản và không xóa tiến độ học viên."))return;
    setBusy(true);setError("");setNotice("");
    try{const out=await apiRequest("/teacher/topic-v15/import-new",{method:"POST"}) as {lessons_created:number;words_created:number;quizzes_created:number};setNotice(`Đã tạo ${out.lessons_created} bài nháp, ${out.words_created} từ và ${out.quizzes_created} câu trắc nghiệm. Không bài nào tự xuất bản.`);await reload();}catch(e){setError(desc(e));}finally{setBusy(false);}
  }
  async function supplement(row:Row){
    if(!row.lesson_id || row.status!=="can_supplement")return;
    const expected=`BO SUNG BAI ${row.lesson_id}`;
    const confirm=window.prompt(`Thêm 4 từ mới vào Bài ${row.lesson_number} (${row.title})?\nKhông thay nội dung hiện có và không tự xuất bản.\n\nNhập chính xác: ${expected}`);
    if(confirm===null)return;
    setBusy(true);setError("");setNotice("");
    try{const out=await apiRequest(`/teacher/topic-v15/supplements/${row.lesson_id}`,{method:"POST",body:JSON.stringify({confirmation:confirm})}) as {words_added:number;vocabulary_count:number};setNotice(`Bài ${row.lesson_number}: thêm ${out.words_added} từ, hiện có ${out.vocabulary_count} từ. Teacher kiểm tra trước khi xuất bản.`);await reload();}catch(e){setError(desc(e));}finally{setBusy(false);}
  }
  return <div className="tv15-shell"><header className="tv15-top"><button onClick={()=>navigate("/teacher/lessons")}>← Quản lý giáo trình</button><span>TEACHER CENTER · V15.1</span><button onClick={()=>navigate("/teacher/topic-batch")}>✓ Kiểm duyệt hàng loạt</button></header><main className="tv15-main"><div className="tv15-head"><div><span className="tv15-chip">✦ QUẢN LÝ HỌC LIỆU CHỦ ĐỀ</span><h1>Mở rộng thư viện lên <em>60 bài</em></h1><p>Mỗi khóa có 10 bài; bài mới có 9 từ, hội thoại và 5 câu luyện tập. Học liệu tự biên soạn luôn chờ Teacher kiểm duyệt.</p></div><div className="tv15-head-number">6 <small>KHÓA HỌC</small></div></div>
    {loading&&<p className="tv15-notice">Đang kiểm tra database và bộ dữ liệu V15...</p>}{error&&<p className="tv15-error" role="alert">{error}</p>}{notice&&<p className="tv15-success" role="status">{notice}</p>}
    {data&&<><div className="tv15-stats"><div><small>Khóa được tìm thấy</small><strong>{data.courses_detected}/6</strong></div><div><small>Bài mới cần nhập</small><strong>{data.summary.create_draft}</strong></div><div><small>Bài 1–5 có thể bổ sung</small><strong>{data.summary.can_supplement}</strong></div><div><small>Bài đang xuất bản cần duyệt</small><strong>{data.summary.needs_review}</strong></div></div>
    <section className="tv15-actions"><div><h2>Nhập 30 bài mới dưới dạng nháp</h2><p>Bấm nhập chỉ tạo những bài 6–10 chưa tồn tại. Mọi bài hiện có giữ nguyên ID và dữ liệu. Có thể chạy lại mà không tạo trùng.</p></div><button disabled={busy || data.courses_detected!==6||!data.summary.create_draft} onClick={()=>void create()}>{busy?"Đang cập nhật...":"Nhập bài 6–10 →"}</button></section>
    <div className="tv15-filter"><h2>Rà soát bài 1–10</h2><select value={course} onChange={e=>setCourse(e.target.value)}><option value="all">Tất cả khóa chủ đề</option>{groups.map(c=><option key={c} value={c}>{c}</option>)}</select></div>
    <div className="tv15-list">{rows.map(r=>{const id=`${r.course_code}-${r.lesson_number}`;return <article className="tv15-row" key={id}><div className="tv15-row-top"><span className="tv15-no">{String(r.lesson_number).padStart(2,"0")}</span><div className="tv15-details"><strong>{r.title}</strong><small>{r.course_code} · {r.kind==="new_lesson"?"Bài mới":"Bài cũ bổ sung"} · {r.current_vocabulary} từ hiện tại / mục tiêu {r.target_vocabulary}</small></div><span className={`tv15-status ${r.status}`}>{statusText[r.status]||r.status}</span><button className="tv15-view" onClick={()=>setExpanded(expanded===id?null:id)}>{expanded===id?"Thu gọn":"Xem từ đề xuất"} ↓</button>{r.status==="can_supplement"&&<button className="tv15-add" disabled={busy} onClick={()=>void supplement(r)}>+ Bổ sung từ</button>}</div>{expanded===id&&<div className="tv15-words">{r.proposed_words.map(w=><div key={w.hanzi}><b>{w.hanzi}</b><span>{w.pinyin}</span><small>{w.meaning_vi}</small></div>)}</div>}{r.status==="needs_review"&&<p className="tv15-warn">Bài đã xuất bản nên V15 không tự chỉnh. Teacher cần đưa bài về nháp và xác nhận sau khi kiểm tra lịch sử học viên; không đặt lại tiến độ tự động.</p>}</article>})}</div>
    <div className="tv15-foot">Lưu ý: 30 bài cũ có nội dung riêng do Teacher chỉnh sửa sẽ không bị ghi đè. Các bản nháp mới chỉ xuất hiện cho học viên sau khi Teacher kiểm duyệt, xuất bản và khóa học được kích hoạt.</div></>}
  </main></div>;
}
