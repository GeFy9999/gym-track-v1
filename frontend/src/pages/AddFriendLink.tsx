import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { UserPlus } from "lucide-react";
import { API_URL } from "../lib/api";
import {
  PENDING_FRIEND_CODE_KEY,
  sendFriendRequest,
  type PublicUser,
} from "../lib/social";
import Avatar from "../components/Avatar";
import Spinner from "../components/Spinner";

type Lookup =
  | { state: "loading" }
  | { state: "found"; user: PublicUser & { isSelf: boolean } }
  | { state: "not_found" };

// Opened from an invitation link (https://…/friend/ABCD2345): shows who
// sent it and sends them a request in one tap. Signed out, the code is kept
// and the link reopens after sign-in (App.tsx).
export default function AddFriendLinkPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { code = "" } = useParams();
  const [lookup, setLookup] = useState<Lookup>({ state: "loading" });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = localStorage.getItem("token");

  useEffect(() => {
    if (!token) {
      try {
        localStorage.setItem(PENDING_FRIEND_CODE_KEY, code);
      } catch {
        // Private mode: they'll have to open the link again.
      }
      navigate("/login", { replace: true });
      return;
    }
    fetch(`${API_URL}/friends/lookup/${encodeURIComponent(code)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) =>
        res.ok
          ? setLookup({ state: "found", user: await res.json() })
          : setLookup({ state: "not_found" }),
      )
      .catch(() => setLookup({ state: "not_found" }));
  }, [code, token, navigate]);

  const send = async () => {
    setSending(true);
    const result = await sendFriendRequest(code);
    setSending(false);
    if (result.ok || result.error === "already_friends") {
      navigate("/friends", { replace: true });
    } else {
      setError(t(`social.errors.${result.error}`));
    }
  };

  return (
    <div className="min-h-screen bg-[#191714] flex items-center justify-center px-6">
      <div className="w-full max-w-sm bg-[#faf6f1] rounded-[28px] p-7 text-center shadow-2xl">
        {lookup.state === "loading" ? (
          <div className="py-10 flex justify-center">
            <Spinner />
          </div>
        ) : lookup.state === "not_found" ? (
          <>
            <p className="text-sm text-gray-600 mb-6">{t("social.errors.not_found")}</p>
            <button
              onClick={() => navigate("/friends", { replace: true })}
              className="w-full bg-[#191714] text-white text-sm font-bold uppercase tracking-wide rounded-full py-3.5"
            >
              {t("social.myFriends")}
            </button>
          </>
        ) : (
          <>
            <Avatar
              name={lookup.user.name}
              avatarUrl={lookup.user.avatarUrl}
              className="w-24 h-24 text-3xl mx-auto"
            />
            <p className="text-xl font-black uppercase text-gray-900 mt-4">
              {lookup.user.name}
            </p>
            <p className="text-sm text-gray-500 mt-1 mb-6">
              {lookup.user.isSelf ? t("social.errors.self") : t("social.invitedYou")}
            </p>
            {error && <p className="text-sm text-[#c0392b] mb-4">{error}</p>}
            {lookup.user.isSelf ? (
              <button
                onClick={() => navigate("/friends", { replace: true })}
                className="w-full bg-[#191714] text-white text-sm font-bold uppercase tracking-wide rounded-full py-3.5"
              >
                {t("social.myFriends")}
              </button>
            ) : (
              <>
                <button
                  onClick={send}
                  disabled={sending}
                  className="w-full flex items-center justify-center gap-2 bg-[#c9552c] text-white text-sm font-bold uppercase tracking-wide rounded-full py-3.5 active:scale-[0.98] transition-transform disabled:opacity-60"
                >
                  <UserPlus size={16} /> {t("social.sendRequest")}
                </button>
                <button
                  onClick={() => navigate("/dashboard", { replace: true })}
                  className="w-full mt-2 text-xs font-bold uppercase tracking-wide text-gray-500 py-3"
                >
                  {t("social.notNow")}
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
