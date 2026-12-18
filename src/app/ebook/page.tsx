"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Download, CheckCircle, ChevronRight, Lock, Sparkles, Users } from "lucide-react";
import Image from "next/image";
import { Sarabun } from "next/font/google";
import { onAuthStateChanged, signInWithPopup, User } from "firebase/auth";
import { auth, googleProvider } from "@/lib/firebase";

const sarabun = Sarabun({
  subsets: ["thai", "latin"],
  weight: ["400", "600", "700", "800"],
});

const CHAPTERS = [
  { part: "Part 1", title: "ตั้งต้นให้ถูก",      sub: "รู้จักตัวเองก่อนไปต่อ",               count: 6  },
  { part: "Part 2", title: "ปลดล็อคความคิด",    sub: "สิ่งที่ขวางอยู่ข้างใน",               count: 9  },
  { part: "Part 3", title: "สร้างและเติบโต",    sub: "เงิน ธุรกิจ และโลกความเป็นจริง",     count: 13 },
  { part: "Part 4", title: "บทเรียนจากหนังสือ", sub: "ไอเดียที่เปลี่ยนมุมมอง",              count: 13 },
];

const HIGHLIGHTS = [
  "41 บทความในการพัฒนาตัวเอง ธุรกิจ ชีวิต",
  "QR Code เชื่อมไปยัง Tools ช่วย Self-awareness",
  "ซื้อครั้งเดียว ดาวน์โหลดได้ตลอด",
  "สมาชิก Lifetime ดาวน์โหลดฟรี",
  "แถมสิทธิ์ PRO ฟรี 1 เดือน",
];

