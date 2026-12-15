import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BASE_PRICES,
  formatMoney,
  useStorePrices,
} from "../lib/storePrices";
import RunningIcon from "../components/onboarding/RunningIcon";
import { useTranslation } from "react-i18next";
import {
  Mail,
  Lock,
  Trash2,
  LogOut,
  ChevronRight,
  ChevronLeft,
  Scale,
  MailPlus,
  X,
  Timer,
  Dumbbell,
  Download,
  Globe,
  Crown,
  Calendar,
  ArrowRight,
  Sparkles,
  Moon,
  Star,
  BarChart3,
  Bell,
  Users,
} from "lucide-react";
import {
  friendsInSessionEnabled,
  setFriendsInSessionEnabled,
} from "../components/session/FriendsOnExercise";
import { Capacitor } from "@capacitor/core";
import {
  activityRemindersEnabled,
  setActivityRemindersEnabled,
} from "../lib/activityReminders";
import { getDateLocale } from "../i18n";
import { useProfileSettings } from "../hooks/useProfileSettings";
import {
  getThemePreference,
  setThemePreference,
  type ThemePreference,
} from "../lib/theme";
import TourOverlay from "../components/TourOverlay";
import LoyaltyTierBanner from "../components/LoyaltyTierBanner";
import { canRateApp, openStoreListing } from "../lib/appReview";
import { analyticsAvailable, getConsent, onConsentChange, setConsent } from "../lib/analytics";

// Annual renewals are worth far more than monthly ones, so the loyalty
// discount scales up accordingly: -$0.10/renewal (max -$1) monthly,
// -$1/renewal (max -$3) annually. Kept in sync with backend/src/utils/loyalty.ts.
const LOYALTY_CENTS_PER_PERIOD_MONTHLY = 10;
const LOYALTY_MAX_CENTS_MONTHLY = 100;
const LOYALTY_CENTS_PER_PERIOD_YEARLY = 100;
const LOYALTY_MAX_CENTS_YEARLY = 300;
const LOYALTY_MAX_PERIODS_MONTHLY = 10;
const LOYALTY_MAX_PERIODS_YEARLY = 3;

const THEME_OPTIONS: ThemePreference[] = ["light", "dark", "system"];

