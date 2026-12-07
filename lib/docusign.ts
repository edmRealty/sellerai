/**
 * DocuSign is not the e-sign provider for this product.
 * zipForms (Lone Wolf) has no public API, so packages go through the
 * provider-agnostic adapter. Manual and test mode are the defaults.
 */
export {
  createEsignPackage,
  getEsignPackage,
  practiceSignPackage,
  applyEsignWebhook,
  isEsignTestMode,
  esignLiveNotifyEnabled
} from "./esign-adapter";
