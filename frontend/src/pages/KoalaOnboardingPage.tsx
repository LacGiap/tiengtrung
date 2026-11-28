import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import hero from "../assets/koala/hero.webp";
import {
  pathData, prettyError, saveSurvey, type Survey, type Goal, type Level, type Skill, type Topic, type Deadline,
} from "../services/learningPathV160";
import "./KoalaExperience.css";

const questions = [
  {title:"Bạn học tiếng Trung để làm gì?",desc:"Chọn mục tiêu quan trọng nhất lúc này.", options:[
    {v:"work",title:"Đi làm",d:"Sử dụng trong công việc hằng ngày",icon:"💼"},
    {v:"hsk",title:"Thi chứng chỉ HSK",d:"Học theo chương trình HSK hiện có",icon:"🎓"},
    {v:"travel",title:"Du lịch Trung Quốc",d:"Đi lại, ăn uống, mua sắm",icon:"✈️"},
    {v:"daily",title:"Giao tiếp hằng ngày",d:"Các tình huống thông dụng nhất",icon:"💬"},
  ]},
  {title:"Trình độ hiện tại của bạn?",desc:"Chọn gần đúng, bạn có thể làm lại khảo sát.",options:[
    {v:"zero",title:"Chưa biết gì",d:"Bắt đầu từ con số 0",icon:"🌱"},
    {v:"pinyin",title:"Biết Pinyin và vài câu chào",d:"Đọc được phiên âm cơ bản",icon:"🗣️"},
    {v:"hsk12",title:"Khoảng HSK 1–2",d:"Giao tiếp được câu ngắn",icon:"📗"},
    {v:"hsk3plus",title:"HSK 3 trở lên",d:"Đọc hiểu đoạn văn ngắn",icon:"📚"},
  ]},
  {title:"Bạn muốn giỏi kỹ năng nào nhất?",desc:"Chọn tối đa hai kỹ năng.",options:[
    {v:"listening",title:"Nghe",d:"Nghe hiểu hội thoại",icon:"🎧"},
    {v:"speaking",title:"Nói và phản xạ",d:"Tự tin giao tiếp",icon:"🎤"},
    {v:"vocabulary",title:"Từ vựng",d:"Ghi nhớ từ mới",icon:"📖"},
    {v:"writing",title:"Viết chữ Hán",d:"Nhận biết và viết chữ",icon:"✍️"},
    {v:"typing",title:"Gõ Pinyin",d:"Gõ tiếng Trung trên máy",icon:"⌨️"},
  ]},
  {title:"Mỗi ngày bạn học được bao lâu?",desc:"Đều đặn quan trọng hơn học nhiều.",options:[
    {v:"5",title:"5 phút",d:"Rất bận",icon:"⏱️"},
    {v:"10",title:"10 phút",d:"Khởi động nhẹ",icon:"🕘"},
    {v:"20",title:"20 phút",d:"Khuyên dùng",icon:"⭐"},
    {v:"30",title:"30 phút trở lên",d:"Tăng tốc",icon:"🚀"},
  ]},
  {title:"Khi nào bạn cần dùng được tiếng Trung?",desc:"Giúp Koa sắp xếp nhịp học phù hợp.",options:[
    {v:"1m",title:"Trong 1 tháng tới",d:"Cần gấp cho công việc hoặc chuyến đi",icon:"⚡"},
    {v:"3m",title:"Trong 1–3 tháng",d:"Có kế hoạch cụ thể",icon:"📆"},
    {v:"flexible",title:"Không gấp",d:"Học dần dần, đều đặn",icon:"🌷"},
  ]},
  {title:"Bạn muốn ưu tiên chủ đề nào?",desc:"Các bài sẽ được lấy từ thư viện đã xuất bản.",options:[
    {v:"office",title:"Văn phòng",d:"Hành chính, đồng nghiệp, cuộc họp",icon:"🏢"},
    {v:"factory",title:"Nhà máy",d:"Sản xuất và an toàn",icon:"🏭"},
    {v:"logistics",title:"Kho vận",d:"Giao nhận và hàng hóa",icon:"📦"},
    {v:"business",title:"Kinh doanh",d:"Khách hàng và mua bán",icon:"💼"},
    {v:"hospitality",title:"Nhà hàng & dịch vụ",d:"Đặt bàn, gọi món",icon:"🍵"},
    {v:"tourism",title:"Du lịch",d:"Khách sạn và di chuyển",icon:"🧳"},
    {v:"hsk",title:"Chỉ học giáo trình HSK",d:"Ưu tiên nền tảng tiếng Trung",icon:"📕"},
  ]},
];