export default function SettingsPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [theme, setTheme] = useState<ThemePreference>(getThemePreference);
  const [analyticsOn, setAnalyticsOn] = useState(() => getConsent() === "granted");
  useEffect(() => onConsentChange((c) => setAnalyticsOn(c === "granted")), []);
  // Loyalty amounts in the currency Google Play charges this user.
  const storePrices = useStorePrices();
  const {
    user,
    loyaltyDiscountCents,
    loyaltyActiveDiscountCents,
    refreshUntilOnProduct,
    loyaltyPeriodsPaid,
    isPro,
    activeModal,
    setActiveModal,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmText,
    setConfirmText,
    error,
    setError,
    success,
    recoveryEmail,
    setRecoveryEmail,
    weightUnit,
    distanceUnit,
    language,
    restTimerSeconds,
    restTimerEnabled,
    barbellModeEnabled,
    customMinutes,
    setCustomMinutes,
    customSeconds,
    setCustomSeconds,
    customTotalSeconds,
    tourRef0,
    tourRef1,
    tourRef2,
    tourRef3,
    tourRef4,
    tourRefPro,
    profileTourSteps,
    handleLogout,
    handleChangePassword,
    handleDeleteAccount,
    handleRecoveryEmail,
    handleWeightUnit,
    handleDistanceUnit,
    handleLanguage,
    handleRestTimer,
    handleRestTimerEnabled,
    handleBarbellModeEnabled,
    formatRestTimer,
  } = useProfileSettings();
  const [remindersOn, setRemindersOn] = useState(activityRemindersEnabled);
  const [friendsOn, setFriendsOn] = useState(friendsInSessionEnabled);
  const toggleFriends = () => {
    const next = !friendsOn;
    setFriendsOn(next);
    setFriendsInSessionEnabled(next);
  };
  const toggleReminders = () => {
    const next = !remindersOn;
    setRemindersOn(next);
    void setActivityRemindersEnabled(next);
  };

  return (
    <div className="pb-28 bg-[#faf6f1] min-h-screen">
      {/* Header: opened from the Profile page's menu. */}
      <div
        className="px-page pt-8 pb-6 flex items-center gap-3"
        style={{ background: "#191714" }}
      >
        <button
          onClick={() =>
            // Back where they came from; to the profile on a direct link.
            (window.history.state?.idx ?? 0) > 0
              ? navigate(-1)
              : navigate("/profil")
          }
          aria-label={t("common.back")}
          className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center active:bg-white/20 transition-colors flex-shrink-0"
        >
          <ChevronLeft size={16} className="text-white" />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="text-[26px] font-black text-white uppercase tracking-wide leading-tight">
            {t("profilePage.menu.settings")}
          </h1>
          <p className="text-sm text-white/40 truncate">{user?.email}</p>
        </div>
      </div>

      <div className="px-page pt-5">

      {success && (
        <div className="bg-[#3a9e6e] text-white text-sm font-medium px-4 py-3 rounded-2xl mb-4 text-center">
          {success}
        </div>
      )}

      {/* Pro */}
      {isPro ? (
        <div className="bg-[#ece7dd] rounded-2xl mb-6 shadow-sm px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
              <Crown size={16} className="text-[#c9552c]" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-gray-900 uppercase">
                {t("profile.proActive")}
              </p>
              <p className="text-xs text-gray-500 mt-0.5">
                {user?.proCurrentPeriodEnd
                  ? t("profile.proRenewsOn", {
                      date: new Date(user.proCurrentPeriodEnd).toLocaleDateString(
                        getDateLocale(),
                      ),
                    })
                  : t("profile.proLifetime")}
              </p>
            </div>
            {user?.proCurrentPeriodEnd && (
              <button
                onClick={() => navigate("/upgrade")}
                className="text-[10px] font-bold text-gray-600 uppercase bg-white/60 px-2.5 py-1.5 rounded-full whitespace-nowrap"
              >
                {t("profile.proManage")}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div ref={tourRefPro} className="mb-6">
          <button
            onClick={() => navigate("/upgrade")}
            className="w-full rounded-2xl shadow-sm overflow-hidden text-left"
          >
            <div
              className="px-4 py-4 flex items-center gap-4 relative overflow-hidden"
              style={{
                background:
                  "linear-gradient(135deg, #3a9e6e 0%, #2f8a5c 100%)",
              }}
            >
              <Sparkles
                size={72}
                className="absolute -right-3 -top-3 text-white/10 rotate-12"
              />
              <div className="flex flex-col items-center border-r border-white/25 pr-4 flex-shrink-0">
                <span className="text-[9px] font-bold text-white/80 uppercase tracking-widest">
                  {t("profile.upTo")}
                </span>
                <span className="text-2xl font-black text-white leading-none whitespace-nowrap">
                  -{formatMoney(3, storePrices, "annual")}
                </span>
              </div>
              <p className="text-sm font-bold text-white leading-snug relative">
                {t("profile.proUpsellSavings")}
              </p>
            </div>
            <div className="bg-[#ece7dd] px-4 py-4 flex items-center gap-3">
              <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
                <Crown size={16} className="text-[#c9552c]" />
              </div>
              <p className="flex-1 text-sm font-bold text-gray-900 uppercase">
                {t("profile.proUpsell")}
              </p>
              <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: "#191714" }}>
                <ChevronRight size={16} className="text-white" />
              </div>
            </div>
          </button>
        </div>
      )}

      {/* Réduction de fidélité — seulement pertinent pour un abonnement
          récurrent (les acheteurs à vie n'ont pas de "prochain paiement").
          Sur Google Play, la réduction passe par un palier de prix que
          l'abonné active (LoyaltyTierBanner). */}
      {isPro &&
        user?.proCurrentPeriodEnd &&
        (() => {
          const isYearly = user?.proInterval === "year";
          const money = (cents: number) =>
            formatMoney(cents / 100, storePrices, isYearly ? "annual" : "monthly");
          const loyaltyCentsPerPeriod = isYearly
            ? LOYALTY_CENTS_PER_PERIOD_YEARLY
            : LOYALTY_CENTS_PER_PERIOD_MONTHLY;
          const loyaltyMaxCents = isYearly
            ? LOYALTY_MAX_CENTS_YEARLY
            : LOYALTY_MAX_CENTS_MONTHLY;
          const loyaltyMaxPeriods = isYearly
            ? LOYALTY_MAX_PERIODS_YEARLY
            : LOYALTY_MAX_PERIODS_MONTHLY;

          const ringRadius = 34;
          const circumference = 2 * Math.PI * ringRadius;
          // Renewals keep counting past the cap; the ring and "x/max" stop
          // at full instead of overflowing (e.g. "14/10").
          const shownPeriods = Math.min(loyaltyPeriodsPaid, loyaltyMaxPeriods);
          const ringOffset =
            circumference * (1 - shownPeriods / loyaltyMaxPeriods);
          const atMax = loyaltyDiscountCents >= loyaltyMaxCents;
          const daysUntilRenewal = Math.max(
            0,
            Math.ceil(
              (new Date(user.proCurrentPeriodEnd).getTime() - Date.now()) /
                (1000 * 60 * 60 * 24),
            ),
          );
          // The very first period always ends in the first real payment
          // (billing_reason "subscription_create"), not a renewal — no
          // discount applies then. The first discount only lands on the
          // renewal AFTER that, one full billing interval later.
          const billingIntervalDays = user?.proInterval === "year" ? 365 : 30;
          const daysUntilNextDiscount =
            loyaltyPeriodsPaid > 0
              ? daysUntilRenewal
              : daysUntilRenewal + billingIntervalDays;
          const nextDiscountCents = Math.min(
            loyaltyDiscountCents + loyaltyCentsPerPeriod,
            loyaltyMaxCents,
          );

          const remainingCount = Math.ceil(
            (loyaltyMaxCents - loyaltyDiscountCents) / loyaltyCentsPerPeriod,
          );

          return (
            <div className="rounded-3xl mb-6 shadow-sm overflow-hidden bg-[#ece7dd]">
              {/* Top: progress + discount currently applied */}
              <div className="bg-[#23784d] px-5 py-5 flex items-center gap-4">
                <div className="relative w-[84px] h-[84px] flex-shrink-0">
                  <svg viewBox="0 0 80 80" className="w-full h-full -rotate-90">
                    <circle cx="40" cy="40" r={ringRadius} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="7" />
                    <circle
                      cx="40"
                      cy="40"
                      r={ringRadius}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={ringOffset}
                      className="transition-all duration-500"
                    />
                  </svg>
                  <div className="absolute -top-0.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white" />
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="leading-none text-white">
                      <span className="text-xl font-black">{shownPeriods}</span>
                      <span className="text-xs font-bold text-white/60">/{loyaltyMaxPeriods}</span>
                    </span>
                    <span className="text-[8px] font-bold text-white/60 uppercase tracking-widest mt-1">
                      {t("profile.loyaltyRenewalsShort")}
                    </span>
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-[10px] font-bold text-white/80 uppercase tracking-widest">
                    {t("profile.loyaltyTitle")}
                  </p>
                  <p className="flex items-baseline gap-2 mt-0.5">
                    <span className="text-[34px] leading-tight font-black text-white whitespace-nowrap">
                      -{money(loyaltyActiveDiscountCents)}
                    </span>
                    <span className="text-[10px] font-bold text-white/80 uppercase tracking-wide">
                      {t("profile.loyaltyActuel")}
                    </span>
                  </p>
                  <p className="text-xs text-white/85 mt-1">
                    {atMax ? (
                      t("profile.loyaltyMaxed", {
                        amount: money(loyaltyMaxCents),
                      })
                    ) : (
                      <>
                        {t("profile.loyaltyRemainingLead", { count: remainingCount })}{" "}
                        <span className="font-black text-white">
                          -{money(loyaltyMaxCents)}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              {/* Bottom: next step */}
              {(!atMax || user?.loyaltyUpgradeProductId) && (
                <div className="px-4 py-4 space-y-4">
                  {!atMax && (
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-white/70 flex items-center justify-center flex-shrink-0">
                        <Calendar size={16} className="text-gray-700" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[9px] font-bold text-gray-500 uppercase tracking-widest">
                          {t("profile.loyaltyNextTier")}
                        </p>
                        <p className="text-sm font-black text-gray-900">
                          {daysUntilNextDiscount === 0
                            ? t("profile.loyaltyToday")
                            : t("profile.loyaltyInDays", { count: daysUntilNextDiscount })}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="text-xs font-semibold text-gray-400 line-through">
                          -{money(loyaltyDiscountCents)}
                        </span>
                        <ArrowRight size={13} className="text-gray-700 flex-shrink-0" />
                        <span className="text-sm font-black text-white bg-[#23784d] px-3 py-1.5 rounded-full whitespace-nowrap">
                          -{money(nextDiscountCents)}
                        </span>
                      </div>
                    </div>
                  )}

                  {user?.loyaltyUpgradeProductId && user?.proProductId && (
                    <LoyaltyTierBanner
                      upgradeProductId={user.loyaltyUpgradeProductId}
                      onActivated={() => refreshUntilOnProduct(user.loyaltyUpgradeProductId)}
                      currentProductId={user.proProductId}
                      newPriceLabel={`${formatMoney(
                        BASE_PRICES[isYearly ? "annual" : "monthly"] -
                          loyaltyDiscountCents / 100,
                        storePrices,
                        isYearly ? "annual" : "monthly",
                      )}${isYearly ? t("upgrade.perYear") : t("upgrade.perMonth")}`}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })()}

      {/* Données */}
      <p className="text-xs text-gray-900 uppercase tracking-widest font-bold mb-2 px-1">
        {t("profile.data")}
      </p>
      <div className="bg-[#ece7dd] rounded-2xl mb-6 shadow-sm">
        <button
          onClick={() => navigate("/import")}
          className={`w-full flex items-center gap-3 px-4 py-4 ${
            canRateApp() ? "border-b border-black/5" : ""
          }`}
        >
          <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
            <Download size={16} className="text-[#c9552c]" />
          </div>
          <p className="flex-1 text-left text-sm font-bold text-gray-900 uppercase">
            {t("profile.importData")}
          </p>
          <span className="text-[10px] font-bold text-gray-600 uppercase bg-white/60 px-2.5 py-1 rounded-full">
            CSV
          </span>
          <ChevronRight size={16} className="text-[#c9552c] flex-shrink-0" />
        </button>

        {canRateApp() && (
          <button
            onClick={openStoreListing}
            className="w-full flex items-center gap-3 px-4 py-4"
          >
            <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
              <Star size={16} className="text-[#c9552c]" />
            </div>
            <p className="flex-1 text-left text-sm font-bold text-gray-900 uppercase">
              {t("profile.rateApp")}
            </p>
            <ChevronRight size={16} className="text-[#c9552c] flex-shrink-0" />
          </button>
        )}
      </div>

      {/* Compte */}
      <p className="text-xs text-gray-900 uppercase tracking-widest font-bold mb-2 px-1">
        {t("profile.account")}
      </p>
      <div ref={tourRef1} className="bg-[#ece7dd] rounded-2xl mb-6 shadow-sm">
        <div className="w-full flex items-center gap-3 px-4 py-4 border-b border-black/5">
          <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
            <Mail size={16} className="text-[#c9552c]" />
          </div>
          <div className="flex-1 text-left min-w-0">
            <p className="text-sm font-bold text-gray-900 uppercase">
              {t("profile.email")}
            </p>
            <p className="text-xs text-gray-500 truncate">
              {user?.email}
            </p>
          </div>
        </div>

        <button
          onClick={() => {
            setActiveModal("password");
            setError(null);
          }}
          className="w-full flex items-center gap-3 px-4 py-4 border-b border-black/5"
        >
          <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
            <Lock size={16} className="text-[#c9552c]" />
          </div>
          <p className="flex-1 text-left text-sm font-bold text-gray-900 uppercase">
            {t("profile.password")}
          </p>
          <span className="text-[10px] font-bold uppercase bg-white/60 text-gray-600 px-2.5 py-1 rounded-full whitespace-nowrap">
            {user?.authProvider === "google"
              ? t("profile.notSet")
              : t("profile.edit")}
          </span>
          <ChevronRight size={16} className="text-[#c9552c] flex-shrink-0" />
        </button>

        <button
          onClick={() => {
            setActiveModal("recovery");
            setError(null);
          }}
          className="w-full flex items-center gap-3 px-4 py-4"
        >
          <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
            <MailPlus size={16} className="text-[#c9552c]" />
          </div>
          <p className="flex-1 text-left text-sm font-bold text-gray-900 uppercase">
            {t("profile.recoveryEmail")}
          </p>
          <span className="text-[10px] font-bold uppercase bg-white/60 text-gray-600 px-2.5 py-1 rounded-full whitespace-nowrap">
            {user?.recoveryEmail
              ? t("profile.configured")
              : t("profile.notConfigured")}
          </span>
          <ChevronRight size={16} className="text-[#c9552c]" />
        </button>
      </div>

      {/* Préférences */}
      <p className="text-xs text-gray-900 uppercase tracking-widest font-bold mb-2 px-1">
        {t("profile.preferences")}
      </p>
      <div ref={tourRef2} className="bg-[#ece7dd] rounded-2xl mb-6 shadow-sm">
        <div className="w-full flex items-center gap-3 px-4 py-4 border-b border-black/5">
          <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
            <Scale size={16} className="text-[#c9552c]" />
          </div>
          <p className="flex-1 text-left text-sm font-bold text-gray-900 uppercase">
            {t("profile.weightUnit")}
          </p>
          <div className="relative flex w-28 bg-gray-300 rounded-full p-1 flex-shrink-0">
            <div
              className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[#191714] transition-transform duration-200 ease-out"
              style={{
                transform:
                  weightUnit === "lb" ? "translateX(100%)" : "translateX(0)",
              }}
            />
            <button
              onClick={() => handleWeightUnit("kg")}
              className={`relative z-10 flex-1 py-1.5 rounded-full text-xs font-bold uppercase transition-colors ${
                weightUnit === "kg" ? "text-white" : "text-gray-500"
              }`}
            >
              Kg
            </button>
            <button
              onClick={() => handleWeightUnit("lb")}
              className={`relative z-10 flex-1 py-1.5 rounded-full text-xs font-bold uppercase transition-colors ${
                weightUnit === "lb" ? "text-white" : "text-gray-500"
              }`}
            >
              Lb
            </button>
          </div>
        </div>

        <div className="w-full flex items-center gap-3 px-4 py-4 border-b border-black/5">
          <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
            <RunningIcon size={16} className="text-[#c9552c]" />
          </div>
          <p className="flex-1 text-left text-sm font-bold text-gray-900 uppercase">
            {t("profile.distanceUnit")}
          </p>
          <div className="relative flex w-28 bg-gray-300 rounded-full p-1 flex-shrink-0">
            <div
              className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[#191714] transition-transform duration-200 ease-out"
              style={{
                transform:
                  distanceUnit === "mi" ? "translateX(100%)" : "translateX(0)",
              }}
            />
            <button
              onClick={() => handleDistanceUnit("km")}
              className={`relative z-10 flex-1 py-1.5 rounded-full text-xs font-bold uppercase transition-colors ${
                distanceUnit === "km" ? "text-white" : "text-gray-500"
              }`}
            >
              Km
            </button>
            <button
              onClick={() => handleDistanceUnit("mi")}
              className={`relative z-10 flex-1 py-1.5 rounded-full text-xs font-bold uppercase transition-colors ${
                distanceUnit === "mi" ? "text-white" : "text-gray-500"
              }`}
            >
              Mi
            </button>
          </div>
        </div>

        <div className="w-full flex items-center gap-3 px-4 py-4 border-b border-black/5">
          <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
            <Globe size={16} className="text-[#c9552c]" />
          </div>
          <p className="flex-1 text-left text-sm font-bold text-gray-900 uppercase">
            {t("profile.language")}
          </p>
          <div className="relative flex w-28 bg-gray-300 rounded-full p-1 flex-shrink-0">
            <div
              className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[#191714] transition-transform duration-200 ease-out"
              style={{
                transform:
                  language === "en" ? "translateX(100%)" : "translateX(0)",
              }}
            />
            <button
              onClick={() => handleLanguage("fr")}
              className={`relative z-10 flex-1 py-1.5 rounded-full text-xs font-bold uppercase transition-colors ${
                language === "fr" ? "text-white" : "text-gray-500"
              }`}
            >
              Fr
            </button>
            <button
              onClick={() => handleLanguage("en")}
              className={`relative z-10 flex-1 py-1.5 rounded-full text-xs font-bold uppercase transition-colors ${
                language === "en" ? "text-white" : "text-gray-500"
              }`}
            >
              En
            </button>
          </div>
        </div>

        <div className="w-full flex items-center gap-3 px-4 py-4">
          <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
            <Moon size={16} className="text-[#c9552c]" />
          </div>
          <p className="flex-1 text-left text-sm font-bold text-gray-900 uppercase">
            {t("profile.theme")}
          </p>
          <div className="relative flex w-44 bg-gray-300 rounded-full p-1 flex-shrink-0">
            <div
              className="absolute top-1 bottom-1 left-1 w-[calc(33.333%-2.667px)] rounded-full bg-[#191714] transition-transform duration-200 ease-out"
              style={{
                transform: `translateX(${THEME_OPTIONS.indexOf(theme) * 100}%)`,
              }}
            />
            {THEME_OPTIONS.map((option) => (
              <button
                key={option}
                onClick={() => {
                  setThemePreference(option);
                  setTheme(option);
                }}
                className={`relative z-10 flex-1 py-1.5 rounded-full text-[11px] font-bold uppercase transition-colors ${
                  theme === option ? "text-white" : "text-gray-500"
                }`}
              >
                {t(`profile.themeOptions.${option}`)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Entraînement */}
      <p className="text-xs text-gray-900 uppercase tracking-widest font-bold mb-2 px-1">
        {t("profile.training")}
      </p>
      <div ref={tourRef3} className="bg-[#ece7dd] rounded-2xl mb-6 shadow-sm">
        <div className="w-full flex items-center gap-3 px-4 py-4 border-b border-black/5">
          <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
            <Timer size={16} className="text-[#c9552c]" />
          </div>
          <div className="flex-1 text-left">
            <p className="text-sm font-bold text-gray-900 uppercase">
              {t("profile.restTimerAuto")}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              {t("profile.restTimerAutoDesc")}
            </p>
          </div>
          <button
            onClick={() => handleRestTimerEnabled(!restTimerEnabled)}
            className={`w-11 h-6 rounded-full relative flex-shrink-0 transition-colors ${
              restTimerEnabled ? "bg-[#3a9e6e]" : "bg-gray-300"
            }`}
            aria-label={t("profile.restTimerAutoAria")}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white stay-light shadow transition-transform ${
                restTimerEnabled ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        <button
          onClick={() => restTimerEnabled && setActiveModal("restTimer")}
          disabled={!restTimerEnabled}
          className="w-full flex items-center gap-3 px-4 py-4 border-b border-black/5 disabled:opacity-50"
        >
          <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
            <Timer size={16} className="text-[#c9552c]" />
          </div>
          <p className="flex-1 text-left text-sm font-bold text-gray-900 uppercase">
            {t("profile.restTimerDefault")}
          </p>
          <span className="text-[10px] font-bold text-gray-600 uppercase bg-white/60 px-2.5 py-1 rounded-full">
            {formatRestTimer(restTimerSeconds)}
          </span>
          <ChevronRight size={16} className="text-[#c9552c]" />
        </button>

        <div className="w-full flex items-center gap-3 px-4 py-4 border-b border-black/5 last:border-b-0">
          <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
            <Dumbbell size={16} className="text-[#c9552c]" />
          </div>
          <div className="flex-1 text-left">
            <p className="text-sm font-bold text-gray-900 uppercase flex items-center gap-1.5">
              {t("profile.barModeTitle")}
              {!isPro && (
                <span className="inline-flex items-center bg-white/60 text-gray-600 px-2 py-1 rounded-full">
                  <Crown size={10} />
                </span>
              )}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              {t("profile.barModeDesc")}
            </p>
          </div>
          <button
            onClick={() =>
              isPro
                ? handleBarbellModeEnabled(!barbellModeEnabled)
                : navigate("/upgrade")
            }
            className={`w-11 h-6 rounded-full relative flex-shrink-0 transition-colors ${
              barbellModeEnabled && isPro ? "bg-[#3a9e6e]" : "bg-gray-300"
            }`}
            aria-label={t("profile.barModeAria")}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white stay-light shadow transition-transform ${
                barbellModeEnabled && isPro ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        <div className="w-full flex items-center gap-3 px-4 py-4 border-b border-black/5 last:border-b-0">
          <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
            <Users size={16} className="text-[#c9552c]" />
          </div>
          <div className="flex-1 text-left">
            <p className="text-sm font-bold text-gray-900 uppercase">
              {t("profile.friendsInSessionTitle")}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              {t("profile.friendsInSessionDesc")}
            </p>
          </div>
          <button
            onClick={toggleFriends}
            className={`w-11 h-6 rounded-full relative flex-shrink-0 transition-colors ${
              friendsOn ? "bg-[#3a9e6e]" : "bg-gray-300"
            }`}
            aria-label={t("profile.friendsInSessionAria")}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white stay-light shadow transition-transform ${
                friendsOn ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        {Capacitor.isNativePlatform() && (
          <div className="w-full flex items-center gap-3 px-4 py-4">
            <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
              <Bell size={16} className="text-[#c9552c]" />
            </div>
            <div className="flex-1 text-left">
              <p className="text-sm font-bold text-gray-900 uppercase">
                {t("profile.remindersTitle")}
              </p>
              <p className="text-xs text-gray-500 mt-0.5">
                {t("profile.remindersDesc")}
              </p>
            </div>
            <button
              onClick={toggleReminders}
              className={`w-11 h-6 rounded-full relative flex-shrink-0 transition-colors ${
                remindersOn ? "bg-[#3a9e6e]" : "bg-gray-300"
              }`}
              aria-label={t("profile.remindersAria")}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white stay-light shadow transition-transform ${
                  remindersOn ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        )}
      </div>

      {/* Confidentialité */}
      {analyticsAvailable() && (
        <>
          <p className="text-xs text-gray-900 uppercase tracking-widest font-bold mb-2 px-1">
            {t("profile.privacy")}
          </p>
          <div className="bg-[#ece7dd] rounded-2xl mb-6 shadow-sm">
            <div className="w-full flex items-center gap-3 px-4 py-4">
              <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
                <BarChart3 size={16} className="text-[#c9552c]" />
              </div>
              <div className="flex-1 text-left">
                <p className="text-sm font-bold text-gray-900 uppercase">
                  {t("profile.analyticsTitle")}
                </p>
                <p className="text-xs text-gray-500 mt-0.5">
                  {t("profile.analyticsDesc")}
                </p>
              </div>
              <button
                role="switch"
                aria-checked={analyticsOn}
                onClick={() => setConsent(analyticsOn ? "denied" : "granted")}
                className={`w-11 h-6 rounded-full relative flex-shrink-0 transition-colors ${
                  analyticsOn ? "bg-[#3a9e6e]" : "bg-gray-300"
                }`}
                aria-label={t("profile.analyticsAria")}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white stay-light shadow transition-transform ${
                    analyticsOn ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Zone de danger */}
      <p className="text-xs text-gray-900 uppercase tracking-widest font-bold mb-2 px-1">
        {t("profile.dangerZone")}
      </p>
      <div ref={tourRef4} className="bg-[#ece7dd] rounded-2xl mb-6 shadow-sm">
        <button
          onClick={() => {
            setActiveModal("delete");
            setConfirmText("");
          }}
          className="w-full flex items-center gap-3 px-4 py-4"
        >
          <div className="icon-tile w-9 h-9 rounded-xl bg-white/60 flex items-center justify-center flex-shrink-0">
            <Trash2 size={16} className="text-[#dc2626]" />
          </div>
          <div className="flex-1 text-left">
            <p className="text-sm font-bold text-[#dc2626] uppercase">
              {t("profile.deleteAccount")}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              {t("profile.deleteAccountDesc")}
            </p>
          </div>
        </button>
      </div>

      {/* Déconnexion */}
      <button
        onClick={() => setActiveModal("logout")}
        className="w-full text-white py-4 rounded-full font-bold uppercase tracking-wide text-sm flex items-center justify-center gap-2 shadow-sm active:opacity-90 transition-opacity"
        style={{ background: "#191714" }}
      >
        <LogOut size={16} className="text-[#e2703a]" />
        {t("profile.signOut")}
      </button>

      </div>


      {/* Modal déconnexion */}
      {activeModal === "logout" && (
        <div className="fixed inset-0 bg-black/30 flex items-center-safe justify-center overflow-y-auto py-6 z-[60] px-6 animate-fade-in">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-xl animate-scale-in">
            <p className="text-base font-bold text-gray-900 text-center mb-2">
              {t("profile.logoutModal.title")}
            </p>
            <p className="text-sm text-gray-400 text-center mb-6">
              {t("profile.logoutModal.desc")}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setActiveModal(null)}
                className="flex-1 bg-gray-100 text-gray-700 py-3 rounded-xl font-semibold"
              >
                {t("profile.logoutModal.cancel")}
              </button>
              <button
                onClick={handleLogout}
                className="flex-1 bg-red-500 text-white py-3 rounded-xl font-semibold"
              >
                {t("profile.logoutModal.confirm")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal mot de passe */}
      {activeModal === "password" && (
        <div className="fixed inset-0 bg-black/30 flex items-center-safe justify-center overflow-y-auto py-6 z-[60] px-6 animate-fade-in">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-xl animate-scale-in">
            <div className="flex justify-between items-center mb-4">
              <p className="text-base font-bold text-gray-900">
                {user?.authProvider === "google"
                  ? t("profile.passwordModal.setTitle")
                  : t("profile.passwordModal.changeTitle")}
              </p>
              <button onClick={() => setActiveModal(null)}>
                <X size={20} className="text-gray-400" />
              </button>
            </div>
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-500 text-sm rounded-xl px-4 py-3 mb-4">
                {error}
              </div>
            )}
            <div className="space-y-3 mb-4">
              {user?.authProvider !== "google" && (
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">
                    {t("profile.passwordModal.currentLabel")}
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-gray-900 focus:outline-none focus:border-[#c9552c]"
                  />
                </div>
              )}
              <div>
                <label className="text-xs text-gray-500 mb-1 block">
                  {t("profile.passwordModal.newLabel")}
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-gray-900 focus:outline-none focus:border-[#c9552c]"
                />
              </div>
            </div>
            <button
              onClick={handleChangePassword}
              disabled={
                (!currentPassword && user?.authProvider !== "google") ||
                !newPassword
              }
              className="w-full bg-[#c9552c] disabled:opacity-50 text-white py-3 rounded-xl font-semibold"
            >
              {t("profile.passwordModal.confirm")}
            </button>
          </div>
        </div>
      )}

      {/* Modal supprimer */}
      {activeModal === "delete" && (
        <div className="fixed inset-0 bg-black/30 flex items-center-safe justify-center overflow-y-auto py-6 z-[60] px-6 animate-fade-in">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-xl animate-scale-in">
            <p className="text-base font-bold text-gray-900 text-center mb-2">
              {t("profile.deleteModal.title")}
            </p>
            <p className="text-sm text-gray-400 text-center mb-4">
              {t("profile.deleteModal.desc")}
            </p>
            <p className="text-sm text-gray-400 text-center mb-4">
              {t("profile.deleteModal.typeToConfirm", {
                word: t("profile.deleteModal.confirmWord"),
              })}
            </p>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={t("profile.deleteModal.confirmWord")}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-gray-900 placeholder-gray-300 focus:outline-none focus:border-red-500 mb-4"
            />
            <div className="flex gap-3">
              <button
                onClick={() => setActiveModal(null)}
                className="flex-1 bg-gray-100 text-gray-700 py-3 rounded-xl font-semibold"
              >
                {t("profile.deleteModal.cancel")}
              </button>
              <button
                onClick={handleDeleteAccount}
                disabled={confirmText !== t("profile.deleteModal.confirmWord")}
                className="flex-1 bg-red-500 disabled:opacity-50 text-white py-3 rounded-xl font-semibold"
              >
                {t("profile.deleteModal.confirm")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal recovery */}
      {activeModal === "recovery" && (
        <div className="fixed inset-0 bg-black/30 flex items-center-safe justify-center overflow-y-auto py-6 z-[60] px-6 animate-fade-in">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-xl animate-scale-in">
            <div className="flex justify-between items-center mb-4">
              <p className="text-base font-bold text-gray-900">
                {t("profile.recoveryModal.title")}
              </p>
              <button onClick={() => setActiveModal(null)}>
                <X size={20} className="text-gray-400" />
              </button>
            </div>
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-500 text-sm rounded-xl px-4 py-3 mb-4">
                {error}
              </div>
            )}
            <label className="text-xs text-gray-500 mb-1 block">
              {t("profile.recoveryModal.label")}
            </label>
            <input
              type="email"
              value={recoveryEmail}
              onChange={(e) => setRecoveryEmail(e.target.value)}
              placeholder={t("profile.recoveryModal.placeholder")}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-gray-900 placeholder-gray-300 focus:outline-none focus:border-[#c9552c] mb-4"
            />
            <button
              onClick={handleRecoveryEmail}
              disabled={!recoveryEmail}
              className="w-full bg-[#c9552c] disabled:opacity-50 text-white py-3 rounded-xl font-semibold"
            >
              {t("profile.recoveryModal.save")}
            </button>
          </div>
        </div>
      )}

      {/* Modal timer de repos */}
      {activeModal === "restTimer" && (
        <div className="fixed inset-0 bg-black/30 flex items-center-safe justify-center overflow-y-auto py-6 z-[60] px-6 animate-fade-in">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-xl animate-scale-in">
            <div className="flex justify-between items-center mb-4">
              <p className="text-base font-bold text-gray-900">
                {t("profile.restTimerModal.title")}
              </p>
              <button
                onClick={() => {
                  setActiveModal(null);
                  setCustomMinutes("");
                  setCustomSeconds("");
                }}
              >
                <X size={20} className="text-gray-400" />
              </button>
            </div>
            <div className="space-y-2 mb-4">
              {[30, 60, 90, 120].map((seconds) => (
                <button
                  key={seconds}
                  onClick={() => handleRestTimer(seconds)}
                  className={`w-full text-left px-4 py-3.5 rounded-xl border transition-colors ${
                    restTimerSeconds === seconds
                      ? "border-[#c9552c] bg-[#c9552c]/5 text-[#c9552c]"
                      : "border-gray-200 bg-gray-50 text-gray-700"
                  }`}
                >
                  <p className="text-sm font-semibold">
                    {formatRestTimer(seconds)}
                  </p>
                </button>
              ))}
            </div>
            <label className="text-xs text-gray-500 mb-1 block">
              {t("profile.restTimerModal.customDuration")}
            </label>
            <div className="flex items-center gap-3 mb-4">
              <div className="flex-1">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={10}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(e.target.value)}
                  placeholder="0"
                  className="w-full bg-gray-100 border border-gray-300 rounded-xl px-4 py-3 text-center text-gray-900 font-semibold placeholder-gray-400 focus:outline-none focus:border-[#c9552c]"
                />
                <p className="text-[11px] text-gray-500 text-center mt-1">
                  {t("profile.restTimerModal.minutes")}
                </p>
              </div>
              <span className="text-gray-300 font-semibold pb-5">:</span>
              <div className="flex-1">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={59}
                  value={customSeconds}
                  onChange={(e) => setCustomSeconds(e.target.value)}
                  placeholder="0"
                  className="w-full bg-gray-100 border border-gray-300 rounded-xl px-4 py-3 text-center text-gray-900 font-semibold placeholder-gray-400 focus:outline-none focus:border-[#c9552c]"
                />
                <p className="text-[11px] text-gray-500 text-center mt-1">
                  {t("profile.restTimerModal.seconds")}
                </p>
              </div>
            </div>
            <button
              onClick={() => handleRestTimer(customTotalSeconds)}
              disabled={customTotalSeconds < 5 || customTotalSeconds > 600}
              className="w-full bg-[#c9552c] disabled:opacity-50 text-white py-3 rounded-xl font-semibold"
            >
              {t("profile.restTimerModal.confirm")}
            </button>
          </div>
        </div>
      )}

      <TourOverlay
        tourKey="profile"
        steps={profileTourSteps}
        refs={[tourRef0, tourRef1, tourRef2, tourRef3, tourRef4, tourRefPro]}
      />
    </div>
  );
}
