"use client";

import React from "react";
import { StepInfo } from "@/components/seller/flow-bits";
import { youtubeEmbedUrl } from "@/lib/seller-journey";

export function ShowingPrep({ videoUrl, onContinue }: { videoUrl?: string; onContinue: () => void }) {
  const embed = youtubeEmbedUrl(videoUrl);
  return (
    <div className="message assistant">
      <div className="card-bubble">
        <h3>
          Showing prep{" "}
          <StepInfo
            label="About showing prep"
            text="This short video is a placeholder until the brokerage’s own walkthrough is ready. It covers the simple things that help a showing go well: lights, access, and a tidy first impression."
          />
        </h3>
        <p className="step-intro">A short video on getting the property ready for buyers.</p>
        {embed ? (
          <iframe className="showing-frame" src={embed} title="Showing preparation video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
        ) : (
          <div className="showing-placeholder">
            <strong>Video coming soon</strong>
            <p>The showing-prep video will play here. The link can be swapped later without changing the step.</p>
          </div>
        )}
        <div className="quick-actions">
          <button type="button" className="btn btn-primary" onClick={onContinue}>I’ve watched this</button>
        </div>
      </div>
    </div>
  );
}

export function BrokerSend({
  consentText,
  checked,
  busy,
  onCheck,
  onSubmit
}: {
  consentText: string;
  checked: boolean;
  busy: boolean;
  onCheck: (value: boolean) => void;
  onSubmit: () => void;
}) {
  return (
    <div className="message assistant">
      <div className="card-bubble">
        <h3>
          Send to your broker{" "}
          <StepInfo
            label="About broker review"
            text="Before a listing can go online, a person at the brokerage reads the package. This click sends that package to Benny. It does not publish the listing by itself."
          />
        </h3>
        <p className="step-intro">Before your listing can go online, the entire package will be sent to your broker for manual review. Please check the box below and click Send to My Broker.</p>
        <label className="checkbox-row">
          <input type="checkbox" checked={checked} onChange={(event) => onCheck(event.target.checked)} />
          {consentText}
        </label>
        <div className="quick-actions">
          <button type="button" className="btn btn-primary" disabled={!checked || busy} onClick={onSubmit}>
            {busy ? "Sending..." : "Send to My Broker"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AddonPrompt({
  title,
  body,
  help,
  onContinue
}: {
  title: string;
  body: string;
  help: string;
  onContinue: () => void;
}) {
  return (
    <div className="message assistant">
      <div className="card-bubble">
        <h3>
          {title} <StepInfo label={title} text={help} />
        </h3>
        <p className="step-intro">{body}</p>
        <div className="quick-actions">
          <button type="button" className="btn btn-primary" onClick={onContinue}>This step is done</button>
        </div>
      </div>
    </div>
  );
}