export default function KoalaOnboardingPage(){
  const go = useNavigate();
  const [step,setStep]=useState(-1);
  const [answers,setAnswers]=useState<Partial<Survey>>({skills:[]});
  const [saving,setSaving]=useState(false),[error,setError]=useState("");
  const [name,setName]=useState("bạn");
  useEffect(()=>{let live=true;pathData().then(p=>{if(!live)return;setName(p.account.full_name.split(" ").pop()||"bạn");if(p.survey_completed && p.answers)setAnswers(p.answers);}).catch(()=>{});return()=>{live=false;}},[]);
  const selected = step===0?answers.goal:step===1?answers.level:step===2?null:step===3?String(answers.daily_minutes||""):step===4?answers.deadline:answers.topic;
  const filled = step===2 ? Boolean(answers.skills?.length) : Boolean(selected);
  const select=(value:string)=>{
    if(step===0)setAnswers(a=>({...a,goal:value as Goal}));
    if(step===1)setAnswers(a=>({...a,level:value as Level}));
    if(step===2)setAnswers(a=>({...a,skills:a.skills?.includes(value as Skill)?a.skills.filter(x=>x!==value):[...(a.skills||[]).slice(-1),value as Skill]}));
    if(step===3)setAnswers(a=>({...a,daily_minutes:Number(value) as Survey["daily_minutes"]}));
    if(step===4)setAnswers(a=>({...a,deadline:value as Deadline}));
    if(step===5)setAnswers(a=>({...a,topic:value as Topic}));
    setError("");
  };
  const finish=async()=>{setSaving(true);setError("");try{
    const data:Survey={goal:answers.goal||"daily",level:answers.level||"zero",skills:answers.skills?.length?answers.skills:["speaking"],daily_minutes:answers.daily_minutes||20,deadline:answers.deadline||"flexible",topic:answers.topic||"hsk"};
    await saveSurvey(data);go("/roadmap");
  }catch(e){setError(prettyError(e));}finally{setSaving(false)}};
  const progress=Math.max(0,step+1)/6*100;
  return <div className="koa-onboard">
    <header className="koa-wizard-top"><button className="koa-brand-text" onClick={()=>go("/dashboard")}>中 <strong>ChineseLearning<span>AI</span></strong></button><div className="koa-wizard-track"><div><span>{step<0?"Bắt đầu":`Câu ${step+1}/6`}</span><span>Khoảng 1 phút</span></div><div className="koa-progress"><i style={{width:`${progress}%`}}/></div></div><button className="koa-quiet" onClick={()=>go("/profile")}>Thoát</button></header>
    <div className="koa-float-char koa-float-a" aria-hidden="true">学</div><div className="koa-float-char koa-float-b" aria-hidden="true">中</div><div className="koa-float-char koa-float-c" aria-hidden="true">好</div>
    <div className="koa-onboard-grid"><div className="koa-companion"><div className="koa-bubble">Chào {name}! Mình là <strong>Koa</strong>. {step<0?"Cùng mình chọn một lộ trình thật phù hợp nhé!":"Cậu làm tốt lắm! Chỉ cần chọn điều phù hợp nhất với mình thôi."}</div><img src={hero} alt="Koa, gấu Koala đồng hành học tiếng Trung"/></div>
      <section className="koa-wizard-card" aria-live="polite"><span className="koa-eyebrow">✧ {step<0?"CẬP NHẬT MỤC TIÊU":`CÂU HỎI ${step+1} / 6`}</span>
      {step<0?<><h1>Cập nhật lộ trình<br/>cho {name}</h1><p className="koa-lead">Sáu câu hỏi ngắn giúp Koa hiểu mục tiêu và thói quen học của bạn.</p><div className="koa-benefits"><div>🎯 <span><b>Lộ trình đúng nhu cầu</b><small>Theo ngành nghề, mục tiêu và trình độ</small></span></div><div>🕓 <span><b>Nhịp học vừa sức</b><small>Theo thời gian rảnh mỗi ngày</small></span></div><div>📚 <span><b>Ưu tiên kỹ năng</b><small>Luyện đúng điều bạn muốn cải thiện</small></span></div></div><button className="koa-primary koa-full" onClick={()=>setStep(0)}>Bắt đầu →</button><button className="koa-text-button" onClick={()=>go("/roadmap")}>Giữ nguyên, quay lại</button></>
      :<><h1>{questions[step].title}</h1><p className="koa-lead">{questions[step].desc}</p><div className={`koa-answer-list ${step===5?"koa-answer-tight":""}`}>{questions[step].options.map(o=><button key={o.v} type="button" className={`koa-answer ${step===2?(answers.skills||[]).includes(o.v as Skill)?"koa-answer-selected":"":selected===o.v?"koa-answer-selected":""}`} onClick={()=>select(o.v)}><span className="koa-answer-icon">{o.icon}</span><span><strong>{o.title}</strong><small>{o.d}</small></span><span className="koa-answer-radio" aria-hidden="true">✓</span></button>)}</div>{error&&<p className="koa-error" role="alert">{error}</p>}<div className="koa-wizard-actions"><button className="koa-secondary" onClick={()=>setStep(s=>Math.max(-1,s-1))}>← Quay lại</button>{step<5?<button className="koa-primary" disabled={!filled} onClick={()=>setStep(s=>s+1)}>Tiếp tục →</button>:<button className="koa-primary" disabled={!filled||saving} onClick={finish}>{saving?"Đang lưu...":"Xem lộ trình →"}</button>}</div></>}
      </section></div>
  </div>;
}
