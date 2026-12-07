"use client";

import React, { useState } from "react";
import { StepInfo } from "@/components/seller/flow-bits";
import { chargeLines, DEFAULT_CHARGES, type ListingCharges } from "@/lib/listing-charges";
import { formatUsd, wizardReady, type ListingChoices } from "@/lib/seller-journey";

const EMPTY: ListingChoices = {
  mls: null,
  yardSign: null,
  lockbox: null,
  commissionPercent: DEFAULT_CHARGES.commissionPercent,
  reviewedAgreement: false,
  feeAck: false
};

export function AgreementWizard({
  address,
  price,
  charges = DEFAULT_CHARGES,
  onSubmit
}: {
  address: string;
  price: number | null;
  charges?: ListingCharges;
  onSubmit: (choices: ListingChoices) => void;
}) {
  const [tab, setTab] = useState<"mls" | "sign" | "lockbox" | "review">("mls");
  const [choices, setChoices] = useState<ListingChoices>({ ...EMPTY, commissionPercent: charges.commissionPercent });
  const [zoomed, setZoomed] = useState(false);
  const lines = chargeLines(charges, choices);
  const fee = price && choices.commissionPercent ? Math.round((price * choices.commissionPercent) / 100) : 0;

  return (
    <div className="message assistant">
      <div className="card-bubble">
        <h3>
          Listing agreement{" "}
          <StepInfo
            label="About the listing agreement"
            text="This is the brokerage’s standard exclusive listing agreement. You are looking at a blank preview first. The questions below are the choices Benny needs before the agreement is sent for signature. The fee is negotiable and is not set by law."
          />
        </h3>
        <p className="step-intro">I have a few questions… Are you ready?</p>
        <div className={`agreement-preview${zoomed ? " is-zoomed" : ""}`}>
          <div className="agreement-preview-toolbar">
            <strong>Blank standard agreement</strong>
            <button type="button" className="step-info-button" aria-label="Magnify the blank agreement" onClick={() => setZoomed((value) => !value)}>
              ⌕
            </button>
          </div>
          <div className="agreement-sheet" aria-label="Blank listing agreement preview">
            <p>Exclusive right to sell</p>
            <p>Property: {address || "—"}</p>
            <p>Price: ______________</p>
            <p>Term: 6 months</p>
            <p>Broker fee: ______________</p>
            <p>Seller: ______________</p>
            <p>Signature: ______________</p>
          </div>
        </div>
        <div className="wizard-tabs" role="tablist">
          {([
            ["mls", "MLS"],
            ["sign", "Yard sign"],
            ["lockbox", "Lockbox"],
            ["review", "Review"]
          ] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? "option-chip active" : "option-chip"} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
        {tab === "mls" && (
          <div>
            <p className="summary-text">Should the property go on the MLS and the other listing websites?</p>
            <div className="option-grid">
              <button type="button" className={choices.mls === true ? "option-chip active" : "option-chip"} onClick={() => setChoices((prev) => ({ ...prev, mls: true }))}>Yes</button>
              <button type="button" className={choices.mls === false ? "option-chip active" : "option-chip"} onClick={() => setChoices((prev) => ({ ...prev, mls: false }))}>No</button>
            </div>
          </div>
        )}
        {tab === "sign" && (
          <div>
            <p className="summary-text">Would you like a yard sign? The brokerage orders it and ships it. You place it when it arrives.{charges.yardSign ? ` Charge: ${formatUsd(charges.yardSign)}.` : " The sign itself is included."}</p>
            <div className="option-grid">
              <button type="button" className={choices.yardSign === true ? "option-chip active" : "option-chip"} onClick={() => setChoices((prev) => ({ ...prev, yardSign: true }))}>Yes</button>
              <button type="button" className={choices.yardSign === false ? "option-chip active" : "option-chip"} onClick={() => setChoices((prev) => ({ ...prev, yardSign: false }))}>No</button>
            </div>
          </div>
        )}
        {tab === "lockbox" && (
          <div>
            <p className="summary-text">Lockbox: use one you already have, or have someone bring one. Delivery and placement is its own charge of {formatUsd(charges.lockboxInstall)}.</p>
            <div className="option-grid">
              <button type="button" className={choices.lockbox === "own" ? "option-chip active" : "option-chip"} onClick={() => setChoices((prev) => ({ ...prev, lockbox: "own" }))}>I’ll use my own</button>
              <button type="button" className={choices.lockbox === "install" ? "option-chip active" : "option-chip"} onClick={() => setChoices((prev) => ({ ...prev, lockbox: "install" }))}>Send someone ({formatUsd(charges.lockboxInstall)})</button>
            </div>
          </div>
        )}
        {tab === "review" && (
          <div>
            <p className="summary-text">
              Proposed broker fee at settlement: {choices.commissionPercent}%{fee ? ` (${formatUsd(fee)})` : ""}. Commissions are not set by law and are negotiable.
            </p>
            <label>
              Commission %
              <input
                className="input"
                type="number"
                min={1}
                max={12}
                step={0.1}
                value={choices.commissionPercent}
                onChange={(event) => setChoices((prev) => ({ ...prev, commissionPercent: Number(event.target.value) }))}
              />
            </label>
            {lines.length > 0 && (
              <ul className="summary-text">
                {lines.map((line) => (
                  <li key={line.id}>{line.label}: {formatUsd(line.amount)}</li>
                ))}
              </ul>
            )}
            <label className="checkbox-row">
              <input type="checkbox" checked={choices.reviewedAgreement} onChange={(event) => setChoices((prev) => ({ ...prev, reviewedAgreement: event.target.checked }))} />
              I reviewed the blank standard agreement.
            </label>
            <label className="checkbox-row">
              <input type="checkbox" checked={choices.feeAck} onChange={(event) => setChoices((prev) => ({ ...prev, feeAck: event.target.checked }))} />
              I confirm the commission percent above. Broker fees are negotiable.
            </label>
          </div>
        )}
        <div className="quick-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!wizardReady(choices)}
            onClick={() => onSubmit(choices)}
          >
            Send the agreement for signature
          </button>
        </div>
      </div>
    </div>
  );
}