export default function EbookPage() {
  const [errorMsg, setErrorMsg] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [hasAccess, setHasAccess] = useState(false);
  const [accessType, setAccessType] = useState<"lifetime" | "purchase" | null>(null);
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [ebookOwnerCount, setEbookOwnerCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/ebook-count")
      .then(async (response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!cancelled && Number.isInteger(data?.count) && data.count > 0) {
          setEbookOwnerCount(data.count);
        }
      })
      .catch(() => {});

    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setHasAccess(false);
        setAccessType(null);
        setCheckingAccess(false);
      }
    });
    return () => unsubscribeAuth();
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const checkAccess = async () => {
      setCheckingAccess(true);
      try {
        const token = await user.getIdToken();
        const params = new URLSearchParams(window.location.search);
        const sessionId = params.get("session_id");
        if (params.get("checkout") === "success" && sessionId) {
          const confirmRes = await fetch("/api/ebook-confirm", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ sessionId }),
          });
          if (!confirmRes.ok) {
            const data = await confirmRes.json().catch(() => null);
            if (!cancelled) setErrorMsg(data?.error || "ยังยืนยันการชำระเงินไม่สำเร็จ");
          } else {
            window.history.replaceState({}, "", "/ebook");
          }
        } else if (params.get("checkout") === "cancelled") {
          if (!cancelled) setErrorMsg("ยกเลิกการชำระเงินแล้ว สามารถซื้อได้เมื่อต้องการครับ");
          window.history.replaceState({}, "", "/ebook");
        }
        const accessRes = await fetch("/api/ebook-access", { headers: { Authorization: `Bearer ${token}` } });
        const data = await accessRes.json().catch(() => null);
        if (!cancelled) {
          setHasAccess(accessRes.ok && data?.hasAccess === true);
          setAccessType(accessRes.ok ? data?.accessType ?? null : null);
        }
      } catch {
        if (!cancelled) setErrorMsg("ตรวจสอบสถานะการซื้อไม่สำเร็จ กรุณารีเฟรชหน้า");
      } finally {
        if (!cancelled) setCheckingAccess(false);
      }
    };
    void checkAccess();
    return () => { cancelled = true; };
  }, [user]);

  async function handlePurchase() {
    if (!user) {
      await signInWithPopup(auth, googleProvider);
      return;
    }
    setCheckoutLoading(true);
    setErrorMsg("");
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/ebook-checkout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.url) throw new Error(data?.error || "เปิดหน้าชำระเงินไม่สำเร็จ");
      window.location.assign(data.url);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "เปิดหน้าชำระเงินไม่สำเร็จ");
      setCheckoutLoading(false);
    }
  }

  async function handleDownload() {
    if (!user) {
      setErrorMsg("เข้าสู่ระบบเพื่อดาวน์โหลด E-Book ที่ซื้อไว้ครับ");
      return;
    }

    setDownloading(true);
    setErrorMsg("");
    try {
      const token = await user.getIdToken();
      const res = await fetch("/api/ebook-download", {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || "ดาวน์โหลดไม่สำเร็จ ลองใหม่อีกครั้งนะครับ");
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "สร้างก่อนพร้อม.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : "ดาวน์โหลดไม่สำเร็จ ลองใหม่อีกครั้งนะครับ");
    } finally {
      setDownloading(false);
    }
  }

  const form = (
    <AnimatePresence mode="wait">
      {hasAccess ? (
        <motion.div
          key="done"
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          className="rounded-2xl p-8 text-center"
          style={{ background: "#fff", border: "1px solid rgba(123,24,24,0.12)", boxShadow: "0 8px 32px rgba(123,24,24,0.08)" }}
        >
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
            <Sparkles size={22} />
          </div>
          <h2 className="text-lg font-extrabold mb-1">
            {accessType === "lifetime" ? "สมาชิก Lifetime ดาวน์โหลด E-Book ฟรี" : "คุณเป็นเจ้าของ E-Book แล้ว"}
          </h2>
          <p className="text-sm mb-6" style={{ color: "#5a5a5a" }}>
            {accessType === "lifetime" ? "ขอบคุณที่เป็นสมาชิก Lifetime ดาวน์โหลดไฟล์ PDF ได้ทุกเมื่อ" : "ดาวน์โหลดไฟล์ PDF ได้ทุกเมื่อจากหน้านี้"}
          </p>
          {errorMsg && <p className="text-xs text-center mb-3" style={{ color: "#c0392b" }}>{errorMsg}</p>}
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="flex items-center justify-center gap-2 font-extrabold py-4 px-8 rounded-xl text-sm w-full"
            style={{ background: "#7B1818", color: "#fff", opacity: downloading ? 0.65 : 1 }}
          >
            <Download size={16} />
            {downloading ? "กำลังดาวน์โหลด..." : "Download E-Book"}
          </button>
        </motion.div>
      ) : (
        <motion.div
          key="purchase"
          className="rounded-2xl p-6 lg:p-8 space-y-4"
          style={{ background: "#fff", border: "1px solid rgba(123,24,24,0.12)", boxShadow: "0 8px 32px rgba(123,24,24,0.08)" }}
        >
          <div className="text-center">
            <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <Sparkles size={20} />
            </div>
            <h2 className="text-base font-extrabold">เป็นเจ้าของ E-Book</h2>
            <p className="text-sm mt-1" style={{ color: "#5a5a5a" }}>
              จ่ายครั้งเดียว ดาวน์โหลดไฟล์ PDF ได้ตลอด
            </p>
          </div>
          {errorMsg && <p className="text-xs text-center" style={{ color: "#c0392b" }}>{errorMsg}</p>}
          <button
            type="button"
            onClick={handlePurchase}
            disabled={checkoutLoading || checkingAccess}
            className="flex items-center justify-center gap-2 w-full font-extrabold py-4 rounded-xl text-sm"
            style={{ background: "#7B1818", color: "#fff", opacity: checkoutLoading || checkingAccess ? 0.65 : 1 }}
          >
            {checkoutLoading ? "กำลังเปิดหน้าชำระเงิน..." : user ? <><Lock size={15} />ซื้อ E-Book · 450 บาท</> : <>เข้าสู่ระบบเพื่อซื้อ · 450 บาท<ChevronRight size={15} /></>}
          </button>
          <div className="flex flex-wrap justify-center gap-2">
            <span className="rounded-full px-3 py-1.5 text-[11px] font-bold" style={{ background: "rgba(123,24,24,0.07)", color: "#7B1818" }}>
              PRO ฟรี 1 เดือน
            </span>
            <span className="rounded-full px-3 py-1.5 text-[11px] font-bold" style={{ background: "rgba(180,83,9,0.08)", color: "#92400e" }}>
              Lifetime ดาวน์โหลดฟรี
            </span>
          </div>
          <p className="text-[11px] text-center" style={{ color: "#666" }}>
            สมาชิก PRO ได้เดือนโบนัสต่อท้ายสิทธิ์เดิม · ชำระผ่านบัตรหรือ PromptPay
          </p>
          <p className="text-[11px] text-center leading-relaxed" style={{ color: "#666" }}>
            คืนเงินเต็มจำนวนได้ภายใน 7 วัน · <a href="mailto:upskillwithfuii@gmail.com" className="font-bold underline underline-offset-2" style={{ color: "#7B1818" }}>ติดต่อเรา</a>
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div className={sarabun.className} style={{ background: "#faf9f7", minHeight: "100vh", color: "#1a1a1a" }}>

      {/* Top bar */}
      <div style={{ height: 5, background: "#7B1818" }} />

      <div className="max-w-5xl mx-auto px-6 py-12 lg:py-16">

        {/* ── Desktop: 2-col  Mobile: 1-col ── */}
        <div className="lg:grid lg:grid-cols-5 lg:gap-20 lg:items-start">

          {/* ── LEFT COL (cover + info) ── */}
          <div className="lg:col-span-2 flex flex-col items-center lg:items-center lg:sticky lg:top-16">

            {/* Cover with glow */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-8 rounded-2xl overflow-hidden w-44 lg:w-64"
              style={{ boxShadow: "0 24px 64px rgba(123,24,24,0.25), 0 4px 16px rgba(123,24,24,0.1)" }}
            >
              <Image
                src="/ebook-cover.png"
                alt="สร้างก่อนพร้อม"
                width={256}
                height={362}
                className="w-full h-auto"
              />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
              className="text-center w-full"
            >
              <div
                className="inline-block text-xs font-extrabold tracking-widest uppercase px-3 py-1 rounded-full mb-4"
                style={{ background: "rgba(123,24,24,0.08)", color: "#7B1818" }}
              >
                E-BOOK · 450 บาท
              </div>
              <h1 className="text-3xl lg:text-3xl font-extrabold leading-tight mb-3">
                สร้างก่อนพร้อม
              </h1>
              <p style={{ color: "#5a5a5a" }} className="text-sm leading-relaxed">
                41 บทความพัฒนาตัวเอง<br className="hidden lg:block" /> จากคนธรรมดาที่เริ่มต้นแม้ยังไม่พร้อม
              </p>

              {ebookOwnerCount !== null && (
                <div className="inline-flex items-center gap-1.5 mt-3 px-3 py-1.5 rounded-full text-xs font-bold" style={{ background: "rgba(123,24,24,0.08)", color: "#7B1818" }}>
                  <Users size={13} />
                  มีผู้เป็นเจ้าของ E-Book แล้ว {ebookOwnerCount.toLocaleString("th-TH")} คน
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                <motion.div
                  initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold"
                  style={{ background: "rgba(123,24,24,0.08)", color: "#7B1818" }}
                >
                  <Sparkles size={12} />
                  ราคา 450 บาท ซื้อครั้งเดียว
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 1 }} transition={{ delay: 0.2 }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold"
                  style={{ background: "rgba(123,24,24,0.08)", color: "#7B1818" }}
                >
                  <Lock size={12} />
                  ดาวน์โหลดหลังชำระเงิน
                </motion.div>
              </div>

              {/* Highlights — desktop only */}
              <div className="hidden lg:block mt-8 space-y-3 text-left">
                {HIGHLIGHTS.map((h, i) => (
                  <div key={i} className="flex items-start gap-3">
                    <CheckCircle size={14} style={{ color: "#7B1818", flexShrink: 0, marginTop: 3 }} />
                    <span className="text-sm" style={{ color: "#3a3a3a" }}>{h}</span>
                  </div>
                ))}
              </div>

            </motion.div>
          </div>

          {/* ── RIGHT COL (form + chapters) ── */}
          <div className="lg:col-span-3 mt-10 lg:mt-2">

            {/* Highlights — mobile only */}
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}
              className="lg:hidden space-y-3 mb-6"
            >
              {HIGHLIGHTS.map((h, i) => (
                <div key={i} className="flex items-start gap-3">
                  <CheckCircle size={15} style={{ color: "#7B1818", flexShrink: 0, marginTop: 2 }} />
                  <span className="text-sm" style={{ color: "#3a3a3a" }}>{h}</span>
                </div>
              ))}
            </motion.div>

            {/* Divider mobile */}
            <div className="lg:hidden mb-6">
              <div style={{ height: 1, background: "rgba(123,24,24,0.12)" }} />
            </div>

            {/* Form */}
            <motion.div
              initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}
              className="mb-8"
            >
              {form}
            </motion.div>

            {/* Chapters */}
            <div>
              <div
                className="text-xs font-extrabold tracking-widest uppercase mb-4"
                style={{ color: "#7B1818" }}
              >
                เนื้อหาในเล่ม
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CHAPTERS.map((c, i) => (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.3 + i * 0.06 }}
                    className="rounded-xl px-5 py-4 flex items-center justify-between transition-shadow hover:shadow-md cursor-default"
                    style={{ background: "#fff", border: "1px solid rgba(123,24,24,0.08)" }}
                  >
                    <div>
                      <div className="text-xs font-extrabold uppercase tracking-widest mb-1" style={{ color: "#7B1818" }}>
                        {c.part}
                      </div>
                      <div className="font-bold text-sm" style={{ color: "#1a1a1a" }}>{c.title}</div>
                      <div className="text-xs mt-0.5" style={{ color: "#5a5a5a" }}>{c.sub}</div>
                    </div>
                    <div className="text-xs ml-4 shrink-0" style={{ color: "#aaa" }}>{c.count} บทความ</div>
                  </motion.div>
                ))}
              </div>
            </div>

            {/* Author — below chapters on all screen sizes */}
            <div
              className="mt-6 rounded-2xl p-6"
              style={{ background: "#fff", border: "1px solid rgba(123,24,24,0.08)", boxShadow: "0 2px 12px rgba(0,0,0,0.04)" }}
            >
              <div className="text-xs font-extrabold tracking-widest uppercase mb-3" style={{ color: "#7B1818" }}>
                เกี่ยวกับผู้เขียน
              </div>
              <p className="text-sm leading-relaxed" style={{ color: "#3a3a3a" }}>
                <span className="font-extrabold" style={{ color: "#1a1a1a" }}>ฟุ้ย</span>{" "}
                — จบวิศวกรรมคอมพิวเตอร์จากจุฬาฯ เคยแข่งโปรแกรมโอลิมปิกระดับชาติ
                ผ่านงานด้านการตลาด และลองผิดลองถูกจนสร้าง Web App ด้วยตัวเองได้ แม้ไม่เคยทำมาก่อน
              </p>
              <a
                href="https://upskilleveryday.com"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 flex items-center gap-1 text-xs font-bold"
                style={{ color: "#7B1818" }}
              >
                upskilleveryday.com <ChevronRight size={11} />
              </a>
            </div>

          </div>
        </div>
      </div>

      {/* Bottom bar */}
      <div style={{ height: 5, background: "#7B1818" }} />
    </div>
  );
}
