"use client";

import { useState, useEffect } from "react";
import { db, app } from "@/lib/firebase";
import {
  collection, addDoc, getDocs, query, orderBy,
  doc, updateDoc, deleteDoc, writeBatch
} from "firebase/firestore";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import { useRouter } from "next/navigation";
import { mockArticles } from "@/constants/article";
import { Loader2, Plus, Save, Trash2, RefreshCw, ChevronLeft, Pencil, X } from "lucide-react";
import Link from "next/link";

const ADMIN_EMAILS = Array.from(new Set(["emotion.tuii@gmail.com", "upskillwithfuii@gmail.com", ...(process.env.NEXT_PUBLIC_ADMIN_EMAILS ?? "").toLowerCase().split(",")].filter(Boolean)));

export default function LibraryAdmin() {
  const [articles, setArticles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [editingArticleId, setEditingArticleId] = useState<string | null>(null);
  const router = useRouter();

  // Form State
  const [formData, setFormData] = useState({
    title: "",
    slug: "",
    excerpt: "",
    summary: "",
    category: "พัฒนาตัวเอง",
    readTime: "5 นาที",
    date: new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }),
    content: ""
  });

  const fetchArticles = async () => {
    setLoading(true);
    try {
      const q = query(collection(db, "articles"), orderBy("id", "desc"));
      const snapshot = await getDocs(q);
      const data = snapshot.docs.map(doc => ({ ...doc.data(), firestoreId: doc.id }));
      setArticles(data);
    } catch (error) {
      console.error("Error fetching articles:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const auth = getAuth(app);
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user && user.email && ADMIN_EMAILS.includes(user.email.toLowerCase())) {
        setIsAuthorized(true);
      } else {
        router.push("/library");
      }
      setAuthChecked(true);
    });
    return () => unsubscribe();
  }, [router]);

  useEffect(() => {
    if (isAuthorized) fetchArticles();
  }, [isAuthorized]);

  const handleMigrate = async () => {
    if (!confirm("ยืนยันการนำเข้าบทความ Mock ทั้งหมดไปที่ Firestore?")) return;
    setIsSaving(true);
    try {
      const batch = writeBatch(db);
      mockArticles.forEach((article) => {
        const docRef = doc(collection(db, "articles"));
        batch.set(docRef, article);
      });
      await batch.commit();
      alert("นำเข้าข้อมูลสำเร็จ!");
      fetchArticles();
    } catch (error) {
      alert("เกิดข้อผิดพลาดในการนำเข้า");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      if (editingArticleId) {
        await updateDoc(doc(db, "articles", editingArticleId), formData);
        alert("อัปเดตบทความสำเร็จ!");
      } else {
        const nextId = articles.length > 0 ? Math.max(...articles.map(a => a.id || 0)) + 1 : 1;
        await addDoc(collection(db, "articles"), { ...formData, id: nextId });
        alert("บันทึกบทความสำเร็จ!");
      }
      setEditingArticleId(null);
      setFormData({
        title: "",
        slug: "",
        excerpt: "",
        summary: "",
        category: "พัฒนาตัวเอง",
        readTime: "5 นาที",
        date: new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }),
        content: ""
      });
      fetchArticles();
    } catch (error) {
      alert("เกิดข้อผิดพลาดในการบันทึก");
    } finally {
      setIsSaving(false);
    }
  };

  const startEditing = (article: any) => {
    setEditingArticleId(article.firestoreId);
    setFormData({
      title: article.title ?? "",
      slug: article.slug ?? "",
      excerpt: article.excerpt ?? article.description ?? "",
      summary: article.summary ?? "",
      category: article.category ?? "พัฒนาตัวเอง",
      readTime: article.readTime ?? "5 นาที",
      date: article.date ?? "",
      content: article.content ?? "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEditing = () => {
    setEditingArticleId(null);
    setFormData({
      title: "", slug: "", excerpt: "", summary: "", category: "พัฒนาตัวเอง", readTime: "5 นาที",
      date: new Date().toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" }), content: "",
    });
  };

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = async (firestoreId: string) => {
    if (!firestoreId) {
      alert("ไม่พบ ID ของบทความในระบบ");
      return;
    }
    
    if (!confirm("ยืนยันการลบบทความนี้? ข้อมูลจะหายไปถาวร")) return;
    
    setDeletingId(firestoreId);
    console.log("Attempting to delete article with firestoreId:", firestoreId);
    
    try {
      await deleteDoc(doc(db, "articles", firestoreId));
      console.log("Delete successful");
      await fetchArticles();
    } catch (error: any) {
      console.error("Error deleting article:", error);
      alert(`ลบไม่สำเร็จ: ${error.message}`);
    } finally {
      setDeletingId(null);
    }
  };

  if (!authChecked || !isAuthorized) {
    return (
      <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center text-white font-sans">
        <Loader2 className="animate-spin text-amber-500" size={32} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-slate-200 p-6 md:p-10 font-sans">
      <div className="max-w-6xl mx-auto">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-12">
          <div>
            <Link href="/library" className="flex items-center gap-2 text-slate-500 hover:text-white mb-4 text-xs font-black uppercase tracking-widest transition-colors">
              <ChevronLeft size={16} /> Back to Library
            </Link>
            <h1 className="text-4xl font-black text-white">จัดการคลังสมอง</h1>
            <p className="text-slate-500 mt-2">เพิ่ม/แก้ไข บทความพรีเมียมโดยไม่ต้อง Deploy</p>
          </div>
          <div className="flex items-center gap-3">
            <button 
              onClick={handleMigrate}
              disabled={isSaving}
              className="flex items-center gap-2 px-6 py-3 bg-white/5 border border-white/10 rounded-2xl text-xs font-black hover:bg-white/10 transition-all"
            >
              <RefreshCw size={14} className={isSaving ? "animate-spin" : ""} /> IMPORT MOCK DATA
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
          
          {/* Form Section */}
          <div className="bg-[#111] p-8 rounded-[2.5rem] border border-white/5">
            <h2 className="text-xl font-black text-white mb-8 flex items-center gap-2">
              {editingArticleId ? <Pencil size={20} className="text-amber-500" /> : <Plus size={20} className="text-amber-500" />}
              {editingArticleId ? "แก้ไขบทความ" : "เพิ่มบทความใหม่"}
            </h2>
            {editingArticleId && <button type="button" onClick={cancelEditing} className="mb-5 inline-flex items-center gap-2 text-xs text-slate-400 hover:text-white"><X size={14} /> ยกเลิกการแก้ไข</button>}
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">หัวข้อบทความ</label>
                  <input 
                    required
                    type="text" 
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 outline-none focus:border-amber-500/50"
                    placeholder="ใส่ชื่อบทความ..."
                    value={formData.title}
                    onChange={(e) => setFormData({...formData, title: e.target.value})}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Slug (URL)</label>
                  <input 
                    required
                    type="text" 
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 outline-none focus:border-amber-500/50"
                    placeholder="เช่น let-them-theory"
                    value={formData.slug}
                    onChange={(e) => setFormData({...formData, slug: e.target.value})}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">หมวดหมู่</label>
                  <select 
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 outline-none focus:border-amber-500/50"
                    value={formData.category}
                    onChange={(e) => setFormData({...formData, category: e.target.value})}
                  >
                    <option value="หนังสือ">หนังสือ</option>
                    <option value="พัฒนาตัวเอง">พัฒนาตัวเอง</option>
                    <option value="การเงิน & ลงทุน">การเงิน & ลงทุน</option>
                    <option value="ธุรกิจ">ธุรกิจ</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">เวลาอ่าน</label>
                  <input 
                    type="text" 
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 outline-none focus:border-amber-500/50"
                    placeholder="เช่น 5 นาที"
                    value={formData.readTime}
                    onChange={(e) => setFormData({...formData, readTime: e.target.value})}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">วันที่</label>
                  <input 
                    type="text" 
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 outline-none focus:border-amber-500/50"
                    value={formData.date}
                    onChange={(e) => setFormData({...formData, date: e.target.value})}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">คำโปรย (Excerpt)</label>
                <textarea 
                  required
                  rows={2}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 outline-none focus:border-amber-500/50"
                  placeholder="ข้อความสั้นๆ สำหรับหน้า List..."
                  value={formData.excerpt}
                  onChange={(e) => setFormData({...formData, excerpt: e.target.value})}
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">สรุปบทความ (Summary)</label>
                <textarea 
                  required
                  rows={2}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 outline-none focus:border-amber-500/50"
                  placeholder="ข้อความสรุปในตอนท้าย (ใช้รับ XP)..."
                  value={formData.summary}
                  onChange={(e) => setFormData({...formData, summary: e.target.value})}
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500">เนื้อหาหลัก (Markdown)</label>
                <textarea 
                  required
                  rows={10}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 outline-none focus:border-amber-500/50 font-mono text-sm"
                  placeholder="เขียนเนื้อหาแบบ Markdown ที่นี่..."
                  value={formData.content}
                  onChange={(e) => setFormData({...formData, content: e.target.value})}
                />
              </div>

              <button 
                type="submit" 
                disabled={isSaving}
                className="w-full bg-amber-500 text-black font-black py-4 rounded-2xl hover:bg-amber-400 transition-all flex items-center justify-center gap-2"
              >
                {isSaving ? <Loader2 className="animate-spin" size={20} /> : <><Save size={20} /> {editingArticleId ? "บันทึกการแก้ไข" : "บันทึกและโพสต์บทความ"}</>}
              </button>
            </form>
          </div>

          {/* List Section */}
          <div className="space-y-6">
            <h2 className="text-xl font-black text-white flex items-center justify-between">
              บทความทั้งหมด ({articles.length})
              <button onClick={fetchArticles} className="p-2 hover:bg-white/5 rounded-full transition-colors">
                <RefreshCw size={16} />
              </button>
            </h2>
            
            {loading ? (
              <div className="flex justify-center py-20">
                <Loader2 className="animate-spin text-amber-500" size={32} />
              </div>
            ) : (
              <div className="space-y-4 max-h-[800px] overflow-y-auto pr-2 no-scrollbar">
                {articles.map((article) => (
                  <div key={article.firestoreId} className="bg-[#161616] border border-white/5 p-5 rounded-2xl group">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-[8px] font-black bg-white/10 px-2 py-0.5 rounded text-slate-400 uppercase tracking-widest">ID: {article.id}</span>
                          <span className="text-[8px] font-black bg-amber-500/10 text-amber-500 px-2 py-0.5 rounded uppercase tracking-widest">{article.category}</span>
                        </div>
                        <h3 className="font-bold text-white group-hover:text-amber-400 transition-colors">{article.title}</h3>
                        <p className="text-[10px] text-slate-500 mt-1">{article.slug}</p>
                      </div>
                      <div className="flex items-center gap-1">
                      <button type="button" onClick={() => startEditing(article)} className="p-2 rounded-xl text-slate-500 hover:text-amber-400 hover:bg-amber-500/10" aria-label={`แก้ไข ${article.title}`}>
                        <Pencil size={16} />
                      </button>
                      <button 
                        disabled={deletingId === article.firestoreId}
                        onClick={() => handleDelete(article.firestoreId)}
                        className={`p-2 rounded-xl transition-all ${
                          deletingId === article.firestoreId 
                            ? "bg-rose-500/20 text-rose-500" 
                            : "text-slate-600 hover:text-rose-500 hover:bg-rose-500/10"
                        }`}
                      >
                        {deletingId === article.firestoreId ? (
                          <Loader2 size={16} className="animate-spin" />
                        ) : (
                          <Trash2 size={16} />
                        )}
                      </button>
                      </div>
                    </div>
                  </div>
                ))}
                
                {articles.length === 0 && (
                  <div className="text-center py-20 border border-dashed border-white/10 rounded-3xl">
                    <p className="text-slate-500 text-sm">ยังไม่มีบทความใน Firestore</p>
                    <p className="text-[10px] text-slate-600 mt-2 uppercase tracking-widest">กด IMPORT ด้านบนเพื่อดึงข้อมูล Mock</p>
                  </div>
                )}
              </div>
            )}
          </div>

        </div>

      </div>
    </div>
  );
}
