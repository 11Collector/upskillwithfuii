"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { onAuthStateChanged, User } from "firebase/auth";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { usePWAInstall } from "@/lib/pwa";
import { hasEbookProBonus } from "@/lib/pro-access";
import {
  loginWithGoogle,
  checkRedirectLoginResult,
  logoutUser,
} from "@/lib/auth-helpers";

// Modular Home Components
import HeroSection from "@/components/home/HeroSection";
import ToolsGridSection from "@/components/home/ToolsGridSection";
import OnePercentSection from "@/components/home/OnePercentSection";
import JourneySection from "@/components/home/JourneySection";
import PitchSection from "@/components/home/PitchSection";
import Footer from "@/components/home/Footer";
import UpgradeModal, { ProPlan } from "@/components/home/UpgradeModal";
import StoryModal from "@/components/home/StoryModal";
import IOSInstallGuideModal from "@/components/home/IOSInstallGuideModal";
import VinylPlayer from "@/components/home/VinylPlayer";

// ==========================================
// Content (ภาษาไทย)
// ==========================================
const t = {
  authWelcome: "สวัสดี, คุณ",
  authSub: "พร้อมที่จะขยับขีดจำกัดของตัวเองในวันนี้หรือยัง?",
  dashboardBtn: "เข้าสู่ Personal Growth OS",
  logout: "Logout",
  pitchBeta: "YOUR PERSONAL GROWTH OS",
  pitchTitle1: "ระบบปฏิบัติการ",
  pitchTitle2: "พัฒนาชีวิตส่วนตัวของคุณ",
  pitchList: [
    "Identity OS — ถอดรหัสตัวตนและเป้าหมายชีวิต",
    "XP & Quests — เควสต์รายวัน อัปเลเวลตัวตน",
    "Upskill Brain — คลังสมองอ่านสรุปและจดบันทึก",
    "AI Mentor — ปรึกษา Mindset กับพี่ฟุ้ย 24 ชม.",
  ],
  loginGoogle: "เริ่มต้นใช้งาน",
  loginRemark: "สมัครฟรีใน 5 วินาที · ข้อมูลส่วนตัวปลอดภัย 100%",
  footer: "© 2026 อัพสกิลกับฟุ้ย",
  tools: {
    wheel: {
      name: "Wheel Of Life",
      desc: "เช็กสมดุลชีวิต 8 ด้าน พร้อม AI วางแผน 7 วัน",
      gimmick: "500K+ Views บน Social",
    },
    disc: {
      name: "Who Are You ?",
      desc: "ค้นหาตัวตนและการสื่อสารในที่ทำงานผ่าน DISC",
      gimmick: "ผู้ใช้งาน 120k+ คน",
    },
    money: {
      name: "Money Avatar",
      desc: "ถอดรหัสสไตล์การเงินของคุณ",
      gimmick: "วิเคราะห์เจาะลึกระดับ PRO",
    },
    quotes: {
      name: "คมสัดสัด",
      desc: "สร้างคำคมฮีลใจเฉพาะคุณ",
      gimmick: "Vibe ดี โดนใจ Gen Z",
    },
  },
};

