import type { RegistryCheck, VerificationKind, VerificationStatus } from './enums';

/** The official transport portal. A person opens it and passes its login / CAPTCHA: we never call it from code. */
export const PARIVAHAN_URL = 'https://parivahan.gov.in/';

/** `registrySource` of a check that an admin did by hand on the Parivahan website. */
export const PARIVAHAN_SOURCE = 'parivahan';

/** Name to show for a stored `registrySource`. */
export const registrySourceLabel = (source: string | null | undefined): string =>
  source === 'digilocker' ? 'DigiLocker' : source === PARIVAHAN_SOURCE ? 'Parivahan' : (source ?? '');

/**
 * May this truck be approved? It needs an RC upload that is not rejected, or a record the driver fetched
 * themselves. A Parivahan look-up by an admin only shows that the number exists, not that the truck is this driver's.
 */
export const hasRcEvidence = (
  v: { registryCheck: RegistryCheck; registrySource: string | null },
  rcDocuments: { status: VerificationStatus }[],
): boolean => (v.registryCheck === 'MATCHED' && v.registrySource !== PARIVAHAN_SOURCE) || rcDocuments.some((d) => d.status !== 'REJECTED');

/** May this driver be verified? The same rule for the driving licence: an upload, or a record they shared themselves. */
export const hasLicenceEvidence = hasRcEvidence;

/**
 * Consent shown to the driver before any government record check. The API stores the version
 * with each consent, so change VERIFICATION_CONSENT_VERSION whenever the words change.
 * [English, Hindi]
 */
export const VERIFICATION_CONSENT_VERSION = 'v2-2026-12';

export const VERIFICATION_CONSENT_TEXT: Record<VerificationKind, [string, string]> = {
  VEHICLE_RC: [
    'I allow Apna Vahaan to check this vehicle number with government transport records (Vahan) through an authorised service, only to verify my truck for loads. Apna Vahaan will keep only the vehicle details shown on the next screen (no owner address, chassis or engine number) and will not share them. I can ask for them to be deleted.',
    'मैं Apna Vahaan को इस गाड़ी नंबर की जाँच सरकारी परिवहन रिकॉर्ड (वाहन) से, किसी अधिकृत सेवा के ज़रिए, सिर्फ़ लोड के लिए अपनी गाड़ी सत्यापित करने हेतु करने की अनुमति देता/देती हूँ। Apna Vahaan सिर्फ़ अगली स्क्रीन पर दिखी गाड़ी की जानकारी रखेगा (मालिक का पता, चेसिस या इंजन नंबर नहीं) और किसी को नहीं देगा। मैं इसे हटाने के लिए कह सकता/सकती हूँ।',
  ],
  DRIVING_LICENCE: [
    'I allow Apna Vahaan to check my driving licence with government transport records (Sarathi) through an authorised service, only to verify that I can drive goods vehicles. Apna Vahaan will keep only the licence number, status, validity and vehicle classes (not my date of birth, address or photo) and will not share them. I can ask for them to be deleted.',
    'मैं Apna Vahaan को अपने ड्राइविंग लाइसेंस की जाँच सरकारी परिवहन रिकॉर्ड (सारथी) से, किसी अधिकृत सेवा के ज़रिए, सिर्फ़ यह पक्का करने के लिए करने की अनुमति देता/देती हूँ कि मैं माल गाड़ी चला सकता/सकती हूँ। Apna Vahaan सिर्फ़ लाइसेंस नंबर, स्थिति, वैधता और गाड़ी की श्रेणियाँ रखेगा (जन्म तिथि, पता या फ़ोटो नहीं) और किसी को नहीं देगा। मैं इसे हटाने के लिए कह सकता/सकती हूँ।',
  ],
};
