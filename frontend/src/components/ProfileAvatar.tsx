import { createContext, useContext, useEffect, useRef, useState } from "react";
import { apiRequest } from "../services/api";
import fallback from "../assets/koala/face.webp";

export const AvatarContext = createContext({ src: fallback, update: (_src: string) => {} });

export function useAccountAvatar() {
  const token = localStorage.getItem("access_token");
  const [saved, setSaved] = useState<{token: string | null; src: string}>();
  const version = useRef(0);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const revision = version.current;
    apiRequest("/profile/avatar", {signal: controller.signal}).then(data => {
      if (!controller.signal.aborted && revision === version.current) setSaved({ token, src: data.avatar || fallback });
    }).catch(() => {});
    return () => controller.abort();
  }, [token]);
  return { src: saved?.token === token ? saved.src : fallback, update: (src: string) => {
    version.current++; setSaved({token, src});
  } };
}

export default function ProfileAvatar() {
  const {src, update} = useContext(AvatarContext);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  async function save() {
    if (!file || busy) return;
    setBusy(true); setStatus("");
    const form = new FormData();
    form.append("file", file);
    try {
      const data = await apiRequest("/profile/avatar", {method:"PUT", body:form});
      update(data.avatar); setFile(undefined); setStatus("Đã lưu ảnh đại diện.");
    } catch (e) { setStatus(e instanceof Error ? e.message : "Chưa lưu được ảnh."); }
    finally { setBusy(false); }
  }
  return <div className="koa-avatar-editor">
    <div className="koa-avatar-large"><img src={preview || src} alt={preview ? "Xem trước ảnh đại diện" : "Ảnh đại diện của bạn"} /></div>
    <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label="Chọn ảnh đại diện"
      onChange={e => {
        const next = e.target.files?.[0]; e.target.value = "";
        if (!next) return;
        setStatus("");
        if (!["image/jpeg","image/png","image/webp"].includes(next.type) || next.size > 5*1024*1024) {
          setStatus("Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB."); return;
        }
        setFile(next);
      }} />
    {file ? <div><button type="button" className="koa-primary" disabled={busy} onClick={save}>{busy ? "Đang lưu…" : "Lưu ảnh"}</button>
      <button type="button" className="koa-secondary" disabled={busy} onClick={() => {setFile(undefined); setStatus("");}}>Hủy</button></div> :
      <button type="button" className="koa-secondary" onClick={() => input.current?.click()}>Đổi ảnh đại diện</button>}
    <small role="status">{status}</small>
  </div>;
}
