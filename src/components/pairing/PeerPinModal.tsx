import React, { useState, useRef, useEffect } from "react";
import { Check, Laptop, X } from "lucide-react";
import { StorageService } from "../../services/storageService";

export interface PeerPinModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPaired?: () => void;
}

export const PeerPinModal: React.FC<PeerPinModalProps> = ({ isOpen, onClose, onPaired }) => {
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [deviceName, setDeviceName] = useState<string>(() => {
    if (typeof navigator !== "undefined") {
      const ua = navigator.userAgent;
      if (/iPad|Tablet/i.test(ua)) return "Tablet browser";
      if (/iPhone|Android/i.test(ua)) return "Phone browser";
    }
    return "Computer browser";
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Focus first input on open
  useEffect(() => {
    if (isOpen) {
      setDigits(["", "", "", "", "", ""]);
      setErrorMsg(null);
      setSuccess(false);
      setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 100);
    }
  }, [isOpen]);

  const handleDigitChange = (index: number, val: string) => {
    // Handle pasting a 6-digit PIN like "749 201" or "749201"
    const cleaned = val.replace(/\D/g, "");
    if (cleaned.length > 1) {
      const newDigits = [...digits];
      for (let i = 0; i < 6; i++) {
        newDigits[i] = cleaned[i] || "";
      }
      setDigits(newDigits);
      const nextIndex = Math.min(cleaned.length, 5);
      inputRefs.current[nextIndex]?.focus();
      return;
    }

    const digit = cleaned.slice(-1);
    const newDigits = [...digits];
    newDigits[index] = digit;
    setDigits(newDigits);

    // Auto-advance
    if (digit && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < 5) {
      inputRefs.current[index + 1]?.focus();
    } else if (e.key === "Enter") {
      handleSubmit();
    }
  };

  const handleSubmit = async () => {
    const pin = digits.join("");
    if (pin.length < 6) {
      setErrorMsg("Type all six digits shown on the desktop.");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    const res = await StorageService.pairDevice(pin, deviceName);
    setIsSubmitting(false);

    if (res.success) {
      setSuccess(true);
      setTimeout(() => {
        onPaired?.();
        onClose();
      }, 800);
    } else {
      setErrorMsg(res.error || "That PIN did not work. Check it and try again.");
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 select-none animate-in fade-in duration-150">
      <div
        className="w-full max-w-sm bg-vault-panel border border-vault-border rounded-2xl shadow-xl overflow-hidden animate-in zoom-in-95 duration-150"
        role="dialog"
        aria-modal="true"
        aria-labelledby="peer-pin-title"
      >
        {/* Header */}
        <div className="h-9 px-3.5 border-b border-vault-border bg-vault-card flex items-center justify-between text-[0.8125rem]">
          <div className="flex items-center gap-2">
            <span className="text-[0.8125rem] text-vault-muted">Pair this browser</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-vault-muted hover:text-vault-secondary p-1 rounded-md transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-3">
            <div>
              <h2
                id="peer-pin-title"
                className="text-base font-semibold tracking-[-0.01em] text-vault-primary"
              >
                Connect to the desktop
              </h2>
              <p className="text-[0.8125rem] text-vault-secondary">
                Type the PIN shown on the desktop
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[0.8125rem] text-vault-subtle block">Six-digit PIN</label>
            <div className="flex items-center justify-between gap-1.5 sm:gap-2">
              {digits.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => (inputRefs.current[idx] = el)}
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={digit}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  disabled={isSubmitting || success}
                  className="w-10 h-12 text-center text-lg font-mono font-bold bg-vault-card border border-vault-border rounded-xl text-vault-primary focus:outline-hidden focus:border-vault-border-active focus:ring-1 focus:ring-vault-border-active transition-all disabled:opacity-50"
                  aria-label={`Digit ${idx + 1}`}
                />
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[0.8125rem] text-vault-subtle block">
              What to call this device
            </label>
            <div className="flex items-center gap-2 px-3 py-1.5 bg-vault-card border border-vault-border rounded-lg">
              <Laptop className="w-3.5 h-3.5 text-vault-secondary shrink-0" />
              <input
                type="text"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="e.g. iPad Pro"
                className="w-full text-[0.8125rem] text-vault-primary bg-transparent outline-hidden"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-vault-error/10 border border-vault-error/20 text-vault-error text-[0.8125rem]">
              {errorMsg}
            </div>
          )}

          {success && (
            <div className="p-2.5 rounded-lg bg-vault-success/10 border border-vault-success/20 text-vault-success text-[0.8125rem] flex items-center gap-2">
              <Check className="w-4 h-4" />
              <span>Connected.</span>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 text-[0.8125rem] text-vault-secondary hover:text-vault-primary bg-transparent hover:bg-vault-primary/[0.05] rounded-lg transition-colors cursor-pointer"
            >
              Skip for now
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting || success}
              className="h-8 px-4 text-[0.8125rem] font-semibold text-vault-ink bg-vault-accent hover:bg-vault-accent-hover rounded-lg transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
            >
              {isSubmitting ? "Connecting…" : success ? "Connected" : "Connect"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
