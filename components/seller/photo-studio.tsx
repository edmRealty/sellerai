"use client";

import React, { useState } from "react";
import { StepInfo } from "@/components/seller/flow-bits";
import { reorderList, watermarkText } from "@/lib/photo-pipeline";
import { uploadListingPhoto } from "@/lib/listing-sync";

export type SellerPhoto = {
  id: string;
  name: string;
  caption: string;
  previewUrl: string;
};

async function loadImage(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.crossOrigin = "anonymous";
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("logo"));
    image.src = src;
  });
  return image;
}

async function watermarkFile(file: File, logoUrl: string): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  let usedLogo = false;
  if (logoUrl) {
    try {
      const logo = await loadImage(logoUrl);
      const width = Math.round(canvas.width * 0.18);
      const height = Math.round((logo.height / logo.width) * width);
      ctx.globalAlpha = 0.88;
      ctx.drawImage(logo, canvas.width - width - 16, canvas.height - height - 16, width, height);
      ctx.globalAlpha = 1;
      usedLogo = true;
    } catch {
      usedLogo = false;
    }
  }
  const text = watermarkText(usedLogo);
  if (text) {
    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    ctx.fillRect(canvas.width - 168, canvas.height - 42, 152, 28);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 16px sans-serif";
    ctx.fillText(text, canvas.width - 156, canvas.height - 22);
  }
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("blob"))), "image/jpeg", 0.86);
  });
}

export function PhotoStudio({
  plan,
  items,
  consent,
  photographerFee,
  onChange,
  onConsent,
  onContinue
}: {
  plan: "own" | "pro";
  items: SellerPhoto[];
  consent: boolean;
  photographerFee: number;
  onChange: (items: SellerPhoto[]) => void;
  onConsent: (value: boolean) => void;
  onContinue: () => void;
}) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const logoUrl = process.env.NEXT_PUBLIC_WATERMARK_LOGO_PATH || "/images/watermark-logo.png";
  const minimum = plan === "pro" ? 1 : 1;

  const onFiles = async (list: FileList | null) => {
    const files = Array.from(list || []);
    if (!files.length) return;
    const next = items.slice();
    for (const file of files) {
      try {
        const blob = await watermarkFile(file, logoUrl);
        const previewUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
        next.push({ id: `${Date.now()}-${file.name}`, name: file.name, caption: "", previewUrl });
        const stored = new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
        const response = await fetch("/api/photos/store", { method: "POST", body: (() => { const form = new FormData(); form.append("file", stored); return form; })() });
        const payload = await response.json().catch(() => ({}));
        if (payload?.stored === "supabase") void uploadListingPhoto(stored);
        setNote(payload?.stored === "drive" && payload?.uploaded ? "Saved to Google Drive." : payload?.stored === "supabase" ? "Saved with your listing when you are signed in." : "Saved in this browser. Drive and cloud storage are off until they are configured.");
      } catch {
        setNote("That photo could not be prepared. Please try another file.");
      }
    }
    onChange(next);
  };

  return (
    <div className="message assistant">
      <div className="card-bubble">
        <h3>
          {plan === "pro" ? "Temporary photos" : "Your photos"}{" "}
          <StepInfo
            label="About listing photos"
            text="Photos are watermarked, like a Bright MLS listing, so they stay tied to HousingPA. Add a short description under each one, such as Master Bedroom or Mudroom, and drag them into the order buyers should see. A professional photographer can still be scheduled. Temporary photos let the rest of the steps continue."
          />
        </h3>
        <p className="step-intro">
          {plan === "pro"
            ? `A photographer is ${photographerFee ? `$${photographerFee}` : "included"}. Add a couple of temporary photos so the rest of the listing can keep moving.`
            : "Upload the photos you took. Each one is watermarked before it is saved."}
        </p>
        <input type="file" accept="image/*" multiple onChange={(event) => void onFiles(event.target.files)} />
        <div className="photo-grid">
          {items.map((item, index) => (
            <figure
              key={item.id}
              className="photo-card"
              draggable
              onDragStart={() => setDragIndex(index)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => {
                if (dragIndex === null) return;
                onChange(reorderList(items, dragIndex, index));
                setDragIndex(null);
              }}
            >
              <img src={item.previewUrl} alt={item.caption || item.name} />
              <input
                className="input"
                value={item.caption}
                placeholder="Master Bedroom, Mudroom…"
                aria-label={`Description for ${item.name}`}
                onChange={(event) => onChange(items.map((photo) => photo.id === item.id ? { ...photo, caption: event.target.value } : photo))}
              />
            </figure>
          ))}
        </div>
        <label className="checkbox-row">
          <input type="checkbox" checked={consent} onChange={(event) => onConsent(event.target.checked)} />
          I agree these photos are HousingPA-authorized.
        </label>
        {note ? <p className="summary-text">{note}</p> : null}
        <div className="quick-actions">
          <button type="button" className="btn btn-primary" disabled={items.length < minimum || !consent} onClick={onContinue}>
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}
