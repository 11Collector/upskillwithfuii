"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Send, Sparkles, ArrowLeft, Bot, User as UserIcon,
  MessageSquare, History, Zap, BrainCircuit, Lightbulb, Target, TrendingUp,
  AlertCircle, Lock, Battery, Plus, Crown, Copy, Check, Loader2, Brain
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { db, auth } from "@/lib/firebase";
import { doc, getDoc, getDocs, collection, query, where, orderBy, limit, setDoc, increment, addDoc, serverTimestamp, onSnapshot, deleteDoc, updateDoc } from "firebase/firestore";
import { onAuthStateChanged, User } from "firebase/auth";
import { hasEbookProBonus } from "@/lib/pro-access";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { Inter } from "next/font/google";
const inter = Inter({ subsets: ["latin"] });

interface Message {
  role: "user" | "assistant";
  content: string;
}

export default function SoulGuidePage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const incomingContextRef = useRef<{ noteTitle: string; noteContent: string } | null>(null);
  const isQuestMode = searchParams.get('quest') === '1';
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");

  // Retrieve note context from sessionStorage on route/search parameter change (when user explicitly requests coaching on a note)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const storedNoteTitle = sessionStorage.getItem("pendingNoteCoaching_title") || "";
      const storedNoteContent = sessionStorage.getItem("pendingNoteCoaching_content") || "";
      let currentNoteTitle = "";
      let currentNoteContent = "";

      if (storedNoteTitle) {
        currentNoteTitle = storedNoteTitle;
        currentNoteContent = storedNoteContent;
        setNoteTitle(storedNoteTitle);
        setNoteContent(storedNoteContent);
        // Clear immediately after loading to prevent leakage
        sessionStorage.removeItem("pendingNoteCoaching_title");
        sessionStorage.removeItem("pendingNoteCoaching_content");
      } else {
        const ref = searchParams.get('ref');
        if (ref !== "note") {
          setNoteTitle("");
          setNoteContent("");
        }
      }

      if (currentNoteTitle) {
        incomingContextRef.current = {
          noteTitle: currentNoteTitle,
          noteContent: currentNoteContent
        };
      }
    }
  }, [searchParams, pathname]);
  const [user, setUser] = useState<User | null>(null);
  const [userData, setUserData] = useState<any>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [dynamicButtons, setDynamicButtons] = useState<{ label: string; prompt: string }[]>([]);
  const [chatQuota, setChatQuota] = useState({ used: 0, total: 0 });
  const [isProMember, setIsProMember] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [questSaved, setQuestSaved] = useState(false);
  const [questSaveFailed, setQuestSaveFailed] = useState(false);
  const [isQuestAnalyzing, setIsQuestAnalyzing] = useState(false);
  const [copiedMessageIdx, setCopiedMessageIdx] = useState<number | null>(null);
  const [savingMessageIdx, setSavingMessageIdx] = useState<number | null>(null);
  const [savedNotesMap, setSavedNotesMap] = useState<Record<number, string>>({});
  const chatEndRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<Message[]>([]);
  const hasLocalChatActivityRef = useRef(false);
  const todayDateStr = new Date().toISOString().split('T')[0];
  const autoSentRef = useRef(false);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const cleanMessageContent = (text: string) => {
    if (!text) return "";
    return text
      .replace(/["”'“]{2,}/g, '"')
      .replace(/(^|\n)(\s*>\s*)["'”«“]+/g, '$1$2')
      .replace(/["'”»“]+(\s*)(\n|$)/g, '$1$2')
      .trim();
  };

  useEffect(() => {
    if (!user || isLoading) return;
    if (messagesInitialized.current && noteTitle && !autoSentRef.current) {
      autoSentRef.current = true;
      handleSendMessage(`ช่วยวิเคราะห์และให้คำแนะนำจากบันทึก "${noteTitle}" หน่อยครับ 🧠`);
    }
  }, [messages, noteTitle, user, isLoading]);

  useEffect(() => {
    let unsubs: (() => void)[] = [];

    const unsubscribeAuth = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        setUser(currentUser);
        const userName = currentUser.displayName || 'นักเดินทาง';

        // 1. Listen to User Base Data
        const userRef = doc(db, "users", currentUser.uid);
        const unsubUser = onSnapshot(userRef, (docSnap) => {
          if (docSnap.exists()) {
            const baseData = docSnap.data();
            const level = Math.floor((baseData.totalXP || 0) / 100) + 1;
            const subscriptionStatus = baseData.subscriptionStatus || baseData.subscription_status || "";
            const subscriptionTier = baseData.subscriptionTier || baseData.subscription_tier || "";
            const isPro =
              baseData.role === "premium" ||
              subscriptionTier === "pro" ||
              ["active", "trialing"].includes(subscriptionStatus) ||
              !!baseData.isLifetimeMember ||
              hasEbookProBonus(baseData);
            const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
            const usedToday = baseData.aiMentorDailyDate === todayKey ? Number(baseData.aiMentorDailyCount || 0) : 0;

            setIsProMember(isPro);
            setChatQuota(isPro ? { used: 0, total: Infinity } : { used: usedToday, total: 3 });
            setUserData((prev: any) => ({ ...prev, ...baseData, level }));
          }
        });
        unsubs.push(unsubUser);

        // 2. Listen to DISC
        const unsubDisc = onSnapshot(query(collection(db, "discResults"), where("userId", "==", currentUser.uid), orderBy("createdAt", "desc"), limit(1)), (snap) => {
          if (!snap.empty) setUserData((prev: any) => ({ ...prev, lastDisc: snap.docs[0].data() }));
        });
        unsubs.push(unsubDisc);

        // 3. Listen to Money Avatar
        const unsubMoney = onSnapshot(query(collection(db, "quiz_results"), where("userId", "==", currentUser.uid), orderBy("createdAt", "desc"), limit(1)), (snap) => {
          if (!snap.empty) setUserData((prev: any) => ({ ...prev, lastMoney: snap.docs[0].data() }));
        });
        unsubs.push(unsubMoney);

        // 4. Listen to Library Souls
        const unsubSoul = onSnapshot(query(collection(db, "users", currentUser.uid, "library_souls"), orderBy("createdAt", "desc"), limit(1)), (snap) => {
          if (!snap.empty) setUserData((prev: any) => ({ ...prev, lastLibrarySoul: snap.docs[0].data() }));
        });
        unsubs.push(unsubSoul);

        // 5. Listen to Wheel of Life
        const unsubWheel = onSnapshot(query(collection(db, "users", currentUser.uid, "assessments"), orderBy("createdAt", "desc"), limit(1)), (snap) => {
          if (!snap.empty) {
            const wheelData = snap.docs[0].data();
            const wheelDetails = {
              scores: wheelData.currentScores || wheelData.scores,
              targetScores: wheelData.targetScores,
              goal: wheelData.goal || wheelData.futureGoal,
              analysis: wheelData.analysis,
              focusAreas: wheelData.selectedFocusAreas
            };
            setUserData((prev: any) => ({ ...prev, lastWheel: wheelDetails }));
          }
        });
        unsubs.push(unsubWheel);

        // 6. Listen to Ghost in You
        const unsubGhost = onSnapshot(doc(db, "users", currentUser.uid), (snap) => {
          if (snap.exists() && snap.data()?.lastGhostResult) {
            setUserData((prev: any) => ({ ...prev, lastGhostResult: { primary: snap.data()?.lastGhostResult } }));
          }
        });
        unsubs.push(unsubGhost);

        // 7. Listen to Khomsatsat (Mood)
        const unsubQuote = onSnapshot(query(collection(db, "quotes"), where("userId", "==", currentUser.uid), orderBy("createdAt", "desc"), limit(1)), (snap) => {
          if (!snap.empty) {
            const q = snap.docs[0].data();
            setUserData((prev: any) => ({
              ...prev,
              lastMood: q.mood,
              lastQuote: q.quote,
              lastQuoteWords: q.words,
              lastQuoteTime: q.createdAt?.toMillis() || Date.now()
            }));
          }
        });
        unsubs.push(unsubQuote);

        // 7. Listen to Chat History with Realtime onSnapshot
        const chatHistoryRef = collection(db, "users", currentUser.uid, "chat_history");
        
        const getDocTime = (data: any) => {
          if (typeof data.createdAtMillis === 'number' && data.createdAtMillis > 0) return data.createdAtMillis;
          if (data.createdAt?.toMillis) return data.createdAt.toMillis();
          if (data.createdAt?.seconds) return data.createdAt.seconds * 1000;
          if (typeof data.createdAt === 'number' && data.createdAt > 0) return data.createdAt;
          if (typeof data.createdAt === 'string') {
            const t = Date.parse(data.createdAt);
            if (!isNaN(t) && t > 0) return t;
          }
          if (data.timestamp?.toMillis) return data.timestamp.toMillis();
          if (data.timestamp?.seconds) return data.timestamp.seconds * 1000;
          if (typeof data.timestamp === 'number' && data.timestamp > 0) return data.timestamp;
          if (typeof data.timestamp === 'string') {
            const t = Date.parse(data.timestamp);
            if (!isNaN(t) && t > 0) return t;
          }
          if (data.created_at?.toMillis) return data.created_at.toMillis();
          if (data.created_at?.seconds) return data.created_at.seconds * 1000;
          if (typeof data.created_at === 'number' && data.created_at > 0) return data.created_at;
          if (typeof data.created_at === 'string') {
            const t = Date.parse(data.created_at);
            if (!isNaN(t) && t > 0) return t;
          }
          // Fallback for old documents with no timestamp: treat as 0 (oldest), NEVER Date.now()
          return 0;
        };

        const unsubChat = onSnapshot(chatHistoryRef, (historySnap) => {
          const sortedDocs = [...historySnap.docs].sort((a, b) => {
            const timeA = getDocTime(a.data());
            const timeB = getDocTime(b.data());
            if (timeA !== timeB) return timeA - timeB;

            // If timestamps are equal, user message MUST appear before assistant message
            const roleA = a.data().role || "user";
            const roleB = b.data().role || "user";
            if (roleA === "user" && roleB === "assistant") return -1;
            if (roleA === "assistant" && roleB === "user") return 1;
            return a.id.localeCompare(b.id);
          });

          const history: Message[] = sortedDocs
            .map(d => ({
              role: (d.data().role || "user") as "user" | "assistant",
              content: d.data().content || d.data().text || d.data().message || "",
            }))
            .filter(msg => msg.content && (msg.role === "user" || msg.role === "assistant"));

          messagesInitialized.current = true;

          const welcomeMessage: Message = {
            role: "assistant",
            content: `ยินดีที่ได้คุยกันครับคุณ **${userName}** ✨ พี่พร้อมที่จะแชร์ประสบการณ์และช่วยวิเคราะห์แนวทางการพัฒนาตัวเองให้เราแล้วในวันนี้\n\nช่วงนี้มีเรื่องไหนที่กำลังติดขัด หรือมีเป้าหมายอะไรที่อยากชวนพี่คุยเป็นพิเศษมั้ย? บอกพี่ได้เลยนะ`
          };

          setMessages((prev) => {
            if (history.length === 0) return [welcomeMessage];
            // If local state has a pending local message (e.g. streaming), preserve it
            const lastLocal = prev[prev.length - 1];
            if (lastLocal) {
              const hasLastInHistory = history.some(h => h.role === lastLocal.role && h.content === lastLocal.content);
              if (!hasLastInHistory && lastLocal.content) {
                return [...history, lastLocal];
              }
            }
            return history;
          });
        });
        unsubs.push(unsubChat);

      } else {
        router.push("/");
      }
    });

    return () => {
      unsubscribeAuth();
      unsubs.forEach(unsub => unsub());
    };
  }, [router]);
  
  const wheelArea = useMemo(() => {
    if (userData?.lastWheel?.scores && userData?.lastWheel?.targetScores) {
      const gaps = userData.lastWheel.scores.map((current: number, i: number) => ({
        index: i,
        gap: (userData.lastWheel.targetScores[i] || 0) - current,
        label: ["สุขภาพ", "การเงิน", "การงาน", "ครอบครัว", "เพื่อนฝูง", "พัฒนาตนเอง", "จิตใจ", "ช่วยเหลือสังคม"][i]
      }));
      const top3Gaps = [...gaps].sort((a, b) => b.gap - a.gap).slice(0, 3);
      if (todayDateStr && top3Gaps.length > 0) {
        const seed = parseInt(todayDateStr.replace(/-/g, '')) || 1;
        return top3Gaps[seed % top3Gaps.length].label;
      }
      return top3Gaps[0]?.label || "การงาน";
    }
    return "การงาน";
  }, [userData?.lastWheel, todayDateStr]);

  // 🛡️ [UI Control]: ซ่อน Bottom Navigation เมื่อมี Modal ยืนยัน
  useEffect(() => {
    if (showResetConfirm) {
      document.body.classList.add('hide-bottom-nav');
    } else {
      document.body.classList.remove('hide-bottom-nav');
    }
    return () => document.body.classList.remove('hide-bottom-nav');
  }, [showResetConfirm]);

  const messagesInitialized = useRef(false);
  const isFirstScroll = useRef(true);

  // 🔄 Persistent Scroll Logic (Mobile-safe container scrolling)
  const scrollToBottom = (behavior: "smooth" | "auto" = "smooth") => {
    const container = mainRef.current;
    if (!container) return;

    container.scrollTo({
      top: container.scrollHeight + 10000,
      behavior
    });

    // Ensure outer mobile window isn't offset by mobile keyboard shifts
    if (typeof window !== "undefined" && window.scrollY !== 0) {
      window.scrollTo(0, 0);
    }
  };

  useEffect(() => {
    if (messages.length > 0) {
      if (isFirstScroll.current) {
        scrollToBottom("auto");
        isFirstScroll.current = false;
        setTimeout(() => scrollToBottom("auto"), 100);
      } else {
        scrollToBottom("smooth");
      }
    }
  }, [messages.length]);



  useEffect(() => {
    if (userData) {
      generateDynamicButtons(userData);
    }
  }, [userData, noteTitle]);

  const generateDynamicButtons = (data: any) => {
    const buttons: { label: string; prompt: string }[] = [];
    if (isQuestMode) {
      buttons.push({
        label: "อยากปรับ Quest วันนี้ครับ 🎯",
        prompt: "อยากปรึกษาเรื่องการปรับ Quest ภารกิจวันนี้หน่อยครับ 🎯"
      });
    }
    if (data.lastMood) {
      buttons.push({
        label: "คุยเรื่องความรู้สึกตอนนี้",
        prompt: "อยากชวนคุยเรื่องความรู้สึกและอารมณ์จากคำคมในวันนี้หน่อยครับ"
      });
    }
    if (data.lastWheel?.goal || data.wheelGoal) {
      buttons.push({
        label: "สรุปเป้าหมาย",
        prompt: "ช่วยสรุปภาพรวมเป้าหมายชีวิตและทิศทางการพัฒนาตัวเอง จากข้อมูลแบบประเมินและประวัติทั้งหมดที่ผมเคยทำไว้ (Wheel of Life, DISC, Money Avatar, Ghost in You, คลังสมอง) ให้หน่อยครับ"
      });
    }
    const discType = data.lastDisc?.finalResult || data.lastDisc?.result || "";
    if (discType.includes("D")) {
      buttons.push({
        label: "สรุปสั้นๆ ตรงประเด็น",
        prompt: "ช่วยสรุปประเด็นสำคัญและ Action Plan สั้นๆ ตรงไปตรงมาให้ทีครับ"
      });
    }
    if (buttons.length < 3) {
      buttons.push({
        label: "วางแผนพัฒนาตัวเองให้ที",
        prompt: "ช่วยวิเคราะห์จุดที่ควรโฟกัสและวางแผนพัฒนาตัวเองจากข้อมูลประเมินทั้งหมดให้หน่อยครับ"
      });
    }
    setDynamicButtons(buttons.slice(0, 3));
  };

  const handleResetChat = async () => {
    if (!user) return;

    setShowResetConfirm(false);
    setIsLoading(true);
    try {
      const chatHistoryRef = collection(db, "users", user.uid, "chat_history");
      const historySnap = await getDocs(chatHistoryRef);

      const deletePromises = historySnap.docs.map(doc => deleteDoc(doc.ref));
      await Promise.all(deletePromises);

      // ล้าง AI-generated quest เพราะไม่มีแชทให้วิเคราะห์แล้ว
      const userRef = doc(db, "users", user.uid);
      updateDoc(userRef, {
        aiGeneratedQuestTitle: "",
        lastQuestAnalysisDate: "",
        lastChatDate: "",
      }).catch(() => {});

      const userName = user.displayName || 'นักเดินทาง';
      setMessages([{
        role: "assistant",
        content: noteTitle
          ? `ยินดีที่ได้คุยกันครับคุณ **${userName}** ✨ เห็นว่าคุณต้องการคำแนะนำจากพี่เกี่ยวกับบันทึกเรื่อง **"${noteTitle}"**\n\nพี่พร้อมช่วยวิเคราะห์และเสนอแนวทางการลงมือทำ (Action Plan) จากบันทึกนี้แล้วครับ กดปุ่มสีม่วงไฮไลต์ด้านล่างเพื่อเริ่มคุยกันได้เลย!`
          : `ยินดีที่ได้คุยกันครับคุณ **${userName}** ✨ พี่พร้อมที่จะแชร์ประสบการณ์และช่วยวิเคราะห์แนวทางการพัฒนาตัวเองให้เราแล้วในวันนี้\n\nช่วงนี้มีเรื่องไหนที่กำลังติดขัด หรือมีเป้าหมายอะไรที่อยากชวนพี่คุยเป็นพิเศษมั้ย? บอกพี่ได้เลยนะ`
      }]);

      setTimeout(() => {
        mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }, 100);
    } catch (error) {
      console.error("Error resetting chat:", error);
    } finally {
      setIsLoading(false);
    }
  };

  const stripMarkdown = (mdText: string): string => {
    return mdText
      .replace(/(\*\*|__)(.*?)\1/g, '$2')          // bold
      .replace(/(\*|_)(.*?)\1/g, '$2')             // italic
      .replace(/`([^`]+)`/g, '$1')                 // inline code
      .replace(/^#+\s+/gm, '')                     // headings
      .replace(/^- \[ [x ] \]\s+/gm, '')           // checklists
      .replace(/^-\s+/gm, '• ')                    // bullets
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')     // links
      .replace(/```[a-z]*\n([\s\S]*?)\n```/g, '$1') // code blocks
      .trim();
  };

  const handleCopyMessage = (text: string, idx: number) => {
    const plainText = stripMarkdown(text);
    navigator.clipboard.writeText(plainText);
    setCopiedMessageIdx(idx);
    setTimeout(() => setCopiedMessageIdx(null), 2000);
  };

  const handleSaveToSecondBrain = async (content: string, idx: number) => {
    if (!user || savingMessageIdx !== null) return;
    if (!isProMember) {
      alert("✨ ฟีเจอร์ AI ดึงคำแนะนำจดลงสมองที่สอง เป็นสิทธิ์เฉพาะสมาชิก PRO\n\nสามารถอัปเดตสมาชิกที่หน้าแดชบอร์ดได้ครับ");
      return;
    }
    setSavingMessageIdx(idx);
    try {
      const userToken = await auth.currentUser?.getIdToken(true);
      const response = await fetch("/api/chat/extract-note", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${userToken}`
        },
        body: JSON.stringify({
          chatMessage: content,
          userMessage: idx > 0 ? messages[idx - 1].content : undefined
        })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to save note");
      }

      const data = await response.json();
      setSavedNotesMap(prev => ({ ...prev, [idx]: data.noteId }));
    } catch (err: any) {
      console.error("Error saving note:", err);
      alert(err.message || "เกิดข้อผิดพลาดในการบันทึกโน้ต กรุณาลองใหม่อีกครั้งครับ");
    } finally {
      setSavingMessageIdx(null);
    }
  };

  const handleSendMessage = async (text?: string) => {
    const messageText = text || input;
    if (!messageText.trim() || isLoading) return;

    if (isQuestMode) {
      setQuestSaved(false);
      setQuestSaveFailed(false);
    }

    const userMessage: Message = { role: "user", content: messageText.trim() };
    hasLocalChatActivityRef.current = true;
    
    // Always use current messages + new user message
    const currentList = messagesRef.current.length > 0 ? messagesRef.current : messages;
    const nextMessages = [...currentList, userMessage];
    
    // Update local UI immediately
    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsLoading(true);
    setIsTyping(true);

    // ⚡ Immediate scroll to show the question right after Enter
    setTimeout(() => scrollToBottom("auto"), 10);
    setTimeout(() => scrollToBottom("auto"), 50);

    const currentUser = user || auth.currentUser;
    if (!currentUser) {
      setIsLoading(false);
      setIsTyping(false);
      return;
    }

    try {
      // Write lastChatDate once per day to enable AI Mentor quest auto-complete
      const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
      if (userData?.lastChatDate !== todayStr) {
        const userRef = doc(db, "users", currentUser.uid);
        updateDoc(userRef, { lastChatDate: todayStr }).catch(() => {});
      }

      const idToken = await currentUser.getIdToken();

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(new DOMException("Chat request timed out", "TimeoutError")), 30000);

      const hasNoteContext = !!noteTitle;

      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${idToken}` },
        signal: controller.signal,
        body: JSON.stringify({
          messages: nextMessages,
          isQuestMode,
          noteContext: hasNoteContext && noteTitle 
            ? { title: noteTitle, content: noteContent || "" } 
            : undefined,
          userData: {
            displayName: userData?.displayName,
            lastDisc: userData?.lastDisc,
            lastMoney: userData?.lastMoney,
            lastLibrarySoul: userData?.lastLibrarySoul,
            lastWheel: userData?.lastWheel,
            lastGhostResult: userData?.lastGhostResult,
            lastMood: userData?.lastMood,
            lastQuote: userData?.lastQuote,
            lastQuoteWords: userData?.lastQuoteWords,
            totalFocusMinutes: userData?.totalFocusMinutes,
            characterTier: getCharacterTier(userData?.totalXP || 0),
            level: userData?.level,
            birthdate: userData?.birthdate,
            expectedAge: userData?.expectedAge,
            mementoReflections: userData?.mementoReflections,
            currentDailyQuests: userData?.currentDailyQuests,
            completedQuests: userData?.completedQuestIds,
            customQuestTitle: userData?.customQuestTitle,
          }
        })
      });

      clearTimeout(timeout);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        setMessages(prev => [...prev, { role: "assistant", content: errorData.error || "ขออภัยครับ ระบบขัดข้องนิดหน่อย ลองส่งใหม่อีกครั้งนะครับ 🙏" }]);
        setIsLoading(false);
        setIsTyping(false);
        return;
      }

      const remainingHeader = response.headers.get("X-Remaining-Free-Messages");
      if (remainingHeader && remainingHeader !== "null" && remainingHeader !== "") {
        const rem = parseInt(remainingHeader, 10);
        if (!isNaN(rem)) {
          setChatQuota({ used: 3 - rem, total: 3 });
        }
      }

      if (hasNoteContext) {
        setNoteTitle("");
        setNoteContent("");
        if (incomingContextRef.current) {
          incomingContextRef.current.noteTitle = "";
          incomingContextRef.current.noteContent = "";
        }
      }

      // Initialize assistant bubble for realtime streaming
      setMessages(prev => [...prev, { role: "assistant", content: "" }]);

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let fullReply = "";

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          if (chunk) {
            fullReply += chunk;
            setIsTyping(false); // Stop typing indicator as soon as first stream token arrives

            setMessages(prev => {
              const copy = [...prev];
              if (copy.length > 0 && copy[copy.length - 1].role === "assistant") {
                copy[copy.length - 1] = { role: "assistant", content: fullReply };
              }
              return copy;
            });
            scrollToBottom("auto");
          }
        }
      }

      // Check quest preferences marker
      const questPrefsMatch = fullReply.match(/\[QUEST_PREFS:([\s\S]*?)\]/);
      let cleanReply = fullReply;
      if (questPrefsMatch && isQuestMode) {
        try {
          const prefs = JSON.parse(questPrefsMatch[1]);
          setQuestSaved(false);
          setQuestSaveFailed(false);
          setIsQuestAnalyzing(true);

          // 🎯 Trigger AI quest analysis immediately so it is pre-generated when user goes back to Dashboard
          const currentLevel = Math.floor((userData?.totalXP || 0) / 100) + 1;
          fetch('/api/quest-analysis', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${idToken}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ level: currentLevel, questPreferences: prefs })
          }).then(async (res) => {
            if (!res.ok) {
              setQuestSaveFailed(true);
              return;
            }
            const result = await res.json();
            if (!result.saved || (!result.questTitle && !result.discTitle && !result.moneyTitle)) {
              setQuestSaveFailed(true);
              return;
            }
            setQuestSaved(true);
          }).catch(() => {
            console.warn("Immediate quest analysis request failed.");
            setQuestSaveFailed(true);
          }).finally(() => {
            setIsQuestAnalyzing(false);
          });
        } catch (error) {
          console.error("Could not save adjusted quest preferences:", error);
          setQuestSaveFailed(true);
          setIsQuestAnalyzing(false);
        }
      } else if (questPrefsMatch) {
        setQuestSaved(false);
        setQuestSaveFailed(true);
      }

      if (isQuestMode && !questPrefsMatch) {
        const assistantIsAskingWhatToChange = /อยากปรับ(?:อะไร|ตรงไหน|เพิ่ม)|เปลี่ยน(?:เวลา|หนังสือ)|อยากได้ภารกิจด้านอื่น|มีเรื่อง(?:ค้างคา|ที่ค้าง)/u.test(fullReply);
        const labelledQuestMatch = fullReply.match(
          /Quest(?:\s+(?:วันนี้|ล่าสุด))?\s*[:：]\s*([\s\S]*?)(?=\s*(?:ลุย|สู้|ถ้าอยาก|คืนนี้|อยากให้พี่|$))/i
        );
        const changedQuestMatch = fullReply.match(/(?:ปรับ|เปลี่ยน)เป็น\s*([^\n]+)/i);
        const explicitQuestTitle = (labelledQuestMatch?.[1] || changedQuestMatch?.[1])
          ?.replace(/[*_`]/g, "")
          .replace(/\s+(?:📖|📚|🎯|🧠|🛒|💰|✨|✅)[\s\S]*$/u, "")
          .replace(/\s+(?:อยากปรับอะไร|อยากปรับตรงไหน|อยากปรับเพิ่ม|—\s*เวลา|–\s*เวลา)[\s\S]*$/u, "")
          .replace(/\s+/g, " ")
          .trim();
        const userMessages = nextMessages.filter((message) => message.role === "user");
        let latestQuestRequestIndex = 0;
        userMessages.forEach((message, index) => {
          if (/quest|ภารกิจ|ปรับ|เปลี่ยน/u.test(message.content)) latestQuestRequestIndex = index;
        });
        const currentQuestContext = userMessages
          .slice(latestQuestRequestIndex)
          .map((message) => message.content)
          .join(" ")
          .toLowerCase();

        if (!assistantIsAskingWhatToChange && explicitQuestTitle && explicitQuestTitle.length >= 5 && explicitQuestTitle.length <= 160) {
          const currentQuestIntent = `${currentQuestContext} ${explicitQuestTitle.toLowerCase()}`;
          const explicitlyHabit = /นิสัยประจำวัน|หมวดนิสัย/u.test(currentQuestContext);
          const explicitlyAction = /ลงมือทำจริง|หมวดลงมือทำ/u.test(currentQuestContext);
          const explicitlyReflection = /ตกตะกอนความคิด|หมวดตกตะกอน/u.test(currentQuestContext);
          const isReflectionTask = /ทบทวน|สะท้อน|ตกตะกอน|เขียนบันทึก|จดบันทึก|วางแผน|ประเมิน|สรุป/u.test(currentQuestIntent);
          const isHabitTask = /นิสัย|ทุกวัน|วันละ|อ่าน|หนังสือ|เล่ม|หน้า|ฝึก|ซ้อม|ออกกำลัง|นอน|สมาธิ/u.test(currentQuestIntent);
          const questSlot = explicitlyHabit || (!explicitlyAction && !explicitlyReflection && !isReflectionTask && isHabitTask)
            ? "personality"
            : explicitlyReflection || (!explicitlyAction && isReflectionTask)
              ? "challenge"
              : "finance";
          const focus = questSlot === "finance" ? "ลงมือทำจริง"
            : questSlot === "personality" ? "นิสัยประจำวัน"
              : "ตกตะกอนความคิด";

          setQuestSaved(false);
          setQuestSaveFailed(false);
          setIsQuestAnalyzing(true);
          try {
            const currentLevel = Math.floor((userData?.totalXP || 0) / 100) + 1;
            const saveResponse = await fetch('/api/quest-analysis', {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${idToken}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                level: currentLevel,
                questSlot,
                questTitleOverride: explicitQuestTitle,
                questPreferences: { focus, challenge: explicitQuestTitle, duration: "" }
              })
            });
            const saveResult = await saveResponse.json().catch(() => null);
            if (!saveResponse.ok || !saveResult?.saved) {
              setQuestSaveFailed(true);
            } else {
              setQuestSaved(true);
            }
          } catch {
            setQuestSaveFailed(true);
          } finally {
            setIsQuestAnalyzing(false);
          }
        }
      }

      if (questPrefsMatch) {
        cleanReply = fullReply.replace(/\[QUEST_PREFS:[\s\S]*?\]/, '').trim();
        setMessages(prev => {
          const copy = [...prev];
          if (copy.length > 0 && copy[copy.length - 1].role === "assistant") {
            copy[copy.length - 1] = { role: "assistant", content: cleanReply };
          }
          return copy;
        });
      }
    } catch (error: any) {
      const didTimeout = error?.name === "AbortError" || error?.name === "TimeoutError";
      if (!didTimeout) console.error("Chat Error:", error);
      const msg = didTimeout
        ? "ใช้เวลานานเกินไปครับ ลองส่งใหม่อีกครั้งนะครับ 🙏"
        : "ขออภัยครับ เชื่อมต่อไม่ได้ตอนนี้ ลองใหม่อีกครั้งนะครับ 🙏";
      setMessages(prev => [...prev, { role: "assistant", content: msg }]);
    } finally {
      setIsLoading(false);
      setIsTyping(false);
    }
  };

  const getCharacterTier = (xp: number) => {
    const level = Math.floor(xp / 100) + 1;
    if (level >= 30) return "Legacy";
    if (level >= 20) return "Architect";
    if (level >= 10) return "Master";
    return "Rookie";
  };

  const getAvatarPath = () => {
    const tier = getCharacterTier(userData?.totalXP || 0).toLowerCase();
    const suffix = userData?.gender === 'female' ? '-w' : '';
    return `/avatars/${tier}-static${suffix}.png`;
  };

  return (
    <div className={`fixed inset-0 h-[100dvh] w-full min-w-0 bg-zinc-950 text-white flex flex-col items-center overflow-hidden overscroll-none z-[9999] ${inter.className}`}>

      {/* 🌈 Background Elements */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <motion.div
          animate={{
            scale: isTyping ? [1, 1.2, 1] : 1,
            opacity: isTyping ? [0.1, 0.15, 0.1] : 0.05
          }}
          transition={{ repeat: Infinity, duration: 4 }}
          className="absolute top-[-10%] left-[-10%] w-[60%] h-[60%] bg-blue-600 blur-[150px] rounded-full"
        />
        <motion.div
          animate={{
            scale: isTyping ? [1, 1.3, 1] : 1,
            opacity: isTyping ? [0.1, 0.2, 0.1] : 0.05
          }}
          transition={{ repeat: Infinity, duration: 5, delay: 1 }}
          className="absolute bottom-[-10%] right-[-10%] w-[60%] h-[60%] bg-indigo-600 blur-[150px] rounded-full"
        />
      </div>


      {/* Header - ซ่อนเมื่อมี Modal ยืนยันล้างแชท */}
      {!showResetConfirm && (
        <header className="w-full max-w-4xl min-w-0 px-3 sm:px-6 py-4 flex items-center justify-between gap-2 z-30 shrink-0 bg-zinc-950/95 backdrop-blur-xl border-b border-white/10">
          <button
            onClick={() => router.back()}
            className="p-2.5 bg-white/5 hover:bg-white/10 rounded-full border border-white/10 transition-all text-zinc-400 hover:text-white"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="min-w-0 flex flex-col items-center">
            <div className="flex items-center gap-2 mb-0.5">
              <div className={`w-2 h-2 rounded-full animate-pulse ${isTyping ? 'bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.5)]' : 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]'}`} />
              <h1 className="text-xs font-black text-zinc-200 tracking-wider">คุยกับพี่ฟุ้ย</h1>
            </div>

            {/* 🏷️ [AI ACTIVE] Status Badge */}
            <div className="flex items-center gap-2 mt-1">
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="bg-blue-500/10 text-blue-400 text-[9px] font-black px-2.5 py-0.5 rounded-full border border-blue-500/20 flex items-center gap-1 uppercase tracking-[0.2em]"
              >
                <Zap size={10} className="fill-blue-400" /> AI ACTIVE
              </motion.div>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-3">
            <motion.div
              animate={isTyping ? { scale: [1, 1.1, 1], rotate: [0, 5, -5, 0] } : {}}
              transition={{ repeat: Infinity, duration: 2 }}
              className="w-10 h-10 rounded-full border border-white/10 bg-white/5 flex items-center justify-center relative overflow-hidden shadow-2xl"
            >
              <img src="/fuii-avatar.webp" alt="พี่ฟุ้ย" className="w-full h-full object-cover" />
            </motion.div>
          </div>
        </header>
      )}

      {/* Chat Area (Scrollable) */}
      <div 
        ref={mainRef} 
        className="flex-1 min-h-0 min-w-0 w-full overflow-y-auto overflow-x-hidden overscroll-contain no-scrollbar"
      >
        <div className="w-full max-w-3xl min-w-0 mx-auto flex flex-col gap-6 p-3 sm:p-6 pt-4 sm:pt-6 pb-8">
          {messages.map((msg, idx) => (
            <div
              key={`msg-${idx}-${msg.role}`}
              className={`flex min-w-0 w-full ${msg.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`min-w-0 max-w-[92%] sm:max-w-[85%] px-4 sm:px-6 py-4 rounded-[2rem] border relative transition-all duration-300 ${msg.role === "user"
                  ? "bg-zinc-800 border-white/10 rounded-tr-none text-zinc-100 shadow-md"
                  : "bg-white/5 border-white/5 rounded-tl-none text-zinc-300 backdrop-blur-xl shadow-lg"
                  }`}
              >
                {msg.role === "user" ? (
                  <p className="text-[15px] leading-relaxed sm:text-base whitespace-pre-wrap break-words text-zinc-100 font-normal select-text">
                    {msg.content}
                  </p>
                ) : (
                  <div className="prose prose-invert max-w-none min-w-0 text-[15px] leading-relaxed sm:text-base prose-p:leading-relaxed prose-li:leading-relaxed prose-strong:text-white prose-blockquote:quotes-none prose-blockquote:not-italic [overflow-wrap:anywhere] [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_code]:break-words [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        blockquote: ({ node, ...props }) => (
                          <blockquote className="border-l-2 border-indigo-500/80 pl-4 py-1.5 my-3 bg-indigo-500/10 rounded-r-xl text-zinc-200 not-italic quotes-none" {...props} />
                        )
                      }}
                    >
                      {cleanMessageContent(msg.content)}
                    </ReactMarkdown>
                  </div>
                )}

                {msg.role === "assistant" && (
                  <div className="flex items-center gap-4 mt-3 pt-2.5 border-t border-white/5 text-zinc-500">
                    {/* Copy Message Button */}
                    <button
                      onClick={() => handleCopyMessage(msg.content, idx)}
                      className="hover:text-white transition-colors flex items-center gap-1 text-[9px] font-black uppercase tracking-wider active:scale-95"
                      title="คัดลอกข้อความ"
                    >
                      {copiedMessageIdx === idx ? (
                        <>
                          <Check size={11} className="text-emerald-500" />
                          <span className="text-emerald-500">คัดลอกแล้ว</span>
                        </>
                      ) : (
                        <>
                          <Copy size={11} />
                          <span>คัดลอก</span>
                        </>
                      )}
                    </button>

                    {/* Save to Second Brain Button */}
                    {savedNotesMap[idx] ? (
                      <Link
                        href={`/second-brain?noteId=${savedNotesMap[idx]}`}
                        className="hover:text-amber-400 text-amber-500 transition-colors flex items-center gap-1 text-[9px] font-black uppercase tracking-widest active:scale-95"
                      >
                        <Brain size={11} />
                        <span>เปิดดูบันทึก 🧠</span>
                      </Link>
                    ) : (
                      <button
                        onClick={() => handleSaveToSecondBrain(msg.content, idx)}
                        disabled={savingMessageIdx !== null}
                        className="hover:text-sky-400 transition-colors flex items-center gap-1 text-[9px] font-black uppercase tracking-wider active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                        title="บันทึกลงคลังสมองที่สอง"
                      >
                        {savingMessageIdx === idx ? (
                          <>
                            <Loader2 size={11} className="animate-spin text-sky-400" />
                            <span className="text-sky-400">กำลังจดบันทึก...</span>
                          </>
                        ) : (
                          <span className="flex items-center gap-1">
                            <Brain size={11} />
                            <span>บันทึกลงสมองที่สอง</span>
                            {!isProMember && <Lock size={9} className="text-zinc-500/70" />}
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          <AnimatePresence>
            {isTyping && (
              <motion.div
                key="typing-indicator"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="flex justify-start"
              >
                <div className="bg-white/5 border border-white/5 px-6 py-3 rounded-[2rem] rounded-tl-none backdrop-blur-xl flex gap-1.5 items-center">
                  <motion.div animate={{ scale: [1, 1.4, 1], opacity: [0.4, 1, 0.4] }} transition={{ repeat: Infinity, duration: 1 }} className="w-1.5 h-1.5 bg-zinc-500 rounded-full" />
                  <motion.div animate={{ scale: [1, 1.4, 1], opacity: [0.4, 1, 0.4] }} transition={{ repeat: Infinity, duration: 1, delay: 0.2 }} className="w-1.5 h-1.5 bg-zinc-500 rounded-full" />
                  <motion.div animate={{ scale: [1, 1.4, 1], opacity: [0.4, 1, 0.4] }} transition={{ repeat: Infinity, duration: 1, delay: 0.4 }} className="w-1.5 h-1.5 bg-zinc-500 rounded-full" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <div ref={chatEndRef} className="h-4" />
        </div>
      </div>

      {/* ✅ Quest Saved Banner */}
      <AnimatePresence>
        {(questSaved || isQuestAnalyzing || questSaveFailed) && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="w-full px-6 py-2 bg-violet-500/10 border-t border-violet-500/20 flex items-center justify-center gap-2 z-40"
          >
            <span className="text-[11px] font-black text-violet-400 tracking-wide">
              {isQuestAnalyzing
                ? "⏳ กำลังคำนวณและบันทึกเควสใหม่ด้วย AI สักครู่..."
                : questSaveFailed
                  ? "บันทึก Quest ไม่สำเร็จ ลองคุยปรับอีกครั้งนะครับ"
                  : "✨ Quest วันนี้ถูกบันทึกแล้ว — ดูใน Dashboard ได้เลยครับ"}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Input Area (Pinned to bottom) */}
      <footer className="w-full min-w-0 bg-zinc-950/95 backdrop-blur-md border-t border-white/5 px-3 sm:px-6 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] z-50">
        <div className="w-full max-w-3xl min-w-0 mx-auto flex flex-col items-center">
          <AnimatePresence>
            {!isLoading && dynamicButtons.length > 0 && (
              <div className="flex overflow-x-auto gap-3 mb-5 w-full no-scrollbar pb-2">
                {dynamicButtons.map((btn) => {
                  return (
                    <button
                      key={btn.label}
                      onClick={() => handleSendMessage(btn.prompt)}
                      className="whitespace-nowrap flex-shrink-0 px-6 py-3 rounded-2xl bg-white/5 border border-white/10 text-[11px] font-bold text-zinc-400 hover:text-white hover:bg-white/10 hover:border-blue-500/30 transition-all uppercase tracking-wider shadow-lg text-center active:scale-95"
                    >
                      {btn.label}
                    </button>
                  );
                })}
              </div>
            )}
          </AnimatePresence>

          <div className="w-full relative">
            {!isProMember && chatQuota.used >= 3 ? (
              <div className="flex flex-col items-center justify-center p-5 bg-gradient-to-br from-violet-600/20 to-indigo-600/10 border border-violet-500/25 rounded-[2rem] text-center shadow-lg backdrop-blur-xl">
                <div className="flex items-center gap-2 mb-2">
                  <Crown size={15} className="text-amber-400 animate-bounce" />
                  <span className="text-[10px] font-black text-amber-200 uppercase tracking-widest">โควตาคุยฟรีวันนี้หมดแล้ว</span>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed mb-4">
                  คุณคุยกับพี่ฟุ้ยครบ 3 ข้อความในวันนี้แล้วครับ<br />อัปเกรดเป็น PRO เพื่อรับคำแนะนำได้แบบไม่จำกัด
                </p>
                <Link
                  href="/dashboard?membership=1"
                  className="px-6 py-2.5 bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 text-white text-[12px] font-bold rounded-full shadow-lg hover:shadow-purple-500/20 transition-all select-none hover:scale-105 active:scale-95 duration-300"
                >
                  สมัครสมาชิก PRO เพื่อคุยไม่จำกัด
                </Link>
              </div>
            ) : (
              <div className="min-w-0 flex items-center bg-zinc-900 border border-white/10 rounded-[2.5rem] p-1.5 pl-2 shadow-2xl backdrop-blur-xl">
                <button
                  onClick={() => setShowResetConfirm(true)}
                  className="w-11 h-11 flex items-center justify-center text-zinc-500 hover:text-blue-400 hover:bg-blue-500/10 rounded-full transition-all"
                  title="เริ่มบทสนทนาใหม่"
                >
                  <Plus size={18} />
                </button>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSendMessage()}
                  placeholder="คุยกับ Mentor..."
                  className="min-w-0 flex-1 bg-transparent outline-none text-sm text-zinc-300 placeholder:text-zinc-600 ml-2"
                />
                <button
                  type="button"
                  onPointerDown={(e) => {
                    // Prevent blur on mobile touch before click
                    if (input.trim() && !isLoading) {
                      e.preventDefault();
                    }
                  }}
                  onClick={() => handleSendMessage()}
                  disabled={isLoading || !input.trim()}
                  className="w-11 h-11 bg-zinc-200 text-black rounded-full flex items-center justify-center hover:bg-white active:scale-95 transition-all disabled:opacity-20"
                >
                  <Send size={16} />
                </button>
              </div>
            )}
          </div>
        </div>
      </footer>

      {/* 🗑️ Modal: ยืนยันการล้างประวัติแชท (Luxury Style) */}
      <AnimatePresence>
        {showResetConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[10000] flex items-center justify-center p-6 bg-zinc-950/80 backdrop-blur-xl"
          >
            <motion.div
              initial={{ scale: 0.5, y: 100, opacity: 0 }}
              animate={{
                scale: 1,
                y: 0,
                opacity: 1,
                transition: { type: "spring", damping: 20, stiffness: 300 }
              }}
              exit={{ scale: 0.5, y: 100, opacity: 0 }}
              className="w-full max-sm bg-zinc-900 border border-white/10 rounded-[2.5rem] p-8 shadow-2xl text-center"
            >
              <div className="w-16 h-16 bg-blue-500/10 rounded-full flex items-center justify-center mx-auto mb-6">
                <History className="text-blue-400" size={28} />
              </div>
              <h3 className="text-lg font-black text-white mb-2 uppercase tracking-wider">ล้างประวัติการสนทนา?</h3>
              <p className="text-sm text-zinc-400 mb-8 leading-relaxed">บทสนทนาทั้งหมดจะถูกลบออกถาวร และคุณจะเริ่มการเดินทางครั้งใหม่กับ Mentor ครับ</p>

              <div className="flex flex-col gap-3">
                <button
                  onClick={handleResetChat}
                  className="w-full py-4 bg-white text-black rounded-2xl font-black text-sm hover:bg-zinc-200 transition-all active:scale-95"
                >
                  ยืนยันและเริ่มใหม่
                </button>
                <button
                  onClick={() => setShowResetConfirm(false)}
                  className="w-full py-4 bg-white/5 text-zinc-400 rounded-2xl font-black text-sm hover:bg-white/10 transition-all"
                >
                  ยกเลิก
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
