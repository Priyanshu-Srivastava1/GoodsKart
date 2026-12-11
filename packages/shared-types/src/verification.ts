import type { VerificationKind } from './enums';

/**
 * Consent shown to the driver before any government record check. The API stores the version
 * with each consent, so change VERIFICATION_CONSENT_VERSION whenever the words change.
 * [English, Hindi]
 */
export const VERIFICATION_CONSENT_VERSION = 'v1-2026-12';

export const VERIFICATION_CONSENT_TEXT: Record<VerificationKind, [string, string]> = {
  VEHICLE_RC: [
    'I allow GoodsKart to check this vehicle number with government transport records (Vahan) through an authorised service, only to verify my truck for loads. GoodsKart will keep only the vehicle details shown on the next screen (no owner address, chassis or engine number) and will not share them. I can ask for them to be deleted.',
    'मैं GoodsKart को इस गाड़ी नंबर की जाँच सरकारी परिवहन रिकॉर्ड (वाहन) से, किसी अधिकृत सेवा के ज़रिए, सिर्फ़ लोड के लिए अपनी गाड़ी सत्यापित करने हेतु करने की अनुमति देता/देती हूँ। GoodsKart सिर्फ़ अगली स्क्रीन पर दिखी गाड़ी की जानकारी रखेगा (मालिक का पता, चेसिस या इंजन नंबर नहीं) और किसी को नहीं देगा। मैं इसे हटाने के लिए कह सकता/सकती हूँ।',
  ],
  DRIVING_LICENCE: [
    'I allow GoodsKart to check my driving licence with government transport records (Sarathi) through an authorised service, only to verify that I can drive goods vehicles. GoodsKart will keep only the licence number, status, validity and vehicle classes (not my date of birth, address or photo) and will not share them. I can ask for them to be deleted.',
    'मैं GoodsKart को अपने ड्राइविंग लाइसेंस की जाँच सरकारी परिवहन रिकॉर्ड (सारथी) से, किसी अधिकृत सेवा के ज़रिए, सिर्फ़ यह पक्का करने के लिए करने की अनुमति देता/देती हूँ कि मैं माल गाड़ी चला सकता/सकती हूँ। GoodsKart सिर्फ़ लाइसेंस नंबर, स्थिति, वैधता और गाड़ी की श्रेणियाँ रखेगा (जन्म तिथि, पता या फ़ोटो नहीं) और किसी को नहीं देगा। मैं इसे हटाने के लिए कह सकता/सकती हूँ।',
  ],
};
