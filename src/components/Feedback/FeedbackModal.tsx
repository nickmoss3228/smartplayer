import { useState } from "react";
import { useTranslation } from "react-i18next";
import axios from "axios";
import { api } from "../../services/apiClient";
import { reachGoal } from "../../lib/metrika";
import { useBackLayer } from "../../hooks/useBackNav";

interface FeedbackModalProps {
  onClose: () => void;
}


const FeedbackModal = ({ onClose }: FeedbackModalProps) => {
  const { t } = useTranslation();
  useBackLayer(true, onClose);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<
    "idle" | "sending" | "sent" | "error" | "ratelimited"
  >("idle");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !message.trim()) return;

    setStatus("sending");
    try {
      // Through the shared client so a signed-in sender's token rides along:
      // the server links the message to the account and to the page it was
      // written on (pathname only), which is how pilot feedback gets read
      // next to that person's usage. Guests still post anonymously.
      await api.post("/api/feedback", {
        name,
        message,
        page: window.location.pathname,
      });
      reachGoal("feedback_sent", { page: window.location.pathname });
      setStatus("sent");
      setTimeout(onClose, 1200);
    } catch (err) {
      // Submissions are capped at 5/hour per IP. Distinguish that from a real
      // failure so the user doesn't keep retrying into the same wall.
      if (axios.isAxiosError(err) && err.response?.status === 429) {
        setStatus("ratelimited");
        return;
      }
      console.error(err);
      setStatus("error");
    }
  };

  return (
    <div
      className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/70 dialog-backdrop-in"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-[3px] shadow-xl w-full max-w-md mx-4 p-6 dialog-panel-in"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-xl font-bold text-black mb-4">
          {t("feedback.title", "Leave feedback")}
        </h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-black text-sm font-medium text-gray-700 mb-1">
              {t("feedback.name", "Name")}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              required
              className="w-full px-3 py-2 text-black border border-gray-300 rounded-[3px] focus:outline-none focus:ring-2 focus:ring-black"
              placeholder={t("feedback.namePlaceholder", "Your name") as string}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {t("feedback.message", "Message")}
            </label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={2000}
              required
              rows={4}
              className="w-full px-3 text-black py-2 border border-gray-300 rounded-[3px] focus:outline-none focus:ring-2 focus:ring-black resize-none"
              placeholder={t("feedback.messagePlaceholder", "Bug report or suggestion...") as string}
            />
          </div>

          {status === "error" && (
            <p className="text-sm text-red-600">
              {t("feedback.error", "Something went wrong. Try again.")}
            </p>
          )}
          {status === "ratelimited" && (
            <p className="text-amber-600 text-sm">
              {t("feedback.rateLimited", "Too many submissions. Please try again later.")}
            </p>
          )}
          {status === "sent" && (
            <p className="text-sm text-green-600">
              {t("feedback.success", "Thank you for your feedback!")}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm rounded-[3px] text-gray-600 hover:bg-gray-100 transition-colors"
            >
              {t("feedback.cancel", "Cancel")}
            </button>
            <button
              type="submit"
              disabled={status === "sending" || status === "sent"}
              className="px-4 py-2 text-sm rounded-[3px] bg-black text-white hover:bg-gray-800 transition-colors disabled:opacity-50"
            >
              {status === "sending"
                ? t("feedback.sending", "Sending...")
                : t("feedback.submit", "Submit")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default FeedbackModal;