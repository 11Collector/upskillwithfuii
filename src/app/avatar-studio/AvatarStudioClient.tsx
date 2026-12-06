"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged, User } from "firebase/auth";
import { ArrowLeft, Check, ImagePlus, LoaderCircle, RefreshCw, Sparkles, Trash2, Upload } from "lucide-react";
import { auth } from "@/lib/firebase";

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

export default function AvatarStudioClient() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [user, setUser] = useState<User | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const [generatedUrl, setGeneratedUrl] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  useEffect(() => {
    if (!photo) {
      setPhotoUrl("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const handlePhoto = (file?: File) => {
    if (!file) return;
    setError("");
    setGeneratedUrl("");
    setConsent(false);
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("เลือกรูป JPG, PNG หรือ WebP นะครับ");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setError("รูปมีขนาดเกิน 5 MB ลองเลือกรูปที่เล็กกว่านี้ครับ");
      return;
    }
    setPhoto(file);
  };

  const clearPhoto = () => {
    setPhoto(null);
    setGeneratedUrl("");
    setConsent(false);
    setError("");
    if (inputRef.current) inputRef.current.value = "";
  };

  const generateAvatar = async () => {
    if (!photo || !consent || !user || busy) return;
    setBusy(true);
    setError("");
    try {
      const token = await user.getIdToken();
      const formData = new FormData();
      formData.append("photo", photo);
      const response = await fetch("/api/avatar/generate", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "สร้างอวาตาร์ไม่สำเร็จ ลองอีกครั้งนะครับ");
      setGeneratedUrl(`data:image/png;base64,${result.image}`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "สร้างอวาตาร์ไม่สำเร็จ ลองอีกครั้งนะครับ");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 px-4 pb-24 pt-6 text-white sm:px-8 sm:pt-10">
      <div className="mx-auto max-w-5xl">
        <Link href="/dashboard" className="inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold text-slate-300 transition hover:bg-white/10 hover:text-white">
          <ArrowLeft size={17} /> กลับสู่ Dashboard
        </Link>

        <header className="mx-auto mb-8 mt-8 max-w-2xl text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-cyan-400 text-white shadow-lg shadow-violet-950/40">
            <Sparkles size={25} />
          </div>
          <p className="text-xs font-black uppercase tracking-[0.25em] text-violet-300">Avatar Studio · ทดลอง</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">สร้างอวาตาร์ในแบบของคุณ</h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-400 sm:text-base">
            อัปโหลดรูป แล้วลองแปลงเป็นตัวละครพิกเซลที่ยังมีเอกลักษณ์คล้ายคุณ เสื้อผ้าพิเศษยังไม่รวมในเวอร์ชันทดลองนี้
          </p>
        </header>

        <section className="grid gap-5 rounded-[2rem] border border-white/10 bg-slate-900/80 p-4 shadow-2xl shadow-black/30 sm:p-7 lg:grid-cols-[1fr_1fr] lg:gap-8">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-extrabold">1. เลือกรูปถ่าย</h2>
              {photo && <button onClick={clearPhoto} className="inline-flex min-h-10 items-center gap-1 rounded-xl px-3 text-xs font-bold text-slate-400 hover:bg-white/5 hover:text-white"><Trash2 size={14} /> ลบรูป</button>}
            </div>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="group flex min-h-[270px] w-full flex-col items-center justify-center overflow-hidden rounded-[1.5rem] border border-dashed border-slate-600 bg-slate-950/70 p-5 text-center transition hover:border-violet-400 hover:bg-slate-950"
            >
              {photoUrl ? (
                <img src={photoUrl} alt="รูปที่เลือกสำหรับสร้างอวาตาร์" className="max-h-[340px] w-full rounded-xl object-contain" />
              ) : (
                <>
                  <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-800 text-violet-300 transition group-hover:scale-105"><ImagePlus size={25} /></span>
                  <span className="font-extrabold">แตะเพื่อเลือกรูป</span>
                  <span className="mt-2 text-xs text-slate-500">แนะนำรูปหน้าตรง แสงชัด เห็นใบหน้าคนเดียว</span>
                  <span className="mt-1 text-[11px] text-slate-600">JPG, PNG หรือ WebP · ไม่เกิน 5 MB</span>
                </>
              )}
            </button>
            <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => handlePhoto(event.target.files?.[0])} />
            {photo && <p className="mt-2 truncate text-xs text-slate-500">{photo.name}</p>}
          </div>

          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-extrabold">2. ดูตัวอย่างอวาตาร์</h2>
              {generatedUrl && <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300"><Check size={14} /> สร้างแล้ว</span>}
            </div>
            <div className="relative flex min-h-[270px] items-center justify-center overflow-hidden rounded-[1.5rem] border border-white/5 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-slate-800 via-slate-900 to-slate-950 p-5">
              {generatedUrl ? (
                <img src={generatedUrl} alt="อวาตาร์ที่สร้างจากรูปถ่าย" className="max-h-[340px] w-full object-contain" />
              ) : busy ? (
                <div className="flex flex-col items-center text-center text-violet-200"><LoaderCircle className="animate-spin" size={34} /><p className="mt-4 font-bold">กำลังสร้างอวาตาร์…</p><p className="mt-1 text-xs text-slate-500">อาจใช้เวลาสักครู่</p></div>
              ) : (
                <div className="flex flex-col items-center text-center text-slate-600"><Upload size={28} /><p className="mt-3 text-sm font-bold">ผลงานที่สร้างจะแสดงตรงนี้</p></div>
              )}
            </div>
            {generatedUrl && <button onClick={generateAvatar} disabled={busy} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-xs font-bold text-violet-200 hover:bg-violet-400/10 disabled:opacity-50"><RefreshCw size={14} /> สร้างใหม่</button>}
          </div>

          <div className="lg:col-span-2">
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-700 bg-slate-950/50 p-4 text-sm leading-6 text-slate-300">
              <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 h-4 w-4 accent-violet-500" />
              <span>ยินยอมส่งรูปที่เลือกไปยัง OpenAI เพื่อประมวลผลและสร้างอวาตาร์ รูปต้นฉบับจะไม่ถูกบันทึกไว้ในบัญชีโดยต้นแบบนี้</span>
            </label>
            {!user && <p className="mt-3 text-xs text-amber-300">เข้าสู่ระบบก่อน จึงจะกดสร้างอวาตาร์ได้</p>}
            {error && <p role="alert" className="mt-3 rounded-xl border border-rose-400/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{error}</p>}
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-5 text-slate-500">ต้นแบบนี้แสดงผลงานชั่วคราว ยังไม่เปลี่ยนอวาตาร์ในบัญชีและไม่มีการเรียกเก็บเงิน</p>
              <button
                onClick={generatedUrl ? clearPhoto : generateAvatar}
                disabled={!photo || !consent || !user || busy}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-6 font-extrabold text-white shadow-lg shadow-violet-950/40 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busy ? <LoaderCircle className="animate-spin" size={18} /> : generatedUrl ? <RefreshCw size={18} /> : <Sparkles size={18} />}
                {busy ? "กำลังสร้าง…" : generatedUrl ? "เริ่มทดลองใหม่" : "สร้างอวาตาร์ตัวอย่าง"}
              </button>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