export default function HomeClient() {
  const router = useRouter();
  const { deferredPrompt, isIOS, handleInstallClick } = usePWAInstall();
  const [user, setUser] = useState<User | null>(null);
  const [isPro, setIsPro] = useState(false);
  const [isProLoaded, setIsProLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [onePercentDay, setOnePercentDay] = useState(365);

  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showStoryModal, setShowStoryModal] = useState(false);
  const [billingPlan, setBillingPlan] = useState<ProPlan>("monthly");
  const [showIOSInstallGuide, setShowIOSInstallGuide] = useState(false);

  useEffect(() => {
    // Process redirect result if returning from Google redirect on mobile/PWA
    checkRedirectLoginResult().then((redirectUser) => {
      if (redirectUser) {
        setUser(redirectUser);
        window.location.href = "/dashboard";
      }
    });
  }, [router]);

  useEffect(() => {
    const ua = navigator.userAgent;
    const inApp =
      /FBAN|FBAV|FB_IAB|Instagram|Threads|Line\/|MicroMessenger|BytedanceWebview|musical_ly|Twitter|Snapchat/i.test(
        ua
      );
    setIsInAppBrowser(inApp);
  }, []);

  useEffect(() => {
    document.body.classList.add("bg-polkadot-white");
    return () => {
      document.body.classList.remove("bg-polkadot-white");
    };
  }, []);

  const handleUpgrade = async (plan: ProPlan = billingPlan) => {
    if (!user) return alert("Please login first");

    try {
      const idToken = await user.getIdToken();
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ plan }),
      });

      const data = await response.json();
      if (data.url) {
        window.location.assign(data.url);
      } else {
        alert("เกิดข้อผิดพลาด: " + (data.error || "ไม่สามารถเปิดหน้าชำระเงินได้"));
      }
    } catch (err) {
      console.error(err);
      alert("ระบบชำระเงินขัดข้อง กรุณาลองใหม่อีกครั้ง");
    }
  };

  const computeIsPro = (data: any, email: string | null | undefined): boolean => {
    const adminEmails = Array.from(
      new Set([
        "emotion.tuii@gmail.com",
        "upskillwithfuii@gmail.com",
        ...(process.env.NEXT_PUBLIC_ADMIN_EMAILS ?? "").toLowerCase().split(","),
      ].filter(Boolean))
    );
    const isUserAdmin = !!(email && adminEmails.includes(email.toLowerCase()));

    if (!data) return isUserAdmin;

    const subscriptionStatus =
      data.subscriptionStatus || data.subscription_status || data.status || "";
    const subscriptionTier =
      data.subscriptionTier || data.subscription_tier || data.tier || "";
    const role = data.role || "";
    const plan = data.subscriptionPlan || data.plan || "";

    return Boolean(
      isUserAdmin ||
      role === "premium" ||
      role === "admin" ||
      role === "pro" ||
      subscriptionTier === "pro" ||
      subscriptionTier === "premium" ||
      ["active", "trialing"].includes(subscriptionStatus) ||
      Boolean(data.isLifetimeMember) ||
      Boolean(data.isFoundingMember) ||
      Boolean(data.isPro) ||
      hasEbookProBonus(data) ||
      plan.startsWith("founding") ||
      plan === "yearly" ||
      plan === "lifetime" ||
      plan === "pro"
    );
  };

  useEffect(() => {
    let unsubUserDoc: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        setIsProLoaded(false);

        const userRef = doc(db, "users", currentUser.uid);
        unsubUserDoc = onSnapshot(
          userRef,
          (userSnap) => {
            if (userSnap.exists()) {
              const data = userSnap.data() || {};
              setIsPro(computeIsPro(data, currentUser.email));
            } else {
              setIsPro(computeIsPro(null, currentUser.email));
            }
            setIsProLoaded(true);
            setLoading(false);
          },
          (err) => {
            console.error("Home user snapshot error:", err);
            setIsPro(computeIsPro(null, currentUser.email));
            setIsProLoaded(true);
            setLoading(false);
          }
        );
      } else {
        if (unsubUserDoc) {
          unsubUserDoc();
          unsubUserDoc = null;
        }
        setIsPro(false);
        setIsProLoaded(true);
        setLoading(false);
      }
    });

    const timer = setTimeout(() => setLoading(false), 5000);
    return () => {
      unsubscribeAuth();
      if (unsubUserDoc) unsubUserDoc();
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (user) {
      requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }
  }, [user]);

  const handleLogin = async () => {
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    try {
      const loggedInUser = await loginWithGoogle();
      if (loggedInUser) {
        setUser(loggedInUser);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (error: any) {
      setIsProLoaded(true);
      if (error?.code !== "auth/popup-closed-by-user") {
        console.error("Login failed:", error);
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = () => logoutUser();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="animate-spin text-red-800" size={40} />
      </div>
    );
  }

  return (
    <>
      <div className="w-full font-sans">
        {/* --- 1. Hero Section (Guest / User Banner) --- */}
        <HeroSection
          user={user}
          isPro={isPro}
          isProLoaded={isProLoaded}
          deferredPrompt={deferredPrompt}
          isIOS={isIOS}
          handleInstallClick={handleInstallClick}
          onOpenIOSInstallGuide={() => setShowIOSInstallGuide(true)}
          handleLogout={handleLogout}
          t={{
            authWelcome: t.authWelcome,
            authSub: t.authSub,
            logout: t.logout,
            dashboardBtn: t.dashboardBtn,
          }}
        />

        {/* --- 2. Interactive 1% Everyday Section --- */}
        {!user && (
          <OnePercentSection
            onePercentDay={onePercentDay}
            setOnePercentDay={setOnePercentDay}
          />
        )}

        {/* --- 3. The 3-Phase Journey Section --- */}
        {!user && <JourneySection />}

        {/* --- 4. Growth OS Tools Grid Section --- */}
        <ToolsGridSection t={t} />

        {/* --- 5. Pitch / Value Proposition Section --- */}
        {!user && (
          <PitchSection
            pitchBeta={t.pitchBeta}
            pitchTitle1={t.pitchTitle1}
            pitchTitle2={t.pitchTitle2}
            pitchList={t.pitchList}
            loginGoogle={t.loginGoogle}
            loginRemark={t.loginRemark}
            isInAppBrowser={isInAppBrowser}
            isLoggingIn={isLoggingIn}
            handleLogin={handleLogin}
          />
        )}

        {/* --- 6. Footer --- */}
        <Footer
          footerText={t.footer}
          onOpenStory={() => setShowStoryModal(true)}
        />

        {/* --- 7. Modals --- */}
        <UpgradeModal
          isOpen={showUpgradeModal}
          onClose={() => setShowUpgradeModal(false)}
          billingPlan={billingPlan}
          setBillingPlan={setBillingPlan}
          onUpgrade={handleUpgrade}
        />

        <StoryModal
          isOpen={showStoryModal}
          onClose={() => setShowStoryModal(false)}
        />

        <IOSInstallGuideModal
          isOpen={showIOSInstallGuide}
          onClose={() => setShowIOSInstallGuide(false)}
        />
      </div>

      {/* --- 8. 💿 Clean Maroon Floating Vinyl Music Player --- */}
      <VinylPlayer
        hide={showUpgradeModal || showStoryModal || showIOSInstallGuide}
      />
    </>
  );
}
