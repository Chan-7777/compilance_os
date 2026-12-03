// ============================================================================
// Post-shipment finance wording (Phase 4, plan 04-08, Q13)
//
// The ITFS note and the ECGC cover text live on the Shipments list (Finance This
// Order) and, for one shipment, in the Realisation stage. One copy of each
// sentence, so the two places can never drift. Text only, no logic.
// ============================================================================

/** No financing platform is connected, so nothing here claims to check eligibility or raise a request. */
export const ITFS_BODY =
  'Discounting an export invoice to get paid before your buyer pays runs on an ITFS platform. We have not connected one yet, so we cannot check your eligibility or raise a financing request from here.'

export const ITFS_SOON =
  'Coming when an ITFS partner is live. In the meantime your AD bank can quote for post-shipment finance against the same invoice.'

/** No premium figure: a wrong premium prices a deal wrongly. */
export const ECGC_BODY =
  'ECGC cover protects a share of your invoice if the buyer defaults. Premium depends on buyer country risk, policy type, buyer credit rating and payment tenor — we do not estimate it, because a wrong premium prices your deal wrongly.'

export const ECGC_URL = 'https://www.ecgc.in'
export const ECGC_LINK_TEXT = 'Get a quote from ECGC →'
