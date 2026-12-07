"use client";

import React, { useState } from "react";
import type { JourneyNavItem } from "@/lib/seller-journey";

export function StepInfo({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="step-info">
      <button
        type="button"
        className="step-info-button"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((value) => !value)}
      >
        i
      </button>
      {open ? (
        <span className="step-info-panel" role="note">
          {text}
        </span>
      ) : null}
    </span>
  );
}

export function ProgressMeter({ label, percent }: { label: string; percent: number }) {
  return (
    <div className="workflow-progress" aria-label="Listing progress">
      <div className="workflow-progress-top">
        <span>{label}</span>
        <strong>{percent}% complete</strong>
      </div>
      <div className="workflow-progress-track">
        <div className="workflow-progress-bar" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function JourneySidebar({ items }: { items: JourneyNavItem[] }) {
  return (
    <ol className="seller-step-list">
      {items.map((item) => (
        <li
          key={item.id}
          className={`seller-step${item.current ? " is-current" : ""}${item.upcoming ? " is-upcoming" : ""}`}
          aria-current={item.current ? "step" : undefined}
        >
          <span>{item.upcoming ? "Upcoming step" : item.label}</span>
        </li>
      ))}
    </ol>
  );
}

export function AddressArt() {
  return (
    <div className="address-art" aria-hidden="true">
      <svg viewBox="0 0 120 90" className="address-sketch">
        <path d="M10 42 L60 12 L110 42" fill="none" stroke="currentColor" strokeWidth="3" />
        <path d="M24 40 V78 H96 V40" fill="none" stroke="currentColor" strokeWidth="3" />
        <path d="M52 78 V54 H70 V78" fill="none" stroke="currentColor" strokeWidth="3" />
        <circle cx="78" cy="62" r="2" fill="currentColor" />
      </svg>
      <svg viewBox="0 0 120 90" className="address-sketch">
        <circle cx="46" cy="36" r="16" fill="none" stroke="currentColor" strokeWidth="3" />
        <path d="M58 48 L92 78" fill="none" stroke="currentColor" strokeWidth="3" />
        <path d="M34 36 H58" fill="none" stroke="currentColor" strokeWidth="3" />
      </svg>
      <svg viewBox="0 0 120 90" className="address-sketch">
        <path d="M18 70 V28 H78 L96 46 V70 Z" fill="none" stroke="currentColor" strokeWidth="3" />
        <path d="M30 48 H58 M30 58 H50" fill="none" stroke="currentColor" strokeWidth="3" />
      </svg>
    </div>
  );
}

export function HousePreview({
  url,
  caption,
  address
}: {
  url?: string;
  caption?: string;
  address: string;
}) {
  if (url) {
    return (
      <figure className="property-preview">
        <img src={url} alt={`Street-level view of ${address}`} />
        <figcaption>{caption || "Street-level view of the property"}</figcaption>
      </figure>
    );
  }
  return (
    <figure className="property-preview property-preview-placeholder">
      <svg viewBox="0 0 320 180" role="img" aria-label="House sketch">
        <rect width="320" height="180" fill="#f8fafc" />
        <path d="M40 90 L160 28 L280 90" fill="none" stroke="#0f766e" strokeWidth="4" />
        <path d="M68 88 V150 H252 V88" fill="#ecfdf5" stroke="#0f766e" strokeWidth="4" />
        <path d="M138 150 V112 H182 V150" fill="#fff" stroke="#0f766e" strokeWidth="3" />
        <circle cx="168" cy="130" r="3" fill="#0f766e" />
        <path d="M24 150 H296" stroke="#94a3b8" strokeWidth="3" />
      </svg>
      <figcaption>A street photo will appear here when a Street View key is connected. Until then, this sketch stands in for {address}.</figcaption>
    </figure>
  );
}

export function ContinueListing({ onContinue }: { onContinue: () => void }) {
  return (
    <div className="message assistant">
      <div className="card-bubble">
        <p className="step-intro">Ask anything you like. Your listing is saved at the next step.</p>
        <div className="quick-actions">
          <button type="button" className="btn btn-primary" onClick={onContinue}>
            Continue with my listing
          </button>
        </div>
      </div>
    </div>
  );
}
